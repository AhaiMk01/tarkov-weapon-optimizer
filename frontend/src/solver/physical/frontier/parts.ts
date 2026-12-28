/**
 * The last tie rule of the frontier DP (ADR 0014, decision 2.4): of two builds with the same score, TED, weight and ergonomics the one with the smaller sorted
 * list of part ids wins. A shorter list is smaller, and lists of one length compare id by id.
 *
 * Length comes first because the DP compares partial builds. Adding the same parts to two lists keeps this order. It does not keep the plain dictionary order:
 * `[a]` sorts before `[a, b]`, but `[a, c]` sorts after `[a, b, c]`.
 */

export interface PartRanks {
  /** Template -> its position among the part ids in string order. */
  readonly rank: Int32Array;
  /** Template -> a fixed pseudo-random whole number. The sum over a list tells two lists apart without reading them. */
  readonly mark: Float64Array;
}

/** Sums of up to 2^13 marks stay exact in a double. */
const MARK_BITS = 40;

export function rankParts(ids: readonly string[]): PartRanks {
  const order = ids.map((_, t) => t).sort((a, b) => (ids[a] < ids[b] ? -1 : ids[a] > ids[b] ? 1 : 0));
  const rank = new Int32Array(ids.length), mark = new Float64Array(ids.length);
  let state = 0x9e3779b97f4a7c15n;
  order.forEach((t, position) => {
    rank[t] = position;
    state = BigInt.asUintN(64, state * 6364136223846793005n + 1442695040888963407n);
    mark[t] = Number(state >> BigInt(64 - MARK_BITS));
  });
  return { rank, mark };
}

/** A part list in the form {@link comparePartLists} reads. */
export const sortedRanks = (ranks: PartRanks, parts: readonly number[]): Int32Array => Int32Array.from(parts, t => ranks.rank[t]).sort();

export function comparePartLists(a: Int32Array, b: Int32Array): number {
  if (a.length !== b.length) return a.length - b.length;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}
