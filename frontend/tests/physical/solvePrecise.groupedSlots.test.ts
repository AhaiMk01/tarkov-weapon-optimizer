// Grouped slots in Precise (docs/stage3/precise-grouped-slots.md): the grouped text may only settle or split a node on an optimum. Whatever else it says,
// the ungrouped texts decide, and a build or a point the grouped text found still counts against them.
// The oracle-backed comparison on random worlds is reference/harness/preciseGroupedSlots.differential.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCompatibilityMap } from '../../src/solver/compatibilityMap';
import type { ModelStatusName, NativeResult } from '../../src/solver/native';
import { preparePhysicalWeapon, prepareSubproblemDomain, specializeCount } from '../../src/solver/physical';
import { nativeSolve } from '../../src/solver/physical/nativeSolve';
import type { SolveFn } from '../../src/solver/physical/nativeSolve';
import { PUBLIC_REASONS } from '../../src/solver/physical/reasons';
import { solvePrecise } from '../../src/solver/physical/solvePrecise';
import type { PreciseContext, PreciseResult } from '../../src/solver/physical/solvePrecise';
import type { ItemLookup, SolveParams } from '../../src/solver/types';
import { gun, lookupOf, mod, slot, trader, WEAPON } from './fixtures';
import { randomTedWorld, randomWorld } from './randomWorlds';

const isGrouped = (lp: string): boolean => lp.includes('gf_in_');
const FAR = (): number => performance.now() + 60_000;

const candidates = ['a', 'b'];
/** Two required slots both hold `a` or `b`; `lock` fills a third and blocks the optional `blocked` slot. */
const lookup: ItemLookup = lookupOf(
  gun(WEAPON, { slots: [
    slot('blocked', candidates), slot('required1', candidates, true), slot('required2', candidates, true), slot('lock-slot', ['lock'], true),
  ] }),
  ['a', mod('a', { ergo: 3, offers: [trader('prapor', 1, 100)] })],
  ['b', mod('b', { ergo: 5, offers: [trader('prapor', 1, 200)] })],
  ['lock', mod('lock', { conflictsSlots: ['blocked'] })],
);
const request: SolveParams = {
  weaponId: WEAPON, itemLookup: lookup, compatibilityMap: buildCompatibilityMap(WEAPON, lookup), ergoWeight: 1, recoilWeight: 0, priceWeight: 0,
};

/** The answer to one solve: the real one, or a tampered one. */
type Answer = (lp: string, seed: number, real: () => Promise<NativeResult>) => Promise<NativeResult>;
async function run(answer: Answer, context: Partial<PreciseContext> = {}): Promise<{ result: PreciseResult; texts: string[] }> {
  const texts: string[] = [];
  const solve: SolveFn = (lp, options, extras) => {
    texts.push(lp);
    return answer(lp, Number(options.random_seed), () => nativeSolve(lp, options, extras));
  };
  return { result: await solvePrecise({ params: request, deadline: FAR(), solve, ...context }), texts };
}
const honest: Answer = (_lp, _seed, real) => real();
const stoppedAs = (real: NativeResult, code: number, name: ModelStatusName): NativeResult => ({ ...real, modelStatus: { code, name }, colValues: null });
const partsOf = (result: PreciseResult): string[] => (result.kind === 'build' ? result.best.build.placements.map(p => p.itemId).sort() : []);
const OPTIMUM = ['b', 'b', 'lock'];

test('a plain and a TrueErgo request settle on the grouped text alone; floor queries and integer-only runs never use it', async () => {
  for (const params of [request, { ...request, useTrueErgo: true }]) {
    const { result, texts } = await run(honest, { params });
    assert.ok(result.kind === 'build' && result.certified);
    assert.deepEqual(partsOf(result), OPTIMUM);
    assert.ok(texts.length > 0 && texts.every(isGrouped));
    assert.equal(result.summary.telemetry.groupedSlotFallbacks, 0);
  }
  for (const context of [{ groupSlots: false }, { stopAtFirstWitness: true }, { edgeIntegrality: 'integer' as const }]) {
    const { result, texts } = await run(honest, context);
    assert.equal(result.kind, 'build');
    assert.ok(texts.length > 0 && !texts.some(isGrouped), JSON.stringify(context));
  }
});

test('an Infeasible grouped text proves nothing: the ungrouped texts find and prove the optimum, or prove the request empty themselves', async () => {
  const lying = await run(async (lp, _seed, real) => (isGrouped(lp) ? stoppedAs(await real(), 8, 'Infeasible') : real()));
  assert.ok(lying.result.kind === 'build' && lying.result.certified);
  assert.deepEqual(partsOf(lying.result), OPTIMUM);

  // Both caps can be met alone, and only a solve sees that no build meets both.
  const { ergonomics, spend } = lying.result.best.stats;
  const empty = await run(honest, { params: { ...request, minErgonomics: ergonomics, maxPrice: spend - 50 } });
  assert.equal(empty.result.kind, 'empty');
  assert.ok(isGrouped(empty.texts[0]));
  assert.equal(empty.texts.filter(lp => !isGrouped(lp)).length, 2, 'the two verdicts that prove it are ungrouped');
});

test('a build the grouped text found refutes what the ungrouped texts then agree on: a false Infeasible, or a false lower optimum', async () => {
  const n = `n_${preparePhysicalWeapon(lookup, WEAPON).templateIndexOf('b')}`;
  const lies: Record<string, (lp: string, real: () => Promise<NativeResult>) => Promise<NativeResult>> = {
    infeasible: async (_lp, real) => stoppedAs(await real(), 8, 'Infeasible'),
    'no b': async (lp, real) => {
      const truth = await real();
      const wrong = await nativeSolve(lp.replace('\nBounds\n', `\n  lie: 1 ${n} = 0\nBounds\n`), { presolve: 'off' });
      assert.deepEqual(wrong.colNames, truth.colNames);
      return { ...truth, colValues: wrong.colValues, objectiveValue: wrong.objectiveValue, mipDualBound: wrong.mipDualBound };
    },
  };
  for (const [name, lie] of Object.entries(lies)) {
    // The second grouped opinion runs out of time, so the grouped text settles nothing, but its first opinion holds a verified build.
    const { result, texts } = await run(async (lp, seed, real) => {
      if (!isGrouped(lp)) return lie(lp, real);
      return seed === 0 ? real() : stoppedAs(await real(), 13, 'TimeLimit');
    });
    assert.ok(texts.some(lp => !isGrouped(lp)), name);
    assert.ok(result.kind === 'build' && !result.certified, `${name}: ${result.kind}`);
    assert.deepEqual(partsOf(result), OPTIMUM, name);
    assert.equal(result.outcome.reason, PUBLIC_REASONS.requiredProofPrerequisiteUnavailable, name);
    assert.equal(result.summary.bounds.upper, null, `${name}: a refuted bound is not published`);
  }
});

test('a grouped placement the validator rejects leaves the node to the ungrouped texts, uncut; a deadline that passes meanwhile does not hide the rejection', async () => {
  const blueprint = preparePhysicalWeapon(lookup, WEAPON);
  const model = specializeCount(blueprint, prepareSubproblemDomain(blueprint, lookup, request), request);
  const forms = [model.groupedSlotRelaxation('tight'), model.groupedSlotRelaxation('plain')];
  const blockedOf = (raw: number): boolean => blueprint.slotConflictsOf(blueprint.templateIndexOf('lock')).includes(raw);
  const n = `n_${blueprint.templateIndexOf('b')}`;
  const rejectedPoint = async (lp: string, real: NativeResult): Promise<NativeResult> => {
    const grouped = forms.find(form => form?.text === lp);
    assert.ok(grouped);
    assert.ok(real.colNames && real.colValues);
    const names = [...real.colNames];
    // Raise one flow and one count together: the choice whose lift puts a third part into the slot the lock blocks.
    for (const flow of names.filter(name => name.startsWith('gf_'))) {
      const colValues = real.colValues.slice();
      colValues[names.indexOf(flow)] += 1;
      colValues[names.indexOf(n)] += 1;
      const lifted = grouped.expand(Object.fromEntries(names.map((name, j) => [name, colValues[j]])), 1e-6);
      if (lifted && Object.entries(lifted).some(([name, v]) => name.startsWith('e_') && v > 0 && blockedOf(Number(name.split('_')[1])))) return { ...real, colValues };
    }
    throw new Error('no flow lifts into the blocked slot');
  };
  const tamper: Answer = async (lp, _seed, real) => (isGrouped(lp) ? rejectedPoint(lp, await real()) : real());
  const { result, texts } = await run(tamper);
  assert.ok(result.kind === 'build' && result.certified);
  assert.deepEqual(partsOf(result), OPTIMUM);
  assert.ok(texts.every(lp => !lp.includes('nogood_')), 'a grouped rejection never becomes a cut');

  let late = 0;
  const stopped = await run(async (lp, seed, real) => {
    const answer = await tamper(lp, seed, real);
    late = 120_000;
    return answer;
  }, { now: () => performance.now() + late });
  assert.equal(stopped.result.kind, 'incomplete');
  assert.equal(stopped.result.outcome.reason, PUBLIC_REASONS.independentBuildValidationFailed);
});

test('the grouped text differs from the relaxed one only in its assignment rows and columns, so every row the proof layer pads is the same (seeded worlds)', () => {
  const shared = (lp: string): string[] => lp.split('\n').filter(line => !/\b(e|gf)_\d+_\d+\b/.test(line));
  let models = 0;
  let padded = 0;
  for (let k = 1; k <= 60; k++) {
    for (const { lookup: itemLookup, params } of [randomWorld(k), randomTedWorld(k)]) {
      const blueprint = preparePhysicalWeapon(itemLookup, WEAPON);
      const domain = prepareSubproblemDomain(blueprint, itemLookup, params);
      if (domain.empty) continue;
      const model = specializeCount(blueprint, domain, params);
      const grouped = model.groupedSlotRelaxation();
      if (grouped === null) continue;
      const lines = shared(grouped.text);
      assert.deepEqual(lines, shared(model.lpRelaxedEdges()), `world ${k}`);
      assert.ok(model.proof);
      for (const { row } of model.proof.rows) assert.ok(lines.some(line => line.trimStart().startsWith(`${row}: `)), `world ${k}: ${row}`);
      models++;
      padded += model.proof.rows.length;
    }
  }
  assert.ok(models > 50 && padded > 40, `${models} models, ${padded} padded rows`);
});
