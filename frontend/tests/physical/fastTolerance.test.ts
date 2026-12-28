/**
 * The Fast TED default tolerance (owner decision 2026-10-27, `resolveFastTolerance`): which requests get it, how large it is, and that a Fast TED solve runs
 * HiGHS at the uncapped native gap while every other solve keeps the capped one.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { HighsOptions } from '../../src/solver/native';
import { fastTedNativeSolveOptions, nativeSolve, nativeSolveOptions } from '../../src/solver/physical/nativeSolve';
import type { SolveFn } from '../../src/solver/physical/nativeSolve';
import { FAST_TED_PAYOFF_TOLERANCE, FAST_TED_PRICE_TOLERANCE, FAST_TED_TCHEBYCHEFF_TOLERANCE, FAST_TED_TOLERANCE_PER_WEIGHT, resolveFastTolerance, solveFast } from '../../src/solver/physical/solveFast';
import { DEFAULT_OBJECTIVE_TOLERANCE, solvePrecise } from '../../src/solver/physical/solvePrecise';
import { randomTedWorld, randomWorld } from './randomWorlds';

const weights = { ergoWeight: 1, recoilWeight: 1, priceWeight: 0.5 };

test('a request that reads no TED keeps the shared default', () => {
  assert.deepEqual(resolveFastTolerance({ ...weights }), { tolerance: DEFAULT_OBJECTIVE_TOLERANCE, tedDefault: false });
  assert.deepEqual(resolveFastTolerance({ ...weights, useTchebycheff: true }), { tolerance: DEFAULT_OBJECTIVE_TOLERANCE, tedDefault: false });
});

test('a TED request scales its tolerance with the summed weights; Tchebycheff gets its own', () => {
  const plain = resolveFastTolerance({ ...weights, useTrueErgo: true });
  assert.equal(plain.tedDefault, true);
  assert.ok(Math.abs(plain.tolerance - FAST_TED_TOLERANCE_PER_WEIGHT * 2.5) < 1e-12);
  // 0.1 TED points at an ergonomics weight of 100.
  assert.equal(resolveFastTolerance({ ergoWeight: 100, recoilWeight: 0, priceWeight: 0, preventOverswing: true }).tolerance, 10);
  assert.deepEqual(resolveFastTolerance({ ...weights, useTrueErgo: true, useTchebycheff: true }), { tolerance: FAST_TED_TCHEBYCHEFF_TOLERANCE, tedDefault: true });
  // Never below the shared default (tiny weights).
  assert.equal(resolveFastTolerance({ ergoWeight: 1e-6, recoilWeight: 0, priceWeight: 0, useTrueErgo: true }).tolerance, DEFAULT_OBJECTIVE_TOLERANCE);
});

test('the summed weights are the ones the objective reads: a negative weight counts 0, an omitted one its default', () => {
  // Ergonomics 1, recoil ignored (negative), price 0.5: 0.15, not 0.35.
  const ignored = resolveFastTolerance({ ergoWeight: 1, recoilWeight: -2, priceWeight: 0.5, useTrueErgo: true });
  assert.ok(Math.abs(ignored.tolerance - FAST_TED_TOLERANCE_PER_WEIGHT * 1.5) < 1e-12, String(ignored.tolerance));
  // Omitted weights are the objective's defaults (1 / 1 / 0), exactly as if given.
  const omitted = resolveFastTolerance({ useTrueErgo: true });
  assert.deepEqual(omitted, resolveFastTolerance({ ergoWeight: 1, recoilWeight: 1, priceWeight: 0, useTrueErgo: true }));
  assert.ok(Math.abs(omitted.tolerance - FAST_TED_TOLERANCE_PER_WEIGHT * 2) < 1e-12, String(omitted.tolerance));
  // Every weight ignored: never below the shared default.
  assert.equal(resolveFastTolerance({ ergoWeight: -1, recoilWeight: -1, priceWeight: -1, preventOverswing: true }).tolerance, DEFAULT_OBJECTIVE_TOLERANCE);
});

test('a small price weight caps the tolerance at 1,000 roubles of price; no price weight leaves it alone', () => {
  // What the UI sends for "pure ergonomics" and for 60 / 40 / 0 (`optimizeRequestOf`).
  assert.equal(resolveFastTolerance({ ergoWeight: 100, recoilWeight: 1e-4, priceWeight: 1e-2, useTrueErgo: true }).tolerance, FAST_TED_PRICE_TOLERANCE * 1e-2);
  assert.equal(resolveFastTolerance({ ergoWeight: 60, recoilWeight: 40, priceWeight: 6e-3, preventOverswing: true }).tolerance, FAST_TED_PRICE_TOLERANCE * 6e-3);
  assert.equal(resolveFastTolerance({ ergoWeight: 33, recoilWeight: 34, priceWeight: 33, useTrueErgo: true }).tolerance, FAST_TED_TOLERANCE_PER_WEIGHT * 100);
  assert.equal(resolveFastTolerance({ ergoWeight: 60, recoilWeight: 40, priceWeight: 0, useTrueErgo: true }).tolerance, FAST_TED_TOLERANCE_PER_WEIGHT * 100);
});

test('a payoff endpoint gets its own, finer TED tolerance; without TED it keeps the shared default', () => {
  const recoil = { ergoWeight: 1e-3, recoilWeight: 100, priceWeight: 1e-1 };
  assert.deepEqual(resolveFastTolerance({ ...recoil, useTrueErgo: true }, true), { tolerance: FAST_TED_PAYOFF_TOLERANCE, tedDefault: true });
  assert.deepEqual(resolveFastTolerance({ ...recoil, preventOverswing: true }, true), { tolerance: FAST_TED_PAYOFF_TOLERANCE, tedDefault: true });
  assert.deepEqual(resolveFastTolerance(recoil, true), { tolerance: DEFAULT_OBJECTIVE_TOLERANCE, tedDefault: false });
  assert.deepEqual(resolveFastTolerance({ ...recoil, useTrueErgo: true, objectiveTolerance: 1e-2 }, true), { tolerance: 1e-2, tedDefault: false }, 'an explicit tolerance wins');
});

test('pure ergonomics with a price tie-break: Fast is within 1,000 roubles of the certified best', { timeout: 300_000 }, async () => {
  let compared = 0;
  for (let seed = 1; seed <= 60; seed++) {
    // Repeated parts allowed, so both modes choose from the same builds.
    const params = { ...randomTedWorld(seed).params, useTrueErgo: true, ergoWeight: 100, recoilWeight: 1e-4, priceWeight: 1e-2, useTchebycheff: false, objectiveTolerance: undefined, allowRepeatedParts: true };
    const fast = await solveFast({ params, deadline: performance.now() + 60_000, presolve: 'off' });
    const best = await solvePrecise({ params, deadline: performance.now() + 60_000 });
    if (fast.kind !== 'build' || best.kind !== 'build') continue;
    compared++;
    const short = best.best.score - fast.best.score;
    assert.ok(short <= 1e-2 + 1e-9, `seed ${seed}: ${short}`);
  }
  assert.ok(compared >= 30, `${compared} worlds compared`);
});

test('an explicit objectiveTolerance is used as given, with the capped native gap', () => {
  assert.deepEqual(resolveFastTolerance({ ...weights, useTrueErgo: true, objectiveTolerance: 1e-3 }), { tolerance: 1e-3, tedDefault: false });
  assert.deepEqual(resolveFastTolerance({ ...weights, useTrueErgo: true, objectiveTolerance: 0 }), { tolerance: 0, tedDefault: false });
});

test('an invalid explicit objectiveTolerance is unset, as resolveTolerance reads it: a TED request gets the Fast TED default', () => {
  const unset = resolveFastTolerance({ ...weights, useTrueErgo: true });
  for (const invalid of [Number.NaN, -1, Number.POSITIVE_INFINITY, null as unknown as number]) {
    assert.deepEqual(resolveFastTolerance({ ...weights, useTrueErgo: true, objectiveTolerance: invalid }), unset, String(invalid));
    assert.deepEqual(resolveFastTolerance({ ...weights, objectiveTolerance: invalid }), { tolerance: DEFAULT_OBJECTIVE_TOLERANCE, tedDefault: false }, String(invalid));
  }
});

test('the Fast TED native options differ from the shared ones only in the uncapped gap', () => {
  const capped = nativeSolveOptions(10);
  const uncapped = fastTedNativeSolveOptions(10);
  assert.equal(capped.mip_abs_gap, 1e-9);
  assert.equal(uncapped.mip_abs_gap, 2.5);
  assert.deepEqual({ ...uncapped, mip_abs_gap: capped.mip_abs_gap }, capped);
});

/** Solves a world through solveFast and returns every native mip_abs_gap it asked for. */
async function gapsOf(params: Parameters<typeof solveFast>[0]['params']): Promise<number[]> {
  const gaps: number[] = [];
  const solve: SolveFn = (text, options: HighsOptions, extras) => { gaps.push(options.mip_abs_gap as number); return nativeSolve(text, options, extras); };
  await solveFast({ params, deadline: performance.now() + 60_000, presolve: 'off', solve });
  return gaps;
}

test('a Fast TED solve runs at the uncapped gap, a plain one at the capped gap', { timeout: 120_000 }, async () => {
  const ted = randomTedWorld(1).params;
  const tedGaps = await gapsOf({ ...ted, objectiveTolerance: undefined });
  assert.ok(tedGaps.length > 0);
  const expected = resolveFastTolerance({ ...ted, objectiveTolerance: undefined }).tolerance / 4;
  for (const gap of tedGaps) assert.equal(gap, expected);
  const plain = randomWorld(1).params;
  for (const gap of await gapsOf({ ...plain, useTrueErgo: false, preventOverswing: false })) assert.equal(gap, nativeSolveOptions(DEFAULT_OBJECTIVE_TOLERANCE).mip_abs_gap);
});
