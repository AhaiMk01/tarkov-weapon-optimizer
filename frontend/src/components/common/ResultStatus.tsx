import { cloneElement } from 'react'
import type { CSSProperties, ReactElement } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Space, Tag, Tooltip, Typography, theme, type TagProps } from 'antd'
import {
  CheckCircleFilled, CheckCircleOutlined, CloseCircleOutlined, ExclamationCircleOutlined, InfoCircleOutlined, StopOutlined,
} from '@ant-design/icons'
import type { OptimizeResponse } from '../../api/client'
import { authorityOf, bannerOf, qualifierKey, resultViewOf, shownReason } from './resultView'
import type { AuthorityInput, Qualifier, ReasonView, ResultView, Tone } from './resultView'
import type { Failure } from './failureView'
import type { RunAction } from './RunButton'
import { FactGrid, StatusCard } from './StatusCard'
import { boundsFactsOf, metaFactsOf, solverFactsOf } from './statusFacts'

const { Text } = Typography

const TONE_ICON: Record<Tone, ReactElement<{ style?: CSSProperties }>> = {
  success: <CheckCircleOutlined />,
  info: <InfoCircleOutlined />,
  warning: <ExclamationCircleOutlined />,
  error: <CloseCircleOutlined />,
}

/** One localized line for a reason: the public reasons by their own key, anything else exactly as it came, in a neutral style. */
export function ReasonText({ reason }: { reason: ReasonView | null }) {
  const { t } = useTranslation()
  if (reason === null) return null
  if (reason.key === null) return <Text type="secondary" style={{ margin: 0 }}>{reason.text}</Text>
  return (
    <Text type="secondary" style={{ margin: 0 }} title={reason.text}>
      {t(reason.key)}
      {reason.adviceKey !== null && <> {t(reason.adviceKey)}</>}
    </Text>
  )
}

/** A neutral tag whose icon carries the status. */
export function StatusTag({ tone, style, ...props }: Omit<TagProps, 'color' | 'icon'> & { tone: Tone }) {
  const { token } = theme.useToken()
  const color = { success: token.colorSuccess, info: token.colorInfo, warning: token.colorWarning, error: token.colorError }[tone]
  return <Tag {...props} icon={cloneElement(TONE_ICON[tone], { style: { color } })} style={{ margin: 0, ...style }} />
}

/** The model caveats of a result: the Fast count model, the provisional MOA model. (Details only.) */
function QualifierTags({ qualifiers, style }: { qualifiers: readonly Qualifier[]; style?: CSSProperties }) {
  const { t } = useTranslation()
  return (
    <>
      {qualifiers.map(q => (
        <Tooltip key={q} title={t(`${qualifierKey(q)}_tooltip`)}>
          <StatusTag tone="warning" style={style}>{t(qualifierKey(q))}</StatusTag>
        </Tooltip>
      ))}
    </>
  )
}

/**
 * The quiet note of a Fast result that installed at most one copy of each part (Allow repeated parts off, the Fast default). Details only: the plain
 * result says nothing about it.
 */
function OneCopyTag({ style }: { style?: CSSProperties }) {
  const { t } = useTranslation()
  return (
    <Tooltip title={t('results.one_copy_per_part_tooltip')}>
      <Tag style={{ margin: 0, ...style }}>{t('results.one_copy_per_part')}</Tag>
    </Tooltip>
  )
}

export function ModelNotes({ qualifiers, singleCopy }: { qualifiers: readonly Qualifier[]; singleCopy: boolean }) {
  if (qualifiers.length === 0 && !singleCopy) return null
  return (
    <Space size={8} wrap>
      <QualifierTags qualifiers={qualifiers} />
      {singleCopy && <OneCopyTag />}
    </Space>
  )
}

/**
 * The only mark a build in a list carries by default: a quiet "Approximate" tag, and only when the build is not a proved optimum. A proved build
 * carries nothing; the full authority and model wording is in the build's own Details.
 */
export function ApproximateTag({ result, style }: { result: AuthorityInput; style?: CSSProperties }) {
  const { t } = useTranslation()
  const authority = authorityOf(result)
  if (authority.level === 'certified_optimal') return null
  return (
    <Tooltip title={t(authority.detailKey)}>
      <Tag style={{ margin: 0, ...style }}>{t('results.authority_approximate_optimal_short')}</Tag>
    </Tooltip>
  )
}

/** The Cancel button of a running request: it asks the worker to stop and says it was heard until the request settles. */
export function CancelButton({ onCancel, cancelling = false, size }: { onCancel: () => void; cancelling?: boolean; size?: 'small' | 'middle' | 'large' }) {
  const { t } = useTranslation()
  return (
    <Button danger size={size} icon={<StopOutlined />} disabled={cancelling} onClick={onCancel}>
      {cancelling ? t('ui.cancelling') : t('ui.cancel_btn')}
    </Button>
  )
}

export function ResultDetails({ view }: { view: ResultView }) {
  const { t } = useTranslation()
  const { authority } = view
  return (
    <>
      <Text type="secondary">{t(authority.detailKey)}</Text>
      <ModelNotes qualifiers={authority.qualifiers} singleCopy={view.singleCopy} />
      <ReasonText reason={shownReason(view.reason, authority.hasBuild)} />
      <FactGrid facts={[...solverFactsOf(view.meta, t), ...boundsFactsOf(view.bounds, t)]} />
    </>
  )
}

interface ResultStatusCardProps {
  result: OptimizeResponse
  stale: boolean
  /** What a request with no build says instead of the general sentence. */
  noBuildText?: string
  action: RunAction
}

export function ResultStatusCard({ result, stale, noBuildText, action }: ResultStatusCardProps) {
  const { t } = useTranslation()
  const view = resultViewOf(result)
  const banner = bannerOf(view, { stale, running: action.running })
  const headline = !stale && view.headline.id === 'infeasible' && noBuildText !== undefined ? noBuildText : t(banner.key)
  return (
    <StatusCard
      tone={banner.tone}
      icon={view.cancelled && !stale ? <StopOutlined /> : banner.kind === 'badge' ? <CheckCircleFilled /> : undefined}
      headline={headline}
      facts={[banner.noteKey && t(banner.noteKey), ...(banner.showsMeta ? metaFactsOf(view.meta) : [])]}
      action={{ ...action, label: banner.retry ? t('error.retry') : action.label }}
      details={<ResultDetails view={view} />}
    />
  )
}

export function PointStatusCard({ result }: { result: OptimizeResponse }) {
  const { t } = useTranslation()
  const view = resultViewOf(result)
  return <StatusCard tone={view.authority.tone} headline={t(view.authority.titleKey)} facts={metaFactsOf(view.meta)} details={<ResultDetails view={view} />} />
}

export function FailureCard({ failure }: { failure: Exclude<Failure, { kind: 'cancelled' }> }) {
  const { t } = useTranslation()
  const solver = failure.kind === 'solver' ? failure : null
  return (
    <StatusCard
      tone="error"
      headline={t('notice.error')}
      details={
        <>
          <Text strong>{t(solver ? 'failure.solver_error' : 'failure.unexpected')}</Text>
          <Text type="secondary">{failure.message}</Text>
          {solver?.corrupted && <Text type="secondary">{t('failure.engine_reset')}</Text>}
          {solver?.completion && (
            <Text type="secondary">
              {t(solver.completion.witness ? 'failure.retained_build_yes' : 'failure.retained_build_no', { nodes: solver.completion.nodes })}
            </Text>
          )}
          {solver?.bounds && <FactGrid facts={boundsFactsOf(solver.bounds, t)} />}
        </>
      }
    />
  )
}
