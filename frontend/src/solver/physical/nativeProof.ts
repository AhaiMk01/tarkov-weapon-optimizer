/**
 * Qualification of one native solve (ADR 0007 section 4, ADR 0010 sections 1 and 5, ADR 0013 section 4B, Phase 2.5).
 *
 * A native bound or infeasibility verdict is evidence about the model HiGHS PARSED, not about the text that was emitted. Before either is
 * trusted, the parsed model is verified against the emitted one, on EVERY solve:
 *
 *   1. the emitted text is read back by `parseLpText`, the strict second reader that shares no code with HiGHS, and compared with the model
 *      HiGHS holds (`NativeResult.readback`, taken from the same handle before the run): every row, bound, objective entry, integrality
 *      marker and coefficient, bit for bit. A coefficient HiGHS filtered (small_matrix_value, large_matrix_value, infinite_bound) is a
 *      difference like any other. This replaces the `matrixFilterRisk` plus `readStatus` heuristic: the a-priori flag on the model only
 *      predicts what this check finds;
 *   2. the parsed right-hand side of every CONSTRUCTED row dominates the exact need recorded in `ModelProof.rows` (`>=` rows: parsed lower
 *      bound at most the need, `<=` rows: parsed upper bound at least it), compared exactly, so the allowance that counts is the one HiGHS
 *      holds, not the nominal one the writer meant;
 *   3. the native tolerances in force are the declared ones (`effectiveOptions`), HiGHS did not adjust the model while reading it, and the
 *      solve ran with presolve OFF (HiGHS 1.15.1 with presolve ON reported a suboptimal point as `Optimal` and a feasible model as `Infeasible`:
 *      see nativeSolve.ts, so no claim, bound included, is accepted from a presolved solve);
 *   4. no matrix entry HiGHS holds is at or below its default filter (`HIGHS_SMALL_MATRIX_VALUE`). The threshold in force is lower
 *      (`NATIVE_SMALL_MATRIX_VALUE`), so HiGHS keeps such an entry, and has published a bound below the true optimum with one;
 *   5. a weight ladder (`ModelProof.ladder`) is proved again on the rows HiGHS holds (`parsedLadderFault`): their knots, rebuilt from the parsed
 *      coefficients, are a lower envelope of the weight penalty that covers the whole weight range, and every weight of it has a filling the rows
 *      allow. The readback alone would pass a ladder that was already wrong in the text;
 *   6. the model's own proof inputs were not withheld at construction (`ModelProof.withheld`).
 *
 * Anything else is UNQUALIFIED: verified builds may still be published, but the bound is unknown (null) and an infeasibility verdict is
 * unresolved with the reason `Required proof prerequisite unavailable`. The check costs one strict parse and one comparison per solve; measured
 * on the pinned snapshot it is about 130 ms for AK-74N (2.1 MB of text, 38k columns) and 300 ms for M4A1 (6.5 MB, 113k columns), against solves
 * that run for seconds to minutes (see `docs/stage2-plan.md` and the Phase 2.5 report), so it runs on every solve, not on a sample.
 *
 * What a qualified bound still assumes (reported, never silently dropped): `NATIVE_FRAME.assumptions`.
 */

import { compareReadback, LpParseError, parseLpText } from '../native';
import type { NativeResult } from '../native';
import { RAT_ZERO, ratAdd, ratCmp, ratFromDouble, ratSub, type Rat } from './exact';
import { LADDER, ladderDefect, type LadderProof } from './ladder';
import { NATIVE_FEASIBILITY_TOLERANCE, NATIVE_INTEGRALITY_TOLERANCE, NATIVE_SMALL_MATRIX_VALUE } from './nativeSolve';
import { HIGHS_LARGE_MATRIX_VALUE, HIGHS_SMALL_MATRIX_VALUE, type BoundEvidence, type ModelProof } from './proof';
import { ratNeg } from './rational';

/** The native tolerance frame the proofs are stated in: what `nativeSolveOptions` sets and `DEFAULT_HIGHS_OPTIONS` pins. */
export const NATIVE_FRAME = {
  primalFeasibilityTolerance: NATIVE_FEASIBILITY_TOLERANCE,
  dualFeasibilityTolerance: NATIVE_FEASIBILITY_TOLERANCE,
  /** The integrality tolerance (`mip_feasibility_tolerance`), 1e-7 on every solve (owner decision 5b). */
  mipFeasibilityTolerance: NATIVE_INTEGRALITY_TOLERANCE,
  smallMatrixValue: NATIVE_SMALL_MATRIX_VALUE,
  largeMatrixValue: HIGHS_LARGE_MATRIX_VALUE,
  /** Accepted, not proved. A qualified bound is only as sound as these. */
  assumptions: [
    'HiGHS reports a MIP dual bound that is an upper bound of the maximum of the parsed model. The floating-point error of the node LP solves (observed on the ledger: a dual bound 5e-12 below an exact optimum of 2500, about 2e-15 relative) and the dual-feasibility slack (at most the dual feasibility tolerance times the column ranges) are NOT added: neither can be bounded without node duals, which the pinned build does not export. The largest shortfall seen is reported as `boundShortfall`, and a shortfall beyond `BOUND_SANITY_RELATIVE` withholds the bound.',
    'The parsed model equals the model that was solved: the readback is taken from the same handle, after the read and before the run.',
    'Row feasibility tolerances do not enter an upper bound: a bound is a dual quantity, and a primal point that uses the tolerance is re-validated exactly and cut out when it fails (fastCut.ts).',
    'The integrality tolerance (1e-7, owner decision 5b) moves a dual bound by at most about (the objective sensitivity of an integer column) x 1e-7, in EITHER direction: a point within it of integral is accepted as integral. Raised bounds only cost certificates; a lowered one (observed once, ledger case F04-near-cap-min-ergonomics-gap-2e-20: 1.1e-5 below the exact optimum) is caught only when a verified build of the same node beats it by more than `BOUND_SANITY_RELATIVE` (the bound is then withheld). A lowered bound that no verified build exposes is not detected. Every accepted point is re-validated exactly.',
    'One solve of HiGHS is not trusted alone with a certificate: every certificate-bearing verdict is confirmed by a second solve with another random seed and a third on a disagreement (owner decision 5a, solvePrecise.ts); a solve that reaches no verdict (SolveError) is skipped for the next seed. The certificate assumes that two agreeing solves are not wrong the same way.',
    'An Infeasible verdict of the integer count text is used only when the relaxed-edge text of the same node is settled Infeasible too (owner, 2026-10-12): HiGHS 1.15.1 reported a feasible integer text Infeasible under every seed. A certified infeasibility therefore assumes that the relaxation, settled by two agreeing seeds, is not falsely Infeasible; the row-deleted reproduction shows a relaxation can share the false verdict, which nothing here detects.',
  ],
} as const;

export interface NativeAssessment {
  /** All of the checks below passed: the bound and an infeasibility verdict of this solve may be used. */
  qualified: boolean;
  /** Why not, one entry per failed check (empty when qualified). */
  reasons: readonly string[];
  readback: {
    /** The parsed model was available and compared. */
    compared: boolean;
    ok: boolean;
    differences: number;
    /** Differences a documented HiGHS filter explains (small or large matrix value, infinite bound). */
    filtered: number;
    counts: Readonly<Record<string, number>>;
  };
  allowances: { checked: number; violated: number };
  tolerancesInForce: boolean;
  /** The solve ran with presolve off (the only setting whose optimality claim and bound are accepted). */
  presolveOff: boolean;
}

export interface AssessInput {
  /** The exact text that was solved (cuts included). */
  lpText: string;
  proof: ModelProof;
}

const NUMERIC_OPTION = (result: NativeResult, name: string): number | null => {
  const value = (result.effectiveOptions as NativeResult['effectiveOptions'] | undefined)?.[name];
  return typeof value === 'number' ? value : null;
};

type ParsedModel = NonNullable<NativeResult['readback']>;

/**
 * Proves the weight ladder on the parsed rows alone (`docs/proofs/count-model.md` section 23); from the proof record it takes only the weight range to cover.
 * Returns what fails, or `null`.
 *
 * The knots are the running sums of the parsed coefficients. When they form a lower envelope of q over the range (`ladderDefect`), a build of weight W meets
 * the rows with its rungs filled from the bottom up to W and `ted` at eff_ergo minus the envelope, which is at least its exact TED. That needs every column's
 * domain to hold those values and the rows to have exactly the shape below, with no other column in them and no ladder column in any other row or in the objective.
 */
export function parsedLadderFault(parsed: ParsedModel, { weightMin, weightMax }: Pick<LadderProof, 'weightMin' | 'weightMax'>): string | null {
  const isLadderRow = (name: string): boolean => name === LADDER.tedRow || name.startsWith(LADDER.prefix);
  const rows = new Map<string, { terms: Map<string, number>; lower: number; upper: number }>();
  parsed.rowNames.forEach((name, i) => { if (isLadderRow(name)) rows.set(name, { terms: new Map(), lower: parsed.rowLower[i], upper: parsed.rowUpper[i] }); });
  const columns = new Map<string, number>();
  const { start, index, value } = parsed.matrix;
  for (let j = 0; j < parsed.colNames.length; j++) {
    const column = parsed.colNames[j];
    columns.set(column, j);
    if (column.startsWith(LADDER.prefix) && parsed.colCost[j] !== 0) return `${column} is in the objective`;
    for (let at = start[j], end = start[j + 1] ?? value.length; at < end; at++) {
      const row = rows.get(parsed.rowNames[index[at]]);
      if (row !== undefined) row.terms.set(column, value[at]);
      else if (column.startsWith(LADDER.prefix)) return `${column} appears in ${parsed.rowNames[index[at]]}`;
    }
  }
  const weightRow = rows.get(LADDER.weightRow);
  const tedRow = rows.get(LADDER.tedRow);
  if (weightRow === undefined || tedRow === undefined) return 'a ladder row is missing';
  if (weightRow.lower !== weightRow.upper || !Number.isFinite(weightRow.lower)) return `${LADDER.weightRow} is not an equality`;
  if (tedRow.lower !== -Infinity || !Number.isFinite(tedRow.upper)) return `${LADDER.tedRow} is not an upper limit`;

  let rungs = 0;
  while (columns.has(LADDER.fill(rungs + 1))) rungs++;
  const coefficient = (row: { terms: Map<string, number> }, column: string): Rat => ratFromDouble(row.terms.get(column) ?? 0);
  const base = ratFromDouble(weightRow.lower);
  const knee = ratNeg(coefficient(weightRow, LADDER.free));
  const knots = [{ w: ratAdd(base, knee), q: ratNeg(ratFromDouble(tedRow.upper)) }];
  for (let k = 1; k <= rungs; k++) {
    const below = knots[k - 1];
    knots.push({ w: ratSub(below.w, coefficient(weightRow, LADDER.fill(k))), q: ratAdd(below.q, coefficient(tedRow, LADDER.fill(k))) });
  }
  const defect = ladderDefect({ base, knee, knots }, weightMin, weightMax);
  if (defect !== null) return defect;

  const fills = Array.from({ length: rungs }, (_, k) => LADDER.fill(k + 1));
  const opens = Array.from({ length: Math.max(0, rungs - 1) }, (_, k) => LADDER.open(k + 1));
  const known = new Set([...(columns.has(LADDER.free) ? [LADDER.free] : []), ...fills, ...opens]);
  const holds = (column: string, lo: Rat, hi: Rat): boolean => {
    const j = columns.get(column);
    if (j === undefined) return false;
    const [lower, upper] = [parsed.colLower[j], parsed.colUpper[j]];
    return (lower === -Infinity || ratCmp(ratFromDouble(lower), lo) <= 0) && (upper === Infinity || ratCmp(ratFromDouble(upper), hi) >= 0);
  };
  for (const column of columns.keys()) if (column.startsWith(LADDER.prefix) && !known.has(column)) return `${column} is no column of the ladder`;
  for (const column of known) {
    if (!holds(column, RAT_ZERO, ratFromDouble(1))) return `${column} cannot take every value from 0 to 1`;
    if (!opens.includes(column) && parsed.integrality[columns.get(column) as number] !== 0) return `${column} is not continuous`;
  }
  const eff = columns.get('eff_ergo');
  if (eff === undefined) return 'eff_ergo is missing';
  const [effLower, effUpper] = [parsed.colLower[eff], parsed.colUpper[eff]];
  if (!Number.isFinite(effLower) || !Number.isFinite(effUpper)) return 'eff_ergo has no finite domain';
  const charges = knots.map(k => k.q);
  const largest = charges.reduce((x, y) => (ratCmp(x, y) >= 0 ? x : y));
  const smallest = charges.reduce((x, y) => (ratCmp(x, y) <= 0 ? x : y));
  if (!holds('ted', ratSub(ratFromDouble(effLower), largest), ratSub(ratFromDouble(effUpper), smallest))) return 'the domain of ted is too narrow';

  const shaped = (row: { terms: Map<string, number> }, fixed: Readonly<Record<string, number>>, others: readonly string[] = []): boolean =>
    Object.entries(fixed).every(([column, v]) => row.terms.get(column) === v) && [...row.terms.keys()].every(c => Object.hasOwn(fixed, c) || others.includes(c));
  if (!shaped(weightRow, { weight: 1 }, [LADDER.free, ...fills])) return `${LADDER.weightRow} has another shape`;
  if (!shaped(tedRow, { ted: 1, eff_ergo: -1 }, fills)) return `${LADDER.tedRow} has another shape`;
  const chain = new Map<string, readonly [string, string]>();
  for (let k = 1; k < rungs; k++) {
    chain.set(LADDER.fullRow(k), [LADDER.fill(k), LADDER.open(k)]);
    chain.set(LADDER.openRow(k), [LADDER.open(k), LADDER.fill(k + 1)]);
  }
  for (const [name, row] of rows) {
    if (name === LADDER.weightRow || name === LADDER.tedRow) continue;
    const pair = chain.get(name);
    if (pair === undefined) return `${name} is no row of the ladder`;
    if (!shaped(row, { [pair[0]]: 1, [pair[1]]: -1 }) || row.lower > 0 || row.upper !== Infinity) return `${name} has another shape`;
  }
  return null;
}

/** Verify one solve against the text and the proof record of its model (see the module comment). Never throws on a bad model: it reports. */
export function assessNativeResult(input: AssessInput, result: NativeResult): NativeAssessment {
  const reasons: string[] = [];
  const readback: { compared: boolean; ok: boolean; differences: number; filtered: number; counts: Record<string, number> } = {
    compared: false, ok: false, differences: 0, filtered: 0, counts: {},
  };
  const allowances = { checked: 0, violated: 0 };

  if (input.proof.withheld !== null) reasons.push(`a proof input was withheld at construction: ${input.proof.withheld}`);
  if (result.readStatus !== 'ok') reasons.push(`HiGHS adjusted the model while reading it: ${result.readMessages.join(' | ') || 'no message'}`);

  const parsed = result.readback;
  if (parsed === null) {
    reasons.push('no model readback was returned, so the parsed model cannot be compared with the emitted text');
  } else {
    let expected: ReturnType<typeof parseLpText> | null = null;
    try {
      expected = parseLpText(input.lpText);
    } catch (error) {
      if (!(error instanceof LpParseError)) throw error;
      reasons.push(`the emitted text is outside the strict subset the independent parser reads: ${error.message}`);
    }
    if (expected !== null) {
      const smallMatrixValue = NUMERIC_OPTION(result, 'small_matrix_value') ?? NATIVE_SMALL_MATRIX_VALUE;
      const largeMatrixValue = NUMERIC_OPTION(result, 'large_matrix_value') ?? HIGHS_LARGE_MATRIX_VALUE;
      const comparison = compareReadback(expected, parsed, { smallMatrixValue, largeMatrixValue });
      readback.compared = true;
      readback.ok = comparison.ok;
      readback.differences = comparison.differences.length;
      readback.filtered = comparison.filtered;
      readback.counts = { ...comparison.counts };
      if (!comparison.ok) {
        const first = comparison.differences[0];
        reasons.push(`HiGHS holds a different model than the text states: ${JSON.stringify(comparison.counts)}, ${comparison.filtered} filtered, first ${JSON.stringify(first)}`);
      }
    }
    const unresolved = parsed.matrix.value.find(v => v !== 0 && Math.abs(v) <= HIGHS_SMALL_MATRIX_VALUE);
    if (unresolved !== undefined) reasons.push(`HiGHS kept a matrix entry it cannot resolve: ${unresolved} (at most ${HIGHS_SMALL_MATRIX_VALUE} in magnitude)`);
    if (input.proof.ladder !== null) {
      const fault = parsedLadderFault(parsed, input.proof.ladder);
      if (fault !== null) reasons.push(`the weight ladder HiGHS holds is not proved: ${fault}`);
    }
    if (input.proof.rows.length > 0) {
      const rowIndex = new Map<string, number>();
      parsed.rowNames.forEach((name, i) => rowIndex.set(name, i));
      for (const row of input.proof.rows) {
        allowances.checked++;
        const i = rowIndex.get(row.row);
        const bound = i === undefined ? Number.NaN : row.relation === '>=' ? parsed.rowLower[i] : parsed.rowUpper[i];
        const dominates = Number.isFinite(bound) && (row.relation === '>=' ? ratCmp(ratFromDouble(bound), row.need) <= 0 : ratCmp(ratFromDouble(bound), row.need) >= 0);
        if (!dominates) {
          allowances.violated++;
          reasons.push(`row ${row.row}: the parsed right-hand side ${String(bound)} does not dominate the exact need`);
        }
      }
    }
  }

  // Primal and dual feasibility at most 1e-9; integrality EXACTLY 1e-7 (owner decision 5b, and the Stage 3 follow-up of 2026-10-12): a stricter
  // integrality tolerance is not safer here, it is the setting under which count_presolve_off_wrong_optimal.lp returns a wrong Optimal.
  const declared = { primal_feasibility_tolerance: NATIVE_FEASIBILITY_TOLERANCE, dual_feasibility_tolerance: NATIVE_FEASIBILITY_TOLERANCE } as const;
  const integrality = NUMERIC_OPTION(result, 'mip_feasibility_tolerance');
  const tolerancesInForce = integrality === NATIVE_INTEGRALITY_TOLERANCE && (Object.keys(declared) as (keyof typeof declared)[]).every(name => {
    const value = NUMERIC_OPTION(result, name);
    return value !== null && value <= declared[name];
  });
  if (!tolerancesInForce) reasons.push('the native feasibility tolerances in force are not the declared ones');
  const thresholdsInForce = NUMERIC_OPTION(result, 'small_matrix_value') === NATIVE_SMALL_MATRIX_VALUE
    && NUMERIC_OPTION(result, 'large_matrix_value') === HIGHS_LARGE_MATRIX_VALUE;
  if (!thresholdsInForce) reasons.push('the matrix thresholds in force are not the declared ones');
  const presolve = (result.effectiveOptions as NativeResult['effectiveOptions'] | undefined)?.presolve;
  const presolveOff = presolve === 'off';
  if (!presolveOff) reasons.push(`the solve ran with presolve ${typeof presolve === 'string' ? presolve : 'in an unreported state'}: HiGHS with presolve on has reported a suboptimal point as Optimal, so a presolved solve is a witness at most`);

  return { qualified: reasons.length === 0, reasons, readback, allowances, tolerancesInForce: tolerancesInForce && thresholdsInForce, presolveOff };
}

/**
 * The bound evidence of one solve: the native MIP dual bound (the model's objective IS the oracle's: axis scaling changes columns, not the
 * objective frame), the qualification of the solve and the proved frame error of the model's objective. A model with no integer column has no MIP bound; its
 * optimal LP objective is its own bound (a primal objective of an INTERRUPTED solve, or of a MIP, is never used as one).
 */
export function boundEvidenceOf(proof: ModelProof, result: NativeResult, assessment: NativeAssessment): BoundEvidence {
  let native: number | null = null;
  const dual = result.mipDualBound;
  if (dual !== null && Number.isFinite(dual)) native = dual;
  else if (!result.model.isMip && result.modelStatus.name === 'Optimal' && result.objectiveValue !== null && Number.isFinite(result.objectiveValue)) native = result.objectiveValue;
  return {
    nativeDual: native,
    qualified: assessment.qualified,
    frameError: proof.objective?.frameError ?? 0,
  };
}
