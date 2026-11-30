import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildCompatibilityMap } from '../../src/solver/compatibilityMap';
import { preparePhysicalWeapon, prepareSubproblemDomain, specializeCount, specializeFast } from '../../src/solver/physical';
import { nativeSolve, type SolveFn } from '../../src/solver/physical/nativeSolve';
import { solveFast } from '../../src/solver/physical/solveFast';
import type { SolveParams } from '../../src/solver/types';
import { gun, lookupOf, mod, slot, trader, WEAPON } from './fixtures';

const candidates = ['a', 'b'];
const lookup = lookupOf(
  gun(WEAPON, { slots: [
    slot('blocked', candidates), slot('optional', candidates),
    slot('required1', candidates, true), slot('required2', candidates, true), slot('lock-slot', ['lock'], true),
  ] }),
  ['a', mod('a', { offers: [trader('prapor', 1, 100)] })],
  ['b', mod('b', { offers: [trader('prapor', 1, 200)] })],
  ['lock', mod('lock', { conflictsSlots: ['blocked'] })],
);

const request: SolveParams = {
  weaponId: WEAPON, itemLookup: lookup, compatibilityMap: buildCompatibilityMap(WEAPON, lookup),
  useTchebycheff: true, idealPoint: { zE: 100, nadE: 0, zR: 0, nadR: 100, zP: 0, nadP: 10000 },
  ergoWeight: 0, recoilWeight: 0, priceWeight: 1,
};

test('the certified and plain weighted models retain their original placement formulation', () => {
  const bp = preparePhysicalWeapon(lookup, WEAPON);
  const domain = prepareSubproblemDomain(bp, lookup, request);
  assert.equal(specializeCount(bp, domain, request).groupedSlotRelaxation(), null);
  assert.equal(specializeFast(bp, domain, { ...request, useTchebycheff: false }).groupedSlotRelaxation(), null);
});

test('default Sweet Spot lifts grouped flows into required slots under each copy policy', async () => {
  for (const allowRepeatedParts of [false, true]) {
    const result = await solveFast({
      params: { ...request, allowRepeatedParts },
      deadline: performance.now() + 20_000,
      solve(lp, options, extras) {
        assert.match(lp, /gf_in_/);
        return nativeSolve(lp, options, extras);
      },
    });
    assert.ok(result.kind === 'build' && result.optimal);
    assert.equal(result.summary.relaxedEdgeFallbacks, 0);
    const placed = result.best.build.placements;
    assert.deepEqual(placed.map(p => p.slotId).sort(), ['lock-slot', 'required1', 'required2']);
    assert.deepEqual(placed.map(p => p.itemId).sort(), allowRepeatedParts ? ['a', 'a', 'lock'] : ['a', 'b', 'lock']);
  }
});

test('a fractional flow or grouped infeasibility is retried on the original integer model', async () => {
  for (const fault of ['fractional', 'infeasible']) {
    let calls = 0;
    const solve: SolveFn = async (lp, options, extras) => {
      const real = await nativeSolve(lp, options, extras);
      if (++calls === 2) {
        assert.doesNotMatch(lp, /gf_in_/);
        assert.match(lp, /Binary[\s\S]*\be_\d+_\d+\b/);
        return real;
      }
      assert.match(lp, /gf_in_/);
      if (fault === 'infeasible') return { ...real, modelStatus: { code: 8, name: 'Infeasible' }, colValues: null };
      assert.ok(real.colNames && real.colValues);
      const flow = real.colNames.findIndex(name => /^gf_\d+_\d+$/.test(name));
      assert.ok(flow >= 0);
      const colValues = real.colValues.slice();
      colValues[flow] += 0.5;
      return { ...real, colValues };
    };
    const result = await solveFast({ params: request, solve, deadline: performance.now() + 20_000 });
    assert.ok(result.kind === 'build' && result.optimal);
    assert.equal(result.summary.relaxedEdgeFallbacks, 1);
    assert.equal(calls, 2);
    assert.equal(result.best.stats.spend, 5400);
  }
});

test('a grouped placement the validator rejects is retried on the original integer model without a cut', async () => {
  let calls = 0;
  const solve: SolveFn = async (lp, options, extras) => {
    const real = await nativeSolve(lp, options, extras);
    if (++calls === 2) {
      assert.doesNotMatch(lp, /gf_in_/);
      assert.doesNotMatch(lp, /nogood_/, 'a grouped rejection never becomes a cut');
      return real;
    }
    assert.match(lp, /gf_in_/);
    assert.ok(real.colNames && real.colValues);
    // An integral flow that lifts to `a` in the slot the lock blocks: the lift succeeds and the validator rejects the build.
    const colValues = real.colValues.slice();
    const set = (name: string, value: number) => {
      const j = (real.colNames as string[]).indexOf(name);
      assert.ok(j >= 0, name);
      colValues[j] = value;
    };
    set('n_2', 1);
    set('gf_0_0', 1);
    return { ...real, colValues };
  };
  const result = await solveFast({ params: { ...request, allowRepeatedParts: true }, solve, deadline: performance.now() + 20_000 });
  assert.ok(result.kind === 'build' && result.optimal);
  assert.equal(calls, 2);
  assert.equal(result.summary.relaxedEdgeFallbacks, 1);
  assert.equal(result.summary.rejectedPoints, 0);
  assert.equal(result.best.stats.spend, 5300);
  assert.ok(!result.best.build.placements.some(p => p.slotId === 'blocked'));
});
