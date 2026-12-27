/**
 * Pareto frontier exploration: the sweep-target generation (Phase 2.7b, ADR 0013 section 6).
 * Ported from optimizer.py:explore_pareto(); the target generation is the pre-cutover one, now exposed as a recorded schedule.
 *
 * The sweep solves one objective axis at a time with the third axis ignored, and steps a constraint on the swept axis:
 *
 *   ignore    endpoint low      endpoint high     steps (a lower bound on / an upper bound on)
 *   price     min recoil        max ergonomics    minErgonomics = e   (ergonomics axis; minimize recoil)
 *   recoil    min price         max ergonomics    minErgonomics = e   (ergonomics axis; minimize price)
 *   ergo      min recoil        min price         maxRecoilV = r      (recoil axis; maximize ergonomics)
 *
 * The two endpoints are the first two scheduled targets. After both have returned, the range between their achieved values is divided into steps
 * of `max(1, range / max(steps, 10))` (recoil axis: `range / max(steps, 10)`), and each step target is generated from the achieved value of the
 * previous one (a step whose build already reaches beyond the next grid value moves the cursor there). That is `SweepSchedule.extend`; every
 * generated target is recorded in the response's `sweep_schedule` and classified exactly once by `runExplore` (`exploreSweep.ts`).
 *
 * A schedule is single-use (the generator keeps the cursor). `buildSweepSchedule` returns a schedule with NO targets for a request that cannot
 * be swept (an unknown weapon or axis, a non-finite `steps`); `runExplore` reports that as `invalid` with no points and no solve.
 */

import type { SolveParams } from './types.ts';
import type { ExploreAxis, ExploreRunRequest, SettledTarget, SweepSchedule, SweepTarget } from './exploreSweep.ts';

const gunOf = (base: Pick<SolveParams, 'weaponId' | 'itemLookup'>) => {
  const weapon = Object.hasOwn(base.itemLookup, base.weaponId) ? base.itemLookup[base.weaponId] : undefined;
  return weapon !== undefined && weapon.type === 'gun' ? weapon : null;
};

/**
 * The request of a sweep, as `runExplore` reads it: the normalized Optimize domain every target is solved under (`base`, whose precision flags
 * and stash every point echoes), the swept axis, the grid and the weapon's naked recoil. `steps` is the caller's raw value; the grid defaults it.
 */
export function exploreRunRequest(base: SolveParams, ignore: ExploreAxis, steps?: number): ExploreRunRequest {
  const weapon = gunOf(base);
  return {
    ignore,
    steps,
    base,
    precisionRequest: base.precisionRequest ?? (base.preciseMode ? 'precise' : 'fast'),
    ...(base.preciseMode === undefined ? {} : { preciseMode: base.preciseMode }),
    nakedRecoilV: weapon === null ? 0 : weapon.stats.naked_recoil_v,
  };
}

// Tiny tiebreaker on the secondary weights: the pre-cutover sweep weights, kept so the generated targets are unchanged. Must be small enough not
// to collapse the Pareto frontier.
const TB = 0.0001;
type Weights = SweepTarget['weights'];

/**
 * How far a step's solved constraint is loosened past its grid value. A grid value is a sum of rounded doubles and often equals, in decimals, what a
 * build gives; the validator compares exact values, so without this the build fails its own limit by about 1e-14 and is rejected. Far above that
 * rounding and far below the spacing of real builds (0.01 or more), so it never lets in a build beyond the grid value.
 */
const STEP_SLACK = 1e-9;
const RECOIL_WEIGHTS: Weights = { ergoWeight: TB, recoilWeight: 1, priceWeight: TB };
const ERGO_WEIGHTS: Weights = { ergoWeight: 1, recoilWeight: TB, priceWeight: TB };
const PRICE_WEIGHTS: Weights = { ergoWeight: TB, recoilWeight: TB, priceWeight: 1 };

const isAxis = (ignore: unknown): ignore is ExploreAxis => ignore === 'price' || ignore === 'recoil' || ignore === 'ergo';

/** The statistics of a settled target that produced a witness, else `null`. */
const witnessStats = (settled: SettledTarget) => (settled.outcome === 'V' && settled.response?.final_stats ? settled.response.final_stats : null);

/**
 * The recorded schedule of a sweep: the two endpoint targets, and the step generator that extends it. Single-use.
 * Endpoint `target_value`s are the ends of the swept axis the endpoint solves for (ergonomics 0 or the user's minimum to 100, recoil 0 to the user's
 * maximum or the naked recoil); step `target_value`s are the grid values, and the constraint passed to the solve is loosened by {@link STEP_SLACK}.
 */
export function buildSweepSchedule(request: ExploreRunRequest): SweepSchedule {
  const none: SweepSchedule = { targets: [] };
  const { ignore, base } = request;
  const weapon = gunOf(base);
  if (weapon === null || !isAxis(ignore)) return none;
  const stepsRaw = request.steps ?? 10;
  if (typeof stepsRaw !== 'number' || !Number.isFinite(stepsRaw)) return none;
  const grid = Math.max(stepsRaw, 10);
  const { minErgonomics, maxRecoilV } = base;
  const nakedRecoilV = Number.isFinite(weapon.stats.naked_recoil_v) ? weapon.stats.naked_recoil_v : 0;

  const ergoAxis = ignore !== 'ergo';
  const low = ignore === 'price' ? RECOIL_WEIGHTS : ignore === 'recoil' ? PRICE_WEIGHTS : RECOIL_WEIGHTS;
  const high = ignore === 'ergo' ? PRICE_WEIGHTS : ERGO_WEIGHTS;
  const step: Weights = ignore === 'price' ? { ergoWeight: 0.01, recoilWeight: 1, priceWeight: TB }
    : ignore === 'recoil' ? { ergoWeight: 0.01, recoilWeight: TB, priceWeight: 1 }
      : { ergoWeight: TB, recoilWeight: 0.01, priceWeight: 1 };
  const stepOverrides = (value: number): Partial<SolveParams> => (ergoAxis ? { minErgonomics: value - STEP_SLACK } : { minErgonomics, maxRecoilV: value + STEP_SLACK });
  /** The swept-axis value a witness achieves. */
  const axisValue = (s: NonNullable<ReturnType<typeof witnessStats>>): number => (ergoAxis ? s.ergonomics : s.recoil_vertical);

  const targets: SweepTarget[] = [
    { target_index: 0, target_value: ergoAxis ? Math.max(0, minErgonomics ?? 0) : 0, weights: low, overrides: {} },
    { target_index: 1, target_value: ergoAxis ? 100 : (maxRecoilV ?? nakedRecoilV), weights: high, overrides: {} },
  ];

  let cursor = NaN;
  let rangeMax = NaN;
  let stepSize = NaN;
  let ready = false;
  const nextStep = (index: number): SweepTarget[] => {
    cursor += stepSize;
    // A grid value that reaches the end of the range up to rounding is the end, which the endpoint already solved.
    if (!(cursor < rangeMax - STEP_SLACK)) return [];
    return [{ target_index: index, target_value: cursor, weights: step, overrides: stepOverrides(cursor) }];
  };

  return {
    targets,
    extend(settled) {
      const n = settled.length;
      if (n === 1) return [];
      if (n === 2) {
        const lowStats = witnessStats(settled[0]);
        if (lowStats === null) return [];
        const highStats = witnessStats(settled[1]);
        let rangeMin: number;
        if (ergoAxis) {
          rangeMin = Math.floor(lowStats.ergonomics);
          rangeMax = highStats === null ? 100 : Math.ceil(highStats.ergonomics);
          if (minErgonomics != null) rangeMin = Math.max(rangeMin, minErgonomics);
          rangeMin = Math.max(0, rangeMin);
          rangeMax = Math.min(100, rangeMax);
          if (rangeMax <= rangeMin) rangeMax = rangeMin + 1;
          stepSize = Math.max(1, (rangeMax - rangeMin) / grid);
        } else {
          rangeMin = lowStats.recoil_vertical;
          rangeMax = highStats === null ? nakedRecoilV : highStats.recoil_vertical;
          if (maxRecoilV != null) rangeMax = Math.min(rangeMax, maxRecoilV);
          if (rangeMax <= rangeMin) rangeMax = rangeMin + 1;
          stepSize = (rangeMax - rangeMin) / grid;
        }
        if (![rangeMin, rangeMax, stepSize].every(Number.isFinite) || !(stepSize > 0)) return [];
        cursor = rangeMin;
        ready = true;
        return nextStep(n);
      }
      if (!ready) return [];
      const achieved = witnessStats(settled[n - 1]);
      if (achieved !== null) {
        const value = axisValue(achieved);
        if (value > cursor + STEP_SLACK) cursor = value;
      }
      return nextStep(n);
    },
  };
}
