/**
 * The gun with a full magazine and full chambers: a loaded request is the ordinary request asked of other data
 * (docs/adr/amendments/2026-12-31-loaded-gun-weight.md). A round is only a weight: it is never bought, placed or listed.
 */

import { PhysicalModelError } from './physical/errors.ts';
import { overswingPercent, trueErgoDelta, weightPenalty } from './trueErgo.ts';
import type { GunLookupEntry, GunRound, GunStats, ItemLookup, ModLookupEntry, ModStats, SlotInfo, SolveParams } from './types.ts';

/** The source gives weights to at most 4 decimals, so rounding a sum removes only floating-point noise. */
const kilograms = (sum: number): number => Number(sum.toFixed(6));

const weightWith = (emptyKg: number, rounds: number, roundKg: number): number => kilograms(emptyKg + rounds * roundKg);

const gunEntry = (lookup: ItemLookup, id: string): GunLookupEntry | null => {
  const entry = Object.hasOwn(lookup, id) ? lookup[id] : undefined;
  return entry?.type === 'gun' ? entry : null;
};

/** An empty list is the source's word that no round fits: the airsoft magazine of the AR-15. Data without any list says nothing, so every round fits. */
const takes = (stats: ModStats, roundId: string): boolean => stats.rounds?.some(r => r.id === roundId) ?? true;

const roundsHeld = ({ stats }: ModLookupEntry, roundId: string): number => (takes(stats, roundId) ? stats.capacity : 0);

/** A cylinder is the magazine with ammunition slots. They are the gun's chambers, so no round is held besides. */
const isCylinder = ({ slots }: ModLookupEntry): boolean => slots.some(slot => slot.ammoItems?.length);

function magazinesOf(lookup: ItemLookup, gun: GunLookupEntry): Map<string, ModLookupEntry> {
  const magazines = new Map<string, ModLookupEntry>();
  const seen = new Set<string>();
  const visit = (slots: readonly SlotInfo[]): void => {
    for (const slot of slots) for (const id of slot.allowedItems) {
      if (seen.has(id)) continue;
      seen.add(id);
      const entry = Object.hasOwn(lookup, id) ? lookup[id] : undefined;
      if (entry?.type !== 'mod') continue;
      if (entry.stats.capacity > 0) magazines.set(id, entry);
      visit(entry.slots);
    }
  };
  visit(gun.slots);
  return magazines;
}

/** A magazine also lists calibres the gun cannot fire, so the gun's own list decides. The source leaves some of those empty: then the magazines' lists do. */
export function roundsFor(lookup: ItemLookup, weaponId: string): GunRound[] {
  const gun = gunEntry(lookup, weaponId);
  if (gun === null) return [];
  const magazines = [...magazinesOf(lookup, gun)];
  const chambered = gun.stats.chambers ?? (magazines.some(([, m]) => !isCylinder(m)) ? 1 : 0);
  const listed = gun.stats.rounds?.length ? gun.stats.rounds : [...new Map(magazines.flatMap(([, m]) => m.stats.rounds ?? []).map(r => [r.id, r])).values()];
  return listed
    .map(round => ({ ...round, chambered, magazines: Object.fromEntries(magazines.map(([id, m]) => [id, roundsHeld(m, round.id)] as const).filter(([, held]) => held > 0)) }))
    .filter(round => usesMagazine(round) || (magazines.length === 0 && chambered > 0));
}

const usesMagazine = (round: GunRound): boolean => Object.keys(round.magazines).length > 0;

/**
 * The data a loaded request is asked of: the chambers are full, a magazine that takes the round is full, and any other holds nothing. No slot changes, so
 * the request must also ask for a magazine ({@link leastCapacity}).
 */
export function loadGun(lookup: ItemLookup, weaponId: string, roundId: string): ItemLookup {
  const gun = gunEntry(lookup, weaponId);
  const round = roundsFor(lookup, weaponId).find(r => r.id === roundId);
  if (gun === null || round === undefined) throw new PhysicalModelError('INVALID_REQUEST', `Round ${roundId} does not fit ${weaponId}`, { weaponId, roundId });
  const own = gun.stats.weight;
  const loaded: ItemLookup = {
    ...lookup, [weaponId]: { ...gun, stats: { ...gun.stats, weight: weightWith(own, round.chambered, round.weight), empty: { weight: own } } },
  };
  for (const [id, magazine] of magazinesOf(lookup, gun)) {
    const { weight, capacity } = magazine.stats;
    const held = round.magazines[id] ?? 0;
    loaded[id] = { ...magazine, stats: { ...magazine.stats, weight: weightWith(weight, held, round.weight), capacity: held, empty: { weight, capacity } } };
  }
  return loaded;
}

/** The least `min_mag_capacity` a request may have: 1 on a loaded gun that has a magazine, so that some installed magazine holds the round. */
export function leastCapacity({ itemLookup, compatibilityMap }: Pick<SolveParams, 'itemLookup' | 'compatibilityMap'>): number {
  const holdsRounds = (id: string) => { const { empty, capacity } = itemLookup[id].stats as ModStats; return empty !== undefined && capacity > 0; };
  return Object.keys(compatibilityMap.reachable_items).some(holdsRounds) ? 1 : 0;
}

export function emptyWeightOf(loadedKg: number, gunAndParts: readonly (GunStats | ModStats)[]): number {
  return kilograms(gunAndParts.reduce((kg, item) => kg - (item.weight - (item.empty ?? item).weight), loadedKg));
}

/**
 * TED without floating-point noise, so a build exactly on the border does not read as overswinging. Ergonomics and gear have at most 2 decimals and weights 4,
 * so a TED other than 0 is at least 1e-8 / W.
 */
export const tedFigure = (ergonomics: number, weightKg: number, gear = 0): number => {
  const ted = trueErgoDelta(ergonomics, weightKg, gear);
  return Math.abs(ted) < 1e-10 ? 0 : ted;
};

/** The fields of `FinalStats` the loaded figures come from. */
export interface StatsToLoad {
  total_weight: number;
  true_ergo_delta: number;
  loaded_ted?: number;
  loaded_round?: string;
}

export const solvedTedOf = (stats: StatsToLoad): number => stats.loaded_ted ?? stats.true_ergo_delta;

export interface LoadedFigures {
  inMagazines: number;
  chambered: number;
  weight: number;
  ted: number;
  overswingPct: number;
}

/** `null` for a build whose gun needs a magazine and has none that takes the round. TED is the search's own when it counted this round. */
export function loadedFigures(empty: StatsToLoad, parts: readonly { id: string }[], round: GunRound): LoadedFigures | null {
  const inMagazines = parts.reduce((sum, part) => sum + (round.magazines[part.id] ?? 0), 0);
  if (inMagazines === 0 && usesMagazine(round)) return null;
  const { chambered } = round;
  const weight = weightWith(empty.total_weight, inMagazines + chambered, round.weight);
  // TED plus the weight penalty is the ergonomics after gear, so the gear modifier must not be applied again.
  const effectiveErgo = empty.true_ergo_delta + weightPenalty(empty.total_weight);
  const solved = empty.loaded_round === round.id ? empty.loaded_ted : undefined;
  return { inMagazines, chambered, weight, ted: solved ?? tedFigure(effectiveErgo, weight), overswingPct: overswingPercent(effectiveErgo, weight) };
}
