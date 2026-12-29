import type { Gun } from '../../api/client'
import { FIRE_MODES, fireModeGroupOf, matchesFireMode, type FireMode, type FireModeGroup } from '../../solver/fireMode'
import { caliberLabel, caliberRank } from './caliberLabels'
import { searchMatcher } from './searchMatch'

export interface WeaponFilters {
  search: string
  caliber: string | null
  fireMode: FireMode | null
  category: string | null
}

export const NO_FILTERS: WeaponFilters = { search: '', caliber: null, fireMode: null, category: null }

export interface WeaponGroup {
  caliber: string
  fireMode: FireModeGroup
  guns: Gun[]
}

export function groupWeapons(guns: readonly Gun[], filters: WeaponFilters): WeaponGroup[] {
  const matches = searchMatcher(filters.search)
  const groups = new Map<string, WeaponGroup>()
  for (const gun of guns) {
    const caliber = caliberLabel(gun.caliber)
    const fireMode = fireModeGroupOf(gun.fire_modes)
    if (filters.caliber && caliber !== filters.caliber) continue
    if (filters.fireMode && !matchesFireMode(gun.fire_modes, filters.fireMode)) continue
    if (filters.category && gun.category !== filters.category) continue
    if (!matches(gun.name, gun.caliber, caliber, gun.category)) continue
    const key = `${caliber}:${fireMode}`
    const group = groups.get(key)
    if (group) group.guns.push(gun)
    else groups.set(key, { caliber, fireMode, guns: [gun] })
  }
  for (const group of groups.values()) group.guns.sort((a, b) => a.name.localeCompare(b.name))
  return [...groups.values()].sort((a, b) =>
    caliberRank(a.caliber) - caliberRank(b.caliber)
    || a.caliber.localeCompare(b.caliber)
    || FIRE_MODES.indexOf(a.fireMode) - FIRE_MODES.indexOf(b.fireMode))
}
