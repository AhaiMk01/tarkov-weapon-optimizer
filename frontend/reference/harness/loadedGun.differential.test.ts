// A loaded gun against the unmodified oracle (docs/adr/amendments/2026-12-31-loaded-gun-weight.md): the oracle gets a world with the loaded weights written
// out, production gets the ordinary world, the round and the number of chambers. Worlds have one or two magazine slots, a magazine beneath another part, or no
// magazine and two chambers.
// LOADED_GUN_WORLDS (default 60) is the number of seeded worlds, LOADED_GUN_SEED (default 0) shifts the seeds, so shards can run side by side.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCompatibilityMap } from '../../src/solver/compatibilityMap';
import { leastCapacity, loadedFigures, loadGun, roundsFor, type StatsToLoad } from '../../src/solver/loadedGun';
import type { GunLookupEntry, GunRound, ItemLookup, ModLookupEntry, Round, SolveParams } from '../../src/solver/types';
import { enumerateBuilds, inspectBuild, resolveFixture, resolveRequest, toNumber, type ReferenceFixture, type ReferenceRequest } from '../oracle/index';
import { adversarialCase, Dice, drawRequest } from './acyclicFastWorlds.differential';
import { decodeBuild, gradeCase, returnsBuild, runProduction, type ProductionResponse } from './compare.differential';
import { asLedgerCase } from './lpFuzz.differential';
import { DIMENSIONS } from './scoreboard';
import { mapFixture } from './toProduction.differential';

const WORLDS = Number(process.env.LOADED_GUN_WORLDS ?? 60);
const SHIFT = Number(process.env.LOADED_GUN_SEED ?? 0);
const ROUND = 'round';
const OTHER = 'other-round';
const WITHHELD = 'Required proof prerequisite unavailable';

interface Magazine {
  id: string;
  emptyMg: number;
  capacity: number;
  /** `null` is a magazine without a list, which takes every round of the gun. An empty list takes none. */
  takes: string[] | null;
}

const LAYOUTS = ['one', 'two', 'nested', 'none'] as const;
type Layout = (typeof LAYOUTS)[number];

interface World {
  empty: ReferenceFixture;
  loaded: ReferenceFixture;
  magazines: Magazine[];
  layout: Layout;
  chambers: number;
  roundMg: number;
  request: ReferenceRequest;
}

function worldOf(seed: number): World {
  const d = new Dice(9_000 + seed);
  const base = adversarialCase(seed, { dense: seed % 4 === 3 }).fixture;
  const roundMg = d.pick([7_300, 11_700, 16_300, 54_300]);
  const magazines: Magazine[] = [
    { id: 'mag_small', emptyMg: 95_000, capacity: 10, takes: [ROUND, OTHER] },
    { id: 'mag_mid', emptyMg: d.pick([125_500, 250_000]), capacity: 30, takes: [ROUND] },
    { id: 'mag_big', emptyMg: d.pick([380_000, 910_000]), capacity: d.pick([60, 100]), takes: null },
    { id: 'mag_other', emptyMg: 10_000, capacity: 40, takes: seed % 2 === 0 ? [OTHER] : [] },
  ];
  const layout = LAYOUTS[Math.floor(seed / 2) % LAYOUTS.length];
  const chambers = layout === 'none' ? 2 : seed % 3 === 0 ? 0 : 1;
  const slotsFor = (id: string, allowedItemIds: string[]) => ({ id, required: false, allowedItemIds });
  const ids = magazines.map(m => m.id);
  const gunSlots = { one: [slotsFor('mag_slot', ids)], two: [slotsFor('mag_slot', ids), slotsFor('mag_slot_2', ['mag_small', 'mag_other'])], nested: [slotsFor('well', ['adapter'])], none: [] }[layout];
  const ergonomics = [2, d.int(-3, 3), d.int(-12, 4), 15];
  const withMagazines = (weightMg: (m: Magazine) => number, capacity: (m: Magazine) => number, chamberedMg: number): ReferenceFixture => ({
    ...base,
    items: [
      ...base.items.map(item => ({ ...item, magazineCapacity: 0 })),
      ...magazines.map((m, i) => ({
        id: m.id, categories: ['catMag'], weightKg: weightMg(m) / 1e6, ergonomics: ergonomics[i], magazineCapacity: capacity(m),
        offers: [{ kind: 'trader' as const, trader: 'prapor', level: 1, price: 100 * (i + 1) }],
      })),
      { id: 'adapter', categories: ['catMag'], weightKg: 0.05, ergonomics: -1, offers: [{ kind: 'trader' as const, trader: 'prapor', level: 1, price: 50 }], slots: [slotsFor('mag_slot', ids)] },
    ],
    weapons: base.weapons.map(w => ({ ...w, weightKg: Math.round((w.weightKg ?? 0) * 1e6 + chamberedMg) / 1e6, slots: [...(w.slots ?? []), ...gunSlots] })),
    presets: (base.presets ?? []).map((p, i) => (i === 0 && layout !== 'nested' && layout !== 'none' ? { ...p, components: [...p.components, { itemId: 'mag_mid', count: 1 }] } : p)),
  });
  const empty = withMagazines(m => m.emptyMg, m => m.capacity, 0);
  const held = (m: Magazine) => (m.id === 'mag_other' ? 0 : m.capacity);
  const loaded = withMagazines(m => m.emptyMg + held(m) * roundMg, held, chambers * roundMg);
  const { request } = drawRequest(d, loaded);
  return {
    empty, loaded, magazines, layout, chambers, roundMg,
    request: { ...request, use_true_ergo: d.chance(0.6), prevent_overswing: d.chance(0.6), equip_ergo_modifier: d.pick([0, 0, -0.15, -0.35]) },
  };
}

function productionLookup(world: World, gunListed: boolean): ItemLookup {
  const lookup = mapFixture(world.empty);
  const rounds: Record<string, Round> = {
    [ROUND]: { id: ROUND, name: ROUND, short_name: ROUND, caliber: 'Test', weight: world.roundMg / 1e6 },
    [OTHER]: { id: OTHER, name: OTHER, short_name: OTHER, caliber: 'Test', weight: 1 },
  };
  for (const m of world.magazines) (lookup[m.id] as ModLookupEntry).stats.rounds = m.takes?.map(id => rounds[id]);
  const gun = lookup[world.request.weapon_id] as GunLookupEntry;
  if (world.chambers !== 1) gun.stats.chambers = world.chambers;
  // Without a magazine only the gun's own list names a round.
  if (gunListed || world.layout === 'none') gun.stats.rounds = Object.values(rounds);
  return lookup;
}

test(`a loaded gun is solved exactly: every answer is the oracle's on the written-out world (${WORLDS} worlds)`, { timeout: 30 * 60_000 }, async t => {
  const failures: string[] = [];
  const count = { worlds: 0, empty: 0, builds: 0, otherThanEmptyGun: 0, prevent: 0, withheld: new Set<number>(), layouts: {} as Record<string, number>, authorities: {} as Record<string, number> };
  for (let seed = SHIFT; count.worlds < WORLDS; seed++) {
    assert.ok(seed < SHIFT + 3 * WORLDS, 'enough worlds small enough for the oracle');
    const world = worldOf(seed);
    if (!enumerateBuilds(world.empty, world.request, { maxBuilds: 3_000 }).complete) continue;
    const least = world.layout === 'none' ? 0 : 1;
    const loadedRequest = { ...world.request, ...(least === 0 ? {} : { min_mag_capacity: Math.max(least, world.request.min_mag_capacity ?? 0) }) };
    const c = asLedgerCase({ seed, fixture: world.loaded, request: loadedRequest });
    if (c === null) continue;
    count.worlds++;
    count.layouts[world.layout] = (count.layouts[world.layout] ?? 0) + 1;
    if (c.expected.empty) count.empty++;
    if (world.request.prevent_overswing) count.prevent++;
    const ordinary = productionLookup(world, seed % 2 === 0);
    const itemLookup = loadGun(ordinary, world.request.weapon_id, ROUND);
    const compatibilityMap = buildCompatibilityMap(world.request.weapon_id, itemLookup);
    assert.equal(leastCapacity({ itemLookup, compatibilityMap }), least, `world ${seed}: whether a magazine is asked for`);
    const round = roundsFor(ordinary, world.request.weapon_id).find(r => r.id === ROUND)!;

    for (const milp of [false, true]) {
      const exactSolver = milp ? { exactSolver: { kind: 'milp' as const } } : {};
      const withheld = new Set<string>();
      const runner = async (params: SolveParams) => {
        const outcome = await runProduction({ ...params, itemLookup, compatibilityMap, loadedRound: ROUND, ...exactSolver });
        if (outcome.kind === 'response' && returnsBuild(outcome.response)) checkFigures(world, round, outcome.response, why => failures.push(`world ${seed}: ${why}`));
        const asWritten = await runProduction({ ...params, ...exactSolver });
        if (outcome.kind === 'response' && asWritten.kind === 'response') {
          const [got, want] = [outcome.response, asWritten.response].map(r => [r.status, r.physical_certificate, r.reason ?? null].join());
          if (got !== want) failures.push(`world ${seed}: ${got} instead of ${want}`);
          if (asWritten.response.reason === WITHHELD) withheld.add(params.preciseMode === true ? 'precise' : 'fast');
        }
        if (outcome.kind === 'response' && params.preciseMode) {
          const authority = String((outcome.response as { proof_authority?: unknown }).proof_authority);
          count.authorities[authority] = (count.authorities[authority] ?? 0) + 1;
        }
        return outcome;
      };
      const graded = await gradeCase(c, { runner });
      if (graded.unsupported.length > 0) continue;
      for (const mode of ['precise', 'fast'] as const) for (const dimension of DIMENSIONS) {
        const { verdict, reason } = graded[mode][dimension];
        if (verdict === 'fail' && dimension === 'outcomeContract' && withheld.has(mode)) count.withheld.add(seed);
        else if (verdict === 'fail') failures.push(`world ${seed}, ${mode}${milp ? ' MILP' : ''}, ${dimension}: ${reason}`);
      }
      if (!c.expected.empty) count.builds++;
    }
    const emptyGun = asLedgerCase({ seed, fixture: world.empty, request: world.request });
    if (emptyGun !== null && emptyGun.expected.maximizers.join() !== c.expected.maximizers.join()) count.otherThanEmptyGun++;
  }
  t.diagnostic(JSON.stringify({ ...count, withheld: [...count.withheld] }));
  assert.deepEqual(failures.slice(0, 10), [], `${failures.length} failures`);
  assert.equal(Object.keys(count.layouts).length, LAYOUTS.length, 'every layout was drawn');
  assert.ok(count.empty > 0 && count.builds > 0 && count.prevent > 0 && count.otherThanEmptyGun > 0, 'every kind of world was drawn');
  assert.ok(count.withheld.size <= WORLDS / 10, `certificates withheld in ${count.withheld.size} worlds`);
  assert.ok(Object.keys(count.authorities).length >= 2, 'both Precise solvers answered');
});

test('on the border of overswing the search, the summary and the oracle agree on the sign of the loaded TED', async () => {
  // 88 ergonomics at -30% gear are 61.6 and 40 at none are 40, the penalties of 7.8125 kg and 5 kg.
  for (const [ergonomics, gear, gunMg] of [[88, -0.3, 7_200_000], [40, 0, 4_387_500]]) for (const extraMg of [-100, 0, 100]) {
    const magazine: Magazine = { id: 'mag', emptyMg: 240_500 + extraMg, capacity: 30, takes: null };
    const roundMg = 12_000;
    const fixture = (gunKg: number, magazineKg: number): ReferenceFixture => ({
      schemaVersion: 1,
      items: [{ id: 'mag', categories: ['catMag'], weightKg: magazineKg, ergonomics: 0, magazineCapacity: 30, offers: [{ kind: 'trader', trader: 'prapor', level: 1, price: 100 }] }],
      weapons: [{ id: 'gun', weightKg: gunKg, ergonomics, slots: [{ id: 'mag_slot', required: true, allowedItemIds: ['mag'] }] }],
    });
    const world: World = {
      empty: fixture(gunMg / 1e6, magazine.emptyMg / 1e6), loaded: fixture((gunMg + roundMg) / 1e6, (magazine.emptyMg + 30 * roundMg) / 1e6), magazines: [magazine], layout: 'one', chambers: 1, roundMg,
      request: { weapon_id: 'gun', ergo_weight: 1, recoil_weight: 0, price_weight: 0, use_true_ergo: true, equip_ergo_modifier: gear },
    };
    const ordinary = productionLookup(world, true);
    const itemLookup = loadGun(ordinary, 'gun', ROUND);
    const outcome = await runProduction({
      weaponId: 'gun', itemLookup, compatibilityMap: buildCompatibilityMap('gun', itemLookup), loadedRound: ROUND,
      ergoWeight: 1, recoilWeight: 0, priceWeight: 0, useTrueErgo: true, equipErgoModifier: gear, fleaAvailable: true, preciseMode: true,
    });
    assert.ok(outcome.kind === 'response' && returnsBuild(outcome.response));
    const failures: string[] = [];
    checkFigures(world, roundsFor(ordinary, 'gun').find(r => r.id === ROUND)!, outcome.response, why => failures.push(why));
    assert.deepEqual(failures, [], `${ergonomics} ergonomics, ${extraMg} mg`);
    const { loaded_ted } = (outcome.response as unknown as { final_stats: StatsToLoad }).final_stats;
    assert.equal(loaded_ted! < 0, extraMg > 0, `${ergonomics} ergonomics, ${extraMg} mg: TED ${loaded_ted}`);
  }
});

function checkFigures(world: World, round: GunRound, response: ProductionResponse, fail: (why: string) => void): void {
  const { final_stats: shown, selected_items: parts } = response as unknown as { final_stats: StatsToLoad; selected_items: { id: string }[] };
  const { total_weight, true_ergo_delta } = shown;
  const summary = loadedFigures(shown, parts, round), unsolved = loadedFigures({ total_weight, true_ergo_delta }, parts, round);
  const { build } = decodeBuild(world.loaded, world.request, response);
  const statsIn = (fixture: ReferenceFixture) => inspectBuild(resolveFixture(fixture), resolveRequest(fixture, world.request), build).stats!;
  const empty = statsIn(world.empty), loaded = statsIn(world.loaded);
  const pairs: [string, number | undefined, number][] = [
    ['empty weight', shown.total_weight, toNumber(empty.weight)],
    ['empty TED', shown.true_ergo_delta, toNumber(empty.ted)],
    ['loaded TED', shown.loaded_ted, toNumber(loaded.ted)],
    ['loaded weight in the summary', summary?.weight, toNumber(loaded.weight)],
    ['loaded TED in the summary', summary?.ted, toNumber(loaded.ted)],
    ['loaded TED of a round that was not searched for', unsolved?.ted, toNumber(loaded.ted)],
  ];
  for (const [name, got, want] of pairs) if (got === undefined || Math.abs(got - want) > 1e-6 || (got < 0) !== (want < 0)) fail(`${name} ${got} instead of ${want}`);
}
