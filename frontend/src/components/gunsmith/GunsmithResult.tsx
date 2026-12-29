import { useTranslation } from 'react-i18next'
import { GunsmithIcon } from '../icons'
import { EmptyState } from '../common/EmptyState'
import { BuildSummary } from '../common/BuildSummary'
import { BuildView } from '../common/BuildView'
import { FailureCard, ResultStatusCard } from '../common/ResultStatus'
import type { RunAction } from '../common/RunButton'
import type { DiagnosisState, SingleRun } from '../../runs/runState'
import type { TraderLevels } from '../../solver/types'
import { InfeasibleHelp } from '../optimize/InfeasibleHelp'
import type { ControlPatch } from '../optimize/relaxation'
import { authorityOf } from '../common/resultView'
import type { ManifestView } from '../common/manifestView'

interface GunsmithResultProps {
  /** The request's phase, its last accepted result, and its failure (a native solver failure or an unexpected error; a plain cancel is not one). */
  run: SingleRun
  stale: boolean
  /** The buying limits (market, barters, levels) that keep the task from having a build. */
  diagnosis: DiagnosisState | null
  traderLevels: TraderLevels
  onRelax: (patch: ControlPatch) => void
  viewMode: ManifestView
  onViewModeChange: (v: ManifestView) => void
  action: RunAction
  onCopy: () => void
}

export function GunsmithResult({ run, stale, diagnosis, traderLevels, onRelax, viewMode, onViewModeChange, action, onCopy }: GunsmithResultProps) {
  const { t } = useTranslation()
  const { failure } = run
  const { response: result, task } = run.result ?? {}
  if (!result) {
    return (
      <>
        {failure && failure.kind !== 'cancelled' && <FailureCard failure={failure} />}
        <EmptyState icon={<GunsmithIcon />} description={t('gunsmith.ready_description')} />
      </>
    )
  }
  const hasBuild = authorityOf(result).hasBuild && result.final_stats !== undefined
  return (
    <>
      {failure && failure.kind !== 'cancelled' && <FailureCard failure={failure} />}
      <ResultStatusCard
        result={result}
        action={action}
        stale={stale}
        noBuildText={diagnosis?.relaxations.length ? t('gunsmith.cannot_buy') : t('gunsmith.no_build')}
      />
      {diagnosis && <InfeasibleHelp diagnosis={diagnosis} traderLevels={traderLevels} onRelax={onRelax} />}
      {hasBuild && result.final_stats && (
        <>
          <BuildSummary
            base={result.selected_preset}
            ergonomics={result.final_stats.ergonomics}
            recoilVertical={result.final_stats.recoil_vertical}
            recoilHorizontal={result.final_stats.recoil_horizontal}
            weight={result.final_stats.total_weight}
            price={result.final_stats.total_price}
            moa={result.final_stats.moa}
            trueErgoDelta={result.final_stats.true_ergo_delta}
            overswingPct={result.final_stats.overswing_pct}
          />
          <BuildView result={result} viewMode={viewMode} onViewModeChange={onViewModeChange} onCopy={onCopy} weaponId={task?.weapon_id} />
        </>
      )}
    </>
  )
}
