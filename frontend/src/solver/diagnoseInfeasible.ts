/**
 * Which single change to the request gives a build, asked only after a request came back with none (`WorkerOperation` 'diagnose').
 *
 * Every limit of the request is relaxed alone, the others kept, and only a change that a validated build proves is reported. Numbers are measured: the
 * value is the one closest to the player's own that a build reaches, rounded away from it so that the build still fits. The Fast model answers, so an
 * emptiness here is not a proof; it only means that nothing is suggested.
 *
 * Each solve gets at most {@link DIAGNOSIS_SOLVE_LIMIT_MS}: a native solve cannot be interrupted, and a cancel that waits for longer than the client's
 * escalation delay (`api/workerChannel.ts`) costs the worker and its loaded data.
 */

import { itemDetails, presetDetail } from './buildDetails.ts';
import { outwardSafeCeil } from './physical/display.ts';
import { ratFromString, ratRoundDown, ratRoundUp } from './physical/rational.ts';
import { solveFast } from './physical/solveFast.ts';
import type { FastResult } from './physical/solveFast.ts';
import type { PhysicalBuild, PhysicalBuildStats } from './physical/validate.ts';
import { leastCapacity } from './loadedGun.ts';
import { withDeadline } from './requestGuard.ts';
import { guardStop } from './runtimeGuard.ts';
import type { RuntimeGuard } from './runtimeGuard.ts';
import { keyEntries } from './domainFields.ts';
import { legalOfferIndexes, resolveMarket } from './physical/acquisition.ts';
import type { DiagnosisLimits, InfeasibleDiagnosis, ModStats, Relaxation, SolveParams } from './types.ts';

export const DIAGNOSIS_SOLVE_LIMIT_MS = 1_500;
const MAX_TRADER_LEVEL = 4;
const MAX_PLAYER_LEVEL = 79;
const PRICE_STEP = 1_000;
const SHOWN_DECIMAL_STEP = 0.01;

interface Found { build: PhysicalBuild; stats: PhysicalBuildStats }

type Change = Partial<SolveParams>;

/** A build of the request with `change` applied, or `null` when none was found. */
type Try = (change: Change) => Promise<Found | null>;

/** The diagnosis was cancelled or ran out of time. Asked only while there is more to solve. */
type Stopped = () => boolean;

interface Probe {
  binds(p: SolveParams): boolean;
  relax(p: SolveParams, attempt: Try, stopped: Stopped): Promise<Relaxation | null>;
}

const CHEAPEST: Change = { priceWeight: 1 };

/**
 * `candidates` go from the closest to the player's own setting to the loosest, so a build under one of them is also a build under every later one.
 * Returns the first that has a build, or the closest one known to have a build when stopped.
 */
async function closest<T>(
  candidates: readonly T[], attempt: (candidate: T) => Promise<Found | null>, stopped: Stopped,
): Promise<{ candidate: T; found: Found } | null> {
  let hi = candidates.length - 1;
  let found = hi < 0 ? null : await attempt(candidates[hi]);
  if (found === null) return null;
  for (let lo = -1; hi - lo > 1 && !stopped();) {
    const mid = Math.floor((lo + hi) / 2);
    const better = await attempt(candidates[mid]);
    if (better === null) lo = mid;
    else { hi = mid; found = better; }
  }
  return { candidate: candidates[hi], found };
}

/** The least cap that has a build, to two decimals. `asked` is the player's cap, known to have none. */
async function lowestCap(
  asked: number, reached: (found: Found) => number, attempt: (cap: number | null) => Promise<Found | null>, stopped: Stopped,
): Promise<number | null> {
  const loosest = await attempt(null);
  if (loosest === null) return null;
  let hi = reached(loosest);
  for (let lo = asked; hi - lo > SHOWN_DECIMAL_STEP && !stopped();) {
    const mid = lo + (hi - lo) / 2;
    const better = await attempt(mid);
    if (better === null) lo = mid;
    else hi = reached(better);
  }
  const cap = outwardSafeCeil(hi, 2);
  return cap !== null && cap > asked ? cap : null;
}

const above = (from: number, to: number): number[] => Array.from({ length: Math.max(0, to - from) }, (_, i) => from + 1 + i);

function lowerMinimums(p: SolveParams, asked: number, statOf: (stats: ModStats) => number, least = 0): number[] {
  const values = Object.keys(p.compatibilityMap.reachable_items).map(id => statOf(p.itemLookup[id].stats as ModStats));
  return [...new Set([...values.filter(v => v >= least && v < asked), least])].sort((a, b) => b - a);
}

function raisedLevels(p: SolveParams, change: Change, { build, stats }: Found): Record<string, number> {
  const params = { ...p, ...change };
  const raised: Record<string, number> = {};
  for (const { source, trader_level: level } of [presetDetail(params, build, stats), ...itemDetails(params, build, stats)]) {
    const trader = source?.replace(/^barter:/, '');
    if (trader === undefined || level === undefined) continue;
    const unlocked = p.traderLevels?.[trader];
    if (unlocked !== undefined && level > Math.max(unlocked, raised[trader] ?? 0)) raised[trader] = level;
  }
  return raised;
}

const traderLevels: Probe = {
  binds: p => Object.values(p.traderLevels ?? {}).some(level => level < MAX_TRADER_LEVEL),
  async relax(p, attempt, stopped) {
    const own = p.traderLevels!;
    const withLevels = (raised: Record<string, number>): Change => ({ ...CHEAPEST, traderLevels: { ...own, ...raised } });
    const atLeast = (level: number): Change => withLevels(Object.fromEntries(Object.entries(own).map(([trader, l]) => [trader, Math.max(l, level)])));
    const best = await closest(above(Math.min(...Object.values(own)), MAX_TRADER_LEVEL), level => attempt(atLeast(level)), stopped);
    if (best === null) return null;
    let levels = raisedLevels(p, atLeast(best.candidate), best.found);
    for (const trader of Object.keys(levels)) {
      if (!(trader in levels) || Object.keys(levels).length === 1) continue;
      if (stopped()) break;
      const others = withLevels(Object.fromEntries(Object.entries(levels).filter(([name]) => name !== trader)));
      const found = await attempt(others);
      if (found !== null) levels = raisedLevels(p, others, found);
    }
    return Object.keys(levels).length === 0 ? null : { kind: 'trader_levels', levels };
  },
};

function unsoldRequired(p: SolveParams): string[] {
  const market = resolveMarket(p);
  return (p.includeItems ?? []).filter(id => {
    const item = p.itemLookup[id];
    if (item?.type !== 'mod' || p.ownedItems?.includes(id)) return false;
    return legalOfferIndexes(item.stats.offers, item.stats.min_level_flea, market).length === 0;
  });
}

const ownedItems: Probe = {
  binds: p => unsoldRequired(p).length > 0,
  async relax(p, attempt) {
    const missing = unsoldRequired(p);
    const change: Change = { ownedItems: [...(p.ownedItems ?? []), ...missing] };
    const found = await attempt(change);
    if (found === null) return null;
    const taken = new Set(itemDetails({ ...p, ...change }, found.build, found.stats).filter(item => item.acquisition?.source === 'owned').map(item => item.id));
    const ids = missing.filter(id => taken.has(id));
    return ids.length === 0 ? null : { kind: 'owned_items', ids };
  },
};

type ValueKind = Extract<Relaxation, { value: number }>['kind'];
type SwitchKind = Exclude<Relaxation['kind'], ValueKind | 'trader_levels' | 'owned_items'>;

const value = (kind: ValueKind, binds: Probe['binds'], measure: (p: SolveParams, attempt: Try, stopped: Stopped) => Promise<number | null>): Probe => ({
  binds,
  relax: async (p, attempt, stopped) => {
    const measured = await measure(p, attempt, stopped);
    return measured === null ? null : { kind, value: measured };
  },
});

const whole = (kind: SwitchKind, binds: Probe['binds'], relaxed: Change): Probe => ({
  binds,
  relax: async (_, attempt) => (await attempt(relaxed) === null ? null : { kind }),
});

/** Every limit a request can set, in the order the answers are found and shown. */
const PROBES: { [K in Relaxation['kind']]: Probe } = {
  max_moa: value('max_moa', p => p.maxMOA != null, (p, attempt, stopped) =>
    lowestCap(p.maxMOA!, f => ratRoundUp(ratFromString(f.stats.exact.moa)), cap => attempt({ maxMOA: cap }), stopped)),
  max_price: value('max_price', p => p.maxPrice != null, async (_, attempt) => {
    const found = await attempt({ ...CHEAPEST, maxPrice: null });
    return found === null ? null : Math.ceil(found.stats.spend / PRICE_STEP) * PRICE_STEP;
  }),
  min_ergonomics: value('min_ergonomics', p => p.minErgonomics != null, async (_, attempt) => {
    const found = await attempt({ ergoWeight: 1, minErgonomics: null });
    return found === null ? null : Math.floor(ratRoundDown(ratFromString(found.stats.exact.ergonomics)));
  }),
  min_mag_capacity: value('min_mag_capacity', p => p.minMagCapacity != null && !(leastCapacity(p) > 0 && p.minMagCapacity <= leastCapacity(p)), async (p, attempt, stopped) =>
    (await closest(lowerMinimums(p, p.minMagCapacity!, s => s.capacity, leastCapacity(p)), v => attempt({ minMagCapacity: v }), stopped))?.candidate ?? null),
  max_weight: value('max_weight', p => p.maxWeight != null, (p, attempt, stopped) =>
    lowestCap(p.maxWeight!, f => ratRoundUp(ratFromString(f.stats.exact.weight)), cap => attempt({ maxWeight: cap }), stopped)),
  min_sighting_range: value('min_sighting_range', p => p.minSightingRange != null, async (p, attempt, stopped) =>
    (await closest(lowerMinimums(p, p.minSightingRange!, s => s.sighting_range), v => attempt({ minSightingRange: v }), stopped))?.candidate ?? null),
  loaded_round: whole('loaded_round', p => p.loadedRound != null, { loadedRound: null }),
  prevent_overswing: whole('prevent_overswing', p => p.preventOverswing === true, { preventOverswing: false }),
  owned_items: ownedItems,
  include_items: whole('include_items', p => (p.includeItems?.length ?? 0) > 0, { includeItems: null }),
  include_categories: whole('include_categories', p => (p.includeCategories?.length ?? 0) > 0, { includeCategories: null }),
  exclude_items: whole('exclude_items', p => (p.excludeItems?.length ?? 0) > 0, { excludeItems: null }),
  exclude_categories: whole('exclude_categories', p => (p.excludeCategories?.length ?? 0) > 0, { excludeCategories: null }),
  flea_available: whole('flea_available', p => p.fleaAvailable === false, { fleaAvailable: true }),
  trader_levels: traderLevels,
  barter_available: whole('barter_available', p => p.barterAvailable !== true, { barterAvailable: true }),
  barter_exclude_dogtags: whole('barter_exclude_dogtags', p => p.barterAvailable === true && p.barterExcludeDogtags === true, { barterExcludeDogtags: false }),
  player_level: value('player_level', p => p.fleaAvailable !== false && p.playerLevel != null, async (p, attempt, stopped) =>
    (await closest(above(p.playerLevel!, MAX_PLAYER_LEVEL), level => attempt({ playerLevel: level }), stopped))?.candidate ?? null),
};

const KINDS_OF: Record<Exclude<DiagnosisLimits, 'all'>, ReadonlySet<string>> = {
  acquisition: new Set([...Object.keys(keyEntries({ weapon_id: '' }, 'acquisition')), 'owned_items']),
  ownership: new Set(['owned_items']),
};

const probesOf = (limits: DiagnosisLimits): Probe[] =>
  Object.entries(PROBES).filter(([kind]) => limits === 'all' || KINDS_OF[limits].has(kind)).map(([, probe]) => probe);

export interface DiagnosisDeps {
  limits?: DiagnosisLimits;
  /** The unloaded data and the asked minimum capacity, for the probe that drops `loadedRound`. */
  emptyGun?: Pick<SolveParams, 'itemLookup' | 'compatibilityMap' | 'minMagCapacity'>;
  solve?: (params: SolveParams, guard: RuntimeGuard) => Promise<Pick<FastResult, 'kind'> & { best?: Found }>;
  publishSnapshot?: (snapshot: InfeasibleDiagnosis) => void;
}

const solveOnce: NonNullable<DiagnosisDeps['solve']> = (params, guard) => solveFast({ params, guard });

/** `request` is the domain of a request that has no build. Its objective is not read. */
export async function diagnoseInfeasible(request: SolveParams, guard: RuntimeGuard, deps: DiagnosisDeps = {}): Promise<InfeasibleDiagnosis> {
  const solve = deps.solve ?? solveOnce;
  const base: SolveParams = {
    ...request, ergoWeight: 0, recoilWeight: 0, priceWeight: 0, useTrueErgo: false, useTchebycheff: false, idealPoint: undefined, guard: undefined, timeLimitMs: undefined,
  };
  let complete = true;
  const stopped: Stopped = () => {
    if (guardStop(guard) === null) return false;
    complete = false;
    return true;
  };
  const attempt: Try = async change => {
    // A macrotask, so that a cancel posted during the last solve is seen before the next one starts.
    await guard.yieldMacrotask();
    if (stopped()) return null;
    const result = await solve({ ...base, ...change, ...(change.loadedRound === null ? deps.emptyGun : {}) }, withDeadline(guard, guard.now() + DIAGNOSIS_SOLVE_LIMIT_MS));
    if (result.kind === 'incomplete') complete = false;
    return result.best ?? null;
  };
  const relaxations: Relaxation[] = [];
  for (const probe of probesOf(deps.limits ?? 'all')) {
    if (!probe.binds(base)) continue;
    if (stopped()) break;
    const relaxation = await probe.relax(base, attempt, stopped);
    if (relaxation === null) continue;
    relaxations.push(relaxation);
    deps.publishSnapshot?.({ relaxations: [...relaxations], complete: false });
  }
  return { relaxations, complete };
}
