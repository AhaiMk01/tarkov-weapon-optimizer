import type { Weights } from '../ternaryKeys'

export const BALANCED: Weights = { ergo: 33, recoil: 34, price: 33 }

export const WEIGHT_PRESETS: readonly { label: string; weights: Weights; columns?: number }[] = [
  { label: 'optimize.preset_recoil', weights: { ergo: 0, recoil: 100, price: 0 } },
  { label: 'optimize.preset_ergo', weights: { ergo: 100, recoil: 0, price: 0 } },
  { label: 'optimize.preset_balanced', weights: BALANCED },
  { label: 'optimize.preset_performance', weights: { ergo: 48, recoil: 48, price: 2 } },
  { label: 'optimize.preset_recoil_focus', weights: { ergo: 20, recoil: 70, price: 10 } },
  { label: 'optimize.preset_ergo_focus', weights: { ergo: 70, recoil: 20, price: 10 } },
  { label: 'optimize.preset_price', weights: { ergo: 0, recoil: 0, price: 100 }, columns: 2 },
]

export function weightShares({ ergo, recoil, price }: Weights): Weights {
  const total = ergo + recoil + price
  if (total <= 0) return BALANCED
  const e = Math.round(ergo / total * 100)
  const r = Math.round(recoil / total * 100)
  return { ergo: e, recoil: r, price: 100 - e - r }
}

export function matchesPreset(weights: Weights, preset: Weights): boolean {
  if (weights.ergo + weights.recoil + weights.price <= 0) return false
  const a = weightShares(weights)
  const b = weightShares(preset)
  return a.ergo === b.ergo && a.recoil === b.recoil && a.price === b.price
}
