import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withoutCurveProof, pointAsBuild, pointFiguresOf, pointLabelOf } from '../../src/components/explore/exploreBuild';
import { authorityOf } from '../../src/components/common/resultView';
import { buildCompatibilityMap } from '../../src/solver/compatibilityMap';
import { explorePointOf } from '../../src/solver/exploreSweep';
import { loadedFigures, loadGun, roundsFor } from '../../src/solver/loadedGun';
import { solve } from '../../src/solver/solver';
import type { GunLookupEntry } from '../../src/solver/types';
import { gun, gunWith, lookupOf, mod, modWith, slot, WEAPON } from '../physical/lpFixtures';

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
  const stats = pointAsBuild(explorePointOf(answer, 0)).final_stats!;
  close(stats.total_weight, 5.85, 'the receiver and both parts');
  close(stats.total_weight, expected.total_weight, 'weight');
  close(stats.true_ergo_delta, expected.true_ergo_delta, 'TED');
  close(stats.overswing_pct, expected.overswing_pct, 'overswing');
  assert.equal(stats.total_price, expected.total_price);
  assert.equal(stats.ergonomics, expected.ergonomics);
});

/** A rifle with a 30-round magazine and a rail of a fractional ergonomics value, solved for TED. 31 rounds of 12 g add 0.372 kg. */
const R12 = { id: 'r12', name: 'R12', short_name: 'R12', weight: 0.012, caliber: 'Test' };
async function openedPoint(gunKg: number, railErgo: number, loaded: boolean) {
  const world = lookupOf(
    gunWith(WEAPON, { weight: gunKg, ergo: 40, slots: [slot('mag', ['m'], true), slot('rail', ['rail'], true)] }),
    ['m', modWith('m', { weight: 0.2, capacity: 30 })], ['rail', modWith('rail', { weight: 0.018, ergo: railErgo })],
  );
  (world[WEAPON] as GunLookupEntry).stats.rounds = [R12];
  const itemLookup = loaded ? loadGun(world, WEAPON, R12.id) : world;
  const answer = await solve({
    weaponId: WEAPON, itemLookup, compatibilityMap: buildCompatibilityMap(WEAPON, itemLookup), ...(loaded ? { loadedRound: R12.id } : {}),
    ergoWeight: 1, recoilWeight: 0, priceWeight: 0, fleaAvailable: true, preciseMode: true, useTrueErgo: true,
  });
  const point = explorePointOf(answer, 0, true);
  const build = pointAsBuild(point);
  return { answer, point, build, figures: loadedFigures(build.final_stats!, build.selected_items, roundsFor(world, WEAPON)[0])! };
}

test('a loaded TED just under 0 is still under 0 in the opened point, its list row and its label', async () => {
  const { answer, point, build, figures } = await openedPoint(4.4, -0.15, true);
  close(answer.final_stats!.loaded_ted, 39.85 - (100 - 300 / 4.99), 'the TED the search used');
  assert.ok(answer.final_stats!.loaded_ted! < 0);
  assert.equal(point.ted, -0, 'plotted at 0');
  assert.equal(figures.ted, answer.final_stats!.loaded_ted);
  assert.ok(figures.overswingPct > 0);
  close(build.final_stats!.true_ergo_delta, answer.final_stats!.true_ergo_delta, 'unloaded TED');
  assert.ok(pointFiguresOf(point, key => key).find(f => f.kind === 'ted')!.value < 0);
});

test('a gun that is exactly at 0 when loaded does not overswing in the opened point of an unloaded curve', async () => {
  const { answer, point, build, figures } = await openedPoint(4.41, 0, false);
  assert.equal(point.ted, 4.8);
  assert.equal(build.final_stats!.true_ergo_delta, answer.final_stats!.true_ergo_delta);
  assert.deepEqual([figures.weight, figures.ted, figures.overswingPct], [5, 0, 0]);
});

test('a proved point opened in Optimize is a build that meets the limits, not the proved best', async () => {
  const build = pointAsBuild(explorePointOf(await solved(), 0));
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
  assert.equal(pointLabelOf({ ...point, ted: -3, unrounded: { ...point.unrounded, true_ergo_delta: -3 } }, t), 'M4A1 · TED -3.0 · Ergo 68.8 · Vertical Recoil 51.1 · ₽705');
});

test('a point of a loaded curve is labelled so, and its build still opens with the unloaded figures', async () => {
  const answer = await solved();
  const loaded = { ...answer, final_stats: { ...answer.final_stats!, loaded_ted: -7.5 } };
  const point = explorePointOf(loaded, 0, true);
  assert.deepEqual([point.ted, point.loaded], [-7.5, true]);
  close(pointAsBuild(point).final_stats!.true_ergo_delta, answer.final_stats!.true_ergo_delta, 'unloaded TED');
  assert.match(pointLabelOf(point, key => key), /ui\.chart_ted_loaded -7\.5/);
});
