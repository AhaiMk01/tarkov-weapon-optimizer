/**
 * The Fast solve pipeline over the template-count model (Phase 2.4c, ADR 0013 sections 6 and 7; TED search Phase 2.6b).
 *
 *   getPhysicalBlueprint (memoized per lookup) -> prepareSubproblemDomain -> specializeFast (per weight node) -> native solve under the presolve policy
 *     -> decodeFast (a rooted occurrence tree from the counts) -> exact physical validation (`preparePhysicalValidator`) -> exact re-scoring
 *
 * Fast is an APPROXIMATE placement model and this module never says otherwise: a model optimum is an `approximate_optimal` witness, never a
 * physical certificate, and a model with no feasible point is `empty` with source `native` (the caller reports `incomplete` with the
 * approximate-model reason, never `infeasible`). What it does guarantee is the acceptance rule: a build is a result only after the exact
 * validator accepted it, and its statistics and score are the validator's recomputation, never the solver's column values.
 *
 * Every request runs through the one spatial search (`search.ts`), as in Precise. A request that reads no TED (no TrueErgo, no Prevent Overswing) has
 * a single root with no weight interval and an exact model, so the search is one native solve. A TED request starts from the active weight range split
 * at the 3 kg knee and refines nodes (`specializeFast` states the TED rows on a node) until every node is settled or a limit is reached:
 *   - a node is SETTLED when its model is exact and its native solve was Optimal, when it is proved empty, or when its approximate-model bound is within
 *     the tolerance of the incumbent (the incumbent being the best exactly scored build any node has produced);
 *   - the bound of a node is the native dual bound of the APPROXIMATE model (plain double rows, no proof frame): it orders and fathoms the search and
 *     decides when to split, it never becomes a physical upper bound. It is also only used when the solve ran with presolve off, the one setting whose
 *     dual bound HiGHS 1.15.1 can be trusted for (`nativeSolve.ts`);
 *   - the count model carries total weight exactly (weight = receiver + sum of n_t x weight_t) and, on the acyclic part graph every gun has, decodes every point
 *     to a physical build of the same installed multiset, so the weight of the decoded build is the weight of the model point and a node's rows state
 *     what the node means (docs/research/acyclic-fast-exactness.md section 9).
 *
 * A point the validator rejects, or that decodes to no rooted tree, or that sits on a boundary the solver's tolerance admitted and
 * exact arithmetic does not, is cut out with an integer no-good over the model's own decision columns (`fastCut.ts`) and the node is solved again, within
 * the deadline. The cut removes exactly that point, so the first accepted point is the best of the points left. A point of an INEXACT node that is
 * rejected only for overswinging is no fault: the node's penalty line is a relaxation, so its optimum may overswing exactly; the node is refined at that
 * build's weight instead (as in Precise). When the rejections reach the limit, or the time runs out, with no accepted point the outcome is `incomplete`.
 *
 * Try continuous slot assignments first. Sweet Spot and TED requests combine interchangeable slots and eligibility sets when this reduces the model.
 * An integral flow is expanded into individual placements before decoding and validation. The original integer model handles the fallback
 * and every no-good cut, so rejecting one placement never removes another placement with the same group totals. The endpoint solves of a payoff table
 * (`FastContext.payoffEndpoint`) and weighted TED requests with their own tolerance, such as Explore's, keep the ungrouped slots.
 *
 * On a solve pool (`speculativeSolves.ts`, `docs/stage3/parallel-pool.md`) the first solve of the upcoming weight nodes starts early on the idle lanes.
 * The search and its decisions are those of the in-thread run.
 *
 * Every result carries its `outcome` (ADR 0013 section 6, `outcome.ts`). Fast has no proof frame: its native bound is the bound of the
 * approximate model, not a qualified bound of the physical problem, so a Fast result NEVER carries a physical certificate beyond
 * `approximate_optimal`, its upper bound and gap are unknown (null on the wire), and its lower bound is the downward enclosure of the exact
 * score of the verified witness. A Fast TED search that finished with every node settled is an `optimum` of the approximate model with the
 * same `approximate_optimal` qualification; a stop with a witness is `feasible` with the factual reason.
 */

import type { NativeResult } from '../native';
import { acquireNativePool, PoolWorkerCrashError } from '../native/pool';
import type { SolveLanes } from '../native/pool';
import { guardOfContext } from '../requestGuard';
import { guardStop } from '../runtimeGuard';
import type { RuntimeGuard } from '../runtimeGuard';
import { objectiveWeights } from '../trueErgo';
import type { ObjectiveAxes } from '../trueErgo';
import type { SolveParams } from '../types';
import { computeActiveBounds } from './bounds';
import { columnValuesFromStructured } from './decode';
import type { ColumnValues } from './decode';
import { decodeFast } from './decodeFast';
import { prepareSubproblemDomain } from './domain';
import { PhysicalModelError } from './errors';
import { integerNoGood } from './fastCut';
import type { IntegerNoGood } from './fastCut';
import { FAST_PRESOLVE, fastTedNativeSolveOptions, isLimitStatus, NATIVE_FEASIBILITY_TOLERANCE, nativeSolve, nativeSolveOptions, nativeTimeLimitSeconds, solveWithPresolvePolicy } from './nativeSolve';
import type { PolicyOutcome, PresolveSetting, SolveFn } from './nativeSolve';
import { axesOfStats } from './objective';
import { classifyOptimize, isMoaDependent, observationsOfReason } from './outcome';
import type { OptimizeOutcome } from './outcome';
import { aprioriScoreBound, exactAxes, exactObjectiveScore, scoreEnclosure } from './proof';
import type { BoundEvidence } from './proof';
import { PUBLIC_REASONS, reasonOfNativeLimit } from './reasons';
import { runSpatialSearch } from './search';
import type { NodeEvaluation, SearchInterval, SearchNode } from './search';
import type { SpecializeRequest } from './specialize';
import { specializeFast } from './specializeFast';
import type { FastModel } from './specializeFast';
import { PRIORITY_NEEDED, PRIORITY_PREFETCH, RequestSolves, SolveInterrupted } from './speculativeSolves';
import type { SpeculationStats } from './speculativeSolves';
import { DEFAULT_MAX_SPATIAL_NODES, getPhysicalBlueprint, isRequestedTolerance, PRECISE_RANDOM_SEEDS, resolveTolerance, rootIntervals } from './solvePrecise';
import { preparePhysicalValidator } from './validate';
import type { PhysicalBuild, PhysicalBuildStats } from './validate';

/** Most points the validator (or the decoder) may reject in one node before the node fails. Each is cut out and the node re-solved. */
export const MAX_FAST_REJECTIONS = 64;

/** Default tolerance of a Fast TED solve, per unit of summed objective weight: 0.1 points of the weighted axes (0.1 TED at an ergonomics-only weight). */
export const FAST_TED_TOLERANCE_PER_WEIGHT = 0.1;
/** Default tolerance of a Fast TED Tchebycheff solve (the final Sweet Spot solve), whose objective is normalized, not weight-scaled. */
export const FAST_TED_TCHEBYCHEFF_TOLERANCE = 1e-4;

/**
 * The tolerance of a Fast solve and whether it is the Fast TED default (owner decision 2026-10-27, `docs/stage3/fast-ted-tolerance.md`). A request
 * that sets a valid `objectiveTolerance` (`isRequestedTolerance`), and every request that reads no TED, keeps `resolveTolerance` and its capped native
 * gap; Explore sets one on every target (`paramsOfTarget`). A Fast TED request without one gets {@link FAST_TED_TCHEBYCHEFF_TOLERANCE} (Tchebycheff) or
 * {@link FAST_TED_TOLERANCE_PER_WEIGHT} times its summed objective weights (`objectiveWeights`), with the native gap uncapped (`fastTedNativeSolveOptions`).
 *
 * Measured 2026-10-27, pinned snapshot, bench request (e 1, r 1, p 0.1; flea; trader level 4), Fast, 60 s, 172 guns against the shared default:
 * Sweet Spot TrueErgo 1684 s -> 734 s, timeouts 19 -> 3 (each with a build), 8 builds below the shared default's score (at most 3.1e-5 of the
 * normalized objective), none above, every payoff table equal; TrueErgo 223 s -> 154 s, one build 0.012 below. Plain requests gained nothing (30 s ->
 * 32 s with 11 builds 0.047 below), which is why they keep the shared default. The Tchebycheff tolerance was chosen over 1e-3 (427 s, 15 builds below,
 * up to 176k roubles dearer) and 1e-5 (1151 s, 12 timeouts).
 */
export function resolveFastTolerance(params: Pick<SolveParams, 'objectiveTolerance' | 'useTrueErgo' | 'preventOverswing' | 'useTchebycheff' | 'ergoWeight' | 'recoilWeight' | 'priceWeight'>): { tolerance: number; tedDefault: boolean } {
  const tedRequest = params.useTrueErgo === true || params.preventOverswing === true;
  if (!tedRequest || isRequestedTolerance(params.objectiveTolerance)) return { tolerance: resolveTolerance(params.objectiveTolerance), tedDefault: false };
  // The weights the objective reads (defaults, negatives at 0), so the tolerance scales with the score it bounds. A non-finite sum gets the shared default.
  const { e, r, p } = objectiveWeights(params);
  const ted = params.useTchebycheff === true ? FAST_TED_TCHEBYCHEFF_TOLERANCE : FAST_TED_TOLERANCE_PER_WEIGHT * (e + r + p);
  return { tolerance: Math.max(resolveTolerance(undefined), resolveTolerance(ted)), tedDefault: true };
}

/** A build the independent validator accepted, with its exact statistics and score. */
export interface FastVerifiedBuild {
  build: PhysicalBuild;
  stats: PhysicalBuildStats;
  axes: ObjectiveAxes;
  /** The exact score in the objective frame (`scale` 1, `offset` 0) of the validator's statistics, rounded to nearest. */
  score: number;
  /** The largest double at most the exact score: the lower bound the response reports. */
  scoreLower: number;
}

export interface FastSummary {
  /** Native solves made (the first of every node, one per cut, and one per seed retried after an inconclusive solve). */
  nativeSolves: number;
  /**
   * Solves that reached no verdict (`SolveError`, `PresolveError`, `PostsolveError` on a text HiGHS read: `nativeSolve.ts`; or a pool worker that crashed
   * twice on it). Each is retried with the next seed of `PRECISE_RANDOM_SEEDS` while seeds remain (owner, 2026-10-12: retry seeds, never throw); when
   * they run out the node is unresolved.
   */
  inconclusiveSolves: number;
  /** Points a cut removed: decoded to no tree, or rejected by the validator. */
  rejectedPoints: number;
  /** Size of the model: columns, rows, candidate edges (the largest model of the search). */
  columns: number;
  rows: number;
  edges: number;
  /** The presolve setting of the first solve of every round. */
  presolve: PresolveSetting;
  /** Solver-reported objective of the last native solve, `null` without one. */
  modelObjective: number | null;
  /** The absolute objective tolerance in force (the native MIP gap is at most a quarter of it). */
  tolerance: number;
  /** Outer spatial calls (weight nodes evaluated); 0 for a request that reads no TED (there is no spatial dimension). */
  nodes: number;
  /** Weight nodes fathomed by the a-priori cap bound without a native call (`aprioriScoreBound`). */
  aprioriFathomedNodes: number;
  /** The request reads TED, so the weight search ran. */
  spatial: boolean;
  /**
   * The composed upper bound of the APPROXIMATE model over every node the search left unsettled or settled by a bound, `null` when unknown. A diagnostic
   * for tests and measurement: it is never transported (a Fast result has no physical upper bound) and never read as a certificate.
   */
  modelBound: number | null;
  /** Node solves tried first with continuous slot-edge counts, and how many of them fell back to the integer model. */
  relaxedEdgeSolves: number;
  relaxedEdgeFallbacks: number;
  /** The model allowed at most one copy of each part (`allowRepeatedParts` was not true). */
  singleCopy: boolean;
  /**
   * Some node model had a coefficient HiGHS filters on read (`matrixFilterRisk`) or one at or above {@link FAST_WIDE_COEFFICIENT}. Its native
   * optimum is then not trusted: a finished search reports `feasible`, never `approximate_optimal`.
   */
  numericRisk: boolean;
  /** On a solve pool: the lanes used and the early solves started, used and abandoned (not counted in `nativeSolves`). Absent without a pool. */
  pool?: { lanes: number } & SpeculationStats;
}

/**
 * The largest model coefficient at which a Fast native optimum is still reported as `approximate_optimal`. Every Fast Sweet Spot model of the pinned
 * capture stays below 1e6 (largest 949,940); on the pinned build a 1e11 price picked a build 0.005 below a feasible one while HiGHS reported Optimal.
 */
export const FAST_WIDE_COEFFICIENT = 1e10;

export type FastResult =
  /** The model has no point: the domain, a constant row of the request, or native infeasibility. Fast emptiness is never a proof of infeasibility. */
  | { kind: 'empty'; source: 'domain' | 'request' | 'native'; detail: string; outcome: OptimizeOutcome; summary: FastSummary }
  /** A verified build. `optimal`: the search finished (the build is the best of the model's points that the validator accepts, within the tolerance). */
  | { kind: 'build'; best: FastVerifiedBuild; optimal: boolean; reason?: string; outcome: OptimizeOutcome; summary: FastSummary }
  /** No verified build and no emptiness. `reason` is the outcome's. */
  | { kind: 'incomplete'; reason: string; outcome: OptimizeOutcome; summary: FastSummary };

export interface FastContext {
  /**
   * The normalized request. `useTchebycheff` needs an `idealPoint`. TrueErgo and Prevent Overswing run the weight search over the count model.
   * `allowRepeatedParts` (default false) decides whether the model may install several copies of one part: without it every part is capped at one copy.
   */
  params: SolveParams;
  /**
   * The request epoch (ADR 0013 section 4D): one queue-inclusive deadline, the out-of-band cancel flag and the macrotask yield. Checked before
   * every stage (preparation, each weight node, each native re-solve after a rejected point) and after every yield. Preferred.
   */
  guard?: RuntimeGuard;
  /** Without a `guard`: absolute deadline on the `now` clock, milliseconds (no cancel source). One of `guard` and `deadline` is required. */
  deadline?: number;
  now?: () => number;
  /** Native solve, injectable for tests. An injected `solve` runs without a pool unless `lanes` is given too. */
  solve?: SolveFn;
  /**
   * The solve pool, as in `PreciseContext.lanes`. Default: the shared pool of the context (`acquireNativePool`) when `solve` is not injected; `null`
   * forces the in-thread path. A pool of one lane is no pool.
   */
  lanes?: SolveLanes | null;
  /**
   * This solve is one endpoint of a Sweet Spot payoff table. Endpoint weights leave the other axes unpriced, so tied optima differ on them, and the
   * table's worst values are read from the build returned. The grouped model may return another tied build, which changes the final Sweet Spot answer,
   * so an endpoint is solved with ungrouped slots. Default false.
   */
  payoffEndpoint?: boolean;
  /** Presolve of the first solve of every round (default `FAST_PRESOLVE`). */
  presolve?: PresolveSetting;
  /** Override of {@link MAX_FAST_REJECTIONS} (the rejections one node may take), for tests. */
  maxRejections?: number;
  /**
   * 'relaxed-first' (default): every node is solved first with continuous slot-edge counts and falls back to the integer model when an edge comes out
   * fractional or the point is rejected (same answers, fewer integer columns for HiGHS). 'integer': the integer model only (tests, measurement).
   */
  edgeIntegrality?: 'relaxed-first' | 'integer';
}

/**
 * The bound a Fast solve reports for its node: the native MIP dual bound of the approximate model, marked usable only when the solve ran with presolve
 * off. `qualified` here is NOT the proof qualification of Precise (no readback, no allowance, no frame error: the Fast rows are plain doubles); it says
 * only that the number may order and fathom the search. Nothing derived from it is a certificate (`classifyOptimize` fences every Fast result).
 */
function fastBoundEvidence(result: NativeResult): BoundEvidence {
  const dual = result.mipDualBound;
  const presolve = (result.effectiveOptions as Readonly<Record<string, unknown>> | undefined)?.presolve;
  return { nativeDual: dual !== null && Number.isFinite(dual) ? dual : null, qualified: presolve === 'off', frameError: 0 };
}

export async function solveFast(context: FastContext): Promise<FastResult> {
  const { params } = context;
  const guard = guardOfContext(context);
  const now = guard.now;
  const deadline = guard.deadline;
  const lookup = params.itemLookup;
  const presolve = context.presolve ?? FAST_PRESOLVE;
  const { tolerance, tedDefault } = resolveFastTolerance(params);
  const tedRequest = params.useTrueErgo === true || params.preventOverswing === true;
  /** Owner decision 2c: one copy of each part unless the request allows repeats. The cap is a model restriction, so it never changes what a Fast result claims. */
  const singleCopy = params.allowRepeatedParts !== true;
  const request: SpecializeRequest = { ...params, singleCopy };
  const summary: FastSummary = {
    nativeSolves: 0, inconclusiveSolves: 0, rejectedPoints: 0, columns: 0, rows: 0, edges: 0, presolve, modelObjective: null, tolerance, nodes: 0, aprioriFathomedNodes: 0, spatial: tedRequest, modelBound: null,
    relaxedEdgeSolves: 0, relaxedEdgeFallbacks: 0, singleCopy, numericRisk: false,
  };
  const moaDependent = isMoaDependent(params);
  /** A completed model search with no point: a Fast emptiness is never a physical proof (the classifier fences it). */
  const empty = (source: 'domain' | 'request' | 'native', detail: string): FastResult => ({
    kind: 'empty', source, detail, outcome: classifyOptimize({ mode: 'fast', moaDependent, end: 'empty', witness: false, searchFinished: true }), summary,
  });

  // Stage guard: nothing is prepared for a request that was already cancelled or out of time.
  const preStop = guardStop(guard);
  if (preStop !== null) {
    const outcome = classifyOptimize({ mode: 'fast', moaDependent, end: 'unproved', witness: false, searchFinished: false, observed: preStop === 'cancelled' ? { cancelled: true } : { deadline: true } });
    return { kind: 'incomplete', reason: outcome.reason as string, outcome, summary };
  }

  const blueprint = getPhysicalBlueprint(lookup, params.weaponId, params.physicalOptions);
  const domain = prepareSubproblemDomain(blueprint, lookup, params);
  if (domain.empty) {
    const detail = domain.contradictions.map(c => `root required slot ${c.rawSlotId} has no active candidate`).join('; ');
    return empty('domain', detail);
  }

  /** The model of one node; a request with no TED has one model, built once (a constant contradiction of the request is read from it before the search). */
  let rootModel: FastModel | null = null;
  /** The objective every node's model shares (the one its builds are scored with), from the first model built: what the a-priori bound reads. */
  let objective: FastModel['objective'] | null = null;
  const modelOf = (interval: SearchInterval | null): FastModel => {
    const model = interval === null
      ? (rootModel ??= specializeFast(blueprint, domain, request))
      : specializeFast(blueprint, domain, request, { weightMin: interval.lo, weightMax: interval.hi });
    objective ??= model.objective;
    return model;
  };
  const measure = (model: FastModel): void => {
    if (model.matrixFilterRisk || model.stats.maxAbsCoefficient >= FAST_WIDE_COEFFICIENT) summary.numericRisk = true;
    summary.columns = Math.max(summary.columns, model.stats.columns);
    summary.rows = Math.max(summary.rows, model.stats.rows);
    summary.edges = Math.max(summary.edges, model.edges.length);
  };
  let requestReasons: readonly string[] | null = null;
  if (!tedRequest) {
    const model = modelOf(null);
    measure(model);
    if (model.provedEmpty !== null) return empty('request', model.provedEmpty.reasons.join('; '));
  }

  const validator = preparePhysicalValidator(lookup, params, {
    isAmmo: params.physicalOptions?.isAmmo,
    categoryChainOf: params.physicalOptions?.categoryChainOf,
    requirePathInstanceIds: true,
  });
  const useTrueErgo = params.useTrueErgo === true;
  const options = tedDefault ? fastTedNativeSolveOptions(tolerance) : nativeSolveOptions(tolerance);
  const maxRejections = context.maxRejections ?? MAX_FAST_REJECTIONS;
  const relaxEdges = context.edgeIntegrality !== 'integer';
  /**
   * A weighted TED request groups its slots only at the default tolerance. With very uneven weights (Explore: 1e-4 / 1 / 1e-4) HiGHS reports a wrong
   * optimum on the grouped text more often: 17 of 96 seeded solves against 1 of 96 ungrouped, by up to 4e-4. That is far below the default TED
   * tolerance and above the 1e-5 Explore asks for (`docs/stage3/fast-grouped-pool.md`).
   */
  const groupSlots = context.payoffEndpoint !== true && (tedDefault || params.useTchebycheff === true);
  const groupedOf = (model: FastModel): ReturnType<FastModel['groupedSlotRelaxation']> => (groupSlots ? model.groupedSlotRelaxation() : null);
  const lanes = context.lanes !== undefined ? context.lanes : context.solve === undefined ? await acquireNativePool() : null;
  const requests = lanes !== null && lanes.size >= 2 ? new RequestSolves(lanes, guard, context.solve ?? nativeSolve) : null;
  const solveFn = requests?.solve ?? context.solve ?? nativeSolve;

  /** Models built early for {@link lookahead}, by node id; `evaluate` takes them (the same deterministic model). */
  const earlyModels = new Map<number, FastModel>();
  /** Start the first solve of a node early, with exactly the text and options `evaluate` will ask for. */
  const startEarly = (solves: RequestSolves, node: SearchNode, priority: number): void => {
    if (earlyModels.has(node.id) || guardStop(guard) !== null) return;
    const model = modelOf(node.interval);
    earlyModels.set(node.id, model);
    if (model.provedEmpty !== null) return;
    const text = relaxEdges && model.edges.length > 0 ? groupedOf(model)?.text ?? model.lpRelaxedEdges() : model.lp();
    solves.prefetch(String(node.id), text, { ...options, presolve, time_limit: nativeTimeLimitSeconds(deadline - now()) }, {}, priority);
  };
  /**
   * The search's lookahead (a pool only): drop the early work of nodes no longer live, then fill the lanes with the next nodes. The current node starts
   * first, so it does not wait for the models of the others to be built.
   */
  const lookahead = requests === null ? undefined : (current: SearchNode, upcoming: readonly SearchNode[]): void => {
    const live = new Set([current.id, ...upcoming.map(node => node.id)]);
    requests.abandonWhere(tag => !live.has(Number(tag)));
    for (const id of earlyModels.keys()) if (!live.has(id)) earlyModels.delete(id);
    startEarly(requests, current, PRIORITY_NEEDED);
    upcoming.slice(0, requests.size - 1).forEach((node, rank) => startEarly(requests, node, PRIORITY_PREFETCH + rank));
  };

  /**
   * One native solve of a text under the presolve policy, retried with the next seed of `PRECISE_RANDOM_SEEDS` while HiGHS reaches no verdict (an
   * inconclusive `SolveError` and kin; owner, 2026-10-12: retry seeds, never throw). The first try keeps the default seed. When every seed is
   * inconclusive the last outcome is returned (`unresolved`, cause `inconclusive`): the caller treats it as a node that proved nothing.
   *
   * On a pool, a worker that crashed twice on the solve is an inconclusive solve, and a solve stopped by a cancel or the deadline backstop is
   * `interrupted`.
   */
  type TextOutcome = PolicyOutcome | { kind: 'interrupted'; stop: 'cancelled' | 'deadline' };
  const solveOnce = async (text: string, seedIndex: number): Promise<TextOutcome> => {
    try {
      return await solveWithPresolvePolicy(text, { options: seedIndex === 0 ? options : { ...options, random_seed: PRECISE_RANDOM_SEEDS[seedIndex] }, deadline, now, solve: solveFn, presolve });
    } catch (error) {
      if (error instanceof PoolWorkerCrashError) return { kind: 'unresolved', cause: 'inconclusive', first: null, detail: error.message };
      if (error instanceof SolveInterrupted) return { kind: 'interrupted', stop: error.stop };
      throw error;
    }
  };
  const solveText = async (text: string): Promise<TextOutcome> => {
    for (let i = 0; ; i++) {
      const outcome = await solveOnce(text, i);
      summary.nativeSolves++;
      if (outcome.kind !== 'unresolved' || outcome.cause !== 'inconclusive') return outcome;
      summary.inconclusiveSolves++;
      if (i + 1 >= PRECISE_RANDOM_SEEDS.length) return outcome;
    }
  };

  /** A node whose evaluation a cancel or the deadline stopped before it had an answer. */
  const stoppedNode = (model: FastModel, stop: 'cancelled' | 'deadline'): NodeEvaluation<FastVerifiedBuild> => ({
    verdict: 'unresolved', evidence: null, candidate: null, exact: model.exact, reason: stop === 'cancelled' ? PUBLIC_REASONS.cancelledByUser : PUBLIC_REASONS.timeLimitReached,
  });

  /**
   * Judge one native answer of a node: decode it, validate the build exactly and score it. Returns the node's evaluation, or `reject` when the point
   * must be cut out and the node solved again (a decoded build the validator refused, or a count point that is no rooted tree).
   */
  type Judged = { evaluation: NodeEvaluation<FastVerifiedBuild> } | { reject: { values: ColumnValues; evidence: BoundEvidence; finished: boolean } };
  const judge = (model: FastModel, result: NativeResult, values: ColumnValues = columnValuesFromStructured(result.colNames, result.colValues)): Judged => {
    const status = result.modelStatus.name;
    const optimal = status === 'Optimal';
    summary.modelObjective = result.objectiveValue;
    const evidence = fastBoundEvidence(result);
    const stopReason = isLimitStatus(status) ? reasonOfNativeLimit(status) : PUBLIC_REASONS.requiredProofPrerequisiteUnavailable;
    // A solve that ran to Optimal finished the search of an EXACT node whatever is then missing or rejected; an inexact node still needs refining and
    // a limit stop has not finished.
    const finished = optimal && model.exact;
    if (result.colValues === null) {
      return { evaluation: { verdict: 'unresolved', evidence, candidate: null, exact: model.exact, reason: stopReason, finished } };
    }
    // A decision column that cannot be read as an integer is a solver fault: there is nothing to cut the point out by.
    let decoded: ReturnType<typeof decodeFast>;
    try {
      decoded = decodeFast(model, values);
    } catch (error) {
      if (error instanceof PhysicalModelError && error.code === 'DECODE_FAILED') {
        return { evaluation: { verdict: 'failed', evidence, candidate: null, exact: model.exact, reason: PUBLIC_REASONS.independentBuildValidationFailed, finished } };
      }
      throw error;
    }
    if (decoded.ok) {
      const validation = validator.validate(decoded.build);
      const stats = validation.stats;
      if (validation.ok && stats !== null) {
        const axes = axesOfStats(stats, useTrueErgo);
        const exactScore = exactObjectiveScore(model.objective.weights, model.objective.tchebycheff?.ideal ?? null, exactAxes(stats.exact, useTrueErgo));
        const enclosure = scoreEnclosure(exactScore);
        const best: FastVerifiedBuild = { build: decoded.build, stats, axes, score: enclosure.nominal, scoreLower: enclosure.lower };
        const candidate = { score: enclosure.nominal, scoreLower: enclosure.lower, scoreUpper: enclosure.upper, scoreExact: enclosure.exact, payload: best };
        // A native limit stop with a verified build: a witness, searched no further (the model search of the node is unfinished).
        if (optimal) return { evaluation: { verdict: 'solved', evidence, candidate, exact: model.exact, splitAt: stats.weight } };
        return { evaluation: { verdict: 'unresolved', evidence, candidate, exact: model.exact, reason: stopReason, finished } };
      }
      // The penalty line of an inexact node is a lower envelope of q, so its optimum may be overswinging exactly: the relaxation is a valid bound, the
      // build is not a candidate, and the node is refined at the weight of that build.
      const relaxationOnly = !model.exact && stats !== null && validation.violations.length > 0 && validation.violations.every(v => v.code === 'OVERSWING_PREVENTED');
      if (relaxationOnly && stats !== null) {
        if (optimal) return { evaluation: { verdict: 'solved', evidence, candidate: null, exact: false, splitAt: stats.weight } };
        return { evaluation: { verdict: 'unresolved', evidence, candidate: null, exact: false, reason: stopReason } };
      }
    }
    return { reject: { values, evidence, finished } };
  };

  /**
   * First try of a node with continuous slot assignments. When an optimum lifts to an integral placement, that point is feasible for the
   * integer model and therefore optimal for it (the relaxation's optimum is at least the integer
   * optimum), so the answer is judged exactly as an integer answer; its dual bound is still a valid bound of the node. A native limit stop whose primal
   * has every edge integral and validates is a verified build of the node: it is returned as the node's witness with the stop's reason, as the integer
   * model's own limit stop would be (ADR 0013 section 6; the Fast side of defect D1). Anything else (a fractional edge, a limit stop with no primal or
   * no verified build) returns `null` and the caller solves the integer model as before; a point that must be cut returns `rejected` (the caller
   * solves the integer model too, but the observed rejection outranks a coincident interrupt, ADR 0013 section 6). Only the deadline and a cancel are
   * final.
   */
  type RelaxedTry = NodeEvaluation<FastVerifiedBuild> | { rejected: BoundEvidence | null } | null;
  const tryRelaxedEdges = async (model: FastModel): Promise<RelaxedTry> => {
    if (model.edges.length === 0) return null;
    const grouped = groupedOf(model);
    const outcome = await solveText(grouped?.text ?? model.lpRelaxedEdges());
    summary.relaxedEdgeSolves++;
    if (outcome.kind === 'interrupted') return stoppedNode(model, outcome.stop);
    if (outcome.kind === 'unresolved') {
      if (outcome.cause === 'deadline') return stoppedNode(model, 'deadline');
      summary.relaxedEdgeFallbacks++;
      return null;
    }
    if (outcome.kind === 'infeasible') {
      if (grouped === null) return { verdict: 'infeasible', evidence: null, candidate: null, exact: model.exact };
      // Confirm a grouped native infeasibility on the original integer formulation.
      summary.relaxedEdgeFallbacks++;
      return null;
    }
    const result = outcome.result;
    if (result.colValues === null || result.colNames === null || result.colNames.length !== result.colValues.length) {
      summary.relaxedEdgeFallbacks++;
      return null;
    }
    const nativeValues = columnValuesFromStructured(result.colNames, result.colValues);
    const values = grouped === null ? nativeValues : grouped.expand(nativeValues, NATIVE_FEASIBILITY_TOLERANCE);
    if (values === null || (grouped === null && !model.edges.every(edge => {
      const v = values[edge.column];
      return Math.abs(v - Math.round(v)) <= NATIVE_FEASIBILITY_TOLERANCE;
    }))) {
      summary.relaxedEdgeFallbacks++;
      return null;
    }
    const judged = judge(model, result, values);
    if ('evaluation' in judged) {
      // A limit stop counts only with a verified build (a witness); without one it proves nothing about the integer model, which is solved next.
      if (grouped !== null && judged.evaluation.verdict === 'failed') {
        summary.relaxedEdgeFallbacks++;
        return { rejected: judged.evaluation.evidence };
      }
      if (result.modelStatus.name === 'Optimal' || judged.evaluation.candidate !== null) return judged.evaluation;
      summary.relaxedEdgeFallbacks++;
      return null;
    }
    summary.relaxedEdgeFallbacks++;
    return { rejected: judged.reject.evidence };
  };

  const evaluate = async (node: SearchNode): Promise<NodeEvaluation<FastVerifiedBuild>> => {
    const model = earlyModels.get(node.id) ?? modelOf(node.interval);
    earlyModels.delete(node.id);
    measure(model);
    if (model.provedEmpty !== null) {
      requestReasons ??= model.provedEmpty.reasons;
      return { verdict: 'infeasible', evidence: null, candidate: null, exact: true };
    }
    if (relaxEdges) {
      const relaxed = await tryRelaxedEdges(model);
      if (relaxed !== null && !('rejected' in relaxed)) return relaxed;
      // The integer re-solve is a stage of its own: yield so a cancel message is dispatched, then guard. A rejected point seen by the relaxed solve is
      // an observed validation failure, which outranks the coincident interrupt (section 6); the integer model was never solved (unfinished).
      await guard.yieldMacrotask();
      const stop = guardStop(guard);
      if (stop !== null) {
        if (relaxed !== null) return { verdict: 'failed', evidence: relaxed.rejected, candidate: null, exact: model.exact, reason: PUBLIC_REASONS.independentBuildValidationFailed, finished: false };
        return stoppedNode(model, stop);
      }
    }
    const cuts: IntegerNoGood[] = [];
    let rejections = 0;
    for (;;) {
      if (cuts.length > 0) {
        // A re-solve after a rejected point is a stage of its own: yield so a cancel message is dispatched, then guard.
        await guard.yieldMacrotask();
        const stop = guardStop(guard);
        if (stop !== null) return stoppedNode(model, stop);
      }
      const outcome = await solveText(model.lp(cuts));
      if (outcome.kind === 'interrupted') return stoppedNode(model, outcome.stop);
      if (outcome.kind === 'unresolved') {
        if (outcome.cause === 'deadline') return stoppedNode(model, 'deadline');
        return { verdict: 'unresolved', evidence: null, candidate: null, exact: model.exact, reason: PUBLIC_REASONS.requiredProofPrerequisiteUnavailable };
      }
      if (outcome.kind === 'infeasible') return { verdict: 'infeasible', evidence: null, candidate: null, exact: model.exact };
      const judged = judge(model, outcome.result);
      if ('evaluation' in judged) return judged.evaluation;
      const { values, evidence, finished } = judged.reject;
      // Any other rejection is a validation failure (it outranks a coincident clock stop): the rejected point is cut out and the node solved again, so
      // the valid builds beside it are still found; the node fails when the rejections reach the limit, or the time runs out.
      const deadlineHit = deadline - now() <= 0;
      const cut = rejections >= maxRejections || deadlineHit ? null : integerNoGood(`nogood_${cuts.length}`, model.decision, values);
      // A point with no cut (a value outside its column's domain) cannot be excluded, and solving again would return it.
      if (cut === null) {
        return { verdict: 'failed', evidence, candidate: null, exact: model.exact, reason: PUBLIC_REASONS.independentBuildValidationFailed, finished: finished && !deadlineHit };
      }
      cuts.push(cut);
      rejections++;
      summary.rejectedPoints++;
    }
  };

  let roots: (SearchInterval | null)[] = [null];
  if (tedRequest) {
    const weight = computeActiveBounds(blueprint, domain).weight;
    roots = rootIntervals(weight.lo, weight.hi, params.maxWeight);
  }
  const maxNodes = tedRequest ? Math.max(0, Math.floor(params.maxSpatialNodes ?? DEFAULT_MAX_SPATIAL_NODES)) : Number.POSITIVE_INFINITY;
  let search: Awaited<ReturnType<typeof runSpatialSearch<FastVerifiedBuild>>>;
  try {
    search = await runSpatialSearch<FastVerifiedBuild>({
      roots, evaluate, tolerance, maxNodes, now, deadline, guard, ...(lookahead === undefined ? {} : { lookahead }),
      aprioriBound: interval => (objective === null ? null : aprioriScoreBound(objective.weights, objective.tchebycheff?.ideal ?? null, useTrueErgo, interval)),
    });
  } finally {
    // Nothing started early outlives the request.
    requests?.abandonAll();
    if (requests !== null) summary.pool = { lanes: requests.size, ...requests.stats };
  }
  summary.nodes = tedRequest ? search.nodes : 0;
  summary.aprioriFathomedNodes = search.aprioriFathomed;
  summary.modelBound = Number.isFinite(search.upperBound) ? search.upperBound : null;

  const facts = { mode: 'fast', moaDependent, witness: search.incumbent !== null, searchFinished: search.finished, observed: observationsOfReason(search.stopReason) } as const;
  if (search.incumbent !== null) {
    // `completed`: every node was settled (exact and solved to the native gap, proved empty, or bounded within the tolerance of this very incumbent).
    // A model HiGHS may have read differently, or solved with a wide coefficient, finishes as a verified build without the optimum qualification.
    const optimal = search.completed && !summary.numericRisk;
    const outcome = classifyOptimize(optimal ? { ...facts, end: 'optimum' }
      : { ...facts, end: 'unproved', observed: search.completed ? { proofPrerequisiteUnavailable: true } : facts.observed });
    return { kind: 'build', best: search.incumbent.payload, optimal, ...(outcome.reason === undefined ? {} : { reason: outcome.reason }), outcome, summary };
  }
  if (search.empty) {
    if (summary.nativeSolves === 0) return empty('request', requestReasons === null ? 'every weight node is infeasible' : (requestReasons as readonly string[]).join('; '));
    return empty('native', tedRequest ? 'every weight node of the approximate model is infeasible' : 'the approximate model has no feasible point');
  }
  const outcome = classifyOptimize({ ...facts, end: 'unproved' });
  return { kind: 'incomplete', reason: outcome.reason as string, outcome, summary };
}
