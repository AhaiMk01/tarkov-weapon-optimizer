// The Gunsmith tab on the pinned capture (ADR 0013 section 1: frontend/benchmarks/snapshot.json, SHA-256 219443b4..., restored from the hashed
// artifact when missing, never regenerated). Every task of public/tasks.json is read and asked for the way the app does it (the worker runtime's task
// list, then `gunsmithRequestOf`), here with the default trader levels, flea on, barters off and player level 60, once per goal. Replaces the
// network-bound test_gunsmith_all.ts (Phase 2.9).
//
// Two tasks are tested on their own, both because of the data, not of the solver:
//   M4A1 with the Trijicon REAP-IR (Gunsmith Master - Part 9)  the scope is sold only as a barter: certified infeasible with barters off, optimal with them on.
//   PKP (Gunsmith Master - Part 13)  the PKP has no trader offer and no barter, and none of its three presets has one, so the
//                  build starts from a PKP the player owns, at price 0 (owner decision 2026-10-14): certified optimal, barters on or off.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { GunsmithTask, GunsmithTasksResponse, OptimizeResponse } from '../../src/api/client';
import { gunsmithRequestOf } from '../../src/api/requestDomain';
import type { GunsmithGoal, RequestDomainState } from '../../src/api/requestDomain';
import { buildCompatibilityMap } from '../../src/solver/compatibilityMap';
import { buildItemLookup } from '../../src/solver/dataService';
import { domainOf } from '../../src/solver/domainFields';
import { validatePhysicalBuild } from '../../src/solver/physical';
import { solve } from '../../src/solver/solver';
import { DEFAULT_TRADER_LEVELS } from '../../src/solver/types';
import type { GunLookupEntry, GunsmithTaskRecord, ItemLookup, ModStats, SolveParams } from '../../src/solver/types';
import { createWorkerRuntime } from '../../src/solver/workerRuntime';
import type { WorkerOutMessage } from '../../src/solver/workerProtocol';

const SNAPSHOT_PATH = fileURLToPath(new URL('../../benchmarks/snapshot.json', import.meta.url));
const SNAPSHOT_SHA256 = '219443b449f732f3702cd9a706e82646dfe0c2d0741900700d0d10cbd33b235c';
const TASKS_PATH = fileURLToPath(new URL('../../public/tasks.json', import.meta.url));
const skip = existsSync(SNAPSHOT_PATH) ? false : 'frontend/benchmarks/snapshot.json is not restored (ADR 0013 section 1)';

const REAP_IR = '5a1eaa87fcdbcb001865f75e';
const PKP = '64ca3d3954fc657e230529cc';

let lookup: ItemLookup = {};
if (!skip) {
  const bytes = readFileSync(SNAPSHOT_PATH);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), SNAPSHOT_SHA256, 'the snapshot must be the pinned artifact');
  const snapshot = JSON.parse(bytes.toString('utf8')) as { guns: unknown[]; mods: unknown[] };
  lookup = buildItemLookup(snapshot.guns as never, snapshot.mods as never);
}
const records = JSON.parse(readFileSync(TASKS_PATH, 'utf8')) as GunsmithTaskRecord[];

/** The tasks as the UI gets them. */
async function tasksOf(): Promise<GunsmithTask[]> {
  const posted: WorkerOutMessage[] = [];
  const runtime = createWorkerRuntime({
    post: m => { posted.push(m); },
    loadData: async () => ({ guns: [], mods: [], itemLookup: lookup, loadedAt: 0, generation: 1 }),
    fetchTasks: async () => ({ tasks: records, saved: true }),
  });
  runtime.receive({ type: 'getGunsmithTasks', id: 1, payload: { lang: 'en', gameMode: 'regular' } });
  await runtime.idle();
  return (posted[0].payload as GunsmithTasksResponse).tasks;
}
const tasks = skip ? [] : await tasksOf();
const NO_BUILD_WITHOUT_BARTERS = tasks.find(t => t.required_item_ids.includes(REAP_IR));
const NO_BASE = tasks.find(t => t.weapon_id === PKP);

/** The solve the app asks for (always Precise). */
function paramsOf(task: GunsmithTask, barterAvailable = false, goal?: GunsmithGoal): SolveParams {
  const player = { traderLevels: DEFAULT_TRADER_LEVELS, fleaAvailable: true, barterAvailable, barterExcludeDogtags: false, playerLevel: 60 } as RequestDomainState;
  const request = gunsmithRequestOf(player, task, false, goal);
  return {
    ...domainOf(request), itemLookup: lookup, compatibilityMap: buildCompatibilityMap(task.weapon_id, lookup),
    ergoWeight: request.ergo_weight, recoilWeight: request.recoil_weight, priceWeight: request.price_weight, preciseMode: true,
  };
}

/** A certified optimum whose build stands on its own: the validator accepts it and every required item is installed. */
function assertCertifiedBuild(task: GunsmithTask, params: SolveParams, r: OptimizeResponse): void {
  assert.equal(r.status, 'optimal', `${task.task_name}: ${r.status} ${r.reason ?? ''}`);
  assert.equal(r.physical_certificate, 'certified_optimal', task.task_name);
  assert.ok(r.selected_preset && r.slot_pairs && r.final_stats, task.task_name);
  const v = validatePhysicalBuild(lookup, params, {
    base: r.selected_preset.id === task.weapon_id ? { kind: 'naked' } : { kind: 'preset', presetId: r.selected_preset.id },
    placements: r.slot_pairs,
  }, { requirePathInstanceIds: true });
  assert.equal(v.ok, true, `${task.task_name}: ${JSON.stringify(v.violations)}`);
  for (const id of task.required_item_ids) assert.ok(r.selected_item_ids?.includes(id), `${task.task_name}: required ${id} is installed`);
  const s = r.final_stats;
  const c = task.constraints;
  if (c.min_ergonomics != null) assert.ok(s.ergonomics >= c.min_ergonomics - 1e-9, `${task.task_name}: ergonomics ${s.ergonomics}`);
  if (c.max_mag_capacity != null) {
    for (const id of r.selected_item_ids ?? []) assert.ok(((lookup[id].stats as ModStats).capacity ?? 0) <= c.max_mag_capacity, `${task.task_name}: magazine ${id}`);
  }
  if (c.max_weight != null) assert.ok(s.total_weight <= c.max_weight + 1e-9, `${task.task_name}: weight ${s.total_weight}`);
}

test('every Gunsmith task with a build in the capture is a certified optimum the validator accepts, and the default build is never dearer than the better-stats one', { skip, timeout: 300_000 }, async () => {
  assert.equal(tasks.length, 30);
  let certified = 0;
  let cheaper = 0;
  for (const task of tasks) {
    if (task === NO_BUILD_WITHOUT_BARTERS || task === NO_BASE) continue;
    const prices: number[] = [];
    for (const goal of [undefined, 'stats'] as const) {
      const params = paramsOf(task, false, goal);
      const r = await solve(params);
      assertCertifiedBuild(task, params, r);
      prices.push(r.final_stats!.total_price);
    }
    assert.ok(prices[0] <= prices[1], `${task.task_name}: ${prices.join(' > ')}`);
    if (prices[0] < prices[1]) cheaper++;
    certified++;
  }
  assert.equal(certified, 28);
  assert.ok(cheaper > 14, `cheaper on ${cheaper}`);
});

test('M4A1 with the REAP-IR: the required REAP-IR is barter-only, so the task is certified empty without barters and a certified optimum with them', { skip, timeout: 120_000 }, async () => {
  const task = NO_BUILD_WITHOUT_BARTERS!;
  const offers = (lookup[REAP_IR] as { stats: { offers: { source: string }[] } }).stats.offers;
  assert.ok(offers.length > 0 && offers.every(o => o.source.startsWith('barter:')), 'the REAP-IR has only barter offers in the capture');
  const without = await solve(paramsOf(task));
  assert.equal(without.status, 'infeasible');
  assert.equal(without.physical_certificate, 'certified_infeasible');
  const params = paramsOf(task, true);
  const withBarters = await solve(params);
  assertCertifiedBuild(task, params, withBarters);
  assert.ok(withBarters.selected_item_ids?.includes(REAP_IR));
});

test('PKP: no offer, barter or preset can be bought, so the build uses an owned PKP at price 0 (owner decision 2026-10-14), certified, barters on or off', { skip, timeout: 300_000 }, async () => {
  const task = NO_BASE!;
  const pkp = lookup[task.weapon_id] as GunLookupEntry;
  assert.equal(pkp.type, 'gun');
  assert.deepEqual(pkp.stats.offers, [], 'no trader or barter offer for the naked receiver');
  assert.equal(pkp.all_presets.length, 3, 'the capture lists three PKP presets');
  assert.ok(pkp.all_presets.every(p => p.offers.length === 0 && !p.purchasable), 'none of them has an offer');
  assert.deepEqual(pkp.presets, []);
  for (const barters of [false, true]) {
    const params = paramsOf(task, barters);
    const r = await solve(params);
    assertCertifiedBuild(task, params, r);
    const base = r.selected_preset!;
    assert.equal(base.id, task.weapon_id, `barters ${barters}: the naked receiver, never a preset`);
    assert.deepEqual(base.acquisition, { source: 'owned' }, `barters ${barters}`);
    assert.equal(base.price, 0, `barters ${barters}`);
    assert.equal(base.source, undefined, `barters ${barters}: no seller`);
    const spend = r.selected_items.reduce((sum, item) => sum + item.price, 0);
    assert.equal(r.final_stats!.total_price, spend, `barters ${barters}: the spend is the parts only`);
  }
});
