// One Explore curve, one solver (ADR 0014, decision 2), through the real worker runtime: the frontier DP answers every target, or the Precise MILP answers all of
// them again. A stop of the request itself is no reason to start over: the finished points stay.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ExploreResponse } from '../../src/api/client';
import { FrontierAttempt, FrontierUnavailable } from '../../src/solver/physical/frontier/attempt';
import { solveRequest } from '../../src/solver/solver';
import type { FrontierFallback, SolveParams } from '../../src/solver/types';
import type { WorkerDeps } from '../../src/solver/workerRuntime';
import { cancelOf, EXPLORE, messageOf, rig, sweepLookup, T0 } from './operationsMatrix.harness';
import type { Rig } from './operationsMatrix.harness';

interface Curve { response: ExploreResponse; rig: Rig; solved: SolveParams[] }

async function curve(extra: Record<string, unknown> = {}, onSolve: (count: number, r: Rig) => void = () => {}, overrides: Partial<WorkerDeps> = {}): Promise<Curve> {
  const solved: SolveParams[] = [];
  const r: Rig = rig(sweepLookup(), {
    solve: async params => { solved.push(params); const answer = await solveRequest(params); onSolve(solved.length, r); return answer; }, ...overrides,
  });
  r.send(messageOf(EXPLORE, 1, extra));
  await r.runtime.idle();
  return { response: r.result<ExploreResponse>(1), rig: r, solved };
}
const authorities = (c: ExploreResponse): (string | undefined)[] => [...new Set([...c.step_outcomes, ...c.points].map(x => x.proof_authority))];

const engines = (c: ExploreResponse): (string | undefined)[] => [...new Set([...c.step_outcomes, ...c.points].map(x => x.optimization.engine))];

/** The attempt gives up at its `at`-th request. */
async function givingUp<T>(at: number, fallback: FrontierFallback, body: () => Promise<T>): Promise<T> {
  const { solve } = FrontierAttempt.prototype;
  let asked = 0;
  FrontierAttempt.prototype.solve = function (params) { return ++asked === at ? Promise.reject(new FrontierUnavailable(fallback)) : solve.call(this, params); };
  try {
    return await body();
  } finally {
    FrontierAttempt.prototype.solve = solve;
  }
}

for (const extra of [{}, { use_true_ergo: true }, { ignore: 'recoil' }, { ignore: 'ergo' }]) {
  test(`the whole curve comes from one solver ${JSON.stringify(extra)}`, async () => {
    const { response, solved } = await curve(extra);
    assert.equal(response.curve_status, 'complete');
    assert.ok(response.sweep_schedule.length >= 3, 'the endpoints and a step');
    // Without ergonomics a step caps the recoil while the cost holds the price, which the DP refuses, so the endpoints go to the MILP as well.
    assert.deepEqual(authorities(response), [extra.ignore === 'ergo' ? 'native_two_seed' : 'frontier_dp_closure']);
    assert.deepEqual(engines(response), [extra.ignore === 'ergo' ? 'milp' : 'dp']);
    assert.equal(solved.length, response.sweep_schedule.length, 'no target is solved twice');
  });
}

test('when the DP stops in the middle of a curve the MILP answers every target again and no DP point is kept', async () => {
  const whole = await curve();
  const { response, solved, rig: r } = await givingUp(3, { cause: 'stopped', detail: 'pairs' }, () => curve());
  assert.equal(response.curve_status, 'complete');
  assert.deepEqual(authorities(response), ['native_two_seed']);
  assert.deepEqual(engines(response), ['milp']);
  assert.deepEqual(response.sweep_schedule, whole.response.sweep_schedule, 'the schedule starts over');
  assert.equal(solved.length, 3 + response.sweep_schedule.length);
  assert.ok(response.step_outcomes.every(s => s.optimization.frontier_fallback?.detail === 'pairs'));
  const last = r.snapshots(1).at(-1) as { response: ExploreResponse };
  assert.deepEqual(authorities(last.response), ['native_two_seed'], 'the live view ends on the MILP curve');
});

test('a cancel in the middle of a DP curve keeps the finished points, and nothing is solved again', async () => {
  const { response, solved } = await curve({}, (count, r) => { if (count === 2) setTimeout(() => r.send(cancelOf(1)), 0); });
  assert.deepEqual([response.curve_status, response.reason], ['partial', 'Cancelled by user']);
  assert.equal(response.step_outcomes.filter(s => s.outcome === 'V').length, 2);
  assert.deepEqual([...new Set(response.points.map(p => p.proof_authority))], ['frontier_dp_closure']);
  assert.ok(solved.length <= 3);
  assert.deepEqual([engines(response).includes('dp'), engines(response).includes('milp')], [true, false], 'a step that never ran names no solver');
});

test('the request\'s deadline in the middle of a DP step keeps the finished points as well', async () => {
  const { response } = await curve({}, (count, r) => { if (count === 2) r.clock.t = T0 + 1e9; });
  assert.deepEqual([response.curve_status, response.reason], ['partial', 'Time limit reached']);
  assert.equal(response.step_outcomes.filter(s => s.outcome === 'V').length, 2);
});
