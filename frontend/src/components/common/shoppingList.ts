import type { ItemDetail, OptimizeResponse } from '../../api/client';
import { supplyOf } from './manifest';
import { formatPrice } from './statFormat';

/** The words of the copied list, supplied by the caller (this module has no i18n instance). */
export interface ShoppingLabels {
  /** Marks the base line ("base"). */
  base: string;
  /** Marks the base line of the player's own receiver, which is not bought ("your own (can't be bought)"). */
  ownedBase: string;
  /** Occurrences supplied by the base preset ("from preset"). */
  preset: string;
  /** Occurrences taken from the stash ("owned"). */
  owned: string;
  /** Marks a barter purchase ("barter"). */
  barter: string;
  /** Used when a purchase's source is unknown. */
  unknownSource: string;
  /** Seller names by lower-case source key (`fleamarket`, `prapor`). A trader that is not here is shown by its key. */
  sellers: Readonly<Record<string, string>>;
}

export function formatSeller(name: string, traderLevel: number | undefined, barter: string | null): string {
  return `${name}${traderLevel === undefined ? '' : ` LL${traderLevel}`}${barter === null ? '' : ` (${barter})`}`;
}

/** The seller named by an offer's source key: `fleaMarket`, a trader key, or `barter:<trader>`. */
export function sellerLabelOf(offerSource: string | null | undefined, labels: Pick<ShoppingLabels, 'barter' | 'unknownSource' | 'sellers'>, traderLevel?: number): string {
  if (offerSource === null || offerSource === undefined || offerSource === '') return labels.unknownSource;
  const isBarter = offerSource.startsWith('barter:');
  const key = isBarter ? offerSource.slice('barter:'.length) : offerSource;
  const name = labels.sellers[key.toLowerCase()] ?? (key.charAt(0).toUpperCase() + key.slice(1));
  return formatSeller(name, traderLevel, isBarter ? labels.barter : null);
}

/** The charge of one occurrence: a paid lot is charged on its first unit, the other units of the lot ride on it at 0. */
const chargeOf = (item: Pick<ItemDetail, 'price'>): number => (Number.isFinite(item.price) ? item.price : 0);

/**
 * The true spend of a build as the manifest reflects it: the base plus the charge of every occurrence. It equals `final_stats.total_price`
 * (the validator's exact spend) for every published build.
 */
export function manifestSpend(result: Pick<OptimizeResponse, 'selected_items' | 'selected_preset'>): number {
  return (result.selected_preset?.price ?? 0) + result.selected_items.reduce((sum, item) => sum + chargeOf(item), 0);
}

/**
 * One line per group of occurrences that share a template and a provenance, in order of first appearance. Copies are counted ("x2"), never
 * merged across provenance: an occurrence the preset supplies, one taken from the stash and one bought are different lines even for one template.
 * The first line is the base: bought from its seller at its price, or the player's own receiver with no price (it is never a purchase). A paid line carries the
 * summed charge of its occurrences, so the lines add up to the true spend.
 */
export function shoppingListLines(result: Pick<OptimizeResponse, 'selected_items' | 'selected_preset'>, labels: ShoppingLabels): string[] {
  const lines: string[] = [];
  const base = result.selected_preset;
  if (base !== undefined) {
    lines.push(base.acquisition.source === 'owned' ? `${base.name} — ${labels.ownedBase}` : `${base.name} — ${labels.base} — ${sellerLabelOf(base.source, labels, base.trader_level)} — ${formatPrice(base.price)}`);
  }

  interface Group { name: string; count: number; spend: number; label: string }
  const groups = new Map<string, Group>();
  for (const item of result.selected_items) {
    const supply = supplyOf(item);
    const offerSource = item.acquisition?.offerSource ?? item.source ?? null;
    const label = supply === 'preset' ? labels.preset : supply === 'owned' ? labels.owned : sellerLabelOf(offerSource, labels, item.trader_level);
    const key = `${item.id}\u0000${supply ?? ''}\u0000${label}`;
    const group = groups.get(key);
    if (group === undefined) groups.set(key, { name: item.name, count: 1, spend: chargeOf(item), label });
    else { group.count += 1; group.spend += chargeOf(item); }
  }
  for (const g of groups.values()) {
    const count = g.count > 1 ? ` ×${g.count}` : '';
    const spend = g.spend > 0 ? ` — ${formatPrice(g.spend)}` : '';
    lines.push(`${g.name}${count} — ${g.label}${spend}`);
  }
  return lines;
}
