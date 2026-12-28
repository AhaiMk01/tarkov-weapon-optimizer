/**
 * An upper bound of the weight of every build with TED >= floor, from the part graph alone (no LP), proved in exact rationals
 * (`docs/proofs/count-model.md` section 23).
 *
 * For any slope mu >= 0 let M(mu) be the largest (raw ergonomics + mu x weight) of any part tree, a dynamic program over the graph. Every build then has
 * raw ergonomics <= M(mu) - mu W. With f the gear factor, TED >= floor gives
 *   q(W) + f mu W <= f M(mu) - floor        or, when the effective ergonomics is clamped to 0,        q(W) <= -floor.
 * The left sides grow with W, so the root of each is a cap on W. A root is found in doubles and used only once the exact inequality holds there: near 3 kg the
 * closed form cancels, and a root a hair too low would cut off a build.
 */

import type { PhysicalBlueprint } from './blueprint';
import type { SubproblemDomain } from './domain';
import { RAT_ONE, RAT_ZERO, rat, ratAdd, ratCmp, ratFromDouble, ratMax, ratMin, ratMul, ratSub, ratToNumber, type Rat } from './exact';
import { nextUp } from './numeric';
import { exactWeightPenalty, TED_FREE_WEIGHT_KG } from './spatial';
import { templateStructureOf } from './specializeFast';
import { tedFloorOf } from '../trueErgo';
import type { SolveParams } from '../types';

const HUNDRED = rat(100n);
/** Slopes tried first, points per kilogram; then the midpoints around the best one, {@link SLOPE_ROUNDS} times. Any slope gives a valid cap. */
const SLOPES = [0, 0.25, 0.5, 1, 2, 4, 8, 16, 32, 64];
const SLOPE_ROUNDS = 3;
const MAX_ROOT_STEPS = 60;

/** M(mu): the largest ergonomics + mu x weight over the part trees of the domain (conflicts and supply ignored, which only raises it). */
function heaviestTree(blueprint: PhysicalBlueprint, domain: SubproblemDomain): (mu: number) => Rat {
  const { graph } = templateStructureOf(blueprint, domain);
  const exactOf = (values: Readonly<Float64Array>): Rat[] => Array.from({ length: graph.templateCount }, (_, t) => (graph.active[t] ? ratFromDouble(values[t]) : RAT_ZERO));
  const ergonomics = exactOf(blueprint.templateErgonomics);
  const weight = exactOf(blueprint.templateWeight);
  // Doubles are dyadic, so the largest denominator is a common one and the program runs on integers.
  const denominator = [...ergonomics, ...weight].reduce((d, v) => (v.d > d ? v.d : d), 1n);
  const scaled = (values: readonly Rat[]): bigint[] => values.map(v => v.n * (denominator / v.d));
  const [e, w] = [scaled(ergonomics), scaled(weight)];
  return mu => {
    const slope = ratFromDouble(mu);
    const value = new Array<bigint>(graph.templateCount).fill(0n);
    for (let i = graph.topological.length - 1; i >= 0; i--) {
      const t = graph.topological[i];
      let sum = e[t] * slope.d + w[t] * slope.n;
      for (const slot of graph.slotsOf[t]) {
        let best: bigint | null = slot.required ? null : 0n;
        for (const child of slot.candidates) if (best === null || value[child] > best) best = value[child];
        sum += best ?? 0n;
      }
      value[t] = sum;
    }
    return rat(value[0], denominator * slope.d);
  };
}

/** A weight no `W` with `q(W) + slope W <= right` exceeds. `Infinity`: every weight may satisfy it. `-Infinity`: none does. */
function weightCapOf(slope: Rat, right: Rat): number {
  if (ratCmp(right, RAT_ZERO) < 0) return -Infinity;
  const reaches = (w: number): boolean => ratCmp(ratAdd(exactWeightPenalty(ratFromDouble(w)), ratMul(slope, ratFromDouble(w))), right) >= 0;
  const [s, r] = [ratToNumber(slope), ratToNumber(right)];
  let w: number;
  if (ratCmp(slope, RAT_ZERO) === 0) {
    if (ratCmp(right, HUNDRED) >= 0) return Infinity;
    if (ratCmp(right, RAT_ZERO) === 0) return TED_FREE_WEIGHT_KG;
    w = 300 / (100 - r);
  } else if (reaches(TED_FREE_WEIGHT_KG)) {
    w = r / s;
  } else {
    const b = 100 - r;
    w = (-b + Math.sqrt(b * b + 1200 * s)) / (2 * s);
  }
  if (!Number.isFinite(w)) w = TED_FREE_WEIGHT_KG;
  for (let step = 0; !reaches(w); step++) {
    if (step >= MAX_ROOT_STEPS) return Infinity;
    w = step < 4 ? nextUp(w) : w * (1 + 2 ** (step - 52));
  }
  return w;
}

/** `Infinity`: no cap (a floor of -100 or less never binds a heavy build). `-Infinity`: no build at all reaches the floor. */
export function tedWeightCap(blueprint: PhysicalBlueprint, domain: SubproblemDomain, floor: number, gearModifier: number): number {
  const tau = ratFromDouble(floor);
  const gear = ratMax(RAT_ZERO, ratAdd(RAT_ONE, ratFromDouble(gearModifier)));
  const heaviest = heaviestTree(blueprint, domain);
  const capAt = (mu: number): { mu: number; w: number } => {
    const most = mu === 0 ? ratMin(HUNDRED, heaviest(0)) : heaviest(mu);
    return { mu, w: weightCapOf(ratMul(gear, ratFromDouble(mu)), ratSub(ratMul(gear, most), tau)) };
  };
  let tried = SLOPES.map(capAt);
  for (let round = 0; round < SLOPE_ROUNDS; round++) {
    tried.sort((a, b) => a.mu - b.mu);
    const best = tried.reduce((least, c, i) => (c.w < tried[least].w ? i : least), 0);
    const midpoints = [best - 1, best].filter(i => i >= 0 && i + 1 < tried.length).map(i => (tried[i].mu + tried[i + 1].mu) / 2);
    tried = [...tried, ...midpoints.map(capAt)];
  }
  const clamped = weightCapOf(RAT_ZERO, ratSub(RAT_ZERO, tau));
  return Math.max(Math.min(...tried.map(c => c.w)), clamped);
}

/** The cap on the weight search of a request. Only `minTed` clips it: Prevent Overswing alone keeps its weight nodes, and with them its choice between tied builds. */
export function steppedFloorCap(blueprint: PhysicalBlueprint, domain: SubproblemDomain, params: Pick<SolveParams, 'minTed' | 'preventOverswing' | 'equipErgoModifier'>): number {
  const floor = params.minTed == null ? null : tedFloorOf(params);
  return floor === null ? Infinity : tedWeightCap(blueprint, domain, floor, params.equipErgoModifier ?? 0);
}
