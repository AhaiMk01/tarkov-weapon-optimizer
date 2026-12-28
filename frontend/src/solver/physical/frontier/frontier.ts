/**
 * The exact Pareto frontier of one weapon and base over (raw ergonomics up, weight down, cost down), by label DP over the acyclic part graph (ADR 0014).
 *
 * No LP, no tolerance, no seed. TED never enters: it is nondecreasing in ergonomics and nonincreasing in weight for every gear modifier, so a build that is
 * no better on all three coordinates and no freer in what it still allows can be dropped for every floor at once.
 *
 * "What it still allows" is a set of tokens. A token is a part, or a filled raw slot id. A label remembers a conflict class of its present tokens for as long
 * as an ENEMY TOKEN of that class can still appear. The enemy is tracked itself: a blocked slot stays remembered until that very slot is filled or can no
 * longer be, not until its owner is placed.
 */
import type { SolveParams } from '../../types';
import { objectiveWeights } from '../../trueErgo';
import { ROOT_INSTANCE_ID, type PhysicalBlueprint } from '../blueprint';
import type { AccessibleBase, SubproblemDomain } from '../domain';
import { RAT_ZERO, rat, ratAdd, ratCmp, ratFromDouble, ratMul, ratSub, type Rat } from '../exact';
import type { TemplateGraph, TemplateSlot } from '../templateGraph';
import type { PhysicalBuild, PhysicalPlacement } from '../validate';
import { NotApplicable, coordinate, decimalDenominator, singleCost, splitCost, type Coordinate, type CostCoordinate, type SplitCost } from './coordinate';
import type { Fuse } from './fuse';
import { RuleSets, Workspace, partsOf, type Labels, type Scratch } from './labels';
import { sortedRanks, type PartRanks } from './parts';

/** Proved: no legal build with this base, whatever its statistics. */
export class NoBuild extends Error {}

/** The prepared request, shared by the frontiers of its bases. */
export interface Prepared {
  readonly params: SolveParams;
  readonly bp: PhysicalBlueprint;
  readonly domain: SubproblemDomain;
  readonly graph: TemplateGraph;
  readonly ranks: PartRanks;
}
/** score = ergonomics part - (recoil x modifier sum + rouble x spend), both exact. */
export interface CostWeights { readonly recoil: Rat; readonly rouble: Rat }

export interface Filling { slot: TemplateSlot; union: Labels }
export interface TemplateLabels { stages: Labels[]; slots: Filling[]; out: Labels }
/** Tokens that can still join a label: parts by template, filled slots by raw slot id. */
interface Future { parts: Uint8Array; slots: Uint8Array }

/** `slope`: solve the scalar relaxation max slope x E - cost instead (E and W leave the labels), rounded up per part: a cheap upper bound of a base. */
export interface FrontierOptions { base: number | null; slope?: Rat }

export class Frontier {
  readonly prepared: Prepared;
  readonly base: AccessibleBase | null;
  readonly weights: CostWeights;
  E!: Coordinate; W!: Coordinate; C!: CostCoordinate;
  readonly sets = new RuleSets();
  /** Candidates of each slot (by slot index) that an empty slot does not cover. */
  readonly edges: number[][];
  /** Root labels that meet every requirement (set by `labels`). */
  met: Int32Array = new Int32Array(0);
  private readonly work: Workspace;
  private readonly memo: (TemplateLabels | null)[];
  private readonly unions = new Map<string, Labels>();
  private readonly useful: Uint8Array;
  private readonly needOf = new Map<number, bigint>();
  private readonly allNeeds: bigint;
  private readonly partBit = new Map<number, number>();
  private readonly slotBit = new Map<number, number>();
  /** bit -> the tokens it guards against: parts, and raw slots as -1 - raw. */
  private readonly enemiesOf: number[][] = [];
  private readonly outsideOf = new Map<number, Future>();

  constructor(prepared: Prepared, weights: CostWeights, options: FrontierOptions, fuse: Fuse, scratch: Scratch) {
    this.prepared = prepared; this.weights = weights;
    const { bp, domain, graph } = prepared, T = bp.templateCount;
    this.base = options.base === null ? null : domain.bases[options.base];
    this.memo = new Array<TemplateLabels | null>(T).fill(null);

    const requirements = requirementsOf(prepared);
    requirements.forEach((templates, k) => { for (const t of templates) this.needOf.set(t, (this.needOf.get(t) ?? 0n) | (1n << BigInt(k))); });
    this.allNeeds = (1n << BigInt(requirements.length)) - 1n;

    const leaf = (values: Readonly<Float64Array>): number[] => Array.from({ length: T }, (_, t) => (graph.active[t] ? values[t] : 0));
    const ergo = leaf(bp.templateErgonomics), mass = leaf(bp.templateWeight), recoil = leaf(bp.templateRecoilModifier);
    recoil[0] = 0; // the validator sums installed items only
    const price = Array.from({ length: T }, (_, t) => (!graph.active[t] ? 0 : t === 0 ? this.base?.cheapestPrice ?? 0 : this.unitPrice(t)));
    const cost = recoil.map((x, t) => ratAdd(ratMul(weights.recoil, ratFromDouble(x)), ratMul(weights.rouble, ratFromDouble(price[t]))));

    // A part is useful when its subtree can gain on one coordinate or meet a requirement; an empty slot covers every other part.
    const usable = new Uint8Array(T), helps = new Uint8Array(T);
    const scaledE = wholeOf(ergo.map(ratFromDouble)), scaledW = wholeOf(mass.map(ratFromDouble)), scaledC = wholeOf(cost);
    const maxE = [...scaledE], minW = [...scaledW], minC = [...scaledC];
    this.edges = graph.slots.map(() => []);
    for (let i = graph.topological.length - 1; i >= 0; i--) {
      const t = graph.topological[i];
      usable[t] = t === 0 || this.copyLimit(t) >= 1 ? 1 : 0;
      helps[t] = this.needOf.has(t) ? 1 : 0;
      for (const s of graph.slotsOf[t]) {
        const open = s.candidates.filter(c => usable[c]);
        if (s.required && open.length === 0) { usable[t] = 0; continue; }
        const edges = open.filter(c => s.required || maxE[c] > 0n || minW[c] < 0n || minC[c] < 0n || helps[c] === 1);
        this.edges[s.index].push(...edges);
        if (edges.some(c => helps[c] === 1)) helps[t] = 1;
        const best = (v: bigint[], sign: 1n | -1n): bigint => {
          let m: bigint | null = s.required ? null : 0n;
          for (const c of open) if (m === null || sign * v[c] > sign * m) m = v[c];
          return m as bigint;
        };
        maxE[t] += best(maxE, 1n); minW[t] += best(minW, -1n); minC[t] += best(minC, -1n);
      }
    }
    if (!usable[0]) throw new NoBuild('a required slot that no available part fills');
    this.useful = this.reach(0, graph.slotsOf[0], -1).parts;

    // The largest sum of any tree of useful parts: the coordinates must be lossless up to it.
    const treeMax = (values: readonly bigint[]): bigint => {
      const m = values.slice();
      for (let i = graph.topological.length - 1; i >= 0; i--) {
        const t = graph.topological[i];
        for (const s of graph.slotsOf[t]) { let b = 0n; for (const c of this.edges[s.index]) if (m[c] > b) b = m[c]; m[t] += b; }
      }
      return m[0];
    };
    const only = (values: number[]): number[] => values.map((x, t) => (this.useful[t] ? x : 0));
    if (options.slope !== undefined) {
      const slope = options.slope, zeros = new Array<number>(T).fill(0);
      this.E = coordinate('ergonomics', zeros, [1], treeMax); this.W = coordinate('weight', zeros, [1], treeMax);
      // cost - slope x E, rounded down to a power-of-two grid: the least sum bounds every build from below, by at most one grid step per part
      const tilted = cost.map((c, t) => (this.useful[t] ? ratSub(c, ratMul(slope, ratFromDouble(ergo[t]))) : RAT_ZERO));
      const size = Number(treeMax(tilted.map(v => floorOf(v, 1n) < 0n ? -floorOf(v, 1n) : floorOf(v, 1n) + 1n))) + 1;
      const grid = 1n << BigInt(Math.max(0, 50 - Math.ceil(Math.log2(size))));
      this.C = singleCost(coordinate('scalar cost', tilted.map(v => Number(floorOf(v, grid))), [1], treeMax), rat(1n, grid));
    } else {
      this.E = coordinate('ergonomics', only(ergo), [1, 2, 10, 100, 1000], treeMax);
      this.W = coordinate('weight', only(mass), [1, 100, 1000, 10000, 100000], treeMax);
      const recoilUnits = [1, 100, 1000, 10000, 100000];
      const paid = ratCmp(weights.rouble, RAT_ZERO) > 0;
      if (!paid) this.C = singleCost(coordinate('recoil', only(recoil), recoilUnits, treeMax), weights.recoil);
      else this.C = this.mixedCost(cost.map((c, t) => (this.useful[t] ? c : RAT_ZERO)), treeMax);
    }
    this.work = new Workspace(this.sets, fuse, scratch, this.C.mid !== null, options.slope === undefined ? prepared.ranks : null);
    this.declareRules(options);
  }

  private presetSupply(t: number): number { return this.base?.kind === 'preset' ? this.base.supply.get(this.prepared.bp.templateIds[t]) ?? 0 : 0; }
  private free(t: number): number { return this.prepared.domain.templates[t].owned + this.presetSupply(t); }
  private copyLimit(t: number): number {
    const { bp, domain } = this.prepared, cap = domain.templates[t].supply === 'capped' ? this.free(t) : Infinity;
    return bp.templateSelfConflict[t] === 1 ? Math.min(1, cap) : cap;
  }
  private priced(): boolean { return ratCmp(this.weights.rouble, RAT_ZERO) > 0; }
  /** Roubles of the first copy (0 when the base or the stash supplies it). Further copies: `furtherCopyCosts`. */
  private unitPrice(t: number): number {
    if (!this.priced()) return 0;
    const { domain, graph } = this.prepared, acquisition = domain.templates[t], copies = Math.min(graph.maxCopies[t], this.copyLimit(t)), free = this.free(t);
    if (acquisition.supply === 'capped' || copies <= free) return 0;
    if (copies > 1 && acquisition.standaloneLots.some(o => o.lotSize !== 1)) throw new NotApplicable('lots of several units for a part that can repeat');
    if (free > 1) throw new NotApplicable('several free copies of a part that can repeat beyond them');
    return free === 1 ? 0 : (acquisition.cheapestPrice as number);
  }
  private furtherCopyCosts(t: number): boolean {
    const { domain, graph } = this.prepared;
    return this.priced() && domain.templates[t].supply !== 'capped' && this.free(t) === 1 && Math.min(graph.maxCopies[t], this.copyLimit(t)) > 1;
  }
  private furtherCopyCharge(t: number): Rat { return ratMul(this.weights.rouble, ratFromDouble(this.prepared.domain.templates[t].cheapestPrice as number)); }

  /** The decimal head unit: 1 / unit divides the cost of every leaf that is decimal to 1e-4 of recoil, under the decimal reading of both weights. */
  private mixedCost(cost: readonly Rat[], treeMax: (v: readonly bigint[]) => bigint): CostCoordinate {
    const { params, graph } = this.prepared;
    // score cost = 1000 r x modifier + p x roubles / 1000
    const weights = objectiveWeights(params), r = decimalDenominator(weights.r), p = decimalDenominator(weights.p);
    const extras: { charge: Rat; times: number }[] = [];
    for (let t = 1; t < graph.templateCount; t++) if (this.useful[t] && this.furtherCopyCosts(t)) extras.push({ charge: this.furtherCopyCharge(t), times: graph.maxCopies[t] });
    return splitCost(cost, lcm(10n * r, 1000n * p), extras, treeMax);
  }

  /** The tokens reachable from `slots` through useful edges, `from` included, with slot `without` closed. */
  private reach(from: number, slots: readonly TemplateSlot[], without: number): Future {
    const { bp, graph } = this.prepared, parts = new Uint8Array(bp.templateCount), filled = new Uint8Array(bp.rawSlotIds.length), stack: number[] = [];
    parts[from] = 1;
    const open = (list: readonly TemplateSlot[]): void => {
      for (const s of list) {
        if (s.index === without || this.edges[s.index].length === 0) continue;
        filled[s.rawIdx] = 1;
        for (const c of this.edges[s.index]) if (parts[c] === 0) { parts[c] = 1; stack.push(c); }
      }
    };
    open(slots);
    while (stack.length > 0) open(graph.slotsOf[stack.pop() as number]);
    return { parts, slots: filled };
  }

  /** The most copies of `c` one tree of useful parts holds, copy limits ignored. */
  private physicalCopies(c: number): number {
    const { graph } = this.prepared, k = new Float64Array(graph.templateCount);
    for (let i = graph.topological.length - 1; i >= 0; i--) {
      const t = graph.topological[i];
      let n = t === c ? 1 : 0;
      for (const s of graph.slotsOf[t]) { let best = 0; for (const d of this.edges[s.index]) if (k[d] > best) best = k[d]; n += best; }
      k[t] = n;
    }
    return k[0];
  }

  /** Conflicts, blockers and copy limits among useful tokens, as bits: tokens with the same enemies share one bit. */
  private declareRules(options: FrontierOptions): void {
    const { bp, graph } = this.prepared, enemies = new Map<number, Set<number>>();
    const of = (token: number): Set<number> => { let s = enemies.get(token); if (s === undefined) { s = new Set(); enemies.set(token, s); } return s; };
    const link = (a: number, b: number): void => { of(a).add(b); of(b).add(a); };
    const pairs = bp.templateConflictPairs;
    for (let i = 0; i < pairs.length; i += 2) if (this.useful[pairs[i]] && this.useful[pairs[i + 1]]) link(pairs[i], pairs[i + 1]);
    const fillable = new Set<number>();
    for (const s of graph.slots) if (this.useful[s.owner] && this.edges[s.index].length > 0) fillable.add(s.rawIdx);
    for (let t = 1; t < graph.templateCount; t++) {
      if (!this.useful[t]) continue;
      for (const raw of bp.slotConflictsOf(t)) if (fillable.has(raw)) link(t, -1 - raw);
      const limit = this.copyLimit(t);
      if (limit < Infinity && this.physicalCopies(t) > limit) {
        if (limit !== 1) throw new NotApplicable(`a supply limit of ${limit} copies`);
        link(t, t);
      }
      if (options.slope === undefined && this.furtherCopyCosts(t)) of(t);
    }
    const classes = new Map<string, number>(), bitOf = (token: number): number => (token >= 0 ? this.partBit.get(token) : this.slotBit.get(-1 - token)) as number;
    for (const [token, set] of enemies) {
      const further = token > 0 && options.slope === undefined && this.furtherCopyCosts(token); // the relaxation leaves the charge out: still a bound
      const key = further || set.has(token) ? `one ${token}` : [...set].sort((a, b) => a - b).join();
      let bit = classes.get(key);
      if (bit === undefined) { bit = classes.size; classes.set(key, bit); this.enemiesOf.push([...set, ...(further ? [token] : [])]); }
      if (token >= 0) this.partBit.set(token, bit); else this.slotBit.set(-1 - token, bit);
      if (further) this.sets.extra.set(bit, this.C.split(this.furtherCopyCharge(token)));
    }
    for (const [token, set] of enemies) { let c = 0n; for (const other of set) c |= 1n << BigInt(bitOf(other)); this.sets.conflicts[bitOf(token)] = c; }
  }

  /** The bits with an enemy token that can still appear. */
  private live(future: Future): bigint {
    let keep = 0n;
    this.enemiesOf.forEach((tokens, bit) => { if (tokens.some(x => (x >= 0 ? future.parts[x] : future.slots[-1 - x]) === 1)) keep |= 1n << BigInt(bit); });
    return keep;
  }
  private everything(): bigint { return (1n << BigInt(this.enemiesOf.length)) - 1n; }
  /** The tokens that can appear beside slot `s` when `s` is unique in the build. */
  private outside(s: TemplateSlot): Future {
    let f = this.outsideOf.get(s.index);
    if (f === undefined) { f = this.reach(0, this.prepared.graph.slotsOf[0], s.index); this.outsideOf.set(s.index, f); }
    return f;
  }
  /** What a filling of slot `s` must still remember once the slot is filled. */
  keepAfterSlot(s: TemplateSlot): bigint {
    if (this.enemiesOf.length === 0) return 0n;
    return this.prepared.graph.maxCopies[s.owner] > 1 ? this.everything() : this.live(this.outside(s));
  }
  /** What a partial copy of `t` must still remember while its slots `rest` are open. Its own host slot is a token that is still to come. */
  keepAfterStage(t: number, rest: readonly TemplateSlot[]): bigint {
    if (this.enemiesOf.length === 0) return 0n;
    const { graph } = this.prepared, future = this.reach(t, rest, -1);
    future.parts[t] = 0; // already in the label; a second copy can only come from outside
    if (t === 0) return this.live(future);
    const hosts = graph.slotsHolding[t].filter(s => this.useful[s.owner] && this.edges[s.index].includes(t));
    if (hosts.length !== 1 || graph.maxCopies[t] > 1 || graph.maxCopies[hosts[0].owner] > 1) return this.everything();
    const out = this.outside(hosts[0]);
    future.parts.forEach((_, i) => { if (out.parts[i]) future.parts[i] = 1; });
    future.slots.forEach((_, i) => { if (out.slots[i]) future.slots[i] = 1; });
    future.slots[hosts[0].rawIdx] = 1;
    return this.live(future);
  }

  /** What can fill one slot: nothing (when optional) or any label of any candidate, with the slot's own token present. */
  async slotUnion(s: TemplateSlot): Promise<Labels> {
    const keep = this.keepAfterSlot(s), bit = this.slotBit.get(s.rawIdx), key = `${s.required}|${bit ?? ''}|${keep}|${this.edges[s.index].join()}`;
    const cached = this.unions.get(key);
    if (cached !== undefined) return cached;
    const below = new Map<number, Labels>(), { work } = this;
    for (const c of this.edges[s.index]) below.set(c, (await this.template(c)).out);
    work.begin({ kind: 'filling', below });
    if (!s.required) work.push(0, 0, 0, 0, 0, work.groupOf(0), -1, 0);
    const occupied = bit === undefined ? 0 : this.sets.id(1n << BigInt(bit), 0n);
    for (const [c, f] of below) {
      const groupOf = new Map<number, number>();
      for (const m of new Set(f.set)) { const u = this.sets.merge(occupied, m, keep); groupOf.set(m, u === null ? -1 : work.groupOf(u.id)); }
      for (let i = 0; i < f.n; i++) { const g = groupOf.get(f.set[i]) as number; if (g >= 0) work.push(f.E[i], f.W[i], f.C[i], f.M?.[i] ?? 0, f.L?.[i] ?? 0, g, c, i); }
    }
    const union = work.prune();
    this.unions.set(key, union);
    return union;
  }

  async template(t: number): Promise<TemplateLabels> {
    const cached = this.memo[t];
    if (cached !== null) return cached;
    const { graph } = this.prepared;
    // fillings first: they use the shared workspace
    const slots: Filling[] = [];
    for (const slot of graph.slotsOf[t]) {
      if (!slot.required && this.edges[slot.index].length === 0) continue;
      const union = await this.slotUnion(slot);
      if (union.n !== 1 || union.left[0] !== -1) slots.push({ slot, union });
    }
    slots.sort((a, b) => a.union.n - b.union.n || a.slot.index - b.slot.index);
    const bit = this.partBit.get(t), { work } = this;
    work.begin({ kind: 'part', part: t });
    work.push(this.E.codes[t], this.W.codes[t], this.C.head[t], this.C.mid?.[t] ?? 0, this.C.low?.[t] ?? 0, work.groupOf(this.sets.id(bit === undefined ? 0n : 1n << BigInt(bit), this.needOf.get(t) ?? 0n)), -1, 0);
    let out = work.prune();
    const stages = [out];
    for (const [i, { union }] of slots.entries()) {
      out = await work.combine(out, union, this.keepAfterStage(t, slots.slice(i + 1).map(x => x.slot)));
      stages.push(out);
    }
    return (this.memo[t] = { stages, slots, out });
  }

  /** The root labels: every legal build is covered by one, and every one decodes to a legal build. Computed once. */
  async labels(): Promise<Labels> {
    if (this.memo[0] === null) {
      const { out } = await this.template(0);
      this.met = Int32Array.from(out.set.keys()).filter(i => this.sets.need[out.set[i]] === this.allNeeds);
    }
    return (this.memo[0] as TemplateLabels).out;
  }

  /** The part list of a root label, for the last tie rule. */
  partList(index: number): Int32Array { return sortedRanks(this.prepared.ranks, partsOf((this.memo[0] as TemplateLabels).out, index)); }

  costOf(labels: Labels, i: number): SplitCost { return { head: labels.C[i], mid: labels.M?.[i] ?? 0, low: labels.L?.[i] ?? 0 }; }

  /** The build of root label `index`, in the validator's terms. Without a base in the cost, the cheapest base is named. */
  build(index: number): PhysicalBuild {
    const placements: PhysicalPlacement[] = [];
    const queue = [{ part: 0, label: index, id: ROOT_INSTANCE_ID }];
    for (const { part, label, id } of queue) {
      const { slots, stages } = this.memo[part] as TemplateLabels, filled: { slot: TemplateSlot; child: number; childLabel: number }[] = [];
      let i = label;
      for (let k = slots.length; k > 0; k--) {
        const j = stages[k].right[i], { slot, union } = slots[k - 1];
        i = stages[k].left[i];
        if (union.left[j] >= 0) filled.push({ slot, child: union.left[j], childLabel: union.right[j] });
      }
      // breadth first in the data's slot order, as the MILP decodes: the manifest lists the parts in this order
      for (const { slot, child, childLabel } of filled.sort((a, b) => a.slot.index - b.slot.index)) {
        const itemId = this.prepared.bp.templateIds[child], childInstanceId = `${id}/${slot.slotId}:${itemId}`;
        placements.push({ parentInstanceId: id, slotId: slot.slotId, childInstanceId, itemId });
        queue.push({ part: child, label: childLabel, id: childInstanceId });
      }
    }
    const base = this.base ?? this.prepared.domain.bases.toSorted((a, b) => a.cheapestPrice - b.cheapestPrice)[0];
    return { base: base.kind === 'naked' ? { kind: 'naked' } : { kind: 'preset', presetId: base.presetId }, placements };
  }
}

/** Required items, category groups, and magazine and sighting minimums the receiver does not meet: the templates that meet each. */
function requirementsOf({ params, bp, graph }: Prepared): number[][] {
  const parts = Array.from({ length: bp.templateCount - 1 }, (_, i) => i + 1).filter(t => graph.active[t]), out: number[][] = [];
  for (const id of new Set(params.includeItems ?? [])) out.push([bp.templateIndexOf(id)].filter(t => t > 0 && graph.active[t]));
  for (const group of params.includeCategories ?? []) out.push(parts.filter(t => bp.templateCategoryChain[t].some(c => group.includes(c))));
  const minimum = (limit: number | null | undefined, values: Readonly<Float64Array>): void => { if (limit != null && !(values[0] >= limit)) out.push(parts.filter(t => values[t] >= limit)); };
  minimum(params.minMagCapacity, bp.templateCapacity);
  minimum(params.minSightingRange, bp.templateSightingRange);
  return out;
}

const lcm = (a: bigint, b: bigint): bigint => { let x = a, y = b; while (y !== 0n) [x, y] = [y, x % y]; return (a / x) * b; };
const floorOf = (v: Rat, scale: bigint): bigint => { const n = v.n * scale, q = n / v.d; return n % v.d !== 0n && n < 0n ? q - 1n : q; };
function wholeOf(values: readonly Rat[]): bigint[] { let d = 1n; for (const v of values) d = lcm(d, v.d); return values.map(v => v.n * (d / v.d)); }
