import type { Gun } from '../../api/client'
import type { GunRound, Round } from '../../solver/types'

export type AmmoTab = 'optimize' | 'explore' | 'gunsmith'

export type WeaponsByTab = Readonly<Record<AmmoTab, readonly string[]>>

type RoundByCaliber = Readonly<Record<string, string>>

/** No round is in use until the player picks one, and none after they clear one. */
export interface AmmoState {
  on: boolean
  /** The player's own last pick per calibre. An automatic switch never changes it. */
  picks: RoundByCaliber
  /** The round in use in each tab, where it is not the player's own pick. */
  autos: Readonly<Record<AmmoTab, RoundByCaliber>>
  /** The calibres whose round the last change gave each tab without the player picking it there. */
  switched: Readonly<Record<AmmoTab, readonly string[]>>
}

const forEachTab = <T>(of: (tab: AmmoTab) => T): Record<AmmoTab, T> => ({ optimize: of('optimize'), explore: of('explore'), gunsmith: of('gunsmith') })

export const NO_AMMO: AmmoState = { on: false, picks: {}, autos: forEachTab(() => ({})), switched: forEachTab(() => []) }

export interface RoundGroup {
  caliber: string
  gunIds: string[]
  /** Only the rounds every weapon of the group can fire. */
  rounds: Round[]
  picked: Round | null
  switched: boolean
}

type LoadableGun = Pick<Gun, 'id' | 'name' | 'rounds'>

/** A build that does not overswing with the heaviest round does not overswing with a lighter one in the same magazine. */
const heaviest = (rounds: readonly Round[]): Round | undefined => rounds.toSorted((a, b) => b.weight - a.weight || (a.id < b.id ? -1 : 1))[0]

export function roundGroupsOf(guns: readonly LoadableGun[], weaponIds: readonly string[], { on, picks, autos, switched }: AmmoState, tab: AmmoTab): RoundGroup[] {
  const members = new Map<string, LoadableGun[]>()
  for (const id of weaponIds) {
    const gun = guns.find(g => g.id === id)
    const caliber = gun?.rounds[0]?.caliber
    if (gun !== undefined && caliber !== undefined) members.set(caliber, [...members.get(caliber) ?? [], gun])
  }
  return [...members].map(([caliber, group]) => {
    const rounds: Round[] = group[0].rounds.filter(round => group.every(gun => gun.rounds.some(r => r.id === round.id)))
    const usable = (id: string | undefined) => rounds.find(r => r.id === id)
    const picked = (on ? usable(autos[tab][caliber]) ?? usable(picks[caliber]) ?? heaviest(rounds) : undefined) ?? null
    return { caliber, gunIds: group.map(gun => gun.id), rounds, picked, switched: picked !== null && switched[tab].includes(caliber) }
  })
}

const autosOf = (groups: readonly RoundGroup[], picks: RoundByCaliber): RoundByCaliber =>
  Object.fromEntries(groups.flatMap(g => (g.picked !== null && g.picked.id !== picks[g.caliber] ? [[g.caliber, g.picked.id]] : [])))

const changed = (before: readonly RoundGroup[], after: readonly RoundGroup[]): string[] =>
  after.filter(g => g.picked !== null && !before.some(b => b.picked?.id === g.picked!.id)).map(g => g.caliber)

/** The player's own last pick for the calibre if it fits, else the round in use if it fits, else the heaviest that fits. */
export function changeWeapons(ammo: AmmoState, tab: AmmoTab, guns: readonly LoadableGun[], from: readonly string[], to: readonly string[]): AmmoState {
  const ownPickFits = (g: RoundGroup) => g.rounds.some(r => r.id === ammo.picks[g.caliber])
  const kept = Object.fromEntries(roundGroupsOf(guns, to, ammo, tab).flatMap(g => (g.picked === null || ownPickFits(g) ? [] : [[g.caliber, g.picked.id]])))
  const next = { ...ammo, autos: { ...ammo.autos, [tab]: kept } }
  return { ...next, switched: { ...ammo.switched, [tab]: changed(roundGroupsOf(guns, from, ammo, tab), roundGroupsOf(guns, to, next, tab)) } }
}

export const carryToOptimize = (ammo: AmmoState, exploreGroups: readonly RoundGroup[], weaponId: string, optimizeGroups: readonly RoundGroup[]): AmmoState => {
  const carried = exploreGroups.filter(g => g.gunIds.includes(weaponId))
  return { ...ammo, autos: { ...ammo.autos, optimize: autosOf(carried, ammo.picks) }, switched: { ...ammo.switched, optimize: changed(optimizeGroups, carried) } }
}

/** One pick serves every tab whose weapons can fire it. A tab whose weapons cannot keeps the round it has. */
export function pickRound(ammo: AmmoState, tab: AmmoTab, caliber: string, roundId: string, guns: readonly LoadableGun[], weapons: WeaponsByTab): AmmoState {
  const before = forEachTab(each => roundGroupsOf(guns, weapons[each], ammo, each))
  const autos = forEachTab(each => {
    const others = Object.fromEntries(Object.entries(ammo.autos[each]).filter(([key]) => key !== caliber))
    const group = before[each].find(g => g.caliber === caliber)
    const keeps = group?.picked && !group.rounds.some(r => r.id === roundId)
    return keeps ? { ...others, [caliber]: group.picked!.id } : others
  })
  const next: AmmoState = { on: true, picks: { ...ammo.picks, [caliber]: roundId }, autos, switched: ammo.switched }
  const switched = forEachTab(each => [...new Set([...ammo.switched[each], ...changed(before[each], roundGroupsOf(guns, weapons[each], next, each))])]
    .filter(key => each !== tab || key !== caliber))
  return { ...next, switched }
}

export const clearRound = (ammo: AmmoState): AmmoState => ({ ...NO_AMMO, picks: ammo.picks })

/** All calibres or none: a chart must not mix loaded and empty guns. */
export const comparesLoaded = (groups: readonly RoundGroup[], counted: boolean): boolean => counted && groups.every(group => group.picked !== null)

export const countedRounds = (groups: readonly RoundGroup[], counted: boolean): ReadonlyMap<string, string> =>
  new Map(comparesLoaded(groups, counted) ? groups.flatMap(group => group.gunIds.map(id => [id, group.picked!.id] as const)) : [])

/** The weapon's own entry of the picked round: weapons of one calibre can hold different numbers of it. `undefined`: nothing can be loaded. */
export function loadOf(guns: readonly LoadableGun[], groups: readonly RoundGroup[], weaponId: string): { round: GunRound | null } | undefined {
  const group = groups.find(g => g.gunIds.includes(weaponId))
  const gun = guns.find(g => g.id === weaponId)
  return group && gun && { round: gun.rounds.find(r => r.id === group.picked?.id) ?? null }
}

export const unloadable = (guns: readonly LoadableGun[], weaponIds: readonly string[]): LoadableGun[] =>
  guns.filter(gun => weaponIds.includes(gun.id) && gun.rounds.length === 0)

/** With rounds counted, a weapon without any would be unloaded on a chart of loaded weapons. */
export const leftOutOf = (guns: readonly LoadableGun[], weaponIds: readonly string[], loaded: boolean): LoadableGun[] => (loaded ? unloadable(guns, weaponIds) : [])
