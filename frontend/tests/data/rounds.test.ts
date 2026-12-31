// The rounds and their weights, from the `items` document through the adapter and the extractors to the picker's list.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCompatibilityMap } from '../../src/solver/compatibilityMap';
import { CHAMBERS } from '../../src/solver/chambers';
import { buildItemLookup } from '../../src/solver/dataService';
import { roundsFor } from '../../src/solver/loadedGun';
import { fetchAllDataFromJsonApi } from '../../src/solver/jsonApiAdapter';
import type { GunLookupEntry, ModLookupEntry } from '../../src/solver/types';
import type { ExploreResponse, ModInfo, OptimizeResponse } from '../../src/api/client';
import { epochNow } from '../../src/solver/requestGuard';
import type { WorkerOutMessage } from '../../src/solver/workerProtocol';
import { createWorkerRuntime } from '../../src/solver/workerRuntime';
import { withPinnedFetch } from '../../reference/source/pinnedFetchStub';
import { PinError } from '../../reference/source/pins';
import { docsOf, rawItem, rawSlots, traderOffer, withStubbedJsonApi } from './syntheticWorld';

const AIRSOFT = '6241c2c2117ad530666a5108';
const ammo = (id: string, weight: number) => rawItem(id, { types: ['ammo'], weight, properties: { propertiesType: 'ItemPropertiesAmmo', caliber: 'Caliber9x19PARA' } });

test('a gun and a magazine carry the name, weight and calibre of each round, and an id that is no round is left out', async () => {
  const docs = docsOf({
    items: [
      rawItem('gun', { types: ['gun'], buyFromTrader: [traderOffer(5000)], properties: { allowedAmmo: ['r1', 'r2', 'grip', 'ghost', 'weightless'], slots: rawSlots([{ id: 'mag', allowed: ['mag'] }]), presets: [] } }),
      rawItem('mag', { types: ['mods'], buyFromTrader: [traderOffer(100)], properties: { capacity: 30, allowedAmmo: ['r1'], slots: [] } }),
      rawItem('grip', { types: ['mods'], buyFromTrader: [traderOffer(100)] }),
      ammo('r1', 0.012), ammo('r2', 0.0117), ammo('weightless', 0),
    ],
  });
  const { guns, mods } = await withStubbedJsonApi(docs, () => fetchAllDataFromJsonApi('en', 'regular'));
  const lookup = buildItemLookup(guns, mods);
  const r1 = { id: 'r1', name: 'EN r1', short_name: 'EN short r1', weight: 0.012, caliber: 'Caliber9x19PARA' };
  assert.deepEqual((lookup.mag as ModLookupEntry).stats.rounds, [r1]);
  assert.deepEqual((lookup.gun as GunLookupEntry).stats.rounds?.map(r => [r.id, r.weight]), [['r1', 0.012], ['r2', 0.0117]]);
  assert.deepEqual(roundsFor(lookup, 'gun'), [{ ...r1, chambered: 1, magazines: { mag: 30 } }], 'no magazine takes r2');
  assert.equal('r1' in lookup, false, 'a round is not a part');
});

const CYLINDER_GUN = docsOf({
  items: [
    rawItem('gun', { types: ['gun'], buyFromTrader: [traderOffer(5000)], properties: { allowedAmmo: ['r1'], slots: rawSlots([{ id: 'mag', allowed: ['cylinder'], required: true }]), presets: [] } }),
    rawItem('cylinder', { types: ['mods'], buyFromTrader: [traderOffer(100)], properties: { capacity: 0, allowedAmmo: ['r1'], slots: rawSlots([...'123456'].map(n => ({ id: `camora_${n}`, allowed: ['r1'] }))) } }),
    rawItem('grip', { types: ['mods'], buyFromTrader: [traderOffer(100)], properties: { capacity: 0 } }),
    ammo('r1', 0.2),
  ],
});

test('a cylinder given as holding 0 rounds holds one per ammunition slot, for the minimum capacity with and without rounds counted', async () => {
  const { guns, mods } = await withStubbedJsonApi(CYLINDER_GUN, () => fetchAllDataFromJsonApi('en', 'regular'));
  const lookup = buildItemLookup(guns, mods);
  assert.deepEqual(['cylinder', 'grip'].map(id => (lookup[id] as ModLookupEntry).stats.capacity), [6, 0]);
  const posted: WorkerOutMessage[] = [];
  const runtime = createWorkerRuntime({ post: m => { posted.push(m); }, loadData: async () => ({ guns, mods, itemLookup: lookup, loadedAt: 0, generation: 1 }) });
  let id = 0;
  const ask = async (type: string, payload: object): Promise<unknown> => {
    const asked = ++id;
    runtime.receive({ type, id: asked, payload: { lang: 'en', gameMode: 'regular', deadline: epochNow() + 60_000, ...payload } } as never);
    await runtime.idle();
    return posted.find(m => m.id === asked && m.type !== 'snapshot')!.payload;
  };
  const { mods: offered } = await ask('getWeaponMods', { weaponId: 'gun' }) as { mods: ModInfo[] };
  assert.deepEqual(offered.map(m => m.capacity), [6], 'the control offers 6');
  for (const loaded_round of [undefined, 'r1']) {
    const built = async (min_mag_capacity: number) => {
      const request = { weapon_id: 'gun', precise_mode: 'auto', use_true_ergo: true, loaded_round, min_mag_capacity };
      const curve = await ask('explore', { request: { ...request, ignore: 'price', steps: 10 } }) as ExploreResponse;
      const best = await ask('optimize', { request: { ...request, ergo_weight: 1, recoil_weight: 0, price_weight: 0 } }) as OptimizeResponse;
      return [curve.points.length > 0, best.status];
    };
    assert.deepEqual([await built(5), await built(6), await built(7)], [[true, 'optimal'], [true, 'optimal'], [false, 'infeasible']], `round ${loaded_round}`);
  }
});

test('an empty list of the source stays empty, and a missing one stays missing', async () => {
  const docs = docsOf({
    items: [
      rawItem('gun', { types: ['gun'], buyFromTrader: [traderOffer(5000)], properties: { allowedAmmo: ['r1'], slots: rawSlots([{ id: 'mag', allowed: ['airsoft', 'unlisted'] }]), presets: [] } }),
      rawItem('airsoft', { types: ['mods'], buyFromTrader: [traderOffer(100)], properties: { capacity: 30, allowedAmmo: [], slots: [] } }),
      rawItem('unlisted', { types: ['mods'], buyFromTrader: [traderOffer(100)], properties: { capacity: 30, slots: [] } }),
      ammo('r1', 0.012),
    ],
  });
  const { guns, mods } = await withStubbedJsonApi(docs, () => fetchAllDataFromJsonApi('en', 'regular'));
  const lookup = buildItemLookup(guns, mods);
  assert.deepEqual(['airsoft', 'unlisted'].map(id => (lookup[id] as ModLookupEntry).stats.rounds), [[], undefined]);
  assert.deepEqual(roundsFor(lookup, 'gun').map(r => r.magazines), [{ unlisted: 30 }]);
});

test('on the pinned capture 8 guns have no round to pick, the 7 signal flares and the RShG-2, whose rocket is no round in the data, and each kind of gun holds what it should', async t => {
  let pinned: Awaited<ReturnType<typeof withPinnedFetch<Awaited<ReturnType<typeof fetchAllDataFromJsonApi>>>>>;
  try {
    pinned = await withPinnedFetch(() => fetchAllDataFromJsonApi('en', 'regular'));
  } catch (e) {
    if (e instanceof PinError) { t.skip(`pinned documents are not restored: ${e.message}`); return; }
    throw e;
  }
  const { guns, mods } = pinned.result;
  const lookup = buildItemLookup(guns, mods);
  const without = guns.filter(gun => roundsFor(lookup, gun.id).length === 0).map(gun => gun.shortName as string).sort();
  t.diagnostic(`${guns.length} guns, without a round: ${without.join(', ')}`);
  assert.equal(without.length, 8);
  const corrected = mods.filter(mod => (lookup[mod.id] as ModLookupEntry).stats.capacity !== (mod.properties?.capacity ?? 0)).map(mod => [mod.id, (lookup[mod.id] as ModLookupEntry).stats.capacity]);
  assert.deepEqual(corrected, [['627bce33f21bc425b06ab967', 6]], 'only the cylinder of the MSGL has a corrected capacity');
  const loadOf = (id: string) => { const [first] = roundsFor(lookup, id); return [Math.max(0, ...Object.values(first.magazines)), first.chambered]; };
  assert.deepEqual(['6275303a9f372d6ea97f9ec7', '5447a9cd4bdc2dbd208b4567', '5580223e4bdc2d1c128b457f', '61a4c8884f95bc3b2c5dc96f', '5ea03f7400685063ec28bfa8'].map(loadOf),
    [[6, 0], [100, 1], [0, 2], [6, 0], [71, 0]], 'MSGL, M4A1, MP-43-1C, a revolver and the PPSh-41');
  for (const [id, chambers] of Object.entries(CHAMBERS)) {
    assert.ok(guns.some(gun => gun.id === id), `${id} is a gun`);
    assert.ok(roundsFor(lookup, id).length > 0, `${id} has a round to pick`);
    assert.equal(roundsFor(lookup, id).every(r => r.chambered === chambers && (Object.keys(r.magazines).length === 0) === (chambers > 0)), true, `${id} is listed for the right reason`);
  }
  for (const a of guns) for (const b of guns) {
    const [ofA, ofB] = [roundsFor(lookup, a.id), roundsFor(lookup, b.id)];
    if (ofA[0]?.caliber === ofB[0]?.caliber) assert.ok(ofA.length === 0 || ofA.some(r => ofB.some(o => o.id === r.id)), `${a.shortName} and ${b.shortName} share a round`);
  }
  const magazines = mods.filter(mod => (lookup[mod.id] as ModLookupEntry).stats.capacity > 0);
  const listOf = (id: string) => (lookup[id] as ModLookupEntry).stats.rounds;
  assert.deepEqual(magazines.filter(m => !listOf(m.id)?.length).map(m => [m.id, listOf(m.id)]), [[AIRSOFT, []]], 'only the airsoft magazine takes no round, and every magazine has a list');
  const rifles = guns.filter(gun => AIRSOFT in buildCompatibilityMap(gun.id, lookup).reachable_items);
  assert.equal(rifles.length, 13);
  for (const rifle of rifles) assert.ok(roundsFor(lookup, rifle.id).every(r => !(AIRSOFT in r.magazines)), `${rifle.shortName} fires nothing from the airsoft magazine`);
  for (const gun of guns) {
    // The heaviest round stands for the worst case only because no lighter round of the gun fits another magazine (`changeWeapons`).
    assert.ok(new Set(roundsFor(lookup, gun.id).map(r => JSON.stringify(Object.entries(r.magazines).sort()))).size <= 1, `every round of ${gun.shortName} fits the same magazines`);
  }
  for (const gun of guns) assert.ok(new Set(roundsFor(lookup, gun.id).map(r => r.caliber)).size <= 1, `${gun.shortName} takes one calibre`);
});
