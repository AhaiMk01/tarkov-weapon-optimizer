import type { TraderLevels } from '../../solver/types'

export const withAllTradersAt = (levels: TraderLevels, level: number): TraderLevels =>
  Object.fromEntries(Object.keys(levels).map(trader => [trader, level])) as TraderLevels

export function commonTraderLevel(levels: TraderLevels): number | null {
  const [first, ...rest] = Object.values(levels)
  return rest.every(level => level === first) ? first : null
}
