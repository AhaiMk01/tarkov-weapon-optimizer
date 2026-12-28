/**
 * The ladder counterpart of `runSpatialSearch`: one live node, the whole weight range. Where the spatial search splits the range at a weight, this one adds a
 * knot there. The envelope is then exact at that weight, so the same build cannot win again with more than its exact score. Evaluation, bound rules (a bound
 * enters only from a settled verdict) and the result record are the spatial search's.
 */

import { attachCompletion } from '../runtimeErrors';
import type { RuntimeGuard } from '../runtimeGuard';
import { ratCmp, ratFromDouble, ratSub, ratToNumber, type Rat } from './exact';
import { ratRoundUp } from './rational';
import { PUBLIC_REASONS } from './reasons';
import { candidateExact, candidateLower, joinBounds, nodeBound, transportedBounds } from './search';
import type { Bound, Candidate, MaybeBound, NodeEvaluation, SearchInterval, SearchNode, SearchResult } from './search';

export interface LadderSearchOptions<P> {
  interval: SearchInterval;
  evaluate(node: SearchNode): Promise<NodeEvaluation<P>>;
  /** Add a knot at this weight; false when the envelope is exact there already. */
  refine(weight: number): boolean;
  /** Absolute tolerance on the objective. */
  tolerance: number;
  /** Most `evaluate` calls. */
  maxNodes: number;
  guard: RuntimeGuard;
  /** A verified build of this request known beforehand. */
  seed: Candidate<P> | null;
}

export async function runLadderSearch<P>(options: LadderSearchOptions<P>): Promise<SearchResult<P>> {
  const { guard, interval } = options;
  const tolerance = ratFromDouble(Math.max(0, options.tolerance));
  let incumbent = options.seed;
  let incumbentExact: Rat | null = incumbent === null ? null : candidateExact(incumbent);
  let bound: Bound = null;
  let nodes = 0;
  let stopReason: string | null = null;
  let finishedAtStop = false;
  let empty = false;

  const compose = (): Pick<SearchResult<P>, 'lowerBound' | 'upperBound' | 'upperBoundExact' | 'gap'> => {
    const upper: MaybeBound = empty ? undefined : joinBounds(incumbentExact ?? undefined, bound);
    const gap = incumbentExact === null || upper === undefined || upper === null ? null : ratSub(upper, incumbentExact);
    return {
      lowerBound: incumbent === null ? null : candidateLower(incumbent),
      upperBound: upper === undefined ? -Infinity : upper === null ? Infinity : ratRoundUp(upper),
      upperBoundExact: upper,
      gap: incumbent === null ? null : gap === null ? Infinity : ratRoundUp(gap),
    };
  };

  for (;;) {
    await guard.yieldMacrotask();
    if (guard.cancelled()) { stopReason = PUBLIC_REASONS.cancelledByUser; break; }
    if (guard.now() >= guard.deadline) { stopReason = PUBLIC_REASONS.timeLimitReached; break; }
    if (nodes >= options.maxNodes) { stopReason = PUBLIC_REASONS.nodeLimitReached; break; }
    let evaluation: NodeEvaluation<P>;
    try {
      evaluation = await options.evaluate({ id: nodes, interval, bound: bound === null ? Infinity : ratToNumber(bound), incumbentExact });
    } catch (error) {
      const wire = transportedBounds(compose());
      throw attachCompletion(error, {
        nodes, termination: 'limit', witness: incumbent !== null, lower_bound: wire.lower, upper_bound: wire.upper, absolute_gap: wire.gap,
      });
    }
    nodes++;
    if (evaluation.candidate !== null) {
      const exact = candidateExact(evaluation.candidate);
      if (incumbentExact === null || ratCmp(exact, incumbentExact) > 0) { incumbent = evaluation.candidate; incumbentExact = exact; }
    }
    if (evaluation.verdict === 'infeasible') {
      empty = incumbent === null;
      if (!empty) stopReason = PUBLIC_REASONS.requiredProofPrerequisiteUnavailable;
      break;
    }
    if (evaluation.verdict === 'unresolved' || evaluation.verdict === 'failed') {
      stopReason = evaluation.reason ?? PUBLIC_REASONS.requiredProofPrerequisiteUnavailable;
      finishedAtStop = evaluation.finished === true;
      break;
    }
    if (evaluation.verdict === 'solved') {
      bound = nodeBound(bound, evaluation.evidence);
      if (bound !== null && incumbentExact !== null && ratCmp(ratSub(bound, incumbentExact), tolerance) <= 0) break;
    }
    if (evaluation.exact || evaluation.splitAt === undefined || !options.refine(evaluation.splitAt)) {
      stopReason = PUBLIC_REASONS.requiredProofPrerequisiteUnavailable;
      finishedAtStop = evaluation.exact;
      break;
    }
  }

  const completed = stopReason === null;
  return {
    incumbent, nodes, aprioriFathomed: 0, ...compose(),
    completed, finished: completed || finishedAtStop, stopReason, empty, certified: completed && incumbent !== null,
  };
}
