import { MIN_PRICE_WEIGHT, type Weights } from '../ternaryKeys'

export const BALANCED: Weights = { ergo: 33, recoil: 34, price: 33 }

export const WEIGHT_PRESETS: readonly { label: string; weights: Weights; columns?: number }[] = [
  { label: 'optimize.preset_recoil', weights: { ergo: 0, recoil: 99, price: 1 } },
  { label: 'optimize.preset_ergo', weights: { ergo: 99, recoil: 0, price: 1 } },
  { label: 'optimize.preset_balanced', weights: BALANCED },
  { label: 'optimize.preset_performance', weights: { ergo: 48, recoil: 48, price: 2 } },
  { label: 'optimize.preset_recoil_focus', weights: { ergo: 23, recoil: 75, price: 2 } },
  { label: 'optimize.preset_ergo_focus', weights: { ergo: 75, recoil: 23, price: 2 } },
  { label: 'optimize.preset_price', weights: { ergo: 0, recoil: 0, price: 100 }, columns: 2 },
]

export function weightShares({ ergo, recoil, price }: Weights): Weights {
  const total = ergo + recoil + price
  if (total <= 0) return BALANCED
  const e = Math.round(ergo / total * 100)
  const r = Math.round(recoil / total * 100)
  if (100 - e - r >= MIN_PRICE_WEIGHT) return { ergo: e, recoil: r, price: 100 - e - r }
  const rest = 100 - MIN_PRICE_WEIGHT
  const ergoOfRest = Math.round(ergo / (ergo + recoil) * rest)
  return { ergo: ergoOfRest, recoil: rest - ergoOfRest, price: MIN_PRICE_WEIGHT }
}

export function matchesPreset(weights: Weights, preset: Weights): boolean {
  if (weights.ergo + weights.recoil + weights.price <= 0) return false
  const a = weightShares(weights)
  const b = weightShares(preset)
  return a.ergo === b.ergo && a.recoil === b.recoil && a.price === b.price
}
