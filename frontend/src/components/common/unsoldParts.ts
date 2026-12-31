import type { ModInfo } from '../../api/client'
import type { RequestDomainState } from '../../api/requestDomain'
import { legalOfferIndexes, resolveMarket } from '../../solver/physical/acquisition'

export type MarketSettings = Pick<RequestDomainState, 'traderLevels' | 'fleaAvailable' | 'barterAvailable' | 'barterExcludeDogtags' | 'playerLevel'>

/** A gun preset can still come with one of these parts. */
export function unsoldPartIds(mods: readonly Pick<ModInfo, 'id' | 'offers' | 'min_level_flea'>[], settings: MarketSettings): ReadonlySet<string> {
  const market = resolveMarket({ ...settings, traderLevels: { ...settings.traderLevels } })
  return new Set(mods.filter(mod => legalOfferIndexes(mod.offers, mod.min_level_flea, market).length === 0).map(mod => mod.id))
}
