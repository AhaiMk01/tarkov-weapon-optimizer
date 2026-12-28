// TED floors at the edge of a real build's TED, from the pinned capture (ADR 0013 section 1: frontend/benchmarks/snapshot.json, SHA-256 219443b4..., restored
// from the hashed artifact when missing, never regenerated). The solver's feasibility tolerance admits a build that misses such a floor by a hair; the exact
// validator rejects it, and the multiset cut (src/solver/physical/floorCut.ts) removes it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildCompatibilityMap } from '../../src/solver/compatibilityMap';
import { buildItemLookup } from '../../src/solver/dataService';
import { solvePrecise } from '../../src/solver/physical/solvePrecise';
import { sweepTedFloors } from '../../src/solver/physical/tedSweep';
import { fixedGuard } from '../../src/solver/runtimeGuard';
import type { ItemLookup, SolveParams } from '../../src/solver/types';

const SNAPSHOT_PATH = fileURLToPath(new URL('../../benchmarks/snapshot.json', import.meta.url));
const SNAPSHOT_SHA256 = '219443b449f732f3702cd9a706e82646dfe0c2d0741900700d0d10cbd33b235c';
const skip = existsSync(SNAPSHOT_PATH) ? false : 'frontend/benchmarks/snapshot.json is not restored (ADR 0013 section 1)';

let lookup: ItemLookup = {};
let guns: { id: string; shortName: string }[] = [];
if (!skip) {
  const bytes = readFileSync(SNAPSHOT_PATH);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), SNAPSHOT_SHA256, 'the snapshot must be the pinned artifact');
  const snapshot = JSON.parse(bytes.toString('utf8')) as { guns: typeof guns; mods: unknown[] };
  guns = snapshot.guns;
  lookup = buildItemLookup(snapshot.guns as never, snapshot.mods as never);
}

const paramsOf = (name: string, extra: Partial<SolveParams>): SolveParams => {
  const weaponId = guns.find(g => g.shortName === name)?.id;
  assert.ok(weaponId, name);
  return {
    weaponId, itemLookup: lookup, compatibilityMap: buildCompatibilityMap(weaponId, lookup), physicalOptions: { isAmmo: id => !Object.hasOwn(lookup, id) },
    fleaAvailable: true, barterAvailable: false, playerLevel: 60, traderLevels: { prapor: 4, skier: 4, peacekeeper: 4, mechanic: 4, jaeger: 4, ref: 4 }, preciseMode: true, ...extra,
  };
};
const guardOf = () => fixedGuard(performance.now() + 120_000);

for (const name of ['MP5', 'SKS']) {
  test(`pinned ${name}: a floor within 1e-6 of the best build's TED ends certified after a bounded number of solves`, { skip, timeout: 300_000 }, async t => {
    // Without the multiset cut a floor 1e-8 above a reachable TED took over 300 solves, or ended in an error.
    const params = paramsOf(name, { playerLevel: 50, ergoWeight: 0, recoilWeight: 1, priceWeight: 0 });
    const best = await solvePrecise({ params: { ...params, preventOverswing: true }, guard: guardOf() });
    assert.ok(best.kind === 'build' && best.certified);
    const { ted } = best.best.stats;
    const calls: number[] = [];
    for (const above of [0, 1e-9, 1e-8, 1e-7, 1e-6]) {
      const scores = [];
      for (const tedModel of ['nodes', 'ladder'] as const) {
        const r = await solvePrecise({ params: { ...params, minTed: ted + above }, guard: guardOf(), tedModel });
        const label = `${tedModel}, ${above} above ${ted}`;
        assert.ok(r.kind === 'build' && r.certified, label);
        assert.ok(r.best.stats.ted >= ted + above, label);
        assert.ok(r.summary.telemetry.nativeSolves <= 40, `${label}: ${r.summary.telemetry.nativeSolves} solves`);
        calls.push(r.summary.telemetry.nativeSolves);
        scores.push(r.best.score);
      }
      assert.ok(Math.abs(scores[0] - scores[1]) < 1e-3, `both models at ${above}: ${scores}`);
    }
    t.diagnostic(`solves per request: ${calls.join(', ')}`);
  });
}

test('pinned Glock 17: the floors 101 and 0 asked in that order are empty and a certified 479', { skip, timeout: 120_000 }, async () => {
  const params = paramsOf('Glock 17', { ergoWeight: 0, recoilWeight: 1, priceWeight: 0 });
  const [high, low] = await sweepTedFloors({ params, guard: guardOf() }, [101, 0]);
  assert.equal(high.kind, 'empty');
  assert.ok(low.kind === 'build' && low.certified);
  assert.ok(Math.abs(low.best.score - 479) < 1e-3, String(low.best.score));
});
