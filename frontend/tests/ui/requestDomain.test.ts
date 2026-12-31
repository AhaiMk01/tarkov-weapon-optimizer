// The request domain of the UI (src/api/requestDomain.ts; ADR 0013 section 5, Phase 2.8): the MOA floor request carries every field of the Optimize
// domain except the MOA cap it searches (not just the weapon id), unset constraints stay unset (never 0), Optimize and Explore are built on the same
// domain, and the floor request reaches the solver intact (the witness scope of the real runtime shows it).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { GunsmithTask, MOAFloorResponse, OptimizeResponse } from '../../src/api/client';
import {
  domainRequestOf, exploreRequestOf, floorRequestKey, floorRequestOf, gunsmithRequestOf, optimizeRequestOf,
} from '../../src/api/requestDomain';
import type { OptimizeExtras, RequestDomainState } from '../../src/api/requestDomain';
import type { LoadedState } from '../../src/solver/dataService';
import { epochNow } from '../../src/solver/requestGuard';
import { DEFAULT_TRADER_LEVELS } from '../../src/solver/types';
import type { ItemLookup } from '../../src/solver/types';
import { createWorkerRuntime } from '../../src/solver/workerRuntime';
import type { WorkerOutMessage } from '../../src/solver/workerProtocol';
import { gunWith, lookupOf, modWith, slot, trader, WEAPON } from '../physical/lpFixtures';

const DEFAULT: RequestDomainState = {
  weaponId: 'gun-1', useBudget: false, maxPrice: 200000, minErgo: 0, useMinMag: false, minMagCapacity: 0, useTrueErgo: false, preventOverswing: false,
  equipErgoPenalty: 0, loadedRound: null, includedModIds: [], excludedModIds: [], includedCategories: [], excludedCategories: [], ownedModIds: [],
  traderLevels: { ...DEFAULT_TRADER_LEVELS }, playerLevel: 60, fleaAvailable: true, barterAvailable: false, barterExcludeDogtags: true,
};

const FULL: RequestDomainState = {
  weaponId: 'gun-1', useBudget: true, maxPrice: 250000, minErgo: 45, useMinMag: true, minMagCapacity: 30, useTrueErgo: true, preventOverswing: true,
  equipErgoPenalty: -15, loadedRound: 'round-1', includedModIds: ['m1', 'm2'], excludedModIds: ['m3'], includedCategories: ['cat-a', 'cat-b'], excludedCategories: ['cat-c'], ownedModIds: ['m4', 'm4'],
  traderLevels: { ...DEFAULT_TRADER_LEVELS, prapor: 2, ref: 0 }, playerLevel: 42, fleaAvailable: false, barterAvailable: true, barterExcludeDogtags: false,
};

const NOT_IN_A_FLOOR_REQUEST = ['max_moa', 'ergo_weight', 'recoil_weight', 'price_weight', 'use_tchebycheff', 'precise_mode'];

test('the floor request carries every domain field with its value, and nothing about the cap, the objective or the precision', () => {
  const request = floorRequestOf(FULL);
  assert.deepEqual(request, {
    weapon_id: 'gun-1',
    use_true_ergo: true,
    max_price: 250000,
    min_ergonomics: 45,
    min_mag_capacity: 30,
    prevent_overswing: true,
    equip_ergo_modifier: -0.15,
    loaded_round: 'round-1',
    include_items: ['m1', 'm2'],
    exclude_items: ['m3'],
    include_categories: [['cat-a'], ['cat-b']],
    exclude_categories: ['cat-c'],
    trader_levels: { ...DEFAULT_TRADER_LEVELS, prapor: 2, ref: 0 },
    player_level: 42,
    flea_available: false,
    barter_available: true,
    barter_exclude_dogtags: false,
    owned_items: ['m4', 'm4'],
  });
  for (const key of NOT_IN_A_FLOOR_REQUEST) assert.equal(key in request, false, `${key} is not part of a floor request`);
});

test('unset constraints are undefined, never 0: the floor asks the same question as an Optimize with every control off', () => {
  const request = floorRequestOf(DEFAULT);
  assert.equal(request.weapon_id, 'gun-1');
  for (const key of ['use_true_ergo', 'max_price', 'min_ergonomics', 'min_mag_capacity', 'prevent_overswing', 'equip_ergo_modifier', 'loaded_round', 'include_items', 'exclude_items', 'include_categories', 'exclude_categories'] as const) {
    assert.equal(request[key], undefined, key);
  }
  assert.equal(request.flea_available, true);
  assert.equal(request.barter_available, false);
  assert.equal(request.player_level, 60);
  assert.deepEqual(request.trader_levels, DEFAULT_TRADER_LEVELS);
});

test('owned parts go with every request, Gunsmith included, and are not sent while none is marked', () => {
  const requestsOf = (state: RequestDomainState) => [
    optimizeRequestOf(state, { ergoWeight: 1, recoilWeight: 1, priceWeight: 1, useTchebycheff: false, maxMoa: null, precision: 'auto' }),
    exploreRequestOf(state, { ignore: 'price', steps: 10, maxMoa: null, precision: 'auto', axisLimit: null }),
    gunsmithRequestOf(state, { weapon_id: 'gun-1', constraints: {}, required_item_ids: [], excluded_item_ids: [], required_category_group_ids: [] } as unknown as GunsmithTask, false),
    floorRequestOf(state),
  ];
  for (const request of requestsOf({ ...DEFAULT, ownedModIds: ['vudu', 'rail', 'rail'] })) assert.deepEqual(request.owned_items, ['vudu', 'rail', 'rail']);
  const { ownedModIds: _none, ...unstated } = DEFAULT;
  for (const request of [...requestsOf(DEFAULT), ...requestsOf(unstated)]) assert.equal('owned_items' in request, false);
});

test('the equipment ergonomics modifier applies only with TrueErgo or Prevent Overswing, as a fraction', () => {
  assert.equal(floorRequestOf({ ...DEFAULT, equipErgoPenalty: -20 }).equip_ergo_modifier, undefined);
  assert.equal(floorRequestOf({ ...DEFAULT, equipErgoPenalty: -20, useTrueErgo: true }).equip_ergo_modifier, -0.2);
  assert.equal(floorRequestOf({ ...DEFAULT, equipErgoPenalty: -20, preventOverswing: true }).equip_ergo_modifier, -0.2);
  assert.equal(floorRequestOf({ ...DEFAULT, equipErgoPenalty: 0, preventOverswing: true }).equip_ergo_modifier, 0, 'a real 0% modifier is sent, not dropped');
});

test('the round applies only with TrueErgo or Prevent Overswing, and never to a Gunsmith search', () => {
  const round = { ...DEFAULT, loadedRound: 'round-1' };
  assert.equal(floorRequestOf(round).loaded_round, undefined);
  assert.equal(floorRequestOf({ ...round, useTrueErgo: true }).loaded_round, 'round-1');
  assert.equal(floorRequestOf({ ...round, preventOverswing: true }).loaded_round, 'round-1');
  const task = { weapon_id: 'gun-1', constraints: {}, required_item_ids: [], excluded_item_ids: [], required_category_group_ids: [] } as unknown as GunsmithTask;
  assert.equal(gunsmithRequestOf({ ...round, useTrueErgo: true, preventOverswing: true }, task, false).loaded_round, undefined);
});

test('the floor request is the domain of Optimize and Explore: the same fields with the same values', () => {
  const floor = floorRequestOf(FULL);
  assert.deepEqual(domainRequestOf(FULL), floor);
  const optimize = optimizeRequestOf(FULL, { ergoWeight: 33, recoilWeight: 34, priceWeight: 33, useTchebycheff: true, maxMoa: 1.5, precision: 'auto' });
  for (const [key, value] of Object.entries(floor)) assert.deepEqual((optimize as unknown as Record<string, unknown>)[key], value, key);
  assert.deepEqual([optimize.ergo_weight, optimize.recoil_weight, optimize.price_weight, optimize.use_tchebycheff, optimize.max_moa, optimize.precise_mode], [33, 34, 33, true, 1.5, 'auto']);
  const noCap = optimizeRequestOf(DEFAULT, { ergoWeight: 1, recoilWeight: 1, priceWeight: 1, useTchebycheff: false, maxMoa: null, precision: 'fast' });
  assert.equal(noCap.max_moa, undefined, 'no cap is undefined, never 0');
  assert.equal(noCap.use_tchebycheff, undefined);
  const explore = exploreRequestOf(FULL, { ignore: 'price', steps: 12, maxMoa: null, precision: 'precise', axisLimit: null });
  for (const [key, value] of Object.entries(floor)) assert.deepEqual((explore as unknown as Record<string, unknown>)[key], value, key);
  assert.deepEqual([explore.ignore, explore.steps, explore.precise_mode], ['price', 12, 'precise']);
});

test('allow_repeated_parts (Advanced menu, Fast only): carried by Optimize and Explore, never by the floor domain; off is undefined, never false', () => {
  const x = { ergoWeight: 1, recoilWeight: 1, priceWeight: 0, useTchebycheff: false, maxMoa: null, precision: 'fast' as const };
  assert.equal(optimizeRequestOf(DEFAULT, x).allow_repeated_parts, undefined, 'off is the default and is not sent');
  assert.equal(optimizeRequestOf(DEFAULT, { ...x, allowRepeatedParts: false }).allow_repeated_parts, undefined);
  assert.equal(optimizeRequestOf(DEFAULT, { ...x, allowRepeatedParts: true }).allow_repeated_parts, true);
  const e = { ignore: 'price' as const, steps: 10, maxMoa: null, precision: 'fast' as const, axisLimit: null };
  assert.equal(exploreRequestOf(DEFAULT, e).allow_repeated_parts, undefined);
  assert.equal(exploreRequestOf(DEFAULT, { ...e, allowRepeatedParts: false }).allow_repeated_parts, undefined);
  assert.equal(exploreRequestOf(DEFAULT, { ...e, allowRepeatedParts: true }).allow_repeated_parts, true);
  // Neither the domain nor the floor request has the field, so toggling it never asks the floor again.
  assert.ok(!('allow_repeated_parts' in domainRequestOf(FULL)));
  assert.ok(!('allow_repeated_parts' in floorRequestOf(FULL)));
  // Nothing else of the Optimize or Explore request changes with the option.
  const without = (r: object): object => Object.fromEntries(Object.entries(r).filter(([key]) => key !== 'allow_repeated_parts'));
  assert.deepEqual(without(optimizeRequestOf(FULL, { ...x, allowRepeatedParts: true })), without(optimizeRequestOf(FULL, x)));
  assert.deepEqual(without(exploreRequestOf(FULL, { ...e, allowRepeatedParts: true })), without(exploreRequestOf(FULL, e)));
});

test('the time limit (Advanced menu): carried by Optimize, Explore and Gunsmith in milliseconds, never by the floor; the 60 s default changes no request', () => {
  const x = { ergoWeight: 1, recoilWeight: 1, priceWeight: 0, useTchebycheff: false, maxMoa: null, precision: 'auto' as const };
  const e = { ignore: 'price' as const, steps: 10, maxMoa: null, precision: 'auto' as const, axisLimit: null };
  const builders = {
    optimize: (timeLimitSec?: number) => optimizeRequestOf(FULL, { ...x, timeLimitSec }),
    explore: (timeLimitSec?: number) => exploreRequestOf(FULL, { ...e, timeLimitSec }),
    gunsmith: (timeLimitSec?: number) => gunsmithRequestOf(FULL, TASK, false, timeLimitSec),
  };
  for (const [name, build] of Object.entries(builders)) {
    const plain = build();
    assert.ok(!('time_limit_ms' in plain), name);
    assert.deepEqual(build(60), plain, `${name}: the default is not sent`);
    assert.deepEqual(build(15), { ...plain, time_limit_ms: 15_000 }, name);
    assert.deepEqual(build(300), { ...plain, time_limit_ms: 300_000 }, name);
  }
  assert.ok(!('time_limit_ms' in floorRequestOf(FULL)), 'changing the limit never asks the floor again');
});

test('the Explore axis limit lands on the swept axis; a control already set on that axis wins; a zero or absent limit sets nothing', () => {
  const x = { steps: 10, maxMoa: null, precision: 'auto' as const };
  const price = exploreRequestOf(DEFAULT, { ...x, ignore: 'price', axisLimit: 90000 });
  assert.deepEqual([price.max_price, price.min_ergonomics, price.max_recoil_v], [90000, undefined, undefined]);
  const ergo = exploreRequestOf(DEFAULT, { ...x, ignore: 'ergo', axisLimit: 40 });
  assert.deepEqual([ergo.max_price, ergo.min_ergonomics, ergo.max_recoil_v], [undefined, 40, undefined]);
  const recoil = exploreRequestOf(DEFAULT, { ...x, ignore: 'recoil', axisLimit: 55 });
  assert.deepEqual([recoil.max_price, recoil.min_ergonomics, recoil.max_recoil_v], [undefined, undefined, 55]);
  const budgetWins = exploreRequestOf({ ...DEFAULT, useBudget: true, maxPrice: 120000 }, { ...x, ignore: 'price', axisLimit: 90000 });
  assert.equal(budgetWins.max_price, 120000);
  const ergoControlWins = exploreRequestOf({ ...DEFAULT, minErgo: 50 }, { ...x, ignore: 'ergo', axisLimit: 40 });
  assert.equal(ergoControlWins.min_ergonomics, 50);
  for (const axisLimit of [0, null, -5]) {
    const r = exploreRequestOf(DEFAULT, { ...x, ignore: 'price', axisLimit });
    assert.deepEqual([r.max_price, r.min_ergonomics, r.max_recoil_v], [undefined, undefined, undefined]);
  }
  assert.equal(exploreRequestOf(DEFAULT, { ...x, ignore: 'price', axisLimit: null, maxMoa: 2 }).max_moa, 2);
});

test('the floor is asked again when ANY domain field changes, and not otherwise', () => {
  const key = (s: RequestDomainState, mode = 'regular', lang = 'en') => floorRequestKey(floorRequestOf(s), mode, lang);
  const base = key(DEFAULT);
  assert.equal(key({ ...DEFAULT }), base, 'an identical domain is the same question');
  const changes: Partial<RequestDomainState>[] = [
    { weaponId: 'gun-2' }, { useBudget: true }, { useBudget: true, maxPrice: 1 }, { minErgo: 10 }, { useMinMag: true, minMagCapacity: 20 }, { useTrueErgo: true },
    { preventOverswing: true }, { useTrueErgo: true, equipErgoPenalty: -10 }, { includedModIds: ['m'] }, { excludedModIds: ['m'] }, { includedCategories: ['c'] },
    { excludedCategories: ['c'] }, { traderLevels: { ...DEFAULT_TRADER_LEVELS, skier: 1 } }, { playerLevel: 30 }, { fleaAvailable: false }, { barterAvailable: true },
    { barterExcludeDogtags: false },
  ];
  for (const change of changes) assert.notEqual(key({ ...DEFAULT, ...change }), base, JSON.stringify(change));
  assert.notEqual(key(DEFAULT, 'pve'), base, 'the game mode');
  assert.notEqual(key(DEFAULT, 'regular', 'zh'), base, 'the language');
  // A change that does not reach the request (the budget amount while the budget is off) is not a new question.
  assert.equal(key({ ...DEFAULT, maxPrice: 5 }), base);
});

// ---------------------------------------------------------------------------------------------------------------------------
// The Gunsmith request
// ---------------------------------------------------------------------------------------------------------------------------

const TASK: GunsmithTask = {
  id: 'objective-1', unchecked: [], excluded_item_ids: ['big-mag'],
  task_name: 'Task', weapon_id: 'gun-7', weapon_name: 'Gun 7',
  constraints: { min_ergonomics: 38, max_recoil_sum: 600, min_mag_capacity: 20, min_sighting_range: 150, max_weight: 4.2 },
  required_item_ids: ['r1', 'r2'], required_item_names: ['R1', 'R2'],
  required_category_group_ids: [['c1', 'c2'], ['c3']], required_category_names: [['C1', 'C2'], ['C3']],
};

test('the Gunsmith request is the task asked under the player acquisition settings: always Precise, and always for the cheapest build', () => {
  assert.deepEqual(gunsmithRequestOf(FULL, TASK, true), {
    weapon_id: 'gun-7',
    ergo_weight: 1e-6,
    recoil_weight: 1e-6,
    price_weight: 1,
    min_ergonomics: 38,
    max_recoil_sum: 600,
    min_mag_capacity: 20,
    min_sighting_range: 150,
    max_weight: 4.2,
    include_items: ['r1', 'r2'],
    exclude_items: ['big-mag'],
    include_categories: [['c1', 'c2'], ['c3']],
    trader_levels: { ...DEFAULT_TRADER_LEVELS, prapor: 2, ref: 0 },
    player_level: 42,
    flea_available: false,
    barter_available: true,
    barter_exclude_dogtags: false,
    owned_items: ['m4', 'm4'],
    precise_mode: true,
    allow_repeated_parts: true,
  });
});

test('the Gunsmith request asks under the same acquisition settings as Optimize, Explore and the floor, and carries none of the Optimize controls', () => {
  const gunsmith = gunsmithRequestOf(FULL, TASK, false) as unknown as Record<string, unknown>;
  const acquisition = ['trader_levels', 'player_level', 'flea_available', 'barter_available', 'barter_exclude_dogtags', 'owned_items'] as const;
  const floor = floorRequestOf(FULL) as unknown as Record<string, unknown>;
  for (const key of acquisition) assert.deepEqual(gunsmith[key], floor[key], key);
  // A change to any acquisition control reaches the Gunsmith call.
  for (const change of [{ traderLevels: { ...DEFAULT_TRADER_LEVELS, skier: 1 } }, { playerLevel: 15 }, { fleaAvailable: true }, { barterAvailable: false }, { barterExcludeDogtags: true }, { ownedModIds: ['m4'] }]) {
    assert.notDeepEqual(gunsmithRequestOf({ ...FULL, ...change }, TASK, false), gunsmithRequestOf(FULL, TASK, false), JSON.stringify(change));
  }
  // The budget, the minimums, the filters and the TrueErgo / Prevent Overswing controls are not the task's.
  for (const key of ['max_price', 'use_true_ergo', 'prevent_overswing', 'equip_ergo_modifier', 'exclude_categories', 'max_moa', 'use_tchebycheff']) {
    assert.equal(gunsmith[key], undefined, key);
  }
  assert.deepEqual(gunsmith.exclude_items, ['big-mag'], 'the parts the task rules out, not the player filter');
  assert.equal(gunsmith.min_ergonomics, 38, 'the task minimum, not the 45 of the Optimize control');
  assert.equal(gunsmith.min_mag_capacity, 20, 'the task minimum, not the 30 of the Optimize control');
  assert.equal(gunsmith.weapon_id, 'gun-7', 'the task weapon, not the selected gun');
});

test('a task with no required parts and no constraints sends none of them; the repeated-parts option is carried only when on', () => {
  const bare: GunsmithTask = { ...TASK, constraints: {}, required_item_ids: [], excluded_item_ids: [], required_category_group_ids: [] };
  const request = gunsmithRequestOf(DEFAULT, bare, false);
  for (const key of ['min_ergonomics', 'max_recoil_sum', 'min_mag_capacity', 'min_sighting_range', 'max_weight', 'include_items', 'exclude_items', 'include_categories', 'allow_repeated_parts'] as const) {
    assert.equal(request[key], undefined, key);
  }
  assert.equal(request.precise_mode, true);
  assert.equal(gunsmithRequestOf(DEFAULT, bare, true).allow_repeated_parts, true);
});

// ---------------------------------------------------------------------------------------------------------------------------
// A weight of zero: builds that tie on the weighted stats
// ---------------------------------------------------------------------------------------------------------------------------

type Weights = [ergo: number, recoil: number, price: number];
type Part = { ergo?: number; recoil?: number; price: number };

/** Solves a gun whose one slot takes `wanted` or `other`, and requires `wanted`. Each part gets each id once, because a missing tie-break can still fall the right way by id. */
async function assertChosen(wanted: Part, other: Part, weights: Weights, extra: Partial<OptimizeExtras & RequestDomainState> = {}): Promise<void> {
  const [ergoWeight, recoilWeight, priceWeight] = weights;
  for (const [wantedId, otherId] of [['a', 'b'], ['b', 'a']]) {
    const entry = (id: string, { price, ...stats }: Part): [string, ReturnType<typeof modWith>] => [id, modWith(id, { ...stats, offers: [trader('prapor', 1, price)] })];
    const itemLookup = lookupOf(
      gunWith(WEAPON, { slots: [slot('s1', ['a', 'b'], true)], offers: [trader('prapor', 1, 1000)] }),
      entry(wantedId, wanted), entry(otherId, other),
    );
    const posted: WorkerOutMessage[] = [];
    const state: LoadedState = { guns: [], mods: [], itemLookup, loadedAt: 0, generation: 1 };
    const runtime = createWorkerRuntime({ post: m => { posted.push(structuredClone(m)); }, loadData: async () => state });
    const request = optimizeRequestOf({ ...DEFAULT, weaponId: WEAPON, ...extra }, { ergoWeight, recoilWeight, priceWeight, useTchebycheff: false, maxMoa: null, precision: 'precise', ...extra });
    runtime.receive({ type: 'optimize', id: 1, payload: { request, lang: 'en', gameMode: 'regular', deadline: epochNow() + 120_000 } });
    await runtime.idle();
    const response = posted.find(m => m.id === 1 && m.type !== 'snapshot')?.payload as OptimizeResponse;
    assert.equal(response.status, 'optimal', JSON.stringify(response));
    assert.equal(response.selected_items[0]?.id, wantedId, `weights ${weights}, wanted part is ${wantedId}`);
  }
}

for (const precision of ['precise', 'fast'] as const) {
  for (const useTrueErgo of [false, true]) {
    test(`with the price weight at 0, builds that tie on the weighted stats are decided by price (${precision}${useTrueErgo ? ', TrueErgo' : ''})`, async () => {
      for (const weights of [[100, 0, 0], [0, 100, 0], [50, 50, 0], [1, 0, 0]] as Weights[]) {
        await assertChosen({ ergo: 5, recoil: -0.1, price: 90_000 }, { ergo: 5, recoil: -0.1, price: 1_400_000 }, weights, { precision, useTrueErgo });
      }
    });
  }
}

test('at the same weighted stat and the same price, the better remaining stat wins', async () => {
  const [plain, moreErgo, lessRecoil] = [{ ergo: 2, recoil: -0.1, price: 5000 }, { ergo: 5, recoil: -0.1, price: 5000 }, { ergo: 2, recoil: -0.2, price: 5000 }];
  await assertChosen(moreErgo, plain, [0, 0, 100]);
  await assertChosen(lessRecoil, plain, [0, 0, 100]);
  await assertChosen(moreErgo, plain, [0, 100, 0]);
  await assertChosen(lessRecoil, plain, [100, 0, 0]);
});

test('a tie-break never costs the weighted stat, and price comes before the other unweighted stat', async () => {
  await assertChosen({ ergo: 6, price: 1_400_000 }, { ergo: 5, recoil: -0.3, price: 1000 }, [100, 0, 0]);
  await assertChosen({ ergo: 5, recoil: -0.1, price: 20_000 }, { ergo: 5, recoil: -0.3, price: 40_000 }, [100, 0, 0]);
});

test('a tie-break weight is the double nearest to its decimal, for every slider position: the exact solver refuses longer ones', () => {
  for (let k = 1; k <= 100; k++) {
    const at = (ergoWeight: number, recoilWeight: number, priceWeight: number) =>
      optimizeRequestOf(DEFAULT, { ergoWeight, recoilWeight, priceWeight, useTchebycheff: false, maxMoa: null, precision: 'precise' });
    const price = at(k, k, 0), stats = at(0, 0, k);
    assert.deepEqual([price.price_weight, stats.ergo_weight, stats.recoil_weight], [Number(`${k}e-4`), Number(`${k}e-6`), Number(`${k}e-6`)]);
  }
});

test('all weights at 0 is the equal split the interface shows for it', async () => {
  await assertChosen({ ergo: 5, recoil: -0.1, price: 90_000 }, { ergo: 5, recoil: -0.1, price: 1_400_000 }, [0, 0, 0]);
  await assertChosen({ ergo: 20, recoil: -0.2, price: 90_000 }, { price: 90_000 }, [0, 0, 0]);
});

test('Sweet Spot keeps the weights as set', () => {
  const request = optimizeRequestOf(DEFAULT, { ergoWeight: 100, recoilWeight: 0, priceWeight: 0, useTchebycheff: true, maxMoa: null, precision: 'auto' });
  assert.deepEqual([request.ergo_weight, request.recoil_weight, request.price_weight], [100, 0, 0]);
});

// ---------------------------------------------------------------------------------------------------------------------------
// The floor request reaches the solver intact
// ---------------------------------------------------------------------------------------------------------------------------

/** A required barrel slot (replacement by 4.297, 1.074 or 0.537 MOA), an optional scope: the best barrel costs 500, the scope 300. */
const floorLookup = (): ItemLookup => lookupOf(
  gunWith(WEAPON, { coi: 0.0625, slots: [slot('barrel', ['b_wide', 'b_mid', 'b_best'], true), slot('optic', ['scope'])] }),
  ['b_wide', modWith('b_wide', { coi: 0.125 })],
  ['b_mid', modWith('b_mid', { coi: 0.03125 })],
  ['b_best', modWith('b_best', { coi: 0.015625, offers: [trader('prapor', 1, 500)] })],
  ['scope', modWith('scope', { accuracy: 10, offers: [trader('prapor', 1, 300)] })],
);

test('through the real runtime, the floor request built from the UI state is what the floor witness is found under: budget, markets, levels, filters', async () => {
  const posted: WorkerOutMessage[] = [];
  const state: LoadedState = { guns: [], mods: [], itemLookup: floorLookup(), loadedAt: 0, generation: 1 };
  const runtime = createWorkerRuntime({ post: m => { posted.push(structuredClone(m)); }, loadData: async () => state });
  const ui: RequestDomainState = {
    ...DEFAULT, weaponId: WEAPON, useBudget: true, maxPrice: 5100, excludedModIds: ['b_best'], traderLevels: { ...DEFAULT_TRADER_LEVELS, prapor: 1 }, playerLevel: 15,
    fleaAvailable: false, barterAvailable: false,
  };
  runtime.receive({ type: 'computeMOAFloor', id: 1, payload: { request: floorRequestOf(ui), lang: 'en', gameMode: 'regular', deadline: epochNow() + 120_000 } });
  await runtime.idle();
  const message = posted.find(m => m.id === 1 && m.type !== 'snapshot');
  assert.equal(message?.type, 'result');
  const floor = message?.payload as MOAFloorResponse;
  assert.equal(floor.status, 'model_proved', JSON.stringify(floor));
  const scope = floor.witness?.scope;
  assert.equal(scope?.feasibility.max_price, 5100, 'the budget is a hard constraint of the floor');
  assert.deepEqual(scope?.feasibility.exclude_items, ['b_best']);
  assert.equal(scope?.acquisition.flea_available, false);
  assert.equal(scope?.acquisition.player_level, 15);
  assert.equal(scope?.acquisition.trader_levels?.prapor, 1);
  // The excluded best barrel and the budget change the minimum: it is not the floor of the weapon alone.
  assert.ok(!floor.witness?.selected_item_ids.includes('b_best'));
});

test('a MOA cap on a floor request is ignored: the floor searches the cap, so a stray one cannot narrow it', async () => {
  const floorOf = async (extra: object): Promise<MOAFloorResponse> => {
    const posted: WorkerOutMessage[] = [];
    const state: LoadedState = { guns: [], mods: [], itemLookup: floorLookup(), loadedAt: 0, generation: 1 };
    const runtime = createWorkerRuntime({ post: m => { posted.push(structuredClone(m)); }, loadData: async () => state });
    runtime.receive({ type: 'computeMOAFloor', id: 1, payload: { request: { ...floorRequestOf({ ...DEFAULT, weaponId: WEAPON }), ...extra }, lang: 'en', gameMode: 'regular', deadline: epochNow() + 120_000 } });
    await runtime.idle();
    return posted.find(m => m.id === 1 && m.type !== 'snapshot')?.payload as MOAFloorResponse;
  };
  const plain = await floorOf({});
  assert.equal(plain.status, 'model_proved', JSON.stringify(plain));
  const stray = await floorOf({ max_moa: 0.001 });
  assert.deepEqual([stray.status, stray.floor, stray.display_floor, stray.proved_lower_bound], [plain.status, plain.floor, plain.display_floor, plain.proved_lower_bound]);
  assert.deepEqual(stray.witness?.selected_item_ids, plain.witness?.selected_item_ids);
});
