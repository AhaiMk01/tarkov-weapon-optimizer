// A floor on TED (`minTed`): how it merges with Prevent Overswing, the boundary of a floor, and one request solved at many floors (tedSweep.ts,
// docs/proofs/count-model.md section 23). The expected optima come from the independent oracle, which lists every build.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LEDGER } from '../../reference/ledger/index';
import { adversarialCase } from '../../reference/harness/acyclicFastWorlds.differential';
import { OUT_OF_SCOPE_CASES } from '../../reference/harness/scoreboard';
import { toProduction } from '../../reference/harness/toProduction.differential';
import { fromBinary64, ge, runOracle, toNumber, type ReferenceFixture, type ReferenceRequest } from '../../reference/oracle/index';
import { prepareSubproblemDomain } from '../../src/solver/physical';
import { getPhysicalBlueprint, resolvePreciseTolerance, solvePrecise, type PreciseResult } from '../../src/solver/physical/solvePrecise';
import { TedFloorSweep, sweepTedFloors } from '../../src/solver/physical/tedSweep';
import { tedWeightCap } from '../../src/solver/physical/weightCap';
import { fixedGuard } from '../../src/solver/runtimeGuard';
import { tedFloorOf } from '../../src/solver/trueErgo';
import type { SolveParams } from '../../src/solver/types';
import { gun, lookupOf, mod, slot, WEAPON } from './lpFixtures';

const guard = () => fixedGuard(performance.now() + 60_000);
const MODELS = ['nodes', 'ladder'] as const;

/** Bare: TED 40 (4 kg, 65 ergonomics). `brick`: TED -25 (6 kg, 25 ergonomics) and the least recoil. */
const lookup = lookupOf(
  gun(WEAPON, { weight: 4, ergo: 65, slots: [slot('s', ['brick'])] }),
  ['brick', mod('brick', { ergo: -40, weight: 2, recoil: -0.2 })],
);
const paramsOf = (extra: Partial<SolveParams>): SolveParams =>
  ({ weaponId: WEAPON, itemLookup: lookup, ergoWeight: 0, recoilWeight: 1, priceWeight: 0, fleaAvailable: true, ...extra }) as SolveParams;

test('Prevent Overswing is the floor 0 and the higher floor binds: a negative floor never lifts it', () => {
  assert.equal(tedFloorOf({}), null);
  assert.equal(tedFloorOf({ preventOverswing: false, minTed: null }), null);
  assert.equal(tedFloorOf({ minTed: -20 }), -20);
  assert.equal(tedFloorOf({ preventOverswing: true }), 0);
  assert.equal(tedFloorOf({ preventOverswing: true, minTed: -20 }), 0);
  assert.equal(tedFloorOf({ preventOverswing: true, minTed: 7 }), 7);
});

test('a solve with a negative floor admits a build that overswings, and with Prevent Overswing beside it does not', async () => {
  const solved = async (extra: Partial<SolveParams>, tedModel: 'nodes' | 'ladder') => {
    const r = await solvePrecise({ params: paramsOf(extra), guard: guard(), tedModel });
    assert.ok(r.kind === 'build' && r.certified, tedModel);
    return r.best.stats.ted;
  };
  for (const tedModel of MODELS) {
    assert.equal(await solved({ minTed: -60 }, tedModel), -25, tedModel);
    assert.equal(await solved({ minTed: -60, preventOverswing: true }, tedModel), 40, tedModel);
    assert.equal(await solved({ minTed: -25 }, tedModel), -25, `${tedModel}: the floor is inclusive`);
  }
});

// ---------------------------------------------------------------------------------------------
// Against the oracle
// ---------------------------------------------------------------------------------------------

/** Heavy enough for the penalty to matter. */
const heavy = (f: ReferenceFixture): ReferenceFixture => ({
  ...f,
  weapons: f.weapons.map(w => ({ ...w, weightKg: (w.weightKg ?? 0) + 2, ergonomics: (w.ergonomics ?? 0) + 45 })),
  items: f.items.map(i => ({ ...i, weightKg: 3 * (i.weightKg ?? 0) + 0.7, ergonomics: (i.ergonomics ?? 0) + 12 })),
});
/** Raw ergonomics below zero just above 3 kg: only the clamp of the effective ergonomics lets such a build meet a negative floor. */
const clumsy = (f: ReferenceFixture): ReferenceFixture => ({
  ...f,
  weapons: f.weapons.map(w => ({ ...w, weightKg: 3.02, ergonomics: 1 })),
  items: f.items.map(i => ({ ...i, weightKg: 0.02 + 0.05 * Math.abs(i.weightKg ?? 0), ergonomics: -3 - Math.abs(i.ergonomics ?? 0) })),
});

interface World { params: SolveParams; builds: { ted: number; weight: number; score: number; reaches: (floor: number) => boolean }[] }
/** The world in production terms with every build the oracle lists, or `null` when production cannot represent it or the oracle cannot list it. */
function worldOf(fixture: ReferenceFixture, request: ReferenceRequest, trueErgo: boolean, gear: number): World | null {
  const asked: ReferenceRequest = { ...request, prevent_overswing: false, use_tchebycheff: false, ideal_point: null, equip_ergo_modifier: gear, use_true_ergo: trueErgo };
  const inputs = toProduction(fixture, asked, { preciseMode: true });
  if (inputs.unsupported.length > 0) return null;
  const truth = runOracle(fixture, asked, { maxBuilds: 3_000 });
  if (!truth.complete) return null;
  const builds = truth.builds.map(b => ({
    ted: toNumber(b.stats.ted), weight: toNumber(b.stats.weight), score: toNumber(b.score), reaches: (floor: number) => ge(b.stats.ted, fromBinary64(floor)),
  }));
  return { params: inputs.params, builds };
}
const bestAt = ({ builds }: World, floor: number): number | null => builds.filter(b => b.reaches(floor)).reduce<number | null>((m, b) => (m === null || b.score > m ? b.score : m), null);

/** A certified answer equals the oracle's; an uncertified one never beats it. Returns whether the answer was a certificate. */
function check(world: World, floor: number, r: PreciseResult, label: string): boolean {
  const want = bestAt(world, floor);
  if (r.kind === 'empty') { assert.equal(want, null, `${label}: called infeasible, the oracle has ${want}`); return true; }
  const slack = resolvePreciseTolerance(world.params) + 1e-9 * Math.abs(want ?? 0);
  if (r.kind !== 'build') return false;
  assert.ok(want !== null && r.best.score <= want + slack, `${label}: ${r.best.score}, the oracle has ${want}`);
  if (r.certified) assert.ok(r.best.score >= want - slack, `${label}: certified ${r.best.score}, the oracle has ${want}`);
  return r.certified;
}

test('every world, floor and model: a certificate is the oracle\'s optimum, a sweep in any order agrees, and the weight cap cuts off no build', { timeout: 600_000 }, async t => {
  const worlds: [string, ReferenceFixture, ReferenceRequest][] = LEDGER.filter(c => !Object.hasOwn(OUT_OF_SCOPE_CASES, c.id) && c.todo === undefined)
    .filter((_, i) => i % 6 === 0).map(c => [`${c.id} heavy`, heavy(c.fixture), c.request]);
  for (let seed = 0; seed < 14; seed++) {
    const a = adversarialCase(seed, { dense: seed % 4 === 3 });
    const free = { ...a.request, min_ergonomics: null, max_weight: null };
    worlds.push([`adversarial ${seed} heavy`, heavy(a.fixture), free], [`adversarial ${seed} clumsy`, clumsy(a.fixture), free]);
  }
  const seen = { worlds: 0, solves: 0, certified: 0, infeasible: 0, transferred: 0, capped: 0 };
  for (const [index, [id, fixture, request]] of worlds.entries()) {
    const gear = index % 3 === 0 ? -0.15 : 0;
    const world = worldOf(fixture, request, index % 2 === 0, gear);
    if (world === null || world.builds.length === 0) continue;
    seen.worlds++;
    const teds = world.builds.map(b => b.ted).sort((a, b) => a - b);
    // Never ascending: a floor just above the best TED, one that overswings, a reachable TED exactly.
    const floors = [teds[teds.length - 1] + 1e-9, 5, -5.22, 0, teds[teds.length >> 1]];
    const blueprint = getPhysicalBlueprint(world.params.itemLookup, world.params.weaponId, world.params.physicalOptions);
    const domain = prepareSubproblemDomain(blueprint, world.params.itemLookup, world.params);
    const swept = await sweepTedFloors({ params: world.params, guard: guard() }, floors);
    for (const [i, floor] of floors.entries()) {
      const label = `${id}, gear ${gear}, floor ${floor}`;
      if (!domain.empty) {
        const cap = tedWeightCap(blueprint, domain, floor, gear);
        if (cap !== Infinity) seen.capped++;
        for (const b of world.builds) if (b.reaches(floor)) assert.ok(b.weight <= cap, `${label}: the cap ${cap} cuts off a build of ${b.weight} kg`);
      }
      const tedModel = MODELS[(index + i) % 2];
      for (const [how, r] of [[tedModel, await solvePrecise({ params: { ...world.params, minTed: floor }, guard: guard(), tedModel })], ['sweep', swept[i]]] as const) {
        seen.solves++;
        if (check(world, floor, r, `${label}, ${how}`)) seen.certified++;
        if (r.kind === 'empty') seen.infeasible++;
        if (r.summary.transfer !== undefined) seen.transferred++;
      }
    }
  }
  t.diagnostic(JSON.stringify(seen));
  assert.ok(seen.worlds >= 25 && seen.infeasible >= 10 && seen.transferred >= 20 && seen.capped >= 20, `the worlds exercise every path: ${JSON.stringify(seen)}`);
  assert.equal(seen.certified, seen.solves, 'every one of these small worlds is settled');
});

test('a narrow last rung (3 kg + 4e-6 kg): the part that lands on it is not lost, the certified optimum is 55', async () => {
  const found = LEDGER.find(c => c.id === 'F01-slot-conflict-blocks-host-rail');
  assert.ok(found);
  const { weapons: [weapon], items: [item] } = found.fixture;
  const { conflictingSlotIds: _conflicts, ...part } = item;
  void _conflicts;
  const fixture: ReferenceFixture = {
    ...found.fixture, weapons: [{ ...weapon, weightKg: 3, ergonomics: 50, slots: (weapon.slots ?? []).slice(0, 1) }], items: [{ ...part, weightKg: 4e-6 }],
  };
  for (const trueErgo of [false, true]) {
    const world = worldOf(fixture, found.request, trueErgo, 0);
    assert.ok(world);
    assert.ok(Math.abs((bestAt(world, 0) as number) - 55) < 1e-3);
    for (const tedModel of MODELS) {
      const r = await solvePrecise({ params: { ...world.params, minTed: 0 }, guard: guard(), tedModel });
      assert.ok(r.kind === 'build' && r.certified, tedModel);
      assert.equal(r.best.build.placements.length, 1, `${tedModel}: the part is installed`);
      check(world, 0, r, tedModel);
    }
  }
});

test('a gun a few rounding steps from 3 kg with a weight limit of 3 kg: the weight range can be the single point 3, and every request ends in a verdict', async () => {
  for (let steps = -12; steps <= 12; steps++) {
    const weight = 3 + steps * 2 ** -51;
    const near = lookupOf(gun(WEAPON, { weight, ergo: 50, slots: [slot('s', ['brick'])] }), ['brick', mod('brick', { ergo: 5, weight: 1 })]);
    const params = { ...paramsOf({ ergoWeight: 1, useTrueErgo: true, minTed: 40, maxWeight: 3 }), itemLookup: near };
    const kinds = [];
    for (const tedModel of MODELS) kinds.push((await solvePrecise({ params, guard: guard(), tedModel })).kind);
    assert.equal(kinds[1], kinds[0], `${steps} steps: ${kinds.join(' and ')}`);
    if (steps <= 0) assert.equal(kinds[1], 'build', `${steps} steps`);
  }
});

// ---------------------------------------------------------------------------------------------
// One sweep, many floors
// ---------------------------------------------------------------------------------------------

test('floors asked in descending order: an empty high floor says nothing about a lower one', async () => {
  const context = () => ({ params: paramsOf({}), guard: guard() });
  const sorted = await sweepTedFloors(context(), [101, 0]);
  assert.deepEqual(sorted.map(r => r.kind), ['empty', 'build'], 'the answers come back in the order asked');
  assert.ok(sorted[1].kind === 'build' && sorted[1].certified && sorted[1].best.stats.ted === 40);

  // The same without the sort: the memory itself refuses to carry a fact downwards.
  const sweep = new TedFloorSweep();
  const at = (minTed: number, extra: Partial<SolveParams> = {}) => sweep.solve({ ...context(), params: paramsOf({ minTed, ...extra }) });
  assert.equal((await at(101)).kind, 'empty');
  const high = await at(10);
  assert.ok(high.kind === 'build' && high.best.stats.ted === 40);
  const low = await at(-30);
  assert.ok(low.kind === 'build' && low.certified && low.best.stats.ted === -25, 'the bound proved at 10 does not hold at -30');
  assert.equal(low.summary.transfer, undefined);
});

test('a certificate moves up only: what it records, and that another domain or objective gets none', async () => {
  const sweep = new TedFloorSweep();
  const at = async (minTed: number, extra: Partial<SolveParams> = {}) => {
    const r = await sweep.solve({ params: paramsOf({ minTed, ...extra }), guard: guard() });
    assert.notEqual(r.kind, 'incomplete');
    return r;
  };
  assert.equal((await at(-20)).summary.transfer, undefined, 'the first floor is solved');
  const moved = await at(12.5);
  assert.ok(moved.kind === 'build' && moved.certified);
  assert.equal(moved.summary.telemetry.nativeSolves, 0);
  assert.deepEqual([moved.summary.transfer?.kind, moved.summary.transfer?.floor, moved.summary.transfer?.provedAt], ['coverage', '25/2', '-20'], 'exact floors');
  assert.equal((await at(12.5, { ergoWeight: 1 })).summary.transfer, undefined, 'another objective');
  assert.equal((await at(12.5, { maxPrice: 1e6 })).summary.transfer, undefined, 'another domain');

  assert.equal((await at(41)).summary.transfer, undefined, 'the build of 40 is below this floor');
  const above = await at(60);
  assert.equal(above.kind, 'empty');
  assert.equal(above.summary.transfer?.kind, 'infeasible-below');
  assert.equal(above.summary.transfer?.provedAt, '41');
});
