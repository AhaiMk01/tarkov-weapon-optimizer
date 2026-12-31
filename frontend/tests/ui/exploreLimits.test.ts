import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { domainRequestOf, exploreRequestOf } from '../../src/api/requestDomain';
import type { RequestDomainState } from '../../src/api/requestDomain';
import { hasNoBuildsUnderLimits, inheritedLimitsOf, overridingLimitOf, recoveryActionsOf } from '../../src/components/explore/exploreLimits';
import type { SharedRequest } from '../../src/components/explore/exploreLimits';
import { relaxationActionOf } from '../../src/components/optimize/relaxation';
import type { ExploreWeaponRun } from '../../src/components/explore/exploreView';
import type { ExploreResponse } from '../../src/api/client';
import { PUBLIC_REASONS } from '../../src/solver/physical/reasons';
import { DEFAULT_TRADER_LEVELS } from '../../src/solver/types';

const en = JSON.parse(readFileSync(new URL('../../public/locales/en.json', import.meta.url), 'utf8')) as Record<string, Record<string, string>>;
const t = (key: string, params: Record<string, string | number>): string => {
  const [section, name] = key.split('.');
  return en[section][name].replace(/\{\{(\w+)\}\}/g, (_, p: string) => String(params[p]));
};

const OFF: RequestDomainState = {
  weaponId: 'gun-1', useBudget: false, maxPrice: 200000, minErgo: 0, useMinMag: false, minMagCapacity: 0, useTrueErgo: false, preventOverswing: false,
  equipErgoPenalty: 0, loadedRound: null, includedModIds: [], excludedModIds: [], includedCategories: [], excludedCategories: [], ownedModIds: [],
  traderLevels: { ...DEFAULT_TRADER_LEVELS }, playerLevel: 60, fleaAvailable: true, barterAvailable: true, barterExcludeDogtags: true,
};
const ALL: RequestDomainState = {
  ...OFF, useBudget: true, minErgo: 60, useMinMag: true, minMagCapacity: 30, preventOverswing: true,
  includedModIds: ['a', 'b'], excludedModIds: ['c'], includedCategories: ['x'], excludedCategories: ['y', 'z'], ownedModIds: ['d'],
};
const shared = (state: RequestDomainState, maxMoa?: number): SharedRequest => ({ ...domainRequestOf(state), max_moa: maxMoa });

test('with nothing set in Optimize there is no inherited limit, whatever the unused values are', () => {
  assert.deepEqual(inheritedLimitsOf(shared(OFF), t), []);
});

test('every Optimize limit is named with its value', () => {
  assert.deepEqual(inheritedLimitsOf(shared(ALL, 1.5), t).map(l => l.label), [
    `Budget Limit ≤ ₽${(200000).toLocaleString()}`, 'Min Ergonomics ≥ 60', 'Min Magazine Capacity ≥ 30', 'Max MOA (Spread) ≤ 1.50', 'Prevent Overswing',
    'Locked parts: 2', 'Required part types: 1', 'Banned parts: 1', 'Banned part types: 2',
  ]);
});

test('no constraint of the Explore request is left unnamed; the round is named in the picker of the Explore tab', () => {
  const request = exploreRequestOf({ ...ALL, loadedRound: 'm855' }, { ignore: 'price', steps: 10, maxMoa: 1.5, precision: 'auto', axisLimit: null });
  const SHOWN_ELSEWHERE = ['weapon_id', 'use_true_ergo', 'equip_ergo_modifier', 'loaded_round', 'trader_levels', 'player_level', 'flea_available', 'barter_available', 'barter_exclude_dogtags', 'owned_items', 'ignore', 'steps', 'precise_mode'];
  const sent = Object.entries(request).filter(([key, value]) => value !== undefined && !SHOWN_ELSEWHERE.includes(key)).map(([key]) => key);
  assert.deepEqual(inheritedLimitsOf(shared(ALL, 1.5), t).map(l => l.id as string).sort(), sent.sort());
});

test('the limit named as replacing Explore\'s own is the one the request carries', () => {
  const sent = (ignore: 'price' | 'recoil' | 'ergo') => exploreRequestOf(ALL, { ignore, steps: 10, maxMoa: null, precision: 'auto', axisLimit: 7 });
  assert.equal(sent('price').max_price, 200000);
  assert.match(overridingLimitOf('price', shared(ALL), t)!, /^Budget Limit/);
  assert.equal(sent('ergo').min_ergonomics, 60);
  assert.match(overridingLimitOf('ergo', shared(ALL), t)!, /^Min Ergonomics/);
  assert.equal(sent('recoil').max_recoil_v, 7);
  assert.equal(overridingLimitOf('recoil', shared(ALL), t), null);
  assert.equal(overridingLimitOf('price', shared(OFF), t), null);
});

test('after an empty run every limit in force can be removed and every closed market opened', () => {
  const closed = shared({ ...OFF, useBudget: true, fleaAvailable: false, barterAvailable: false });
  assert.deepEqual(recoveryActionsOf(closed, { tradeoff: 'recoil', value: 40 }, t), [
    { id: 'max_price', label: `Remove Budget Limit ≤ ₽${(200000).toLocaleString()}` },
    { id: 'axis_limit', label: 'Remove Max Vertical Recoil ≤ 40' },
    { id: 'flea_available', label: 'Allow Flea Market' },
    { id: 'barter_available', label: 'Allow barter trades' },
  ]);
});

test('after an empty run rounds that count can be left out of the weight, as in Optimize', () => {
  const ids = (loadedRound: string | null) => recoveryActionsOf(shared({ ...OFF, useTrueErgo: true, loadedRound }), null, t);
  assert.deepEqual(ids('m855'), [{ id: 'loaded_round', label: relaxationActionOf({ kind: 'loaded_round' }, { traderLevels: OFF.traderLevels, ownedModIds: [], partName: id => id }, t)!.label }]);
  assert.deepEqual(ids(null), []);
});

test('after an empty run no constraint of the request is without an action, except those the player finds beside the traders', () => {
  const request = exploreRequestOf({ ...ALL, loadedRound: 'm855', fleaAvailable: false, barterAvailable: false }, { ignore: 'recoil', steps: 10, maxMoa: 1.5, precision: 'auto', axisLimit: null });
  const NO_ACTION = ['weapon_id', 'use_true_ergo', 'equip_ergo_modifier', 'trader_levels', 'player_level', 'barter_exclude_dogtags', 'owned_items', 'ignore', 'steps', 'precise_mode'];
  const sent = Object.entries(request).filter(([key, value]) => value !== undefined && !NO_ACTION.includes(key)).map(([key]) => key);
  const offered = recoveryActionsOf(shared({ ...ALL, loadedRound: 'm855', fleaAvailable: false, barterAvailable: false }, 1.5), null, t).map(a => a.id as string);
  assert.deepEqual(offered.sort(), sent.sort());
});

test('Explore\'s own limit is not offered while it has no effect', () => {
  const ids = (state: RequestDomainState, value: number) => recoveryActionsOf(shared(state), { tradeoff: 'price', value }, t).map(a => a.id);
  assert.deepEqual(ids(OFF, 100), ['axis_limit']);
  assert.deepEqual(ids(OFF, 0), []);
  assert.deepEqual(ids({ ...OFF, useBudget: true }, 100), ['max_price']);
});

const run = (phase: ExploreWeaponRun['phase'], response: Partial<ExploreResponse> | null): ExploreWeaponRun =>
  ({ weaponId: 'g', weaponName: 'G', phase, response: response as ExploreResponse | null });

test('the limits are blamed only when the search proved or found that nothing meets them', () => {
  const empty = run('done', { points: [], curve_status: 'infeasible' });
  const ended = (...runs: ExploreWeaponRun[]) => hasNoBuildsUnderLimits({ phase: 'settled', runs });
  assert.equal(ended(empty), true);
  assert.equal(ended(run('done', { points: [], curve_status: 'invalid', reason: PUBLIC_REASONS.approximateModelInfeasible })), true);
  assert.equal(ended(run('done', { points: [], curve_status: 'invalid', reason: PUBLIC_REASONS.timeLimitReached })), false);
  assert.equal(ended(run('cancelled', null)), false);
  assert.equal(ended(run('failed', null)), false);
  assert.equal(ended(empty, run('done', { points: [{} as ExploreResponse['points'][number]], curve_status: 'complete' })), false);
  assert.equal(hasNoBuildsUnderLimits({ phase: 'running', runs: [empty] }), false);
});
