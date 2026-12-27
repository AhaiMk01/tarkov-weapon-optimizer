// Fast on a solve pool (docs/stage3/parallel-pool.md; src/solver/physical/speculativeSolves.ts): the search is unchanged and the pool only starts the
// first solve of upcoming weight nodes early, so every result must equal the in-thread one, whatever order the lanes finish in. Same method as
// solvePrecise.pool.test.ts: fake lanes with seeded random delays, then real workers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { NativeResult } from '../../src/solver/native';
import { SolverError } from '../../src/solver/native';
import { acquireNativePool, configureNativePool, nativePoolStats, PoolWorkerCrashError, shutdownNativePool } from '../../src/solver/native/pool';
import { buildCompatibilityMap } from '../../src/solver/compatibilityMap';
import { buildItemLookup } from '../../src/solver/dataService';
import { fixedGuard } from '../../src/solver/runtimeGuard';
import type { ItemLookup, SolveParams } from '../../src/solver/types';
import { nativeSolve } from '../../src/solver/physical/nativeSolve';
import type { SolveFn } from '../../src/solver/physical/nativeSolve';
import { PUBLIC_REASONS } from '../../src/solver/physical/reasons';
import { solveFast } from '../../src/solver/physical/solveFast';
import type { FastContext, FastResult } from '../../src/solver/physical/solveFast';
import { PRECISE_RANDOM_SEEDS } from '../../src/solver/physical/solvePrecise';
import { DEADLINE_GRACE_MS } from '../../src/solver/physical/speculativeSolves';
import { fakeLanes, hangingLanes } from './fakeLanes';
import { gun, lookupOf, mod, slot, WEAPON } from './lpFixtures';
import { randomTedWorld } from './randomWorlds';

const FAR = (): number => performance.now() + 120_000;

/** Everything the in-thread run decides: verdict, score, build, statistics, node count and every counter. */
function answer(r: FastResult): string {
  const { pool: _pool, ...summary } = r.summary;
  return JSON.stringify({ kind: r.kind, outcome: r.outcome, best: r.kind === 'build' ? r.best : null, optimal: r.kind === 'build' ? r.optimal : null, summary });
}

/** Solve in-thread and on 2 and 4 fake lanes with two delay seeds each: every answer must be the in-thread one. Returns it and the early solves used. */
async function samePooled(label: string, context: Omit<FastContext, 'deadline' | 'lanes'>, solve: SolveFn = nativeSolve): Promise<{ result: FastResult; early: number }> {
  const result = await solveFast({ ...context, deadline: FAR(), solve, lanes: null });
  assert.equal(result.summary.pool, undefined);
  let early = 0;
  for (const size of [2, 4]) {
    for (const seed of [1, 2]) {
      const lanes = fakeLanes(solve, size, seed * 7919 + size);
      const pooled = await solveFast({ ...context, deadline: FAR(), solve, lanes });
      const at = `${label}: ${size} lanes, delay seed ${seed}`;
      assert.equal(answer(pooled), answer(result), at);
      assert.equal(lanes.inFlight(), 0, `${at}: nothing started early outlives the request`);
      const pool = pooled.summary.pool;
      if (pool === undefined) {
        assert.equal(result.summary.nativeSolves, 0, `${at}: only a request decided before any solve reports no pool`);
        continue;
      }
      assert.equal(pool.lanes, size, at);
      assert.equal(pool.used + pool.direct, pooled.summary.nativeSolves, `${at}: every solve the search read was either early or direct`);
      assert.equal(pool.used + pool.abandoned, pool.started, `${at}: every early solve was read or abandoned`);
      early += pool.used;
    }
  }
  return { result, early };
}

const choice = (parts: { id: string; weight: number; ergo: number }[]): ItemLookup => lookupOf(
  gun(WEAPON, { weight: 1, ergo: 0, slots: [slot('choice', parts.map(p => p.id), true)] }),
  ...parts.map(p => [p.id, mod(p.id, { weight: p.weight - 1, ergo: p.ergo })] as [string, ReturnType<typeof mod>]),
);
/** Three parts around the 3 kg knee: the search starts from two weight nodes, so one can be prefetched. */
const kneeParams = (extra: Partial<SolveParams> = {}): SolveParams => {
  const lookup = choice([{ id: 'A', weight: 2, ergo: 20 }, { id: 'B', weight: 3, ergo: 30 }, { id: 'C', weight: 4, ergo: 41 }]);
  return { weaponId: WEAPON, itemLookup: lookup, compatibilityMap: buildCompatibilityMap(WEAPON, lookup), ergoWeight: 100, recoilWeight: 0, priceWeight: 0, useTrueErgo: true, ...extra };
};

test('a one-lane pool is no pool: no early solve, no pool counters, the same answer', async () => {
  const direct = await solveFast({ params: kneeParams(), deadline: FAR(), lanes: null });
  const lanes = fakeLanes(nativeSolve, 1, 5);
  const one = await solveFast({ params: kneeParams(), deadline: FAR(), lanes });
  assert.equal(lanes.started, 0);
  assert.equal(one.summary.pool, undefined);
  assert.equal(answer(one), answer(direct));
});

test('seeded TrueErgo / Prevent Overswing worlds: prefetched weight nodes give the in-thread answer', { timeout: 600_000 }, async t => {
  let nodes = 0;
  let early = 0;
  for (let k = 1; k <= 30; k++) {
    const { params } = randomTedWorld(k);
    const variants: [string, Omit<FastContext, 'deadline' | 'lanes'>][] = [
      ['grouped slots', { params }],
      ['ungrouped slots', { params: { ...params, objectiveTolerance: 1e-6 } }],
      ['integer edges', { params, edgeIntegrality: 'integer' }],
    ];
    for (const [name, context] of variants) {
      const run = await samePooled(`ted world ${k}, ${name}`, context);
      nodes += run.result.summary.nodes;
      early += run.early;
    }
  }
  t.diagnostic(`${nodes} weight nodes, ${early} early solves read`);
  assert.ok(nodes > 100 && early > 100, 'the worlds exercise multi-node searches and early solves');
});

test('a fractional flow and an inconclusive seed settle on a pool as they do in-thread', async () => {
  const inconclusive: SolveFn = async (lp, options, extras) => {
    const real = await nativeSolve(lp, options, extras);
    if (options.random_seed !== undefined) return real;
    return { ...real, modelStatus: { code: 4, name: 'SolveError' }, colValues: null, objectiveValue: null, mipDualBound: null } as unknown as NativeResult;
  };
  const halfEdges: SolveFn = async (lp, options, extras) => {
    const real = await nativeSolve(lp, options, extras);
    if (/Binar|General/.test(lp) && /(?:Binar|General)[\s\S]*\be_\d+_\d+\b/.test(lp)) return real;
    const { colNames, colValues } = real;
    if (colNames === null || colValues === null) return real;
    return { ...real, colValues: colValues.map((v, j) => (/^(?:e|gf)_\d+_\d+$/.test((colNames as string[])[j]) ? v + 0.5 : v)) };
  };
  const retried = await samePooled('first seed inconclusive', { params: kneeParams() }, inconclusive);
  assert.ok(retried.result.kind === 'build' && retried.result.summary.inconclusiveSolves > 0);
  const refined = await samePooled('fractional edges', { params: kneeParams() }, halfEdges);
  assert.ok(refined.result.kind === 'build' && refined.result.summary.relaxedEdgeFallbacks > 0);
});

test('a cancel while pool solves run terminates every in-flight solve and reports the cancel', async () => {
  const hanging = hangingLanes(3);
  let cancelled = false;
  const guard = fixedGuard(performance.now() + 60_000, { cancelled: () => cancelled });
  setTimeout(() => { cancelled = true; }, 60);
  const started = performance.now();
  const result = await solveFast({ params: kneeParams(), guard, lanes: hanging });
  assert.ok(performance.now() - started < 5_000, 'the cancel is observed while the solves run');
  assert.equal(result.kind, 'incomplete');
  assert.equal(result.outcome.reason, PUBLIC_REASONS.cancelledByUser);
  assert.equal(hanging.tickets.length, 2, 'the current node and the prefetched one were running');
  assert.ok(hanging.tickets.every(ticket => ticket.abandoned), 'every in-flight solve was terminated');
});

test('the deadline backstop terminates a pool solve that runs past the deadline plus the grace, and the request reports the time limit', async () => {
  const hanging = hangingLanes(2);
  const started = performance.now();
  const result = await solveFast({ params: kneeParams(), deadline: performance.now() + 100, lanes: hanging });
  const elapsed = performance.now() - started;
  assert.ok(elapsed >= 100 && elapsed < 100 + DEADLINE_GRACE_MS + 2_000, `stopped near the deadline plus the grace (${elapsed.toFixed(0)} ms)`);
  assert.equal(result.kind, 'incomplete');
  assert.equal(result.outcome.reason, PUBLIC_REASONS.timeLimitReached);
  assert.ok(hanging.tickets.every(ticket => ticket.abandoned));
});

test('a typed native failure on a lane is thrown as in-thread, and the prefetched solves are abandoned', async () => {
  const failing: SolveFn = async () => { throw new SolverError('solve', new Error('trap')); };
  const failure = (context: Partial<FastContext>): Promise<unknown> => solveFast({ params: kneeParams(), deadline: FAR(), solve: failing, ...context }).then(() => null, (e: unknown) => e);
  const lanes = fakeLanes(failing, 3, 9);
  const direct = await failure({ lanes: null });
  const pooled = await failure({ lanes });
  assert.ok(direct instanceof SolverError && pooled instanceof SolverError);
  assert.equal(pooled.message, direct.message);
  assert.equal(lanes.inFlight(), 0);
});

test('a pool worker that crashed twice on a solve is an inconclusive solve: the node moves on to the next seed', async () => {
  const crashing: SolveFn = async (lp, options, extras) => {
    if (options.random_seed === undefined) throw new PoolWorkerCrashError(new Error('worker died'));
    return nativeSolve(lp, options, extras);
  };
  const pooled = await solveFast({ params: kneeParams(), deadline: FAR(), lanes: fakeLanes(crashing, 3, 13) });
  assert.ok(pooled.kind === 'build' && pooled.optimal);
  assert.deepEqual(pooled.best.build.placements.map(p => p.itemId), ['B']);
  assert.ok(pooled.summary.inconclusiveSolves >= 1);
  const always: SolveFn = async () => { throw new PoolWorkerCrashError(new Error('worker died')); };
  const dead = await solveFast({ params: kneeParams(), deadline: FAR(), lanes: fakeLanes(always, 3, 13) });
  assert.equal(dead.kind, 'incomplete');
  assert.equal(dead.outcome.reason, PUBLIC_REASONS.requiredProofPrerequisiteUnavailable);
  assert.ok(dead.summary.inconclusiveSolves >= PRECISE_RANDOM_SEEDS.length);
});

const SNAPSHOT_PATH = fileURLToPath(new URL('../../benchmarks/snapshot.json', import.meta.url));
const skip = existsSync(SNAPSHOT_PATH) ? false : 'frontend/benchmarks/snapshot.json is not restored (ADR 0013 section 1)';

test('real pool workers: pinned guns give the in-thread answer, a cancel stops a slow gun at once, and the pool serves the next request', { skip, timeout: 300_000 }, async t => {
  const snapshot = JSON.parse(readFileSync(SNAPSHOT_PATH, 'utf8')) as { guns: { id: string; shortName: string }[]; mods: unknown[] };
  const lookup = buildItemLookup(snapshot.guns as never, snapshot.mods as never);
  const isAmmo = (id: string): boolean => !Object.hasOwn(lookup, id);
  const paramsOf = (shortName: string): SolveParams => {
    const { id } = snapshot.guns.find(g => g.shortName === shortName) as { id: string };
    return {
      weaponId: id, itemLookup: lookup, compatibilityMap: buildCompatibilityMap(id, lookup), physicalOptions: { isAmmo },
      ergoWeight: 1, recoilWeight: 1, priceWeight: 0.1, fleaAvailable: true, playerLevel: 50, useTrueErgo: true,
      traderLevels: { prapor: 4, skier: 4, peacekeeper: 4, mechanic: 4, jaeger: 4, ref: 4 },
    };
  };
  configureNativePool({ size: 3 });
  try {
    assert.ok(await acquireNativePool(), 'the worker_threads pool loaded');
    for (const name of ['MP5', 'SR-25', 'M4A1']) {
      const direct = await solveFast({ params: paramsOf(name), deadline: FAR(), lanes: null });
      const pooled = await solveFast({ params: paramsOf(name), deadline: FAR() });
      assert.equal(answer(pooled), answer(direct), name);
      assert.equal(pooled.summary.pool?.lanes, 3);
      t.diagnostic(`${name}: ${pooled.summary.nodes} nodes, ${JSON.stringify(pooled.summary.pool)}`);
    }
    // At a tight tolerance the AKMS runs for seconds.
    let cancelled = false;
    const guard = fixedGuard(performance.now() + 60_000, { cancelled: () => cancelled });
    setTimeout(() => { cancelled = true; }, 700);
    const started = performance.now();
    const stopped = await solveFast({ params: { ...paramsOf('AKMS'), objectiveTolerance: 1e-7 }, guard });
    const elapsed = performance.now() - started;
    t.diagnostic(`cancelled after ${elapsed.toFixed(0)} ms (cancel at 700 ms)`);
    assert.ok(elapsed < 700 + 1_000, 'observed while the solves ran, not after them');
    assert.equal(stopped.outcome.reason, PUBLIC_REASONS.cancelledByUser);
    const stats = await nativePoolStats();
    assert.ok(stats !== null && stats.abandonedRunning >= 1, 'the in-flight solves were terminated');
    const next = await solveFast({ params: kneeParams(), deadline: FAR() });
    assert.equal(next.kind, 'build');
    assert.equal(next.summary.pool?.lanes, 3);
  } finally {
    await shutdownNativePool();
    configureNativePool({});
  }
});
