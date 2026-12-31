// The one-click fixes under an answer with no build (src/components/optimize/relaxation.ts): the text and the control values of each, and that clicking one
// gives a request the real runtime answers with a build.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DiagnosisLimits, GunsmithTask, InfeasibleDiagnosis, OptimizeRequest, OptimizeResponse, Relaxation } from '../../src/api/client';
import { gunsmithRequestOf, optimizeRequestOf } from '../../src/api/requestDomain';
import type { RequestDomainState } from '../../src/api/requestDomain';
import { hasNoBuildUnderLimits } from '../../src/components/common/resultView';
import { relaxationActionOf } from '../../src/components/optimize/relaxation';
import type { ControlPatch, RelaxationContext } from '../../src/components/optimize/relaxation';
import { epochNow } from '../../src/solver/requestGuard';
import { DEFAULT_TRADER_LEVELS } from '../../src/solver/types';
import type { ItemLookup } from '../../src/solver/types';
import { createWorkerRuntime } from '../../src/solver/workerRuntime';
import type { WorkerOutMessage } from '../../src/solver/workerProtocol';
import { barter, flea, gunWith, lookupOf, modWith, slot, trader, WEAPON } from '../physical/lpFixtures';

const EN = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public/locales/en.json'), 'utf8')) as Record<string, Record<string, string>>;

/** The English text, as i18next would fill it. */
const t = (key: string, params: Record<string, string | number>): string => {
  const [section, name] = key.split('.');
  return EN[section][name].replace(/\{\{(\w+)\}\}/g, (_, param: string) => String(params[param]));
};

const contextOf = (state: Pick<RequestDomainState, 'traderLevels' | 'ownedModIds'>): RelaxationContext => ({ ...state, ownedModIds: state.ownedModIds ?? [], partName: id => `name of ${id}` });
const LEVELS = { ...DEFAULT_TRADER_LEVELS, prapor: 2, mechanic: 2 };
const CONTEXT = contextOf({ traderLevels: LEVELS, ownedModIds: ['grip', 'grip'] });

test('each fix says the exact new setting and moves only its own controls', () => {
  const cases: [Relaxation, string, ControlPatch][] = [
    [{ kind: 'max_moa', value: 1.2 }, 'Raise Max MOA to 1.20', { maxMoa: 1.2 }],
    [{ kind: 'max_price', value: 250_000 }, `Raise budget to ₽${(250_000).toLocaleString()}`, { maxPrice: 250_000 }],
    [{ kind: 'min_ergonomics', value: 52 }, 'Lower Min Ergonomics to 52', { minErgo: 52 }],
    [{ kind: 'min_ergonomics', value: 0 }, 'Turn off Min Ergonomics', { minErgo: 0 }],
    [{ kind: 'min_mag_capacity', value: 30 }, 'Lower Min Magazine Capacity to 30', { minMagCapacity: 30 }],
    [{ kind: 'min_mag_capacity', value: 0 }, 'Turn off Min Magazine Capacity', { useMinMag: false, minMagCapacity: 0 }],
    [{ kind: 'prevent_overswing' }, 'Turn off Prevent Overswing', { preventOverswing: false }],
    [{ kind: 'loaded_round' }, 'Do not count rounds in the weight', { loadedRound: null }],
    [{ kind: 'include_items' }, 'Clear locked parts', { includedModIds: [] }],
    [{ kind: 'include_categories' }, 'Clear required part types', { includedCategories: [] }],
    [{ kind: 'exclude_items' }, 'Clear banned parts', { excludedModIds: [] }],
    [{ kind: 'exclude_categories' }, 'Clear banned part types', { excludedCategories: [] }],
    [{ kind: 'flea_available' }, 'Allow Flea Market', { fleaAvailable: true }],
    [{ kind: 'barter_available' }, 'Allow barter trades', { barterAvailable: true }],
    [{ kind: 'barter_exclude_dogtags' }, 'Allow dogtag barters', { barterExcludeDogtags: false }],
    [{ kind: 'player_level', value: 25 }, 'Raise player level to 25', { playerLevel: 25 }],
    [{ kind: 'trader_levels', levels: { mechanic: 3, prapor: 4 } }, 'Raise traders: Mechanic LL 3, Prapor LL 4', { traderLevels: { ...LEVELS, mechanic: 3, prapor: 4 } }],
    [{ kind: 'owned_items', ids: ['vudu', 'mount'] }, 'I already have: name of vudu, name of mount', { ownedModIds: ['grip', 'grip', 'vudu', 'mount'] }],
  ];
  for (const [relaxation, label, patch] of cases) assert.deepEqual(relaxationActionOf(relaxation, CONTEXT, t), { label, patch });
});

test('a limit the Optimize tab has no control for gets no button', () => {
  assert.equal(relaxationActionOf({ kind: 'max_weight', value: 3 }, CONTEXT, t), null);
  assert.equal(relaxationActionOf({ kind: 'min_sighting_range', value: 800 }, CONTEXT, t), null);
});

/** The runtime's final answer to one request built from the controls. */
async function ask<T>(type: 'optimize' | 'diagnose', lookup: ItemLookup, state: RequestDomainState, maxMoa: number | null): Promise<T> {
  return send(type, lookup, optimizeRequestOf(state, { ergoWeight: 1, recoilWeight: 1, priceWeight: 1, useTchebycheff: false, maxMoa, precision: 'auto' }));
}

async function send<T>(type: 'optimize' | 'diagnose', lookup: ItemLookup, request: OptimizeRequest, limits?: DiagnosisLimits): Promise<T> {
  const posted: WorkerOutMessage[] = [];
  const runtime = createWorkerRuntime({ post: m => { posted.push(m); }, loadData: async () => ({ guns: [], mods: [], itemLookup: lookup, loadedAt: 0, generation: 1 }) });
  runtime.receive({ type, id: 1, payload: { request, limits, lang: 'en', gameMode: 'regular', deadline: epochNow() + 60_000 } });
  await runtime.idle();
  const message = posted.find(m => m.type !== 'snapshot')!;
  assert.equal(message.type, 'result', JSON.stringify(message.payload));
  return message.payload as T;
}

const CLOSED: RequestDomainState = {
  weaponId: WEAPON, useBudget: false, maxPrice: 200_000, minErgo: 0, useMinMag: false, minMagCapacity: 0, useTrueErgo: false, preventOverswing: false,
  equipErgoPenalty: 0, loadedRound: null, includedModIds: [], excludedModIds: [], includedCategories: [], excludedCategories: [], ownedModIds: [],
  traderLevels: { ...DEFAULT_TRADER_LEVELS, prapor: 1 }, playerLevel: 20, fleaAvailable: false, barterAvailable: false, barterExcludeDogtags: true,
};

test('a Gunsmith task blocked by buying limits offers those only, and each one passes the task', async () => {
  const lookup = lookupOf(
    gunWith(WEAPON, { ergo: 40, slots: [slot('grip', ['plain', 'good'], true)] }),
    ['plain', modWith('plain', {})],
    ['good', modWith('good', { ergo: 20, offers: [flea(400), trader('prapor', 3, 900), barter('skier', 1, 700)] })],
  );
  const task = { weapon_id: WEAPON, constraints: { min_ergonomics: 55 }, required_item_ids: [], excluded_item_ids: [], required_category_group_ids: [] } as unknown as GunsmithTask;
  const requestOf = (state: RequestDomainState) => gunsmithRequestOf(state, task, false);
  assert.equal(hasNoBuildUnderLimits(await send<OptimizeResponse>('optimize', lookup, requestOf(CLOSED))), true);
  const { relaxations, complete } = await send<InfeasibleDiagnosis>('diagnose', lookup, requestOf(CLOSED), 'acquisition');
  assert.deepEqual([relaxations.map(r => r.kind), complete], [['flea_available', 'trader_levels', 'barter_available'], true]);
  for (const relaxation of relaxations) {
    const { label, patch } = relaxationActionOf(relaxation, contextOf(CLOSED), t)!;
    assert.equal((await send<OptimizeResponse>('optimize', lookup, requestOf({ ...CLOSED, ...patch }))).status, 'optimal', label);
  }
});

test('every button offered for a request with no build gives a build when its values are applied', async () => {
  const lookup = lookupOf(
    gunWith(WEAPON, { coi: 0.0625, ergo: 40, weight: 3, slots: [slot('barrel', ['wide', 'good'], true), slot('mag', ['m30'])] }),
    ['wide', modWith('wide', { coi: 0.125 })],
    ['good', modWith('good', { coi: 0.03125, ergo: 5, offers: [flea(400), trader('prapor', 3, 900), barter('skier', 1, 700)] })],
    ['m30', modWith('m30', { capacity: 30 })],
  );
  const cases: { state: RequestDomainState; maxMoa: number | null; kinds: Relaxation['kind'][] }[] = [
    { state: CLOSED, maxMoa: 2, kinds: ['max_moa', 'flea_available', 'trader_levels', 'barter_available'] },
    { state: { ...CLOSED, useBudget: true, maxPrice: 3_000 }, maxMoa: null, kinds: ['max_price'] },
    { state: { ...CLOSED, minErgo: 80 }, maxMoa: null, kinds: ['min_ergonomics'] },
    { state: { ...CLOSED, useMinMag: true, minMagCapacity: 60 }, maxMoa: null, kinds: ['min_mag_capacity'] },
    { state: { ...CLOSED, includedModIds: ['good'] }, maxMoa: null, kinds: ['owned_items', 'include_items', 'flea_available', 'trader_levels', 'barter_available'] },
    { state: { ...CLOSED, excludedModIds: ['wide', 'good'] }, maxMoa: null, kinds: ['exclude_items'] },
  ];
  for (const { state, maxMoa, kinds } of cases) {
    assert.equal(hasNoBuildUnderLimits(await ask<OptimizeResponse>('optimize', lookup, state, maxMoa)), true);
    const { relaxations, complete } = await ask<InfeasibleDiagnosis>('diagnose', lookup, state, maxMoa);
    assert.deepEqual([relaxations.map(r => r.kind), complete], [kinds, true]);
    for (const relaxation of relaxations) {
      const { label, patch: { maxMoa: raised = maxMoa, ...domain } } = relaxationActionOf(relaxation, contextOf(state), t)!;
      const answer = await ask<OptimizeResponse>('optimize', lookup, { ...state, ...domain }, raised);
      assert.equal(answer.status, 'optimal', label);
    }
  }
});

test('a part found in raid: locked it has no build, marked as owned it is on the gun for free, outside the budget', async () => {
  const lookup = lookupOf(
    gunWith(WEAPON, { slots: [slot('optic', ['vudu', 'dot'], true)] }),
    ['vudu', modWith('vudu', { offers: [barter('skier', 4, 64_000)] })],
    ['dot', modWith('dot', { ergo: 50 })],
  );
  const wanted = { ...CLOSED, includedModIds: ['vudu'], useBudget: true, maxPrice: 5_000 };
  assert.equal(hasNoBuildUnderLimits(await ask<OptimizeResponse>('optimize', lookup, wanted, null)), true);
  const build = await ask<OptimizeResponse>('optimize', lookup, { ...wanted, ownedModIds: ['vudu'] }, null);
  assert.deepEqual(build.selected_items.map(item => [item.id, item.price, item.acquisition?.source]), [['vudu', 0, 'owned']]);
  assert.equal(build.final_stats?.total_price, build.selected_preset?.price);

  const notForced = await ask<OptimizeResponse>('optimize', lookup, { ...CLOSED, ownedModIds: ['vudu'] }, null);
  assert.deepEqual(notForced.selected_item_ids, ['dot'], 'owning a part does not put it on the gun');
});

test('no build keeps the loaded gun from overswinging: weighing it unloaded is offered, and gives one', async () => {
  const rounds = [{ id: 'round', name: 'Round', short_name: 'Round', weight: 0.02, caliber: 'Test' }];
  const magazine = modWith('m60', { weight: 0.3, capacity: 60 });
  magazine.stats.rounds = rounds;
  const gun = gunWith(WEAPON, { weight: 2.5, slots: [slot('mag', ['m60'])] });
  gun.stats.rounds = rounds;
  const lookup = lookupOf(gun, ['m60', magazine]);
  const loaded = { ...CLOSED, preventOverswing: true, loadedRound: 'round' };
  assert.equal(hasNoBuildUnderLimits(await ask<OptimizeResponse>('optimize', lookup, loaded, null)), true);
  const { relaxations, complete } = await ask<InfeasibleDiagnosis>('diagnose', lookup, loaded, null);
  assert.deepEqual([relaxations.map(r => r.kind), complete], [['loaded_round', 'prevent_overswing'], true]);
  for (const relaxation of relaxations) {
    const { label, patch } = relaxationActionOf(relaxation, contextOf(loaded), t)!;
    assert.equal((await ask<OptimizeResponse>('optimize', lookup, { ...loaded, ...patch }, null)).status, 'optimal', label);
  }
});
