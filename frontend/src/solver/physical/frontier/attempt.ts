/**
 * One attempt of the frontier DP: a single request, or every step of one Explore curve (ADR 0014, decisions 2 and 3).
 *
 * All steps share the domain, the frontiers, the scratch memory and the time, so an attempt is stopped as a whole. It answers a request completely or throws
 * {@link FrontierUnavailable}. Whoever owns the attempt then releases it and asks the Precise MILP instead.
 */
import type { RuntimeGuard } from '../../runtimeGuard';
import { objectiveWeights } from '../../trueErgo';
import type { FrontierCurveHandle, FrontierFallback, SolveParams } from '../../types';
import { prepareSubproblemDomain } from '../domain';
import { rat, ratCmp, ratDiv, ratFromDouble, ratMul, type Rat } from '../exact';
import { exactAxes, exactObjectiveScore } from '../proof';
import { ratFromString } from '../rational';
import { getPhysicalBlueprint } from '../solvePrecise';
import { buildTemplateGraph } from '../templateGraph';
import { preparePhysicalValidator, type PhysicalBuild, type PhysicalBuildStats } from '../validate';
import { Closure } from './closure';
import { NotApplicable } from './coordinate';
import { costKey, domainKey, refusalOf } from './eligibility';
import type { Prepared } from './frontier';
import { FRONTIER_LIMITS, FrontierStopped, Fuse, type FrontierLimits } from './fuse';
import { Scratch } from './labels';
import { rankParts } from './parts';

/** The frontier DP does not answer this request; the Precise MILP must. Never a statement about the request itself. */
export class FrontierUnavailable extends Error {
  readonly fallback: FrontierFallback;
  constructor(fallback: FrontierFallback) {
    super(`the frontier DP does not answer: ${fallback.cause}, ${fallback.detail}`);
    this.name = 'FrontierUnavailable';
    this.fallback = fallback;
  }
}

function fallbackOf(error: unknown): FrontierFallback {
  if (error instanceof NotApplicable) return { cause: 'refused', detail: error.message };
  if (error instanceof FrontierStopped) return { cause: 'stopped', detail: error.stop };
  if (error instanceof ClosureRejected) return { cause: 'rejected', detail: error.message };
  return { cause: 'fault', detail: error instanceof Error ? error.message : String(error) };
}

/** The production validator does not accept the winning build, or computes another score or TED for it. An internal fault: nothing is published. */
class ClosureRejected extends Error {
  constructor(detail: string) {
    super(detail);
    this.name = 'ClosureRejected';
  }
}

/** The best build with its exact score, or the proof that the request has none. */
export type ClosureAnswer = { readonly kind: 'build'; readonly build: PhysicalBuild; readonly stats: PhysicalBuildStats; readonly score: Rat } | { readonly kind: 'empty' };

interface DomainClosures {
  readonly params: SolveParams;
  readonly key: string;
  /** Null: a required slot of the gun itself that nothing can fill, so there is no build. */
  readonly prepared: Prepared | null;
  readonly byCost: Map<string, Closure>;
}

export class FrontierAttempt implements FrontierCurveHandle {
  readonly kind = 'frontier-curve';
  private readonly guard: RuntimeGuard;
  private readonly limits: FrontierLimits;
  private readonly deadline: number;
  readonly scratch = new Scratch();
  private domains: DomainClosures[] = [];

  constructor(guard: RuntimeGuard, limits: FrontierLimits = FRONTIER_LIMITS) {
    this.guard = guard;
    this.limits = limits;
    this.deadline = Math.min(guard.deadline, guard.now() + limits.milliseconds);
  }

  async solve(params: SolveParams): Promise<ClosureAnswer> {
    try {
      return await this.answer(params);
    } catch (error) {
      throw new FrontierUnavailable(fallbackOf(error));
    }
  }

  private async answer(params: SolveParams): Promise<ClosureAnswer> {
    const refusal = refusalOf(params);
    if (refusal !== null) throw new NotApplicable(refusal);
    const closure = this.closureOf(params);
    await closure?.fuse.pause(); // a cancel that arrived while the request was prepared
    const best = closure === null ? null : await closure.best(params);
    if (best === null) return { kind: 'empty' };

    const verdict = preparePhysicalValidator(params.itemLookup, params, { ...params.physicalOptions, requirePathInstanceIds: true }).validate(best.build);
    const { stats } = verdict;
    if (!verdict.ok || stats === null) throw new ClosureRejected(verdict.violations.map(v => `${v.code}: ${v.detail}`).join('; '));
    const score = exactObjectiveScore(objectiveWeights(params), null, exactAxes(stats.exact, params.useTrueErgo === true));
    if (ratCmp(score, best.score) !== 0 || ratCmp(ratFromString(stats.exact.ted), best.ted) !== 0) throw new ClosureRejected('the validator computes another score or TED');
    return { kind: 'build', build: best.build, stats, score };
  }

  release(): void {
    this.domains = [];
    this.scratch.release();
  }

  /** The closure of a request's domain and cost weights; null when the domain has no build at all. */
  closureOf(params: SolveParams): Closure | null {
    const domain = this.domainOf(params);
    if (domain.prepared === null) return null;
    const key = costKey(params);
    let closure = domain.byCost.get(key);
    if (closure === undefined) {
      const { r, p } = objectiveWeights(params);
      // score = ergonomics part - 1000 r x modifier sum - p x roubles / 1000
      const weights = { recoil: ratMul(rat(1000n), ratFromDouble(r)), rouble: ratDiv(ratFromDouble(p), rat(1000n)) };
      closure = new Closure(domain.prepared, weights, new Fuse(this.guard, this.limits, this.deadline), this.scratch);
      domain.byCost.set(key, closure);
    }
    return closure;
  }

  private domainOf(params: SolveParams): DomainClosures {
    const key = domainKey(params);
    let found = this.domains.find(d => d.key === key && d.params.itemLookup === params.itemLookup && d.params.physicalOptions === params.physicalOptions);
    if (found === undefined) {
      found = { params, key, prepared: prepare(params), byCost: new Map() };
      this.domains.push(found);
    }
    return found;
  }
}

function prepare(params: SolveParams): Prepared | null {
  const bp = getPhysicalBlueprint(params.itemLookup, params.weaponId, params.physicalOptions);
  const domain = prepareSubproblemDomain(bp, params.itemLookup, params);
  if (domain.empty) return null;
  const graph = buildTemplateGraph(bp, domain);
  if (graph.topological.length !== graph.active.reduce((sum, a) => sum + a, 0)) throw new NotApplicable('a part graph with a cycle');
  return { params, bp, domain, graph, ranks: rankParts(bp.templateIds) };
}
