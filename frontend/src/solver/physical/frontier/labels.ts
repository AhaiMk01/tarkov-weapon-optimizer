/**
 * Labels (partial builds) of the frontier DP, their rule sets, and the exact dominance pruning.
 *
 * Of two labels with equal coordinates the one with the smaller part list stays (`parts.ts`), unless the other one is freer in what it still allows.
 */
import { LOW_BASE, LOW_HALF, type SplitCost } from './coordinate';
import type { Fuse } from './fuse';
import { comparePartLists, sortedRanks, type PartRanks } from './parts';

/** Where the labels of a table came from, which is also how a label is read back. */
export type Origin =
  /** One label: this part (0: the receiver), its slots still to be filled. */
  | { readonly kind: 'part'; readonly part: number }
  /** One slot. `left` is the part in it (-1: empty) and `right` a label of that part's table. */
  | { readonly kind: 'filling'; readonly below: ReadonlyMap<number, Labels> }
  /** Sums of a label of `a` (`left`) and one of `b` (`right`). */
  | { readonly kind: 'sum'; readonly a: Labels; readonly b: Labels };

/** Structure of arrays. E, W: coordinate codes. C, M, L: the cost limbs (M and L null when the head is exact). `set`: interned rule set. `mark`: see `parts.ts`. */
export interface Labels {
  readonly n: number;
  readonly origin: Origin;
  readonly E: Float64Array;
  readonly W: Float64Array;
  readonly C: Float64Array;
  readonly M: Float64Array | null;
  readonly L: Float64Array | null;
  readonly set: Int32Array;
  readonly left: Int32Array;
  readonly right: Int32Array;
  readonly mark: Float64Array;
}

/** The parts of a label, one entry per installed copy. */
export function partsOf(labels: Labels, index: number, out: number[] = []): number[] {
  const { origin } = labels;
  if (origin.kind === 'part') {
    if (origin.part > 0) out.push(origin.part);
  } else if (origin.kind === 'filling') {
    const part = labels.left[index];
    if (part >= 0) partsOf(origin.below.get(part) as Labels, labels.right[index], out);
  } else {
    partsOf(origin.a, labels.left[index], out);
    partsOf(origin.b, labels.right[index], out);
  }
  return out;
}

/** Interned rule sets. A `bad` bit can only hurt a label (a present class of conflicting tokens), a `need` bit can only help (a met requirement). */
export class RuleSets {
  readonly bad: bigint[] = [0n];
  readonly need: bigint[] = [0n];
  /** bit -> bits it may not meet; a bit in its own set means a second copy is illegal. */
  readonly conflicts: bigint[] = [];
  /** bit -> what meeting itself costs: a further copy of a part the base supplies once. */
  readonly extra = new Map<number, SplitCost>();
  private readonly ids = new Map<string, number>([['0|0', 0]]);
  private readonly known = new Map<number, boolean>();

  id(bad: bigint, need: bigint): number {
    const key = `${bad}|${need}`;
    let i = this.ids.get(key);
    if (i === undefined) {
      i = this.bad.length;
      this.bad.push(bad);
      this.need.push(need);
      this.ids.set(key, i);
    }
    return i;
  }

  /** The set of two labels put together, cut to the bits in `keep`; null when they may not meet. */
  merge(a: number, b: number, keep: bigint): { id: number; extra: SplitCost | null } | null {
    const x = this.bad[a], y = this.bad[b];
    let extra: SplitCost | null = null;
    if (x !== 0n && y !== 0n) {
      for (let bit = 0; bit < this.conflicts.length; bit++) if ((x >> BigInt(bit)) & 1n && (this.conflicts[bit] & y) !== 0n) return null;
      for (const [bit, c] of this.extra) {
        if (((x & y) >> BigInt(bit)) & 1n) extra = extra === null ? c : { head: extra.head + c.head, mid: extra.mid + c.mid, low: extra.low + c.low };
      }
    }
    return { id: this.id((x | y) & keep, this.need[a] | this.need[b]), extra };
  }

  /** Is set `a` never worse than set `b`? */
  covers(a: number, b: number): boolean {
    if (a === b) return true;
    const key = a * 0x4000000 + b;
    let v = this.known.get(key);
    if (v === undefined) {
      v = (this.bad[a] & ~this.bad[b]) === 0n && (this.need[b] & ~this.need[a]) === 0n;
      this.known.set(key, v);
    }
    return v;
  }
}

const EMPTY_F64 = new Float64Array(0);
const EMPTY_I32 = new Int32Array(0);

/** The candidate arrays and the early-pruning table of one attempt. Every base and objective of the attempt works in the same memory. */
export class Scratch {
  capacity = 0;
  split = false;
  E = EMPTY_F64;
  W = EMPTY_F64;
  C = EMPTY_F64;
  M = EMPTY_F64;
  L = EMPTY_F64;
  /** Position of the candidate's rule set in the step's list of sets. */
  group = EMPTY_I32;
  left = EMPTY_I32;
  right = EMPTY_I32;
  table = EMPTY_F64;

  /** Room for `capacity` candidates; the first `used` stay. */
  resize(capacity: number, used: number, split: boolean): void {
    const f = (from: Float64Array): Float64Array<ArrayBuffer> => { const to = new Float64Array(capacity); to.set(from.subarray(0, used)); return to; };
    const i = (from: Int32Array): Int32Array<ArrayBuffer> => { const to = new Int32Array(capacity); to.set(from.subarray(0, used)); return to; };
    this.E = f(this.E); this.W = f(this.W); this.C = f(this.C);
    this.group = i(this.group); this.left = i(this.left); this.right = i(this.right);
    this.M = split ? f(this.M) : EMPTY_F64;
    this.L = split ? f(this.L) : EMPTY_F64;
    this.capacity = capacity;
    this.split = split;
  }

  release(): void {
    this.capacity = 0;
    this.split = false;
    this.E = this.W = this.C = this.M = this.L = this.table = EMPTY_F64;
    this.group = this.left = this.right = EMPTY_I32;
  }

  get bytes(): number {
    return [this.E, this.W, this.C, this.M, this.L, this.group, this.left, this.right, this.table].reduce((sum, a) => sum + a.byteLength, 0);
  }
}

const gcd = (a: number, b: number): number => { let x = a, y = b; while (y !== 0) [x, y] = [y, x % y]; return x; };
const NONE = Infinity;
const PRUNE_WORK_STEP = 1 << 16;
/** A product smaller than this is not worth a table. */
const MIN_TABLE_PAIRS = 2000;
const MIN_TABLE_CELLS = 1 << 16;

/** Codes this close together get their ranks from a lookup table instead of a sort. */
const MAX_DIRECT_RANGE = 1 << 20;
/** Runs up to this long are sorted by insertion. */
const SHORT_RUN = 24;

/** Dense ranks of the whole numbers `v[0..n)`, the largest first. Returns how many there are. */
function rankDescending(v: Float64Array, n: number, out: Int32Array): number {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) { if (v[i] < lo) lo = v[i]; if (v[i] > hi) hi = v[i]; }
  if (hi - lo < MAX_DIRECT_RANGE) {
    const rank = new Int32Array(hi - lo + 1);
    for (let i = 0; i < n; i++) rank[hi - v[i]] = 1;
    let k = 0;
    for (let d = 0; d < rank.length; d++) if (rank[d] === 1) rank[d] = k++;
    for (let i = 0; i < n; i++) out[i] = rank[hi - v[i]];
    return k;
  }
  const distinct = [...new Set(v.subarray(0, n))].sort((a, b) => b - a), rankOf = new Map(distinct.map((x, k) => [x, k]));
  for (let i = 0; i < n; i++) out[i] = rankOf.get(v[i]) as number;
  return distinct.length;
}

/** The positions of `order` (null: 0, 1, 2, ...) sorted by a whole key in 0..keys-1, equal keys in their old order. */
function countingSort(order: Int32Array | null, n: number, keys: number, keyOf: (i: number) => number): Int32Array {
  const key = new Int32Array(n), head = new Int32Array(keys + 1), out = new Int32Array(n);
  for (let i = 0; i < n; i++) head[(key[i] = keyOf(i)) + 1]++;
  for (let k = 0; k < keys; k++) head[k + 1] += head[k];
  for (let q = 0; q < n; q++) { const i = order === null ? q : order[q]; out[head[key[i]]++] = i; }
  return out;
}

function sortRun(order: Int32Array, from: number, to: number, compare: (x: number, y: number) => number): void {
  if (to - from > SHORT_RUN) { order.subarray(from, to).sort(compare); return; }
  for (let q = from + 1; q < to; q++) {
    const x = order[q];
    let p = q;
    for (; p > from && compare(order[p - 1], x) > 0; p--) order[p] = order[p - 1];
    order[p] = x;
  }
}

/** How the rule sets of two tables meet: per pair of distinct sets, never per pair of labels. */
interface Meeting {
  readonly a: Labels;
  readonly b: Labels;
  /** Rule set of an `a` label -> its row; the column of each `b` label. */
  readonly rowOf: ReadonlyMap<number, number>;
  readonly column: Int32Array;
  /** row + column -> group of the sum, or -1. */
  readonly group: Int32Array;
  readonly extraC: Float64Array;
  readonly extraM: Float64Array;
  readonly extraL: Float64Array;
}

type EarlyTest = (group: number, E: number, W: number, C: number) => boolean;

/** Builds the tables of one frontier in the shared scratch memory, one step at a time. */
export class Workspace {
  private readonly sets: RuleSets;
  private readonly fuse: Fuse;
  private readonly scratch: Scratch;
  private readonly split: boolean;
  private readonly ranks: PartRanks | null;
  private n = 0;
  private origin: Origin = { kind: 'part', part: 0 };
  private groups: number[] = [];
  private groupIndex = new Map<number, number>();
  private compactAt = 0;

  /** `ranks`: null when it does not matter which of two equal labels stays (a relaxation that is only read for its least cost). */
  constructor(sets: RuleSets, fuse: Fuse, scratch: Scratch, split: boolean, ranks: PartRanks | null) {
    this.sets = sets;
    this.fuse = fuse;
    this.scratch = scratch;
    this.split = split;
    this.ranks = ranks;
  }

  begin(origin: Origin): void {
    this.origin = origin;
    this.n = 0;
    this.groups = [];
    this.groupIndex = new Map();
    if (this.scratch.split !== this.split) this.scratch.resize(this.scratch.capacity, 0, this.split);
  }

  groupOf(set: number): number {
    let g = this.groupIndex.get(set);
    if (g === undefined) {
      g = this.groups.length;
      this.groups.push(set);
      this.groupIndex.set(set, g);
    }
    return g;
  }

  push(E: number, W: number, C: number, M: number, L: number, group: number, left: number, right: number): void {
    this.reserve(this.n + 1);
    const s = this.scratch, n = this.n++;
    s.E[n] = E; s.W[n] = W; s.C[n] = C; s.group[n] = group; s.left[n] = left; s.right[n] = right;
    if (this.split) { s.M[n] = M; s.L[n] = L; }
  }

  private reserve(need: number): void {
    const { scratch, fuse } = this;
    if (need <= scratch.capacity) return;
    fuse.holdStep(need);
    let capacity = Math.max(4096, scratch.capacity);
    while (capacity < need) capacity *= 2;
    scratch.resize(Math.max(need, Math.min(fuse.limits.stepLabels, capacity)), this.n, this.split);
  }

  /** Every legal sum of a label of `a` and a label of `b`, pruned. */
  async combine(a: Labels, b: Labels, keep: bigint): Promise<Labels> {
    if (this.fuse.pauseDue) await this.fuse.pause();
    this.begin({ kind: 'sum', a, b });
    const meeting = this.meet(a, b, keep), early = await this.earlyTest(meeting);
    this.compactAt = this.fuse.limits.pruneEvery;
    for (let row = this.addRows(meeting, early, 0); row < a.n; row = this.addRows(meeting, early, row)) await this.fuse.pause();
    return this.prune();
  }

  private meet(a: Labels, b: Labels, keep: bigint): Meeting {
    const setsA = [...new Set(a.set)], setsB = [...new Set(b.set)], width = setsB.length, cells = setsA.length * width;
    this.fuse.holdTable(4 * cells);
    const group = new Int32Array(cells), extraC = new Float64Array(cells), extraM = new Float64Array(cells), extraL = new Float64Array(cells);
    setsA.forEach((x, i) => setsB.forEach((y, j) => {
      const met = this.sets.merge(x, y, keep), at = i * width + j;
      group[at] = met === null ? -1 : this.groupOf(met.id);
      if (met !== null && met.extra !== null) { extraC[at] = met.extra.head; extraM[at] = met.extra.mid; extraL[at] = met.extra.low; }
    }));
    const columnOf = new Map(setsB.map((set, j) => [set, j]));
    return { a, b, group, extraC, extraM, extraL, rowOf: new Map(setsA.map((set, i) => [set, i * width])), column: Int32Array.from(b.set, set => columnOf.get(set) as number) };
  }

  /** Adds the sums of the `a` labels from `from` on, until a pause is due. Returns the first label not done. */
  private addRows({ a, b, rowOf, column, group, extraC, extraM, extraL }: Meeting, early: EarlyTest | null, from: number): number {
    const { fuse, scratch, split } = this;
    for (let i = from; i < a.n; i++) {
      if (i > from && fuse.pauseDue) return i;
      fuse.spendPairs(b.n);
      if (this.n > this.compactAt) {
        this.compact();
        this.compactAt = Math.max(fuse.limits.pruneEvery, 2 * this.n);
      }
      this.reserve(this.n + b.n);
      const { E, W, C, M, L, group: G, left, right } = scratch;
      const e = a.E[i], w = a.W[i], c = a.C[i], row = rowOf.get(a.set[i]) as number;
      let n = this.n;
      for (let j = 0; j < b.n; j++) {
        const at = row + column[j], g = group[at];
        if (g < 0) continue;
        const cost = c + b.C[j] + extraC[at], weight = w + b.W[j], ergo = e + b.E[j];
        if (early !== null && !early(g, ergo, weight, cost)) continue;
        E[n] = ergo; W[n] = weight; C[n] = cost; G[n] = g; left[n] = i; right[n] = j;
        if (split) {
          let mid = (a.M as Float64Array)[i] + (b.M as Float64Array)[j] + extraM[at], low = (a.L as Float64Array)[i] + (b.L as Float64Array)[j] + extraL[at];
          while (low >= LOW_HALF) { low -= LOW_BASE; mid++; }
          while (low < -LOW_HALF) { low += LOW_BASE; mid--; }
          M[n] = mid; L[n] = low;
        }
        n++;
      }
      this.n = n;
    }
    return a.n;
  }

  /**
   * For a large product: the least weight per (rule set, ergonomics, cost bucket), then a test that drops a sum which a sum of a STRICTLY lower bucket covers.
   * The bucket of a cost head is monotone, so a lower bucket is a strictly lower exact cost whatever the residual limbs say. Weights and ergonomics compare exactly.
   */
  private async earlyTest(meeting: Meeting): Promise<EarlyTest | null> {
    const { a, b, extraC } = meeting, { fuse, scratch } = this, pairs = a.n * b.n, G = this.groups.length;
    if (pairs < MIN_TABLE_PAIRS || G === 0) return null;
    if (G * G > fuse.limits.tableCells) return null;
    const span = (v: Float64Array): [number, number] => { let lo = Infinity, hi = -Infinity; for (const x of v) { if (x < lo) lo = x; if (x > hi) hi = x; } return [lo, hi]; };
    const [eA, EA] = span(a.E), [eB, EB] = span(b.E), [cA, CA] = span(a.C), [cB, CB] = span(b.C), top = EA + EB, least = cA + cB;
    let unit = 0;
    for (const e of a.E) unit = gcd(EA - e, unit);
    for (const e of b.E) unit = gcd(EB - e, unit);
    unit = unit || 1;
    const rows = (top - eA - eB) / unit + 1, cells = Math.min(2 * pairs, fuse.limits.tableCells);
    if (rows * G * 8 > Math.min(fuse.limits.tableCells, Math.max(MIN_TABLE_CELLS, cells))) return null;
    const buckets = Math.max(8, Math.min(1024, Math.floor(cells / (G * rows))));
    const range = CA + CB + extraC.reduce((m, x) => Math.max(m, x), 0) - least, scale = range > 0 ? (buckets - 1) / range : 0, block = rows * buckets;
    if (scratch.table.length < G * block) scratch.table = new Float64Array(G * block);
    const table = scratch.table;
    table.fill(NONE, 0, G * block);
    const shape = { top, unit, buckets, block, least, scale };
    for (let row = this.fillTable(meeting, table, shape, 0); row < a.n; row = this.fillTable(meeting, table, shape, row)) await fuse.pause();
    for (let g = 0; g < G; g++) for (let e = 0, p = g * block; e < rows; e++) for (let k = 0; k < buckets; k++, p++) {
      let v = table[p];
      if (k > 0 && table[p - 1] < v) v = table[p - 1];
      if (e > 0 && table[p - buckets] < v) v = table[p - buckets];
      table[p] = v;
    }
    const blocks = this.groups.map((set, g) => [g, ...this.groups.flatMap((other, h) => (h !== g && this.sets.covers(other, set) ? [h] : []))].map(h => h * block));
    return (g, E, W, C) => {
      const k = Math.floor((C - least) * scale);
      if (k === 0) return true;
      const p = ((top - E) / unit) * buckets + k - 1, list = blocks[g];
      for (let h = 0; h < list.length; h++) if (table[list[h] + p] <= W) return false;
      return true;
    };
  }

  private fillTable(
    { a, b, rowOf, column, group, extraC }: Meeting, table: Float64Array,
    { top, unit, buckets, block, least, scale }: { top: number; unit: number; buckets: number; block: number; least: number; scale: number }, from: number,
  ): number {
    for (let i = from; i < a.n; i++) {
      if (i > from && this.fuse.pauseDue) return i;
      this.fuse.spendPairs(b.n);
      const e = a.E[i], w = a.W[i], c = a.C[i], row = rowOf.get(a.set[i]) as number;
      for (let j = 0; j < b.n; j++) {
        const at = row + column[j], g = group[at];
        if (g < 0) continue;
        const p = g * block + ((top - e - b.E[j]) / unit) * buckets + Math.floor((c + b.C[j] + extraC[at] - least) * scale), weight = w + b.W[j];
        if (weight < table[p]) table[p] = weight;
      }
    }
    return a.n;
  }

  /** Keeps exactly the candidates no other one covers: E no smaller, W and cost no larger, rule set no worse, and on a full tie a part list no larger. */
  prune(): Labels {
    const { split, groups, origin, ranks } = this, s = this.scratch, kept = this.survivors(), n = kept.length;
    const f = (): Float64Array => new Float64Array(n), i = (): Int32Array => new Int32Array(n);
    const out = { n, origin, E: f(), W: f(), C: f(), M: split ? f() : null, L: split ? f() : null, set: i(), left: i(), right: i(), mark: ranks === null ? EMPTY_F64 : f() };
    for (let q = 0; q < n; q++) {
      const k = kept[q];
      out.E[q] = s.E[k]; out.W[q] = s.W[k]; out.C[q] = s.C[k]; out.set[q] = groups[s.group[k]]; out.left[q] = s.left[k]; out.right[q] = s.right[k];
      if (out.M !== null && out.L !== null) { out.M[q] = s.M[k]; out.L[q] = s.L[k]; }
      if (ranks !== null) out.mark[q] = this.markOf(ranks, k);
    }
    return out;
  }

  /** Prunes the candidates in place. A dropped sum stays covered by a kept one, so the final prune keeps the same labels. */
  private compact(): void {
    const s = this.scratch, kept = this.survivors().sort();
    for (const v of [s.E, s.W, s.C, s.group, s.left, s.right, ...(this.split ? [s.M, s.L] : [])]) for (let q = 0; q < kept.length; q++) v[q] = v[kept[q]];
    this.n = kept.length;
  }

  private markOf(ranks: PartRanks, k: number): number {
    const { origin, scratch: { left, right } } = this;
    if (origin.kind === 'part') return origin.part === 0 ? 0 : ranks.mark[origin.part];
    if (origin.kind === 'filling') return left[k] < 0 ? 0 : (origin.below.get(left[k]) as Labels).mark[right[k]];
    return origin.a.mark[left[k]] + origin.b.mark[right[k]];
  }

  private listOf(ranks: PartRanks, k: number): Int32Array {
    const { origin, scratch: { left, right } } = this, parts: number[] = [];
    if (origin.kind === 'part') return sortedRanks(ranks, origin.part === 0 ? [] : [origin.part]);
    if (origin.kind === 'sum') { partsOf(origin.a, left[k], parts); partsOf(origin.b, right[k], parts); }
    else if (left[k] >= 0) partsOf(origin.below.get(left[k]) as Labels, right[k], parts);
    return sortedRanks(ranks, parts);
  }

  private survivors(): Int32Array {
    const { n, groups, sets, split, fuse } = this, { E, W, C, M, L, group: G } = this.scratch;
    fuse.holdStep(n);
    if (n <= 1) return new Int32Array(n);
    fuse.check();
    const er = new Int32Array(n), ne = rankDescending(E, n, er);
    fuse.holdTable(groups.length * Math.max(ne, groups.length));
    /** The other groups whose rule set is never worse than that of g. */
    const coverers = groups.map((b, i) => groups.flatMap((a, j) => (j !== i && sets.covers(a, b) ? [j] : [])));
    const costOrder = (x: number, y: number): number => C[x] - C[y] || (split ? M[x] - M[y] || L[x] - L[y] : 0);
    // Equal cost and ergonomics: lighter first, then fewer coverers first, so whatever covers a label is visited before it.
    const tieOrder = (x: number, y: number): number => W[x] - W[y] || coverers[G[x]].length - coverers[G[y]].length || x - y;
    const order = this.byCost(er, ne, costOrder, tieOrder);
    /** stair[g, e]: the least weight kept in group g with ergonomics rank at most e, at a cost no larger. */
    const stair = new Float64Array(groups.length * ne).fill(NONE), kept = new Int32Array(n);
    let k = 0, work = n;
    const covered = (i: number): boolean => {
      const e = er[i], w = W[i], g = G[i], list = coverers[g];
      if (stair[g * ne + e] <= w) return true;
      work += list.length;
      for (let h = 0; h < list.length; h++) if (stair[list[h] * ne + e] <= w) return true;
      return false;
    };
    const keep = (i: number): void => {
      const e = er[i], w = W[i], g = G[i], start = g * ne + e, end = (g + 1) * ne;
      let q = start;
      for (; q < end && stair[q] > w; q++) stair[q] = w;
      work += q - start;
      kept[k++] = i;
    };
    for (let a = 0; a < n;) {
      const first = order[a];
      let b = a + 1;
      while (b < n && er[order[b]] === er[first] && costOrder(order[b], first) === 0) b++;
      while (a < b) {
        let c = a + 1;
        while (c < b && W[order[c]] === W[order[a]]) c++;
        if (c === a + 1 || this.ranks === null) for (; a < c; a++) { if (!covered(order[a])) keep(order[a]); }
        else {
          const tied = Array.from(order.subarray(a, c)).filter(i => !covered(i));
          for (const i of tied.length > 1 ? this.breakTies(this.ranks, tied, coverers) : tied) keep(i);
          a = c;
        }
      }
      if (work >= PRUNE_WORK_STEP) { fuse.spendPruning(work); work = 0; }
    }
    fuse.spendPruning(work);
    return kept.slice(0, k);
  }

  /** The candidates by cost ascending, then ergonomics rank, then `tieOrder`. The bucket of a cost head is monotone, so only buckets need sorting. */
  private byCost(er: Int32Array, ne: number, costOrder: (x: number, y: number) => number, tieOrder: (x: number, y: number) => number): Int32Array {
    const { n, scratch: { C } } = this;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < n; i++) { if (C[i] < lo) lo = C[i]; if (C[i] > hi) hi = C[i]; }
    const scale = hi > lo ? (n - 1) / (hi - lo) : 0, bucketOf = (i: number): number => Math.floor((C[i] - lo) * scale);
    const order = countingSort(countingSort(null, n, ne, i => er[i]), n, n + 1, bucketOf);
    for (let a = 0; a < n;) {
      const bucket = bucketOf(order[a]);
      let b = a + 1, oneCost = true;
      while (b < n && bucketOf(order[b]) === bucket) { oneCost &&= costOrder(order[b - 1], order[b]) === 0; b++; }
      if (!oneCost) sortRun(order, a, b, (x, y) => costOrder(x, y) || er[x] - er[y] || tieOrder(x, y));
      else for (let c = a; c < b;) {
        let d = c + 1;
        while (d < b && er[order[d]] === er[order[c]]) d++;
        if (d > c + 1) sortRun(order, c, d, tieOrder);
        c = d;
      }
      a = b;
    }
    return order;
  }

  /** Of labels with equal coordinates: those no other one with a part list as small and a rule set no worse stands in for. */
  private breakTies(ranks: PartRanks, tied: readonly number[], coverers: readonly (readonly number[])[]): number[] {
    const { group: G } = this.scratch, distinct = new Map<string, { i: number; mark: number }>();
    for (const i of tied) {
      const mark = this.markOf(ranks, i), key = `${G[i]}|${mark}`, known = distinct.get(key);
      if (known === undefined || i < known.i) distinct.set(key, { i, mark });
    }
    const lists = new Map<number, Int32Array>(), labels = [...distinct.values()];
    if (labels.length === 1) return [labels[0].i];
    for (const { i, mark } of labels) if (!lists.has(mark)) lists.set(mark, this.listOf(ranks, i));
    labels.sort((x, y) => comparePartLists(lists.get(x.mark) as Int32Array, lists.get(y.mark) as Int32Array) || coverers[G[x.i]].length - coverers[G[y.i]].length || x.i - y.i);
    const out: number[] = [];
    for (const { i } of labels) if (!out.some(j => G[j] === G[i] || coverers[G[i]].includes(G[j]))) out.push(i);
    return out;
  }
}
