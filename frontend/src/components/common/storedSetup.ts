/**
 * What the player set up (weapon, weights, limits, part filters, Explore form, Gunsmith task), kept across page reloads. Settings that already have a
 * localStorage key of their own (levels, TrueErgo, precision, ...) are not repeated here. Pure: the caller owns the storage.
 */

import type { ExploreTradeoff } from '../../runs/runState';
import { inspectOwnedItems } from '../../solver/physical/ownedItems';
import { NO_AMMO, type AmmoState, type AmmoTab } from './roundPicks';
import { MIN_PRICE_WEIGHT } from '../ternaryKeys';

export interface StoredSetup {
  weaponId: string;
  exploreIds: string[];
  ergoWeight: number;
  recoilWeight: number;
  priceWeight: number;
  useBudget: boolean;
  maxPrice: number;
  minErgo: number;
  useMinMag: boolean;
  minMagCapacity: number;
  useMOA: boolean;
  maxMOA: number;
  /** The weapon and game mode the part filters were chosen for. */
  filterScope: string;
  includedModIds: string[];
  excludedModIds: string[];
  includedCategories: string[];
  excludedCategories: string[];
  ownedModIds: string[];
  exploreTradeoff: ExploreTradeoff;
  exploreSteps: number;
  useExploreBudget: boolean;
  exploreBudgetValue: number;
  gunsmithTaskId: string;
  countRounds: boolean;
  ammo: AmmoState;
}

export const SETUP_STORAGE_KEY = 'setup';

export const DEFAULT_SETUP: Readonly<StoredSetup> = {
  weaponId: '', exploreIds: [], ergoWeight: 33, recoilWeight: 34, priceWeight: 33, useBudget: false, maxPrice: 200_000, minErgo: 0, useMinMag: false,
  minMagCapacity: 0, useMOA: false, maxMOA: 0, filterScope: '', includedModIds: [], excludedModIds: [], includedCategories: [], excludedCategories: [], ownedModIds: [],
  exploreTradeoff: 'price', exploreSteps: 10, useExploreBudget: false, exploreBudgetValue: 0, gunsmithTaskId: '',
  countRounds: false, ammo: NO_AMMO,
};

type Check = (v: unknown) => boolean;
const flag: Check = v => typeof v === 'boolean';
const id: Check = v => typeof v === 'string';
const ids: Check = v => Array.isArray(v) && v.every(id);
const within = (min: number, max: number): Check => v => typeof v === 'number' && v >= min && v <= max;
const amount = within(0, Number.MAX_SAFE_INTEGER);
const upTo100 = within(0, 100);

const record: Check = v => typeof v === 'object' && v !== null && !Array.isArray(v);
const roundIds: Check = v => record(v) && Object.values(v as object).every(id);
const inEachTab = (v: Partial<Record<AmmoTab, unknown>>, valid: Check): boolean => record(v) && [v.optimize, v.explore, v.gunsmith].every(valid);
const VALID: Record<keyof StoredSetup, Check> = {
  weaponId: id, exploreIds: ids, ergoWeight: upTo100, recoilWeight: upTo100, priceWeight: upTo100, useBudget: flag, maxPrice: amount, minErgo: upTo100,
  useMinMag: flag, minMagCapacity: amount, useMOA: flag, maxMOA: amount, filterScope: id, includedModIds: ids, excludedModIds: ids,
  includedCategories: ids, excludedCategories: ids, ownedModIds: v => Array.isArray(v) && inspectOwnedItems(v).ok, exploreTradeoff: v => v === 'price' || v === 'recoil' || v === 'ergo', exploreSteps: within(10, 81),
  useExploreBudget: flag, exploreBudgetValue: amount, gunsmithTaskId: id, countRounds: flag,
  ammo: v => { const a = v as AmmoState; return record(a) && flag(a.on) && roundIds(a.picks) && inEachTab(a.autos, roundIds) && inEachTab(a.switched, ids); },
};

export function readSetup(raw: string | null): StoredSetup {
  let stored: Record<string, unknown> = {};
  try {
    stored = { ...JSON.parse(raw ?? '{}') };
  } catch {
    return { ...DEFAULT_SETUP };
  }
  const known = Object.entries(VALID).filter(([field, valid]) => valid(stored[field])).map(([field]) => [field, stored[field]]);
  const setup: StoredSetup = { ...DEFAULT_SETUP, ...Object.fromEntries(known) };
  // Up to v3.7.0 the scope ended in the language.
  const filterScope = setup.filterScope.split('|').slice(0, 2).join('|');
  return { ...setup, filterScope, priceWeight: Math.max(MIN_PRICE_WEIGHT, setup.priceWeight) };
}
