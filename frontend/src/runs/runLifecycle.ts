/**
 * How a request runs and what the UI is told about it: the sequence every solve shares (take the controller, busy, let the MOA floor settle, call
 * the API, announce, classify a failure, release the controller) for Optimize and Gunsmith, the per-weapon Explore loop, and the MOA floor's
 * debounce, sequence guard and retry. A request that has no build is then diagnosed in the background (`diagnosis` in the state): Optimize about every
 * limit it set, Gunsmith about the acquisition limits only (the task's own requirements are not the player's to change), Explore about parts the
 * player may own (its other suggestions are plain switches).
 * State is `runState.ts`; this module only moves it between phases.
 *
 * Nothing here reaches for React, the worker or the DOM: the API client, the request controllers, the toast, the log and the clock are passed in
 * (the same stance as `solver/workerRuntime.ts`), so `tests/runs/` drives whole runs with fakes. The component builds each request (it owns the
 * controls the request reads) and hands it over as a thunk, evaluated where the sequence needs it.
 */

import type { DiagnosisLimits, ExploreRequest, GameMode, GunsmithTask, InfeasibleDiagnosis, MOAFloorRequest, OptimizeRequest, OptimizeResponse, computeMOAFloor, diagnose, explore, optimize } from '../api/client';
import { classifyFailure } from '../components/common/failureView';
import { retainedFloorOf, floorViewOf } from '../components/common/floorView';
import { authorityOf, hasNoBuildUnderLimits, reasonViewOf, resultViewOf, toastOf } from '../components/common/resultView';
import { asExploreSnapshot, exploreToastOf, retainedExploreOf } from '../components/explore/exploreView';
import type { ExploreWeaponRun } from '../components/explore/exploreView';
import { hasNoBuildsUnderLimits } from '../components/explore/exploreLimits';
import { keyEntries } from '../solver/domainFields';
import { canonicalizeOwnedItems } from '../solver/reuseKey';
import { CancellationError } from '../solver/runtimeErrors';
import { askedKeyOf } from './askedKey';
import { idleRuns, reduceExplore, reduceFloor, reduceRun } from './runState';
import type { Answer, DiagnosedKind, DiagnosisState, ExploreEvent, ExploreTradeoff, FloorEvent, RunEvent, RunsState, SingleKind } from './runState';

export interface Toast {
  type: 'success' | 'info' | 'warning' | 'error';
  /** i18n key of the message. */
  key: string;
  params?: Record<string, string | number>;
  /** The tab whose own result already says this. */
  shownIn?: SingleKind | 'explore';
}

/** One cancellable request at a time (`components/common/useRequestController.ts` is the React implementation). */
export interface RunController {
  begin(): AbortController;
  end(controller: AbortController): void;
  cancel(): void;
}

export interface RunLifecycleDeps {
  api: { optimize: typeof optimize; explore: typeof explore; computeMOAFloor: typeof computeMOAFloor; diagnose: typeof diagnose };
  controllers: { optimize: RunController; explore: RunController; gunsmith: RunController; floor: RunController };
  announce(toast: Toast): void;
  logError(message: string, error: unknown): void;
  /** Runs `fn` after `ms` milliseconds; the returned function cancels it. */
  setTimer(fn: () => void, ms: number): () => void;
}

/** A change of the MOA floor's inputs waits this long before it is asked, so dragging a slider does not start a solve per tick. */
export const FLOOR_DEBOUNCE_MS = 400;

/** What differs between the two single-request runs: the failure toast and the log line. */
const SINGLE = {
  optimize: { failedKey: 'toast.optimize_failed', failedLog: 'Optimization failed' },
  gunsmith: { failedKey: 'toast.gunsmith_failed', failedLog: 'Gunsmith optimization failed' },
} as const satisfies Record<SingleKind, { failedKey: string; failedLog: string }>;

const DIAGNOSED: Record<DiagnosedKind, DiagnosisLimits> = { optimize: 'all', gunsmith: 'acquisition', explore: 'ownership' };
const DIAGNOSED_KINDS = Object.keys(DIAGNOSED) as DiagnosedKind[];

/** Equal keys: the same builds are allowed (the objective, the model and the clock are left out). */
const settingsKeyOf = (request: OptimizeRequest): string => JSON.stringify([keyEntries(request, 'constraints'), keyEntries(request, 'acquisition'), canonicalizeOwnedItems(request.owned_items)]);

export interface ExplorePlan {
  /** The weapons to sweep, in order (repeats are dropped). Nothing runs for an empty list. */
  weaponIds: readonly string[];
  leftOutNames?: readonly string[];
  tradeoff: ExploreTradeoff;
  /** `askedKeyOf` of the request, all its weapons included. */
  askedKey: string;
  weaponName(weaponId: string): string;
  requestOf(weaponId: string): ExploreRequest;
  gameMode: GameMode;
  lang: string;
}

export interface RunLifecycle {
  getState(): RunsState;
  subscribe(listener: () => void): () => void;
  /**
   * Optimize and Gunsmith: the same request, shown in their own panels. The game mode is the one the run was started with. The request and the
   * language are read when the request is sent, after the floor has settled, so a language changed while the floor was cancelling is the one used.
   * `task` is the task a Gunsmith request is for: the answer keeps it.
   */
  run(kind: SingleKind, request: () => OptimizeRequest, gameMode: GameMode, lang: () => string, task?: GunsmithTask): Promise<void>;
  explore(plan: ExplorePlan): Promise<void>;
  /**
   * Asks the MOA floor about `request` after a short pause, and returns what stops that: the pause, or the request already in flight (it is
   * aborted, and an answer that still arrives is ignored once a newer question was asked). `null` is "not wanted": the floor is just cleared.
   */
  watchFloor(request: MOAFloorRequest | null, gameMode: GameMode, lang: string): () => void;
  /** The data behind the results was reloaded. */
  clearResults(): void;
  /** The Optimize weapon changed: its result no longer belongs to it, nor does the answer of a request still in flight. */
  clearOptimizeResult(): void;
  /**
   * Shows a build found elsewhere (an Explore point) as the Optimize answer to `askedKey`. An Optimize request in flight is cancelled and cannot
   * replace it.
   */
  showOptimizeBuild(build: OptimizeResponse, askedKey: string): void;
  /** The Gunsmith task changed: everything about the last one is dropped and a request still in flight is cancelled. */
  clearGunsmithResult(): void;
  /** The settings as they are now. A diagnosis of other settings is dropped, and an answer about other settings is not diagnosed. */
  settingsAre(kind: SingleKind, settings: OptimizeRequest): void;
}

export function createRunLifecycle(deps: RunLifecycleDeps): RunLifecycle {
  let state: RunsState = idleRuns;
  const listeners = new Set<() => void>();
  const commit = (next: RunsState): void => {
    state = next;
    for (const listener of [...listeners]) listener();
  };
  const runEvent = (kind: SingleKind, event: RunEvent<Answer>): void => {
    const next = { ...state, [kind]: reduceRun(state[kind], event) };
    if (kind === 'optimize') {
      if (event.type === 'done' && authorityOf(event.result.response).hasBuild) next.lastBuild = event.result.response;
      if (event.type === 'cleared' || event.type === 'resultCleared') next.lastBuild = null;
    }
    commit(next);
  };
  const exploreEvent = (event: ExploreEvent): void => commit({ ...state, explore: reduceExplore(state.explore, event) });
  const floorEvent = (event: FloorEvent): void => commit({ ...state, floor: reduceFloor(state.floor, event) });

  /** Settles when the floor request in flight (if any) has settled: other requests wait for it, so a cancel that escalates never takes them down. */
  let floorSettled: Promise<unknown> = Promise.resolve();
  let floorSeq = 0;
  let exploreSeq = 0;

  const diagnosisSettled: Record<DiagnosedKind, Promise<unknown>> = { optimize: Promise.resolve(), gunsmith: Promise.resolve(), explore: Promise.resolve() };
  const diagnosisAbort: Record<DiagnosedKind, AbortController | null> = { optimize: null, gunsmith: null, explore: null };
  const diagnosisSeq: Record<DiagnosedKind, number> = { optimize: 0, gunsmith: 0, explore: 0 };
  const settingsKey: Record<SingleKind, string | null> = { optimize: null, gunsmith: null };
  /** Raised when the weapon or the task changes: a run started before that belongs to the earlier one. */
  const subjectEpoch: Record<SingleKind, number> = { optimize: 0, gunsmith: 0 };
  const runSeq: Record<SingleKind, number> = { optimize: 0, gunsmith: 0 };
  let optimizeInFlight: { controller: AbortController; settled: Promise<unknown> } | null = null;

  /** The floor and the diagnoses must not hold up another request: cancel them (softly) and wait until they have settled before it is sent. */
  const settleBackground = async (): Promise<void> => {
    deps.controllers.floor.cancel();
    for (const kind of DIAGNOSED_KINDS) diagnosisAbort[kind]?.abort();
    await Promise.all([floorSettled, ...Object.values(diagnosisSettled)]);
    if (optimizeInFlight?.controller.signal.aborted) await optimizeInFlight.settled;
  };

  const showDiagnosis = (kind: DiagnosedKind, diagnosis: DiagnosisState | null): void => commit({ ...state, diagnosis: { ...state.diagnosis, [kind]: diagnosis } });

  const dropDiagnosis = (kind: DiagnosedKind): void => {
    diagnosisSeq[kind]++;
    diagnosisAbort[kind]?.abort();
    if (state.diagnosis[kind] !== null) showDiagnosis(kind, null);
  };

  const startDiagnosis = (kind: DiagnosedKind, requests: readonly OptimizeRequest[], gameMode: GameMode, lang: string): void => {
    const seq = ++diagnosisSeq[kind];
    const controller = new AbortController();
    diagnosisAbort[kind] = controller;
    const show = (diagnosis: InfeasibleDiagnosis, running: boolean): void => {
      if (seq === diagnosisSeq[kind]) showDiagnosis(kind, { ...diagnosis, running });
    };
    let found: InfeasibleDiagnosis = { relaxations: [], complete: false };
    show(found, true);
    const diagnoseAll = async (): Promise<void> => {
      for (const request of requests) {
        found = await deps.api.diagnose(request, gameMode, lang, {
          signal: controller.signal,
          onSnapshot: snapshot => {
            found = snapshot as InfeasibleDiagnosis;
            show(found, true);
          },
        }, DIAGNOSED[kind]);
        if (found.relaxations.length > 0 || controller.signal.aborted) break;
      }
      show(found, false);
    };
    diagnosisSettled[kind] = diagnoseAll().catch(err => {
      if (classifyFailure(err).kind !== 'cancelled') deps.logError('Failed to diagnose a request with no build', err);
      show(found, false);
    });
  };

  const run: RunLifecycle['run'] = async (kind, request, gameMode, lang, task) => {
    const spec = SINGLE[kind];
    const askedEpoch = subjectEpoch[kind];
    const seq = ++runSeq[kind];
    const current = (): boolean => seq === runSeq[kind];
    const outdated = (): boolean => !current() || askedEpoch !== subjectEpoch[kind];
    const abandon = (): void => { if (current()) runEvent(kind, { type: 'cancelled' }); };
    dropDiagnosis(kind);
    const controller = deps.controllers[kind].begin();
    runEvent(kind, { type: 'started' });
    try {
      await settleBackground();
      if (outdated()) {
        abandon();
        return;
      }
      if (controller.signal.aborted) throw new CancellationError();
      const asked = request();
      const askedLang = lang();
      const answer = deps.api.optimize(asked, gameMode, askedLang, { signal: controller.signal });
      if (kind === 'optimize') optimizeInFlight = { controller, settled: answer.catch(() => {}) };
      const res = await answer;
      if (outdated()) {
        abandon();
        return;
      }
      runEvent(kind, { type: 'done', result: { response: res, askedKey: askedKeyOf(asked, gameMode, askedLang), ...(task && { task }) } });
      deps.announce({ ...toastOf(resultViewOf(res), kind), shownIn: kind });
      if (hasNoBuildUnderLimits(res) && settingsKeyOf(asked) === settingsKey[kind]) startDiagnosis(kind, [asked], gameMode, askedLang);
    } catch (err) {
      const failure = classifyFailure(err);
      if (failure.kind !== 'cancelled') deps.logError(spec.failedLog, err);
      if (outdated()) {
        abandon();
      } else if (failure.kind === 'cancelled') {
        runEvent(kind, { type: 'cancelled' });
        deps.announce({ type: 'info', key: 'toast.cancelled' });
      } else {
        runEvent(kind, { type: 'failed', failure });
        deps.announce({ type: 'error', key: spec.failedKey, shownIn: kind });
      }
    } finally {
      deps.controllers[kind].end(controller);
    }
  };

  /**
   * Cancelling an Explore request goes through the request signal: the worker returns the points found so far (curve status partial or invalid,
   * with `Cancelled by user`), or, if it does not answer in time, the request is hard-terminated and rejects with the last published snapshot.
   * Either way the points already found stay on screen, and the weapons not yet started are not run. Cancelled before the first weapon, nothing is sent.
   */
  const exploreWeapons: RunLifecycle['explore'] = async plan => {
    const weaponIds = [...new Set(plan.weaponIds)];
    if (weaponIds.length === 0) return;
    const token = ++exploreSeq;
    const current = (): boolean => token === exploreSeq;
    const patch = (index: number, change: Partial<ExploreWeaponRun>): void => {
      if (current()) exploreEvent({ type: 'weaponPatched', index, patch: change });
    };

    dropDiagnosis('explore');
    const controller = deps.controllers.explore.begin();
    exploreEvent({ type: 'started', weaponIds, leftOutNames: plan.leftOutNames, tradeoff: plan.tradeoff, askedKey: plan.askedKey });

    try {
      await settleBackground();
      for (const id of weaponIds) {
        if (!current() || controller.signal.aborted) break;
        const index = state.explore.runs.length;
        exploreEvent({ type: 'weaponStarted', run: { weaponId: id, weaponName: plan.weaponName(id), response: null, phase: 'running' } });
        const request = plan.requestOf(id);
        try {
          const res = await deps.api.explore(request, plan.gameMode, plan.lang, {
            signal: controller.signal,
            // Live progress: the verified partial result after every launched target (points so far, per-target coverage).
            onSnapshot: raw => {
              const snapshot = asExploreSnapshot(raw);
              if (snapshot !== null) patch(index, { response: snapshot.response, launched: snapshot.launched, scheduled: snapshot.scheduled });
            },
          });
          const cancelled = reasonViewOf(res.reason)?.cancelled === true;
          patch(index, { response: res, phase: cancelled ? 'cancelled' : 'done', launched: undefined, scheduled: undefined });
        } catch (err) {
          const failure = classifyFailure(err);
          if (failure.kind !== 'cancelled') deps.logError(`Exploration failed for ${id}`, err);
          // A hard-terminated or failed sweep keeps the points published so far: the retained snapshot (or the last live one).
          const kept = retainedExploreOf(err)?.response ?? state.explore.runs[index]?.response ?? null;
          if (failure.kind === 'cancelled') patch(index, { response: kept, phase: 'cancelled' });
          else patch(index, { response: kept, phase: 'failed', error: failure.message });
        }
      }
    } finally {
      if (current()) {
        deps.controllers.explore.end(controller);
        exploreEvent({ type: 'settled' });
        const { runs } = state.explore;
        const cancelled = controller.signal.aborted;
        const toast: Toast = cancelled && runs.length === 0 ? { type: 'info', key: 'toast.cancelled' } : exploreToastOf(runs, weaponIds.length);
        deps.announce(cancelled ? toast : { ...toast, shownIn: 'explore' });
        if (!cancelled && hasNoBuildsUnderLimits(state.explore)) startDiagnosis('explore', weaponIds.map(plan.requestOf), plan.gameMode, plan.lang);
      }
    }
  };

  // A request that was disabled does not advance the sequence: only a question actually asked can be superseded.
  const watchFloor: RunLifecycle['watchFloor'] = (request, gameMode, lang) => {
    floorEvent({ type: 'reset' });
    if (request === null) return () => {};
    const seq = ++floorSeq;
    floorEvent({ type: 'asking' });
    let controller: AbortController | null = null;
    const cancelTimer = deps.setTimer(() => {
      const c = deps.controllers.floor.begin();
      controller = c;
      floorSettled = deps.api.computeMOAFloor(request, gameMode, lang, { signal: c.signal })
        .then(response => {
          if (seq !== floorSeq) return;
          floorEvent({ type: 'answered', view: floorViewOf(response) });
        })
        .catch(err => {
          // A hard-terminated or failed floor still carries what it had established (its best witness and proved bound): show that, as an
          // interrupted result (it does not narrow the MOA control).
          const failure = classifyFailure(err);
          if (failure.kind !== 'cancelled') deps.logError('Failed to compute MOA floor', err);
          if (seq !== floorSeq) return;
          const retained = retainedFloorOf(err);
          if (retained !== null) floorEvent({ type: 'retained', view: floorViewOf(retained, { interrupted: true }) });
          if (failure.kind !== 'cancelled') floorEvent({ type: 'errored', message: failure.message });
        })
        .finally(() => {
          deps.controllers.floor.end(c);
          if (seq === floorSeq) floorEvent({ type: 'settled' });
        });
    }, FLOOR_DEBOUNCE_MS);
    return () => {
      cancelTimer();
      controller?.abort();
    };
  };

  return {
    getState: () => state,
    subscribe: listener => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    run,
    explore: exploreWeapons,
    watchFloor,
    clearResults: () => {
      dropDiagnosis('optimize');
      dropDiagnosis('gunsmith');
      runEvent('optimize', { type: 'cleared' });
      runEvent('gunsmith', { type: 'cleared' });
    },
    clearOptimizeResult: () => {
      subjectEpoch.optimize++;
      dropDiagnosis('optimize');
      runEvent('optimize', { type: 'resultCleared' });
    },
    showOptimizeBuild: (build, askedKey) => {
      runSeq.optimize++;
      dropDiagnosis('optimize');
      deps.controllers.optimize.cancel();
      if (optimizeInFlight !== null) deps.controllers.optimize.end(optimizeInFlight.controller);
      runEvent('optimize', { type: 'done', result: { response: build, askedKey } });
    },
    clearGunsmithResult: () => {
      subjectEpoch.gunsmith++;
      dropDiagnosis('gunsmith');
      deps.controllers.gunsmith.cancel();
      runEvent('gunsmith', { type: 'cleared' });
    },
    settingsAre: (kind, settings) => {
      const key = settingsKeyOf(settings);
      if (key === settingsKey[kind]) return;
      settingsKey[kind] = key;
      dropDiagnosis(kind);
    },
  };
}
