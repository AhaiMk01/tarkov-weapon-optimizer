/**
 * The worker runtime: request dispatch, the request epoch guard, validation, caches (Phase 2.7a, ADR 0013 sections 4D and 6).
 *
 * `solver.worker.ts` is a thin shell over {@link createWorkerRuntime}; everything testable lives here, with its collaborators injected.
 *
 * One request, one epoch (ADR 0013 section 4D):
 *  - the client stamps ONE absolute epoch deadline when the call enters (`payload.deadline`), so time spent queued counts. A request that is
 *    dispatched after its deadline stops before any preparation and returns its operation envelope with `Queue timeout before dispatch`;
 *  - `cancel` messages bypass the serial dispatch chain: `receive` sets the target request flag at once, and the running operation observes
 *    it at its next guard check, which follows a macrotask yield (a microtask await never lets the worker dispatch a message). A request
 *    cancelled before it was dispatched returns its envelope with `Cancelled by user`;
 *  - `owned_items` is validated and snapshotted FIRST (before hashing, caching, data loading or any model work); an invalid stash returns the
 *    operation null envelope with `Invalid owned_items format` even when the request also expired in the queue;
 *  - the validated multiset (duplicates kept) and the full acquisition and feasibility domain are forwarded to every solve of the request:
 *    Optimize (and the Gunsmith optimize call, which is the same message), every Explore step and every floor trial;
 *  - metadata operations (`loadData`, `getInfo`, `getWeaponMods`, `getGunsmithTasks`, `getStatus`, `clearCache`) take no stash and no deadline.
 *
 * Caches. The loaded data of a language and game mode carries its compatibility maps and endpoint (payoff table) cache; all
 * of it is tied to the IDENTITY of the loaded state, so a reload, a replacement or a cache clear discards it even when the names match. The
 * endpoint cache admits only qualified Precise MOA-independent certified tables (`endpointCache.ts`).
 *
 * A native failure is a typed `SolverError` envelope with the completion metadata captured before the failure (`runtimeErrors.ts`).
 *
 * Explore and the MOA floor. Behind the queue-expiry, cancel and invalid-stock envelopes the handlers run Phase 2.7b's drivers: Explore builds the
 * request and a FRESH schedule (`exploreRunRequest`, `buildSweepSchedule`) and runs `runExplore` with a step optimizer that forces the validated stash
 * and the request guard onto every solve; the floor runs `runMoaFloor` on the normalized domain minus the MOA cap. A typed native failure during a
 * floor query rethrows the same `SolverError` with the retained floor state on its completion metadata, after publishing that state as a snapshot.
 * `deps.runExplore` / `deps.runMoaFloor` replace the drivers in tests ({@link ExploreRunInput} / {@link FloorRunInput}).
 */

import type { ExploreRequest, ExploreResponse, MOAFloorRequest, MOAFloorResponse, OptimizeRequest, OptimizeResponse } from '../api/client.ts';
import { buildCompatibilityMap } from './compatibilityMap.ts';
import { leastCapacity, loadGun, roundsFor } from './loadedGun.ts';
import { clearLoadedState, ensureDataLoaded, loadGunsmithTasks } from './dataService.ts';
import type { GunsmithTaskList, LoadedState } from './dataService.ts';
import { diagnoseInfeasible } from './diagnoseInfeasible.ts';
import { domainOf } from './domainFields.ts';
import { EndpointCache } from './endpointCache.ts';
import { runExplore as sweepExplore } from './exploreSweep.ts';
import { fireModesOf } from './fireMode.ts';
import { runMoaFloor as searchMoaFloor } from './moaFloor.ts';
import type { MoaFloorDeps } from './moaFloor.ts';
import { exploreEnvelope, floorEnvelope, optimizeEnvelope } from './operationEnvelopes.ts';
import type { PreModelStop } from './operationEnvelopes.ts';
import { buildSweepSchedule, exploreRunRequest, sweepKinds } from './paretoExplorer.ts';
import { FrontierAttempt, FrontierUnavailable } from './physical/frontier/attempt.ts';
import { refusalOf } from './physical/frontier/eligibility.ts';
import { inspectOwnedItems } from './physical/ownedItems.ts';
import { resolveFastTolerance } from './physical/solveFast.ts';
import { DEFAULT_MAX_SPATIAL_NODES, resolvePreciseTolerance } from './physical/solvePrecise.ts';
import { MOA_K } from './physical/specialize.ts';
import { normalizePrecisionRequest, resolveExplorePreciseFlag, resolvePreciseFlag } from './precisionMode.ts';
import { expandIncludeItemsWithDeps } from './requiredItemDeps.ts';
import { epochNow } from './requestGuard.ts';
import { computeIdealPointCacheKey } from './reuseKey.ts';
import { serializeWorkerError } from './runtimeErrors.ts';
import { guardStop, yieldMacrotask as realYieldMacrotask } from './runtimeGuard.ts';
import type { RuntimeGuard } from './runtimeGuard.ts';
import { PRECISE_PAYOFF_TOLERANCE, SOLVER_CAPABILITIES, solveRequest } from './solver.ts';
import type { SolveReport } from './solver.ts';
import type { CompatibilityMap, FrontierFallback, InfeasibleDiagnosis, ItemLookup, ModStats, PrecisionRequest, SolveParams } from './types.ts';
import {
  DEFAULT_EXPLORE_TIME_LIMIT_MS, DEFAULT_FLOOR_TIME_LIMIT_MS, DEFAULT_OPTIMIZE_TIME_LIMIT_MS, DIAGNOSIS_TIME_LIMIT_MS, resolveTimeLimit,
} from './workerProtocol.ts';
import type { WorkerInMessage, WorkerOutMessage, WorkerRequestMessage } from './workerProtocol.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type RawItem = Record<string, any>;

type GunData = Pick<SolveParams, 'itemLookup' | 'compatibilityMap'>;

/** Each entry holds a copy of the lookup, so only the most recently used ones are kept. */
const MAX_LOADED_GUNS = 4;

/** The loaded data of one language and game mode, with every cache derived from it. Replaced as a whole when the loaded state is. */
interface LoadedData {
  /** The state this was derived from: a different state object means a reload or a replacement, and discards everything below. */
  source: LoadedState;
  guns: RawItem[];
  mods: RawItem[];
  itemLookup: ItemLookup;
  compatMaps: Record<string, CompatibilityMap>;
  loadedGuns: Map<string, GunData>;
  endpoints: EndpointCache;
}

// ---------------------------------------------------------------------------------------------
// The seams of Explore and the floor (the default drivers are Phase 2.7b's runExplore and runMoaFloor)
// ---------------------------------------------------------------------------------------------

/** Everything an Explore driver needs of a validated, in-time request. */
export interface ExploreRunInput {
  /** The request with `owned_items` replaced by the validated snapshot. */
  request: ExploreRequest;
  ownedItems: readonly string[];
  guard: RuntimeGuard;
  precisionRequest: PrecisionRequest;
  /** The resolved model of the sweep: Precise (true) or Fast (false). */
  usePrecise: boolean;
  /**
   * The common domain of every step: lookup, compatibility map, acquisition, the stash, the hard constraints and the resolved
   * model. No weights and no objective-specific fields; a step adds its own.
   */
  baseParams: SolveParams;
  /** One step: the full response of an Optimize solve, with the validated stash and the request guard forwarded (whatever `params` carries). */
  optimize(params: SolveParams, guard: RuntimeGuard): Promise<OptimizeResponse>;
  /** Publish a verified partial result; the client keeps the last one on a hard termination. */
  publishSnapshot(snapshot: unknown): void;
}

/** Everything a MOA floor driver needs of a validated, in-time request. */
export interface FloorRunInput {
  request: MOAFloorRequest;
  ownedItems: readonly string[];
  guard: RuntimeGuard;
  /**
   * The normalized domain of every query except the MOA cap (the floor sets the cap, the constant-zero objective and the Precise model itself):
   * the same shape as {@link ExploreRunInput.baseParams}, with the validated stash.
   */
  baseParams: SolveParams;
  publishSnapshot(snapshot: unknown): void;
}

export interface WorkerDeps {
  /** Send a message to the client. */
  post(message: WorkerOutMessage): void;
  /** Epoch milliseconds: the clock of every request epoch. */
  now?: () => number;
  /** A macrotask yield. */
  yieldMacrotask?: () => Promise<void>;
  loadData?: (lang: string, gameMode: string) => Promise<LoadedState>;
  /** Forget the loaded states so the next load rebuilds them (the `clearCache` operation). */
  clearLoadedData?: () => void;
  /** One Optimize solve; returns the response and the payoff table when this call computed it. */
  solve?: (params: SolveParams) => Promise<SolveReport>;
  /** The Gunsmith task list of a language and game mode. */
  fetchTasks?: (lang: string, gameMode: string) => Promise<GunsmithTaskList>;
  /** Replaces the Explore driver (tests). Default: {@link driveExplore}. */
  runExplore?: (input: ExploreRunInput) => Promise<ExploreResponse>;
  /** Replaces the floor driver (tests). Default: {@link driveMoaFloor}. */
  runMoaFloor?: (input: FloorRunInput) => Promise<MOAFloorResponse>;
  /** The collaborators of the default floor driver (tests inject the per-query function or the native solve). */
  floorDeps?: Omit<MoaFloorDeps, 'publishSnapshot'>;
}

export interface WorkerRuntime {
  /** Hand one client message to the worker. Cancels act at once; everything else joins the serial dispatch chain. */
  receive(message: WorkerInMessage): void;
  /** Resolves when every message received so far has been handled. */
  idle(): Promise<void>;
}

export function createWorkerRuntime(deps: WorkerDeps): WorkerRuntime {
  const now = deps.now ?? epochNow;
  const yieldMacrotask = deps.yieldMacrotask ?? realYieldMacrotask;
  const loadData = deps.loadData ?? ensureDataLoaded;
  const clearLoadedData = deps.clearLoadedData ?? clearLoadedState;
  const solveOnce = deps.solve ?? solveRequest;
  const fetchTasks = deps.fetchTasks ?? loadGunsmithTasks;
  const runExplore = deps.runExplore ?? driveExplore;
  const runMoaFloor = deps.runMoaFloor ?? ((input: FloorRunInput) => driveMoaFloor(input, deps.floorDeps));

  const dataCache = new Map<string, LoadedData>();

  /** A request the runtime knows of: queued or running. */
  interface Entry { cancelled: boolean; arrivedAt: number }
  const entries = new Map<number, Entry>();

  /** Serialize all handler work so the native solver is never used concurrently. Cancel messages do NOT go through it. */
  let dispatchChain: Promise<void> = Promise.resolve();

  async function getOrLoadData(lang: string, gameMode: string): Promise<LoadedData> {
    const state = await loadData(lang, gameMode);
    const key = `${lang}:${gameMode}`;
    const cached = dataCache.get(key);
    if (cached !== undefined && cached.source === state) return cached;
    // First load, a reload after expiry, a replacement or a cache clear: a new identity, so nothing derived from the old data survives.
    const loaded: LoadedData = {
      source: state,
      guns: state.guns,
      mods: state.mods,
      itemLookup: state.itemLookup,
      compatMaps: {},
      loadedGuns: new Map(),
      endpoints: new EndpointCache(),
    };
    dataCache.set(key, loaded);
    return loaded;
  }

  function getCompatMap(data: LoadedData, weaponId: string): CompatibilityMap {
    if (!data.compatMaps[weaponId]) data.compatMaps[weaponId] = buildCompatibilityMap(weaponId, data.itemLookup);
    return data.compatMaps[weaponId];
  }

  function gunDataOf(data: LoadedData, req: Pick<OptimizeRequest, 'weapon_id' | 'loaded_round'>): GunData {
    const { weapon_id: weaponId, loaded_round: roundId } = req;
    if (roundId == null) return { itemLookup: data.itemLookup, compatibilityMap: getCompatMap(data, weaponId) };
    const key = `${weaponId}|${roundId}`;
    let gun = data.loadedGuns.get(key);
    if (gun === undefined) {
      const itemLookup = loadGun(data.itemLookup, weaponId, roundId);
      gun = { itemLookup, compatibilityMap: buildCompatibilityMap(weaponId, itemLookup) };
    }
    data.loadedGuns.delete(key);
    data.loadedGuns.set(key, gun);
    if (data.loadedGuns.size > MAX_LOADED_GUNS) data.loadedGuns.delete(data.loadedGuns.keys().next().value!);
    return gun;
  }

  /** The guard of one request: the client-stamped epoch deadline (or one derived from the arrival time), this request cancel flag, this clock. */
  function guardOf(message: WorkerRequestMessage, entry: Entry, defaultLimitMs: number, requestedLimit: unknown): RuntimeGuard {
    const stamped = message.payload.deadline;
    const deadline = typeof stamped === 'number' && Number.isFinite(stamped) ? stamped : entry.arrivedAt + resolveTimeLimit(requestedLimit, defaultLimitMs);
    return { deadline, now, cancelled: () => entry.cancelled, yieldMacrotask };
  }

  /** The stop of a request at the moment it is dispatched: cancelled while queued, or expired while queued. `null` to go on. */
  function dispatchStop(guard: RuntimeGuard): Exclude<PreModelStop, 'invalid_owned_items'> | null {
    const stop = guardStop(guard);
    return stop === 'cancelled' ? 'cancelled' : stop === 'deadline' ? 'queue_timeout' : null;
  }

  function post(type: WorkerOutMessage['type'], id: number, payload: unknown): void {
    deps.post({ type, id, payload });
  }

  /** The common domain of a request (`domainFields.ts`), without weights or objective. The stash is the validated snapshot. */
  function domainParams(
    req: OptimizeRequest | MOAFloorRequest, data: LoadedData, owned: readonly string[], guard: RuntimeGuard,
    precisionRequest: PrecisionRequest, usePrecise: boolean,
  ): SolveParams {
    const gun = gunDataOf(data, req);
    const least = leastCapacity(gun);
    return {
      ...domainOf(req),
      ...gun,
      ...(least === 0 ? {} : { minMagCapacity: Math.max(least, req.min_mag_capacity ?? 0) }),
      ownedItems: owned,
      precisionRequest,
      preciseMode: usePrecise,
      guard,
    };
  }

  /** One step of an Explore sweep or one floor trial: the validated stash and the request guard are forced onto whatever the driver passes. */
  const stepOptimizer = (owned: readonly string[]) => async (params: SolveParams, guard: RuntimeGuard): Promise<OptimizeResponse> =>
    (await solveOnce({ ...params, ownedItems: owned, guard })).response;

  // -------------------------------------------------------------------------------------------
  // Operations
  // -------------------------------------------------------------------------------------------

  async function runOptimize(message: WorkerRequestMessage, entry: Entry): Promise<void> {
    const { id, payload } = message;
    const lang = payload.lang ?? 'en';
    const gameMode = payload.gameMode ?? 'regular';
    const req = payload.request as OptimizeRequest;
    const startedAt = now();
    const guard = guardOf(message, entry, DEFAULT_OPTIMIZE_TIME_LIMIT_MS, req.time_limit_ms);
    const precisionRequest = normalizePrecisionRequest(req.precise_mode);
    const moaDependent = req.max_moa != null;
    // The tolerance a pre-model stop reports: the Fast one for a Fast request (a TED request gets its Fast TED default), the Precise one for Precise
    // and for Auto, still unresolved here.
    const asked = {
      useTrueErgo: req.use_true_ergo, preventOverswing: req.prevent_overswing, useTchebycheff: req.use_tchebycheff,
      ergoWeight: req.ergo_weight, recoilWeight: req.recoil_weight, priceWeight: req.price_weight,
    };
    const tolerance = precisionRequest === 'fast' ? resolveFastTolerance(asked).tolerance : resolvePreciseTolerance(asked);
    const envelope = (stop: PreModelStop): void => post('result', id, optimizeEnvelope(stop, { precisionRequest, moaDependent, tolerance, elapsedMs: now() - entry.arrivedAt }));

    // 1. The stash, before hashing, caching, loading or any model work.
    const owned = inspectOwnedItems(req.owned_items);
    if (!owned.ok) return envelope('invalid_owned_items');
    // 2. Queue expiry or a cancel while queued: stop before any preparation.
    const stop = dispatchStop(guard);
    if (stop !== null) return envelope(stop);

    const data = await getOrLoadData(lang, gameMode);
    const compatMap = getCompatMap(data, req.weapon_id);
    const usePrecise = resolvePreciseFlag(precisionRequest, compatMap, req.use_true_ergo === true || req.prevent_overswing === true);
    const params: SolveParams = {
      ...domainParams(req, data, owned.items, guard, precisionRequest, usePrecise),
      allowRepeatedParts: req.allow_repeated_parts === true,
      ergoWeight: req.ergo_weight ?? 1,
      recoilWeight: req.recoil_weight ?? 1,
      priceWeight: req.price_weight ?? 0,
      useTchebycheff: req.use_tchebycheff ?? false,
    };

    // A cached payoff table skips the three endpoint solves. Only a table that was computed as a qualified Precise MOA-independent result
    // is ever stored (`endpointCache.ts`); a Fast or MOA-dependent request still computes its own table and never stores it.
    let endpointCache: 'hit' | 'miss' | undefined;
    let cacheKey: string | undefined;
    const cacheable = params.useTchebycheff === true && usePrecise && !moaDependent;
    if (params.useTchebycheff === true) {
      endpointCache = 'miss';
      if (cacheable) {
        cacheKey = computeIdealPointCacheKey(lang, gameMode, { ...req, owned_items: [...owned.items] }, {
          precisionResolved: 'precise',
          timeLimitMs: resolveTimeLimit(req.time_limit_ms, DEFAULT_OPTIMIZE_TIME_LIMIT_MS),
          maxSpatialNodes: DEFAULT_MAX_SPATIAL_NODES,
          tolerance: PRECISE_PAYOFF_TOLERANCE,
        });
        const cached = data.endpoints.lookup(cacheKey, PRECISE_PAYOFF_TOLERANCE);
        if (cached !== undefined) {
          params.idealPoint = cached;
          endpointCache = 'hit';
        }
      }
    }

    const report = await solveOnce(params);
    if (cacheKey !== undefined && endpointCache === 'miss' && report.payoff !== null) data.endpoints.admit(cacheKey, report.payoff, PRECISE_PAYOFF_TOLERANCE);
    const result: OptimizeResponse = { ...report.response, solve_time_ms: now() - startedAt };
    if (endpointCache !== undefined) result.endpoint_cache = endpointCache;
    post('result', id, result);
  }

  async function runExploreOperation(message: WorkerRequestMessage, entry: Entry): Promise<void> {
    const { id, payload } = message;
    const lang = payload.lang ?? 'en';
    const gameMode = payload.gameMode ?? 'regular';
    const req = payload.request as ExploreRequest;
    const guard = guardOf(message, entry, DEFAULT_EXPLORE_TIME_LIMIT_MS, req.time_limit_ms);
    const precisionRequest = normalizePrecisionRequest(req.precise_mode);
    const moaDependent = req.max_moa != null;
    const envelope = (stop: PreModelStop): void => post('result', id, exploreEnvelope(stop, { precisionRequest, moaDependent, elapsedMs: now() - entry.arrivedAt }));

    const owned = inspectOwnedItems(req.owned_items);
    if (!owned.ok) return envelope('invalid_owned_items');
    const stop = dispatchStop(guard);
    if (stop !== null) return envelope(stop);

    const data = await getOrLoadData(lang, gameMode);
    const usePrecise = resolveExplorePreciseFlag(precisionRequest);
    const result = await runExplore({
      request: { ...req, owned_items: [...owned.items] },
      ownedItems: owned.items,
      guard,
      precisionRequest,
      usePrecise,
      baseParams: { ...domainParams(req, data, owned.items, guard, precisionRequest, usePrecise), allowRepeatedParts: req.allow_repeated_parts === true },
      optimize: stepOptimizer(owned.items),
      publishSnapshot: snapshot => post('snapshot', id, snapshot),
    });
    post('result', id, result);
  }

  async function runFloorOperation(message: WorkerRequestMessage, entry: Entry): Promise<void> {
    const { id, payload } = message;
    const lang = payload.lang ?? 'en';
    const gameMode = payload.gameMode ?? 'regular';
    const req = payload.request as MOAFloorRequest;
    const guard = guardOf(message, entry, DEFAULT_FLOOR_TIME_LIMIT_MS, req.time_limit_ms);
    const envelope = (stop: PreModelStop): void => post('result', id, floorEnvelope(stop, { elapsedMs: now() - entry.arrivedAt }));

    const owned = inspectOwnedItems(req.owned_items);
    if (!owned.ok) return envelope('invalid_owned_items');
    const stop = dispatchStop(guard);
    if (stop !== null) return envelope(stop);

    const data = await getOrLoadData(lang, gameMode);
    // A floor query resolves Precise (ADR 0013 section 6): the placement model is recorded as requested and resolved Precise.
    const result = await runMoaFloor({
      request: { ...req, owned_items: [...owned.items] },
      ownedItems: owned.items,
      guard,
      baseParams: domainParams(req, data, owned.items, guard, 'precise', true),
      publishSnapshot: snapshot => post('snapshot', id, snapshot),
    });
    post('result', id, result);
  }

  async function runDiagnosis(message: WorkerRequestMessage, entry: Entry): Promise<void> {
    const { id, payload } = message;
    const req = payload.request as OptimizeRequest;
    const guard = guardOf(message, entry, DIAGNOSIS_TIME_LIMIT_MS, undefined);
    const owned = inspectOwnedItems(req.owned_items);
    if (!owned.ok || dispatchStop(guard) !== null) return post('result', id, { relaxations: [], complete: false } satisfies InfeasibleDiagnosis);

    const data = await getOrLoadData(payload.lang ?? 'en', payload.gameMode ?? 'regular');
    const precisionRequest = normalizePrecisionRequest(req.precise_mode);
    const ranPrecise = resolvePreciseFlag(precisionRequest, getCompatMap(data, req.weapon_id), req.use_true_ergo === true || req.prevent_overswing === true);
    const params: SolveParams = {
      ...domainParams(req, data, owned.items, guard, precisionRequest, false),
      // Precise may repeat a part, so a build that repeats one is an answer for it.
      allowRepeatedParts: ranPrecise || req.allow_repeated_parts === true,
    };
    const emptyGun = { ...gunDataOf(data, { weapon_id: req.weapon_id }), minMagCapacity: req.min_mag_capacity ?? null };
    post('result', id, await diagnoseInfeasible(params, guard, { limits: payload.limits, emptyGun, publishSnapshot: snapshot => post('snapshot', id, snapshot) }));
  }

  async function runMetadata(message: WorkerRequestMessage): Promise<void> {
    const { type, id, payload } = message;
    const lang = payload.lang ?? 'en';
    const gameMode = payload.gameMode ?? 'regular';
    switch (type) {
      case 'clearCache': {
        // Discard every derived cache, the endpoint tables included, and make the next load rebuild the lookup (so the physical blueprints
        // memoized on the old lookup object are unreachable too).
        for (const data of dataCache.values()) {
          data.endpoints.clear();
        }
        dataCache.clear();
        clearLoadedData();
        post('result', id, { cleared: true });
        return;
      }
      case 'loadData': {
        await getOrLoadData(lang, gameMode);
        post('dataLoaded', id, null);
        return;
      }
      case 'getInfo': {
        const data = await getOrLoadData(lang, gameMode);
        const gunList = data.guns.map((gun: RawItem) => {
          const props = gun.properties ?? {};
          const defaultPreset = props.defaultPreset ?? {};
          const image =
            defaultPreset.image512pxLink ?? defaultPreset.imageLink ??
            gun.image512pxLink ?? gun.imageLink ?? gun.iconLink ?? null;
          return {
            id: gun.id,
            name: gun.name,
            image,
            icon: defaultPreset.iconLink ?? gun.iconLink ?? image,
            cutout: defaultPreset.baseImageLink ?? gun.baseImageLink ?? undefined,
            // tarkov.dev spells two classes "L M G" and "S A W", in every language.
            category: (gun.bsgCategory?.name ?? 'Unknown').replace(/\b(\w) (?=\w\b)/g, '$1'),
            caliber: (props.caliber ?? '').replace('Caliber', '').trim(),
            fire_modes: fireModesOf(props.fireModes),
            base_moa: (props.centerOfImpact ?? 0) * MOA_K,
            rounds: roundsFor(data.itemLookup, gun.id),
          };
        }).sort((a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name));
        post('result', id, { guns: gunList });
        return;
      }
      case 'getWeaponMods': {
        const weaponId = payload.weaponId as string;
        const data = await getOrLoadData(lang, gameMode);
        const compatMap = getCompatMap(data, weaponId);
        const modList = Object.keys(compatMap.reachable_items)
          .map(mid => {
            const item = data.itemLookup[mid];
            if (!item) return null;
            const itemData = item.data as Record<string, unknown>;
            const st = item.stats as ModStats;
            return {
              id: mid,
              name: itemData.name as string,
              short_name: (itemData.shortName as string | undefined) || undefined,
              category: 'category' in item.stats ? item.stats.category : 'Unknown',
              category_id: 'category_id' in item.stats ? String(item.stats.category_id) : '',
              category_normalized: st.category_normalized ?? '',
              handbook_categories: Array.isArray(st.handbook_categories) ? st.handbook_categories : [],
              category_child_ids: Array.isArray(st.category_child_ids) ? st.category_child_ids : [],
              icon: (itemData.iconLink ?? itemData.imageLink) as string | undefined,
              cutout: (itemData.baseImageLink ?? undefined) as string | undefined,
              capacity: st.capacity ?? 0,
              zoom_min: st.zoom_min,
              zoom_max: st.zoom_max,
              accuracy_modifier: st.accuracy_modifier ?? 0,
              base_moa: (st.center_of_impact ?? 0) * MOA_K,
              offers: st.offers,
              min_level_flea: st.min_level_flea,
            };
          })
          .filter(Boolean)
          .sort((a, b) => (a!.name as string).localeCompare(b!.name as string));
        if (!payload.withCompat) {
          post('result', id, { mods: modList });
          return;
        }
        // Enough of the compatibility graph for the UI to grey out parts that cannot coexist with what the user has already required. Scoped
        // to the reachable set, and only the entries that actually constrain anything.
        const reachable = new Set(Object.keys(compatMap.reachable_items));
        const conflicts: Record<string, string[]> = {};
        for (const mid of reachable) {
          const entryOf = data.itemLookup[mid];
          if (!entryOf || entryOf.type !== 'mod') continue;
          for (const cid of entryOf.conflicting_items) {
            // Some items list themselves; that would block every build.
            if (cid === mid || !reachable.has(cid)) continue;
            // Stored both ways so a lookup never has to scan the other side.
            (conflicts[mid] ??= []).push(cid);
            (conflicts[cid] ??= []).push(mid);
          }
        }
        for (const key of Object.keys(conflicts)) conflicts[key] = [...new Set(conflicts[key])];
        // Slots an item can be INSTALLED IN -- the inverse of slot_items. Not item_to_slots, which lists the slots an item itself provides for
        // further attachments; that is the opposite direction and is empty for every leaf part.
        const slotsByItem: Record<string, string[]> = {};
        for (const [slotId, allowed] of Object.entries(compatMap.slot_items)) {
          for (const iid of allowed) {
            if (!reachable.has(iid)) continue;
            (slotsByItem[iid] ??= []).push(slotId);
          }
        }
        post('result', id, { mods: modList, conflicts, slots_by_item: slotsByItem });
        return;
      }
      case 'getGunsmithTasks': {
        const data = await getOrLoadData(lang, gameMode);
        const { tasks: records, saved } = await fetchTasks(lang, gameMode);
        const categoryIdToName: Record<string, string> = {};
        for (const [, item] of Object.entries(data.itemLookup)) {
          // The names of the item's own category and of every ancestor: a quest may ask for either. A handbook section is no substitute: tactical
          // devices are filed under "Flashlights" too. A category already named has its ancestors named as well.
          for (let node = (item.data as RawItem).bsgCategory; node?.id && node.name && !(node.id in categoryIdToName); node = node.parent) {
            categoryIdToName[node.id] = node.name;
          }
          const catId = 'category_id' in item.stats ? item.stats.category_id : '';
          const catName = 'category' in item.stats ? item.stats.category.split(' > ').at(-1) : '';
          if (catId && catName) categoryIdToName[catId] ??= catName;
        }
        // A gun the item data does not have yet cannot be built, and one such task must not take the whole list down.
        const tasks = records.filter(record => data.itemLookup[record.weapon_id]?.type === 'gun').map(record => {
          const weaponId = record.weapon_id;
          const weaponData = data.itemLookup[weaponId];
          const weaponInfo = weaponData.data as Record<string, unknown>;
          const props = (weaponInfo.properties as Record<string, unknown>) ?? {};
          const defaultPreset = (props.defaultPreset as Record<string, unknown>) ?? {};
          const weaponImage =
            (defaultPreset.image512pxLink ?? defaultPreset.imageLink ??
              weaponInfo.image512pxLink ?? weaponInfo.imageLink ?? weaponInfo.iconLink) as string | null;

          const requiredItemIds = record.required_item_ids;
          const cmap = getCompatMap(data, weaponId);
          const expandedIds = expandIncludeItemsWithDeps(weaponId, cmap, requiredItemIds) ?? requiredItemIds;
          const implicitItemIds = expandedIds.filter((iid: string) => !requiredItemIds.includes(iid));
          const nameOf = (iid: string): string => {
            const entryOf = data.itemLookup[iid];
            return (entryOf?.data as Record<string, unknown>)?.name as string ?? iid;
          };
          const requiredCategoryGroupIds = record.required_category_group_ids;
          // A gun holds one magazine, so "at most N rounds" is the same as leaving out every larger magazine.
          const maxMag = record.constraints.max_mag_capacity;
          const excludedItemIds = maxMag === undefined ? [] : Object.keys(cmap.reachable_items)
            .filter(iid => ((data.itemLookup[iid].stats as ModStats).capacity ?? 0) > maxMag);
          return {
            id: record.id,
            task_name: record.task_name,
            weapon_id: weaponId,
            weapon_name: (weaponInfo.name as string) ?? 'Unknown Weapon',
            weapon_short_name: (weaponInfo.shortName as string | undefined),
            weapon_image: weaponImage,
            constraints: record.constraints,
            unchecked: record.unchecked,
            excluded_item_ids: excludedItemIds,
            required_item_ids: requiredItemIds,
            required_item_names: requiredItemIds.map(nameOf),
            implicit_required_item_ids: implicitItemIds,
            implicit_required_item_names: implicitItemIds.map(nameOf),
            required_category_group_ids: requiredCategoryGroupIds,
            required_category_names: requiredCategoryGroupIds.map((group: string[]) => group.map((catId: string) => categoryIdToName[catId] ?? catId)),
          };
        });
        post('result', id, { tasks, saved });
        return;
      }
      case 'getStatus': {
        // Ensure data is loaded, return the current timestamp, the build revision and the solver capabilities
        await getOrLoadData(lang, gameMode);
        post('result', id, { timestamp: Date.now(), revision: 'unpinned-candidate', capabilities: SOLVER_CAPABILITIES });
        return;
      }
      default:
        post('error', id, `Unknown message type: ${type}`);
    }
  }

  async function dispatch(message: WorkerRequestMessage, entry: Entry): Promise<void> {
    try {
      switch (message.type) {
        case 'optimize': return await runOptimize(message, entry);
        case 'explore': return await runExploreOperation(message, entry);
        case 'computeMOAFloor': return await runFloorOperation(message, entry);
        case 'diagnose': return await runDiagnosis(message, entry);
        default: return await runMetadata(message);
      }
    } catch (error) {
      // A native failure keeps its type, phase and the completion metadata captured before it; anything else is a generic failure.
      post('error', message.id, serializeWorkerError(error));
    }
  }

  return {
    receive(message: WorkerInMessage): void {
      if (message.type === 'cancel') {
        // OUT OF BAND: no waiting behind the running request. The flag is read by the running operation guard after its next macrotask yield.
        const target = entries.get(message.payload.targetId);
        if (target !== undefined) target.cancelled = true;
        return;
      }
      const entry: Entry = { cancelled: false, arrivedAt: now() };
      entries.set(message.id, entry);
      dispatchChain = dispatchChain
        .then(() => dispatch(message, entry))
        .catch(() => {
          // Errors are reported via post inside dispatch; swallow a chain rejection so later requests still run.
        })
        .then(() => { entries.delete(message.id); });
    },
    idle(): Promise<void> {
      return dispatchChain;
    },
  };
}

// ---------------------------------------------------------------------------------------------
// The Explore and floor drivers
// ---------------------------------------------------------------------------------------------

/**
 * Explore: the request, a fresh single-use schedule and the total V/I/U/E classification of `runExplore` (ADR 0013 section 6). After every launched
 * target the verified partial result (an `ExploreSnapshot`) is published, so a hard termination keeps the points found so far (section 4D) and the
 * client can show live progress.
 *
 * One curve, one solver (ADR 0014, decision 2): the frontier DP answers every target, or the MILP answers all of them again. A snapshot is the whole partial
 * curve, so the first one of the second run replaces what the first run showed.
 */
async function driveExplore({ baseParams, request: { ignore, steps }, guard, optimize, publishSnapshot }: ExploreRunInput): Promise<ExploreResponse> {
  /** A schedule keeps a cursor, so each solver gets its own. */
  const sweep = (exactSolver: SolveParams['exactSolver']): Promise<ExploreResponse> => {
    const request = exploreRunRequest({ ...baseParams, exactSolver }, ignore, steps);
    return sweepExplore(request, buildSweepSchedule(request), guard, optimize, snapshot => publishSnapshot(snapshot));
  };
  if (baseParams.preciseMode !== true) return sweep(undefined);
  const refusal = sweepKinds(exploreRunRequest(baseParams, ignore, steps)).map(refusalOf).find(why => why !== null);
  if (refusal !== undefined) return sweep({ kind: 'milp', fallback: { cause: 'refused', detail: refusal } });
  const attempt = new FrontierAttempt(guard);
  let fallback: FrontierFallback;
  try {
    return await sweep(attempt);
  } catch (error) {
    if (!(error instanceof FrontierUnavailable)) throw error;
    fallback = error.fallback;
  } finally {
    attempt.release();
  }
  return sweep({ kind: 'milp', fallback });
}

/**
 * The MOA floor: lower-bracket discovery, then qualified Precise bisection (`runMoaFloor`). The request is the normalized domain minus the cap with
 * the validated stash; a typed native failure publishes the retained floor state through `publishSnapshot` and is rethrown as the same error.
 */
function driveMoaFloor(input: FloorRunInput, floorDeps: WorkerDeps['floorDeps']): Promise<MOAFloorResponse> {
  return searchMoaFloor({ ...input.baseParams, asked: domainOf(input.request) }, input.guard, { ...floorDeps, publishSnapshot: snapshot => input.publishSnapshot(snapshot) });
}
