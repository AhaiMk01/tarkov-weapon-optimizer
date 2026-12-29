const CALIBER = /\s*\d+(?:\.\d+)?\s?[xх×]\s?\d|\s\.\d{2,3}(?=\s|$)|\s\d+\s?(?:mm|мм|к|ga|铅径|ゲージ)/i
const FITS_TILE = 12
const NEEDS_PREVIOUS_WORD = /^(?:\d|\(|Gen|Mk|.{1,2}$)/i

/** Tarkov's full names put the model right before the caliber. */
export function weaponShortLabel(name: string): string {
  const model = name.slice(0, CALIBER.exec(name)?.index).trim()
  if (model === '') return name
  if (model.length <= FITS_TILE) return model
  const words = model.split(' ')
  const numbered = words.findIndex(w => /\d/.test(w))
  const start = numbered < 0 ? words.length - 1 : numbered
  return words.slice(start > 0 && NEEDS_PREVIOUS_WORD.test(words[start]) ? start - 1 : start).join(' ')
}
