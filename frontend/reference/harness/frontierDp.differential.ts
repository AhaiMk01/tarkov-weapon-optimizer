// The frontier DP against the exhaustive oracle (ADR 0014, decisions 4.1 and 4.3): scores and TED as rationals, no tolerance, plus emptiness and the published
// parts. Floors are placed on reachable TED values, on the doubles next to them, and between them.
//
// Differential helper: may import production code (reference/independenceScan.ts); no non-differential file may import this one.
import type { Rat } from '../../src/solver/physical/exact';
import type { Closure } from '../../src/solver/physical/frontier/closure';
import { FRONTIER_LIMITS, type FrontierLimits } from '../../src/solver/physical/frontier/fuse';
import { fixedGuard } from '../../src/solver/runtimeGuard';
import type { RuntimeGuard } from '../../src/solver/runtimeGuard';
import type { FrontierFallback, SolveParams } from '../../src/solver/types';
import { cmp, codeUnitCompare, eq, fromBinary64, ge, runOracle, toNumber, type AcceptedBuild, type Q, type ReferenceFixture, type ReferenceRequest } from '../oracle/index';
import { checkClosure } from './frontierClosure.differential';
import { toProduction } from './toProduction.differential';

/** `attempt.ts` reaches the native loader, whose types need the DOM library that this project does not have: hence the untyped import. */
const ATTEMPT = '../../src/solver/physical/frontier/attempt.ts';
type Answer = { kind: 'build'; build: { placements: { itemId: string }[] }; stats: { ted: number }; score: Rat } | { kind: 'empty' };
export interface Attempt {
  solve(params: SolveParams): Promise<Answer>;
  closureOf(params: SolveParams): Closure | null;
  release(): void;
}
const { FrontierAttempt } = (await import(ATTEMPT)) as { FrontierAttempt: new (guard: RuntimeGuard, limits: FrontierLimits) => Attempt };
const fallbackOf = (error: unknown): FrontierFallback => {
  const { fallback } = error as { fallback?: FrontierFallback };
  if (fallback === undefined) throw error;
  return fallback;
};

export interface FrontierReport {
  requests: number;
  answers: number;
  empty: number;
  /** Answers at a floor that is exactly the TED of some build. */
  onReachedTed: number;
  closureCombinations: number;
  /** Requests the DP hands to the MILP, by reason. */
  refused: Record<string, number>;
  oracleFailures: string[];
  closureFailures: string[];
}
export const emptyReport = (): FrontierReport => ({ requests: 0, answers: 0, empty: 0, onReachedTed: 0, closureCombinations: 0, refused: {}, oracleFailures: [], closureFailures: [] });

/** Limits no small world meets, so that only the DP itself is tested. */
export const NO_LIMITS: FrontierLimits = {
  stepLabels: Infinity, tableCells: FRONTIER_LIMITS.tableCells, pruneEvery: Infinity, pairs: Infinity, pruneWork: Infinity, milliseconds: 60_000,
};
export const attemptWith = (limits: FrontierLimits = NO_LIMITS): Attempt => new FrontierAttempt(fixedGuard(performance.now() + 120_000, { now: () => performance.now() }), limits);

const partsOf = (placements: readonly { itemId: string }[]): string[] => placements.map(p => p.itemId).sort(codeUnitCompare);

/** The published tie rule: score, TED, lower weight, raw ergonomics, then the shorter and the smaller sorted part list. */
function compareBuilds(a: AcceptedBuild, b: AcceptedBuild): number {
  const byValue = cmp(a.score, b.score) || cmp(a.stats.ted, b.stats.ted) || cmp(b.stats.weight, a.stats.weight) || cmp(a.stats.rawErgonomics, b.stats.rawErgonomics);
  if (byValue !== 0) return byValue;
  const x = partsOf(a.build.placements), y = partsOf(b.build.placements);
  if (x.length !== y.length) return y.length - x.length;
  const at = x.findIndex((id, i) => id !== y[i]);
  return at < 0 ? 0 : codeUnitCompare(y[at], x[at]);
}

function neighbours(x: number): number[] {
  if (x === 0) return [-Number.MIN_VALUE, 0, Number.MIN_VALUE];
  const value = new Float64Array([x]), bits = new BigInt64Array(value.buffer), at = bits[0];
  return [-1n, 0n, 1n].map(step => { bits[0] = at + step; return value[0]; });
}

/** Heavier parts on a heavier receiver, so that the weight penalty of TED decides something. */
export const heavier = (f: ReferenceFixture): ReferenceFixture => ({
  ...f,
  weapons: f.weapons.map(w => ({ ...w, weightKg: (w.weightKg ?? 0) + 2, ergonomics: (w.ergonomics ?? 0) + 45 })),
  items: f.items.map(i => ({ ...i, weightKg: 3 * (i.weightKg ?? 0) + 0.7, ergonomics: (i.ergonomics ?? 0) + 12 })),
});

/** The request without what the first gate refuses, once with the price in the score and once with the recoil caps. */
export function eligibleForms(r: ReferenceRequest): ReferenceRequest[] {
  const base: ReferenceRequest = { ...r, max_price: null, max_moa: null, use_tchebycheff: false, ideal_point: null };
  return [{ ...base, max_recoil_v: null, max_recoil_sum: null }, { ...base, price_weight: 0 }];
}

/** One world under every gear factor and both ergonomics axes, at every floor. */
export async function compareWorld(label: string, fixture: ReferenceFixture, request: ReferenceRequest, report: FrontierReport, options: { closure?: boolean } = {}): Promise<void> {
  for (const gear of [0, -0.15]) for (const trueErgo of [false, true]) {
    const asked = { ...request, equip_ergo_modifier: gear, use_true_ergo: trueErgo }, name = `${label}, gear ${gear}, ${trueErgo ? 'TED' : 'ergonomics'}`;
    const inputs = toProduction(fixture, asked, { preciseMode: true });
    if (inputs.unsupported.length > 0) continue;
    const truth = runOracle(fixture, asked, { maxBuilds: 6_000 });
    if (!truth.complete) continue;
    const attempt = attemptWith();
    const solveAt = async (minTed: number | null): Promise<Answer | null> => {
      try {
        return await attempt.solve({ ...inputs.params, minTed });
      } catch (error) {
        const { cause, detail } = fallbackOf(error);
        if (cause === 'refused') report.refused[detail] = (report.refused[detail] ?? 0) + 1;
        else report.oracleFailures.push(`${name}, floor ${minTed}: ${cause}, ${detail}`);
        return null;
      }
    };
    if (await solveAt(null) === null) continue;
    report.requests++;

    const teds = truth.builds.map(b => b.stats.ted).sort(cmp), reached = teds.length === 0 ? [] : [teds[teds.length >> 1], teds[Math.floor(teds.length * 0.9)], teds[teds.length - 1]];
    for (const floor of [null, -5.22, 0, 5, ...reached.flatMap(t => neighbours(toNumber(t)))]) {
      const got = await solveAt(floor);
      if (got === null) continue;
      report.answers++;
      const fits = truth.builds.filter(b => floor === null || ge(b.stats.ted, fromBinary64(floor)));
      const where = `${name}, floor ${floor}`;
      if (got.kind === 'empty') {
        report.empty++;
        if (fits.length > 0) report.oracleFailures.push(`${where}: no build, the oracle has ${fits.length}`);
        continue;
      }
      if (fits.length === 0) { report.oracleFailures.push(`${where}: a build where the oracle has none`); continue; }
      const want = fits.reduce((a, b) => (compareBuilds(b, a) > 0 ? b : a));
      if (!eq(got.score as Q, want.score)) report.oracleFailures.push(`${where}: score ${toNumber(got.score as Q)} instead of ${toNumber(want.score)}`);
      else if (partsOf(got.build.placements).join() !== partsOf(want.build.placements).join()) report.oracleFailures.push(`${where}: another build of the best score than the tie rule names`);
      if (floor !== null && reached.some(t => eq(t, fromBinary64(floor)))) report.onReachedTed++;
    }
    if (options.closure !== false && gear === 0 && !trueErgo) {
      for (const frontier of attempt.closureOf(inputs.params)?.complete ?? []) {
        const { combinations, failures } = await checkClosure(frontier, { perStep: 3_000 });
        report.closureCombinations += combinations;
        report.closureFailures.push(...failures.map(why => `${name}: ${why}`));
      }
    }
  }
}
