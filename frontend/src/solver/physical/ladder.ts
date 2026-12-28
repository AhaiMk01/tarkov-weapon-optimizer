/**
 * The weight penalty q(W) = max(0, 100 - 300 / W) as one piecewise-linear lower envelope over a whole weight range, for a single MILP
 * (`docs/proofs/count-model.md` section 23).
 *
 * Knots lie on a 2^-40 kg grid and their penalties on a 2^-44 point grid, rounded down, so every coefficient the model writes (a difference of two knots) is an
 * exact double. q is concave above 3 kg, so the chord between two knots on or below q is on or below q between them. Up to 3 kg q is 0.
 *
 * {@link proveLadder} proves all of it in exact rationals for the range a model covers, the last knot included. A ladder that stopped short of the range would
 * silently cap the weight: a build just above its last knot would be lost, and the solve would still come back certified.
 */

import { PhysicalModelError } from './errors';
import { RAT_ZERO, ratAdd, ratCmp, ratDiv, ratFromDouble, ratMax, ratMul, ratSub, type Rat } from './exact';
import { ratRoundDown, ratRoundUp } from './rational';
import { exactWeightPenalty, TED_FREE_WEIGHT_KG } from './spatial';

export interface Knot {
  /** Weight, kilograms. */
  readonly w: number;
  /** The penalty charged there, points: at most q(w). */
  readonly q: number;
}

export interface PenaltyLadder {
  /** Where the ladder starts, kilograms. */
  readonly base: number;
  /** Kilograms after `base` that carry no penalty (0 when the range starts above 3 kg). */
  readonly knee: number;
  /** Ascending; `knots[0].w = base + knee`. A single knot means the whole range is free. */
  readonly knots: readonly Knot[];
}

/** A ladder proved on `[weightMin, weightMax]`, as the model's proof record carries it. */
export interface LadderProof extends PenaltyLadder {
  readonly weightMin: number;
  readonly weightMax: number;
  /** The largest `q(w) - q` over the knots, points, rounded up: what rounding the penalties down costs. */
  readonly shift: number;
}

const WEIGHT_GRID = 2 ** 40;
const PENALTY_GRID = 2 ** 44;
/** Two knots are never closer than this (kilograms): a narrower rung has coefficients near the solver's drop tolerance. */
export const MIN_RUNG = 2 ** -20;

const gridDown = (w: number): number => Math.floor(w * WEIGHT_GRID) / WEIGHT_GRID;
const gridUp = (w: number): number => Math.ceil(w * WEIGHT_GRID) / WEIGHT_GRID;
const knotAt = (w: number): Knot => ({ w, q: Math.floor(ratRoundDown(exactWeightPenalty(ratFromDouble(w))) * PENALTY_GRID) / PENALTY_GRID });

/**
 * A ladder over [lo, hi] with `rungs` rungs evenly spaced in W^(-1/2), which gives every chord the same largest gap 300 (a^(-1/2) - b^(-1/2))^2, plus a knot at
 * every weight of `extra` (where earlier solves met the envelope's slack). A regular knot yields to an extra one it is too close to.
 */
export function penaltyLadder(lo: number, hi: number, rungs: number, extra: readonly number[] = []): PenaltyLadder {
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || !(lo <= hi)) throw new RangeError(`weight interval [${lo}, ${hi}] is empty or not finite`);
  // The free range keeps at least one rung's width, so its coefficient is never a sliver.
  const base = lo <= TED_FREE_WEIGHT_KG ? Math.min(gridDown(lo), TED_FREE_WEIGHT_KG - MIN_RUNG) : gridDown(lo);
  if (hi <= TED_FREE_WEIGHT_KG) return { base, knee: TED_FREE_WEIGHT_KG - base, knots: [{ w: TED_FREE_WEIGHT_KG, q: 0 }] };
  const first = Math.max(TED_FREE_WEIGHT_KG, base);
  const top = Math.max(gridUp(hi), first + MIN_RUNG);
  const a = first ** -0.5;
  const b = top ** -0.5;
  const regular = Array.from({ length: Math.max(0, rungs - 1) }, (_, i) => gridDown((a + ((b - a) * (i + 1)) / rungs) ** -2));
  const inner: number[] = [];
  for (const w of [...extra.map(gridDown), ...regular]) {
    if (w - first >= MIN_RUNG && top - w >= MIN_RUNG && inner.every(x => Math.abs(x - w) >= MIN_RUNG)) inner.push(w);
  }
  return { base, knee: first - base, knots: [first, ...inner.sort((x, y) => x - y), top].map(knotAt) };
}

/** The penalty the model charges at an exact weight of the ladder's range. */
export function ladderPenalty(ladder: PenaltyLadder, w: Rat): Rat {
  const { knots } = ladder;
  const above = knots.findIndex(k => ratCmp(w, ratFromDouble(k.w)) <= 0);
  if (above === 0) return ratFromDouble(knots[0].q);
  if (above < 0) return ratFromDouble(knots[knots.length - 1].q);
  const [p, k] = [knots[above - 1], knots[above]];
  const slope = ratDiv(ratSub(ratFromDouble(k.q), ratFromDouble(p.q)), ratSub(ratFromDouble(k.w), ratFromDouble(p.w)));
  return ratAdd(ratFromDouble(p.q), ratMul(slope, ratSub(w, ratFromDouble(p.w))));
}

/** A ladder as exact rationals, whoever built it: from its own knots here, from the rows HiGHS parsed in `nativeProof.ts`. */
export interface ExactLadder {
  base: Rat;
  knee: Rat;
  knots: readonly { w: Rat; q: Rat }[];
}

/** Why the ladder is not a lower envelope of q that covers `[weightMin, weightMax]`, or `null` when it is. Exact. */
export function ladderDefect({ base, knee, knots }: ExactLadder, weightMin: number, weightMax: number): string | null {
  const free = ratFromDouble(TED_FREE_WEIGHT_KG);
  if (knots.length === 0) return 'it has no knot';
  if (ratCmp(knee, RAT_ZERO) < 0) return 'the free range is negative';
  if (ratCmp(ratAdd(base, knee), knots[0].w) !== 0) return 'the free range does not end at the first knot';
  if (ratCmp(base, ratFromDouble(weightMin)) > 0) return 'it starts above the lower end of the range';
  if (ratCmp(knots[knots.length - 1].w, ratFromDouble(weightMax)) < 0) return 'the last knot is below the upper end of the range';
  if (ratCmp(knee, RAT_ZERO) > 0 && ratCmp(knots[0].q, RAT_ZERO) > 0) return 'the free range is charged';
  if (knots.length === 1 && ratCmp(knots[0].w, free) > 0) return 'it has no rung above 3 kg';
  if (knots.length > 1 && ratCmp(knots[0].w, free) < 0) return 'a rung crosses 3 kg';
  for (const [i, k] of knots.entries()) {
    if (i > 0 && ratCmp(k.w, knots[i - 1].w) <= 0) return 'the knots are not ascending';
    if (ratCmp(k.q, exactWeightPenalty(k.w)) > 0) return `knot ${i} is above q`;
  }
  return null;
}

/** The proof record of a ladder on [lo, hi]; throws when it is no lower envelope there or a difference of two knots is not a double. */
export function proveLadder(ladder: PenaltyLadder, lo: number, hi: number): LadderProof {
  const { base, knee, knots } = ladder;
  const exact = knots.map(k => ({ w: ratFromDouble(k.w), q: ratFromDouble(k.q) }));
  const representable = (x: Rat, y: Rat, d: number): boolean => ratCmp(ratSub(x, y), ratFromDouble(d)) === 0;
  const defect = ladderDefect({ base: ratFromDouble(base), knee: ratFromDouble(knee), knots: exact }, lo, hi)
    ?? (exact.every((k, i) => i === 0 || (representable(k.w, exact[i - 1].w, knots[i].w - knots[i - 1].w) && representable(k.q, exact[i - 1].q, knots[i].q - knots[i - 1].q)))
      ? null : 'a difference of two knots is not a double');
  if (defect !== null) throw new PhysicalModelError('INVALID_REQUEST', `The weight ladder is not a lower envelope on [${lo}, ${hi}]: ${defect}`, { lo, hi });
  const shift = exact.map(k => ratSub(exactWeightPenalty(k.w), k.q)).reduce((x, y) => ratMax(x, y), RAT_ZERO);
  return { base, knee, knots, weightMin: lo, weightMax: hi, shift: ratRoundUp(shift) };
}

/** The columns and rows of a ladder in the model: written by `specializeFast.ts`, read back by `nativeProof.ts`. */
export const LADDER = {
  prefix: 'lad_',
  free: 'lad_free',
  fill: (k: number): string => `lad_s_${k}`,
  open: (k: number): string => `lad_z_${k}`,
  weightRow: 'lad_weight',
  tedRow: 'ted_def',
  fullRow: (k: number): string => `lad_full_${k}`,
  openRow: (k: number): string => `lad_open_${k}`,
} as const;
