/**
 * One native model solve under the presolve policy (ADR 0013 section 4B, Phase 2.4b-3b).
 *
 * HiGHS 1.15.1 with presolve ON reported some feasible models `Infeasible` (tests/physical/solverDefects/native_presolve_false_infeasible.lp
 * is a 6-row example, tests/physical/nativeSolve.test.ts proves the policy catches it). With presolve OFF it agreed with the
 * reference oracle everywhere it was tried.
 *
 * Which setting the search runs with is ONE named constant per model family (`PRECISE_PRESOLVE`, `FAST_PRESOLVE`), so Stage 4 can benchmark it.
 * The physical (Precise) models run with presolve OFF. Orchestrator measurement, 2026-10-04, pinned snapshot, the occurrence model `specializeLP` (now test-only) with weights
 * e 0.4, r 0.4, p 0.2, pinned native build, 60 s limit, mip_rel_gap = mip_abs_gap = 1e-6 (presolve ON vs OFF):
 *   TRG M10 0.4 s vs 0.1 s; MPX 9.2 s vs 5.8 s; VSS 1.7 s vs 0.4 s; NL545 DI 27.8 s vs 8.9 s (presolve alone took 12.9 of 28.6 s);
 *   AK-105 time limit at gap 47% vs optimal in 30.0 s; AK-74N gap 61% vs 54%; M4A1 no incumbent vs an incumbent at gap 83%.
 * Wherever both runs finished, the optima were identical. Presolve off is also the setting that cannot produce the false Infeasible.
 *
 * Presolve ON is also unsound for OPTIMALITY, not only for infeasibility (Phase 2.4c evidence, 2026-10-05, same build): on the Fast
 * template model of the random world of seed 123 (39 columns, 43 rows, tests/physical/solverDefects/fast_presolve_wrong_optimal.lp) HiGHS 1.15.1
 * with presolve ON returned a SUBOPTIMAL point as `Optimal` with the dual bound equal to it (123.37, where the exact optimum, found with presolve
 * off and by the Precise model, is 335.35): a wrong proof, not a missed incumbent. Over 400 seeded worlds presolve off matched the exact Precise
 * optimum on all 173 nonempty ones and presolve on missed one; on the pinned guns presolve off is also faster (median 25 ms against 403 ms, total
 * 45.6 s against 95.9 s). Both families therefore run with presolve OFF (`PRECISE_PRESOLVE`, `FAST_PRESOLVE`).
 *
 * Rule that holds for every setting: NO claim is accepted from a PRESOLVED solve, neither infeasibility nor optimality nor a bound. An
 * `Infeasible` is CONFIRMED by a presolve-off solve (below); an `Optimal` or limit result of a presolved first solve is returned flagged
 * `presolved`, and the proof layer (`nativeProof.ts`) qualifies only a solve whose effective presolve option is `off`, so such a result is a
 * feasible witness at most: its build is validated exactly, its bound is withheld, nothing certifies. A first solve with presolve off is its own
 * confirmation. A first solve with presolve on that says Infeasible is CONFIRMED by re-solving the same text with presolve off:
 *
 *   - the confirmation finds a solution: that solution is used (`presolveRescue`), the first verdict was the presolve defect;
 *   - the confirmation is infeasible too: the verdict stands (`infeasible`);
 *   - the confirmation times out or the native call fails: the verdict is UNRESOLVED (`unresolved`), never infeasible.
 *
 * A solve that ends with `SolveError`, `PresolveError` or `PostsolveError` reached NO verdict on a model HiGHS read without complaint: HiGHS 1.15.1
 * returns `SolveError` under the production options on some small, valid count models for some random seeds and `Optimal` for others
 * (reference/harness/countGates.nativeDefects.differential.test.ts). Owner decision (2026-10-12, docs/stage2-plan.md decision 5a): "retry seeds, never
 * throw". Such a solve is INCONCLUSIVE (`unresolved` with cause `inconclusive`): it proves nothing and claims nothing, and the caller moves on to the next
 * seed (`solvePrecise`, `solveFast`). Every other model status that is neither optimal, a limit stop nor an infeasibility claim (a load or model error,
 * an empty model, an unbounded report on a model whose columns are all finite, a status the build does not name) is a fault of the model text or the
 * native build and still raises the typed `SolverError`, and so does a native call that throws (a wasm trap) or a text HiGHS cannot read
 * (`ModelReadError`): those never become a normal result.
 */

import { getNativeHighs, SolverError } from '../native';
import type { HighsOptions, ModelStatusName, NativeResult, SolveExtras } from '../native';

/**
 * The solve call, injectable so the policy is tested without a native build (production: the shared pinned instance). `extras` carries the
 * structured-result requests (`includeReadback`: the parsed model of the model that was solved, which the proof layer compares with the text).
 */
export type SolveFn = (lpText: string, options: HighsOptions, extras?: SolveExtras) => Promise<NativeResult>;

export const nativeSolve: SolveFn = (lpText, options, extras) => getNativeHighs().solveStructured(lpText, options, extras);

/** HiGHS statuses that claim the model has no feasible point. A model with all-finite columns is never unbounded. */
const INFEASIBLE_STATUSES: ReadonlySet<string> = new Set<ModelStatusName>(['Infeasible', 'UnboundedOrInfeasible']);

/** Statuses that end a solve early: a primal solution may or may not exist, and nothing is claimed about the optimum. */
const LIMIT_STATUSES: ReadonlySet<string> = new Set<ModelStatusName>([
  'TimeLimit', 'IterationLimit', 'SolutionLimit', 'ObjectiveBound', 'ObjectiveTarget', 'Interrupt', 'MemoryLimit', 'HighsInterrupt', 'Unknown',
]);

/**
 * Statuses that report that the solver itself failed to reach a verdict on a model it read without error: an inconclusive opinion, never a fault of
 * the model (see the header). A load, model or empty-model error is NOT here: those are faults of the text and raise.
 */
const INCONCLUSIVE_STATUSES: ReadonlySet<string> = new Set<ModelStatusName>(['SolveError', 'PresolveError', 'PostsolveError']);

export const isInfeasibleStatus = (name: string): boolean => INFEASIBLE_STATUSES.has(name);
export const isInconclusiveStatus = (name: string): boolean => INCONCLUSIVE_STATUSES.has(name);
export const isLimitStatus = (name: string): boolean => LIMIT_STATUSES.has(name);

/** Native primal and dual feasibility tolerance of every solve: the model text carries exact coefficients, so the solver is held to them. */
export const NATIVE_FEASIBILITY_TOLERANCE = 1e-9;

/**
 * Native integrality tolerance of every solve (`mip_feasibility_tolerance`), ALWAYS 1e-7, whatever the request tolerance (owner decision 5b,
 * 2026-10-06). At 1e-9 HiGHS 1.15.1 with presolve off returned a wrong Optimal with a wrong dual bound on the count model
 * (tests/physical/solverDefects/count_presolve_off_wrong_optimal.lp: likely a derived integer bound such as 1.9999999982 rounded down, which cuts
 * off the optimum); at 1e-7 it does not, and the Phase 2.10 campaigns (19,000 worlds, both models) saw no wrong-optimum disagreement at all.
 * The owner's rationale: a looser integrality tolerance only enlarges the set HiGHS searches (a point within 1e-7 of integral counts as integral),
 * and every candidate is validated exactly and cut out when it fails. The cost, accepted by the owner: some solves report a bound about 1e-7 high,
 * so a request at a tolerance below that can lose its certificate (status feasible; reference/harness/README.md lists the ledger cases it hit).
 * CAUTION (Phase 2.10 measurement): the shift is not one-sided. An integer column may sit up to 1e-7 off its integer, and HiGHS may close the search
 * on such a point with a dual bound BELOW the exact optimum by up to (the column's objective sensitivity) x 1e-7: ledger case
 * F04-near-cap-min-ergonomics-gap-2e-20 returned a dual bound 1.1e-5 below the exact score of its own decoded build (n = 1 + 4.4e-8 read as 1).
 * The bound-shortfall guard of `solvePrecise` withheld it; `NATIVE_FRAME.assumptions` states the residual assumption, which the owner accepted
 * (2026-10-12, decision 5b correction in docs/stage2-plan.md) without an extra guard. The primal and dual
 * feasibility tolerances a bound depends on stay at 1e-9.
 */
export const NATIVE_INTEGRALITY_TOLERANCE = 1e-7;

/**
 * HiGHS drops matrix entries of at most this magnitude (`small_matrix_value`). 1e-12 is the smallest value it accepts. At its default of 1e-9, HiGHS 1.15.1
 * returned wrong optima, bound included, when the objective weights were very uneven (100 on recoil, 0.01 on price): seeds agreed on them, so a second solve did
 * not help. No entry of those models is near 1e-9, so the likely place is a cutting plane that loses its price term. The smallest case is
 * tests/physical/solverDefects/dropped_cut_coefficient_wrong_optimal.lp; the measurement is docs/stage3/dropped-cut-coefficients.md.
 * HiGHS 1.16.1 solves those models at its default too. The value stays: it costs no time, and the cause inside HiGHS was never traced.
 */
export const NATIVE_SMALL_MATRIX_VALUE = 1e-12;

/**
 * The largest native MIP gap of {@link nativeSolveOptions}: the pre-cutover value, so a loose request tolerance never loosens the native search. The
 * exception is a Fast TED solve at its default tolerance, which runs uncapped ({@link fastTedNativeSolveOptions}, owner decision 2026-10-27).
 */
const MAX_NATIVE_ABS_GAP = 1e-9;

/**
 * Native options derived from the request's absolute objective tolerance `tau`. The native MIP gap is at most `tau / 4` (and at most 1e-9; only
 * a Fast TED solve at its default tolerance drops the cap, {@link fastTedNativeSolveOptions}): the final certificate adds the spatial fathoming tolerance and numeric noise on top of the native gap, so the native search has to be
 * finer than the claim it supports. The relative gap is 0, the primal and dual feasibility tolerances are the strict ones the model text was
 * written for, and the integrality tolerance is `NATIVE_INTEGRALITY_TOLERANCE` for every request (decision 5b). Small matrix entries are kept
 * ({@link NATIVE_SMALL_MATRIX_VALUE}). The analytic centre, an extra step at the root node, is off: on these models it costs more time than it saves
 * (docs/stage3/analytic-centre-off.md).
 */
export function nativeSolveOptions(tau: number): HighsOptions {
  const gap = Math.min(MAX_NATIVE_ABS_GAP, Math.max(0, tau) / 4);
  return {
    mip_rel_gap: 0,
    mip_abs_gap: gap,
    mip_feasibility_tolerance: NATIVE_INTEGRALITY_TOLERANCE,
    primal_feasibility_tolerance: NATIVE_FEASIBILITY_TOLERANCE,
    dual_feasibility_tolerance: NATIVE_FEASIBILITY_TOLERANCE,
    small_matrix_value: NATIVE_SMALL_MATRIX_VALUE,
    mip_find_analytic_centre: false,
  };
}

/**
 * Native options of a Fast TED solve: as {@link nativeSolveOptions}, but the native MIP gap is `tau / 4` with no 1e-9 cap. Fast proves nothing
 * (every answer is `approximate`), so the cap bought proof work no Fast result can use; uncapped, the native gap is again the finer half of the
 * search tolerance it serves. Owner decision 2026-10-27 with `resolveFastTolerance` (`solveFast.ts`), which carries the measurement.
 */
export function fastTedNativeSolveOptions(tau: number): HighsOptions {
  return { ...nativeSolveOptions(tau), mip_abs_gap: Math.max(0, tau) / 4 };
}

export type PresolveSetting = 'off' | 'choose';

/**
 * Presolve of the physical (Precise) models: off. See the measurement above. Change it here and only here; a setting other than 'off' makes
 * every Infeasible verdict cost a confirmation solve.
 */
export const PRECISE_PRESOLVE: PresolveSetting = 'off';

/**
 * Presolve of the Fast (template-count) model: off, for the reasons in the header (a wrong `Optimal` with presolve on, measured on the rewritten
 * Fast model by Phase 2.4c).
 */
export const FAST_PRESOLVE: PresolveSetting = 'off';

/** A positive native time allowance, at least one millisecond, for the time that remains (callers check `remaining > 0` first). */
export const nativeTimeLimitSeconds = (remainingMs: number): number => Math.max(0.001, remainingMs / 1000);

export interface PolicyContext {
  /** Native options without `time_limit` and `presolve`: the policy owns both. */
  options: HighsOptions;
  /** Absolute deadline on the `now` clock, milliseconds. */
  deadline: number;
  now?: () => number;
  solve?: SolveFn;
  /** Presolve of the first solve (default {@link PRECISE_PRESOLVE}). */
  presolve?: PresolveSetting;
  /**
   * Ask every solve (the confirmation too) for the parsed model of the model it solved (`NativeResult.readback`). The Precise pipeline sets it:
   * a bound or an infeasibility verdict is trusted only after the readback equals the emitted text (`nativeProof.ts`). Default false.
   */
  includeReadback?: boolean;
}

export type PolicyOutcome =
  /**
   * An optimal solve or a limit stop (inspect `result.modelStatus` and `result.colValues`). `presolveRescue`: presolve called it infeasible.
   * `presolved`: the result is that of a solve with presolve on (a first solve the caller asked to presolve): a witness at most, never a proof.
   */
  | { kind: 'solved'; result: NativeResult; presolveRescue: boolean; presolved: boolean }
  /**
   * A verdict that no presolved solve decided alone: the first solve was presolve off (`confirmation` null), or it was presolve on and a
   * presolve-off re-solve was infeasible too.
   */
  | { kind: 'infeasible'; first: NativeResult; confirmation: NativeResult | null }
  /**
   * No verdict: the infeasibility verdict could not be confirmed, there was no time to start, or the deciding solve was INCONCLUSIVE (cause
   * `inconclusive`: `SolveError`, `PresolveError` or `PostsolveError` on a model HiGHS read without error; another seed may well decide it). Never an
   * infeasibility claim and never a bound.
   */
  | { kind: 'unresolved'; cause: 'deadline' | 'native_error' | 'inconclusive'; first: NativeResult | null; detail: string };

const defaultNow = (): number => performance.now();

function unexpectedStatus(result: NativeResult): SolverError {
  return new SolverError('solve', new Error(`HiGHS returned the unexpected model status ${result.modelStatus.name} (${result.modelStatus.code})`), false);
}

export async function solveWithPresolvePolicy(lpText: string, context: PolicyContext): Promise<PolicyOutcome> {
  const now = context.now ?? defaultNow;
  const solve = context.solve ?? nativeSolve;
  const remaining = (): number => context.deadline - now();

  if (remaining() <= 0) return { kind: 'unresolved', cause: 'deadline', first: null, detail: 'no time remained to start the solve' };
  const presolve = context.presolve ?? PRECISE_PRESOLVE;
  const extras: SolveExtras = context.includeReadback === true ? { includeReadback: true } : {};
  const first = await solve(lpText, { ...context.options, presolve, time_limit: nativeTimeLimitSeconds(remaining()) }, extras);
  const status = first.modelStatus.name;
  if (status === 'Optimal' || isLimitStatus(status)) return { kind: 'solved', result: first, presolveRescue: false, presolved: presolve !== 'off' };
  if (isInconclusiveStatus(status)) {
    return { kind: 'unresolved', cause: 'inconclusive', first, detail: `HiGHS reached no verdict (model status ${status}) on a model it read without error` };
  }
  if (!isInfeasibleStatus(status)) throw unexpectedStatus(first);
  if (presolve === 'off') return { kind: 'infeasible', first, confirmation: null };

  // Presolve said infeasible: confirm with presolve off before the verdict is used.
  if (remaining() <= 0) return { kind: 'unresolved', cause: 'deadline', first, detail: 'no time remained to confirm the infeasibility with presolve off' };
  let confirmation: NativeResult;
  try {
    confirmation = await solve(lpText, { ...context.options, presolve: 'off', time_limit: nativeTimeLimitSeconds(remaining()) }, extras);
  } catch (error) {
    if (error instanceof SolverError) return { kind: 'unresolved', cause: 'native_error', first, detail: `the presolve-off confirmation failed: ${error.message}` };
    throw error;
  }
  const confirmed = confirmation.modelStatus.name;
  if (confirmed === 'Optimal') return { kind: 'solved', result: confirmation, presolveRescue: true, presolved: false };
  if (isInfeasibleStatus(confirmed)) return { kind: 'infeasible', first, confirmation };
  if (isLimitStatus(confirmed)) {
    // A limit stop that holds a primal solution proves the model feasible; without one the verdict stays open.
    if (confirmation.colValues !== null) return { kind: 'solved', result: confirmation, presolveRescue: true, presolved: false };
    return {
      kind: 'unresolved',
      cause: confirmed === 'TimeLimit' ? 'deadline' : 'native_error',
      first,
      detail: `the presolve-off confirmation ended with ${confirmed} and no solution`,
    };
  }
  if (isInconclusiveStatus(confirmed)) {
    return { kind: 'unresolved', cause: 'inconclusive', first, detail: `the presolve-off confirmation reached no verdict (model status ${confirmed})` };
  }
  return { kind: 'unresolved', cause: 'native_error', first, detail: `the presolve-off confirmation returned the model status ${confirmed}` };
}
