// The diagnosis of a request with no build (src/solver/diagnoseInfeasible.ts), on small guns and the pinned native build. Each case checks the answer against
// the solver itself: the suggested change gives a build, and a setting any closer to the player's own does not.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCompatibilityMap } from '../../src/solver/compatibilityMap';
import { DIAGNOSIS_SOLVE_LIMIT_MS, diagnoseInfeasible } from '../../src/solver/diagnoseInfeasible';
import type { DiagnosisDeps } from '../../src/solver/diagnoseInfeasible';
import { solveFast } from '../../src/solver/physical/solveFast';
import { fixedGuard } from '../../src/solver/runtimeGuard';
import { DEFAULT_TRADER_LEVELS } from '../../src/solver/types';
import { loadGun } from '../../src/solver/loadedGun';
import type { GunStats, InfeasibleDiagnosis, ItemLookup, ModStats, Relaxation, SolveParams } from '../../src/solver/types';
import { barter, flea, gunWith, lookupOf, modWith, slot, trader, WEAPON } from '../physical/lpFixtures';

const LEVELS = { ...DEFAULT_TRADER_LEVELS, prapor: 1, skier: 1 };

const paramsOf = (itemLookup: ItemLookup, over: Partial<SolveParams> = {}): SolveParams => ({
  weaponId: WEAPON, itemLookup, compatibilityMap: buildCompatibilityMap(WEAPON, itemLookup),
  fleaAvailable: true, playerLevel: 60, barterAvailable: true, barterExcludeDogtags: false, traderLevels: DEFAULT_TRADER_LEVELS, ...over,
});

const guardWith = (cancelled: () => boolean) => fixedGuard(performance.now() + 60_000, { cancelled });
const liveGuard = () => guardWith(() => false);

const hasBuild = async (params: SolveParams): Promise<boolean> => (await solveFast({ params, guard: liveGuard() })).kind === 'build';

async function diagnose(params: SolveParams): Promise<Relaxation[]> {
  assert.equal(await hasBuild(params), false, 'the case is one with no build');
  const { relaxations, complete } = await diagnoseInfeasible(params, liveGuard());
  assert.equal(complete, true);
  return relaxations;
}

/** One required slot, so exactly one of `parts` is on the gun. */
const oneOf = (gunSpec: Parameters<typeof gunWith>[1], parts: Record<string, Parameters<typeof modWith>[1]>): ItemLookup =>
  lookupOf(gunWith(WEAPON, { ...gunSpec, slots: [slot('part', Object.keys(parts), true)] }), ...Object.entries(parts).map(([id, spec]) => [id, modWith(id, spec)] as [string, ReturnType<typeof modWith>]));

const barrels = (): ItemLookup => oneOf({ coi: 0.0625 }, { wide: { coi: 0.125 }, mid: { coi: 0.03125 } });

test('Max MOA: the lowest value a build reaches, rounded up, and a hundredth less has none', async () => {
  const params = paramsOf(barrels(), { maxMOA: 0.5 });
  const [relaxation, ...others] = await diagnose(params);
  assert.deepEqual(others, []);
  assert.deepEqual(relaxation, { kind: 'max_moa', value: 1.08 });
  assert.equal(await hasBuild({ ...params, maxMOA: 1.08 }), true);
  assert.equal(await hasBuild({ ...params, maxMOA: 1.07 }), false);
});

test('budget: the cheapest build, rounded up to a thousand', async () => {
  const params = paramsOf(oneOf({}, { cheap: { offers: [trader('prapor', 1, 2300)] }, dear: { offers: [trader('prapor', 1, 9000)] } }), { maxPrice: 6000 });
  assert.deepEqual(await diagnose(params), [{ kind: 'max_price', value: 8000 }]);
  assert.equal(await hasBuild({ ...params, maxPrice: 8000 }), true);
  assert.equal(await hasBuild({ ...params, maxPrice: 7000 }), false);
});

test('Min Ergonomics: the highest a build reaches, rounded down', async () => {
  const params = paramsOf(oneOf({ ergo: 40 }, { a: { ergo: 5 }, b: { ergo: 12.5 } }), { minErgonomics: 70 });
  assert.deepEqual(await diagnose(params), [{ kind: 'min_ergonomics', value: 52 }]);
  assert.equal(await hasBuild({ ...params, minErgonomics: 52 }), true);
  assert.equal(await hasBuild({ ...params, minErgonomics: 53 }), false);
});

test('Min Magazine Capacity: the largest magazine that fits, or no minimum when the gun takes none', async () => {
  assert.deepEqual(
    await diagnose(paramsOf(oneOf({}, { m20: { capacity: 20 }, m30: { capacity: 30 }, m10: { capacity: 10 } }), { minMagCapacity: 60 })),
    [{ kind: 'min_mag_capacity', value: 30 }]);
  assert.deepEqual(await diagnose(paramsOf(oneOf({}, { plain: {} }), { minMagCapacity: 60 })), [{ kind: 'min_mag_capacity', value: 0 }]);
});

test('on a loaded gun the suggested capacity is one that takes the round, and the magazine a loaded gun must have is no limit to lower', async () => {
  const round = { id: 'round', name: 'Round', short_name: 'Round', weight: 0.01, caliber: 'Test' };
  const lookup = oneOf({}, { m30: { capacity: 30 }, m45: { capacity: 45 } });
  (lookup[WEAPON].stats as GunStats).rounds = [round];
  (lookup.m30.stats as ModStats).rounds = [round];
  (lookup.m45.stats as ModStats).rounds = [{ ...round, id: 'another' }];
  const loaded = paramsOf(loadGun(lookup, WEAPON, 'round'), { loadedRound: 'round' });
  const kinds = async (minMagCapacity: number) => (await diagnose({ ...loaded, minMagCapacity })).filter(r => r.kind === 'min_mag_capacity');
  assert.deepEqual(await kinds(40), [{ kind: 'min_mag_capacity', value: 30 }]);
  const banned = await diagnose({ ...loaded, minMagCapacity: 1, excludeItems: ['m30'] });
  assert.ok(banned.length > 0 && banned.every(r => r.kind !== 'min_mag_capacity'), JSON.stringify(banned));
});

test('Max Weight and Min Sighting Range (limits of a Gunsmith task) are measured too', async () => {
  const lookup = oneOf({ weight: 2 }, { light: { weight: 0.505, sighting: 300 }, heavy: { weight: 1.5, sighting: 800 } });
  assert.deepEqual(await diagnose(paramsOf(lookup, { maxWeight: 2 })), [{ kind: 'max_weight', value: 2.51 }]);
  assert.deepEqual(await diagnose(paramsOf(lookup, { minSightingRange: 1000 })), [{ kind: 'min_sighting_range', value: 800 }]);
});

test('Prevent Overswing, locked and banned parts are offered as switches, each only where it is what rules the build out', async () => {
  const heavy = paramsOf(oneOf({ weight: 9, ergo: 10 }, { plain: {} }), { preventOverswing: true });
  assert.deepEqual(await diagnose(heavy), [{ kind: 'prevent_overswing' }]);

  const two = oneOf({}, { a: { categories: ['cat-a'] }, b: { categories: ['cat-b'] } });
  assert.deepEqual(await diagnose(paramsOf(two, { includeItems: ['a', 'b'] })), [{ kind: 'include_items' }]);
  assert.deepEqual(await diagnose(paramsOf(two, { includeCategories: [['cat-a'], ['cat-b']] })), [{ kind: 'include_categories' }]);
  assert.deepEqual(await diagnose(paramsOf(two, { excludeItems: ['a', 'b'] })), [{ kind: 'exclude_items' }]);
  assert.deepEqual(await diagnose(paramsOf(two, { excludeCategories: ['cat-a', 'cat-b'] })), [{ kind: 'exclude_categories' }]);
});

test('a required part nobody sells: having it is offered, and only for the parts the build takes from the player', async () => {
  const lookup = lookupOf(
    gunWith(WEAPON, { slots: [slot('optic', ['vudu', 'dot']), slot('grip', ['found', 'sold'])] }),
    ['vudu', modWith('vudu', { offers: [trader('prapor', 4, 900)] })], ['dot', modWith('dot', {})],
    ['found', modWith('found', { offers: [] })], ['sold', modWith('sold', {})]);
  const params = paramsOf(lookup, { includeItems: ['vudu', 'found'], traderLevels: LEVELS });
  assert.deepEqual(await diagnose(params), [{ kind: 'owned_items', ids: ['vudu', 'found'] }, { kind: 'include_items' }]);
  assert.equal(await hasBuild({ ...params, ownedItems: ['vudu', 'found'] }), true);
  assert.equal(await hasBuild({ ...params, ownedItems: ['vudu'] }), false);

  assert.deepEqual(await diagnose({ ...params, ownedItems: ['found'] }),
    [{ kind: 'owned_items', ids: ['vudu'] }, { kind: 'include_items' }, { kind: 'trader_levels', levels: { prapor: 4 } }]);
  assert.deepEqual((await diagnoseInfeasible(params, liveGuard(), { limits: 'acquisition' })).relaxations, [{ kind: 'owned_items', ids: ['vudu', 'found'] }]);
  assert.deepEqual((await diagnoseInfeasible(params, liveGuard(), { limits: 'ownership' })).relaxations, [{ kind: 'owned_items', ids: ['vudu', 'found'] }]);
});

test('having a part is not offered where it does not help: a conflict stays a conflict, and a part that is sold is not asked for', async () => {
  const two = oneOf({}, { a: { offers: [] }, b: {} });
  assert.deepEqual(await diagnose(paramsOf(two, { includeItems: ['a', 'b'] })), [{ kind: 'include_items' }]);
  assert.deepEqual((await diagnoseInfeasible(paramsOf(two, { includeItems: ['a', 'b'] }), liveGuard(), { limits: 'ownership' })).relaxations, []);
  const sold = oneOf({}, { a: { offers: [trader('prapor', 1, 9000)] } });
  assert.deepEqual((await diagnose(paramsOf(sold, { includeItems: ['a'], maxPrice: 6000 }))).map(r => r.kind), ['max_price']);
});

test('Flea Market, barters, dogtag barters and player level', async () => {
  const fleaOnly = oneOf({}, { part: { offers: [flea(500)], fleaMinLevel: 25 } });
  assert.deepEqual(await diagnose(paramsOf(fleaOnly, { fleaAvailable: false })), [{ kind: 'flea_available' }]);
  assert.deepEqual(await diagnose(paramsOf(fleaOnly, { playerLevel: 20 })), [{ kind: 'player_level', value: 25 }]);

  assert.deepEqual(await diagnose(paramsOf(oneOf({}, { part: { offers: [barter('prapor', 1, 500)] } }), { barterAvailable: false })), [{ kind: 'barter_available' }]);
  assert.deepEqual(
    await diagnose(paramsOf(oneOf({}, { part: { offers: [barter('prapor', 1, 500, true)] } }), { barterExcludeDogtags: true })),
    [{ kind: 'barter_exclude_dogtags' }]);
});

test('trader levels: only the traders the build needs, each no higher than needed', async () => {
  // The cheapest build at level 3 buys from both traders; one of them is enough.
  const lookup = lookupOf(
    gunWith(WEAPON, { slots: [slot('part', ['needed'], true)] }),
    ['needed', modWith('needed', { offers: [trader('prapor', 3, 500), trader('skier', 4, 100)] })]);
  assert.deepEqual(await diagnose(paramsOf(lookup, { traderLevels: LEVELS })), [{ kind: 'trader_levels', levels: { prapor: 3 } }]);

  const both = lookupOf(
    gunWith(WEAPON, { slots: [slot('x', ['px'], true), slot('y', ['sy'], true)] }),
    ['px', modWith('px', { offers: [trader('prapor', 2, 500)] })], ['sy', modWith('sy', { offers: [trader('skier', 3, 100)] })]);
  assert.deepEqual(await diagnose(paramsOf(both, { traderLevels: LEVELS })), [{ kind: 'trader_levels', levels: { prapor: 2, skier: 3 } }]);
});

test('every single change that works is reported in a fixed order, and a limit that is not in the way is not', async () => {
  const lookup = oneOf({ coi: 0.0625 }, {
    wide: { coi: 0.125 }, good: { coi: 0.03125, offers: [flea(400), trader('prapor', 3, 600)] },
  });
  const relaxations = await diagnose(paramsOf(lookup, { maxMOA: 2, maxPrice: 50_000, fleaAvailable: false, traderLevels: LEVELS }));
  assert.deepEqual(relaxations.map(r => r.kind), ['max_moa', 'flea_available', 'trader_levels']);
});

test('a diagnosis of the acquisition limits never loosens a requirement, though one would work', async () => {
  const lookup = oneOf({ coi: 0.0625 }, { wide: { coi: 0.125 }, good: { coi: 0.03125, offers: [flea(400)] } });
  const params = paramsOf(lookup, { maxMOA: 2, fleaAvailable: false });
  assert.deepEqual((await diagnose(params)).map(r => r.kind), ['max_moa', 'flea_available']);
  assert.deepEqual(await diagnoseInfeasible(params, liveGuard(), { limits: 'acquisition' }), { relaxations: [{ kind: 'flea_available' }], complete: true });
});

test('nothing is reported when no single change is enough', async () => {
  const params = paramsOf(oneOf({ ergo: 10, coi: 0.0625 }, { plain: {} }), { minErgonomics: 90, maxMOA: 0.1 });
  assert.deepEqual(await diagnose(params), []);
});

// ---------------------------------------------------------------------------------------------------------------------------
// Cancel and time
// ---------------------------------------------------------------------------------------------------------------------------

test('a cancelled diagnosis solves nothing and does not claim to be complete', async () => {
  let solves = 0;
  const solve: DiagnosisDeps['solve'] = async () => { solves++; return { kind: 'empty' }; };
  const diagnosis = await diagnoseInfeasible(paramsOf(barrels(), { maxMOA: 0.5 }), guardWith(() => true), { solve });
  assert.deepEqual(diagnosis, { relaxations: [], complete: false });
  assert.equal(solves, 0);
});

test('a cancel posted during a solve stops the diagnosis before the next one, and what was found is kept', async () => {
  let aborted = false;
  const params = paramsOf(barrels(), { maxMOA: 0.5, excludeItems: ['none'], fleaAvailable: false });
  const snapshots: InfeasibleDiagnosis[] = [];
  let after = 0;
  const diagnosis = await diagnoseInfeasible(params, guardWith(() => aborted), {
    solve: async (p, guard) => {
      if (snapshots.length > 0) {
        after++;
        setTimeout(() => { aborted = true; }, 0);
      }
      return solveFast({ params: p, guard });
    },
    publishSnapshot: s => { snapshots.push(s); },
  });
  assert.equal(after, 1, 'the solve during which the cancel arrived is the last');
  assert.deepEqual(diagnosis, { relaxations: [{ kind: 'max_moa', value: 1.08 }], complete: false });
  assert.deepEqual(snapshots, [diagnosis]);
});

test('a cancel in the middle of a search ends the diagnosis at once: no further solve or yield', async () => {
  let solves = 0;
  let yieldsAfterCancel = 0;
  const guard = guardWith(() => solves >= 2);
  const diagnosis = await diagnoseInfeasible(
    paramsOf(barrels(), { maxMOA: 0.5, preventOverswing: true, excludeItems: ['none'], playerLevel: 1 }),
    { ...guard, yieldMacrotask: async () => { if (guard.cancelled()) yieldsAfterCancel++; } },
    { solve: async params => { solves++; return solveFast({ params, guard: liveGuard() }); } },
  );
  assert.equal(diagnosis.complete, false);
  assert.equal(solves, 2);
  assert.equal(yieldsAfterCancel, 0);
});

test('each solve is capped below the delay after which a cancel would cost the worker, and one that runs out makes the diagnosis incomplete', async () => {
  const budgets: number[] = [];
  const diagnosis = await diagnoseInfeasible(paramsOf(barrels(), { maxMOA: 0.5 }), liveGuard(), {
    solve: async (_, guard) => { budgets.push(guard.deadline - guard.now()); return { kind: 'incomplete' }; },
  });
  assert.deepEqual(diagnosis, { relaxations: [], complete: false });
  assert.ok(budgets.length > 0 && budgets.every(ms => ms <= DIAGNOSIS_SOLVE_LIMIT_MS), `${budgets}`);
  assert.ok(DIAGNOSIS_SOLVE_LIMIT_MS < 2_000);
});
