import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert, Space, Table, Tooltip, Typography } from 'antd'
import { CheckCircleOutlined, CloseCircleOutlined, ExclamationCircleOutlined, InfoCircleOutlined, LoadingOutlined } from '@ant-design/icons'
import type { ExploreResponse } from '../../api/client'
import { DetailsPanel, MetaText, OneCopyTag, QualifierTags, ReasonText, StatusTag } from '../common/ResultStatus'
import { RunButton, type RunAction } from '../common/RunButton'
import { reasonViewOf, shownReason } from '../common/resultView'
import type { Tone } from '../common/resultView'
import { CURVE_TONE, authorityCounts, cancelReasonOf, coverageOf, curveMeaningKey, curveStatusKey, exploreLineOf, exploreMetaOf, runQualifiers, runSingleCopy, settledResponseOf, summarizeRuns } from './exploreView'
import type { CurveStatus, ExploreWeaponRun, UnresolvedTarget } from './exploreView'

const { Text } = Typography

const TONE_ICON: Record<Tone, ReactNode> = {
  success: <CheckCircleOutlined />,
  info: <InfoCircleOutlined />,
  warning: <ExclamationCircleOutlined />,
  error: <CloseCircleOutlined />,
}

/** The coverage status of one weapon's sweep, with what it means: discrete schedule coverage, never continuous Pareto optimality. (Details only.) */
export function CurveTag({ status }: { status: CurveStatus }) {
  const { t } = useTranslation()
  return (
    <Tooltip title={t(curveMeaningKey(status))}>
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
function ExploreDetails({ runs, runTotal, solveTimeMs }: Pick<ExploreStatusAlertProps, 'runs' | 'runTotal' | 'solveTimeMs'>) {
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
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
      <Space size={8} wrap>
        <QualifierTags qualifiers={runQualifiers(runs)} />
        {runSingleCopy(runs) && <OneCopyTag />}
      </Space>
      {points.length > 0 && (
        <Text type="secondary">
          {t('explore.points_authority', { proved: counts.certified_optimal, approximate: counts.approximate_optimal, feasible: counts.feasible })}
        </Text>
      )}
      <ReasonText reason={shownReason(reason, points.length > 0)} />
      {failures.map(r => (
        <Text key={r.weaponId} type="secondary">{single ? r.error : `${r.weaponName}: ${r.error}`}</Text>
      ))}
      <MetaText meta={exploreMetaOf(runs, solveTimeMs)} />
    </div>
  )
}

interface ExploreStatusAlertProps {
  runs: readonly ExploreWeaponRun[]
  /** Weapons requested for the run (the denominator of the weapon counts). */
  runTotal: number
  solveTimeMs?: number
  weaponProgress: string | null
  action: RunAction
}

/**
 * The status of the sweep(s), plain by default: the chart and its points are the result, and this banner says ONE plain line only when the sweep is
 * not complete (running "Computing... n of m", partial, no builds, cancelled, failed). The coverage status, counts and table, the authority of the
 * points, the model notes, the time and mode are in the collapsed Details.
 */
export function ExploreStatusAlert({ runs, runTotal, solveTimeMs, weaponProgress, action }: ExploreStatusAlertProps) {
  const { t } = useTranslation()
  const betweenWeapons = action.running && runs.every(r => r.phase !== 'running')
  const line = betweenWeapons ? null : exploreLineOf(runs, runTotal)
  const text = [weaponProgress, line && t(line.key, line.params)].filter(Boolean).join(' · ')
  const tone: Tone = line?.tone ?? (action.running ? 'info' : 'success')

  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      <Alert
        type={tone}
        showIcon
        icon={action.running ? <LoadingOutlined /> : TONE_ICON[tone]}
        title={
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, width: '100%' }}>
            <RunButton {...action} />
            {text !== '' && <Text>{text}</Text>}
          </div>
        }
      />
      <DetailsPanel>
        <ExploreDetails runs={runs} runTotal={runTotal} solveTimeMs={solveTimeMs} />
      </DetailsPanel>
    </div>
  )
}
