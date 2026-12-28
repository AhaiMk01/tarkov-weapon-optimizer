// The frontier DP against the exhaustive oracle and the independent closure check, on the hand-written ledger and on seeded adversarial worlds
// (ADR 0014, decisions 4.1 and 4.2). Every score is compared as a rational.
//
// FRONTIER_WORLDS (default 24) is the number of seeded worlds, FRONTIER_WORLDS_SEED (default 0) shifts the seeds, so shards can run side by side.
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { LEDGER } from '../ledger/index';
import { adversarialCase } from './acyclicFastWorlds.differential';
import { compareWorld, eligibleForms, emptyReport, heavier, type FrontierReport } from './frontierDp.differential';
import { OUT_OF_SCOPE_CASES } from './scoreboard';

const WORLDS = Number(process.env.FRONTIER_WORLDS ?? 24);
const SHIFT = Number(process.env.FRONTIER_WORLDS_SEED ?? 0);

function settle(t: TestContext, report: FrontierReport): void {
  const { oracleFailures, closureFailures, ...counts } = report;
  t.diagnostic(JSON.stringify(counts));
  assert.deepEqual(oracleFailures.slice(0, 10), [], `${oracleFailures.length} answers differ from the oracle`);
  assert.deepEqual(closureFailures.slice(0, 10), [], `${closureFailures.length} steps are not closed`);
  assert.ok(report.answers > 0 && report.empty > 0 && report.onReachedTed > 0 && report.closureCombinations > 0, 'every kind of comparison took place');
}

test('ledger: every answer of the frontier DP is the oracle\'s, and every step is closed', { timeout: 600_000 }, async t => {
  const report = emptyReport();
  for (const c of LEDGER) {
    if (Object.hasOwn(OUT_OF_SCOPE_CASES, c.id)) continue;
    for (const request of eligibleForms(c.request)) {
      await compareWorld(c.id, c.fixture, request, report);
      await compareWorld(`${c.id}, heavier`, heavier(c.fixture), request, report);
    }
  }
  settle(t, report);
});

test(`seeded worlds: every answer of the frontier DP is the oracle's, and every step is closed (${WORLDS} worlds)`, { timeout: 60 * 60_000 }, async t => {
  const report = emptyReport();
  for (let seed = SHIFT; seed < SHIFT + WORLDS; seed++) {
    const { fixture, request } = adversarialCase(seed, { dense: seed % 4 === 3 });
    for (const form of eligibleForms(request)) {
      await compareWorld(`world ${seed}`, fixture, form, report);
      await compareWorld(`world ${seed}, heavier`, heavier(fixture), { ...form, min_ergonomics: null, max_weight: null }, report);
    }
  }
  settle(t, report);
});
