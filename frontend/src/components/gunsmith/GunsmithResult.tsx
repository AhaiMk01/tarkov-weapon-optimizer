import { useTranslation } from 'react-i18next'
import { ToolOutlined } from '@ant-design/icons'
import { EmptyState } from '../common/EmptyState'
import { BuildSummary } from '../common/BuildSummary'
import { BuildManifest } from '../common/BuildManifest'
import { UsingPresetCard } from '../common/UsingPresetCard'
import { CancelButton, FailureAlert, ResultStatusAlert } from '../common/ResultStatus'
import type { DiagnosisState, SingleRun } from '../../runs/runState'
import type { TraderLevels } from '../../solver/types'
import { InfeasibleHelp } from '../optimize/InfeasibleHelp'
import type { ControlPatch } from '../optimize/relaxation'
import { authorityOf } from '../common/resultView'
import { partitionManifest, presetUsage } from '../common/manifest'

interface GunsmithResultProps {
  /** The request's phase, its last accepted result, and its failure (a native solver failure or an unexpected error; a plain cancel is not one). */
  run: SingleRun
  stale: boolean
  /** The buying limits (market, barters, levels) that keep the task from having a build. */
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
}

export function GunsmithResult({ run, stale, diagnosis, traderLevels, onRelax, viewMode, onViewModeChange, treeView, onTreeViewChange, onOptimize, onCancel, cancelling, onCopy, disabled }: GunsmithResultProps) {
  const { t } = useTranslation()
  const { failure } = run
  const { response: result, task } = run.result ?? {}
  const optimizing = run.phase === 'running'
  if (!result) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {failure && failure.kind !== 'cancelled' && <FailureAlert failure={failure} />}
        <EmptyState
          icon={<ToolOutlined />}
          description={t('gunsmith.ready_description')}
          buttonText={t('gunsmith.optimize_btn')}
          buttonIcon={<ToolOutlined />}
          loading={optimizing}
          disabled={disabled}
          onAction={onOptimize}
          extra={optimizing && onCancel ? <CancelButton onCancel={onCancel} cancelling={cancelling} /> : undefined}
        />
      </div>
    )
  }
  const hasBuild = authorityOf(result).hasBuild && result.final_stats !== undefined
  const { preset: presetOccurrences } = partitionManifest(result)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {failure && failure.kind !== 'cancelled' && <FailureAlert failure={failure} />}
      <ResultStatusAlert
        result={result}
        running={optimizing}
        onRun={onOptimize}
        onCancel={onCancel}
        cancelling={cancelling}
        runIcon={<ToolOutlined />}
        runLabel={t('ui.reoptimize_btn')}
        stale={stale}
        noBuildText={diagnosis?.relaxations.length ? t('gunsmith.cannot_buy') : t('gunsmith.no_build')}
      >
        {diagnosis && <InfeasibleHelp diagnosis={diagnosis} traderLevels={traderLevels} onRelax={onRelax} />}
      </ResultStatusAlert>
      {hasBuild && result.final_stats && (
        <>
          <BuildSummary
            ergonomics={result.final_stats.ergonomics}
            recoilVertical={result.final_stats.recoil_vertical}
            recoilHorizontal={result.final_stats.recoil_horizontal}
            weight={result.final_stats.total_weight}
            price={result.final_stats.total_price}
            moa={result.final_stats.moa}
            trueErgoDelta={result.final_stats.true_ergo_delta}
            overswingPct={result.final_stats.overswing_pct}
            weaponName={task?.weapon_name}
            weaponImage={task?.weapon_image}
          />
          {result.selected_preset && (
            <UsingPresetCard
              preset={result.selected_preset}
              retainedItems={presetOccurrences}
              usage={presetUsage(result)}
              compactMode={viewMode === 'compact' || viewMode === 'table'}
              viewMode={viewMode}
            />
          )}
          <BuildManifest result={result} viewMode={viewMode} onViewModeChange={onViewModeChange} treeView={treeView} onTreeViewChange={onTreeViewChange} onCopy={onCopy} weaponId={task?.weapon_id} />
        </>
      )}
    </div>
  )
}
