// A weight node with a chord does not restrict the weight (src/solver/physical/specializeFast.ts, docs/proofs/count-model.md section 19). What its model may
// claim, checked against the independent oracle (reference/oracle), which lists every accepted build of every ledger fixture, made heavy enough for the
// penalty to matter:
//   - the optimum of a node is at least the exact score of every build whose weight lies in the node, and `Infeasible` means there is none;
//   - a build from outside the node is never credited with more than its exact score, so one that wins the node closes it;
//   - the optimum is exactly the best build under max(0, chord): nothing else was relaxed.
// The search that uses these nodes returns the oracle's optimum in aprioriBound.test.ts and in the differential harness.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LEDGER } from '../../reference/ledger/index';
import type { LedgerCase } from '../../reference/ledger/index';
import { OUT_OF_SCOPE_CASES } from '../../reference/harness/scoreboard';
import { toProduction } from '../../reference/harness/toProduction.differential';
import { runOracle, type ReferenceFixture, type ReferenceRequest } from '../../reference/oracle/index';
import { buildCompatibilityMap } from '../../src/solver/compatibilityMap';
import type { SolveParams } from '../../src/solver/types';
import { computeActiveBounds, prepareSubproblemDomain, specializeCount } from '../../src/solver/physical';
import { ratToNumber } from '../../src/solver/physical/exact';
import { getPhysicalBlueprint, solvePrecise } from '../../src/solver/physical/solvePrecise';
import { modelledPenalty } from '../../src/solver/physical/spatial';
import type { NativeResult } from '../../src/solver/native';
import { nativeSolve, type SolveFn } from '../../src/solver/physical/nativeSolve';
import { gun, lookupOf, mod, slot, WEAPON } from './lpFixtures';
import { solveLp, STRICT_OPTIONS } from './lpHarness';

/** Presolve off, as production solves: with presolve on, the pinned build calls the node [6, 10] of `outsideWinner` below infeasible. */
const PRODUCTION_OPTIONS = { ...STRICT_OPTIONS, presolve: 'off' } as const;

const heavy = (fixture: ReferenceFixture): ReferenceFixture => ({
  ...fixture,
  weapons: fixture.weapons.map(w => ({ ...w, weightKg: (w.weightKg ?? 0) + 2, ergonomics: (w.ergonomics ?? 0) + 45 })),
  items: fixture.items.map(i => ({ ...i, weightKg: 3 * (i.weightKg ?? 0) + 0.7, ergonomics: (i.ergonomics ?? 0) + 12 })),
});
const CASES = LEDGER.filter(c => !Object.hasOwn(OUT_OF_SCOPE_CASES, c.id) && c.todo === undefined);
const WEIGHTS = { e: 1, r: 0.5, p: 0.01 };
const requestOf = (c: LedgerCase, preventOverswing: boolean): ReferenceRequest => ({
  ...c.request, use_true_ergo: true, prevent_overswing: preventOverswing, ergo_weight: WEIGHTS.e, recoil_weight: WEIGHTS.r, price_weight: WEIGHTS.p,
  use_tchebycheff: false, ideal_point: null,
});

test('every node of every heavy ledger fixture: its optimum covers the builds inside, credits no outside build beyond its exact score, and relaxes nothing else', { timeout: 600_000 }, async t => {
  const seen = { nodes: 0, chords: 0, outsideWins: 0, relaxed: 0, infeasible: 0 };
  for (const c of CASES) {
    const fixture = heavy(c.fixture);
    const oracle = runOracle(fixture, requestOf(c, false));
    if (!oracle.complete) continue;
    const builds = oracle.builds.map(b => ({ weight: b.stats.weight, w: ratToNumber(b.stats.weight), ted: ratToNumber(b.stats.ted), eff: ratToNumber(b.stats.effectiveErgonomics), score: ratToNumber(b.score) }));
    for (const preventOverswing of [false, true]) {
      const inputs = toProduction(fixture, requestOf(c, preventOverswing), { preciseMode: true });
      if (inputs.unsupported.length > 0) continue;
      const { params } = inputs;
      const blueprint = getPhysicalBlueprint(params.itemLookup, params.weaponId, params.physicalOptions);
      const domain = prepareSubproblemDomain(blueprint, params.itemLookup, params);
      if (domain.empty) continue;
      const active = computeActiveBounds(blueprint, domain).weight;
      const cuts = [...new Set([active.lo, ...builds.map(b => b.w).filter((_, k) => k % Math.ceil(builds.length / 4) === 0), active.hi])].filter(w => w >= active.lo && w <= active.hi).sort((a, b) => a - b);
      const nodes = [{ lo: active.lo, hi: active.hi }, ...cuts.slice(1).map((hi, k) => ({ lo: cuts[k], hi })), { lo: 2.9, hi: 3.4 }].filter(n => n.lo < n.hi && n.lo <= active.hi && n.hi >= active.lo);
      for (const { lo, hi } of nodes) {
        const label = `${c.id} po ${preventOverswing} [${lo}, ${hi}]`;
        const model = specializeCount(blueprint, domain, params, { weightMin: lo, weightMax: hi });
        const { spatial } = model;
        assert.ok(spatial, label);
        const line = spatial.penalty.line;
        const chord = spatial.penalty.kind === 'secant';
        const inside = (w: number): boolean => w >= spatial.weightMin && w <= spatial.weightMax;
        const credited = builds.map(b => ({ ...b, tedInNode: b.eff - ratToNumber(modelledPenalty(line, b.weight)) }))
          .map(b => ({ ...b, scoreInNode: b.score + WEIGHTS.e * (b.tedInNode - b.ted) }));
        for (const b of credited) {
          if (inside(b.w)) assert.ok(b.scoreInNode >= b.score - 1e-9, `${label}: the build of ${b.w} kg is inside and undervalued`);
          else if (chord) assert.ok(b.scoreInNode <= b.score + 1e-9, `${label}: the build of ${b.w} kg is outside and credited ${b.scoreInNode - b.score} too much`);
        }
        // Prevent Overswing asks TED >= 0 of the node's TED, not of the exact one.
        const allowed = credited.filter(b => (chord || inside(b.w)) && (!preventOverswing || b.tedInNode >= -1e-9));
        const solution = await solveLp(model.lp(), PRODUCTION_OPTIONS);
        seen.nodes++;
        if (chord) seen.chords++;
        if (allowed.length === 0) {
          assert.equal(solution.status, 'Infeasible', label);
          seen.infeasible++;
          continue;
        }
        assert.equal(solution.status, 'Optimal', label);
        const want = allowed.reduce((a, b) => (b.scoreInNode > a.scoreInNode ? b : a));
        assert.ok(Math.abs(solution.objective - want.scoreInNode) <= 1e-6 * Math.max(1, Math.abs(want.scoreInNode)), `${label}: optimum ${solution.objective}, the best build under the node's line ${want.scoreInNode}`);
        const covered = builds.filter(b => inside(b.w) && (!preventOverswing || b.ted >= 0));
        for (const b of covered) assert.ok(solution.objective >= b.score - 1e-6, `${label}: optimum ${solution.objective} below the build of ${b.w} kg with ${b.score}`);
        if (!inside(want.w)) seen.outsideWins++;
        if (want.scoreInNode > want.score + 1e-6) seen.relaxed++;
      }
    }
  }
  t.diagnostic(JSON.stringify(seen));
  assert.ok(seen.chords > 200 && seen.outsideWins > 20 && seen.relaxed > 20, `the fixtures exercise every kind of node: ${JSON.stringify(seen)}`);
});

/**
 * Builds of 3, 6 and 10 kg. `relaxed` (6 kg, a large recoil reduction) wins the root on its chord but overswings exactly (45 - 50), so the root is split at 6 kg.
 * In [6, 10] the exact end of the chord rules it out, and `valid` (3 kg, TED 40) wins from outside: the chord 5 W + 20 leaves it TED 5, 35 below its exact TED.
 */
const outsideWinner = (): SolveParams => {
  const itemLookup = lookupOf(
    gun(WEAPON, { weight: 1, ergo: 0, slots: [slot('choice', ['valid', 'relaxed', 'wide'], true)] }),
    ['valid', mod('valid', { weight: 2, ergo: 40 })], ['relaxed', mod('relaxed', { weight: 5, ergo: 45, recoil: -0.5 })], ['wide', mod('wide', { weight: 9, ergo: 0 })],
  );
  return { weaponId: WEAPON, itemLookup, compatibilityMap: buildCompatibilityMap(WEAPON, itemLookup), ergoWeight: 1, recoilWeight: 1, priceWeight: 0, fleaAvailable: true, useTrueErgo: true, preventOverswing: true };
};
/** Is this a text of the node [6, 10]? Told by the slope of its chord, 300 / 60 = 5. */
const isHeavyNode = (lp: string): boolean => Math.abs(Number(/ted_def: 1 ted - 1 eff_ergo \+ (\S+) weight/.exec(lp)?.[1]) - 5) < 1e-6;

test('Precise keeps its certificate when a build from outside wins a node with a bound far below the exact score of that build', async () => {
  const params = outsideWinner();
  const blueprint = getPhysicalBlueprint(params.itemLookup, WEAPON);
  const node = specializeCount(blueprint, prepareSubproblemDomain(blueprint, params.itemLookup, params), params, { weightMin: 6, weightMax: 10 });
  const heavyNode = await solveLp(node.lp(), PRODUCTION_OPTIONS);
  assert.ok(Math.abs(heavyNode.values.weight - 3) < 1e-9 && Math.abs(heavyNode.objective - 5) < 1e-6, `the node [6, 10] is won at ${heavyNode.values.weight} kg with ${heavyNode.objective}`);

  // The second solver stops the first try of that node on a limit: its build is kept while the node's next text settles it.
  let stopped = 0;
  const limited: SolveFn = async (lp, options, extras) => {
    const real = await nativeSolve(lp, options, extras);
    if (!isHeavyNode(lp) || stopped > 0) return real;
    stopped++;
    return { ...real, modelStatus: { code: 13, name: 'TimeLimit' } } as NativeResult;
  };
  for (const [label, solve] of [['every solve finishes', nativeSolve], ['the build is kept across the fallback', limited]] as const) {
    const result = await solvePrecise({ params, deadline: performance.now() + 60_000, solve });
    assert.equal(result.kind, 'build', label);
    if (result.kind !== 'build') return;
    assert.deepEqual(result.best.build.placements.map(p => p.itemId), ['valid'], label);
    assert.equal(result.best.score, 40, label);
    assert.equal(result.certified, true, `${label}: ${result.reason ?? ''}`);
    assert.deepEqual([result.summary.bounds.lower, result.summary.telemetry.unqualifiedSolves], [40, 0], label);
  }
  assert.equal(stopped, 1);
});
