/**
 * Which requests the frontier DP may answer (ADR 0014, gate 1): a whitelist with one row per field of `SolveParams`. The compiler demands a row for a new
 * field, and a field this table does not know refuses at run time. A refusal is not an error: the request goes to the Precise MILP unchanged.
 */
import type { SolveParams } from '../../types';
import { objectiveWeights } from '../../trueErgo';

/**
 * What a field changes:
 *  - `data`: the loaded data, compared by identity;
 *  - `domain`: which builds are legal, or what they cost, so another value needs another frontier;
 *  - `cost`: the weights of the cost coordinate, likewise;
 *  - `scan`: read from finished labels only, so one frontier serves every value;
 *  - `option`: the clock, the routing and the options of the other solvers.
 */
type Role = 'data' | 'domain' | 'cost' | 'scan' | 'option';
interface Row { readonly role: Role; refuse?(value: unknown): string | null }

const only = (role: Role): Row => ({ role });
const unset = (role: Role, what: string): Row => ({ role, refuse: v => (v == null || v === false ? null : what) });
const number = (role: Role, what: string, ok: (x: number) => boolean = () => true): Row =>
  ({ role, refuse: v => (v == null || (typeof v === 'number' && Number.isFinite(v) && ok(v)) ? null : what) });

const FIELDS: Record<keyof SolveParams, Row> = {
  weaponId: only('domain'),
  itemLookup: only('data'),
  compatibilityMap: only('option'),
  physicalOptions: only('data'),
  ergoWeight: number('scan', 'ergonomics weight'),
  recoilWeight: number('cost', 'recoil weight'),
  priceWeight: number('cost', 'price weight'),
  useTchebycheff: unset('domain', 'Sweet Spot'),
  idealPoint: unset('domain', 'Sweet Spot'),
  useTrueErgo: only('scan'),
  equipErgoModifier: number('scan', 'positive gear modifier', b => b <= 0),
  preventOverswing: only('scan'),
  loadedRound: only('domain'),
  minTed: number('scan', 'TED floor'),
  minErgonomics: number('scan', 'minimum ergonomics'),
  maxWeight: number('scan', 'weight cap'),
  maxRecoilV: number('scan', 'vertical recoil cap'),
  maxRecoilSum: number('scan', 'recoil sum cap'),
  maxPrice: unset('domain', 'price cap'),
  maxMOA: unset('domain', 'MOA cap'),
  minMagCapacity: number('domain', 'magazine minimum'),
  minSightingRange: number('domain', 'sighting minimum'),
  includeItems: only('domain'),
  includeCategories: only('domain'),
  excludeItems: only('domain'),
  excludeCategories: only('domain'),
  traderLevels: only('domain'),
  fleaAvailable: only('domain'),
  barterAvailable: only('domain'),
  barterExcludeDogtags: only('domain'),
  playerLevel: only('domain'),
  ownedItems: only('domain'),
  tedSweep: only('option'),
  exactSolver: only('option'),
  objectiveTolerance: only('option'),
  maxSpatialNodes: only('option'),
  guard: only('option'),
  timeLimitMs: only('option'),
  preciseMode: only('option'),
  allowRepeatedParts: only('option'),
  precisionRequest: only('option'),
};

/** Null: the frontier DP may try. Otherwise the first reason it may not. */
export function refusalOf(params: SolveParams): string | null {
  for (const [field, value] of Object.entries(params)) {
    if (value === undefined) continue;
    if (!Object.hasOwn(FIELDS, field)) return `unknown field ${field}`;
    const why = FIELDS[field as keyof SolveParams].refuse?.(value) ?? null;
    if (why !== null) return why;
  }
  const { r, p } = objectiveWeights(params);
  if ((params.maxRecoilV != null || params.maxRecoilSum != null) && (p > 0 || r <= 0)) return 'recoil cap with a cost that is not recoil alone';
  return null;
}

const keyOf = (params: SolveParams, role: Role): string =>
  JSON.stringify((Object.keys(FIELDS) as (keyof SolveParams)[]).filter(field => FIELDS[field].role === role).sort().map(field => params[field] ?? null));

/** Requests with equal keys and the same data share a prepared domain (`domain`) and its frontiers (`cost`). */
export const domainKey = (params: SolveParams): string => keyOf(params, 'domain');
export const costKey = (params: SolveParams): string => { const { r, p } = objectiveWeights(params); return `${r}|${p}`; };
