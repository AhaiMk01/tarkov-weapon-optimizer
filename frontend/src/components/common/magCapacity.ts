const DEFAULT_MIN_MAG = 30

export const defaultMinMag = (capacities: readonly number[]): number =>
  capacities.reduce((best, c) => (Math.abs(c - DEFAULT_MIN_MAG) < Math.abs(best - DEFAULT_MIN_MAG) ? c : best), capacities[0] ?? 0)

const MIN_LABEL_GAP_SHARE = 0.09

export function labelledCapacities(capacities: readonly number[], selected: number): Set<number> {
  const min = capacities[0]
  const max = capacities[capacities.length - 1]
  const gap = (max - min) * MIN_LABEL_GAP_SHARE
  const kept: number[] = []
  for (const c of [selected, min, max, ...capacities]) {
    if (kept.every(k => Math.abs(k - c) >= gap)) kept.push(c)
  }
  return new Set(kept)
}
