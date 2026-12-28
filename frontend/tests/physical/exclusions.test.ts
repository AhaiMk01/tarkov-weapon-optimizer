// Which templates exclude each other, and the conflict rows made of them (src/solver/physical/exclusions.ts; docs/proofs/count-model.md, Lemma X).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTemplateGraph, preparePhysicalWeapon, prepareSubproblemDomain, type PhysicalBlueprint, type TemplateGraph } from '../../src/solver/physical';
import { conflictCliquesOf } from '../../src/solver/physical/exclusions';
import type { ItemLookup, ModLookupEntry } from '../../src/solver/types';
import { gun, lookupOf, mod, slot, WEAPON } from './fixtures';
import { rng } from './randomWorlds';

function graphOf(lookup: ItemLookup): { blueprint: PhysicalBlueprint; graph: TemplateGraph } {
  const blueprint = preparePhysicalWeapon(lookup, WEAPON);
  return { blueprint, graph: buildTemplateGraph(blueprint, prepareSubproblemDomain(blueprint, lookup, {})) };
}

/** The conflict rows by item id. */
function rowsOf(lookup: ItemLookup): string[][] {
  const { blueprint, graph } = graphOf(lookup);
  return conflictCliquesOf(blueprint, graph).map(clique => clique.map(t => blueprint.templateIds[t]).sort()).sort();
}

/** The installed counts of every tree the slots allow within the copy bounds, conflicts ignored; null when there are more than `limit`. */
function treesOf(graph: TemplateGraph, limit: number): Int32Array[] | null {
  const trees: Int32Array[] = [];
  const counts = new Int32Array(graph.templateCount);
  const place = (open: readonly (typeof graph.slots)[number][]): boolean => {
    if (open.length === 0) return trees.push(counts.slice()) <= limit;
    const [next, ...rest] = open;
    if (!next.required && !place(rest)) return false;
    for (const child of next.candidates) {
      if (counts[child] === graph.maxCopies[child]) continue;
      counts[child]++;
      const more = place([...rest, ...graph.slotsOf[child]]);
      counts[child]--;
      if (!more) return false;
    }
    return true;
  };
  return place(graph.slotsOf[0]) ? trees : null;
}

test('a conflict with every part of one slot is one row', () => {
  assert.deepEqual(rowsOf(lookupOf(
    gun(WEAPON, { slots: [slot('muzzle', ['m1', 'm2', 'm3']), slot('rail', ['r', 'free'])] }),
    ['m1', mod('m1')], ['m2', mod('m2')], ['m3', mod('m3')], ['free', mod('free')],
    ['r', mod('r', { conflictsItems: ['m1', 'm2', 'm3'] })],
  )), [['m1', 'm2', 'm3', 'r']]);
});

test('parts whose only hosts exclude each other exclude each other', () => {
  assert.deepEqual(rowsOf(lookupOf(
    gun(WEAPON, { slots: [slot('barrel', ['b1', 'b2']), slot('rail', ['r'])] }),
    ['b1', mod('b1', { slots: [slot('t1', ['m1'])] })], ['b2', mod('b2', { slots: [slot('t2', ['m2'])] })],
    ['m1', mod('m1')], ['m2', mod('m2')],
    ['r', mod('r', { conflictsItems: ['m1', 'm2'] })],
  )), [['m1', 'm2', 'r']], 'm1 needs b1 and m2 needs b2');
});

test('a conflict the slots already rule out needs no row', () => {
  assert.deepEqual(rowsOf(lookupOf(
    gun(WEAPON, { slots: [slot('muzzle', ['m1', 'm2'])] }), ['m1', mod('m1', { conflictsItems: ['m2'] })], ['m2', mod('m2')],
  )), []);
});

test('parts of one slot do not exclude each other when the slot can exist twice, or when they fit a second slot', () => {
  const twice = (hosts: string[]): ItemLookup => lookupOf(
    gun(WEAPON, { slots: [...hosts.map((id, k) => slot(`host${k}`, [id])), slot('rail', ['r'])] }),
    ['h', mod('h', { slots: [slot('top', ['x', 'y'])] })], ['x', mod('x')], ['y', mod('y')],
    ['r', mod('r', { conflictsItems: ['x', 'y'] })],
  );
  assert.deepEqual(rowsOf(twice(['h'])), [['r', 'x', 'y']]);
  assert.deepEqual(rowsOf(twice(['h', 'h'])), [['r', 'x'], ['r', 'y']], 'two hosts hold x and y');
  assert.deepEqual(rowsOf(lookupOf(
    gun(WEAPON, { slots: [slot('s1', ['x', 'y']), slot('s2', ['x']), slot('rail', ['r'])] }), ['x', mod('x')], ['y', mod('y')],
    ['r', mod('r', { conflictsItems: ['x', 'y'] })],
  )), [['r', 'x'], ['r', 'y']], 'x goes to the second slot');
});

test('the rows allow exactly the builds without a conflict (every slot-legal tree of 400 random part graphs, with repeated and with single copies)', () => {
  let checked = 0;
  let conflicting = 0;
  let lifted = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const next = rng(seed);
    const pick = (n: number): number => Math.floor(next() * n);
    const upper = ['a', 'b', 'c', 'd'];
    const lower = ['p', 'q', 's', 't', 'u'];
    const some = (ids: string[]): string[] => ids.filter(() => next() < 0.5);
    const mods = [...upper, ...lower].map((id): [string, ModLookupEntry] => [id, mod(id, {
      slots: upper.includes(id) ? Array.from({ length: pick(3) }, (_, k) => slot(`${id}${k}`, some(lower), next() < 0.2)) : [],
      conflictsItems: [...upper, ...lower].filter(() => next() < 0.15),
    })]);
    const lookup = lookupOf(gun(WEAPON, { slots: Array.from({ length: 2 + pick(2) }, (_, k) => slot(`root${k}`, some([...upper, ...lower.slice(0, 2)]), false)) }), ...mods);
    const { blueprint, graph } = graphOf(lookup);
    const pairs = blueprint.templateConflictPairs;
    for (const g of [graph, { ...graph, maxCopies: graph.maxCopies.map(n => Math.min(n, 1)) }]) {
      const rows = conflictCliquesOf(blueprint, g);
      const listed = new Set<string>();
      for (let i = 0; i < pairs.length; i += 2) listed.add(`${pairs[i]},${pairs[i + 1]}`).add(`${pairs[i + 1]},${pairs[i]}`);
      lifted += rows.filter(row => row.some((a, i) => row.slice(i + 1).some(b => !listed.has(`${a},${b}`)))).length;
      for (const counts of treesOf(g, 20_000) ?? []) {
        let conflict = false;
        for (let i = 0; i < pairs.length; i += 2) if (pairs[i] !== pairs[i + 1] && counts[pairs[i]] > 0 && counts[pairs[i + 1]] > 0) conflict = true;
        assert.equal(rows.some(row => row.filter(t => counts[t] > 0).length > 1), conflict, `graph ${seed}: ${counts.join()}`);
        checked++;
        if (conflict) conflicting++;
      }
    }
  }
  assert.ok(checked > 100_000 && conflicting > 10_000 && lifted > 300, `${checked} trees, ${conflicting} with a conflict, ${lifted} rows wider than the listed conflicts`);
});
