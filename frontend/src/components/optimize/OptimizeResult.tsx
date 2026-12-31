import { useTranslation } from 'react-i18next'
import { HistoryIcon, OptimizeIcon } from '../icons'
import { Tag } from 'antd'
import { EmptyState } from '../common/EmptyState'
import { BuildSummary, type LoadProps } from '../common/BuildSummary'
import { BuildView } from '../common/BuildView'
import { FailureCard, ResultStatusCard } from '../common/ResultStatus'
import type { RunAction } from '../common/RunButton'
import type { OptimizeResponse } from '../../api/client'
import type { DiagnosisState, SingleRun } from '../../runs/runState'
import { InfeasibleHelp } from './InfeasibleHelp'
import type { ControlPatch, RelaxationContext } from './relaxation'
import { authorityOf } from '../common/resultView'
import type { ManifestView } from '../common/manifestView'

interface OptimizeResultProps {
  /** The request's phase, its last accepted result, and its failure (a native solver failure or an unexpected error; a plain cancel is not one). */
  run: SingleRun
  stale: boolean
  /** The last build of this weapon, shown while the newest answer has none. */
  lastBuild: OptimizeResponse | null
  diagnosis: DiagnosisState | null
  relaxationContext: RelaxationContext
  onRelax: (patch: ControlPatch) => void
  viewMode: ManifestView
  onViewModeChange: (v: ManifestView) => void
  action: RunAction
  onCopy: () => void
  load?: Pick<LoadProps, 'round'>
  weaponId?: string
  lockedIds?: string[]
  excludedIds?: string[]
  onToggleLock?: (id: string) => void
  onToggleExclude?: (id: string) => void
  showTed?: boolean
}

export function OptimizeResult({ run, stale, lastBuild, diagnosis, relaxationContext, onRelax, viewMode, onViewModeChange, action, onCopy, load, weaponId, lockedIds, excludedIds, onToggleLock, onToggleExclude, showTed }: OptimizeResultProps) {
  const { t } = useTranslation()
  const { failure } = run
  const result = run.result?.response
  if (!result) {
    return (
      <>
        {failure && failure.kind !== 'cancelled' && <FailureCard failure={failure} />}
        <EmptyState icon={<OptimizeIcon />} description={t('optimize.ready_description')} />
      </>
    )
  }
  const isPrevious = !authorityOf(result).hasBuild
  const build = isPrevious ? lastBuild : result
  const stats = build?.final_stats
  return (
    <>
      {failure && failure.kind !== 'cancelled' && <FailureCard failure={failure} />}
      <ResultStatusCard
        result={result}
        stale={stale}
        action={action}
      />
      {diagnosis && <InfeasibleHelp diagnosis={diagnosis} context={relaxationContext} onRelax={onRelax} />}
      {build && stats && (
        <section className="canvas-fill" aria-label={isPrevious ? t('results.previous_build') : undefined}>
          {isPrevious && (
            <div className="band band-raised">
              <Tag icon={<HistoryIcon />} style={{ margin: 0, whiteSpace: 'normal' }}>{t('results.previous_build')}</Tag>
            </div>
          )}
          <div className="canvas-fill" style={{ opacity: isPrevious ? 0.55 : 1 }}>
            <BuildSummary
              base={build.selected_preset}
              ergonomics={stats.ergonomics}
              recoilVertical={stats.recoil_vertical}
              recoilHorizontal={stats.recoil_horizontal}
              weight={stats.total_weight}
              price={stats.total_price}
              moa={stats.moa}
              trueErgoDelta={stats.true_ergo_delta}
              overswingPct={stats.overswing_pct}
              load={load && { ...load, parts: build.selected_items, stats }}
            />
            <BuildView result={build} viewMode={viewMode} onViewModeChange={onViewModeChange} onCopy={onCopy} weaponId={weaponId} lockedIds={lockedIds} excludedIds={excludedIds} onToggleLock={onToggleLock} onToggleExclude={onToggleExclude} showTed={showTed} />
          </div>
        </section>
      )}
    </>
  )
}
