// The pinned guns of the frontier DP tests (ADR 0014, decision 4): the capture `benchmarks/snapshot.json`, which is not in the repository.
//
// Differential helper: may import production code (reference/independenceScan.ts); no non-differential file may import this one.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { buildCompatibilityMap } from '../../src/solver/compatibilityMap';
import type { SolveParams } from '../../src/solver/types';

const CAPTURE = new URL('../../benchmarks/snapshot.json', import.meta.url);
const CAPTURE_SHA256 = '219443b449f732f3702cd9a706e82646dfe0c2d0741900700d0d10cbd33b235c';
export const hasCapture = existsSync(CAPTURE);

/** `dataService.ts` needs the DOM library's types, which this project does not have. */
const DATA_SERVICE = '../../src/solver/dataService.ts';

/** The request of a named gun as Explore sends it: maxed traders, the flea market, and the ignored weight 1e-8. */
export async function pinnedRequests(): Promise<(name: string, over?: Partial<SolveParams>) => SolveParams> {
  const { buildItemLookup } = (await import(DATA_SERVICE)) as { buildItemLookup(guns: unknown[], mods: unknown[]): SolveParams['itemLookup'] };
  const bytes = readFileSync(CAPTURE);
  if (createHash('sha256').update(bytes).digest('hex') !== CAPTURE_SHA256) throw new Error('benchmarks/snapshot.json is not the pinned capture');
  const { guns, mods } = JSON.parse(bytes.toString('utf8')) as { guns: { id: string; shortName: string }[]; mods: unknown[] };
  const itemLookup = buildItemLookup(guns, mods), physicalOptions = { isAmmo: (id: string) => !Object.hasOwn(itemLookup, id) };
  return (name, over = {}) => {
    const gun = guns.find(g => g.shortName === name);
    if (gun === undefined) throw new Error(`no gun ${name} in the capture`);
    return {
      weaponId: gun.id, itemLookup, compatibilityMap: buildCompatibilityMap(gun.id, itemLookup), physicalOptions, preciseMode: true,
      fleaAvailable: true, barterAvailable: false, playerLevel: 60, ergoWeight: 0.01, recoilWeight: 1, priceWeight: 1e-8, ...over,
    };
  };
}
