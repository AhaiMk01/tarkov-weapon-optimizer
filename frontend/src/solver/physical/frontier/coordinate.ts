/**
 * Lossless additive statistics.
 *
 * A build's ergonomics, weight and cost are sums of binary64 leaves. Each leaf is a dyadic rational, so a common power of two makes every leaf a whole
 * number, but those numbers need 60 to 110 bits. This module maps them to doubles that ADD exactly and COMPARE exactly, with no rounding anywhere:
 *
 *   x * unit * 2^k = hi * 2^k + lo        (hi: the nearest decimal-lattice point, lo: the leaf's binary64 residual, both whole)
 *
 * When the residuals of any one build cannot sum to half a lattice step (|sum lo| < 2^(k-1), checked by a tree DP), the order of the exact sums is the
 * lexicographic order of (sum hi, sum lo). Then `code = hi * S + lo`, S > 2 max |sum lo|, is additive, injective and order preserving on every reachable sum.
 * The decimal unit is a compression hint only. A leaf off the lattice just has a larger residual. A leaf that fits no code is refused, never rounded.
 */
import { rat, ratFromDouble, ratMul, ratToNumber, type Rat } from '../exact';

/** The request is outside what the frontier DP states exactly. Not an error: the Precise MILP takes it. */
export class NotApplicable extends Error {}

/** max over all partial builds of the sum of nonnegative per-template values. */
export type TreeMax = (values: readonly bigint[]) => bigint;

/** Sums stay below 2^51, so the difference of two sums and `code / S` in `approx` keep the exact lattice point. At 2^53 the quotient can round past it. */
const LIMIT_BITS = 51n;
const LIMIT = 2n ** LIMIT_BITS;
const abs = (x: bigint): bigint => (x < 0n ? -x : x);
const gcd = (a: bigint, b: bigint): bigint => { let x = abs(a), y = abs(b); while (y !== 0n) [x, y] = [y, x % y]; return x; };
const floorDiv = (a: bigint, b: bigint): bigint => { const q = a / b; return a % b !== 0n && (a < 0n) !== (b < 0n) ? q - 1n : q; };
/** The nearest whole number of n / d (d > 0). */
const nearest = (n: bigint, d: bigint): bigint => floorDiv(2n * n + d, 2n * d);

/** Rationals as whole numbers over one common denominator. */
export function wholes(values: readonly Rat[]): { whole: bigint[]; denominator: bigint } {
  let denominator = 1n;
  for (const v of values) denominator = (denominator / gcd(denominator, v.d)) * v.d;
  return { whole: values.map(v => v.n * (denominator / v.d)), denominator };
}

/** A statistic held in one double per label. */
export interface Coordinate {
  readonly codes: Float64Array;
  /** The exact statistic of a sum of codes. */
  exact(code: number): Rat;
  /** The statistic as a double, off by a few ulps of itself: for prefilters that leave near ties to `exact`. */
  approx(code: number): number;
}

export function coordinate(what: string, leaves: readonly number[], units: readonly number[], treeMax: TreeMax): Coordinate {
  const { whole, denominator } = wholes(leaves.map(ratFromDouble));
  let best: { codes: bigint[]; step: bigint; residual: bigint; grain: bigint; unit: bigint; total: bigint } | null = null;
  for (const u of units) {
    const unit = BigInt(u);
    const hi = whole.map(x => nearest(x * unit, denominator));
    const lo = whole.map((x, t) => x * unit - hi[t] * denominator);
    const grain = lo.reduce(gcd, 0n) || 1n;
    const residual = treeMax(lo.map(x => abs(x) / grain));
    if (2n * residual * grain >= denominator && residual > 0n) continue; // the residuals could carry into the lattice part
    const step = 2n * residual + 1n;
    const codes = hi.map((h, t) => h * step + lo[t] / grain);
    const total = treeMax(codes.map(abs));
    if (total < LIMIT && (best === null || total < best.total)) best = { codes, step, residual, grain, unit, total };
  }
  if (best === null) throw new NotApplicable(`${what}: the leaves need more than ${LIMIT_BITS} bits together`);
  const { codes, step, residual, grain, unit } = best;
  const exact = (code: number): Rat => {
    const c = BigInt(code);
    const hi = floorDiv(c + residual, step);
    return rat(hi * denominator + (c - hi * step) * grain, unit * denominator);
  };
  const S = Number(step), R = Number(residual), u = Number(unit), restScale = ratToNumber(rat(grain, denominator));
  const approx = (code: number): number => {
    let hi = Math.round(code / S), lo = code - hi * S;
    if (lo > R) { hi++; lo -= S; } else if (lo < -R) { hi--; lo += S; }
    return (hi + lo * restScale) / u;
  };
  return { codes: Float64Array.from(codes, Number), exact, approx };
}

/**
 * A cost r x (recoil modifier sum) + p x (roubles) with both parts present needs about 100 bits: a decimal head, and a residual in two canonical limbs
 * `mid * 2^BITS + low`, low in [-HALF, HALF). Adding labels adds limbs and carries low into mid, so equal residuals have equal limbs.
 */
export const LOW_BITS = 50n;
export const LOW_BASE = 2 ** 50;
export const LOW_HALF = 2 ** 49;

export interface SplitCost { head: number; mid: number; low: number }
export interface CostCoordinate {
  /** Null limbs: the head alone is exact. */
  readonly head: Float64Array;
  readonly mid: Float64Array | null;
  readonly low: Float64Array | null;
  /** The exact cost, in score units, of a sum of limbs. */
  exact(cost: SplitCost): Rat;
  approx(cost: SplitCost): number;
  /** The limbs of `cost`, an extra charge in the same score units (a further copy of a part the base supplies once). */
  split(cost: Rat): SplitCost;
}

const lowOf = (x: bigint): { mid: bigint; low: bigint } => { const mid = nearest(x, 1n << LOW_BITS); return { mid, low: x - (mid << LOW_BITS) }; };

/** `unit`: score units x unit is whole for decimal data. `extras`: every charge `split` may be asked for, and how often one build can pay it. */
export function splitCost(costs: readonly Rat[], unit: bigint, extras: readonly { charge: Rat; times: number }[], treeMax: TreeMax): CostCoordinate {
  const all = [...costs, ...extras.map(x => x.charge)];
  const { whole, denominator } = wholes(all);
  const parts = whole.map(x => { const head = nearest(x * unit, denominator); const rest = x * unit - head * denominator; return { head, rest }; });
  const grain = parts.reduce((g, p) => gcd(g, p.rest), 0n) || 1n;
  const own = parts.slice(0, costs.length), extra = parts.slice(costs.length);
  const bound = (f: (p: { head: bigint; rest: bigint }) => bigint): bigint => treeMax(own.map(p => abs(f(p)))) + extra.reduce((s, p, i) => s + abs(f(p)) * BigInt(extras[i].times), 0n);
  const residual = bound(p => p.rest);
  if (2n * residual >= denominator && residual > 0n) throw new NotApplicable('cost: the binary64 residuals could reach half a lattice step');
  if (bound(p => p.head) >= LIMIT) throw new NotApplicable(`cost: the head needs more than ${LIMIT_BITS} bits`);
  if (residual / grain >= LIMIT << (LOW_BITS - 2n)) throw new NotApplicable('cost: the residual needs more than two limbs');
  const limbs = (p: { head: bigint; rest: bigint }): SplitCost => { const { mid, low } = lowOf(p.rest / grain); return { head: Number(p.head), mid: Number(mid), low: Number(low) }; };
  const split = new Map(extras.map(({ charge }, i) => [`${charge.n}/${charge.d}`, limbs(extra[i])]));
  const own3 = own.map(limbs);
  const flat = residual === 0n;
  const restScale = ratToNumber(rat(grain, denominator));
  return {
    head: Float64Array.from(own3, l => l.head),
    mid: flat ? null : Float64Array.from(own3, l => l.mid),
    low: flat ? null : Float64Array.from(own3, l => l.low),
    exact: c => rat(BigInt(c.head) * denominator + ((BigInt(c.mid) << LOW_BITS) + BigInt(c.low)) * grain, unit * denominator),
    approx: c => (c.head + (c.mid * LOW_BASE + c.low) * restScale) / Number(unit),
    split: r => { const l = split.get(`${r.n}/${r.d}`); if (l === undefined) throw new Error('an extra charge the cost coordinate was not built for'); return l; },
  };
}

/** A cost with one part only (recoil or roubles) is ordered by that statistic alone; its coefficient is applied when a label is scored. */
export function singleCost(c: Coordinate, coefficient: Rat): CostCoordinate {
  const factor = ratToNumber(coefficient);
  return {
    head: c.codes, mid: null, low: null,
    exact: cost => ratMul(coefficient, c.exact(cost.head)),
    approx: cost => factor * c.approx(cost.head),
    split: () => { throw new Error('a single-part cost has no extra charge'); },
  };
}

/** The shortest decimal text of a double as a denominator: the smallest power of ten that makes it whole. */
export function decimalDenominator(x: number): bigint {
  const [m, e = '0'] = x.toString().split('e');
  const digits = (m.split('.')[1] ?? '').length - Number(e);
  return digits > 0 ? 10n ** BigInt(digits) : 1n;
}
