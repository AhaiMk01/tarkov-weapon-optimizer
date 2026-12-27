// Production Precise end to end on seeded worlds against the exhaustive oracle, with grouped slots (the default) and without them
// (docs/stage3/precise-grouped-slots.md). What the search proves must match the oracle: a proved build its maximum, `empty` an empty set. (The published
// certificate is weaker where a MOA limit decides, so the test reads the search's own claim.) Grouping may not lose a proof the ungrouped texts reach.
//
// PRECISE_WORLDS (default 40) is the number of worlds of each family, PRECISE_WORLDS_SEED (default 0) shifts the seeds, so shards can run side by side.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { SolveParams } from '../../src/solver/types';
import { runOracle, toNumber } from '../oracle/index';
import { adversarialCase } from './acyclicFastWorlds.differential';
import { generateCase } from './lpFuzz.differential';
import { detectUnsupported, toProduction } from './toProduction.differential';

interface PreciseRun {
  kind: 'build' | 'empty' | 'incomplete';
  best?: { score: number };
  /** Only on a build: its score is proved within the tolerance. */
  certified?: boolean;
  summary: { bounds: { upper: number | null }; telemetry: Record<'groupedSlotSolves' | 'groupedSlotFallbacks' | 'relaxedEdgeSolves', number> };
}
interface PreciseLike {
  solvePrecise(context: { params: SolveParams; deadline: number; payoffEndpoint?: boolean }): Promise<PreciseRun>;
}
const SOLVE_PRECISE = '../../src/solver/physical/solvePrecise.ts';

const WORLDS = Number(process.env.PRECISE_WORLDS ?? 40);
const SHIFT = Number(process.env.PRECISE_WORLDS_SEED ?? 0);
const TOLERANCE = 1e-9;

const FAMILIES = [
  { label: 'lpFuzz', first: 50_000_000, draw: generateCase },
  { label: 'adversarial MOA', first: 60_000_000, draw: (seed: number) => adversarialCase(seed, { moa: true, bigAccuracy: true }) },
] as const;

for (const family of FAMILIES) {
  test(`${family.label}: every Precise proof matches the oracle, with and without grouped slots (${WORLDS} worlds)`, { timeout: 60 * 60_000 }, async t => {
    const { solvePrecise } = (await import(SOLVE_PRECISE)) as PreciseLike;
    const wrong: string[] = [];
    const lost: string[] = [];
    const tally = { checked: 0, empty: 0, grouped: 0, settledGrouped: 0, certified: 0, certifiedUngrouped: 0, gained: 0, ungated: 0 };
    for (let seed = family.first + SHIFT; seed < family.first + SHIFT + WORLDS; seed++) {
      const { fixture, request } = family.draw(seed);
      const oracle = runOracle(fixture, request, { maxBuilds: 60_000 });
      if (!oracle.complete || detectUnsupported(fixture, request).length > 0) {
        tally.ungated++;
        continue;
      }
      const { params } = toProduction(fixture, request, { preciseMode: true, objectiveTolerance: TOLERANCE });
      const optimum = oracle.maxScore === null ? null : toNumber(oracle.maxScore);
      const slack = TOLERANCE + 1e-9 * Math.max(1, Math.abs(optimum ?? 0));
      const certified: boolean[] = [];
      let cyclic = false;
      for (const payoffEndpoint of [false, true]) {
        let run: PreciseRun;
        try {
          run = await solvePrecise({ params, deadline: performance.now() + 30_000, payoffEndpoint });
        } catch (error) {
          if ((error as { code?: string }).code !== 'CYCLIC_PART_GRAPH') throw error;
          cyclic = true;
          break;
        }
        const label = `seed ${seed} ${payoffEndpoint ? 'ungrouped' : 'grouped'}: ${run.kind}, proved ${run.certified}, score ${run.best?.score}, bound ${run.summary.bounds.upper}; oracle ${optimum}`;
        if (run.kind === 'empty' && !oracle.empty) wrong.push(label);
        if (run.kind === 'build' && (optimum === null || run.best!.score > optimum + slack)) wrong.push(label);
        if (run.certified === true && (optimum === null || run.best!.score < optimum - slack)) wrong.push(label);
        if (run.summary.bounds.upper !== null && optimum !== null && run.summary.bounds.upper < optimum - slack) wrong.push(label);
        certified.push(run.kind === 'empty' || run.certified === true);
        const { groupedSlotSolves, groupedSlotFallbacks } = run.summary.telemetry;
        if (payoffEndpoint) assert.equal(groupedSlotSolves, 0, label);
        else if (groupedSlotSolves > 0) {
          tally.grouped++;
          if (groupedSlotFallbacks < groupedSlotSolves) tally.settledGrouped++;
        }
      }
      if (cyclic) {
        tally.ungated++;
        continue;
      }
      tally.checked++;
      if (oracle.empty) tally.empty++;
      if (certified[0]) tally.certified++;
      if (certified[1]) tally.certifiedUngrouped++;
      if (certified[0] && !certified[1]) tally.gained++;
      if (!certified[0] && certified[1]) lost.push(`seed ${seed}`);
    }
    t.diagnostic(JSON.stringify(tally));
    assert.deepEqual(wrong, []);
    assert.deepEqual(lost, []);
    assert.ok(tally.checked >= WORLDS / 4 && tally.settledGrouped > 0, 'the worlds exercise the grouped texts');
  });
}
