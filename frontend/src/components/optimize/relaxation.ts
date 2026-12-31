/**
 * What the player sees and gets for each change that gives a request with no build one (`Relaxation`): the text of its button and the new value of the
 * controls it moves. `null` for a limit the Optimize tab has no control for (the weight and sighting range of a Gunsmith task).
 */

import type { Relaxation } from '../../api/client'
import type { RequestDomainState } from '../../api/requestDomain'
import { formatPrice } from '../common/statFormat'

export type ControlPatch = Partial<Pick<RequestDomainState,
  'maxPrice' | 'minErgo' | 'useMinMag' | 'minMagCapacity' | 'preventOverswing' | 'loadedRound' | 'includedModIds' | 'excludedModIds' | 'includedCategories'
  | 'excludedCategories' | 'ownedModIds' | 'traderLevels' | 'playerLevel' | 'fleaAvailable' | 'barterAvailable' | 'barterExcludeDogtags'
> & { maxMoa: number }>

export interface RelaxationAction {
  label: string
  patch: ControlPatch
}

type Translate = (key: string, params: Record<string, string | number>) => string

export interface RelaxationContext extends Pick<RequestDomainState, 'traderLevels'> {
  ownedModIds: readonly string[]
  partName: (id: string) => string
}

export function relaxationActionOf(relaxation: Relaxation, { traderLevels, ownedModIds, partName }: RelaxationContext, t: Translate): RelaxationAction | null {
  const action = (patch: ControlPatch, params: Record<string, string | number> = {}): RelaxationAction => ({ label: t(`relax.${relaxation.kind}`, params), patch })
  switch (relaxation.kind) {
    case 'max_moa': return action({ maxMoa: relaxation.value }, { value: relaxation.value.toFixed(2) })
    case 'max_price': return action({ maxPrice: relaxation.value }, { value: formatPrice(relaxation.value) })
    case 'min_ergonomics':
      return relaxation.value > 0 ? action({ minErgo: relaxation.value }, { value: relaxation.value }) : { label: t('relax.min_ergonomics_off', {}), patch: { minErgo: 0 } }
    case 'min_mag_capacity':
      return relaxation.value > 0
        ? action({ minMagCapacity: relaxation.value }, { value: relaxation.value })
        : { label: t('relax.min_mag_capacity_off', {}), patch: { useMinMag: false, minMagCapacity: 0 } }
    case 'prevent_overswing': return action({ preventOverswing: false })
    case 'loaded_round': return action({ loadedRound: null })
    case 'owned_items': return action({ ownedModIds: [...ownedModIds, ...relaxation.ids] }, { parts: relaxation.ids.map(partName).join(', ') })
    case 'include_items': return action({ includedModIds: [] })
    case 'include_categories': return action({ includedCategories: [] })
    case 'exclude_items': return action({ excludedModIds: [] })
    case 'exclude_categories': return action({ excludedCategories: [] })
    case 'flea_available': return action({ fleaAvailable: true })
    case 'barter_available': return action({ barterAvailable: true })
    case 'barter_exclude_dogtags': return action({ barterExcludeDogtags: false })
    case 'player_level': return action({ playerLevel: relaxation.value }, { value: relaxation.value })
    case 'trader_levels': {
      const traders = Object.entries(relaxation.levels).map(([trader, level]) => `${t(`trader.${trader}`, {})} ${t('ui.ll_level', { level })}`).join(', ')
      return action({ traderLevels: { ...traderLevels, ...relaxation.levels } }, { traders })
    }
    case 'max_weight':
    case 'min_sighting_range':
      return null
  }
}
