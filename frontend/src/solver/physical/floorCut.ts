/**
 * Builds at the edge of a TED floor (`docs/proofs/count-model.md` section 23).
 *
 * The solver admits a point that misses the row `ted >= floor` by its feasibility tolerance, and the exact validator rejects the build. No refinement of the
 * weight range removes such a point: its penalty is already exact there. Splitting on it took about 300 solves at a floor 1e-8 above a reachable TED and then
 * ended without a certificate. The cut below excludes the build's multiset of parts instead.
 *
 * TED reads only the ergonomics and the weight, which are sums over the installed parts. Every placement and every base of one multiset therefore has the same
 * TED, so the cut removes builds below the floor and no other. It stays valid at every higher floor.
 */

import { ratCmp, ratFromDouble, ratSub, type Rat } from './exact';
import { integerNoGood, type DecisionColumn, type IntegerNoGood } from './fastCut';
import { ratFromString } from './rational';
import type { FastModel } from './specializeFast';
import { missesTedFloorOnly, type PhysicalValidation } from './validate';

/** Points of TED: above what the row, bound and integrality tolerances can add up to on the TED row, far below any step of the item data. */
export const FLOOR_BOUNDARY_SLACK = 1e-5;
/** The most multisets one request cuts out before it ends without a certificate. */
export const MAX_FLOOR_CUTS = 32;

/** The rejected build misses only the TED floor, by no more than {@link FLOOR_BOUNDARY_SLACK}. */
export function missesFloorAtBoundary({ stats, violations }: Pick<PhysicalValidation, 'stats' | 'violations'>, floor: Rat | null): boolean {
  return floor !== null && stats !== null && missesTedFloorOnly(violations)
    && ratCmp(ratSub(floor, ratFromString(stats.exact.ted)), ratFromDouble(FLOOR_BOUNDARY_SLACK)) <= 0;
}

/**
 * The cut that excludes the multiset of parts of a model point. `'only multiset'`: no part can be installed, so the bare weapon was the only one and the
 * model has no build left. `null`: the point is not one the model can hold.
 */
export function multisetCut(name: string, model: Pick<FastModel, 'graph' | 'count'>, values: Readonly<Record<string, number>>): IntegerNoGood | 'only multiset' | null {
  const counts: DecisionColumn[] = [];
  for (let t = 1; t < model.graph.templateCount; t++) {
    const column = model.count(t);
    if (column !== null) counts.push({ name: column, lo: 0, hi: model.graph.maxCopies[t] });
  }
  return counts.length === 0 ? 'only multiset' : integerNoGood(name, counts, values);
}
