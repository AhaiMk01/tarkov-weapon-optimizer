import type { TFunction } from 'i18next'
import type { SolverEngine } from '../../solver/types'
import type { BoundsView, MetaView } from './resultView'

export interface Fact {
  label: string
  value: string
}

const ENGINE_NAME: Record<SolverEngine, string> = { dp: 'DP', milp: 'MILP' }
const ENGINE_FULL_NAME: Record<SolverEngine, string> = { dp: 'DP', milp: 'MILP (HiGHS)' }

export const engineLabel = (engines: readonly SolverEngine[]): string => engines.map(e => ENGINE_NAME[e]).join(' + ')
const engineFullLabel = (engines: readonly SolverEngine[]): string => engines.map(e => ENGINE_FULL_NAME[e]).join(' + ')

export function boundsFactsOf(bounds: BoundsView, t: TFunction): Fact[] {
  if (!bounds.anyKnown) return []
  if (bounds.exact && bounds.lower !== null) {
    return [{ label: t('results.objective_score'), value: bounds.lower }, { label: t('results.absolute_gap'), value: '0' }]
  }
  const unknown = t('results.bound_unknown')
  return [
    { label: t('results.objective_bounds'), value: `[${bounds.lower ?? unknown}, ${bounds.upper ?? unknown}]` },
    { label: t('results.gap_tolerance'), value: `${bounds.gap ?? unknown} / ${bounds.tolerance ?? unknown}` },
  ]
}

const timeOf = ({ ms }: MetaView): string | null => (ms === null ? null : `${ms} ms`)

export const metaFactsOf = (meta: MetaView): (string | null)[] => [timeOf(meta), engineLabel(meta.engines)]

export function solverFactsOf(meta: MetaView, t: TFunction): Fact[] {
  const mode = meta.mode === null ? null : t(meta.mode === 'precise' ? 'sidebar.precise' : 'sidebar.fast')
  const value = [
    engineFullLabel(meta.engines),
    mode !== null && meta.request === 'auto' ? t('results.precision_auto_ran', { mode }) : mode,
    timeOf(meta),
  ].filter(Boolean).join(' · ')
  return value === '' ? [] : [{ label: t('results.solver'), value }]
}
