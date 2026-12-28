// The request domain, pinned. `requestDomainPin.golden.json` was captured from the code BEFORE the request fields were collapsed into one table
// (src/solver/domainFields.ts): commit 108300e, running requestDomainPin.collect.ts over the requests of requestDomainPin.corpus.ts. Everything that
// reads the domain must still produce exactly those outputs: the reuse keys (ADR 0001, ADR 0012 invalidation ledger), the witness scope of a MOA-floor
// witness (ADR 0013 section 5) and the solve parameters the worker hands to Optimize, to every target of an Explore sweep (the endpoints and the interior
// steps) and to the MOA floor. The golden file is never regenerated to make this pass.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { collectPin } from './requestDomainPin.collect';
import type { PinGolden } from './requestDomainPin.collect';

const golden = JSON.parse(readFileSync(new URL('./requestDomainPin.golden.json', import.meta.url), 'utf8')) as PinGolden;
const actual = await collectPin();

/** The same entries on both sides, each equal; the JSON round trip drops what JSON drops (undefined). */
function assertSame(got: Record<string, unknown>, expected: Record<string, unknown>): void {
  assert.deepEqual(Object.keys(got).sort(), Object.keys(expected).sort(), 'the same entries');
  for (const name of Object.keys(expected)) assert.deepEqual(JSON.parse(JSON.stringify(got[name])), expected[name], name);
}

/**
 * The golden runtime entries with the four deliberate changes made to the Explore targets since the capture. The golden file itself stays as captured.
 * 1. A step's constraint is its grid value loosened by 1e-9, so a build that equals the grid value up to rounding is not rejected.
 * 2. A grid value that equals the end of the range (recoil 90 here) up to rounding is not a step: the endpoint already solved it.
 * 3. The axis a curve ignores has weight 1e-8 on every target, endpoints included, instead of 1e-4, so it only decides ties (docs/stage3/explore-endpoint-weights.md).
 * 4. With TrueErgo the ergonomics axis of a curve is TED (docs/stage3/ted-axis-explore.md): a step sets `minTed` on the TED grid and leaves the user's
 *    `minErgonomics` as it is, and the low endpoint's target value is the TED floor of the request (0, both corpus requests prevent overswing).
 */
function withSweepChanges(runtime: PinGolden['runtime']): PinGolden['runtime'] {
  const SLACK = 1e-9;
  const isEnd = (recoil: number): boolean => Math.abs(recoil - 90) < SLACK;
  const IGNORED_WEIGHT: Record<string, object> = { price: { priceWeight: 1e-8 }, recoil: { recoilWeight: 1e-8 }, ergo: { ergoWeight: 1e-8 } };
  const sweepsTed = (name: string, axis: string): boolean => axis !== 'ergo' && /^(full|flags and limits) \|/.test(name);
  /** The canned solves put the best and the worst TED at 70 and 30, and every corpus sweep asks for 12 steps. */
  const tedGrid = Array.from({ length: 12 }, () => 40 / 12).reduce<number[]>((grid, step) => [...grid, (grid.at(-1) ?? 30) + step], []).slice(0, 11);
  return Object.fromEntries(Object.entries(runtime).map(([name, entries]) => {
    const [, axis] = / \| explore steps (\w+) /.exec(name) ?? [];
    if (axis) {
      const [endpoints, steps] = [entries.slice(0, 2), entries.slice(2) as { minErgonomics: number; maxRecoilV: number }[]];
      const targets = [...endpoints, ...(axis === 'ergo'
        ? steps.filter(s => !isEnd(s.maxRecoilV)).map(s => ({ ...s, maxRecoilV: s.maxRecoilV + SLACK }))
        : sweepsTed(name, axis) ? tedGrid.map(ted => ({ ...(endpoints[0] as object), ergoWeight: 0.01, minTed: ted - SLACK }))
          : steps.map(s => ({ ...s, minErgonomics: s.minErgonomics - SLACK })))];
      return [name, targets.map(t => ({ ...(t as object), ...IGNORED_WEIGHT[axis] }))];
    }
    if (name.includes(' | explore schedule ergo ')) {
      const [run] = entries as { sweep_schedule: { target_index: number; target_value: number }[]; outcomes: string }[];
      const sweep_schedule = run.sweep_schedule.filter(t => t.target_index < 2 || !isEnd(t.target_value));
      return [name, [{ ...run, sweep_schedule, outcomes: run.outcomes.slice(0, sweep_schedule.length) }]];
    }
    const [, scheduleAxis] = / \| explore schedule (\w+) /.exec(name) ?? [];
    if (scheduleAxis && sweepsTed(name, scheduleAxis)) {
      const [run] = entries as { sweep_schedule: { target_index: number; target_value: number }[] }[];
      const sweep_schedule = [0, 100, ...tedGrid].map((target_value, target_index) => ({ target_index, target_value }));
      return [name, [{ ...run, sweep_schedule }]];
    }
    return [name, entries];
  }));
}

test('the reuse key of every corpus request is the key it was before the request fields were collapsed', () => {
  assert.deepEqual(Object.keys(actual.keys).sort(), Object.keys(golden.keys).sort());
  for (const [name, key] of Object.entries(actual.keys)) assert.equal(key, golden.keys[name], name);
});

test('the witness scope of every corpus domain is the scope it was before the request fields were collapsed', () => {
  assertSame(actual.scopes, golden.scopes);
});

test('the worker hands every operation the solve parameters it handed before the request fields were collapsed, every Explore target included', () => {
  assertSame(actual.runtime, withSweepChanges(golden.runtime));
  // The sweeps really ran past their endpoints: an interior target is a solve after the first two.
  const sweeps = Object.entries(actual.runtime).filter(([name]) => name.includes(' | explore steps '));
  assert.ok(sweeps.length > 0);
  for (const [name, solves] of sweeps) assert.ok(solves.length > 2, `${name} launched ${solves.length} targets`);
});
