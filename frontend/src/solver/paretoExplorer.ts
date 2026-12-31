/**
 * Pareto frontier exploration: the sweep-target generation (Phase 2.7b, ADR 0013 section 6).
 * Ported from optimizer.py:explore_pareto(); the target generation is the pre-cutover one, now exposed as a recorded schedule.
 *
 * The sweep solves one objective axis at a time with the third axis ignored, and steps a constraint on the swept axis:
 *
 *   ignore    endpoint low      endpoint high     steps (a lower bound on / an upper bound on)
 *   price     min recoil        max ergonomics    minErgonomics = e   (ergonomics axis; minimize recoil)
 *   recoil    min price         max ergonomics    minErgonomics = e   (ergonomics axis; minimize price)
 *   ergo      min recoil        min price         maxRecoilV = r      (recoil axis; minimize price)
 *
 * With TrueErgo the first two curves sweep TED instead of ergonomics: the high endpoint is the max TED (the objective reads TED), and a step sets
 * `minTed = e`. The steps share one `TedFloorSweep`, which hands knots, builds and proved bounds from floor to floor. TED can be negative, so that axis has
 * no zero end, and a minimum the user set on ergonomics stays a constraint of every target beside it.
 *
 * Builds that tie on the axis a target solves for are told apart by the other displayed axis, and only then by the ignored one ({@link IGNORED_WEIGHT}).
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
import { sweepsTed } from './exploreSweep.ts';
import { solvedTedOf } from './loadedGun.ts';
import type { ExploreAxis, ExploreRunRequest, SettledTarget, SweepSchedule, SweepTarget } from './exploreSweep.ts';
import { TedFloorSweep } from './physical/tedSweep.ts';
import { tedFloorOf } from './trueErgo.ts';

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

/** The other displayed axis at an endpoint: decides between builds that tie on the endpoint's own axis. Small enough not to collapse the frontier. */
const TB = 1e-4;
/**
 * The ignored axis, on every target: decides only between builds that tie on both displayed axes. The objective counts 1,000 roubles as much as one point of
 * ergonomics or 0.1% of recoil, so at equal small weights ({@link TB} on both, up to v3.6.8) 10,000 roubles weighed as much as 1% of recoil, and M4A1 at 100 ergonomics
 * came back with 69.5 recoil instead of 60.1. At this weight 10 million roubles weigh as much as 0.1% of recoil does at an endpoint. At 1e-9 the solver
 * missed some of those ties (`docs/stage3/explore-endpoint-weights.md`).
 */
const IGNORED_WEIGHT = 1e-8;
type Weights = SweepTarget['weights'];

/**
 * How far a step's solved constraint is loosened past its grid value. A grid value is a sum of rounded doubles and often equals, in decimals, what a
 * build gives; the validator compares exact values, so without this the build fails its own limit by about 1e-14 and is rejected. Far above that
 * rounding and far below the spacing of real builds (0.01 or more), so it never lets in a build beyond the grid value.
 */
const STEP_SLACK = 1e-9;
/** The least TED any build can have: no ergonomics and an unbounded weight. */
const LEAST_TED = -100;

/** The weights of the endpoint that is the best build on `axis`, with `ignore` the axis the curve does not show. */
function endpointWeights(axis: ExploreAxis, ignore: ExploreAxis): Weights {
  const weight = (a: ExploreAxis): number => (a === axis ? 1 : a === ignore ? IGNORED_WEIGHT : TB);
  return { ergoWeight: weight('ergo'), recoilWeight: weight('recoil'), priceWeight: weight('price') };
}

const stepWeights = (ignore: ExploreAxis): Weights =>
  (ignore === 'price' ? { ergoWeight: 0.01, recoilWeight: 1, priceWeight: IGNORED_WEIGHT }
    : ignore === 'recoil' ? { ergoWeight: 0.01, recoilWeight: IGNORED_WEIGHT, priceWeight: 1 }
      : { ergoWeight: IGNORED_WEIGHT, recoilWeight: 0.01, priceWeight: 1 });

const isAxis = (ignore: unknown): ignore is ExploreAxis => ignore === 'price' || ignore === 'recoil' || ignore === 'ergo';

/** The statistics of a settled target that produced a witness, else `null`. */
const witnessStats = (settled: SettledTarget) => (settled.outcome === 'V' && settled.response?.final_stats ? settled.response.final_stats : null);

/** One request of every kind the sweep sends (an endpoint, a step), for a solver that must be able to answer all of them. */
export function sweepKinds({ ignore, base }: ExploreRunRequest): SolveParams[] {
  if (!isAxis(ignore)) return [];
  const step = { ...base, ...stepWeights(ignore) };
  return [{ ...base, ...endpointWeights(ignore === 'recoil' ? 'price' : 'recoil', ignore) }, ignore === 'ergo' ? { ...step, maxRecoilV: base.maxRecoilV ?? 0 } : step];
}

/**
 * The recorded schedule of a sweep: the two endpoint targets, and the step generator that extends it. Single-use.
 * Endpoint `target_value`s are the ends of the swept axis the endpoint solves for (ergonomics 0 or the user's minimum to 100, recoil 0 to the user's
 * maximum or the naked recoil, TED from the request's floor or the least possible to 100); step `target_value`s are the grid values, and the constraint passed to the solve is loosened by {@link STEP_SLACK}.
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
  const tedAxis = sweepsTed(request);
  const shared: Partial<SolveParams> = tedAxis ? { tedSweep: new TedFloorSweep() } : {};
  const low = endpointWeights(ignore === 'recoil' ? 'price' : 'recoil', ignore);
  const high = endpointWeights(ignore === 'ergo' ? 'price' : 'ergo', ignore);
  const step = stepWeights(ignore);
  const stepOverrides = (value: number): Partial<SolveParams> => (tedAxis ? { ...shared, minTed: value - STEP_SLACK }
    : ergoAxis ? { minErgonomics: value - STEP_SLACK }
      : { minErgonomics, maxRecoilV: value + STEP_SLACK });
  /** The swept-axis value a witness achieves. */
  const axisValue = (s: NonNullable<ReturnType<typeof witnessStats>>): number => (tedAxis ? solvedTedOf(s) : ergoAxis ? s.ergonomics : s.recoil_vertical);

  const targets: SweepTarget[] = [
    { target_index: 0, target_value: tedAxis ? (tedFloorOf(base) ?? LEAST_TED) : ergoAxis ? Math.max(0, minErgonomics ?? 0) : 0, weights: low, overrides: { ...shared } },
    { target_index: 1, target_value: ergoAxis ? 100 : (maxRecoilV ?? nakedRecoilV), weights: high, overrides: { ...shared } },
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
        if (tedAxis) {
          // Whole-point targets from the bottom, and nothing above the best TED: a floor up there is empty.
          rangeMin = Math.floor(solvedTedOf(lowStats));
          rangeMax = highStats === null ? 100 : solvedTedOf(highStats);
          stepSize = Math.max(1, (rangeMax - rangeMin) / grid);
        } else if (ergoAxis) {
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
