import { useTranslation } from 'react-i18next'
import { HistoryOutlined, ThunderboltOutlined } from '@ant-design/icons'
import { Tag } from 'antd'
import { EmptyState } from '../common/EmptyState'
import { BuildSummary } from '../common/BuildSummary'
import { BuildManifest } from '../common/BuildManifest'
import { UsingPresetCard } from '../common/UsingPresetCard'
import { CancelButton, FailureAlert, ResultStatusAlert } from '../common/ResultStatus'
import type { OptimizeResponse } from '../../api/client'
import type { DiagnosisState, SingleRun } from '../../runs/runState'
import type { TraderLevels } from '../../solver/types'
import { InfeasibleHelp } from './InfeasibleHelp'
import type { ControlPatch } from './relaxation'
import { authorityOf } from '../common/resultView'
import { partitionManifest, presetUsage } from '../common/manifest'

interface OptimizeResultProps {
  /** The request's phase, its last accepted result, and its failure (a native solver failure or an unexpected error; a plain cancel is not one). */
  run: SingleRun
  stale: boolean
  /** The last build of this weapon, shown while the newest answer has none. */
  lastBuild: OptimizeResponse | null
  diagnosis: DiagnosisState | null
  traderLevels: TraderLevels
  onRelax: (patch: ControlPatch) => void
  viewMode: 'detailed' | 'compact' | 'table'
  onViewModeChange: (v: 'detailed' | 'compact' | 'table') => void
  treeView?: boolean
  onTreeViewChange?: (v: boolean) => void
  onOptimize: () => void
  onCancel?: () => void
  cancelling?: boolean
  onCopy: () => void
  disabled: boolean
  weaponId?: string
  weaponName?: string
  weaponImage?: string
  lockedIds?: string[]
  excludedIds?: string[]
  onToggleLock?: (id: string) => void
  onToggleExclude?: (id: string) => void
  showTed?: boolean
}

export function OptimizeResult({ run, stale, lastBuild, diagnosis, traderLevels, onRelax, viewMode, onViewModeChange, treeView, onTreeViewChange, onOptimize, onCancel, cancelling, onCopy, disabled, weaponId, weaponName, weaponImage, lockedIds, excludedIds, onToggleLock, onToggleExclude, showTed }: OptimizeResultProps) {
  const { t } = useTranslation()
  const { failure } = run
  const result = run.result?.response
  const optimizing = run.phase === 'running'
  if (!result) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {failure && failure.kind !== 'cancelled' && <FailureAlert failure={failure} />}
        <EmptyState
          icon={<ThunderboltOutlined />}
          description={t('optimize.ready_description')}
          buttonText={t('optimize.generate_btn')}
          buttonIcon={<ThunderboltOutlined />}
          loading={optimizing}
          disabled={disabled}
          onAction={onOptimize}
          extra={optimizing && onCancel ? <CancelButton onCancel={onCancel} cancelling={cancelling} /> : undefined}
        />
      </div>
    )
  }
  const isPrevious = !authorityOf(result).hasBuild
  const build = isPrevious ? lastBuild : result
  const stats = build?.final_stats
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {failure && failure.kind !== 'cancelled' && <FailureAlert failure={failure} />}
      <ResultStatusAlert
        result={result}
        running={optimizing}
        stale={stale}
        onRun={onOptimize}
        onCancel={onCancel}
        cancelling={cancelling}
        runIcon={<ThunderboltOutlined />}
        runLabel={t('ui.reoptimize_btn')}
      >
        {diagnosis && <InfeasibleHelp diagnosis={diagnosis} traderLevels={traderLevels} onRelax={onRelax} />}
      </ResultStatusAlert>
      {build && stats && (
        <section aria-label={isPrevious ? t('results.previous_build') : undefined} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {isPrevious && <Tag icon={<HistoryOutlined />} style={{ margin: 0, alignSelf: 'flex-start', whiteSpace: 'normal' }}>{t('results.previous_build')}</Tag>}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16, opacity: isPrevious ? 0.55 : 1 }}>
            <BuildSummary
              ergonomics={stats.ergonomics}
              recoilVertical={stats.recoil_vertical}
              recoilHorizontal={stats.recoil_horizontal}
              weight={stats.total_weight}
              price={stats.total_price}
              moa={stats.moa}
              trueErgoDelta={stats.true_ergo_delta}
              overswingPct={stats.overswing_pct}
              weaponName={weaponName}
              weaponImage={weaponImage}
            />
            {build.selected_preset && (
              <UsingPresetCard
                preset={build.selected_preset}
                retainedItems={partitionManifest(build).preset}
                usage={presetUsage(build)}
                compactMode={viewMode === 'compact' || viewMode === 'table'}
                viewMode={viewMode}
              />
            )}
            <BuildManifest result={build} viewMode={viewMode} onViewModeChange={onViewModeChange} treeView={treeView} onTreeViewChange={onTreeViewChange} onCopy={onCopy} weaponId={weaponId} lockedIds={lockedIds} excludedIds={excludedIds} onToggleLock={onToggleLock} onToggleExclude={onToggleExclude} showTed={showTed} />
          </div>
        </section>
      )}
    </div>
  )
}
