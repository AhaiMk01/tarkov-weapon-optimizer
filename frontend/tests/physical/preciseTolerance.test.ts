/**
 * The Precise default tolerance (owner decision 2026-12-27, `resolvePreciseTolerance`, docs/stage3/precise-weight-tolerance.md): which requests get a
 * weight-scaled one, and that a dual bound raised by the native integrality slack no longer withholds the certificate of a proved optimum.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCompatibilityMap } from '../../src/solver/compatibilityMap';
import type { NativeResult } from '../../src/solver/native';
import { nativeSolve } from '../../src/solver/physical/nativeSolve';
import type { SolveFn } from '../../src/solver/physical/nativeSolve';
import { DEFAULT_OBJECTIVE_TOLERANCE, PRECISE_TOLERANCE_PER_WEIGHT, resolvePreciseTolerance, solvePrecise } from '../../src/solver/physical/solvePrecise';
import { PRECISE_PAYOFF_TOLERANCE, solve } from '../../src/solver/solver';
import type { SolveParams } from '../../src/solver/types';
import { loadPinned, pinnedSkip } from '../native/evidence/pinned';
import { gun, lookupOf, mod, slot, WEAPON } from './lpFixtures';

const weighted = (ergoWeight: number, recoilWeight: number, priceWeight: number) => ({ ergoWeight, recoilWeight, priceWeight });
const near = (actual: number, expected: number): void => assert.ok(Math.abs(actual - expected) < 1e-15, `${actual} is not ${expected}`);

test('weights up to 50 keep the shared default; above, the largest weight sets the tolerance', () => {
  for (const [e, r, p] of [[1, 1, 0], [33, 34, 33], [50, 50, 0], [0, 0, 0]]) assert.equal(resolvePreciseTolerance(weighted(e, r, p)), DEFAULT_OBJECTIVE_TOLERANCE, `${e}/${r}/${p}`);
  for (const axis of [weighted(100, 0, 0), weighted(0, 100, 0), weighted(0, 0, 100), weighted(100, 100, 100)]) near(resolvePreciseTolerance(axis), 2e-5);
  near(resolvePreciseTolerance(weighted(1, 98, 1)), 1.96e-5);
  near(PRECISE_PAYOFF_TOLERANCE, 2e-5);
});

test('the weights are the ones the objective reads: a negative weight counts 0, an omitted or non-finite one never raises the tolerance', () => {
  assert.equal(resolvePreciseTolerance(weighted(-100, 1, 0)), DEFAULT_OBJECTIVE_TOLERANCE);
  assert.equal(resolvePreciseTolerance({}), DEFAULT_OBJECTIVE_TOLERANCE);
  for (const bad of [Number.NaN, Number.POSITIVE_INFINITY]) assert.equal(resolvePreciseTolerance(weighted(bad, 1, 0)), DEFAULT_OBJECTIVE_TOLERANCE, String(bad));
});

test('a requested tolerance is used as given, and a Tchebycheff score, which the weight sum divides, keeps the shared default', () => {
  for (const objectiveTolerance of [0, 1e-9, 1e-5, 1e-3]) assert.equal(resolvePreciseTolerance({ ...weighted(0, 100, 0), objectiveTolerance }), objectiveTolerance);
  for (const invalid of [Number.NaN, -1, Number.POSITIVE_INFINITY]) near(resolvePreciseTolerance({ ...weighted(0, 100, 0), objectiveTolerance: invalid }), 2e-5);
  assert.equal(resolvePreciseTolerance({ ...weighted(1, 98, 1), useTchebycheff: true }), DEFAULT_OBJECTIVE_TOLERANCE);
});

test('a bound raised by 1.58e-7 per unit of weight, the most measured on a real gun, still certifies at weight 100; one raised past the rule does not', async () => {
  const lookup = lookupOf(gun(WEAPON, { weight: 1, ergo: 0, slots: [slot('choice', ['a', 'b'], true)] }), ['a', mod('a', { weight: 1, ergo: 10 })], ['b', mod('b', { weight: 1, ergo: 25 })]);
  const raisedBy = (by: number): SolveFn => async (lp, options, extras) => {
    const real = await nativeSolve(lp, options, extras);
    return { ...real, mipDualBound: (real.mipDualBound as number) + by } as NativeResult;
  };
  const run = async (perWeight: number, objectiveTolerance?: number) => {
    const params: SolveParams = { weaponId: WEAPON, itemLookup: lookup, compatibilityMap: buildCompatibilityMap(WEAPON, lookup), ...weighted(100, 0, 0), objectiveTolerance };
    const result = await solvePrecise({ params, deadline: performance.now() + 60_000, solve: raisedBy(100 * perWeight) });
    assert.equal(result.kind, 'build');
    return result as Extract<typeof result, { kind: 'build' }>;
  };
  const real = await run(1.58e-7);
  assert.equal(real.certified, true);
  assert.equal(real.outcome.status, 'optimal');
  assert.ok((real.summary.bounds.gap as number) > DEFAULT_OBJECTIVE_TOLERANCE && (real.summary.bounds.gap as number) <= real.summary.tolerance);
  assert.equal((await run(1.58e-7, DEFAULT_OBJECTIVE_TOLERANCE)).certified, false, 'the fixed tolerance withheld it');
  assert.equal((await run(1.5 * PRECISE_TOLERANCE_PER_WEIGHT)).certified, false);
});

test('pinned capture: the guns whose recoil optimum was withheld are certified at weight 100, and their Sweet Spot returns a build', { skip: pinnedSkip, timeout: 120_000 }, async () => {
  const { lookup, gunsNamed } = loadPinned();
  const market = { fleaAvailable: true, barterAvailable: false, playerLevel: 50, traderLevels: { prapor: 4, skier: 4, peacekeeper: 4, mechanic: 4, jaeger: 4, ref: 4 } };
  for (const { id, shortName } of ['Mk 16', 'Mk 17', 'X-17'].flatMap(gunsNamed)) {
    const base: SolveParams = { weaponId: id, itemLookup: lookup, compatibilityMap: buildCompatibilityMap(id, lookup), ...market, ...weighted(0, 100, 0), preciseMode: true, timeLimitMs: 60_000, exactSolver: { kind: 'milp' } };
    const recoil = await solve(base);
    assert.equal(recoil.physical_certificate, 'certified_optimal', `${shortName} ${id}: ${String(recoil.reason)}`);
    const fixed = await solve({ ...base, objectiveTolerance: DEFAULT_OBJECTIVE_TOLERANCE });
    assert.equal(fixed.objective_value, recoil.objective_value, `${shortName} ${id}: the same optimum`);
    const sweet = await solve({ ...base, ...weighted(33, 34, 33), useTchebycheff: true });
    assert.equal(sweet.physical_certificate, 'certified_optimal', `${shortName} ${id} Sweet Spot: ${String(sweet.reason)}`);
  }
});
