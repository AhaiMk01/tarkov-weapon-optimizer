/**
 * Which templates exclude each other, and the conflict rows that say so (docs/proofs/count-model.md, Lemma X; docs/stage3/model-tightening.md).
 *
 * Two templates EXCLUDE each other when no integer point of the count model holds a copy of both. The game data lists some of these pairs as
 * conflicts. The slots imply many more: two parts that only fit the same muzzle can never be installed together, and neither can their children.
 * A conflict row over a set of templates that pairwise exclude each other, `sum pres_t <= 1`, is valid whatever made them exclude each other, so a
 * conflict between A and each part of one slot is one row instead of one row per part. Every coefficient is 1 and nothing is rounded.
 */

import type { PhysicalBlueprint } from './blueprint';
import type { TemplateGraph } from './templateGraph';

function popcount(word: number): number {
  let x = word - ((word >>> 1) & 0x55555555);
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return Math.imul((x + (x >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
}

/** A symmetric relation over template indexes, one bit row per template. */
class TemplateRelation {
  readonly size: number;
  readonly words: number;
  readonly bits: Uint32Array;
  /** Pairs were added since the flag was last cleared. */
  grew = false;

  constructor(size: number) {
    this.size = size;
    this.words = (size + 31) >>> 5;
    this.bits = new Uint32Array(size * this.words);
  }

  has(a: number, b: number): boolean {
    return ((this.bits[a * this.words + (b >>> 5)] >>> (b & 31)) & 1) === 1;
  }

  add(a: number, b: number): void {
    if (a === b || this.has(a, b)) return;
    this.bits[a * this.words + (b >>> 5)] |= 1 << (b & 31);
    this.bits[b * this.words + (a >>> 5)] |= 1 << (a & 31);
    this.grew = true;
  }

  remove(a: number, b: number): void {
    this.bits[a * this.words + (b >>> 5)] &= ~(1 << (b & 31));
    this.bits[b * this.words + (a >>> 5)] &= ~(1 << (a & 31));
  }

  row(a: number): Uint32Array {
    return this.bits.subarray(a * this.words, (a + 1) * this.words);
  }

  /** How many members of `set` are related to `a`. */
  countIn(set: Uint32Array, a: number): number {
    let count = 0;
    for (let w = 0, at = a * this.words; w < this.words; w++) count += popcount(this.bits[at + w] & set[w]);
    return count;
  }

  copy(): TemplateRelation {
    const copy = new TemplateRelation(this.size);
    copy.bits.set(this.bits);
    return copy;
  }
}

function intersect(set: Uint32Array, other: Uint32Array): void {
  for (let w = 0; w < set.length; w++) set[w] &= other[w];
}

/** The members of a bit set, ascending. */
function membersOf(set: Uint32Array): number[] {
  const members: number[] = [];
  for (let w = 0; w < set.length; w++) {
    for (let word = set[w]; word !== 0; word &= word - 1) members.push(w * 32 + 31 - Math.clz32(word & -word));
  }
  return members;
}

/** Templates that fit exactly the same slots, with the owners of those slots. */
interface Siblings {
  children: number[];
  owners: number[];
  /** Per owner: the one slot of that owner these templates fit, or -1 when they fit several of its slots. */
  onlySlot: Map<number, number>;
}

function siblingsOf(graph: TemplateGraph): Siblings[] {
  const bySlots = new Map<string, Siblings>();
  for (let t = 1; t < graph.templateCount; t++) {
    const slots = graph.slotsHolding[t];
    if (!graph.active[t] || slots.length === 0) continue;
    const key = slots.map(slot => slot.index).join(',');
    let group = bySlots.get(key);
    if (group === undefined) {
      const onlySlot = new Map<number, number>();
      for (const { owner, index } of slots) onlySlot.set(owner, onlySlot.has(owner) ? -1 : index);
      group = { children: [], owners: [...onlySlot.keys()], onlySlot };
      bySlots.set(key, group);
    }
    group.children.push(t);
  }
  return [...bySlots.values()];
}

/**
 * Close the relation under the two slot rules of Lemma X. A template needs a present owner, so
 *   1. it excludes whatever all its possible owners exclude;
 *   2. two templates exclude each other when no two of their owners can hold them at once: different owners must exclude each other, and a shared
 *      owner must have at most one copy and one single slot for both.
 */
function close(relation: TemplateRelation, siblings: readonly Siblings[], graph: TemplateGraph): void {
  const apart = (a: Siblings, b: Siblings): boolean => {
    for (const p of a.owners) {
      for (const q of b.owners) {
        if (p !== q ? !relation.has(p, q) : graph.maxCopies[p] !== 1 || a.onlySlot.get(p) === -1 || a.onlySlot.get(p) !== b.onlySlot.get(p)) return false;
      }
    }
    return true;
  };
  const settled = new Uint8Array(siblings.length * siblings.length);
  do {
    relation.grew = false;
    for (const group of siblings) {
      if (group.owners.includes(0)) continue; // the receiver excludes nothing
      const common = relation.row(group.owners[0]).slice();
      for (const owner of group.owners) intersect(common, relation.row(owner));
      for (const other of membersOf(common)) for (const child of group.children) relation.add(child, other);
    }
    for (let i = 0; i < siblings.length; i++) {
      for (let j = i; j < siblings.length; j++) {
        if (settled[i * siblings.length + j] || !apart(siblings[i], siblings[j])) continue;
        settled[i * siblings.length + j] = 1;
        for (const a of siblings[i].children) for (const b of siblings[j].children) relation.add(a, b);
      }
    }
  } while (relation.grew);
}

/** Sets of templates that pairwise exclude each other. `sum pres_t <= 1` over each set, with the slot rows, states every active template conflict. */
function coverConflicts(pairs: ArrayLike<number>, graph: TemplateGraph): number[][] {
  const T = graph.templateCount;
  const conflicts: [number, number][] = [];
  for (let i = 0; i < pairs.length; i += 2) {
    const a = pairs[i];
    const b = pairs[i + 1];
    if (a !== b && graph.active[a] && graph.active[b]) conflicts.push([a, b]); // a pair with an absent side excludes nothing
  }
  if (conflicts.length === 0) return [];

  const relation = new TemplateRelation(T);
  const siblings = siblingsOf(graph);
  close(relation, siblings, graph);
  const bySlots = relation.copy();
  for (const [a, b] of conflicts) relation.add(a, b);
  close(relation, siblings, graph);

  // The pairs the slot rows do not already forbid each need a row. The other members only strengthen it, so a template that repeats is taken only
  // when a row needs its presence column anyway.
  const uncovered = new TemplateRelation(T);
  for (const [a, b] of conflicts) if (!bySlots.has(a, b)) uncovered.add(a, b);
  const eligible = new Uint32Array(relation.words);
  for (let t = 1; t < T; t++) {
    if (graph.active[t] && (graph.maxCopies[t] === 1 || uncovered.row(t).some(word => word !== 0))) eligible[t >>> 5] |= 1 << (t & 31);
  }

  // Greedy: each row starts from an uncovered pair and takes the template that covers the most uncovered pairs, then the one that leaves the most
  // candidates, then the lowest index, until no template excludes every member.
  const cliques: number[][] = [];
  for (const [a, b] of conflicts) {
    if (!uncovered.has(a, b)) continue;
    const clique = [a, b];
    const members = new Uint32Array(relation.words);
    const candidates = eligible.slice();
    const take = (t: number): void => {
      members[t >>> 5] |= 1 << (t & 31);
      intersect(candidates, relation.row(t));
    };
    take(a);
    take(b);
    for (;;) {
      let best = -1;
      let bestCovered = -1;
      let bestLeft = -1;
      for (const t of membersOf(candidates)) {
        const covered = uncovered.countIn(members, t);
        if (covered < bestCovered) continue;
        const left = relation.countIn(candidates, t);
        if (covered > bestCovered || left > bestLeft) {
          best = t;
          bestCovered = covered;
          bestLeft = left;
        }
      }
      if (best < 0) break;
      clique.push(best);
      take(best);
    }
    clique.sort((x, y) => x - y);
    for (let i = 0; i < clique.length; i++) for (let j = i + 1; j < clique.length; j++) uncovered.remove(clique[i], clique[j]);
    cliques.push(clique);
  }
  return cliques;
}

// Each immutable graph belongs to one prepared domain and one copy policy, so every request and weight node on it shares its cliques.
const memo = new WeakMap<TemplateGraph, readonly (readonly number[])[]>();

/** The template sets of the conflict rows (`tconf_<k>`) of a graph, computed once per graph. */
export function conflictCliquesOf(blueprint: PhysicalBlueprint, graph: TemplateGraph): readonly (readonly number[])[] {
  let cliques = memo.get(graph);
  if (cliques === undefined) {
    cliques = coverConflicts(blueprint.templateConflictPairs, graph);
    memo.set(graph, cliques);
  }
  return cliques;
}
