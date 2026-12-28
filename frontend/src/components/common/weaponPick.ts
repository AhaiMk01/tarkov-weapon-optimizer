export interface WeaponPicks {
  /** The Optimize weapon; empty while nothing is picked. */
  selectedId: string
  exploreIds: string[]
}

/** The picks that freshly loaded data still has; with none left, nothing is picked and the page shows the weapon gallery. */
export function keepKnownPicks(picks: WeaponPicks, guns: readonly { id: string }[]): WeaponPicks {
  const known = new Set(guns.map(g => g.id))
  const explored = picks.exploreIds.filter(id => known.has(id))
  const selectedId = known.has(picks.selectedId) ? picks.selectedId : explored[0] ?? ''
  return { selectedId, exploreIds: explored.length > 0 || !selectedId ? explored : [selectedId] }
}
