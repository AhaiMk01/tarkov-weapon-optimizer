// The weight ladder (src/solver/physical/ladder.ts, docs/proofs/count-model.md section 23): one model states the weight penalty as an incremental
// piecewise-linear lower envelope, so a wrong or short ladder would publish a false certificate. Two layers are tested: the ladder itself in exact rationals,
// and the proof on the rows HiGHS holds. Faults are planted in the emitted text AND in the text it is compared with, so the readback agrees and only the
// ladder proof can refuse the solve.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getNativeHighs, parseLpText } from '../../src/solver/native';
import { computeActiveBounds, prepareSubproblemDomain, specializeCount } from '../../src/solver/physical';
import { ratCmp, ratFromDouble } from '../../src/solver/physical/exact';
import { ladderPenalty, MIN_RUNG, penaltyLadder, proveLadder, type PenaltyLadder } from '../../src/solver/physical/ladder';
import { assessNativeResult } from '../../src/solver/physical/nativeProof';
import { nativeSolveOptions } from '../../src/solver/physical/nativeSolve';
import { getPhysicalBlueprint } from '../../src/solver/physical/solvePrecise';
import { exactWeightPenalty } from '../../src/solver/physical/spatial';
import type { SolveParams } from '../../src/solver/types';
import { gun, lookupOf, mod, slot, WEAPON } from './lpFixtures';
import { randomTedWorld } from './randomWorlds';

const RANGES: [string, number, number][] = [
  ['all free', 1, 2.5], ['up to 3 kg', 1, 3], ['a point', 2, 2], ['a point at the knee', 3, 3], ['a sliver below the knee', 3 - 1e-9, 3], ['across the knee', 2, 6], ['a sliver above the knee', 3, 3 + 4e-6], ['a sliver across the knee', 3 - 1e-9, 3 + 1e-9],
  ['above the knee', 4.2, 9.7], ['a point above the knee', 5.1, 5.1], ['heavy', 0.4, 40],
];

test('a ladder never charges more than the penalty, covers its range, and charges nothing up to 3 kg', () => {
  for (const [name, lo, hi] of RANGES) {
    for (const [rungs, extra] of [[1, []], [8, []], [8, [3.4, 5.1, hi, lo, hi - MIN_RUNG / 2]]] as [number, number[]][]) {
      const label = `${name}, ${rungs} rungs, ${extra.length} extra knots`;
      const ladder = penaltyLadder(lo, hi, rungs, extra);
      const proof = proveLadder(ladder, lo, hi);
      assert.ok(proof.knots[proof.knots.length - 1].w >= hi, `${label}: the last knot covers the range`);
      for (let i = 0; i <= 200; i++) {
        const w = ratFromDouble(Math.min(hi, lo + ((hi - lo) * i) / 200));
        assert.ok(ratCmp(ladderPenalty(ladder, w), exactWeightPenalty(w)) <= 0, `${label}: above the penalty at ${lo + ((hi - lo) * i) / 200} kg`);
      }
    }
  }
});

test('a ladder that is no lower envelope of the range is refused, whatever is wrong with it', () => {
  const good = penaltyLadder(2, 6, 4);
  const { knots } = good;
  const knotsWith = (i: number, change: Partial<{ w: number; q: number }>): PenaltyLadder => ({ ...good, knots: knots.map((k, j) => (j === i ? { ...k, ...change } : k)) });
  const faults: [string, PenaltyLadder, RegExp][] = [
    ['the last rung is left out', { ...good, knots: knots.slice(0, -1) }, /below the upper end/],
    ['only the free range', { ...good, knots: knots.slice(0, 1) }, /below the upper end/],
    ['a knot above the penalty', knotsWith(2, { q: knots[2].q + 2 ** -30 }), /above q/],
    ['the free range is charged', knotsWith(0, { q: 2 ** -40 }), /charged/],
    ['the knots are out of order', knotsWith(2, { w: knots[1].w }), /ascending/],
    ['it starts too high', { ...good, base: 2.5, knee: 0.5 }, /starts above/],
    ['the free range ends elsewhere', { ...good, knee: good.knee - 0.25 }, /does not end/],
    ['a rung crosses 3 kg', { base: 2, knee: 0.5, knots: [{ w: 2.5, q: 0 }, ...knots.slice(1)] }, /crosses 3 kg/],
  ];
  for (const [name, ladder, message] of faults) assert.throws(() => proveLadder(ladder, 2, 6), message, name);
  assert.doesNotThrow(() => proveLadder(good, 2, 6));
});

/** Builds of 2, 2.5, 3, 3.5, 5 and 6 kg: the free range, the knee and the rungs are all reachable. */
const lookup = lookupOf(
  gun(WEAPON, { weight: 2, ergo: 50, slots: [slot('a', ['light', 'heavy']), slot('b', ['stock'])] }),
  ['light', mod('light', { ergo: 5, weight: 0.5 })], ['heavy', mod('heavy', { ergo: 20, weight: 3 })], ['stock', mod('stock', { ergo: 15, weight: 1 })],
);

const FLOOR = -5;
/** The integer text of the ladder model and the tight grouped text Precise solves first (section 22). Both are judged against the one proof record. */
function ladderModel() {
  const params = { weaponId: WEAPON, itemLookup: lookup, ergoWeight: 1, recoilWeight: 0, priceWeight: 0, useTrueErgo: true, minTed: FLOOR } as unknown as SolveParams;
  const blueprint = getPhysicalBlueprint(lookup, WEAPON);
  const domain = prepareSubproblemDomain(blueprint, lookup, params);
  const { lo, hi } = computeActiveBounds(blueprint, domain).weight;
  const model = specializeCount(blueprint, domain, params, { weightMin: lo, weightMax: hi, ladder: penaltyLadder(lo, hi, 3) });
  const tight = model.groupedSlotRelaxation('tight')?.text;
  assert.ok(tight !== undefined && tight !== model.groupedSlotRelaxation('plain')?.text, 'the tight text of this world is a text of its own');
  return { texts: { integer: model.lp(), tight }, proof: model.proof };
}
async function assess(lp: string, proof: ReturnType<typeof ladderModel>['proof']) {
  const result = await getNativeHighs().solveStructured(lp, { ...nativeSolveOptions(1e-9), presolve: 'off', time_limit: 60 }, { includeReadback: true });
  return assessNativeResult({ lpText: lp, proof }, result);
}

test('the rows HiGHS holds are proved to be a lower envelope over the whole weight range, and an honest ladder qualifies', async () => {
  const { texts, proof } = ladderModel();
  assert.ok(proof.ladder, 'the model records its ladder');
  for (const [form, lp] of Object.entries(texts)) {
    const assessment = await assess(lp, proof);
    assert.deepEqual(assessment.reasons, [], form);
    assert.equal(assessment.qualified, true, form);
  }
});

/** One change of the text; the pattern must match, so a renamed row cannot turn a fault into a no-op. */
const edit = (pattern: RegExp, change: (...groups: string[]) => string) => (lp: string): string => {
  assert.match(lp, pattern);
  return lp.replace(pattern, (...groups) => change(...(groups as string[])));
};
const FAULTS: [string, (lp: string) => string, RegExp][] = [
  ['a rung charges more than the penalty', edit(/(ted_def: .* \+ )([\d.]+)( lad_s_2)/, (_, a, q, b) => `${a}${Number(q) + 0.5}${b}`), /above q/],
  ['the first rung is charged at once', edit(/(ted_def: .* <= )0/, (_, a) => `${a}-0.25`), /charged/],
  ['the last rung is short, so the heaviest build is lost', edit(/(lad_weight: .* - )([\d.]+)( lad_s_3)/, (_, a, w, b) => `${a}${Number(w) / 2}${b}`), /above q|below the upper end/],
  ['the last rung cannot fill', edit(/0 <= lad_s_3 <= 1/, () => '0 <= lad_s_3 <= 0.5'), /cannot take every value/],
  ['the knee cannot fill', edit(/0 <= lad_free <= 1/, () => '0 <= lad_free <= 0.9'), /cannot take every value/],
  ['the knee is narrower, so a free build is charged', edit(/(lad_weight: 1 weight - )([\d.]+)( lad_free - )([\d.]+)( lad_s_1)/, (_, a, knee, b, rung, c) => `${a}${Number(knee) - 0.25}${b}${Number(rung) + 0.25}${c}`), /crosses 3 kg/],
  ['a rung is made binary', edit(/ {2}base_0 /, () => '  lad_s_1 base_0 '), /not continuous/],
  ['the weight row is relaxed to an inequality', edit(/(lad_weight: .*) = /, (_, a) => `${a} <= `), /not an equality/],
  ['the order of two rungs is dropped', edit(/ lad_open_1: 1 lad_z_1 - 1 lad_s_2 >= 0/, () => ' lad_open_1: 1 lad_z_1 - 1 lad_s_2 >= 0.5'), /another shape/],
  ['the chain ties the wrong rungs', edit(/ lad_full_2: 1 lad_s_2 - 1 lad_z_2/, () => ' lad_full_2: 1 lad_s_1 - 1 lad_z_2'), /another shape/],
  ['another column is charged as weight', edit(/(lad_weight: 1 weight)/, (_, a) => `${a} + 0.5 n_1`), /another shape/],
  ['a ladder column is used in another row', edit(/(rec_mod_def: 1 rec_mod)/, (_, a) => `${a} + 1 lad_free`), /appears in/],
  ['the objective pays for a ladder column', edit(/obj: total_obj/, all => `${all} + 1 lad_free`), /in the objective/],
  ['effective ergonomics has no upper bound', edit(/([\d.]+ <= eff_ergo) <= [\d.]+/, (_, a) => `${a} <= +inf`), /eff_ergo has no finite domain/],
  ['effective ergonomics has no lower bound', edit(/[\d.]+ <= (eff_ergo <= [\d.]+)/, (_, a) => `-inf <= ${a}`), /eff_ergo has no finite domain/],
  ['ted cannot reach the envelope', edit(/<= ted <= [\d.]+/, () => '<= ted <= 40'), /domain of ted/],
];
for (const [name, fault, reason] of FAULTS) {
  test(`a planted ladder fault withholds the bound even though the readback agrees: ${name}`, async () => {
    const { texts, proof } = ladderModel();
    for (const [form, lp] of Object.entries(texts)) {
      const planted = fault(lp);
      assert.notEqual(planted, lp);
      const assessment = await assess(planted, proof);
      assert.equal(assessment.readback.ok, true, `${form}: the text and the model HiGHS holds are the same`);
      assert.equal(assessment.qualified, false, form);
      assert.ok(assessment.reasons.some(r => r.startsWith('the weight ladder HiGHS holds is not proved') && reason.test(r)), `${form}: ${assessment.reasons.join(' | ')}`);
    }
  });
}

test('a floor row HiGHS holds above the asked floor is refused: it could remove a build that meets the floor', async () => {
  const { texts, proof } = ladderModel();
  for (const [form, lp] of Object.entries(texts)) {
    const assessment = await assess(edit(/lim_overswing: 1 ted >= -5/, () => 'lim_overswing: 1 ted >= -4.9')(lp), proof);
    assert.equal(assessment.qualified, false, form);
    assert.ok(assessment.allowances.violated > 0, form);
  }
});

test('the tight text of a ladder model carries every row outside the assignment and conflict rows unchanged, and every proved row (seeded worlds)', () => {
  const rest = (lp: string) => parseLpText(lp).rows.filter(({ name }) => !/^(in|slot|req|gf_in|gf_slot|tconf|sconf|zup|zlo)_/.test(name));
  let models = 0;
  for (let k = 1; k <= 60; k++) {
    const { lookup: itemLookup, params } = randomTedWorld(k);
    const blueprint = getPhysicalBlueprint(itemLookup, params.weaponId);
    const domain = prepareSubproblemDomain(blueprint, itemLookup, params);
    if (domain.empty) continue;
    const { lo, hi } = computeActiveBounds(blueprint, domain).weight;
    const model = specializeCount(blueprint, domain, { ...params, useTrueErgo: true, minTed: -40 }, { weightMin: lo, weightMax: hi, ladder: penaltyLadder(lo, hi, 8) });
    const tight = model.groupedSlotRelaxation('tight')?.text;
    if (tight === undefined) continue;
    const rows = rest(tight);
    assert.deepEqual(rows, rest(model.lpRelaxedEdges()), `world ${k}`);
    const names = new Set(rows.map(({ name }) => name));
    for (const name of ['lad_weight', 'ted_def', 'lim_overswing', ...model.proof.rows.map(({ row }) => row)]) assert.ok(names.has(name), `world ${k}: ${name}`);
    models++;
  }
  assert.ok(models > 20, `${models} models`);
});
