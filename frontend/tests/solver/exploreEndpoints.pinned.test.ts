// The two endpoints of an Explore curve on real guns, from the pinned capture (ADR 0013 section 1: frontend/benchmarks/snapshot.json, SHA-256 219443b4...,
// restored from the hashed artifact when missing, never regenerated). An endpoint is the best build on its own axis and, among those, the best on the other
// displayed axis. The expected value does not come from the sweep: one solve finds the best value of the first axis alone, and a second one, held to that
// value by a constraint, the best value of the other axis alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildCompatibilityMap } from '../../src/solver/compatibilityMap';
import { buildItemLookup } from '../../src/solver/dataService';
import { paramsOfTarget } from '../../src/solver/exploreSweep';
import type { ExploreAxis } from '../../src/solver/exploreSweep';
import { buildSweepSchedule, exploreRunRequest } from '../../src/solver/paretoExplorer';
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

type Axis = 'ergo' | 'recoil' | 'price';
type Values = Record<Axis, number>;
/** The endpoints of each curve: the axis it is the best of, then the other displayed axis. */
const ENDPOINTS: Record<ExploreAxis, [Axis, Axis][]> = {
  price: [['recoil', 'ergo'], ['ergo', 'recoil']],
  recoil: [['price', 'ergo'], ['ergo', 'price']],
  ergo: [['recoil', 'price'], ['price', 'recoil']],
};

async function valuesOf(params: SolveParams): Promise<Values> {
  const r = await solve(params);
  assert.equal(r.physical_certificate, 'certified_optimal', r.reason);
  assert.ok(r.final_stats);
  return { ergo: r.final_stats.ergonomics, recoil: r.final_stats.recoil_vertical, price: r.final_stats.total_price };
}

/** The best value of `first`, then the best value of `second` among the builds that have it. */
async function bestInOrder(base: SolveParams, first: Axis, second: Axis): Promise<Partial<Values>> {
  const only = (axis: Axis) => ({ ergoWeight: axis === 'ergo' ? 1 : 0, recoilWeight: axis === 'recoil' ? 1 : 0, priceWeight: axis === 'price' ? 1 : 0 });
  const top = (await valuesOf({ ...base, ...only(first) }))[first];
  const held: Partial<SolveParams> = first === 'ergo' ? { minErgonomics: top - 1e-9 } : first === 'recoil' ? { maxRecoilV: top + 1e-9 } : { maxPrice: top + 1e-6 };
  return { [first]: top, [second]: (await valuesOf({ ...base, ...only(second), ...held }))[second] };
}

for (const name of ['M4A1', 'HK 416A5', 'MPX', 'AK-105', 'AK-545', 'UZI PRO SMG']) {
  test(`pinned ${name}: every endpoint of all three curves is the best build on both displayed axes`, { skip, timeout: 300_000 }, async () => {
    const weaponId = guns.find(g => g.shortName === name)?.id;
    assert.ok(weaponId);
    const base: SolveParams = {
      weaponId, itemLookup: lookup, compatibilityMap: buildCompatibilityMap(weaponId, lookup), physicalOptions: { isAmmo: id => !Object.hasOwn(lookup, id) },
      fleaAvailable: true, barterAvailable: false, playerLevel: 60, traderLevels: { prapor: 4, skier: 4, peacekeeper: 4, mechanic: 4, jaeger: 4, ref: 4 },
      preciseMode: true,
    };
    for (const ignore of ['price', 'recoil', 'ergo'] as const) {
      const request = exploreRunRequest(base, ignore);
      const { targets } = buildSweepSchedule(request);
      for (const [i, [first, second]] of ENDPOINTS[ignore].entries()) {
        const got = await valuesOf(paramsOfTarget(request, targets[i]));
        const best = await bestInOrder(base, first, second);
        for (const axis of [first, second]) {
          assert.ok(Math.abs(got[axis] - (best[axis] as number)) < (axis === 'price' ? 0.5 : 1e-6), `${ignore} ignored, best ${first}: ${axis} is ${got[axis]}, the best is ${best[axis]}`);
        }
      }
    }
  });
}
