// When a shown result counts as made with other settings (src/runs/askedKey.ts): every control that changes the question changes the key; putting it back,
// or a setting the request ignores, does not.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { GunsmithTask } from '../../src/api/client';
import { exploreRequestOf, gunsmithRequestOf, optimizeRequestOf } from '../../src/api/requestDomain';
import type { ExploreExtras, OptimizeExtras, RequestDomainState } from '../../src/api/requestDomain';
import { askedKeyOf } from '../../src/runs/askedKey';
import { DEFAULT_TRADER_LEVELS } from '../../src/solver/types';

const STATE: RequestDomainState = {
  weaponId: 'm4', useBudget: false, maxPrice: 200_000, minErgo: 0, useMinMag: false, minMagCapacity: 0, useTrueErgo: false, preventOverswing: false, equipErgoPenalty: 0, loadedRound: null,
  includedModIds: ['a', 'b'], excludedModIds: [], includedCategories: [], excludedCategories: [], ownedModIds: [], traderLevels: DEFAULT_TRADER_LEVELS, playerLevel: 40,
  fleaAvailable: true, barterAvailable: false, barterExcludeDogtags: true,
};
const WEIGHTS: OptimizeExtras = { ergoWeight: 33, recoilWeight: 34, priceWeight: 33, useTchebycheff: false, maxMoa: null, precision: 'auto' };
const AXES: ExploreExtras = { ignore: 'price', steps: 10, maxMoa: null, precision: 'auto', axisLimit: null };
const TASK = { weapon_id: 'm4', constraints: { min_ergonomics: 50 }, required_item_ids: [], excluded_item_ids: [], required_category_group_ids: [] } as unknown as GunsmithTask;

const optimize = (state: Partial<RequestDomainState> = {}, extras: Partial<OptimizeExtras> = {}, mode: 'regular' | 'pve' = 'regular') =>
  askedKeyOf(optimizeRequestOf({ ...STATE, ...state }, { ...WEIGHTS, ...extras }), mode, 'en');
const explore = (extras: Partial<ExploreExtras> = {}, state: Partial<RequestDomainState> = {}) => askedKeyOf(exploreRequestOf({ ...STATE, ...state }, { ...AXES, ...extras }), 'regular', 'en');
const gunsmith = (state: Partial<RequestDomainState> = {}, repeated = false, limitSec = 60) =>
  askedKeyOf(gunsmithRequestOf({ ...STATE, ...state }, TASK, repeated, limitSec), 'regular', 'en');

test('Optimize: weights, limits, locks, bans and buying settings each change the key', () => {
  const changed = [
    optimize({}, { ergoWeight: 50 }), optimize({}, { useTchebycheff: true }), optimize({}, { maxMoa: 2 }), optimize({}, { precision: 'fast' }), optimize({ useBudget: true }),
    optimize({ minErgo: 40 }), optimize({ useMinMag: true, minMagCapacity: 30 }), optimize({ preventOverswing: true }), optimize({ useTrueErgo: true }),
    optimize({ includedModIds: ['a'] }), optimize({ excludedModIds: ['c'] }), optimize({ ownedModIds: ['a'] }), optimize({ ownedModIds: ['a', 'a'] }), optimize({ includedCategories: ['x'] }), optimize({ excludedCategories: ['x'] }),
    optimize({ fleaAvailable: false }), optimize({ barterAvailable: true }), optimize({ playerLevel: 10 }), optimize({ traderLevels: { ...DEFAULT_TRADER_LEVELS, prapor: 1 } }),
    optimize({}, {}, 'pve'),
  ];
  assert.equal(new Set([optimize(), ...changed]).size, changed.length + 1);
});

test('Optimize: a change that was taken back, or that the request does not use, keeps the key', () => {
  assert.equal(optimize({ includedModIds: ['b', 'a'] }), optimize(), 'a lock removed and added again');
  assert.equal(optimize({ ownedModIds: ['b', 'a'] }), optimize({ ownedModIds: ['a', 'b'] }), 'parts marked in another order');
  assert.equal(optimize({ maxPrice: 1 }), optimize(), 'the budget is off');
  assert.equal(optimize({ equipErgoPenalty: -10 }), optimize(), 'only TrueErgo and Prevent Overswing read it');
  assert.equal(optimize({}, { timeLimitSec: 120 }), optimize(), 'the time limit is not what was asked');
});

test('Gunsmith: the buying settings change the key; the settings of the other tabs do not', () => {
  assert.equal(new Set([gunsmith(), gunsmith({ fleaAvailable: false }), gunsmith({ playerLevel: 5 }), gunsmith({ ownedModIds: ['a'] })]).size, 4);
  assert.equal(gunsmith({ minErgo: 90, useBudget: true, excludedModIds: ['z'] }, true, 300), gunsmith());
});

test('Explore: the trade-off, the resolution, its limit and the weapons change the key', () => {
  const keys = [explore(), explore({ ignore: 'ergo' }), explore({ steps: 20 }), explore({ axisLimit: 90_000 }), explore({}, { weaponId: 'ak' }), explore({}, { fleaAvailable: false })];
  assert.equal(new Set(keys).size, keys.length);
});
