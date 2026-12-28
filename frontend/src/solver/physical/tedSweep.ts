/**
 * One request solved at several TED floors (`docs/proofs/count-model.md` section 23; `docs/stage3/ted-axis-explore.md`).
 *
 * Raising the floor only removes builds. So, within one domain and one objective:
 *   - an upper bound proved at a floor holds at every higher floor;
 *   - a floor proved to have no build leaves none at any higher floor;
 *   - a verified build whose exact TED reaches a floor is a build of that floor, and when its score is within the tolerance of such a bound it is an optimum
 *     there. No solve is needed.
 *
 * Every fact is stored with the exact floor it was proved at and read only at that floor or a higher one, and it is filed under its domain and objective.
 * Solving the floors in descending order therefore wastes solves but can never carry an emptiness or a bound downwards. {@link sweepTedFloors} sorts them.
 *
 * A step that does need a solve runs the weight ladder with the knots of the earlier steps, whose winners tend to have the same weights.
 */

import { readsTed, tedFloorOf } from '../trueErgo';
import type { FloorTransfer, ItemLookup, PhysicalClassifiers, SolveParams, TedSweepHandle } from '../types';
import { ratCmp, ratFromDouble, ratGe, ratLe, ratString, ratSub, type Rat } from './exact';
import type { IntegerNoGood } from './fastCut';
import { axesOfStats } from './objective';
import { classifyOptimize, isMoaDependent } from './outcome';
import { scoreEnclosure } from './proof';
import { ratAbs, ratFromString, ratRoundUp } from './rational';
import {
  exactScoreOf, newTelemetry, resolvePreciseTolerance, solvePrecise,
  type PreciseContext, type PreciseResult, type PreciseSummary, type VerifiedBuild,
} from './solvePrecise';

/** An exact TED floor; `null` is a request without one. */
type Floor = Rat | null;

interface ProvedBound { floor: Floor; upper: Rat }
interface FoundBuild { floor: Floor; ted: Rat; build: VerifiedBuild }
interface FloorCutAt { floor: Floor; cut: IntegerNoGood }

interface DomainFacts {
  readonly lookup: ItemLookup;
  readonly classifiers: PhysicalClassifiers | undefined;
  readonly key: string;
  readonly knots: number[];
  readonly cuts: FloorCutAt[];
  readonly builds: FoundBuild[];
  /** The least floor proved to have no build. */
  empty: { floor: Floor } | null;
  /** Proved upper bounds by objective. */
  readonly bounds: Map<string, ProvedBound[]>;
  solves: number;
}

/** Fields that are neither domain nor objective: the loaded data (compared by identity), the floor itself, and how the solve runs. */
const NOT_DOMAIN: ReadonlySet<keyof SolveParams> = new Set<keyof SolveParams>([
  'itemLookup', 'compatibilityMap', 'physicalOptions', 'minTed', 'preventOverswing', 'tedSweep', 'guard', 'timeLimitMs', 'maxSpatialNodes', 'objectiveTolerance',
  'preciseMode', 'precisionRequest',
]);
const OBJECTIVE: ReadonlySet<keyof SolveParams> = new Set<keyof SolveParams>(['ergoWeight', 'recoilWeight', 'priceWeight', 'useTrueErgo', 'useTchebycheff', 'idealPoint']);

/** Canonical text of some fields. A field this file does not know belongs to the domain, so a new request option can only split the facts, never mix them. */
const keyOf = (params: SolveParams, keep: (field: keyof SolveParams) => boolean): string =>
  JSON.stringify((Object.keys(params) as (keyof SolveParams)[]).filter(keep).sort().map(field => [field, params[field] ?? null]));

const textOf = (floor: Floor): string | null => (floor === null ? null : ratString(floor));
/** Does a fact proved at `at` hold at `floor`? */
const holdsAt = (at: Floor, floor: Floor): boolean => at === null || (floor !== null && ratLe(at, floor));

export class TedFloorSweep implements TedSweepHandle {
  readonly kind = 'ted-floor-sweep';
  private readonly domains: DomainFacts[] = [];

  /** Solve the request of `context` at its own floor, or answer it from the earlier solves of this sweep. */
  async solve(context: PreciseContext): Promise<PreciseResult> {
    const { params } = context;
    const facts = this.factsOf(params);
    const objective = keyOf(params, field => OBJECTIVE.has(field));
    const least = tedFloorOf(params);
    const floor: Floor = least === null ? null : ratFromDouble(least);

    const witness = bestAt(facts, params, floor);
    const known = answerFrom(facts, params, objective, floor, witness);
    if (known !== null) return known;

    const floorCuts = facts.cuts.filter(c => holdsAt(c.floor, floor)).map(c => c.cut);
    const carried = floorCuts.length;
    const result = await solvePrecise({
      ...context,
      // Only a stepped floor has neighbours to share the ladder with.
      tedModel: params.minTed == null ? 'nodes' : 'ladder',
      carry: { knots: facts.knots, floorCuts, cutPrefix: `floor_cut_${facts.solves++}`, seed: witness?.build ?? null },
    });
    facts.cuts.push(...floorCuts.slice(carried).map(cut => ({ floor, cut })));
    if (result.kind === 'empty' && (facts.empty === null || holdsAt(floor, facts.empty.floor))) facts.empty = { floor };
    if (result.kind === 'build') {
      facts.builds.push({ floor, ted: ratFromString(result.best.stats.exact.ted), build: result.best });
      if (result.certified) facts.bounds.set(objective, [...(facts.bounds.get(objective) ?? []), { floor, upper: ratFromDouble(result.summary.upperBound) }]);
    }
    return result;
  }

  private factsOf(params: SolveParams): DomainFacts {
    const key = keyOf(params, field => !NOT_DOMAIN.has(field) && !OBJECTIVE.has(field));
    const { itemLookup: lookup, physicalOptions: classifiers } = params;
    let facts = this.domains.find(d => d.lookup === lookup && d.classifiers === classifiers && d.key === key);
    if (facts === undefined) {
      facts = { lookup, classifiers, key, knots: [], cuts: [], builds: [], empty: null, bounds: new Map(), solves: 0 };
      this.domains.push(facts);
    }
    return facts;
  }
}

/** The known build that is best under this request's objective among those that reach the floor, scored under it. */
function bestAt(facts: DomainFacts, params: SolveParams, floor: Floor): { floor: Floor; score: Rat; build: VerifiedBuild } | null {
  let best: { found: FoundBuild; score: Rat } | null = null;
  for (const found of facts.builds) {
    if (floor !== null && !ratGe(found.ted, floor)) continue;
    const score = exactScoreOf(params, found.build.stats);
    if (best === null || ratCmp(score, best.score) > 0) best = { found, score };
  }
  if (best === null) return null;
  const { found, score } = best;
  const enclosure = scoreEnclosure(score);
  const axes = axesOfStats(found.build.stats, params.useTrueErgo === true);
  return { floor: found.floor, score, build: { ...found.build, axes, score: enclosure.nominal, scoreLower: enclosure.lower, scoreUpper: enclosure.upper } };
}

function answerFrom(facts: DomainFacts, params: SolveParams, objective: string, floor: Floor, witness: ReturnType<typeof bestAt>): PreciseResult | null {
  const tolerance = resolvePreciseTolerance(params);
  const moaDependent = isMoaDependent(params);
  const summary = (transfer: FloorTransfer, bounds: Pick<PreciseSummary, 'lowerBound' | 'upperBound' | 'gap' | 'bounds'>): PreciseSummary => ({
    nodes: 0, ...bounds, tolerance, completed: true, spatial: readsTed(params), telemetry: newTelemetry(), transfer,
  });

  if (facts.empty !== null && holdsAt(facts.empty.floor, floor)) {
    const provedAt = textOf(facts.empty.floor);
    return {
      kind: 'empty', source: 'request', detail: `no build reaches the lower TED floor ${provedAt}`,
      outcome: classifyOptimize({ mode: 'precise', authority: 'native_two_seed', moaDependent, end: 'empty', witness: false, searchFinished: true }),
      summary: summary({ kind: 'infeasible-below', floor: textOf(floor), provedAt, upperBound: null }, { lowerBound: null, upperBound: -Infinity, gap: null, bounds: { lower: null, upper: null, gap: null } }),
    };
  }
  if (witness === null) return null;
  const bound = (facts.bounds.get(objective) ?? []).filter(b => holdsAt(b.floor, floor)).reduce<ProvedBound | null>((x, b) => (x === null || ratCmp(b.upper, x.upper) < 0 ? b : x), null);
  // A build that scores above the bound by more than the tolerance refutes it: the floor gets a solve of its own.
  if (bound === null || ratCmp(ratAbs(ratSub(bound.upper, witness.score)), ratFromDouble(tolerance)) > 0) return null;

  const { build } = witness;
  const upper = ratCmp(bound.upper, witness.score) >= 0 ? bound.upper : witness.score;
  const upperBound = ratRoundUp(upper);
  const gap = ratRoundUp(ratSub(upper, witness.score));
  const kind = textOf(witness.floor) === textOf(bound.floor) ? 'coverage' : 'plateau';
  return {
    kind: 'build', best: build, certified: true,
    outcome: classifyOptimize({ mode: 'precise', authority: 'native_two_seed', moaDependent, end: 'optimum', witness: true, searchFinished: true }),
    summary: summary(
      { kind, floor: textOf(floor), provedAt: textOf(bound.floor), upperBound: ratString(bound.upper), witnessFrom: textOf(witness.floor) },
      { lowerBound: build.scoreLower, upperBound, gap, bounds: { lower: build.scoreLower, upper: upperBound, gap } },
    ),
  };
}

/** One request at every floor, solved in ascending order and answered in the caller's. `context.params` may set Prevent Overswing: the higher floor binds. */
export async function sweepTedFloors(context: PreciseContext, floors: readonly number[]): Promise<PreciseResult[]> {
  const sweep = new TedFloorSweep();
  const results = new Array<PreciseResult>(floors.length);
  const ascending = floors.map((_, i) => i).sort((a, b) => floors[a] - floors[b]);
  for (const i of ascending) results[i] = await sweep.solve({ ...context, params: { ...context.params, minTed: floors[i] } });
  return results;
}
