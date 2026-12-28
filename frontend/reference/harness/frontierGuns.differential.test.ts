// The frontier DP on real guns of the pinned capture (ADR 0014, decisions 4.2, 4.4 and 4.5): the score rule against the Precise MILP at every floor, the same
// answer with and without the memory limits, and a random sample of the closure check, which is too large there to run in full.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { SolveParams } from '../../src/solver/types';
import { eq, toNumber, type Q } from '../oracle/index';
import { checkClosure } from './frontierClosure.differential';
import { attemptWith, NO_LIMITS, type Attempt } from './frontierDp.differential';
import { hasCapture, pinnedRequests } from './frontierGuns.differential';

const SOLVE_PRECISE = '../../src/solver/physical/solvePrecise.ts';
interface PreciseLike {
  solvePrecise(context: { params: SolveParams; deadline: number }): Promise<{ kind: 'build' | 'empty' | 'incomplete'; certified?: boolean; best?: { score: number } }>;
}
const TOLERANCE = 1e-5;
/** Far below what these guns need, so that both limits act: pruning in place and a table that is too small. */
const TIGHT = { ...NO_LIMITS, milliseconds: Infinity, pruneEvery: 16_384, tableCells: 16_384 };

const skip = hasCapture ? false : 'frontend/benchmarks/snapshot.json is not restored (ADR 0013 section 1)';
const requestOf = hasCapture ? await pinnedRequests() : null;

for (const gun of ['MP5', 'AK-74N', 'HK 416A5', 'SVDS', 'SR-25']) {
  test(`${gun}: the score rule at every floor, the same answer under the memory limits, and a closed sample`, { skip, timeout: 300_000 }, async t => {
    assert.ok(requestOf !== null);
    const { solvePrecise } = (await import(SOLVE_PRECISE)) as PreciseLike;
    const params = requestOf(gun, { useTrueErgo: true }), free = attemptWith({ ...NO_LIMITS, milliseconds: Infinity }), tight = attemptWith(TIGHT);
    const solve = (attempt: Attempt, minTed: number | null) => attempt.solve({ ...params, minTed });

    const best = await free.solve({ ...params, ergoWeight: 1, recoilWeight: 1e-4 });
    assert.ok(best.kind === 'build');
    const most = best.stats.ted;
    let widest = 0;
    for (const floor of [null, 0, 0.6 * most, 0.95 * most, most + 1]) {
      const got = await solve(free, floor), limited = await solve(tight, floor), milp = await solvePrecise({ params: { ...params, minTed: floor }, deadline: performance.now() + 60_000 });
      assert.equal(limited.kind, got.kind);
      if (got.kind === 'empty' || limited.kind === 'empty') { assert.equal(milp.kind, 'empty', `floor ${floor}`); continue; }
      assert.ok(eq(got.score as Q, limited.score as Q), `floor ${floor}: the same exact score`);
      assert.deepEqual(got.build, limited.build, `floor ${floor}: the same build`);
      assert.ok(milp.certified === true && milp.best !== undefined, `floor ${floor}: the MILP proves its answer`);
      const ahead = toNumber(got.score as Q) - milp.best.score;
      assert.ok(ahead >= -1e-9 && ahead <= TOLERANCE, `floor ${floor}: the DP is ${ahead} ahead of the MILP`);
      widest = Math.max(widest, ahead);
    }
    const reports = [];
    for (const frontier of free.closureOf(params)?.complete ?? []) reports.push(await checkClosure(frontier, { perStep: 100 }));
    assert.ok(reports.length > 0);
    assert.deepEqual(reports.flatMap(r => r.failures), []);
    t.diagnostic(`at most ${widest} ahead of the MILP; ${reports.reduce((n, r) => n + r.combinations, 0)} sampled combinations over ${reports.length} base(s)`);
  });
}
