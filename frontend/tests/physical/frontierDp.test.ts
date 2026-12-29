// The frontier DP as production runs it (ADR 0014): the request gate, the lossless coordinates, the published closure, the tie rule, and every way back to the
// Precise MILP. Scores against the exhaustive oracle, and the planted faults, are in reference/harness/frontier*.differential.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { OptimizeResponse } from '../../src/api/client';
import { buildCompatibilityMap } from '../../src/solver/compatibilityMap';
import { ratAdd, ratCmp, ratFromDouble, ratSub, ratToNumber, type Rat } from '../../src/solver/physical/exact';
import { FrontierAttempt, FrontierUnavailable } from '../../src/solver/physical/frontier/attempt';
import { NotApplicable, coordinate, type TreeMax } from '../../src/solver/physical/frontier/coordinate';
import { refusalOf } from '../../src/solver/physical/frontier/eligibility';
import { Frontier } from '../../src/solver/physical/frontier/frontier';
import { FRONTIER_LIMITS, FrontierStopped, Fuse, type FrontierLimits } from '../../src/solver/physical/frontier/fuse';
import { RuleSets, Scratch, Workspace, type Labels } from '../../src/solver/physical/frontier/labels';
import type { PhysicalBuild } from '../../src/solver/physical/validate';
import { fixedGuard, type RuntimeGuard } from '../../src/solver/runtimeGuard';
import { solve } from '../../src/solver/solver';
import type { ItemLookup, SolveParams } from '../../src/solver/types';
import { gun, gunWith, lookupOf, mod, slot, trader, WEAPON } from './lpFixtures';

const paramsOf = (lookup: ItemLookup, extra: Partial<SolveParams> = {}): SolveParams => ({
  weaponId: WEAPON, itemLookup: lookup, compatibilityMap: buildCompatibilityMap(WEAPON, lookup),
  ergoWeight: 1, recoilWeight: 1, priceWeight: 0.01, fleaAvailable: true, preciseMode: true, ...extra,
});

/** Two slots with real trade-offs: 'a' and 'c' are light, 'b' and 'd' give more. */
const world = (): ItemLookup => lookupOf(
  gunWith(WEAPON, { weight: 2, ergo: 40, recoilV: 90, recoilH: 60, slots: [slot('grip', ['a', 'b']), slot('stock', ['c', 'd'])] }),
  ['a', mod('a', { ergo: 4, recoil: -0.01, weight: 0.1, offers: [trader('prapor', 1, 100)] })], ['b', mod('b', { ergo: 9, recoil: -0.04, weight: 1.9, offers: [trader('prapor', 1, 900)] })],
  ['c', mod('c', { ergo: 1, recoil: -0.08, weight: 0.4, offers: [trader('prapor', 1, 200)] })], ['d', mod('d', { ergo: 12, recoil: -0.02, weight: 2.3, offers: [trader('prapor', 1, 1500)] })],
);
const TED: Partial<SolveParams> = { useTrueErgo: true, ergoWeight: 0.01, recoilWeight: 1, priceWeight: 1e-8 };

const guardOf = (over: Partial<RuntimeGuard> = {}): RuntimeGuard => ({ ...fixedGuard(performance.now() + 60_000), ...over });
const milp = (params: SolveParams): Promise<OptimizeResponse> => solve({ ...params, exactSolver: { kind: 'milp' } });

/** The production limits with some of them changed while `body` runs. */
async function withLimits<T>(over: Partial<FrontierLimits>, body: () => Promise<T>): Promise<T> {
  const limits = FRONTIER_LIMITS as { -readonly [K in keyof FrontierLimits]: number }, saved = { ...limits };
  Object.assign(limits, over);
  try {
    return await body();
  } finally {
    Object.assign(limits, saved);
  }
}

test('gate 1: what a finished label answers is allowed, every other constraint is refused with its reason', () => {
  const base = paramsOf(world());
  const allowed: Partial<SolveParams>[] = [
    {}, TED, { minTed: 12.5 }, { preventOverswing: true }, { minErgonomics: 40, maxWeight: 4 }, { minMagCapacity: 30, minSightingRange: 100 }, { equipErgoModifier: -0.15 },
    { includeItems: ['a'], excludeItems: ['b'], includeCategories: [['x']], ownedItems: ['c'] }, { barterAvailable: true, playerLevel: 12 },
    { maxRecoilV: 90, maxRecoilSum: 200, priceWeight: 0 }, { maxPrice: null, maxMOA: null, useTchebycheff: false },
  ];
  for (const extra of allowed) assert.equal(refusalOf({ ...base, ...extra }), null, JSON.stringify(extra));
  const refused: [Partial<SolveParams>, RegExp][] = [
    [{ maxPrice: 50_000 }, /price cap/], [{ maxPrice: 0 }, /price cap/], [{ maxMOA: 1.5 }, /MOA cap/], [{ useTchebycheff: true }, /Sweet Spot/],
    [{ equipErgoModifier: 0.1 }, /positive gear modifier/], [{ maxRecoilV: 90 }, /recoil cap/], [{ maxRecoilSum: 200 }, /recoil cap/],
    [{ maxRecoilV: 90, priceWeight: 0, recoilWeight: 0 }, /recoil cap/], [{ minTed: Number.NaN }, /TED floor/], [{ ergoWeight: Infinity }, /ergonomics weight/],
    [{ somethingNew: 0 } as Partial<SolveParams>, /unknown field somethingNew/],
  ];
  for (const [extra, reason] of refused) assert.match(refusalOf({ ...base, ...extra }) ?? 'allowed', reason, JSON.stringify(extra));
});

test('a refused request is answered by the MILP exactly as if the DP had never been asked, and the reason is in the telemetry only', async () => {
  for (const [extra, detail] of [[{ maxPrice: 1_500 }, 'price cap'], [{ maxRecoilSum: 200 }, 'recoil cap with a cost that is not recoil alone']] as const) {
    const params = paramsOf(world(), extra), asked = await solve(params), direct = await milp(params);
    assert.equal(asked.proof_authority, 'native_two_seed');
    assert.equal(asked.optimization.engine, 'milp', 'the solver that answered, not the one that was asked first');
    const { frontier_fallback, ...bounds } = asked.optimization;
    assert.deepEqual(frontier_fallback, { cause: 'refused', detail });
    assert.deepEqual({ ...asked, optimization: bounds, solve_time_ms: 0 }, { ...direct, solve_time_ms: 0 });
  }
});

test('a part with several free copies that can also be bought is refused: its price depends on the rest of the build', async () => {
  const lookup = lookupOf(
    gun(WEAPON, { slots: [slot('s1', ['a']), slot('s2', ['a']), slot('s3', ['a'])] }), ['a', mod('a', { ergo: 5, offers: [trader('prapor', 1, 100)] })],
  );
  const response = await solve(paramsOf(lookup, { ownedItems: ['a', 'a'] }));
  assert.deepEqual([response.proof_authority, response.optimization.frontier_fallback?.cause], ['native_two_seed', 'refused']);
  assert.equal(response.selected_item_ids.length, 3);
});

const everyLeaf: TreeMax = values => values.reduce((sum, v) => sum + v, 0n);
const sumOf = (values: readonly number[]): Rat => values.map(ratFromDouble).reduce((a, b) => ({ n: a.n * b.d + b.n * a.d, d: a.d * b.d }));

test('gate 2: the codes of a coordinate add up to the exact binary64 sum, and keep its order', () => {
  const leaves = [0.1, 0.2, 0.30000000000000004, -0.07, 1.265, 0.0049];
  const c = coordinate('weight', leaves, [1, 100, 10_000], everyLeaf);
  const subsets = Array.from({ length: 1 << leaves.length }, (_, mask) => leaves.map((_, i) => i).filter(i => (mask >> i) & 1)).filter(s => s.length > 0);
  const sums = subsets.map(s => ({ code: s.reduce((sum, i) => sum + c.codes[i], 0), exact: sumOf(s.map(i => leaves[i])) }));
  for (const { code, exact } of sums) assert.equal(ratCmp(c.exact(code), exact), 0);
  sums.sort((a, b) => ratCmp(a.exact, b.exact));
  for (let i = 1; i < sums.length; i++) assert.equal(Math.sign(sums[i].code - sums[i - 1].code), ratCmp(sums[i].exact, sums[i - 1].exact), 'the codes are ordered as the sums');
  assert.notEqual(ratCmp(c.exact(c.codes[0] + c.codes[1]), c.exact(c.codes[2])), 1, '0.1 + 0.2 and the double nearest to it stay different numbers');
});

test('gate 2: leaves that need more bits than a double has are refused, never rounded', () => {
  assert.throws(() => coordinate('weight', [1e9, 1 / 3, Math.PI * 1e-9], [1, 1000], everyLeaf), NotApplicable);
});

test('gate 2: `approx` is off by a few ulps at most, also for the largest codes that are accepted', () => {
  const units = [1, 100, 10_000];
  let accepted = 0, largest = 0;
  for (let k = 0; k < 40; k++) {
    for (const leaves of [[2 ** k + 1, 2 ** -15, 2 ** -40], [2 ** k + 1, 2 ** -3, 2 ** -(48 - k)], [2 ** k + 0.1, 2 ** k + 0.7, 2 ** (k - 1) + 0.3]]) {
      let c: ReturnType<typeof coordinate>;
      try { c = coordinate('weight', leaves, units, everyLeaf); } catch (error) { assert.ok(error instanceof NotApplicable); continue; }
      accepted++;
      for (let mask = 1; mask < 8; mask++) {
        const code = leaves.reduce((sum, _, i) => sum + ((mask >> i) & 1 ? c.codes[i] : 0), 0), exact = c.exact(code);
        largest = Math.max(largest, code);
        const off = Math.abs(ratToNumber(ratSub(ratFromDouble(c.approx(code)), exact)));
        assert.ok(off <= 4 * Number.EPSILON * ratToNumber(exact), `${leaves}: ${c.approx(code)} is off by ${off}`);
      }
    }
  }
  assert.ok(accepted > 40 && largest > 2 ** 49, `${accepted} accepted, the largest code is ${largest}`);
});

/** A gun of `weight` whose two slots each need one part. */
const pairOf = (weight: number, p: number, q: number): ItemLookup =>
  lookupOf(gun(WEAPON, { weight, slots: [slot('one', ['p'], true), slot('two', ['q'], true)] }), ['p', mod('p', { weight: p })], ['q', mod('q', { weight: q })]);

test('a weight cap equal to the exact weight of the only build never proves that there is none', async () => {
  const packed = 2 ** 26 + 1, light = [2 ** -15, 2 ** -40];
  const response = await solve(paramsOf(pairOf(packed, light[0], light[1]), { maxWeight: packed + light[0] + light[1] }));
  assert.notEqual(response.physical_certificate, 'certified_infeasible');
  assert.deepEqual(response.optimization.frontier_fallback, { cause: 'refused', detail: 'weight: the leaves need more than 51 bits together' });

  // Accepted by the packing, and one ulp of the total is far more than 1e-8 kg.
  const heavy = [9758461713.8, 8917136192.3, 9968390464.8], cap = 28643988370.899998;
  assert.ok(ratCmp(ratFromDouble(cap), heavy.map(ratFromDouble).reduce(ratAdd)) >= 0);
  const kept = await solve(paramsOf(pairOf(heavy[0], heavy[1], heavy[2]), { maxWeight: cap }));
  assert.deepEqual([kept.physical_certificate, kept.proof_authority, kept.selected_item_ids], ['certified_optimal', 'frontier_dp_closure', ['p', 'q']]);
});

test('a score that is a small difference of large terms still selects the exact optimum', async () => {
  const one = (weight: number, ergo: number, a: Parameters<typeof mod>[1], b: Parameters<typeof mod>[1]): ItemLookup =>
    lookupOf(gun(WEAPON, { weight, ergo, slots: [slot('one', ['a', 'b'], true)] }), ['a', mod('a', a)], ['b', mod('b', b)]);
  const large: Partial<SolveParams> = { useTrueErgo: true, ergoWeight: 1e10, recoilWeight: 0 };
  // ergonomics against price
  const priced = one(0, 50, { weight: 3.16, offers: [trader('prapor', 1, 449367088607595)] }, { weight: 3.08, offers: [trader('prapor', 1, 474025974025974)] });
  // ergonomics against the weight penalty, inside a TED close to 0
  const balanced = one(0.4, 0.4, { weight: 4.4, ergo: 37.1 }, { weight: 9.6, ergo: 69.6 });
  for (const [lookup, priceWeight, best] of [[priced, 1, 'b'], [balanced, 0, 'a']] as const) {
    const response = await solve(paramsOf(lookup, { ...large, priceWeight }));
    assert.deepEqual([response.physical_certificate, response.proof_authority, response.selected_item_ids], ['certified_optimal', 'frontier_dp_closure', [best]]);
  }
});

test('a closure is published under its own authority: gap 0, no tolerance, no nodes, no native field; and it scores what the MILP proves', async () => {
  for (const extra of [{}, TED, { ...TED, minTed: 30 }, { preventOverswing: true, maxWeight: 5 }, { priceWeight: 0, maxRecoilSum: 140 }]) {
    const params = paramsOf(world(), extra), closed = await solve(params), native = await milp(params), label = JSON.stringify(extra);
    assert.deepEqual([closed.status, closed.physical_certificate, closed.proof_authority], ['optimal', 'certified_optimal', 'frontier_dp_closure'], label);
    assert.deepEqual(closed.optimization, { lower_bound: closed.objective_value, upper_bound: closed.objective_value, absolute_gap: 0, tolerance: 0, nodes: 0, termination: 'optimal', engine: 'dp' }, label);
    assert.equal(native.optimization.engine, 'milp', label);
    assert.deepEqual([native.physical_certificate, native.proof_authority], ['certified_optimal', 'native_two_seed'], label);
    const ahead = (closed.objective_value as number) - (native.objective_value as number);
    assert.ok(ahead >= -1e-9 && ahead <= native.optimization.tolerance, `${label}: ${ahead}`);
  }
});

test('an empty closure proves infeasibility, without a bound', async () => {
  for (const extra of [{ minTed: 101 }, { maxWeight: 1 }, { includeItems: ['a', 'b'] }]) {
    const response = await solve(paramsOf(world(), extra));
    assert.deepEqual([response.status, response.physical_certificate, response.proof_authority], ['infeasible', 'certified_infeasible', 'frontier_dp_closure'], JSON.stringify(extra));
    assert.deepEqual(response.optimization, { lower_bound: null, upper_bound: null, absolute_gap: null, tolerance: 0, nodes: 0, termination: 'optimal', engine: 'dp' });
  }
});

test('ties: higher TED, then lower weight, then fewer parts, then the smaller ids, also between labels that are equal in everything else', async () => {
  const twin = { ergo: 5, recoil: -0.02, weight: 0.3, offers: [trader('prapor', 1, 100)] };
  const lookup = lookupOf(
    gun(WEAPON, { weight: 2, ergo: 10, slots: [slot('one', ['z', 'm', 'pair']), slot('two', ['y', 'k'])] }),
    ['z', mod('z', twin)], ['m', mod('m', twin)], ['y', mod('y', twin)], ['k', mod('k', twin)],
    // the same totals as 'm', in two parts
    ['pair', mod('pair', { ergo: 2, recoil: -0.01, weight: 0.1, offers: [trader('prapor', 1, 40)], slots: [slot('rest', ['half'], true)] })],
    ['half', mod('half', { ergo: 3, recoil: -0.01, weight: 0.2, offers: [trader('prapor', 1, 60)] })],
  );
  for (const extra of [{}, TED]) assert.deepEqual((await solve(paramsOf(lookup, extra))).selected_item_ids.toSorted(), ['k', 'm']);

  const heavy = lookupOf(
    gun(WEAPON, { weight: 2, ergo: 10, slots: [slot('one', ['a_heavy', 'light'], true)] }),
    ['a_heavy', mod('a_heavy', { ergo: 5, weight: 0.9 })], ['light', mod('light', { ergo: 5, weight: 0.2 })],
  );
  assert.deepEqual((await solve(paramsOf(heavy))).selected_item_ids, ['light'], 'the score ignores weight, the tie does not');
});

const tampered = (build: PhysicalBuild): PhysicalBuild => ({ ...build, placements: build.placements.slice(1) });

test('the validator has the last word: a build it rejects, or scores differently, is not published and the MILP answers', async () => {
  const { build } = Frontier.prototype;
  const params = paramsOf(world()), direct = await milp(params);
  Frontier.prototype.build = function (index) { return tampered(build.call(this, index)); };
  try {
    const response = await solve(params);
    assert.equal(response.optimization.frontier_fallback?.cause, 'rejected');
    assert.equal(response.proof_authority, 'native_two_seed');
    assert.deepEqual(response.slot_pairs, direct.slot_pairs);
  } finally {
    Frontier.prototype.build = build;
  }
});

test('an unexpected failure inside the DP is not the player\'s problem: the MILP answers', async () => {
  const { labels } = Frontier.prototype;
  Frontier.prototype.labels = () => Promise.reject(new Error('planted'));
  try {
    const response = await solve(paramsOf(world()));
    assert.deepEqual(response.optimization.frontier_fallback, { cause: 'fault', detail: 'planted' });
    assert.deepEqual([response.status, response.proof_authority], ['optimal', 'native_two_seed']);
  } finally {
    Frontier.prototype.labels = labels;
  }
});

const FUSES: [string, Partial<FrontierLimits>][] = [
  ['labels', { stepLabels: 1 }], ['table', { tableCells: 1 }], ['pairs', { pairs: 1 }], ['pruning', { pruneWork: 1 }], ['deadline', { milliseconds: 0 }],
];
for (const [stop, limits] of FUSES) {
  test(`fuse: the ${stop} limit stops the attempt with its reason, its memory is released, and the MILP answers`, async () => {
    const params = paramsOf(world(), TED);
    const attempt = new FrontierAttempt(guardOf(), { ...FRONTIER_LIMITS, ...limits });
    await assert.rejects(attempt.solve(params), (error: unknown) => {
      assert.ok(error instanceof FrontierUnavailable);
      assert.deepEqual(error.fallback, { cause: 'stopped', detail: stop });
      return true;
    });
    attempt.release();
    assert.equal(attempt.scratch.bytes, 0);

    const released: number[] = [], { release } = FrontierAttempt.prototype;
    FrontierAttempt.prototype.release = function () { release.call(this); released.push(this.scratch.bytes); };
    try {
      const response = await withLimits(limits, () => solve(params)), direct = await milp(params);
      assert.deepEqual(response.optimization.frontier_fallback, { cause: 'stopped', detail: stop });
      assert.deepEqual([response.status, response.proof_authority, response.objective_value], ['optimal', 'native_two_seed', direct.objective_value]);
      assert.deepEqual(released, [0], 'released once, before the MILP answers');
    } finally {
      FrontierAttempt.prototype.release = release;
    }
  });
}

test('fuse: many rule sets times many ergonomics values stop the step before its table is allocated', () => {
  const sets = new RuleSets(), work = new Workspace(sets, new Fuse(guardOf(), FRONTIER_LIMITS, Infinity), new Scratch(), false, null), steps = 2_100;
  work.begin({ kind: 'part', part: 0 });
  for (let i = 0; i < steps; i++) work.push(i, i, i, 0, 0, work.groupOf(sets.id(BigInt(i), 0n)), -1, 0);
  assert.ok(steps * steps > FRONTIER_LIMITS.tableCells);
  const native = globalThis.Float64Array, lengths: number[] = [];
  globalThis.Float64Array = new Proxy(native, { construct: (target, args) => { lengths.push(Number(args[0])); return Reflect.construct(target, args); } });
  try {
    assert.throws(() => work.prune(), (error: unknown) => error instanceof FrontierStopped && error.stop === 'table');
  } finally {
    globalThis.Float64Array = native;
  }
  assert.deepEqual(lengths.filter(n => n > FRONTIER_LIMITS.tableCells), []);
});

test('fuse: too many rule sets for the pruning table are never compared pair by pair for the early test', async () => {
  let compared = 0;
  class CountingSets extends RuleSets {
    override covers(a: number, b: number): boolean { compared++; return super.covers(a, b); }
  }
  const sets = new CountingSets(), work = new Workspace(sets, new Fuse(guardOf(), FRONTIER_LIMITS, Infinity), new Scratch(), false, null);
  const labels = (n: number): Labels => ({
    n, origin: { kind: 'part', part: 0 }, E: new Float64Array(n), W: new Float64Array(n), C: new Float64Array(n), M: null, L: null,
    set: Int32Array.from({ length: n }, (_, i) => sets.id(BigInt(i), 0n)), left: new Int32Array(n), right: new Int32Array(n), mark: new Float64Array(n),
  });
  await assert.rejects(work.combine(labels(2_100), labels(1), 0xffffn), (error: unknown) => error instanceof FrontierStopped && error.stop === 'table');
  assert.equal(compared, 0);
});

test('an attempt never runs past the request\'s own deadline, however much of its 10 seconds is left', async () => {
  let now = 0;
  const attempt = new FrontierAttempt(guardOf({ deadline: 50, now: () => now, yieldMacrotask: async () => { now = 60; } }));
  await assert.rejects(attempt.solve(paramsOf(world())), /stopped, deadline/);
});

test('a cancel that arrives while the DP runs ends the request as cancelled, not as a result', async () => {
  let cancelled = false;
  const guard = guardOf({ cancelled: () => cancelled, yieldMacrotask: async () => { cancelled = true; } });
  const response = await solve(paramsOf(world(), { guard }));
  assert.deepEqual([response.status, response.reason, response.physical_certificate, response.selected_items.length], ['incomplete', 'Cancelled by user', 'none', 0]);
});

test('small prune steps and a small table change nothing: the same score and the same parts', async () => {
  for (const extra of [{}, TED, { ...TED, minTed: 30 }]) {
    const params = paramsOf(world(), extra), full = await solve(params), tight = await withLimits({ pruneEvery: 2, tableCells: 64 }, () => solve(params));
    assert.deepEqual({ ...tight, solve_time_ms: 0 }, { ...full, solve_time_ms: 0 });
  }
});
