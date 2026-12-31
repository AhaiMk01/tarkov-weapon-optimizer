/**
 * Data fetching from tarkov.dev (JSON API, GraphQL fallback) + IndexedDB caching
 * + item lookup building.
 * Ported from backend/app/services/optimizer.py and queries.py.
 */

import type {
  GunsmithTaskRecord, ItemLookup, SlotInfo, GunStats, ModStats, OfferInfo, PresetComponent, PresetInfo, Round,
} from './types.ts';
import { CHAMBERS } from './chambers.ts';
import { fetchGunsmithTasksFromJsonApi } from './gunsmithTasks.ts';
import { FETCH_TIMEOUT_MS, fetchAllDataFromJsonApi } from './jsonApiAdapter.ts';
import { barterIngredientCount, barterLotSize, presetComponentCount, SourceDataError } from './sourceErrors.ts';
import { barterLotPrice } from './physical/barterPrice.ts';

// A barter lot is priced by the exact total of its decoded binary64 leaves rounded half up (ADR 0010 section 2); see physical/barterPrice.ts.
export { barterLotPrice };

const API_URL = 'https://api.tarkov.dev/graphql';
/**
 * Version of the normalized payloads kept in IndexedDB. A cached entry written under any other
 * version is ignored and refetched.
 *
 *  - 16: preset `containsItems[].count` and barter ingredient counts are validated, never
 *    defaulted to 1 (ADR 0013 section 4A), and the GraphQL fallback query carries `count`.
 *    Payloads cached at 15 were normalized with the `?? 1` default and must not be reused.
 *  - 17: the payload carries the source item `types` of guns and mods, `allowedItems` entries
 *    are `{ id, types }` (the only way the blueprint can tell ammunition from a part), each
 *    barter carries `rewardItems` (its lot size), and the GraphQL fallback selects the whole
 *    category chain with ids. Payloads cached at 16 lack all of these: a camora slot would read
 *    as an empty required slot and a barter lot as one unit, so they must not be reused.
 *  - 18: barter ingredients carry `normalizedName`, which decides whether a barter needs a dogtag. Payloads cached at 17 lack it,
 *    so a dogtag with a translated name would read as an ordinary ingredient.
 *  - 19: `properties.allowedAmmo` of guns and magazines holds `{ id, name, shortName, weight, properties: { caliber } }`; at 18 it held bare ids.
 */
export const CACHE_VERSION = 19;
const CACHE_TTL_MS = 3600 * 1000; // 1 hour
const DB_NAME = 'tarkov-optimizer-cache';
const DB_VERSION = 1;
const STORE_NAME = 'graphql-cache';

// --- GraphQL Queries ---

/**
 * Category levels the fallback queries request in full (id, name, normalizedName), counting the item's own category. The JSON API
 * adapter hands over the whole chain (4 to 7 levels on the pinned capture); GraphQL has no unbounded recursion, so the queries nest
 * this many levels and then ONE sentinel level that selects only `id`. A response whose chain reaches the sentinel is deeper than the
 * query and is rejected (`assertCategoryChainsComplete`) instead of silently losing ancestors that category filters must match.
 */
export const CATEGORY_CHAIN_LEVELS = 10;

/** `bsgCategory { ... }` nested to {@link CATEGORY_CHAIN_LEVELS} full levels plus the id-only sentinel. */
function categorySelection(withChildren: boolean): string {
  let selection = 'parent { id }';
  for (let level = CATEGORY_CHAIN_LEVELS; level >= 1; level--) {
    const children = level === 1 && withChildren ? ' children { id }' : '';
    const fields = `id name normalizedName${children} ${selection}`;
    selection = level === 1 ? `bsgCategory { ${fields} }` : `parent { ${fields} }`;
  }
  return selection;
}

/** A barter and the units it delivers: `rewardItems[].count` is the lot size (`offeredItem.count` of the JSON API). */
const BARTERS_FOR = `bartersFor {
      trader { name normalizedName }
      level
      requiredItems {
        item { id name normalizedName avg24hPrice basePrice iconLink }
        count
      }
      rewardItems {
        item { id }
        count
      }
    }`;

const ALLOWED_AMMO = `allowedAmmo { id name shortName weight properties { ... on ItemPropertiesAmmo { caliber } } }`;

/** Slots with each allowed item's `types`: ammunition (`ammo`) is outside the physical build domain. */
const SLOTS = `slots {
          id
          name
          nameId
          required
          filters {
            allowedItems {
              id
              types
            }
          }
        }`;

export const GUNS_QUERY = `
query AllGuns($lang: LanguageCode, $gameMode: GameMode) {
  items(gameMode: $gameMode, lang: $lang, types: gun) {
    id
    types
    basePrice
    avg24hPrice
    buyFor {
      currency
      priceRUB
      source
      vendor {
        name
        normalizedName
        ... on TraderOffer {
          minTraderLevel
          buyLimit
        }
        ... on FleaMarket {
          foundInRaidRequired
        }
      }
    }
    ${BARTERS_FOR}
    accuracyModifier
    conflictingSlotIds
    ergonomicsModifier
    recoilModifier
    name
    normalizedName
    shortName
    weight
    width
    height
    image8xLink
    image512pxLink
    imageLink
    iconLinkFallback
    iconLink
    handbookCategories { name }
    ${categorySelection(false)}
    properties {
      ... on ItemPropertiesWeapon {
        caliber
        ${ALLOWED_AMMO}
        effectiveDistance
        sightingRange
        fireRate
        fireModes
        cameraSnap
        centerOfImpact
        deviationMax
        deviationCurve
        recoilAngle
        recoilDispersion
        ergonomics
        defaultErgonomics
        recoilVertical
        recoilHorizontal
        defaultRecoilVertical
        defaultRecoilHorizontal
        presets {
          id
          name
          shortName
          baseImageLink
          gridImageLinkFallback
          gridImageLink
          imageLink
          image8xLink
          image512pxLink
          imageLinkFallback
          inspectImageLink
          containsItems {
            item {
              id
            }
            count
          }
          buyFor {
            source
            vendor {
              name
              normalizedName
              ... on TraderOffer {
                minTraderLevel
                buyLimit
              }
              ... on FleaMarket {
                foundInRaidRequired
                enabled
              }
            }
            priceRUB
            price
          }
          ${BARTERS_FOR}
        }
        ${SLOTS}
        defaultPreset {
          baseImageLink
          gridImageLinkFallback
          gridImageLink
          iconLinkFallback
          iconLink
          image512pxLink
          image8xLink
          imageLink
          imageLinkFallback
          inspectImageLink
        }
      }
    }
  }
}
`;

export const MODS_QUERY = `
query AllMods($lang: LanguageCode, $gameMode: GameMode) {
  items(gameMode: $gameMode, lang: $lang, types: mods) {
    id
    types
    basePrice
    avg24hPrice
    buyFor {
      currency
      priceRUB
      source
      vendor {
        name
        normalizedName
        ... on TraderOffer {
          minTraderLevel
          buyLimit
        }
      }
    }
    ${BARTERS_FOR}
    accuracyModifier
    ergonomicsModifier
    recoilModifier
    name
    normalizedName
    shortName
    weight
    image8xLink
    image512pxLink
    imageLink
    iconLinkFallback
    iconLink
    conflictingSlotIds
    conflictingItems {
      id
    }
    properties {
      ... on ItemPropertiesWeaponMod {
        ergonomics
        recoilModifier
        ${SLOTS}
      }
      ... on ItemPropertiesBarrel {
        ergonomics
        recoilModifier
        centerOfImpact
        ${SLOTS}
      }
      ... on ItemPropertiesMagazine {
        ergonomics
        recoilModifier
        capacity
        ${ALLOWED_AMMO}
        ammoCheckModifier
        loadModifier
        malfunctionChance
      }
      ... on ItemPropertiesScope {
        ergonomics
        recoilModifier
        sightingRange
        sightModes
        zoomLevels
        ${SLOTS}
      }
    }
    imageLinkFallback
    inspectImageLink
    baseImageLink
    minLevelForFlea
    handbookCategories { name }
    ${categorySelection(true)}
  }
}
`;

// --- IndexedDB Cache ---

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB not available'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function getCached<T>(key: string): Promise<T | null> {
  try {
    const db = await openDB();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        const entry = req.result;
        if (!entry) { resolve(null); return; }
        if (entry.version !== CACHE_VERSION) { resolve(null); return; }
        if (Date.now() - entry.timestamp > CACHE_TTL_MS) { resolve(null); return; }
        resolve(entry.data as T);
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function setCache<T>(key: string, data: T): Promise<void> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.put({ timestamp: Date.now(), version: CACHE_VERSION, data }, key);
  } catch {
    // Silently fail on cache write errors
  }
}

// --- GraphQL Fetching ---

async function runQuery<T>(query: string, variables: Record<string, string>): Promise<T> {
  const cacheKey = `gql:${JSON.stringify({ query: query.slice(0, 50), variables })}`;
  const cached = await getCached<T>(cacheKey);
  if (cached) return cached;

  let lastError: unknown;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const resp = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const json = await resp.json();
      if (json.errors) throw new Error(JSON.stringify(json.errors));
      const data = json.data as T;
      await setCache(cacheKey, data);
      return data;
    } catch (e) {
      lastError = e;
      if (attempt < 3) await new Promise(r => setTimeout(r, 2 ** attempt * 1000));
    }
  }
  throw lastError;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type RawItem = Record<string, any>;

interface GunQueryResult { items: RawItem[] }
interface ModQueryResult { items: RawItem[] }

/**
 * Reject a GraphQL response whose `bsgCategory` chain reached the sentinel level: the query asked for
 * {@link CATEGORY_CHAIN_LEVELS} full levels and one id-only sentinel, so a chain of more nodes is deeper
 * than the query and its ancestors would be missing from category matching (INTERPRETATIONS.md choice 5).
 */
export function assertCategoryChainsComplete(items: readonly RawItem[], what: string): void {
  for (const item of items) {
    let depth = 0;
    for (let node = item?.bsgCategory; node && depth <= CATEGORY_CHAIN_LEVELS; node = node.parent) depth++;
    if (depth > CATEGORY_CHAIN_LEVELS) {
      throw new SourceDataError(
        'category_chain_truncated',
        String(item?.id ?? ''),
        String(item?.bsgCategory?.id ?? ''),
        depth,
        `GraphQL ${what} item ${String(item?.id ?? '')}: category chain is deeper than the ${CATEGORY_CHAIN_LEVELS} levels the query requests; ancestors would be missing from category matching`,
      );
    }
  }
}

/** Fetch guns and mods via the legacy GraphQL endpoint. */
export async function fetchAllDataFromGraphQL(
  lang: string,
  gameMode: string,
): Promise<{ guns: RawItem[]; mods: RawItem[] }> {
  const [gunsData, modsData] = await Promise.all([
    runQuery<GunQueryResult>(GUNS_QUERY, { lang, gameMode }),
    runQuery<ModQueryResult>(MODS_QUERY, { lang, gameMode }),
  ]);
  assertCategoryChainsComplete(gunsData.items, 'gun');
  assertCategoryChainsComplete(modsData.items, 'mod');
  return { guns: gunsData.items, mods: modsData.items };
}

/**
 * Fetch guns and mods, preferring the JSON API.
 *
 * `api.tarkov.dev/graphql` has answered every request with
 * "GraphQL server unavailable" since 2026-07-21 (the-hideout/tarkov-api#474),
 * and tarkov.dev's own site reads the JSON API instead, so that is the primary
 * source. GraphQL is kept as a fallback in case it returns and the JSON API is
 * ever the one having a bad day.
 */
export async function fetchAllData(lang: string, gameMode: string): Promise<{ guns: RawItem[]; mods: RawItem[] }> {
  const cacheKey = `json:${lang}:${gameMode}`;
  const cached = await getCached<{ guns: RawItem[]; mods: RawItem[] }>(cacheKey);
  if (cached) return cached;

  try {
    const data = await fetchAllDataFromJsonApi(lang, gameMode);
    await setCache(cacheKey, data);
    return data;
  } catch (jsonError) {
    try {
      return await fetchAllDataFromGraphQL(lang, gameMode);
    } catch (graphqlError) {
      throw new AggregateError(
        [jsonError, graphqlError],
        `Could not load Tarkov data. JSON API: ${(jsonError as Error).message}. ` +
        `GraphQL API: ${(graphqlError as Error).message}.`,
        { cause: graphqlError },
      );
    }
  }
}

// --- Data Extraction (ported from optimizer.py) ---

function extractConflictingItems(item: RawItem): string[] {
  const conflicts = item.conflictingItems ?? [];
  if (!conflicts.length) return [];
  return conflicts
    .filter((c: unknown): c is { id: string } => typeof c === 'object' && c !== null && 'id' in c)
    .map((c: { id: string }) => c.id);
}

/**
 * Slots of an item. An allowed item is a bare id (a payload that carries no item types) or an object `{ id, types }`
 * (GraphQL `allowedItems { id types }`, which the JSON adapter also produces). The ids stay in `allowedItems`; those whose
 * `types` include `ammo` are also listed in `ammoItems`, the only record that an allowed id is ammunition (ammunition is not
 * an `ItemLookup` entry). A bare id or an object without a type list is never classified as ammunition.
 */
function extractSlots(itemData: RawItem): SlotInfo[] {
  const props = itemData.properties;
  if (!props?.slots) return [];
  return props.slots.map((slot: RawItem) => {
    const allowedIds: string[] = [];
    const ammoIds: string[] = [];
    const filters = slot.filters;
    if (filters && typeof filters === 'object') {
      const allowedItems = filters.allowedItems ?? [];
      for (const item of allowedItems) {
        if (typeof item === 'object' && item) {
          allowedIds.push(item.id);
          if (Array.isArray(item.types) && item.types.includes('ammo')) ammoIds.push(item.id);
        } else if (typeof item === 'string') {
          allowedIds.push(item);
        }
      }
    }
    return {
      id: slot.id as string,
      name: slot.name as string,
      nameId: slot.nameId as string,
      required: slot.required ?? false,
      allowedItems: allowedIds,
      ...(ammoIds.length > 0 ? { ammoItems: ammoIds } : {}),
    };
  });
}

/**
 * Factory presets of a gun with their supplied component stock.
 *
 * `containsItems` entries become count-bearing components: each count is validated (a finite
 * nonnegative integer, never defaulted; absent/null/malformed throws a `SourceDataError` naming the
 * preset and the item) and repeated entries for one item are summed. The receiver's own entry is
 * base identity, not stock, so it is dropped from `items` and carried in `receiver_id` instead.
 */
export function extractAllPresets(gun: RawItem, includeUnpurchasable = false): PresetInfo[] {
  const props = gun.properties ?? {};
  const presetsData = props.presets ?? [];
  if (!presetsData.length) return [];

  const presets: PresetInfo[] = [];
  for (const preset of presetsData) {
    if (typeof preset !== 'object' || !preset) continue;

    const supplied = new Map<string, number>();
    const containsItems = preset.containsItems ?? [];
    for (const contained of containsItems) {
      if (typeof contained !== 'object' || !contained?.item?.id) continue;
      const itemId: string = contained.item.id;
      const count = presetComponentCount(contained.count, {
        presetId: preset.id ?? '',
        presetName: preset.name ?? preset.shortName,
        itemId,
        itemName: contained.item.name,
      });
      if (itemId === gun.id) continue;
      supplied.set(itemId, (supplied.get(itemId) ?? 0) + count);
    }
    const presetItems: PresetComponent[] = [...supplied].map(([itemId, count]) => ({ itemId, count }));

    const presetImage =
      preset.image512pxLink ?? preset.imageLink ??
      preset.image8xLink ?? preset.gridImageLink ??
      preset.baseImageLink ?? null;

    const buyFor = preset.buyFor ?? [];
    const offers: OfferInfo[] = [];
    for (const offer of buyFor) {
      if (typeof offer !== 'object' || !offer) continue;
      const price = offer.priceRUB ?? 0;
      if (price <= 0) continue;
      const source = offer.source ?? '';
      const vendor = offer.vendor ?? {};
      let traderLevel: number | null = null;
      if (source !== 'fleaMarket') {
        traderLevel = vendor.minTraderLevel ?? 1;
      }
      offers.push({
        price,
        source,
        vendor_name: vendor.name ?? '',
        vendor_normalized: vendor.normalizedName ?? '',
        trader_level: traderLevel,
      });
    }
    const bartersFor = preset.bartersFor ?? [];
    if (Array.isArray(bartersFor)) {
      offers.push(...extractBarterOffers(bartersFor, preset.id));
    }
    offers.sort((a, b) => a.price - b.price);
    let lowestPrice = 0;
    let priceSource = 'not_available';
    if (offers.length) {
      lowestPrice = offers[0].price;
      priceSource = offers[0].source;
    }

    const purchasable = lowestPrice > 0;
    if (purchasable || includeUnpurchasable) {
      presets.push({
        id: preset.id ?? '',
        name: preset.name ?? preset.shortName ?? 'Unknown',
        receiver_id: gun.id,
        items: presetItems,
        image: presetImage,
        price: lowestPrice,
        price_source: priceSource,
        offers,
        purchasable,
      });
    }
  }
  return presets;
}

function extractRounds(allowedAmmo: unknown): Round[] {
  if (!Array.isArray(allowedAmmo)) return [];
  return allowedAmmo.filter((r: RawItem) => typeof r?.weight === 'number' && r.weight > 0 && r.properties?.caliber).map((r: RawItem) => ({
    id: r.id, name: r.name, short_name: r.shortName || r.name, weight: r.weight, caliber: r.properties.caliber,
  }));
}

function extractGunStats(gun: RawItem): GunStats {
  const props = gun.properties ?? {};
  const buyFor = gun.buyFor ?? [];

  // Every offer is kept, with its trader level, so the naked base is gated by
  // the physical domain (physical/acquisition.ts) like mods and presets. Collapsing to a
  // single cheapest price here is what let the bare receiver bypass trader
  // loyalty levels and TRADER_DISABLED entirely.
  //
  // Flea offers stay excluded, matching Python extract_gun_stats: the naked
  // gun is only purchasable via direct trader offers, and flea-only guns must
  // use a preset base instead.
  const offers: OfferInfo[] = [];
  for (const offer of buyFor) {
    if (typeof offer !== 'object' || !offer) continue;
    const source = offer.source ?? '';
    if (source === 'fleaMarket') continue;
    const price = offer.priceRUB ?? 0;
    if (price <= 0) continue;
    const vendor = offer.vendor ?? {};
    offers.push({
      price,
      source,
      vendor_name: vendor.name ?? '',
      vendor_normalized: vendor.normalizedName ?? '',
      trader_level: vendor.minTraderLevel ?? 1,
    });
  }
  offers.sort((a, b) => a.price - b.price);

  // Cheapest offer ignoring availability settings — display fallback only.
  // Callers that must respect trader levels read the offers (physical/acquisition.ts).
  // No offers means no purchase path: price 0 + 'not_available', the same
  // convention extractAllPresets uses. (This used to be a 999999999 sentinel,
  // which the pre-cutover pricing's no-offers fallback read as a real price and
  // reported as *available* — every caller then needed a magic ceiling to
  // undo it.)
  let lowestPrice = 0;
  let priceSource = 'not_available';
  if (offers.length) {
    lowestPrice = offers[0].price;
    priceSource = offers[0].source;
  }

  const defaultPreset = props.defaultPreset ?? {};
  const defaultPresetImage =
    defaultPreset.image512pxLink ?? defaultPreset.imageLink ??
    defaultPreset.image8xLink ?? defaultPreset.gridImageLink ??
    defaultPreset.gridImageLinkFallback ?? defaultPreset.iconLink ??
    defaultPreset.iconLinkFallback ?? null;

  return {
    naked_ergonomics: props.ergonomics ?? 0,
    naked_recoil_v: props.recoilVertical ?? 0,
    naked_recoil_h: props.recoilHorizontal ?? 0,
    default_ergonomics: props.defaultErgonomics ?? 0,
    default_recoil_v: props.defaultRecoilVertical ?? 0,
    default_recoil_h: props.defaultRecoilHorizontal ?? 0,
    default_preset_image: defaultPresetImage,
    accuracy_modifier: gun.accuracyModifier ?? 0,
    fire_rate: props.fireRate ?? 0,
    fire_modes: props.fireModes ?? [],
    caliber: props.caliber ?? '',
    weight: gun.weight ?? 0,
    width: gun.width ?? 0,
    height: gun.height ?? 0,
    sighting_range: props.sightingRange ?? 0,
    category: gun.bsgCategory?.name ?? '',
    category_id: gun.bsgCategory?.id ?? '',
    handbook_categories: (gun.handbookCategories ?? []).map((c: { name: string }) => c.name),
    camera_snap: props.cameraSnap ?? 0,
    center_of_impact: props.centerOfImpact ?? 0,
    deviation_max: props.deviationMax ?? 0,
    deviation_curve: props.deviationCurve ?? 0,
    recoil_angle: props.recoilAngle ?? 0,
    recoil_dispersion: props.recoilDispersion ?? 0,
    rounds: extractRounds(props.allowedAmmo),
    chambers: CHAMBERS[gun.id],
    offers,
    price: lowestPrice,
    price_source: priceSource,
  };
}

/**
 * Units one barter delivers (its lot size), read from GraphQL `rewardItems` (`offeredItem.count` of the JSON API). The entries
 * for the offered item are validated (an integer >= 1, never defaulted) and summed. A barter with no `rewardItems` field at all
 * comes from a payload that predates lot sizes (the pinned snapshot) and has no lot size: `undefined`, which `lotSizeOf` reads
 * as one unit. A present but malformed `rewardItems` is a source error.
 */
function extractBarterLotSize(barter: Record<string, unknown>, offeredItemId: string | undefined): number | undefined {
  const rewardItems = barter.rewardItems;
  if (rewardItems === undefined) return undefined;
  const subject = { offeredItemId: offeredItemId ?? '' };
  if (!Array.isArray(rewardItems)) {
    throw new SourceDataError('barter_lot_size', subject.offeredItemId, subject.offeredItemId, rewardItems,
      `Barter for ${subject.offeredItemId}: rewardItems must be a list, got ${typeof rewardItems}`);
  }
  let lot = 0;
  let found = false;
  for (const entry of rewardItems as Array<{ item?: { id?: string }; count?: unknown } | null>) {
    if (offeredItemId !== undefined && entry?.item?.id !== offeredItemId) continue;
    found = true;
    lot += barterLotSize(entry?.count, subject);
  }
  // No entry for the offered item reads as an absent count: a barter never lists nothing it delivers.
  if (!found) barterLotSize(undefined, subject);
  return lot;
}

/** Convert bartersFor entries into OfferInfo with "barter:" source prefix. */
function extractBarterOffers(bartersFor: unknown[], offeredItemId?: string): OfferInfo[] {
  const offers: OfferInfo[] = [];
  for (const barter of bartersFor) {
    if (typeof barter !== 'object' || !barter) continue;
    const b = barter as Record<string, unknown>;
    const trader = b.trader as Record<string, string> | undefined;
    if (!trader) continue;
    const level = typeof b.level === 'number' ? b.level : 1;
    const requiredItems = (b.requiredItems ?? []) as Array<{
      item?: { id?: string; name?: string; normalizedName?: string; avg24hPrice?: number | null; basePrice?: number | null; iconLink?: string; baseImageLink?: string };
      count?: unknown;
    }>;
    const ingredients: { count: number; unitPrice: number }[] = [];
    const reqs: import('./types').BarterRequirement[] = [];
    for (const ri of requiredItems) {
      // No default: an absent/null/negative ingredient quantity is a source error, never 1.
      const count = barterIngredientCount(ri.count, {
        offeredItemId: offeredItemId ?? '',
        itemId: ri.item?.id ?? '',
        itemName: ri.item?.name,
      });
      const price = ri.item?.avg24hPrice ?? ri.item?.basePrice ?? 0;
      ingredients.push({ count, unitPrice: price });
      reqs.push({ name: ri.item?.name ?? 'Unknown', count, unit_price: price, icon: ri.item?.iconLink || undefined, cutout: ri.item?.baseImageLink || undefined });
    }
    // The lot size is validated for every barter record, like its ingredient counts: an unusable record is a source error even
    // when the barter is then skipped for a non-positive total. It is never defaulted.
    const lotSize = extractBarterLotSize(b, offeredItemId);
    const lotPrice = barterLotPrice(ingredients);
    if (lotPrice === null) continue;
    const requiresDogtag = requiredItems.some(ri => /dogtag/i.test(ri.item?.normalizedName || ri.item?.name || ''));
    offers.push({
      price: lotPrice,
      source: `barter:${trader.normalizedName ?? trader.name ?? 'unknown'}`,
      vendor_name: trader.name ?? '',
      vendor_normalized: trader.normalizedName ?? '',
      trader_level: level,
      barter_requirements: reqs,
      requires_dogtag: requiresDogtag || undefined,
      ...(lotSize !== undefined ? { lot_size: lotSize } : {}),
    });
  }
  return offers;
}

const SKIP_CATEGORIES = new Set(['compound-item', 'weapon-mod']);

function buildCategoryPath(bsgCategory: RawItem | undefined): string {
  if (!bsgCategory?.name) return '';
  const parts: string[] = [bsgCategory.name];
  let node = bsgCategory.parent;
  while (node?.name) {
    if (!SKIP_CATEGORIES.has(node.normalizedName)) parts.push(node.name);
    node = node.parent;
  }
  return parts.reverse().join(' > ');
}

function extractModStats(mod: RawItem, slots: readonly SlotInfo[]): ModStats {
  const props = mod.properties ?? {};
  const zoom = extractZoomRange(props.zoomLevels);
  const ergo = mod.ergonomicsModifier ?? 0;
  const topRecoil = mod.recoilModifier ?? 0;
  const propsRecoil = props.recoilModifier ?? 0;

  let recoilMod: number;
  if (propsRecoil !== 0) {
    recoilMod = propsRecoil;
  } else if (topRecoil !== 0) {
    recoilMod = topRecoil / 100.0;
  } else {
    recoilMod = 0;
  }

  const buyFor = mod.buyFor ?? [];
  const offers: OfferInfo[] = [];
  let lowestPrice: number;
  let priceSource: string;

  for (const offer of buyFor) {
    if (typeof offer !== 'object' || !offer) continue;
    const price = offer.priceRUB ?? 0;
    if (price <= 0) continue;
    const source = offer.source ?? '';
    const vendor = offer.vendor ?? {};
    const traderLevel = source === 'fleaMarket' ? null : (vendor.minTraderLevel ?? 1);
    offers.push({
      price,
      source,
      vendor_name: vendor.name ?? '',
      vendor_normalized: vendor.normalizedName ?? '',
      trader_level: traderLevel,
    });
  }
  const bartersFor = mod.bartersFor ?? [];
  if (Array.isArray(bartersFor)) {
    offers.push(...extractBarterOffers(bartersFor, mod.id));
  }
  offers.sort((a, b) => a.price - b.price);
  const purchasable = offers.length > 0;
  if (purchasable) {
    lowestPrice = offers[0].price;
    priceSource = offers[0].source;
  } else {
    lowestPrice = 0;
    priceSource = 'not_purchasable';
  }

  const refAp = typeof mod.avg24hPrice === 'number' && mod.avg24hPrice > 0 ? mod.avg24hPrice : 0;
  const refBp = typeof mod.basePrice === 'number' && mod.basePrice > 0 ? mod.basePrice : 0;
  const referencePriceRub = refAp || refBp || undefined;

  return {
    ergonomics: ergo,
    recoil_modifier: recoilMod,
    accuracy_modifier: mod.accuracyModifier ?? 0,
    center_of_impact: props.centerOfImpact ?? 0,
    offers,
    purchasable,
    reference_price_rub: !purchasable ? referencePriceRub : undefined,
    price: lowestPrice,
    price_source: priceSource,
    weight: mod.weight ?? 0,
    width: mod.width ?? 0,
    height: mod.height ?? 0,
    min_level_flea: mod.minLevelForFlea ?? 0,
    // The source gives the capacity of one cylinder as 0. Each of its ammunition slots holds one round.
    capacity: props.capacity || slots.filter(slot => slot.ammoItems?.length).length,
    rounds: props.allowedAmmo ? extractRounds(props.allowedAmmo) : undefined,
    sighting_range: props.sightingRange ?? 0,
    zoom_min: zoom.min,
    zoom_max: zoom.max,
    category: buildCategoryPath(mod.bsgCategory),
    category_id: mod.bsgCategory?.id ?? '',
    handbook_categories: (mod.handbookCategories ?? []).map((c: { name: string }) => c.name),
    category_normalized: mod.bsgCategory?.normalizedName ?? '',
    category_child_ids: (mod.bsgCategory?.children ?? [])
      .map((c: { id?: string }) => c.id)
      .filter((id: string | undefined): id is string => Boolean(id)),
  };
}

/**
 * Collapses `zoomLevels` into a single magnification range.
 *
 * The raw shape is one array per sight mode, each holding that mode's selectable
 * powers -- so a fixed 4x is [[4]], a variable scope is [[4,16]], and the ELCAN
 * SpecterDR's switchable 1x/4x is [[4,1],[1]]. Reticle variants reuse the same
 * power ([[1,1,1,1]] on the Walther MRS), so taking min/max over everything
 * collapses those to plain 1x while still reporting 1-4x for the ELCAN.
 */
function extractZoomRange(zoomLevels: unknown): { min?: number; max?: number } {
  if (!Array.isArray(zoomLevels)) return {};
  const levels = zoomLevels
    .flat()
    .map(Number)
    .filter(n => Number.isFinite(n) && n > 0);
  if (levels.length === 0) return {};
  return { min: Math.min(...levels), max: Math.max(...levels) };
}

export function buildItemLookup(guns: RawItem[], mods: RawItem[]): ItemLookup {
  const lookup: ItemLookup = {};
  for (const gun of guns) {
    lookup[gun.id] = {
      type: 'gun',
      data: gun,
      slots: extractSlots(gun),
      stats: extractGunStats(gun),
      presets: extractAllPresets(gun),
      all_presets: extractAllPresets(gun, true),
    };
  }
  for (const mod of mods) {
    // Every mod stays, priced or not (ADR 0013 section 4A): a mod with no legal standalone offer is
    // capped by preset supply plus owned stock downstream, never dropped and never given a stand-in price.
    const slots = extractSlots(mod);
    lookup[mod.id] = {
      type: 'mod',
      data: mod,
      slots,
      stats: extractModStats(mod, slots),
      conflicting_items: extractConflictingItems(mod),
      conflicting_slot_ids: mod.conflictingSlotIds ?? [],
    };
  }
  return lookup;
}

// --- State Cache ---

export interface LoadedState {
  guns: RawItem[];
  mods: RawItem[];
  itemLookup: ItemLookup;
  loadedAt: number;
  /**
   * Identity of this load: a reload, a replacement (`seedDataCache`) and a cache clear all produce a NEW state, so everything derived from the
   * data (physical blueprints, structural bounds, endpoint tables) is tied to it and never survives a replacement that kept the same
   * language and game mode names (ADR 0013 section 4D).
   */
  generation: number;
}

let loadGeneration = 0;

const VALID_LANGS = new Set(['en', 'ru', 'zh', 'es', 'de', 'fr', 'it', 'ja', 'ko', 'pl', 'pt', 'tr', 'cs', 'hu', 'ro', 'sk']);

/** Normalize "en-US" → "en", "zh-CN" → "zh", etc. */
function normalizeLang(lang: string): string {
  if (VALID_LANGS.has(lang)) return lang;
  const base = lang.split('-')[0].toLowerCase();
  if (VALID_LANGS.has(base)) return base;
  return 'en';
}

export interface GunsmithTaskList {
  tasks: GunsmithTaskRecord[];
  /** The live list could not be read: these are the tasks of `public/tasks.json`, which may be out of date and have English quest names. */
  saved: boolean;
}

async function fetchSavedGunsmithTasks(): Promise<GunsmithTaskRecord[]> {
  const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL || '/';
  const response = await fetch(`${base}tasks.json`);
  if (!response.ok) throw new Error(`HTTP ${response.status} for tasks.json`);
  return (await response.json()) as GunsmithTaskRecord[];
}

/** The Gunsmith tasks of a language and game mode: live and cached like the item data, else the saved list (never cached, so the next load asks again). */
export async function loadGunsmithTasks(lang: string, gameMode: string): Promise<GunsmithTaskList> {
  lang = normalizeLang(lang);
  const cacheKey = `tasks:${lang}:${gameMode}`;
  const cached = await getCached<GunsmithTaskRecord[]>(cacheKey);
  if (cached) return { tasks: cached, saved: false };
  try {
    const tasks = await fetchGunsmithTasksFromJsonApi(lang, gameMode);
    await setCache(cacheKey, tasks);
    return { tasks, saved: false };
  } catch (error) {
    console.warn('Live Gunsmith tasks unavailable, using the saved list', error);
    return { tasks: await fetchSavedGunsmithTasks(), saved: true };
  }
}

const stateCache = new Map<string, LoadedState>();

export async function ensureDataLoaded(lang: string, gameMode: string): Promise<LoadedState> {
  lang = normalizeLang(lang);
  const key = `${lang}:${gameMode}`;
  const existing = stateCache.get(key);
  if (existing && Date.now() - existing.loadedAt < CACHE_TTL_MS) {
    return existing;
  }

  const { guns, mods } = await fetchAllData(lang, gameMode);
  const itemLookup = buildItemLookup(guns, mods);
  const state: LoadedState = { guns, mods, itemLookup, loadedAt: Date.now(), generation: ++loadGeneration };
  stateCache.set(key, state);
  return state;
}

/** Forget every loaded state, so the next load rebuilds the lookup (and everything derived from it) from the cached or fetched payloads. */
export function clearLoadedState(): void {
  stateCache.clear();
}

export function getLoadedState(lang: string, gameMode: string): LoadedState | undefined {
  return stateCache.get(`${lang}:${gameMode}`);
}

export function seedDataCache(lang: string, gameMode: string, guns: RawItem[], mods: RawItem[]): LoadedState {
  lang = normalizeLang(lang);
  const key = `${lang}:${gameMode}`;
  const itemLookup = buildItemLookup(guns, mods);
  const state: LoadedState = { guns, mods, itemLookup, loadedAt: Date.now(), generation: ++loadGeneration };
  stateCache.set(key, state);
  return state;
}
