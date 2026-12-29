// The setup kept across page reloads (src/components/common/storedSetup.ts): what was written comes back, and storage that is old, damaged or edited by
// hand never reaches the controls.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETUP, readSetup } from '../../src/components/common/storedSetup';
import type { StoredSetup } from '../../src/components/common/storedSetup';

const SETUP: StoredSetup = {
  weaponId: 'm4', exploreIds: ['m4', 'ak'], ergoWeight: 70, recoilWeight: 20, priceWeight: 10, useBudget: true, maxPrice: 150_000, minErgo: 45, useMinMag: true,
  minMagCapacity: 30, useMOA: true, maxMOA: 1.25, filterScope: 'm4|regular', includedModIds: ['grip'], excludedModIds: ['stock'], includedCategories: ['sight'],
  excludedCategories: ['muzzle'], exploreTradeoff: 'ergo', exploreSteps: 24, useExploreBudget: true, exploreBudgetValue: 90_000, gunsmithTaskId: 'task-7',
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
