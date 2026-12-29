import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withoutCurveProof, pointAsBuild, pointLabelOf } from '../../src/components/explore/exploreBuild';
import { authorityOf } from '../../src/components/common/resultView';
import { buildCompatibilityMap } from '../../src/solver/compatibilityMap';
import { explorePointOf } from '../../src/solver/exploreSweep';
import { solve } from '../../src/solver/solver';
import { gun, lookupOf, mod, slot, WEAPON } from '../physical/lpFixtures';

const EQUIP = -0.2;
const lookup = lookupOf(
  gun(WEAPON, { weight: 2.5, slots: [slot('stock', ['s'], true), slot('barrel', ['b'], true)] }),
  ['s', mod('s', { weight: 1.25, ergo: 30 })], ['b', mod('b', { weight: 2.1, ergo: 12 })],
);
const solved = () => solve({
  weaponId: WEAPON, itemLookup: lookup, compatibilityMap: buildCompatibilityMap(WEAPON, lookup),
  ergoWeight: 1, recoilWeight: 0, priceWeight: 0, fleaAvailable: true, preciseMode: true, useTrueErgo: true, equipErgoModifier: EQUIP,
});
const close = (actual: number | undefined, expected: number | undefined, what: string) => assert.ok(Math.abs(actual! - expected!) < 1e-9, `${what}: ${actual} is not ${expected}`);

test('weight, TED, overswing and price of a point are those the solver gave its build', async () => {
  const answer = await solved();
  const expected = answer.final_stats!;
  const stats = pointAsBuild(explorePointOf(answer, 0), EQUIP).final_stats!;
  close(stats.total_weight, 5.85, 'the receiver and both parts');
  close(stats.total_weight, expected.total_weight, 'weight');
  close(stats.true_ergo_delta, expected.true_ergo_delta, 'TED');
  close(stats.overswing_pct, expected.overswing_pct, 'overswing');
  assert.equal(stats.total_price, expected.total_price);
  assert.equal(stats.ergonomics, expected.ergonomics);
});

test('on a TED curve the build shows the plotted TED', async () => {
  const point = { ...explorePointOf(await solved(), 0, true), ted: -12.3 };
  assert.equal(pointAsBuild(point, 0).final_stats!.true_ergo_delta, -12.3);
});

test('a proved point opened in Optimize is a build that meets the limits, not the proved best', async () => {
  const build = pointAsBuild(explorePointOf(await solved(), 0), EQUIP);
  assert.equal(authorityOf(build).level, 'certified_optimal');
  const opened = withoutCurveProof(build);
  assert.equal(authorityOf(opened).level, 'feasible');
  assert.equal(authorityOf(opened).hasBuild, true);
  assert.deepEqual(opened.slot_pairs, build.slot_pairs);
  assert.deepEqual(opened.final_stats, build.final_stats);
});

test('every figure of a point is named, and TED is given only when the curve has it', async () => {
  const t = (key: string) => ({ 'ui.chart_ted': 'TED', 'ui.chart_ergonomics': 'Ergo', 'sidebar.recoil_v': 'Vertical Recoil' })[key]!;
  const point = { ...explorePointOf(await solved(), 0), weapon_name: 'M4A1', ergo: 68.84, recoil_v: 51.1, price: 705 };
  assert.equal(pointLabelOf(point, t), 'M4A1 · Ergo 68.8 · Vertical Recoil 51.1 · ₽705');
  assert.equal(pointLabelOf({ ...point, ted: -3 }, t), 'M4A1 · TED -3.0 · Ergo 68.8 · Vertical Recoil 51.1 · ₽705');
});
