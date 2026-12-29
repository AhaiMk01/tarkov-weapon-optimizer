import type { ExploreRequest, GameMode, OptimizeRequest } from '../api/client';
import { computeExactSolveCacheKey } from '../solver/reuseKey';

/**
 * Equal keys: the same question. A result whose key differs from that of the current controls was made with other settings. The time limit is not part of
 * it (it does not change what was asked), nor is "Allow repeated parts" for a Precise request, which ignores it.
 */
export function askedKeyOf(request: OptimizeRequest | ExploreRequest, gameMode: GameMode, lang: string): string {
  const precise = request.precise_mode === true || request.precise_mode === 'precise';
  const solve = computeExactSolveCacheKey(lang, gameMode, precise ? { ...request, allow_repeated_parts: undefined } : request);
  return 'ignore' in request ? JSON.stringify([solve, request.ignore, request.steps]) : solve;
}
