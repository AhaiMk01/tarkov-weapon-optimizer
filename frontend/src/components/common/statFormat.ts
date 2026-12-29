type Translate = (key: string) => string

export const formatPrice = (roubles: number): string => `₽${roubles.toLocaleString()}`

const signed = (value: number, text: string): string => (value > 0 ? `+${text}` : text)

export type StatTone = 'secondary' | 'success' | 'error'

interface StatSpec {
  text: (value: number, t: Translate) => string
  tone?: (value: number) => StatTone | undefined
}

const redBelowZero = (value: number) => (value < 0 ? 'error' : undefined)
const redAboveZero = (value: number) => (value > 0 ? 'error' : undefined)

const STATS = {
  price: { text: formatPrice },
  ergo: { text: v => v.toFixed(1) },
  recoil: { text: v => v.toFixed(1) },
  moa: { text: v => v.toFixed(3) },
  ted: { text: v => signed(v, v.toFixed(1)), tone: v => (v < 0 ? 'error' : 'success') },
  weight: { text: (v, t) => `${v.toFixed(2)} ${t('ui.weight_unit')}`, tone: () => 'secondary' },
  partErgo: { text: v => signed(v, String(v)), tone: redBelowZero },
  partRecoil: { text: v => signed(v, `${(v * 100).toFixed(1)}%`), tone: redAboveZero },
  partTed: { text: v => signed(v, v.toFixed(1)), tone: redBelowZero },
  partAccuracy: { text: v => signed(v, `${v}%`) },
  sightingRange: { text: v => `${v} m` },
} satisfies Record<string, StatSpec>

export type StatKind = keyof typeof STATS

export function statView(kind: StatKind, value: number, t: Translate): { text: string; tone: StatTone | undefined } {
  if (!Number.isFinite(value)) return { text: '—', tone: undefined }
  const spec: StatSpec = STATS[kind]
  return { text: spec.text(value, t), tone: spec.tone?.(value) }
}
