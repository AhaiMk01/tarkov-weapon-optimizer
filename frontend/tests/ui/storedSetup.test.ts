// The setup kept across page reloads (src/components/common/storedSetup.ts): what was written comes back, and storage that is old, damaged or edited by
// hand never reaches the controls.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETUP, readSetup } from '../../src/components/common/storedSetup';
import { NO_AMMO } from '../../src/components/common/roundPicks';
import type { StoredSetup } from '../../src/components/common/storedSetup';

const SETUP: StoredSetup = {
  weaponId: 'm4', exploreIds: ['m4', 'ak'], ergoWeight: 70, recoilWeight: 20, priceWeight: 10, useBudget: true, maxPrice: 150_000, minErgo: 45, useMinMag: true,
  minMagCapacity: 30, useMOA: true, maxMOA: 1.25, filterScope: 'm4|regular', includedModIds: ['grip'], excludedModIds: ['stock'], includedCategories: ['sight'],
  excludedCategories: ['muzzle'], ownedModIds: ['vudu', 'vudu', 'mount'], exploreTradeoff: 'ergo', exploreSteps: 24, useExploreBudget: true, exploreBudgetValue: 90_000, gunsmithTaskId: 'task-7',
  countRounds: true, ammo: { on: true, picks: { Caliber556x45NATO: 'm855a1' }, autos: { optimize: {}, explore: { Caliber545x39: '7n39' }, gunsmith: { Caliber9x18PM: 'pso' } }, switched: { optimize: [], explore: ['Caliber545x39'], gunsmith: [] } },
};

test('a reload brings back the weapon, weights, limits and filters', () => {
  assert.deepEqual(readSetup(JSON.stringify(SETUP)), SETUP);
});

test('a first visit and unreadable storage give the defaults', () => {
  for (const raw of [null, '', '{', 'null', '42', '[]']) assert.deepEqual(readSetup(raw), DEFAULT_SETUP, String(raw));
});

test('a price weight of 0, which older versions stored, comes back as 1 and leaves the other weights alone', () => {
  const old = { ...SETUP, ergoWeight: 0, recoilWeight: 100, priceWeight: 0 };
  assert.deepEqual(readSetup(JSON.stringify(old)), { ...old, priceWeight: 1 });
});

test('a field that is missing or not valid is its default, and the others are kept', () => {
  const damaged = { ...SETUP, ergoWeight: 700, maxPrice: '150000', includedModIds: ['grip', 3], exploreTradeoff: 'weight', exploreSteps: 5_000, useMOA: undefined, unknown: 1 };
  assert.deepEqual(readSetup(JSON.stringify(damaged)), {
    ...SETUP, ergoWeight: 33, maxPrice: 200_000, includedModIds: [], exploreTradeoff: 'price', exploreSteps: 10, useMOA: false,
  });
});

test('filters stored by a version whose scope ended in the language still belong to their weapon and game mode', () => {
  assert.deepEqual(readSetup(JSON.stringify({ ...SETUP, filterScope: 'm4|regular|en-US' })), SETUP);
});

test('a setup stored before parts could be marked as owned loads whole, with none marked', () => {
  const V380 = '{"weaponId":"m4","exploreIds":["m4"],"ergoWeight":70,"recoilWeight":20,"priceWeight":10,"useBudget":true,"maxPrice":150000,"minErgo":45,"useMinMag":true,"minMagCapacity":30,"useMOA":true,"maxMOA":1.25,"filterScope":"m4|pve","includedModIds":["grip"],"excludedModIds":["stock"],"includedCategories":["sight"],"excludedCategories":["muzzle"],"exploreTradeoff":"ergo","exploreSteps":24,"useExploreBudget":true,"exploreBudgetValue":90000,"gunsmithTaskId":"task-7"}';
  const V370 = V380.replace('m4|pve', 'm4|pve|zh');
  for (const raw of [V380, V370]) assert.deepEqual(readSetup(raw), { ...SETUP, exploreIds: ['m4'], filterScope: 'm4|pve', ownedModIds: [], countRounds: false, ammo: NO_AMMO });
});

test('an owned list the solver would refuse is dropped, and the rest of the setup is kept', () => {
  for (const ownedModIds of ['vudu', { vudu: 1 }, [''], ['vudu', 2], Array(10_001).fill('vudu')]) {
    assert.deepEqual(readSetup(JSON.stringify({ ...SETUP, ownedModIds })), { ...SETUP, ownedModIds: [] });
  }
});

test('a setup stored before rounds could be counted keeps everything, with the option off and no round picked', () => {
  const { countRounds: _count, ammo: _ammo, ...old } = SETUP;
  assert.deepEqual(readSetup(JSON.stringify(old)), { ...SETUP, countRounds: false, ammo: NO_AMMO });
});

test('damaged rounds are dropped and the rest is kept', () => {
  const { ammo } = SETUP;
  for (const damaged of [null, 'm855', [], { on: true }, { ...ammo, switched: undefined }, { ...ammo, switched: { ...ammo.switched, gunsmith: 'x' } }, { ...ammo, on: 1 }, { ...ammo, picks: ['m855'] }, { ...ammo, picks: { Caliber556x45NATO: 3 } }, { ...ammo, autos: { optimize: {}, explore: {} } }]) {
    assert.deepEqual(readSetup(JSON.stringify({ ...SETUP, ammo: damaged })), { ...SETUP, ammo: NO_AMMO }, JSON.stringify(damaged));
  }
});
