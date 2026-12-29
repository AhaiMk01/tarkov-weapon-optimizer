import { useTranslation } from 'react-i18next'
import { Space, Table, Tooltip, Typography } from 'antd'
import { LoadingIcon } from '../icons'
import type { ExploreResponse } from '../../api/client'
import { ModelNotes, ReasonText, StatusTag } from '../common/ResultStatus'
import { RichTip } from '../common/RichTip'
import type { RunAction } from '../common/RunButton'
import { FactGrid, StatusCard } from '../common/StatusCard'
import { engineLabel, metaFactsOf, solverFactsOf } from '../common/statusFacts'
import { reasonViewOf, shownReason } from '../common/resultView'
import { CURVE_TONE, authorityCounts, cancelReasonOf, coverageOf, curveMeaningKey, curveStatusKey, exploreLineOf, exploreMetaOf, runQualifiers, runSingleCopy, settledResponseOf, summarizeRuns, weaponsByEngine } from './exploreView'
import type { CurveStatus, ExploreWeaponRun, UnresolvedTarget } from './exploreView'

const { Text } = Typography

/** The coverage status of one weapon's sweep, with what it means: discrete schedule coverage, never continuous Pareto optimality. (Details only.) */
export function CurveTag({ status }: { status: CurveStatus }) {
  const { t } = useTranslation()
  return (
    <Tooltip title={<RichTip>{t(curveMeaningKey(status))}</RichTip>}>
      <StatusTag tone={CURVE_TONE[status]}>{t(curveStatusKey(status))}</StatusTag>
    </Tooltip>
  )
}

/** The counts of witnessed (V), certified-empty (I), unresolved (U) and failed (E) targets of a response, as one line. (Details only.) */
export function CoverageCounts({ response }: { response: Pick<ExploreResponse, 'step_outcomes' | 'sweep_schedule'> }) {
  const { t } = useTranslation()
  const { counts, total } = coverageOf(response)
  return <Text type="secondary">{t('explore.coverage_counts', { v: counts.V, i: counts.I, u: counts.U, e: counts.E, total })}</Text>
}

/**
 * Per-target coverage of one sweep: its coverage status, the counts, and every unresolved or failed target with its reason. A reason of the closed
 * set is localized; the diagnostic of a failed (E) step is shown as it came, in a neutral style. (Details only.)
 */
export function CoverageDetails({ response, fallbackReason }: { response: ExploreResponse; fallbackReason?: string }) {
  const { t } = useTranslation()
  const coverage = coverageOf(response, fallbackReason)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <Space size={8} wrap>
        <CurveTag status={response.curve_status} />
        <CoverageCounts response={response} />
      </Space>
      <Text type="secondary" style={{ fontSize: 12 }}>{t(curveMeaningKey(response.curve_status))}</Text>
      {/* Nothing to list when every target is resolved: the curve status sentence above already says so (a sweep still running has its own status). */}
      {coverage.unresolved.length === 0 ? null : (
        <Table<UnresolvedTarget>
          size="small"
          pagination={false}
          rowKey="targetIndex"
          dataSource={coverage.unresolved}
          columns={[
            { title: t('explore.target'), dataIndex: 'targetIndex', width: 70, render: (i: number) => i + 1 },
            { title: t('explore.target_value'), dataIndex: 'targetValue', width: 110, align: 'right', render: (v: number | null) => <span style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{v !== null && Number.isFinite(v) ? v.toLocaleString(undefined, { maximumFractionDigits: 2 }) : '—'}</span> },
            {
              title: t('explore.target_outcome'),
              dataIndex: 'outcome',
              width: 120,
              render: (o: 'U' | 'E') => <StatusTag tone={o === 'E' ? 'error' : 'warning'}>{o === 'E' ? t('explore.outcome_failed') : t('explore.outcome_unresolved')}</StatusTag>,
            },
            {
              title: t('explore.target_reason'),
              dataIndex: 'reason',
              render: (_: unknown, row: UnresolvedTarget) => (row.reason === null ? <Text type="secondary">{t('explore.reason_not_launched')}</Text> : <ReasonText reason={row.reason} />),
            },
          ]}
        />
      )}
    </div>
  )
}

/** Everything the plain default line of the sweep(s) leaves out: coverage status, counts and table, authority counts, model notes, reasons, error text, time and mode. */
function ExploreDetails({ runs, runTotal, solveTimeMs }: Pick<ExploreStatusCardProps, 'runs' | 'runTotal' | 'solveTimeMs'>) {
  const { t } = useTranslation()
  const summary = summarizeRuns(runs, runTotal)
  const single = runTotal <= 1
  const first = runs[0]
  const settled = single && first !== undefined ? settledResponseOf(first) : null
  const points = runs.flatMap(r => r.response?.points ?? [])
  const counts = authorityCounts(points)
  const reason = single && first?.response?.reason !== undefined ? reasonViewOf(first.response.reason) : null
  const failures = runs.filter(r => r.error !== undefined)
  return (
    <>
      {settled !== null && first !== undefined && <CoverageDetails response={settled} fallbackReason={cancelReasonOf(first)} />}
      {!single && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <Text type="secondary">{t('explore.compare_status_v2', { complete: summary.byCurve.complete, total: runTotal })}</Text>
          <Text type="secondary">
            {t('explore.compare_breakdown', {
              partial: summary.byCurve.partial, infeasible: summary.byCurve.infeasible, invalid: summary.byCurve.invalid,
              failed: summary.failed, cancelled: summary.cancelled,
            })}
          </Text>
        </div>
      )}
      <ModelNotes qualifiers={runQualifiers(runs)} singleCopy={runSingleCopy(runs)} />
      {points.length > 0 && (
        <Text type="secondary">
          {t('explore.points_authority', { proved: counts.certified_optimal, approximate: counts.approximate_optimal, feasible: counts.feasible })}
        </Text>
      )}
      <ReasonText reason={shownReason(reason, points.length > 0)} />
      {failures.map(r => (
        <Text key={r.weaponId} type="secondary">{single ? r.error : `${r.weaponName}: ${r.error}`}</Text>
      ))}
      <FactGrid
        facts={[
          ...solverFactsOf(exploreMetaOf(runs, solveTimeMs), t),
          ...weaponsByEngine(runs).map(({ engine, weapons }) => ({ label: engineLabel([engine]), value: weapons.join(', ') })),
        ]}
      />
    </>
  )
}

interface ExploreStatusCardProps {
  runs: readonly ExploreWeaponRun[]
  /** Weapons requested for the run (the denominator of the weapon counts). */
  runTotal: number
  solveTimeMs?: number
  weaponProgress: string | null
  action: RunAction
}

export function ExploreStatusCard({ runs, runTotal, solveTimeMs, weaponProgress, action }: ExploreStatusCardProps) {
  const { t } = useTranslation()
  const { running } = action
  const betweenWeapons = running && runs.every(r => r.phase !== 'running')
  const line = betweenWeapons ? null : exploreLineOf(runs, runTotal)
  const text = line && t(line.key, line.params)
  const points = runs.reduce((sum, r) => sum + (r.response?.points.length ?? 0), 0)
  const settledFacts = runs.some(r => r.stale)
    ? [t('explore.settings_changed_hint')]
    : [points > 0 && `${t('explore.frontier_points')}: ${points}`, ...metaFactsOf(exploreMetaOf(runs, solveTimeMs))]
  return (
    <StatusCard
      tone={line?.tone ?? (running ? 'info' : 'success')}
      icon={running ? <LoadingIcon /> : undefined}
      headline={weaponProgress ?? text ?? t(running ? 'explore.running' : 'toast.explore_success')}
      facts={running ? [weaponProgress && text] : settledFacts}
      action={action}
      details={<ExploreDetails runs={runs} runTotal={runTotal} solveTimeMs={solveTimeMs} />}
    />
  )
}
