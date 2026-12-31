/**
 * The request domain of the UI (ADR 0013 section 5, Phase 2.8): the one place that turns the current control state into the normalized hard
 * constraints and acquisition settings of a request.
 *
 * Optimize, Explore and the MOA floor are all asked about the SAME domain, and the Gunsmith call about the same acquisition settings and owned parts of it. The floor in
 * particular is not "just the weapon id":
 * it carries every field of the Optimize domain (market, trader and flea settings, levels, every hard constraint, TrueErgo / Prevent Overswing,
 * the budget, the filters) except the MOA cap it searches, plus no objective (its objective is a constant zero) and no precision (it is always
 * Precise).
 *
 * `allow_repeated_parts` (the Advanced menu, Fast only) is NOT part of the domain: it is a model option of the Optimize and Explore requests
 * (`OptimizeExtras`, `ExploreExtras`), so toggling it never re-asks the floor, which is always Precise and ignores it. The time limit of the same menu
 * is not part of it either: the floor keeps its own 30 s.
 *
 * Pure: no DOM, no worker.
 */

import type { ExploreRequest, GunsmithTask, MOAFloorRequest, OptimizeRequest } from './client';
import type { PrecisionRequest, TraderLevels } from '../solver/types';
import { DEFAULT_OPTIMIZE_TIME_LIMIT_MS } from '../solver/workerProtocol';

/** The control state that defines the domain of a request. */
export interface RequestDomainState {
  weaponId: string;
  useBudget: boolean;
  maxPrice: number;
  /** Minimum ergonomics; 0 means off. */
  minErgo: number;
  useMinMag: boolean;
  minMagCapacity: number;
  useTrueErgo: boolean;
  preventOverswing: boolean;
  /** Equipment ergonomics modifier as a percentage (-15 for -15%). It only applies with TrueErgo or Prevent Overswing. */
  equipErgoPenalty: number;
  /** The round the gun is weighed with, or `null` for the unloaded gun. It only applies with TrueErgo or Prevent Overswing. */
  loadedRound: string | null;
  includedModIds: readonly string[];
  excludedModIds: readonly string[];
  includedCategories: readonly string[];
  excludedCategories: readonly string[];
  /** Parts the player already has, one entry per copy. Omitted: none (ADR 0008). */
  ownedModIds?: readonly string[];
  traderLevels: TraderLevels;
  playerLevel: number;
  fleaAvailable: boolean;
  barterAvailable: boolean;
  barterExcludeDogtags: boolean;
}

/** The acquisition settings and the owned parts, the part of the domain every operation asks under (the Gunsmith call included). */
const acquisitionRequestOf = (s: RequestDomainState) => ({
  trader_levels: s.traderLevels,
  player_level: s.playerLevel,
  flea_available: s.fleaAvailable,
  barter_available: s.barterAvailable,
  barter_exclude_dogtags: s.barterExcludeDogtags,
  ...(s.ownedModIds !== undefined && s.ownedModIds.length > 0 && { owned_items: [...s.ownedModIds] }),
});

/**
 * The normalized domain: constraints, filters, acquisition settings. Unset constraints are `undefined` (never 0). This is exactly a
 * `MOAFloorRequest`: the Optimize domain minus the MOA cap, the weights, the Tchebycheff flag and the precision.
 */
export function domainRequestOf(s: RequestDomainState): MOAFloorRequest {
  return {
    weapon_id: s.weaponId,
    use_true_ergo: s.useTrueErgo || undefined,
    max_price: s.useBudget ? s.maxPrice : undefined,
    min_ergonomics: s.minErgo > 0 ? s.minErgo : undefined,
    min_mag_capacity: s.useMinMag ? s.minMagCapacity : undefined,
    prevent_overswing: s.preventOverswing || undefined,
    equip_ergo_modifier: s.useTrueErgo || s.preventOverswing ? s.equipErgoPenalty / 100 : undefined,
    loaded_round: (s.useTrueErgo || s.preventOverswing) && s.loadedRound !== null ? s.loadedRound : undefined,
    include_items: s.includedModIds.length > 0 ? [...s.includedModIds] : undefined,
    exclude_items: s.excludedModIds.length > 0 ? [...s.excludedModIds] : undefined,
    include_categories: s.includedCategories.length > 0 ? s.includedCategories.map(c => [c]) : undefined,
    exclude_categories: s.excludedCategories.length > 0 ? [...s.excludedCategories] : undefined,
    ...acquisitionRequestOf(s),
  };
}

/** The MOA floor request: the whole domain, nothing about the cap it searches. */
export const floorRequestOf = (s: RequestDomainState): MOAFloorRequest => domainRequestOf(s);

/** Identity of a floor request: equal keys mean the same question (the key drives when the floor is asked again). */
export const floorRequestKey = (request: MOAFloorRequest, gameMode: string, lang: string): string => JSON.stringify([request, gameMode, lang]);

/** The time limit as the request carries it. The default is not sent, so a player who never touched the setting sends the request as it always was. */
const timeLimitOf = (sec: number | undefined): Pick<OptimizeRequest, 'time_limit_ms'> =>
  (sec === undefined || sec * 1000 === DEFAULT_OPTIMIZE_TIME_LIMIT_MS ? {} : { time_limit_ms: sec * 1000 });

export interface OptimizeExtras {
  ergoWeight: number;
  recoilWeight: number;
  priceWeight: number;
  useTchebycheff: boolean;
  /** The MOA cap; `null` for none. */
  maxMoa: number | null;
  precision: PrecisionRequest;
  /** Fast only: allow several copies of one part (default false: one copy of each part). Precise ignores it. */
  allowRepeatedParts?: boolean;
  /** How long the search may run, in seconds (default 60). */
  timeLimitSec?: number;
}

/**
 * What a weight of 0 is sent as, as a share of the largest weight. Builds often tie on the weighted stats, and with an exact 0 the solver returns any of
 * them: MP5 with only recoil weighted cost 1.4 million roubles, at the same recoil as a build for 105,000. Price decides a tie first, then the other stats.
 *
 * Divisors, because a division rounds once: 3 / 1e4 is the double 0.0003, but 3 * 1e-4 is 0.00030000000000000003, whose extra digits do not fit the exact
 * coordinates of the frontier DP (ADR 0014, gate 2).
 */
const PRICE_TIE_DIVISOR = 1e4;
const STAT_TIE_DIVISOR = 1e6;

/** The weights to solve with. Sweet Spot keeps them as set: its ties arise in its payoff table, which has weights of its own (`PAYOFF_WEIGHTS`, solver.ts). All at 0 is the equal split the interface shows. */
function objectiveOf({ ergoWeight, recoilWeight, priceWeight, useTchebycheff }: Pick<OptimizeExtras, 'ergoWeight' | 'recoilWeight' | 'priceWeight' | 'useTchebycheff'>): Pick<OptimizeRequest, 'ergo_weight' | 'recoil_weight' | 'price_weight'> {
  if (useTchebycheff) return { ergo_weight: ergoWeight, recoil_weight: recoilWeight, price_weight: priceWeight };
  const largest = Math.max(ergoWeight, recoilWeight, priceWeight);
  if (largest === 0) return { ergo_weight: 1, recoil_weight: 1, price_weight: 1 };
  return {
    ergo_weight: ergoWeight || largest / STAT_TIE_DIVISOR,
    recoil_weight: recoilWeight || largest / STAT_TIE_DIVISOR,
    price_weight: priceWeight || largest / PRICE_TIE_DIVISOR,
  };
}

/** The Optimize request: the domain plus the objective, the cap and the precision. */
export function optimizeRequestOf(s: RequestDomainState, x: OptimizeExtras): OptimizeRequest {
  return {
    ...domainRequestOf(s),
    ...objectiveOf(x),
    use_tchebycheff: x.useTchebycheff || undefined,
    max_moa: x.maxMoa ?? undefined,
    precise_mode: x.precision,
    allow_repeated_parts: x.allowRepeatedParts || undefined,
    ...timeLimitOf(x.timeLimitSec),
  };
}

export interface ExploreExtras {
  ignore: ExploreRequest['ignore'];
  steps: number;
  maxMoa: number | null;
  precision: PrecisionRequest;
  /** Fast only: allow several copies of one part (default false: one copy of each part). Precise ignores it. */
  allowRepeatedParts?: boolean;
  /** How long the search may run, in seconds (default 60). */
  timeLimitSec?: number;
  /** A budget on the swept axis (set only when the axis is the one being limited): applied as `max_price`, `min_ergonomics` or `max_recoil_v`. */
  axisLimit: number | null;
}

/** The Explore request for one weapon: the domain, the swept axis and, when the user set one, the limit on that axis. */
export function exploreRequestOf(s: RequestDomainState, x: ExploreExtras): ExploreRequest {
  const base = domainRequestOf(s);
  const limit = x.axisLimit !== null && x.axisLimit > 0 ? x.axisLimit : undefined;
  return {
    ...base,
    ignore: x.ignore,
    steps: x.steps,
    // A control already set on the axis wins over the explore-only limit, as before.
    max_price: base.max_price ?? (x.ignore === 'price' ? limit : undefined),
    min_ergonomics: base.min_ergonomics ?? (x.ignore === 'ergo' ? limit : undefined),
    max_recoil_v: x.ignore === 'recoil' ? limit : undefined,
    max_moa: x.maxMoa ?? undefined,
    precise_mode: x.precision,
    allow_repeated_parts: x.allowRepeatedParts || undefined,
    ...timeLimitOf(x.timeLimitSec),
  };
}

/**
 * The Gunsmith request for one task: the task's weapon, constraints and required parts, asked under the player's acquisition settings. The quest gives
 * nothing for a better gun, so it asks for the cheapest build that passes. It is always Precise and carries none of the other controls of the
 * Optimize tab (budget, filters, TrueErgo), which are not the task's. `allowRepeatedParts` is carried so every request of the app reads the one
 * setting; Precise ignores it.
 */
export function gunsmithRequestOf(s: RequestDomainState, task: GunsmithTask, allowRepeatedParts: boolean, timeLimitSec?: number): OptimizeRequest {
  return {
    weapon_id: task.weapon_id,
    ...objectiveOf({ ergoWeight: 0, recoilWeight: 0, priceWeight: 1, useTchebycheff: false }),
    min_ergonomics: task.constraints.min_ergonomics,
    max_recoil_sum: task.constraints.max_recoil_sum,
    min_mag_capacity: task.constraints.min_mag_capacity,
    min_sighting_range: task.constraints.min_sighting_range,
    max_weight: task.constraints.max_weight,
    include_items: task.required_item_ids.length > 0 ? task.required_item_ids : undefined,
    exclude_items: task.excluded_item_ids.length > 0 ? task.excluded_item_ids : undefined,
    include_categories: task.required_category_group_ids.length > 0 ? task.required_category_group_ids : undefined,
    ...acquisitionRequestOf(s),
    precise_mode: true,
    allow_repeated_parts: allowRepeatedParts || undefined,
    ...timeLimitOf(timeLimitSec),
  };
}
