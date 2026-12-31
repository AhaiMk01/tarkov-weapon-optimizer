// The loaded gun (src/solver/loadedGun.ts), mostly through the real worker runtime: the rounds count while the solver chooses, the shown figures
// stay the unloaded gun's, and a request without a round is answered as if the data had none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ExploreResponse, InfoResponse, MOAFloorResponse, OptimizeRequest, OptimizeResponse } from '../../src/api/client';
import { loadedFigures, loadGun, roundsFor } from '../../src/solver/loadedGun';
import { epochNow } from '../../src/solver/requestGuard';
import type { GunStats, ItemLookup, ModLookupEntry, Round } from '../../src/solver/types';
import { createWorkerRuntime } from '../../src/solver/workerRuntime';
import type { WorkerOutMessage } from '../../src/solver/workerProtocol';
import { gunWith, lookupOf, modWith, slot, trader, WEAPON } from '../physical/lpFixtures';

const round = (id: string, grams: number, caliber = 'Test'): Round => ({ id, name: `${id} name`, short_name: id, weight: grams / 1000, caliber });
const LIGHT = round('light', 5), HEAVY = round('heavy', 20), SUB = round('sub', 10), OTHER = round('other', 8, 'Other');

function withRounds(lookup: ItemLookup, lists: Record<string, Round[]>): ItemLookup {
  for (const [id, rounds] of Object.entries(lists)) (lookup[id] as ModLookupEntry).stats.rounds = rounds;
  return lookup;
}

const gun = (): ItemLookup => withRounds(lookupOf(
  gunWith(WEAPON, { weight: 2.5, ergo: 0, recoilV: 100, recoilH: 100, slots: [slot('mag', ['m10', 'm30', 'drum', 'subonly']), slot('grip', ['g1', 'g2'])] }),
  ['m10', modWith('m10', { ergo: 0, weight: 0.1, capacity: 10, offers: [trader('prapor', 1, 100)] })],
  ['m30', modWith('m30', { ergo: 2, weight: 0.2, capacity: 30, offers: [trader('prapor', 1, 200)] })],
  ['drum', modWith('drum', { ergo: 6, weight: 0.3, capacity: 60, offers: [trader('prapor', 1, 300)] })],
  ['subonly', modWith('subonly', { ergo: 9, weight: 0.1, capacity: 5, offers: [trader('prapor', 1, 50)] })],
  ['g1', modWith('g1', { ergo: 4, recoil: -0.1, weight: 0.1, offers: [trader('prapor', 1, 100)] })],
  ['g2', modWith('g2', { ergo: 8, recoil: -0.02, weight: 0.2, offers: [trader('prapor', 1, 400)] })],
), { [WEAPON]: [LIGHT, HEAVY, SUB], m10: [LIGHT, HEAVY, OTHER], m30: [LIGHT, HEAVY], subonly: [SUB] });

function runtimeOf(lookup: ItemLookup) {
  const posted: WorkerOutMessage[] = [];
  const guns = [{ id: WEAPON, name: 'Gun', properties: { fireModes: [] } }];
  const runtime = createWorkerRuntime({ post: m => { posted.push(m); }, loadData: async () => ({ guns, mods: [], itemLookup: lookup, loadedAt: 0, generation: 1 }) });
  let id = 0;
  return async (type: string, request: Partial<OptimizeRequest> & Record<string, unknown> = {}): Promise<WorkerOutMessage> => {
    const asked = ++id;
    runtime.receive({ type, id: asked, payload: { request: { weapon_id: WEAPON, ...request }, lang: 'en', gameMode: 'regular', deadline: epochNow() + 60_000 } } as never);
    await runtime.idle();
    return posted.find(m => m.id === asked && m.type !== 'snapshot')!;
  };
}
type Ask = ReturnType<typeof runtimeOf>;

const ERGO = { ergo_weight: 1, recoil_weight: 0, price_weight: 0 };
const optimize = async (ask: Ask, request: Partial<OptimizeRequest>): Promise<OptimizeResponse> => {
  const message = await ask('optimize', { ...ERGO, ...request });
  assert.equal(message.type, 'result', JSON.stringify(message.payload));
  return message.payload as OptimizeResponse;
};
/** Fast proves no emptiness. */
const NO_BUILD = { precise: 'infeasible', fast: 'incomplete' };
const magazineOf = (r: OptimizeResponse): string | undefined => r.selected_items.find(i => (i.capacity ?? 0) > 0)?.id;
const roundOf = (lookup: ItemLookup, picked: Round) => roundsFor(lookup, WEAPON).find(r => r.id === picked.id)!;
/** Worked out from the unloaded figures, as for a round the search did not count. */
const figuresOf = ({ final_stats, selected_items }: OptimizeResponse, picked: Round, lookup = gun()) => {
  const { total_weight, true_ergo_delta } = final_stats!;
  return loadedFigures({ total_weight, true_ergo_delta }, selected_items, roundOf(lookup, picked))!;
};
const withoutClock = (r: OptimizeResponse) => ({ ...r, solve_time_ms: 0 });

for (const precise_mode of ['precise', 'fast'] as const) {
  test(`${precise_mode}: Prevent Overswing holds for the loaded gun, and the rounds decide which magazine is used`, async () => {
    const ask = runtimeOf(gun());
    const empty = await optimize(ask, { precise_mode, prevent_overswing: true });
    assert.equal(magazineOf(empty), 'subonly', 'empty, the magazine with the best ergonomics wins');

    const drumGun = await optimize(ask, { precise_mode, prevent_overswing: true, exclude_items: ['subonly'] });
    assert.equal(magazineOf(drumGun), 'drum');
    assert.equal(drumGun.final_stats!.overswing_pct, 0);
    const surprise = figuresOf(drumGun, HEAVY);
    assert.deepEqual([surprise.inMagazines, surprise.weight], [60, 4.22]);
    assert.ok(surprise.ted < 0 && surprise.overswingPct > 0, 'the build that does not overswing empty does when loaded');

    const loaded = await optimize(ask, { precise_mode, prevent_overswing: true, loaded_round: HEAVY.id });
    assert.equal(magazineOf(loaded), 'm10', 'only the small magazine keeps the loaded gun under the limit');
    const figures = figuresOf(loaded, HEAVY);
    assert.equal(figures.overswingPct, 0);
    assert.ok(Math.abs(figures.ted - loaded.final_stats!.loaded_ted!) < 1e-9, 'the shown loaded figure is the one the limit held');

    assert.equal(magazineOf(await optimize(ask, { precise_mode, prevent_overswing: true, loaded_round: SUB.id })), 'subonly', 'another round, another magazine');
  });

  test(`${precise_mode}: TrueErgo ranks the loaded gun`, async () => {
    const ask = runtimeOf(gun());
    const best = await optimize(ask, { precise_mode, use_true_ergo: true, loaded_round: HEAVY.id });
    const teds = await Promise.all(['m10', 'm30', 'drum'].map(async id => (await optimize(runtimeOf(gun()), { precise_mode, use_true_ergo: true, loaded_round: HEAVY.id, include_items: [id] })).final_stats!.loaded_ted!));
    assert.equal(best.final_stats!.loaded_ted, Math.max(...teds));
    assert.equal(magazineOf(best), 'm10');
  });
}

test('the rounds are never bought: the parts, their empty weights and the price are the only things listed', async () => {
  const response = await optimize(runtimeOf(gun()), { prevent_overswing: true, loaded_round: HEAVY.id });
  const magazine = response.selected_items.find(i => i.id === 'm10')!;
  assert.deepEqual([magazine.weight, magazine.price], [0.1, 100]);
  assert.ok(response.selected_items.every(i => !['light', 'heavy', 'sub'].includes(i.id)));
  assert.equal(response.final_stats!.total_weight, 2.8, 'gun, empty magazine and grip');
});

test('a gun solved loaded always has a magazine, also where the empty search leaves the slot open', async () => {
  const lookup = withRounds(lookupOf(
    gunWith(WEAPON, { weight: 2, ergo: 30, slots: [slot('mag', ['heavymag'])] }),
    ['heavymag', modWith('heavymag', { ergo: -5, weight: 0.4, capacity: 30 })],
  ), { [WEAPON]: [HEAVY] });
  assert.equal(magazineOf(await optimize(runtimeOf(lookup), { use_true_ergo: true })), undefined);
  assert.equal(magazineOf(await optimize(runtimeOf(lookup), { use_true_ergo: true, loaded_round: HEAVY.id })), 'heavymag');
});

test('without a round every answer is what it was: the lists change nothing, and neither does a loaded request in between', async () => {
  const bare = gun();
  for (const entry of Object.values(bare)) delete (entry.stats as { rounds?: Round[] }).rounds;
  const requests: Partial<OptimizeRequest>[] = [
    {}, { use_true_ergo: true }, { prevent_overswing: true }, { use_true_ergo: true, prevent_overswing: true, equip_ergo_modifier: -0.15 },
    { ergo_weight: 1, recoil_weight: 1, price_weight: 1, use_tchebycheff: true, use_true_ergo: true }, { precise_mode: 'fast', prevent_overswing: true },
  ];
  const mixed = runtimeOf(gun());
  for (const request of requests) {
    const before = withoutClock(await optimize(runtimeOf(bare), request));
    await optimize(mixed, { ...request, loaded_round: HEAVY.id });
    assert.deepEqual(withoutClock(await optimize(mixed, request)), before, JSON.stringify(request));
    assert.equal('loaded_ted' in before.final_stats!, false);
  }
});

test('Sweet Spot reads its own end points for each round', async () => {
  const sweet = { ergo_weight: 1, recoil_weight: 1, price_weight: 1, use_tchebycheff: true, use_true_ergo: true };
  const shared = runtimeOf(gun());
  for (const loaded_round of [HEAVY.id, LIGHT.id, HEAVY.id]) {
    assert.deepEqual(withoutClock(await optimize(shared, { ...sweet, loaded_round })), withoutClock(await optimize(runtimeOf(gun()), { ...sweet, loaded_round })), loaded_round);
  }
});

test('a TrueErgo curve plots the loaded TED and says so; its points never fall under a loaded Prevent Overswing', async () => {
  const curve = async (request: Record<string, unknown>) => (await runtimeOf(gun())('explore', { ignore: 'price', use_true_ergo: true, ...request })).payload as ExploreResponse;
  const loaded = await curve({ loaded_round: HEAVY.id });
  assert.ok(loaded.points.length > 1);
  for (const point of loaded.points) {
    assert.equal(point.loaded, true);
    const sum = (of: (i: (typeof point.selected_items)[number]) => number | undefined) => point.selected_items.reduce((total, i) => total + (of(i) ?? 0), 0);
    const [weight, ergo] = [2.5 + sum(i => i.weight) + (sum(i => i.capacity) + 1) * HEAVY.weight, sum(i => i.ergonomics)];
    assert.equal(point.ted, Math.round((ergo - Math.max(0, 100 - 300 / weight)) * 10) / 10);
  }
  assert.ok((await curve({ loaded_round: HEAVY.id, prevent_overswing: true })).points.every(p => p.ted! >= 0));
  assert.ok((await curve({})).points.every(p => !('loaded' in p)));
});

test('the MOA floor is found for the loaded gun, and the reuse scope names the round', async () => {
  const lookup = withRounds(lookupOf(
    gunWith(WEAPON, { weight: 2, ergo: 10, coi: 0.05, slots: [slot('mag', ['m30'], true), slot('barrel', ['fine', 'plain'], true)] }),
    ['m30', modWith('m30', { weight: 0.1, capacity: 30 })],
    ['fine', modWith('fine', { coi: 0.02, weight: 1 })],
    ['plain', modWith('plain', { coi: 0.04, weight: 0.3 })],
  ), { [WEAPON]: [HEAVY] });
  const floor = async (request: Partial<OptimizeRequest>) => (await runtimeOf(lookup)('computeMOAFloor', { prevent_overswing: true, ...request })).payload as MOAFloorResponse;
  const [empty, loaded] = [await floor({}), await floor({ loaded_round: HEAVY.id })];
  assert.ok(loaded.floor! > empty.floor!, 'the heavy accurate barrel is out once the magazine is full');
  assert.deepEqual([empty.witness?.scope.feasibility.loaded_round, loaded.witness?.scope.feasibility.loaded_round], [undefined, HEAVY.id]);
  const asked = await floor({ loaded_round: HEAVY.id, min_mag_capacity: 20 });
  assert.deepEqual([empty, loaded, asked].map(r => r.witness?.scope.feasibility.min_mag_capacity), [null, null, 20], 'the scope has the capacity the caller asked for');
});

test('a round the gun cannot fire is refused, not ignored', async () => {
  for (const loaded_round of ['other', 'unknown']) assert.equal((await runtimeOf(gun())('optimize', { ...ERGO, loaded_round })).type, 'error', loaded_round);
});

test('the picker lists the rounds of the gun that some magazine takes', async () => {
  const listed = async (lookup: ItemLookup) => ((await runtimeOf(lookup)('getInfo')).payload as InfoResponse).guns[0].rounds.map(r => r.id);
  assert.deepEqual(await listed(gun()), ['light', 'heavy', 'sub'], 'not the round of another calibre a magazine also lists');

  const ownListEmpty = gun();
  (ownListEmpty[WEAPON].stats as { rounds?: Round[] }).rounds = [];
  assert.deepEqual((await listed(ownListEmpty)).sort(), ['heavy', 'light', 'other', 'sub'], 'the lists of the magazines stand in');

  assert.deepEqual(await listed(withRounds(lookupOf(gunWith(WEAPON, {})), { [WEAPON]: [HEAVY] })), []);
});

test('loading a gun leaves the data it was derived from alone', () => {
  const lookup = gun(), before = structuredClone(lookup);
  const loaded = loadGun(lookup, WEAPON, HEAVY.id);
  assert.deepEqual(lookup, before);
  assert.deepEqual(loaded[WEAPON].slots.map(s => [s.id, s.required, s.allowedItems]), [['mag', false, ['m10', 'm30', 'drum', 'subonly']], ['grip', false, ['g1', 'g2']]], 'no slot changes');
  const held = (id: string) => { const { weight, capacity } = (loaded[id] as ModLookupEntry).stats; return [weight, capacity]; };
  assert.deepEqual(['m10', 'drum', 'subonly'].map(held), [[0.3, 10], [1.5, 60], [0.1, 0]], 'a magazine without a list takes every round, and one that does not take it stays empty');
  assert.equal(loaded.g1, lookup.g1);
  assert.equal(roundsFor(lookup, WEAPON).length, 3);
});

test('the loaded figure needs no gear value, and there is none without a magazine', () => {
  // 40 ergonomics after gear at 4 kg (penalty 25); 50 rounds of 20 g make it 5 kg (penalty 40).
  const picked = { ...HEAVY, chambered: 0, magazines: { m50: 50 } };
  const figures = loadedFigures({ total_weight: 4, true_ergo_delta: 40 - 25 }, [{ id: 'm50' }, { id: 'grip' }], picked)!;
  assert.deepEqual([figures.inMagazines, figures.weight, Math.round(figures.ted * 1e9) / 1e9, figures.overswingPct], [50, 5, 0, 0]);
  assert.equal(loadedFigures({ total_weight: 4, true_ergo_delta: 15 }, [{ id: 'grip' }], picked), null);
});

test('an owned magazine is still free with a round chosen, and still weighed full', async () => {
  const bought = { precise_mode: 'precise' as const, prevent_overswing: true, loaded_round: HEAVY.id, include_items: ['m10', 'g1'] };
  const budget = (await optimize(runtimeOf(gun()), bought)).final_stats!.total_price - 100;
  const request = { ...bought, include_items: ['g1'], max_price: budget };
  assert.equal((await optimize(runtimeOf(gun()), request)).status, 'infeasible', 'no money left for a magazine');
  const owned = await optimize(runtimeOf(gun()), { ...request, owned_items: ['m10', 'drum'] });
  assert.equal(magazineOf(owned), 'm10', 'the owned drum would overswing');
  const magazine = owned.selected_items.find(i => i.id === 'm10')!;
  assert.deepEqual([magazine.acquisition?.source, magazine.price, magazine.weight], ['owned', 0, 0.1]);
  assert.ok(owned.final_stats!.total_price === budget && owned.final_stats!.loaded_ted! >= 0);
});

async function solveAndCompareSummary(lookup: ItemLookup, request: Partial<OptimizeRequest> = {}) {
  const response = await optimize(runtimeOf(lookup), { use_true_ergo: true, loaded_round: HEAVY.id, ...request });
  const figures = figuresOf(response, HEAVY, lookup);
  assert.ok(Math.abs(figures.ted - response.final_stats!.loaded_ted!) < 1e-9, `the summary shows ${figures.ted}, the search used ${response.final_stats!.loaded_ted}`);
  return { ids: response.selected_items.map(i => i.id).sort(), figures, response };
}

test('two magazines are both counted, by the search and by the summary, and the round in the chamber once', async () => {
  const lookup = withRounds(lookupOf(
    gunWith(WEAPON, { weight: 2.5, ergo: 40, slots: [slot('mag', ['m20'], true), slot('mag2', ['m30'], true)] }),
    ['m20', modWith('m20', { weight: 0.2, capacity: 20 })],
    ['m30', modWith('m30', { weight: 0.3, capacity: 30 })],
  ), { [WEAPON]: [HEAVY] });
  const { figures } = await solveAndCompareSummary(lookup);
  assert.deepEqual([figures.inMagazines, figures.chambered, figures.weight], [50, 1, 4.02]);
});

test('an optional magazine slot that takes no magazine for the round stays optional', async () => {
  const lookup = withRounds(lookupOf(
    gunWith(WEAPON, { weight: 2.5, ergo: 40, slots: [slot('mag', ['m30']), slot('mag2', ['subonly'])] }),
    ['m30', modWith('m30', { ergo: -1, weight: 0.3, capacity: 30 })],
    ['subonly', modWith('subonly', { ergo: -1, weight: 0.1, capacity: 5 })],
  ), { [WEAPON]: [HEAVY, SUB], m30: [HEAVY], subonly: [SUB] });
  const { ids, figures } = await solveAndCompareSummary(lookup);
  assert.deepEqual([ids, figures.inMagazines], [['m30'], 30]);
});

test('a magazine beneath another part can be picked for, is asked for and is counted', async () => {
  const lookup = withRounds(lookupOf(
    gunWith(WEAPON, { weight: 2.5, ergo: 40, slots: [slot('well', ['adapter'])] }),
    ['adapter', modWith('adapter', { ergo: -2, weight: 0.1, slots: [slot('mag', ['m30'])] })],
    ['m30', modWith('m30', { ergo: -1, weight: 0.3, capacity: 30 })],
  ), { [WEAPON]: [HEAVY], m30: [HEAVY] });
  const { ids, figures } = await solveAndCompareSummary(lookup);
  assert.deepEqual([ids, figures.inMagazines], [['adapter', 'm30'], 30]);
});

test('no round is held besides a cylinder: its positions are the chambers', async () => {
  const lookup = withRounds(lookupOf(
    gunWith(WEAPON, { weight: 3, ergo: 40, slots: [slot('mag', ['cylinder'], true)] }),
    ['cylinder', modWith('cylinder', { weight: 0.5, capacity: 6, slots: [...'123456'].map(n => slot(`camora_${n}`, ['heavy'], false, ['heavy'])) })],
  ), { [WEAPON]: [HEAVY] });
  const { figures } = await solveAndCompareSummary(lookup);
  assert.deepEqual([figures.inMagazines, figures.chambered, figures.weight], [6, 0, 3.62]);
});

const chambered = (chambers: number | undefined, withMagazine = true): ItemLookup => {
  const lookup = withRounds(lookupOf(
    gunWith(WEAPON, { weight: 3.4, ergo: 19, slots: [withMagazine ? slot('mag', ['m10'], true) : slot('stock', ['stock'], true)] }),
    withMagazine ? ['m10', modWith('m10', { weight: 0.1, capacity: 10 })] : ['stock', modWith('stock', { ergo: 1, weight: 0.1 })],
  ), { [WEAPON]: [HEAVY] });
  (lookup[WEAPON].stats as GunStats).chambers = chambers;
  return lookup;
};

test('the chamber adds one round on a rifle, none on an open bolt, two on a double barrel', async () => {
  const cases: [string, ItemLookup, [number, number, number]][] = [
    ['rifle', chambered(undefined), [10, 1, 3.72]],
    ['open bolt', chambered(0), [10, 0, 3.7]],
    ['double barrel', chambered(2, false), [0, 2, 3.54]],
  ];
  for (const [name, lookup, expected] of cases) {
    const { figures, response } = await solveAndCompareSummary(lookup);
    assert.deepEqual([figures.inMagazines, figures.chambered, figures.weight], expected, name);
    assert.equal(response.final_stats!.total_weight, 3.5, `${name}: the listed weight is the unloaded gun's`);
    assert.equal(response.selected_preset?.weight, 3.4, `${name}: and so is the receiver's`);
  }
  assert.deepEqual(roundsFor(chambered(undefined, false), WEAPON), [], 'no magazine, and not listed');
});

for (const precise_mode of ['precise', 'fast'] as const) test(`${precise_mode}: the one round in the chamber can be what makes the gun overswing`, async () => {
  const asked = { precise_mode, prevent_overswing: true, loaded_round: HEAVY.id };
  assert.equal((await solveAndCompareSummary(chambered(0), asked)).figures.overswingPct, 0);
  const { status, selected_items } = await optimize(runtimeOf(chambered(undefined)), asked);
  assert.deepEqual([status, selected_items], [NO_BUILD[precise_mode], []]);
});

test('a build that does not overswing with the heaviest round does not overswing with a lighter one in the same magazine: a heavier round never raises TED', () => {
  const at = (weight: number, ted: number, grams: number) => loadedFigures({ total_weight: weight, true_ergo_delta: ted }, [{ id: 'mag' }], { ...round('r', grams), chambered: 1, magazines: { mag: 30 } })!;
  for (const weight of [1, 2.7, 3, 4.5, 9]) for (const ted of [-20, 0, 1, 12, 60]) {
    const teds = [0.1, 5, 12, 40, 230].map(grams => at(weight, ted, grams).ted);
    assert.deepEqual(teds, teds.toSorted((a, b) => b - a), `${weight} kg, TED ${ted}`);
  }
});

for (const precise_mode of ['precise', 'fast'] as const) test(`${precise_mode}: a magazine whose list is empty holds no round, and one without a list takes every round`, async () => {
  const lookup = withRounds(lookupOf(
    gunWith(WEAPON, { weight: 2.5, ergo: 40, slots: [slot('mag', ['airsoft', 'm30'], true)] }),
    ['airsoft', modWith('airsoft', { ergo: 9, weight: 0.1, capacity: 30, offers: [trader('prapor', 1, 100)] })],
    ['m30', modWith('m30', { ergo: 0, weight: 0.2, capacity: 30, offers: [trader('prapor', 1, 200)] })],
  ), { [WEAPON]: [HEAVY], airsoft: [] });
  assert.deepEqual(roundOf(lookup, HEAVY).magazines, { m30: 30 });
  const magazine = async (request: Partial<OptimizeRequest>) => (await optimize(runtimeOf(lookup), { precise_mode, use_true_ergo: true, min_mag_capacity: 30, ...request })).selected_items.map(i => i.id);
  assert.deepEqual([await magazine({ loaded_round: HEAVY.id }), await magazine({})], [['m30'], ['airsoft']], 'without a round its capacity counts as before');
  assert.equal((await optimize(runtimeOf(lookup), { precise_mode, loaded_round: HEAVY.id, include_items: ['airsoft'] })).status, NO_BUILD[precise_mode]);
});

/** 88 ergonomics at -30% gear is 61.6, and so is the penalty of 7.8125 kg: the gun with 31 rounds of 12 g is exactly on the border. */
const R12 = round('r12', 12);
const onTheBorder = (extraKg = 0): ItemLookup => withRounds(lookupOf(
  gunWith(WEAPON, { weight: 7.2, ergo: 88, slots: [slot('mag', ['m30'], true)] }),
  ['m30', modWith('m30', { weight: 0.2405 + extraKg, capacity: 30 })],
), { [WEAPON]: [R12] });

for (const precise_mode of ['precise', 'fast'] as const) test(`${precise_mode}: on the border of overswing the summary has the sign the search has`, async () => {
  const solved = async (lookup: ItemLookup, request: Partial<OptimizeRequest>) => {
    const { status, final_stats, selected_items } = await optimize(runtimeOf(lookup), { precise_mode, use_true_ergo: true, equip_ergo_modifier: -0.3, loaded_round: R12.id, ...request });
    return { status, stats: final_stats!, shown: final_stats && loadedFigures(final_stats, selected_items, roundOf(lookup, R12))!, worked: final_stats && figuresOf({ final_stats, selected_items } as OptimizeResponse, R12, lookup) };
  };
  const border = await solved(onTheBorder(), { prevent_overswing: true });
  assert.equal(border.status, 'optimal');
  assert.ok(border.stats.loaded_ted! >= 0);
  assert.equal(border.shown!.ted, border.stats.loaded_ted);
  assert.ok(border.worked!.ted >= 0, `worked out: ${border.worked!.ted}`);

  assert.equal((await solved(onTheBorder(0.0001), { prevent_overswing: true })).status, NO_BUILD[precise_mode], '0.1 g more');
  const over = await solved(onTheBorder(0.0001), {});
  assert.ok(over.stats.loaded_ted! < 0 && over.shown!.ted < 0 && over.worked!.ted < 0, 'a real negative TED stays negative');
});

test('the unloaded TED of a loaded answer is 0 on the border, not a little under it', async () => {
  const lookup = withRounds(lookupOf(gunWith(WEAPON, { weight: 7.572, ergo: 88, slots: [slot('mag', ['m30'], true)] }), ['m30', modWith('m30', { weight: 0.2405, capacity: 30 })]), { [WEAPON]: [R12] });
  const { final_stats } = await optimize(runtimeOf(lookup), { use_true_ergo: true, equip_ergo_modifier: -0.3, loaded_round: R12.id });
  assert.equal(final_stats!.true_ergo_delta, 0);
});
