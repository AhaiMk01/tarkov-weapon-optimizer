// The independent closure check of the frontier DP (ADR 0014, decision 4.2).
//
// Claim, for every step of the DP: each legal way to put two partial builds together is covered by a kept one that is no worse in ergonomics, weight and cost,
// meets every requirement the other met, and is no less free. "Free" means: whatever can still join the build and is legal beside the dropped one is also legal
// beside the kept one, at no extra charge.
//
// A label is decoded back to the full set of its tokens (installed parts and filled slots). The conflicts, and what can still join, are rebuilt from the slots
// and conflict lists of the raw item data. The rule bits of the solver, and its rule for forgetting them, are never read: an earlier checker did, and passed a
// build the validator rejected. What is taken from production, and is checked against the oracle elsewhere: which items the request allows, and what they cost.
//
// Differential helper: may import production code (reference/independenceScan.ts); no non-differential file may import this one.
import type { Frontier } from '../../src/solver/physical/frontier/frontier';
import type { Labels } from '../../src/solver/physical/frontier/labels';
import type { ModLookupEntry } from '../../src/solver/types';
import { ZERO, add, cmp, eq, fromBinary64, mul, type Q } from '../oracle/index';

export interface ClosureReport {
  /** Slots and slot-by-slot sums looked at. */
  steps: number;
  combinations: number;
  /** Candidates the solver left out of a slot, each shown to be useless there. */
  leftOut: number;
  failures: string[];
}

/** `perStep`: check at most this many combinations of a step, drawn at random. Unset: all of them. */
export async function checkClosure(f: Frontier, { perStep = Infinity }: { perStep?: number } = {}): Promise<ClosureReport> {
  const { bp, domain, graph, params } = f.prepared;
  const ids = bp.templateIds, partCount = ids.length;
  const report: ClosureReport = { steps: 0, combinations: 0, leftOut: 0, failures: [] };
  const fail = (what: string): void => { if (report.failures.length < 20) report.failures.push(what); };

  const partIndex = new Map(ids.map((id, t) => [id, t])), slotIndex = new Map<string, number>();
  const slotToken = (id: string): number => { let i = slotIndex.get(id); if (i === undefined) { i = slotIndex.size; slotIndex.set(id, i); } return partCount + i; };
  const only = (token: number): bigint => 1n << BigInt(token);
  const mod = (t: number): ModLookupEntry => params.itemLookup[ids[t]] as ModLookupEntry;

  const free = (t: number): number => domain.templates[t].owned + (f.base?.kind === 'preset' ? f.base.supply.get(ids[t]) ?? 0 : 0);
  const copies = (t: number): number => (domain.templates[t].supply === 'capped' ? free(t) : Infinity);
  const enemies = new Map<number, bigint>();
  const link = (a: number, b: number): void => { enemies.set(a, (enemies.get(a) ?? 0n) | only(b)); enemies.set(b, (enemies.get(b) ?? 0n) | only(a)); };
  for (let t = 1; t < partCount; t++) {
    for (const id of mod(t).conflicting_items) { const other = partIndex.get(id); if (other !== undefined && other > 0) link(t, other); }
    for (const id of mod(t).conflicting_slot_ids) link(t, slotToken(id));
    if (copies(t) === 1) link(t, t);
  }
  const roubles = f.weights.rouble as Q, priced = roubles.n > 0n;
  /** The base or the stash supplies one copy, so a second one costs more than the first. */
  let secondCosts = 0n;
  if (priced) for (let t = 1; t < partCount; t++) if (domain.templates[t].supply !== 'capped' && free(t) === 1) secondCosts |= only(t);
  const priceOf = (t: number): Q => mul(roubles, fromBinary64(domain.templates[t].cheapestPrice ?? 0));

  const tokensIn = (set: bigint): number[] => {
    const out: number[] = [];
    for (let rest = set, at = 0; rest !== 0n; rest >>= 32n, at += 32) {
      for (let word = Number(rest & 0xffffffffn), i = at; word !== 0; word = Math.floor(word / 2), i++) if (word % 2 === 1) out.push(i);
    }
    return out;
  };
  const banned = new Map<bigint, bigint>();
  const bans = (set: bigint): bigint => {
    let b = banned.get(set);
    if (b === undefined) { b = 0n; for (const token of tokensIn(set)) b |= enemies.get(token) ?? 0n; banned.set(set, b); }
    return b;
  };

  const candidates = new Map(graph.slots.map(s => [s.slotId, f.edges[s.index]]));
  const slotsOf = (t: number): string[] => params.itemLookup[ids[t]].slots.map(s => s.id).filter(id => (candidates.get(id)?.length ?? 0) > 0);
  const parentsFirst: number[] = [];
  const seen = new Set<number>();
  const visit = (t: number): void => {
    if (seen.has(t)) return;
    seen.add(t);
    for (const s of slotsOf(t)) for (const c of candidates.get(s) as number[]) visit(c);
    parentsFirst.unshift(t);
  };
  visit(0);
  /** A part, or a filling of a slot, with everything that can hang below it. */
  const below = new Map<number, bigint>(), filling = new Map<string, bigint>();
  for (const t of parentsFirst.toReversed()) {
    let all = t === 0 ? 0n : only(t);
    for (const s of slotsOf(t)) {
      const inside = (candidates.get(s) as number[]).reduce((set, c) => set | (below.get(c) as bigint), only(slotToken(s)));
      filling.set(s, inside);
      all |= inside;
    }
    below.set(t, all);
  }
  /** Everything that can be in one build with a copy of the part, or with a filling of the slot, and is not below it. */
  const besidePart = new Map<number, bigint>([[0, 0n]]), besideSlot = new Map<string, bigint>();
  for (const t of parentsFirst) {
    const slots = slotsOf(t), around = (besidePart.get(t) as bigint) | (t === 0 ? 0n : only(t));
    for (const s of slots) {
      const beside = slots.reduce((set, other) => (other === s ? set : set | (filling.get(other) as bigint)), around);
      besideSlot.set(s, beside);
      for (const c of candidates.get(s) as number[]) besidePart.set(c, (besidePart.get(c) ?? 0n) | beside | only(slotToken(s)));
    }
  }

  const costOfPart = (t: number): Q => {
    if (t === 0) return priced ? mul(roubles, fromBinary64(f.base?.cheapestPrice ?? 0)) : ZERO;
    const recoil = mul(f.weights.recoil as Q, fromBinary64(mod(t).stats.recoil_modifier));
    return priced && free(t) === 0 ? add(recoil, priceOf(t)) : recoil;
  };
  const ergonomicsOf = (t: number): Q => { const e = params.itemLookup[ids[t]]; return fromBinary64(e.type === 'gun' ? e.stats.naked_ergonomics : e.stats.ergonomics); };
  const weightOf = (t: number): Q => fromBinary64(params.itemLookup[ids[t]].stats.weight);
  for (const t of parentsFirst) {
    if (!eq(f.E.exact(f.E.codes[t]), ergonomicsOf(t))) fail(`${ids[t]}: the ergonomics are not exact`);
    if (!eq(f.W.exact(f.W.codes[t]), weightOf(t))) fail(`${ids[t]}: the weight is not exact`);
    if (!eq(f.C.exact({ head: f.C.head[t], mid: f.C.mid?.[t] ?? 0, low: f.C.low?.[t] ?? 0 }), costOfPart(t))) fail(`${ids[t]}: the cost is not exact`);
  }

  const reaches = (limit: number | null | undefined, values: Readonly<Float64Array>): ((t: number) => boolean)[] =>
    (limit != null && !(values[0] >= limit) ? [t => values[t] >= limit] : []);
  const needs: ((t: number) => boolean)[] = [
    ...(params.includeItems ?? []).map(id => (t: number) => ids[t] === id),
    ...(params.includeCategories ?? []).map(group => (t: number) => bp.templateCategoryChain[t].some(c => group.includes(c))),
    ...reaches(params.minMagCapacity, bp.templateCapacity),
    ...reaches(params.minSightingRange, bp.templateSightingRange),
  ];
  const memoized = <V>(compute: (t: number, self: (t: number) => V) => V): ((t: number) => V) => {
    const memo = new Map<number, V>();
    const self = (t: number): V => { let v = memo.get(t); if (v === undefined) { v = compute(t, self); memo.set(t, v); } return v; };
    return self;
  };
  /** No copy to be had, or a required slot nothing can fill. */
  const unusable = memoized<boolean>((t, self) => copies(t) === 0 || graph.slotsOf[t].some(s => s.required && s.candidates.every(self)));
  const holdsNeeded = memoized<boolean>((t, self) => needs.some(meets => meets(t)) || graph.slotsOf[t].some(s => s.candidates.some(self)));
  /** The best total any subtree of the part can have, conflicts ignored. */
  const bestSubtree = (value: (t: number) => Q, sign: 1 | -1): ((t: number) => Q) => memoized<Q>((t, self) => graph.slotsOf[t].reduce((total, s) => {
    const options = s.candidates.filter(c => !unusable(c)).map(self);
    if (!s.required) options.push(ZERO);
    return options.length === 0 ? total : add(total, options.reduce((a, b) => (cmp(b, a) * sign > 0 ? b : a)));
  }, value(t)));
  const mostErgonomics = bestSubtree(ergonomicsOf, 1), leastWeight = bestSubtree(weightOf, -1), leastCost = bestSubtree(costOfPart, -1);
  for (const s of graph.slots) {
    if (!seen.has(s.owner)) continue;
    for (const c of s.candidates) {
      if (f.edges[s.index].includes(c)) continue;
      report.leftOut++;
      if (unusable(c)) continue;
      if (s.required) fail(`required slot ${s.slotId}: ${ids[c]} is left out`);
      else if (cmp(mostErgonomics(c), ZERO) > 0 || cmp(leastWeight(c), ZERO) < 0 || cmp(leastCost(c), ZERO) < 0 || holdsNeeded(c)) fail(`slot ${s.slotId}: ${ids[c]} is left out but could help`);
    }
  }

  const stages = new Map<number, bigint[][]>();
  const stagesOf = async (t: number): Promise<bigint[][]> => {
    let sets = stages.get(t);
    if (sets === undefined) {
      const labels = await f.template(t);
      sets = [[t === 0 ? 0n : only(t)]];
      for (const [k, { slot, union }] of labels.slots.entries()) {
        const right = await tokensOfUnion(union, slot.slotId), left = sets[k], sum = labels.stages[k + 1];
        sets.push(Array.from({ length: sum.n }, (_, i) => left[sum.left[i]] | right[sum.right[i]]));
      }
      stages.set(t, sets);
    }
    return sets;
  };
  const tokensOfPart = async (t: number): Promise<bigint[]> => (await stagesOf(t)).at(-1) as bigint[];
  const tokensOfUnion = async (union: Labels, slotId: string): Promise<bigint[]> => {
    const parts = new Map<number, bigint[]>();
    for (const c of new Set(union.left)) if (c >= 0) parts.set(c, await tokensOfPart(c));
    return Array.from({ length: union.n }, (_, i) => (union.left[i] < 0 ? 0n : only(slotToken(slotId)) | (parts.get(union.left[i]) as bigint[])[union.right[i]]));
  };

  const metBy = new Map<bigint, bigint>();
  const requirementsMet = (set: bigint): bigint => {
    let met = metBy.get(set);
    if (met === undefined) {
      const parts = needs.length === 0 ? [] : tokensIn(set).filter(token => token < partCount);
      met = needs.reduce((mask, meets, k) => (parts.some(meets) ? mask | (1n << BigInt(k)) : mask), 0n);
      metBy.set(set, met);
    }
    return met;
  };
  const costOf = (labels: Labels, i: number): Q => f.C.exact(f.costOf(labels, i)) as Q;
  interface Partial { E: number; W: number; cost: Q; set: bigint }
  class Kept {
    private readonly costs: (Q | undefined)[] = [];
    private readonly labels: Labels;
    private readonly sets: bigint[];
    private readonly future: bigint;
    constructor(labels: Labels, sets: bigint[], future: bigint) { this.labels = labels; this.sets = sets; this.future = future; }
    covers({ E, W, cost, set }: Partial): boolean {
      const { labels, sets, future } = this, ban = bans(set) & future, met = requirementsMet(set);
      for (let k = 0; k < labels.n; k++) {
        if (labels.E[k] < E || labels.W[k] > W) continue;
        const lessFree = (bans(sets[k]) & future & ~ban) !== 0n || (sets[k] & secondCosts & future & ~set) !== 0n || (met & ~requirementsMet(sets[k])) !== 0n;
        if (!lessFree && cmp((this.costs[k] ??= costOf(labels, k)), cost) <= 0) return true;
      }
      return false;
    }
  }
  const legalTogether = (a: bigint, b: bigint): boolean => (bans(a) & b) === 0n;
  let state = 12345;
  const dice = (n: number): number => { state = (state * 1103515245 + 12345) % 2147483648; return Math.floor((state / 2147483648) * n); };
  const each = (total: number, visitOne: (i: number) => void): void => {
    if (total <= perStep) for (let i = 0; i < total; i++) visitOne(i);
    else for (let k = 0; k < perStep; k++) visitOne(dice(total));
  };

  for (const t of parentsFirst) {
    const { slots, stages: sums } = await f.template(t), sets = await stagesOf(t);
    for (const s of graph.slotsOf[t]) {
      // also a slot the DP skipped: then the empty filling must cover all of its candidates
      const union = slots.find(x => x.slot.index === s.index)?.union ?? await f.slotUnion(s);
      const kept = new Kept(union, await tokensOfUnion(union, s.slotId), besideSlot.get(s.slotId) ?? 0n), filled = only(slotToken(s.slotId));
      report.steps++;
      if (!s.required && !kept.covers({ E: 0, W: 0, cost: ZERO, set: 0n })) fail(`slot ${s.slotId}: leaving it empty is not covered`);
      for (const c of f.edges[s.index]) {
        const { out } = await f.template(c), tokens = await tokensOfPart(c);
        each(out.n, i => {
          if (!legalTogether(tokens[i], filled)) return;
          report.combinations++;
          if (!kept.covers({ E: out.E[i], W: out.W[i], cost: costOf(out, i), set: tokens[i] | filled })) fail(`slot ${s.slotId}: ${ids[c]}, label ${i} is not covered`);
        });
      }
    }
    let open = 0n;
    for (let k = slots.length; k > 0; k--) {
      const { slot, union } = slots[k - 1], left = sums[k - 1], right = await tokensOfUnion(union, slot.slotId);
      const kept = new Kept(sums[k], sets[k], (besidePart.get(t) as bigint) | open);
      report.steps++;
      each(left.n * union.n, pair => {
        const i = Math.floor(pair / union.n), j = pair % union.n, a = sets[k - 1][i], b = right[j];
        if (!legalTogether(a, b)) return;
        report.combinations++;
        const cost = tokensIn(a & b & secondCosts).reduce((sum, twice) => add(sum, priceOf(twice)), add(costOf(left, i), costOf(union, j)));
        if (!kept.covers({ E: left.E[i] + union.E[j], W: left.W[i] + union.W[j], cost, set: a | b })) fail(`${ids[t]}, slot ${slot.slotId}: labels ${i} and ${j} are not covered`);
      });
      open |= filling.get(slot.slotId) as bigint;
    }
  }
  return report;
}
