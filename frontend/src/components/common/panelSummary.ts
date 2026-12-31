import type { TFunction } from 'i18next'
import { repeatedPartsApply } from './advancedDefaults'
import type { AdvancedState } from './advancedDefaults'
import { TRADER_DISABLED } from '../../solver/types'
import type { TraderLevels } from '../../solver/types'

export interface MarketState {
  fleaAvailable: boolean
  barterAvailable: boolean
  playerLevel: number
  traderLevels: TraderLevels
}

export const DEFAULT_PLAYER_LEVEL = 60

export function marketSummary(state: MarketState, t: TFunction): string[] {
  const tradersOff = Object.values(state.traderLevels).filter(level => level === TRADER_DISABLED).length
  return [
    ...(tradersOff > 0 ? [t('summary.traders_off', { count: tradersOff })] : []),
    t(state.fleaAvailable ? 'summary.flea_on' : 'summary.flea_off'),
    ...(state.barterAvailable ? [t('summary.barter_on')] : []),
    ...(state.playerLevel !== DEFAULT_PLAYER_LEVEL ? [`${t('sidebar.player_level')}: ${state.playerLevel}`] : []),
  ]
}

export function modFilterSummary(locked: number, banned: number, owned: number, t: TFunction): string[] {
  return [
    ...(locked > 0 ? [t('summary.locked', { count: locked })] : []),
    ...(banned > 0 ? [t('summary.banned', { count: banned })] : []),
    ...(owned > 0 ? [t('summary.owned', { count: owned })] : []),
  ]
}

export function advancedSummary(state: Omit<AdvancedState, 'useTchebycheff'> & { useTchebycheff?: boolean }, t: TFunction): string[] {
  return [
    t(`sidebar.${state.solverPrecision}`),
    t('summary.seconds', { count: state.timeLimitSec }),
    ...(state.allowRepeatedParts && repeatedPartsApply(state.solverPrecision) ? [t('advanced.allow_repeated_parts')] : []),
    ...(state.useTchebycheff ? [t('optimize.tchebycheff')] : []),
  ]
}
