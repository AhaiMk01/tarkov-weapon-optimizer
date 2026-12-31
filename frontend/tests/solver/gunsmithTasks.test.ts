// The Gunsmith task list, offline: the live tarkov.dev tasks document reaches the UI through the real worker runtime with every requirement kept (what
// the optimizer enforces, what it cannot check), the saved list stands in when the document cannot be read, and the saved list in the repository
// has the thresholds the live quests had when it was last refreshed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunsmithRequestOf } from '../../src/api/requestDomain';
import type { RequestDomainState } from '../../src/api/requestDomain';
import type { GunsmithTask, GunsmithTasksResponse, OptimizeResponse } from '../../src/api/client';
import { DEFAULT_TRADER_LEVELS } from '../../src/solver/types';
import type { GunsmithTaskRecord, ItemLookup } from '../../src/solver/types';
import { createWorkerRuntime } from '../../src/solver/workerRuntime';
import type { WorkerDeps } from '../../src/solver/workerRuntime';
import type { WorkerOperation, WorkerOutMessage } from '../../src/solver/workerProtocol';
import { gunWith, lookupOf, modWith, slot, trader, WEAPON } from '../physical/lpFixtures';

const SAVED = JSON.parse(readFileSync(new URL('../../public/tasks.json', import.meta.url), 'utf8')) as GunsmithTaskRecord[];

const lookup: ItemLookup = lookupOf(
  gunWith(WEAPON, { ergo: 40, recoilV: 100, recoilH: 100, slots: [slot('grip', ['cheap', 'good']), slot('mag', ['mag5', 'mag10', 'mag20'], true)] }),
  ['cheap', modWith('cheap', { ergo: 5, offers: [trader('prapor', 1, 1000)] })],
  ['good', modWith('good', { ergo: 30, recoil: -0.3, offers: [trader('prapor', 1, 9000)] })],
  ['mag5', modWith('mag5', { capacity: 5, offers: [trader('prapor', 1, 900)] })],
  ['mag10', modWith('mag10', { capacity: 10, offers: [trader('prapor', 1, 800)] })],
  ['mag20', modWith('mag20', { capacity: 20, offers: [trader('prapor', 1, 100)] })],
);

Object.assign(lookup[WEAPON].data, { shortName: 'M4' });
Object.assign(lookup.good.stats, { category_id: 'tactical', category: 'Functional mod > Comb. tact. device', handbook_categories: ['Flashlights'] });

/** The attributes the source always sends; 0 with ">=" is its "no requirement". */
const NONE = Object.fromEntries(
  ['accuracy', 'durability', 'effectiveDistance', 'ergonomics', 'height', 'magazineCapacity', 'muzzleVelocity', 'recoil', 'weight', 'width'].map(k => [k, { value: 0, compareMethod: '>=' }]),
);
const build = (id: string, attributes: Record<string, unknown> = {}, over: Record<string, unknown> = {}) => ({
  id, type: 'buildWeapon', item: WEAPON, containsAll: [], containsCategory: [], buildAttributes: { ...NONE, durability: { value: 60, compareMethod: '>=' }, ...attributes }, ...over,
});
const tasksDoc = (tasks: Record<string, unknown>) => ({ tasks });
const NAMES = { 'q2 name': 'Gunsmith - Part 2', 'q10 name': 'Gunsmith - Part 10' };

const LIVE = {
  tasks: tasksDoc({
    q10: { name: 'q10 name', objectives: [build('o10')] },
    errand: { name: 'errand name', objectives: [{ id: 'x', type: 'visit' }] },
    q2: {
      name: 'q2 name',
      objectives: [
        build('o2a', {
          ergonomics: { value: 49, compareMethod: '>=' }, recoil: { value: 350, compareMethod: '<=' }, magazineCapacity: { value: 73, compareMethod: '>=' },
          effectiveDistance: { value: 800, compareMethod: '>=' }, weight: { value: 3.8, compareMethod: '<=' },
          height: { value: 1, compareMethod: '<=' }, width: { value: 4, compareMethod: '<=' },
        }, { containsAll: ['good'], containsCategory: ['silencer', 'tactical'] }),
        build('o2b', { magazineCapacity: { value: 10, compareMethod: '<=' } }),
      ],
    },
  }),
  tasks_en: NAMES,
};

/** Serve `docs` as the JSON API of `mode` and `saved` as the site's own `tasks.json`; everything else fails. */
async function withFetch<T>(mode: string, docs: Record<string, unknown>, run: () => Promise<T>, saved: unknown = SAVED): Promise<T> {
  const original = globalThis.fetch;
  const warn = console.warn;
  console.warn = () => {};
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input);
    const name = url.replace(`https://json.tarkov.dev/${mode}/`, '');
    if (url === '/tasks.json') return new Response(JSON.stringify(saved));
    return name in docs ? new Response(JSON.stringify({ data: docs[name] })) : new Response('', { status: 404 });
  }) as typeof fetch;
  try {
    return await run();
  } finally {
    globalThis.fetch = original;
    console.warn = warn;
  }
}

/** One request to a real worker runtime over the fixture item data. */
async function ask<T>(type: WorkerOperation, payload: Record<string, unknown>, deps: Partial<WorkerDeps> = {}): Promise<T> {
  const posted: WorkerOutMessage[] = [];
  const runtime = createWorkerRuntime({
    post: m => { posted.push(m); },
    loadData: async () => ({ guns: [], mods: [], itemLookup: lookup, loadedAt: 0, generation: 1 }),
    ...deps,
  });
  runtime.receive({ type, id: 1, payload: { lang: 'en', gameMode: 'regular', ...payload } });
  await runtime.idle();
  assert.equal(posted.length, 1);
  assert.equal(posted[0].type, 'result', JSON.stringify(posted[0].payload));
  return posted[0].payload as T;
}
const tasksOf = (mode = 'regular', lang = 'en') => ask<GunsmithTasksResponse>('getGunsmithTasks', { lang, gameMode: mode });

test('the live quests are the task list: every weapon of a quest, all of its requirements, "Part 2" before "Part 10"', async () => {
  const { tasks, saved } = await withFetch('regular', LIVE, () => tasksOf());
  assert.equal(saved, false);
  assert.deepEqual(tasks.map(t => [t.id, t.task_name]), [['o2a', 'Gunsmith - Part 2'], ['o2b', 'Gunsmith - Part 2'], ['o10', 'Gunsmith - Part 10']]);
  assert.ok(tasks.every(t => t.weapon_short_name === 'M4'));
  const [first, second, last] = tasks;
  assert.deepEqual(first.constraints, { min_ergonomics: 49, max_recoil_sum: 350, min_mag_capacity: 73, min_sighting_range: 800, max_weight: 3.8 });
  assert.deepEqual(first.unchecked, [{ attribute: 'height', compare: '<=', value: 1 }, { attribute: 'width', compare: '<=', value: 4 }]);
  assert.deepEqual(first.required_item_ids, ['good']);
  assert.deepEqual(first.required_category_group_ids, [['silencer'], ['tactical']], 'a part of each category, not of either');
  assert.deepEqual(first.required_category_names[1], ['Comb. tact. device'], 'the category the quest names, not a handbook section its parts are filed under');
  assert.deepEqual(second.constraints, { max_mag_capacity: 10 });
  assert.deepEqual([last.constraints, last.unchecked], [{}, []], 'zeros are no requirement');
});

test('the list is the one of the game mode, with quest names in the player language and English where a name is missing', async () => {
  const docs = { ...LIVE, tasks_ru: { 'q2 name': 'Оружейник - Часть 2' } };
  const { tasks, saved } = await withFetch('pvp-season', docs, () => tasksOf('pvp-season', 'ru-RU'));
  assert.equal(saved, false);
  assert.deepEqual(new Set(tasks.map(t => t.task_name)), new Set(['Оружейник - Часть 2', 'Gunsmith - Part 10']));
});

test('a category that only contains the categories of parts is shown by its name, not its id', async () => {
  const parent = { id: 'functional', name: 'Functional mod', parent: { id: 'weapon-mod', name: 'Weapon mod', parent: null } };
  Object.assign(lookup.cheap.data as object, { bsgCategory: { id: 'foregrip', name: 'Foregrip', parent } });
  const docs = { ...LIVE, tasks: tasksDoc({ q2: { name: 'q2 name', objectives: [build('o', {}, { containsCategory: ['weapon-mod', 'functional', 'foregrip', 'tactical', 'unheard-of'] })] } }) };
  const { tasks } = await withFetch('regular', docs, () => tasksOf());
  assert.deepEqual(tasks[0].required_category_names, [['Weapon mod'], ['Functional mod'], ['Foregrip'], ['Comb. tact. device'], ['unheard-of']]);
});

const malformed = (objective: unknown) => ({ ...LIVE, tasks: tasksDoc({ q2: { name: 'q2 name', objectives: [objective] } }) });
for (const [what, docs] of Object.entries({
  'the document cannot be fetched': {},
  'there are no build quests': { ...LIVE, tasks: tasksDoc({}) },
  'a threshold is not a number': malformed(build('o', { ergonomics: { value: '49', compareMethod: '>=' } })),
  'a comparison is unknown': malformed(build('o', { ergonomics: { value: 49, compareMethod: '!=' } })),
  'the requirements are missing': malformed(build('o', {}, { buildAttributes: undefined })),
  'the requirements are null': malformed(build('o', {}, { buildAttributes: null })),
  'the requirements are a list': malformed(build('o', {}, { buildAttributes: [] })),
  'the required parts are missing': malformed(build('o', {}, { containsAll: undefined })),
})) {
  test(`the saved list is shown, and marked as saved, when ${what}`, async () => {
    const own = [{ ...SAVED[0], weapon_id: WEAPON, required_item_ids: [] }, { ...SAVED[1], weapon_id: 'a gun the item data does not have' }];
    const { tasks, saved } = await withFetch('regular', docs, () => tasksOf(), own);
    assert.equal(saved, true);
    assert.deepEqual(tasks.map(t => t.id), [SAVED[0].id], 'a task without its gun is left out instead of failing the list');
  });
}

test('the saved list has the thresholds of the live quests of 2026-12-28', () => {
  const of = (weapon: string) => SAVED.filter(t => t.weapon_id === weapon);
  assert.equal(SAVED.length, 30);
  assert.equal(new Set(SAVED.map(t => t.id)).size, 30, 'two weapons of one quest are two tasks');
  assert.equal(of('59984ab886f7743e98271174')[0].constraints.min_ergonomics, 49, 'PP-19-01');
  assert.deepEqual(of('606587252535c57a13424cfd')[0].constraints, { min_sighting_range: 300, min_ergonomics: 30, min_mag_capacity: 73, max_recoil_sum: 350 }, 'Mk47 Mutant');
  assert.deepEqual(of('5580223e4bdc2d1c128b457f').map(t => t.constraints), [{ min_ergonomics: 42 }], 'MP-43-1C');
  assert.equal(of('5bfea6e90db834001b7347f3')[0].constraints.max_mag_capacity, 5, 'M700');
  assert.deepEqual(of('54491c4f4bdc2db1078b4568')[0].unchecked, [{ attribute: 'height', compare: '<=', value: 1 }, { attribute: 'width', compare: '<=', value: 4 }], 'MP-133');
});

const PLAYER: RequestDomainState = {
  weaponId: 'other', useBudget: false, maxPrice: 0, minErgo: 0, useMinMag: false, minMagCapacity: 0, useTrueErgo: false, preventOverswing: false,
  equipErgoPenalty: 0, loadedRound: null, includedModIds: [], excludedModIds: [], includedCategories: [], excludedCategories: [], ownedModIds: [],
  traderLevels: { ...DEFAULT_TRADER_LEVELS }, playerLevel: 60, fleaAvailable: true, barterAvailable: false, barterExcludeDogtags: true,
};

/** The build the Gunsmith tab gets for a quest with these attributes. */
async function buildFor(attributes: Record<string, unknown>): Promise<string[]> {
  const { tasks } = await withFetch('regular', malformed(build('o', attributes)), () => tasksOf());
  const request = gunsmithRequestOf(PLAYER, tasks[0] as GunsmithTask, false);
  const r = await ask<OptimizeResponse>('optimize', { request });
  assert.equal(r.physical_certificate, 'certified_optimal', r.reason);
  return [...r.selected_item_ids ?? []].sort();
}

test('a task gets its cheapest passing build, although a better one can be bought', async () => {
  assert.deepEqual(await buildFor({ ergonomics: { value: 42, compareMethod: '>=' } }), ['cheap', 'mag20']);
  assert.deepEqual(await buildFor({ ergonomics: { value: 60, compareMethod: '>=' } }), ['good', 'mag20']);
});

test('a largest allowed magazine rules out the cheaper bigger ones', async () => {
  assert.deepEqual(await buildFor({ magazineCapacity: { value: 10, compareMethod: '<=' } }), ['mag10']);
  assert.deepEqual(await buildFor({ magazineCapacity: { value: 5, compareMethod: '<=' } }), ['mag5']);
});
