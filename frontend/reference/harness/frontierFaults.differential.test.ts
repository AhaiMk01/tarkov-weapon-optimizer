// Every planted fault of the frontier DP is caught by the oracle, and by the closure check where it applies (ADR 0014, decision 4.3).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LEDGER } from '../ledger/index';
import { adversarialCase } from './acyclicFastWorlds.differential';
import { compareWorld, eligibleForms, emptyReport } from './frontierDp.differential';
import { FAULTS, withFault } from './frontierFaults.differential';

const WORLDS = 20;
const CASES = [
  ...LEDGER.filter(c => c.id === 'F01-slot-conflict-blocks-host-rail').map(({ id, fixture, request }) => ({ id, fixture, request })),
  ...Array.from({ length: WORLDS }, (_, seed) => ({ id: `world ${seed}`, ...adversarialCase(seed, { dense: seed % 4 === 3 }) })),
];

for (const fault of FAULTS) {
  test(`planted fault: ${fault.name}`, { timeout: 300_000 }, async () => {
    const report = emptyReport();
    const caught = (): boolean => report.oracleFailures.length > 0 && (!fault.closureSees || report.closureFailures.length > 0);
    await withFault(fault, async () => {
      for (const { id, fixture, request } of CASES) for (const form of eligibleForms(request)) if (!caught()) await compareWorld(id, fixture, form, report);
    });
    assert.ok(report.oracleFailures.length > 0, 'the oracle notices');
    if (fault.closureSees) assert.ok(report.closureFailures.length > 0, 'the closure check notices');
  });
}
