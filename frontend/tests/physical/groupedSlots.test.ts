import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildCompatibilityMap } from '../../src/solver/compatibilityMap';
import { preparePhysicalWeapon, prepareSubproblemDomain, specializeCount, specializeFast } from '../../src/solver/physical';
import { nativeSolve, type SolveFn } from '../../src/solver/physical/nativeSolve';
import { resolveFastTolerance, solveFast } from '../../src/solver/physical/solveFast';
import type { SolveParams } from '../../src/solver/types';
import { gun, lookupOf, mod, slot, trader, WEAPON } from './fixtures';
import { randomTedWorld } from './randomWorlds';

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

test('a certified model groups its slots; a plain weighted Fast model keeps its original placement formulation', () => {
  const bp = preparePhysicalWeapon(lookup, WEAPON);
  const domain = prepareSubproblemDomain(bp, lookup, request);
  assert.match(specializeCount(bp, domain, request).groupedSlotRelaxation()?.text ?? '', /gf_in_/);
  assert.equal(specializeFast(bp, domain, { ...request, useTchebycheff: false }).groupedSlotRelaxation(), null);
});

test('a weighted TrueErgo or Prevent Overswing request groups its slots; as a payoff endpoint or with its own tolerance (Explore) it does not', async () => {
  for (const ted of [{ useTrueErgo: true }, { preventOverswing: true }]) {
    const params: SolveParams = { ...request, ...ted, useTchebycheff: false, idealPoint: undefined };
    const textsOf = async (payoffEndpoint: boolean, objectiveTolerance?: number) => {
      const texts: string[] = [];
      const result = await solveFast({
        params: { ...params, objectiveTolerance }, payoffEndpoint, deadline: performance.now() + 20_000,
        solve(lp, options, extras) { texts.push(lp); return nativeSolve(lp, options, extras); },
      });
      assert.ok(result.kind === 'build' && result.optimal);
      return { texts, spend: result.best.stats.spend };
    };
    const grouped = await textsOf(false);
    assert.ok(grouped.texts.length > 0 && grouped.texts.every(lp => /gf_in_/.test(lp)));
    assert.equal(grouped.spend, 5400);
    for (const ungrouped of [await textsOf(true), await textsOf(false, 1e-5)]) {
      assert.ok(ungrouped.texts.length > 0 && ungrouped.texts.every(lp => !/gf_in_/.test(lp)));
      assert.equal(ungrouped.spend, 5400);
    }
  }
});

test('seeded TED worlds: grouped slots reach the score of the ungrouped model within the tolerance', { timeout: 120_000 }, async t => {
  let builds = 0;
  let lifted = 0;
  for (let k = 1; k <= 80; k++) {
    const world = randomTedWorld(k);
    for (const allowRepeatedParts of [false, true]) {
      const params = { ...world.params, allowRepeatedParts, objectiveTolerance: undefined };
      const { tolerance } = resolveFastTolerance(params);
      let groupedTexts = 0;
      const grouped = await solveFast({
        params, deadline: performance.now() + 20_000,
        solve(lp, options, extras) { if (/gf_in_/.test(lp)) groupedTexts++; return nativeSolve(lp, options, extras); },
      });
      const ungrouped = await solveFast({ params, payoffEndpoint: true, deadline: performance.now() + 20_000 });
      const label = `ted world ${k}, repeats ${allowRepeatedParts}`;
      assert.equal(grouped.kind, ungrouped.kind, label);
      if (grouped.kind !== 'build' || ungrouped.kind !== 'build') continue;
      assert.equal(grouped.optimal, ungrouped.optimal, label);
      assert.ok(Math.abs(grouped.best.score - ungrouped.best.score) <= tolerance, `${label}: ${grouped.best.score} vs ${ungrouped.best.score}`);
      builds++;
      if (groupedTexts > 0 && grouped.summary.relaxedEdgeFallbacks < groupedTexts) lifted++;
    }
  }
  t.diagnostic(`${builds} builds, ${lifted} from a lifted grouped solve`);
  assert.ok(builds > 40 && lifted > 10, 'the worlds exercise the grouped model');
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
