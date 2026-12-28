/**
 * The best build of a request from the complete frontiers of its bases (ADR 0014, decision 1).
 *
 * One closure answers every request that differs only in the ergonomics weight, the TED floor and the caps a finished label can be read for. The scan works on
 * doubles that are a few ulps off and leaves every near tie, near floor and near cap to exact rationals, so no decision rests on a rounding.
 */
import type { SolveParams } from '../../types';
import { objectiveWeights, tedFloorOf, trueErgoDelta } from '../../trueErgo';
import type { PhysicalBlueprint } from '../blueprint';
import type { AccessibleBase, SubproblemDomain } from '../domain';
import { RAT_ONE, RAT_ZERO, rat, ratAdd, ratCmp, ratDiv, ratFromDouble, ratMul, ratString, ratSub, ratToNumber, type Rat } from '../exact';
import { ratNeg } from '../rational';
import type { PhysicalBuild } from '../validate';
import { NotApplicable } from './coordinate';
import { Frontier, NoBuild, type CostWeights, type Prepared } from './frontier';
import type { Fuse } from './fuse';
import type { Labels, Scratch } from './labels';
import { comparePartLists } from './parts';
import { ergonomicsOf, gearFactor, tedOf } from './ted';

/** Two `approx` values this close, relative to the magnitude of the terms they were computed from, are compared exactly. Far above their rounding of a few ulps. */
const NEAR = 1e-8;
const nearOf = (...magnitudes: number[]): number => NEAR * Math.max(1, ...magnitudes);

/** TED is ergonomics minus a weight penalty, each at most 100. Near a TED of 0 the rounding is still that of the two terms. */
const TED_TERMS = 200;

/** The winning label with its exact score and TED, to be checked against the validator's. */
export interface ClosureBuild { readonly build: PhysicalBuild; readonly score: Rat; readonly ted: Rat }

interface Found { frontier: Frontier; label: number; score: Rat; ted: Rat; weight: Rat; rawErgonomics: Rat; approx: number; magnitude: number }

/** What one request asks of the finished labels. */
interface Query {
  readonly ergo: Rat;
  readonly trueErgo: boolean;
  readonly gear: Rat;
  readonly floor: number | null;
  readonly minErgonomics: Rat | null;
  readonly maxWeight: number | null;
  /** The recoil caps as one bound of the recoil modifier sum. */
  readonly maxModifier: Rat | null;
}

const capOf = (cap: number | null | undefined): Rat | null => (cap == null ? null : ratFromDouble(cap));

function queryOf(params: SolveParams, bp: PhysicalBlueprint): Query {
  // naked x (1 + sum) <= cap, for the vertical recoil and for the vertical and horizontal recoil together
  const vertical = ratFromDouble(bp.receiverRecoilVertical), both = ratAdd(vertical, ratFromDouble(bp.receiverRecoilHorizontal));
  let maxModifier: Rat | null = null;
  for (const [naked, cap] of [[vertical, capOf(params.maxRecoilV)], [both, capOf(params.maxRecoilSum)]] as const) {
    if (cap === null) continue;
    if (ratCmp(naked, RAT_ZERO) <= 0) throw new NotApplicable('a recoil cap on a gun without recoil');
    const bound = ratSub(ratDiv(cap, naked), RAT_ONE);
    if (maxModifier === null || ratCmp(bound, maxModifier) < 0) maxModifier = bound;
  }
  return {
    ergo: ratFromDouble(objectiveWeights(params).e),
    trueErgo: params.useTrueErgo === true,
    gear: gearFactor(params.equipErgoModifier ?? 0),
    floor: tedFloorOf(params),
    minErgonomics: capOf(params.minErgonomics),
    maxWeight: params.maxWeight ?? null,
    maxModifier,
  };
}

export class Closure {
  private readonly prepared: Prepared;
  private readonly weights: CostWeights;
  readonly fuse: Fuse;
  private readonly scratch: Scratch;
  /** Positions in `domain.bases`. Null: the base changes nothing the score or a rule reads, so one frontier stands for all of them. */
  private readonly bases: readonly (number | null)[];
  private readonly frontiers = new Map<number | null, Frontier | null>();
  private readonly relaxed = new Map<string, Rat | null>();

  constructor(prepared: Prepared, weights: CostWeights, fuse: Fuse, scratch: Scratch) {
    this.prepared = prepared;
    this.weights = weights;
    this.fuse = fuse;
    this.scratch = scratch;
    const { domain, bp } = prepared, priced = ratCmp(weights.rouble, RAT_ZERO) > 0;
    const rationed = domain.templates.some((t, i) => t.supply === 'capped' && domain.templateActiveCount[i] > 0);
    this.bases = priced ? undominatedBases(domain, bp) : rationed ? domain.bases.map((_, i) => i) : [null];
  }

  /** The best legal build, or null: every combination was compared and none meets the request. */
  async best(params: SolveParams): Promise<ClosureBuild | null> {
    const query = queryOf(params, this.prepared.bp);
    let best: Found | null = null;
    for (const { index, upper } of await this.boundedBases(query.ergo)) {
      if (best !== null && upper !== null && ratCmp(upper, best.score) < 0) continue;
      const frontier = await this.frontierOf(index);
      if (frontier !== null) best = scan(frontier, await frontier.labels(), query, best);
    }
    return best === null ? null : { build: best.frontier.build(best.label), score: best.score, ted: best.ted };
  }

  get complete(): readonly Frontier[] { return [...this.frontiers.values()].filter(f => f !== null); }

  private async frontierOf(index: number | null): Promise<Frontier | null> {
    let frontier = this.frontiers.get(index);
    if (frontier === undefined) {
      frontier = unlessNoBuild(() => new Frontier(this.prepared, this.weights, { base: index }, this.fuse, this.scratch));
      this.frontiers.set(index, frontier);
    }
    return frontier;
  }

  /**
   * The bases with an upper bound of the score of their builds at any floor, best first; a base without a build is left out. The bound is
   * e x TED <= e x max(0, E) <= max(the scalar optimum at slope e, the one at slope 0): the gear factor is at most 1 (eligibility refuses a positive modifier).
   */
  private async boundedBases(ergo: Rat): Promise<{ index: number | null; upper: Rat | null }[]> {
    if (this.bases.length === 1) return [{ index: this.bases[0], upper: null }];
    const out: { index: number | null; upper: Rat }[] = [];
    for (const index of this.bases) {
      const flat = await this.leastCost(index, RAT_ZERO), tilted = await this.leastCost(index, ergo);
      if (flat !== null && tilted !== null) out.push({ index, upper: ratNeg(ratCmp(flat, tilted) < 0 ? flat : tilted) });
    }
    return out.sort((a, b) => ratCmp(b.upper, a.upper));
  }

  /** The least `cost - slope x raw ergonomics` of any build of a base, rounded down; null when it has no build. */
  private async leastCost(index: number | null, slope: Rat): Promise<Rat | null> {
    const key = `${index}|${ratString(slope)}`;
    let least = this.relaxed.get(key);
    if (least === undefined) {
      least = null;
      const relaxed = unlessNoBuild(() => new Frontier(this.prepared, this.weights, { base: index, slope }, this.fuse, this.scratch));
      if (relaxed !== null) {
        const labels = await relaxed.labels();
        for (const i of relaxed.met) {
          const cost = relaxed.C.exact(relaxed.costOf(labels, i));
          if (least === null || ratCmp(cost, least) < 0) least = cost;
        }
      }
      this.relaxed.set(key, least);
    }
    return least;
  }
}

function unlessNoBuild(make: () => Frontier): Frontier | null {
  try {
    return make();
  } catch (error) {
    if (error instanceof NoBuild) return null;
    throw error;
  }
}

function withinCaps(f: Frontier, labels: Labels, i: number, { maxWeight, minErgonomics, maxModifier }: Query): boolean {
  if (maxWeight !== null) {
    const weight = f.W.approx(labels.W[i]);
    if (Math.abs(weight - maxWeight) <= nearOf(Math.abs(maxWeight)) ? ratCmp(f.W.exact(labels.W[i]), ratFromDouble(maxWeight)) > 0 : weight > maxWeight) return false;
  }
  if (minErgonomics !== null && ratCmp(ergonomicsOf(f.E.exact(labels.E[i])), minErgonomics) < 0) return false;
  return maxModifier === null || ratCmp(ratDiv(f.C.exact(f.costOf(labels, i)), f.weights.recoil), maxModifier) <= 0;
}

/** The better of `incumbent` and the best label of `f`: higher score, then higher TED, lower weight, higher raw ergonomics, smaller part list. */
function scan(f: Frontier, labels: Labels, query: Query, incumbent: Found | null): Found | null {
  const { ergo, trueErgo, gear, floor } = query, e = ratToNumber(ergo), modifier = ratToNumber(gear) - 1, exactFloor = capOf(floor);
  let best = incumbent;
  for (const i of f.met) {
    const E = f.E.approx(labels.E[i]), t = trueErgoDelta(E, f.W.approx(labels.W[i]), modifier);
    if (floor !== null && t < floor - nearOf(TED_TERMS)) continue;
    const cost = f.C.approx(f.costOf(labels, i)), approx = e * (trueErgo ? t : Math.min(100, Math.max(0, E))) - cost, magnitude = e * TED_TERMS + Math.abs(cost);
    if (best !== null && approx < best.approx - nearOf(magnitude, best.magnitude)) continue;
    if (!withinCaps(f, labels, i, query)) continue;
    const rawErgonomics = f.E.exact(labels.E[i]), weight = f.W.exact(labels.W[i]), ted = tedOf(rawErgonomics, weight, gear);
    if (exactFloor !== null && ratCmp(ted, exactFloor) < 0) continue;
    const score = ratSub(ratMul(ergo, trueErgo ? ted : ergonomicsOf(rawErgonomics)), f.C.exact(f.costOf(labels, i)));
    const found: Found = { frontier: f, label: i, score, ted, weight, rawErgonomics, approx, magnitude };
    if (best === null || prefer(found, best) > 0) best = found;
  }
  return best;
}

const prefer = (a: Found, b: Found): number =>
  ratCmp(a.score, b.score) || ratCmp(a.ted, b.ted) || ratCmp(b.weight, a.weight) || ratCmp(a.rawErgonomics, b.rawErgonomics)
  || comparePartLists(b.frontier.partList(b.label), a.frontier.partList(a.label));

/** The bases that are not dominated: a base goes when another one plus its missing parts, bought one by one, never costs more. */
function undominatedBases(domain: SubproblemDomain, bp: PhysicalBlueprint): number[] {
  const supplyOf = (b: AccessibleBase, id: string): number => (b.kind === 'preset' ? b.supply.get(id) ?? 0 : 0), dropped = new Set<number>();
  domain.bases.forEach((x, b) => {
    for (let o = 0; o < domain.bases.length; o++) {
      if (o === b || dropped.has(o)) continue;
      const y = domain.bases[o];
      let saving = RAT_ZERO, replaceable = true;
      if (x.kind === 'preset') for (const [id, quantity] of x.supply) {
        const t = bp.templateIndexOf(id), missing = quantity - supplyOf(y, id);
        if (t <= 0 || domain.templateActiveCount[t] === 0 || missing <= 0) continue;
        const { supply, cheapestPrice } = domain.templates[t];
        if (supply !== 'standalone' || cheapestPrice === null) { replaceable = false; break; }
        saving = ratAdd(saving, ratMul(rat(BigInt(missing)), ratFromDouble(cheapestPrice)));
      }
      if (!replaceable) continue;
      const more = ratCmp(ratSub(ratFromDouble(x.cheapestPrice), ratFromDouble(y.cheapestPrice)), saving);
      if (more > 0 || (more === 0 && o < b)) { dropped.add(b); break; }
    }
  });
  return domain.bases.map((_, i) => i).filter(i => !dropped.has(i));
}
