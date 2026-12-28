// TED floors on real guns, from the pinned capture (ADR 0013 section 1: frontend/benchmarks/snapshot.json, SHA-256 219443b4..., restored from the hashed
// artifact when missing, never regenerated): the TED axis of TrueErgo Explore against the raw-ergonomics axis it replaced.
// The numbers are in docs/stage3/ted-axis-explore.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildCompatibilityMap } from '../../src/solver/compatibilityMap';
import { buildItemLookup } from '../../src/solver/dataService';
import { runExplore } from '../../src/solver/exploreSweep';
import { buildSweepSchedule, exploreRunRequest } from '../../src/solver/paretoExplorer';
import { sweepTedFloors } from '../../src/solver/physical/tedSweep';
import { fixedGuard } from '../../src/solver/runtimeGuard';
import { solve } from '../../src/solver/solver';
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

/**
 * Three builds per gun that the curve showed while it swept raw ergonomics (v3.6.8, price ignored, 10 steps): TED rounded down, vertical recoil. They are the
 * ones that lost the most: each was the least recoil for its ergonomics, and at its TED there is a build with less.
 */
const RAW_AXIS_BUILDS: Record<string, [ted: number, recoil: number][]> = {
  'M4A1': [[38.172, 51.051], [68.19, 55.692], [80.945, 57.715]],
  'AK-74N': [[47.915, 54.144], [64.855, 59.424], [64.923, 62.688]],
  'HK 416A5': [[57.977, 64.25], [68.157, 66.125], [76.732, 68]],
  'SVDS': [[-7.02, 86.68], [26.839, 103.18], [41.531, 115.28]],
};
for (const [name, builds] of Object.entries(RAW_AXIS_BUILDS)) {
  test(`pinned ${name}: at the TED of a build of the raw-ergonomics axis, the TED axis has less recoil`, { skip, timeout: 300_000 }, async t => {
    const params = paramsOf(name, { useTrueErgo: true, ergoWeight: 0.01, recoilWeight: 1, priceWeight: 1e-8 });
    const swept = await sweepTedFloors({ params, guard: guardOf() }, builds.map(([ted]) => ted));
    const gains = swept.map((r, i) => {
      assert.ok(r.kind === 'build' && r.certified, `floor ${builds[i][0]}`);
      assert.ok(r.best.stats.ted >= builds[i][0]);
      return 1 - r.best.stats.recoilVertical / builds[i][1];
    });
    t.diagnostic(`less recoil by ${gains.map(g => `${(100 * g).toFixed(2)}%`).join(', ')}`);
    assert.ok(gains.every(g => g > 0.01), String(gains));
  });
}

test('pinned HK 416A5: the whole TED curve is certified, and no build of the raw-ergonomics axis beats a target of it', { skip, timeout: 300_000 }, async () => {
  const request = exploreRunRequest(paramsOf('HK 416A5', { useTrueErgo: true }), 'price');
  const targets: { floor: number; recoil: number }[] = [];
  const response = await runExplore(request, buildSweepSchedule(request), guardOf(), async (p, guard) => {
    const r = await solve({ ...p, guard });
    assert.equal(r.physical_certificate, 'certified_optimal', r.reason);
    assert.ok(r.final_stats);
    targets.push({ floor: p.minTed ?? r.final_stats.true_ergo_delta, recoil: r.final_stats.recoil_vertical });
    return r;
  });
  assert.equal(response.curve_status, 'complete');
  assert.ok(response.points.length >= 8);
  for (const { floor, recoil } of targets) {
    for (const [ted, old] of RAW_AXIS_BUILDS['HK 416A5']) if (ted >= floor) assert.ok(recoil <= old, `floor ${floor}: ${recoil}, the raw axis had ${old} at ${ted}`);
  }
});
