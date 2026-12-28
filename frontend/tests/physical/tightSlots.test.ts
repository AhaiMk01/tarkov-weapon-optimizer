// The tight grouped text (docs/stage3/model-tightening.md, docs/proofs/count-model.md section 22): the same optimum as the relaxed-edge text, a lift that
// is a point of the untightened integer text, and in Precise a stage that can only settle a node: whatever else it says, the plain grouped text decides.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCompatibilityMap } from '../../src/solver/compatibilityMap';
import { parseLpText, type NativeResult } from '../../src/solver/native';
import { columnValuesFromStructured, preparePhysicalWeapon, prepareSubproblemDomain, specializeCount } from '../../src/solver/physical';
import { nativeSolve, nativeSolveOptions } from '../../src/solver/physical/nativeSolve';
import { solvePrecise } from '../../src/solver/physical/solvePrecise';
import type { ItemLookup, SolveParams } from '../../src/solver/types';
import { gun, lookupOf, mod, slot, trader, WEAPON } from './fixtures';
import { randomTedWorld, randomWorld } from './randomWorlds';

const modelOf = (itemLookup: ItemLookup, params: SolveParams) => {
  const blueprint = preparePhysicalWeapon(itemLookup, WEAPON);
  const domain = prepareSubproblemDomain(blueprint, itemLookup, params);
  return domain.empty ? null : specializeCount(blueprint, domain, params);
};

test('the tight text differs from the relaxed one only in its assignment and conflict rows, has the same optimum, and lifts to a point of the integer text (seeded worlds)', async () => {
  const rest = (lp: string): unknown[] => parseLpText(lp).rows.filter(({ name }) => !/^(in|slot|req|gf_in|gf_slot|tconf|sconf|zup|zlo)_/.test(name));
  const options = { ...nativeSolveOptions(1e-9), presolve: 'off' } as const;
  let models = 0;
  let padded = 0;
  let lifted = 0;
  for (let k = 1; k <= 60; k++) {
    for (const { lookup: itemLookup, params } of [randomWorld(k), randomTedWorld(k)]) {
      const model = modelOf(itemLookup, params);
      if (model === null) continue;
      const grouped = model.groupedSlotRelaxation('tight');
      if (grouped === null) continue;
      assert.deepEqual(rest(grouped.text), rest(model.lpRelaxedEdges()), `world ${k}`);
      assert.ok(model.proof);
      for (const { row } of model.proof.rows) assert.ok(grouped.text.includes(`\n  ${row}: `), `world ${k}: ${row}`);
      models++;
      padded += model.proof.rows.length;

      const [a, b] = [await nativeSolve(grouped.text, options), await nativeSolve(model.lpRelaxedEdges(), options)];
      assert.equal(a.modelStatus.name, b.modelStatus.name, `world ${k}`);
      if (a.objectiveValue === null || b.objectiveValue === null || a.modelStatus.name !== 'Optimal') continue;
      assert.ok(Math.abs(a.objectiveValue - b.objectiveValue) <= 1e-7 * Math.max(1, Math.abs(b.objectiveValue)), `world ${k}`);
      const point = grouped.expand(columnValuesFromStructured(a.colNames, a.colValues), 1e-6);
      if (point === null) continue;
      lifted++;
      // A presence column the merged conflict rows do not need is read off its count.
      const valueOf = (name: string): number => point[name] ?? (/^z_\d+$/.test(name) ? Math.min(1, Math.round(point[name.replace('z_', 'n_')])) : Number.NaN);
      const integer = parseLpText(model.lp());
      for (const { name, lower, upper } of integer.columns) assert.ok(valueOf(name) >= lower - 1e-6 && valueOf(name) <= upper + 1e-6, `world ${k}: ${name}`);
      for (const { name, terms, lower, upper } of integer.rows) {
        let activity = 0;
        for (const [column, coefficient] of terms) activity += coefficient * valueOf(column);
        const slack = 1e-6 * Math.max(1, ...terms.map(([, coefficient]) => Math.abs(coefficient)));
        assert.ok(activity >= lower - slack && activity <= upper + slack, `world ${k}: ${name}`);
      }
    }
  }
  assert.ok(models > 50 && padded > 40 && lifted > 40, `${models} models, ${padded} padded rows, ${lifted} lifted points`);
});

/** Every part of the `handguard` slot excludes `grip`: one merged row instead of one per part. */
const lookup: ItemLookup = lookupOf(
  gun(WEAPON, { slots: [slot('handguard', ['h1', 'h2', 'h3']), slot('foregrip', ['grip', 'stub'])] }),
  ...['h1', 'h2', 'h3'].map((id, i) => [id, mod(id, { ergo: 4 + i, conflictsItems: ['grip'], offers: [trader('prapor', 1, 100)] })] as [string, ReturnType<typeof mod>]),
  ['grip', mod('grip', { ergo: 5, offers: [trader('prapor', 1, 100)] })],
  ['stub', mod('stub', { ergo: 1, offers: [trader('prapor', 1, 100)] })],
);
const request: SolveParams = {
  weaponId: WEAPON, itemLookup: lookup, compatibilityMap: buildCompatibilityMap(WEAPON, lookup), ergoWeight: 1, recoilWeight: 0, priceWeight: 0,
};

test('Precise asks the tight text first and settles on it; when it answers nothing useful, the plain grouped text settles the node as before', async () => {
  const model = modelOf(lookup, request);
  const tight = model?.groupedSlotRelaxation('tight')?.text;
  const plain = model?.groupedSlotRelaxation('plain')?.text;
  assert.ok(tight && plain && tight !== plain);
  const lies: Record<string, (real: NativeResult) => NativeResult> = {
    honest: real => real,
    infeasible: real => ({ ...real, modelStatus: { code: 8, name: 'Infeasible' }, colValues: null }),
    'proof withheld': real => ({ ...real, readStatus: 'warning' }),
    'no build': real => ({ ...real, colValues: real.colValues && Float64Array.from(real.colValues, v => v + 1) }),
  };
  for (const [name, lie] of Object.entries(lies)) {
    const texts: string[] = [];
    const result = await solvePrecise({
      params: request, deadline: performance.now() + 60_000,
      solve: async (lp, options, extras) => {
        texts.push(lp);
        const real = await nativeSolve(lp, options, extras);
        return lp === tight ? lie(real) : real;
      },
    });
    assert.ok(result.kind === 'build' && result.certified, name);
    assert.deepEqual(result.best.build.placements.map(p => p.itemId).sort(), ['h3', 'stub'], name);
    assert.equal(texts[0], tight, name);
    assert.deepEqual([...new Set(texts)], name === 'honest' ? [tight] : [tight, plain], name);
  }
});

test('a build the tight text found refutes a false lower optimum the plain grouped text then agrees on', async () => {
  const model = modelOf(lookup, request);
  const tight = model?.groupedSlotRelaxation('tight')?.text;
  const n = `n_${preparePhysicalWeapon(lookup, WEAPON).templateIndexOf('h3')}`;
  const result = await solvePrecise({
    params: request, deadline: performance.now() + 60_000,
    solve: async (lp, options, extras) => {
      const real = await nativeSolve(lp, options, extras);
      // The second opinion on the tight text runs out of time: it settles nothing, but its first opinion holds a verified build.
      if (lp === tight) return options.random_seed === 0 ? real : { ...real, modelStatus: { code: 13, name: 'TimeLimit' }, colValues: null };
      const wrong = await nativeSolve(lp.replace('\nBounds\n', `\n  lie: 1 ${n} = 0\nBounds\n`), { presolve: 'off' });
      return { ...real, colValues: wrong.colValues, objectiveValue: wrong.objectiveValue, mipDualBound: wrong.mipDualBound };
    },
  });
  assert.ok(result.kind === 'build' && !result.certified);
  assert.ok(result.best.build.placements.some(p => p.itemId === 'h3'));
  assert.equal(result.summary.bounds.upper, null);
});
