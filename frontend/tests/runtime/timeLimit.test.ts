// The time limit of the Advanced menu, end to end: the UI request builders, the client that stamps the deadline, the worker runtime and the real solver on
// the pinned native build. The first half reads the deadline the client posts for each operation; the second half solves a weapon that needs seconds and
// shows that a short limit really stops the search, claims no proof and leaves nothing behind for the next request.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { explore, optimize, terminateWorker } from '../../src/api/client';
import type { GunsmithTask } from '../../src/api/client';
import { exploreRequestOf, gunsmithRequestOf, optimizeRequestOf } from '../../src/api/requestDomain';
import type { ExploreExtras, OptimizeExtras, RequestDomainState } from '../../src/api/requestDomain';
import { TIME_LIMIT_CHOICES_SEC } from '../../src/components/common/advancedDefaults';
import type { LoadedState } from '../../src/solver/dataService';
import { epochNow } from '../../src/solver/requestGuard';
import { DEFAULT_TRADER_LEVELS } from '../../src/solver/types';
import type { ItemLookup } from '../../src/solver/types';
import { createWorkerRuntime } from '../../src/solver/workerRuntime';
import type { WorkerInMessage, WorkerOutMessage } from '../../src/solver/workerProtocol';
import { gunWith, lookupOf, modWith, slot, trader, WEAPON } from '../physical/lpFixtures';
import { rng } from '../physical/randomWorlds';

const SLOTS = 34;
const PARTS_PER_SLOT = 6;

/** Recoil bought with weight and money under a tight cap on both: close to 3 s in Precise and in Fast on a desktop, ten times the short limit. */
const slowWeapon = (): ItemLookup => {
  const random = rng(3);
  const cost = (): number => 20 + Math.floor(random() * 100);
  const parts: [string, ReturnType<typeof modWith>][] = [];
  const slots = Array.from({ length: SLOTS }, (_, s) => slot(`s${s}`, Array.from({ length: PARTS_PER_SLOT }, (_, p) => {
    const id = `m${s}_${p}`;
    const [weight, price] = [cost(), cost()];
    parts.push([id, modWith(id, { recoil: -(weight + price + 10) / 25_000, weight: weight / 1000, offers: [trader('prapor', 1, price * 100)] })]);
    return id;
  })));
  return lookupOf(gunWith(WEAPON, { weight: 1, ergo: 50, recoilV: 100, recoilH: 50, slots }), ...parts);
};
const MAX_PRICE = SLOTS * 2500;
const MAX_WEIGHT = 1 + SLOTS * 0.025;

// ---------------------------------------------------------------------------------------------------------------------------
// The client over a loopback worker
// ---------------------------------------------------------------------------------------------------------------------------

const state: LoadedState = { guns: [], mods: [], itemLookup: slowWeapon(), loadedAt: 0, generation: 1 };
const sent: WorkerInMessage[] = [];
/** False: the worker records what it is sent and never answers. */
let answering = false;

class LoopbackWorker {
  onmessage: ((event: { data: WorkerOutMessage }) => void) | null = null;
  onerror = null;
  onmessageerror = null;
  private readonly runtime = createWorkerRuntime({
    post: m => { setTimeout(() => this.onmessage?.({ data: structuredClone(m) }), 0); },
    loadData: async () => state,
  });
  postMessage(message: WorkerInMessage): void {
    sent.push(message);
    if (answering) setTimeout(() => this.runtime.receive(structuredClone(message)), 0);
  }
  terminate(): void { this.onmessage = null; }
}
(globalThis as unknown as { Worker: unknown }).Worker = LoopbackWorker;

const PLAYER: RequestDomainState = {
  weaponId: WEAPON, useBudget: true, maxPrice: MAX_PRICE, minErgo: 0, useMinMag: false, minMagCapacity: 0, useTrueErgo: false, preventOverswing: false,
  equipErgoPenalty: 0, loadedRound: null, includedModIds: [], excludedModIds: [], includedCategories: [], excludedCategories: [], ownedModIds: [],
  traderLevels: { ...DEFAULT_TRADER_LEVELS }, playerLevel: 60, fleaAvailable: true, barterAvailable: false, barterExcludeDogtags: true,
};
const TASK: GunsmithTask = {
  id: 'task', task_name: 'Task', weapon_id: WEAPON, weapon_name: 'Gun', constraints: { max_weight: MAX_WEIGHT }, unchecked: [], excluded_item_ids: [],
  required_item_ids: [], required_item_names: [], required_category_group_ids: [], required_category_names: [],
};
const OPTIMIZE: OptimizeExtras = { ergoWeight: 0, recoilWeight: 1, priceWeight: 0, useTchebycheff: false, maxMoa: null, precision: 'precise' };
const EXPLORE: ExploreExtras = { ignore: 'ergo', steps: 10, maxMoa: null, precision: 'precise', axisLimit: null };

const optimizeSlow = (timeLimitSec?: number, extras: Partial<OptimizeExtras> = {}) =>
  optimize({ ...optimizeRequestOf(PLAYER, { ...OPTIMIZE, ...extras, timeLimitSec }), max_weight: MAX_WEIGHT });

/** The five operations a player starts from the page, each as the app builds its request. */
const OPERATIONS: Record<string, (timeLimitSec?: number) => Promise<unknown>> = {
  'Optimize, Auto': sec => optimize(optimizeRequestOf(PLAYER, { ...OPTIMIZE, precision: 'auto', timeLimitSec: sec })),
  'Optimize, Fast': sec => optimize(optimizeRequestOf(PLAYER, { ...OPTIMIZE, precision: 'fast', timeLimitSec: sec })),
  'Sweet Spot': sec => optimize(optimizeRequestOf(PLAYER, { ...OPTIMIZE, useTchebycheff: true, timeLimitSec: sec })),
  Explore: sec => explore(exploreRequestOf(PLAYER, { ...EXPLORE, timeLimitSec: sec })),
  Gunsmith: sec => optimize(gunsmithRequestOf(PLAYER, TASK, false, sec)),
};

for (const [name, start] of Object.entries(OPERATIONS)) {
  test(`${name}: the deadline sent to the worker is the chosen limit from now, and 60 s when nothing was chosen`, async () => {
    answering = false;
    for (const sec of [undefined, ...TIME_LIMIT_CHOICES_SEC]) {
      const before = epochNow();
      const pending = start(sec);
      const after = epochNow();
      const { deadline } = (sent.at(-1) as { payload: { deadline: number } }).payload;
      const limitMs = (sec ?? 60) * 1000;
      assert.ok(deadline >= before + limitMs && deadline <= after + limitMs, `${sec}: ${deadline - before} ms`);
      terminateWorker();
      await assert.rejects(pending);
    }
  });
}

// ---------------------------------------------------------------------------------------------------------------------------
// The limit governs the real solver
// ---------------------------------------------------------------------------------------------------------------------------

/** What a stopped request may take beyond its limit on a busy machine. */
const SLACK_MS = 2_000;
const SHORT_SEC = 0.3;
const timed = async <T>(run: () => Promise<T>): Promise<[T, number]> => {
  const start = performance.now();
  return [await run(), performance.now() - start];
};

for (const [precision, finished] of [['precise', 'certified_optimal'], ['fast', 'approximate_optimal']] as const) {
  test(`${precision}: a short limit stops the search with no claim of a best build; the same request at the default limit then finishes`, async () => {
    answering = true;
    const [cut, elapsed] = await timed(() => optimizeSlow(SHORT_SEC, { precision }));
    assert.equal(cut.reason, 'Time limit reached');
    assert.equal(cut.optimization.termination, 'limit');
    assert.ok(cut.status === 'feasible' || cut.status === 'incomplete', cut.status);
    assert.equal(cut.physical_certificate, cut.status === 'feasible' ? 'feasible' : 'none');
    assert.ok(elapsed < SHORT_SEC * 1000 + SLACK_MS, `${elapsed} ms`);
    if (cut.status === 'feasible') assert.ok(cut.final_stats!.total_price <= MAX_PRICE && cut.final_stats!.total_weight <= MAX_WEIGHT + 1e-9);

    const full = await optimizeSlow(undefined, { precision });
    assert.equal(full.status, 'optimal');
    assert.equal(full.physical_certificate, finished);
    assert.equal(full.reason, undefined);
    if (cut.objective_value !== null) assert.ok(full.objective_value! >= cut.objective_value);
  });
}

test('Sweet Spot: a search stopped by a short limit stores no reference points for the next one', async () => {
  answering = true;
  const extras = { useTchebycheff: true, recoilWeight: 50, priceWeight: 50 };
  const [cut, elapsed] = await timed(() => optimizeSlow(SHORT_SEC, extras));
  assert.equal(cut.reason, 'Time limit reached');
  assert.notEqual(cut.physical_certificate, 'certified_optimal');
  assert.ok(elapsed < SHORT_SEC * 1000 + SLACK_MS, `${elapsed} ms`);
  const again = await optimizeSlow(SHORT_SEC, extras);
  assert.equal(again.endpoint_cache, 'miss');
});

test('Explore: the limit covers the whole curve, and what it did not reach is left open instead of called impossible', async () => {
  answering = true;
  const [curve, elapsed] = await timed(() => explore({ ...exploreRequestOf(PLAYER, { ...EXPLORE, timeLimitSec: SHORT_SEC }), max_weight: MAX_WEIGHT }));
  assert.equal(curve.reason, 'Time limit reached');
  assert.ok(curve.curve_status === 'partial' || curve.curve_status === 'invalid', curve.curve_status);
  assert.ok(curve.step_outcomes.some(s => s.outcome === 'U'));
  assert.ok(curve.step_outcomes.every(s => s.outcome !== 'I'));
  assert.ok(elapsed < SHORT_SEC * 1000 + SLACK_MS, `${elapsed} ms`);
  terminateWorker();
});
