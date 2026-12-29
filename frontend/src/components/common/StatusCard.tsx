import { cloneElement, useId, useState } from 'react'
import type { CSSProperties, ReactElement, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Typography, theme } from 'antd'
import { CheckCircleFilled, CloseCircleFilled, DownOutlined, ExclamationCircleFilled, InfoCircleFilled } from '@ant-design/icons'
import { RunButton, type RunAction } from './RunButton'
import type { Tone } from './resultView'
import type { Fact } from './statusFacts'

const { Text } = Typography

const DETAILS_STORAGE_KEY = 'tarkovOptimizer.detailsOpen'

/** Storage can be blocked: the choice then lasts until the card is gone. */
const readDetailsOpen = (): boolean => {
  try { return window.sessionStorage.getItem(DETAILS_STORAGE_KEY) === '1' } catch { return false }
}
const writeDetailsOpen = (open: boolean): void => {
  try { window.sessionStorage.setItem(DETAILS_STORAGE_KEY, open ? '1' : '0') } catch { /* storage unavailable */ }
}

export type StatusIcon = ReactElement<{ style?: CSSProperties }>

const TONE_ICON: Record<Tone, StatusIcon> = {
  success: <CheckCircleFilled />,
  info: <InfoCircleFilled />,
  warning: <ExclamationCircleFilled />,
  error: <CloseCircleFilled />,
}

interface StatusCardProps {
  tone: Tone
  icon?: StatusIcon
  headline: string
  facts?: readonly (string | null | undefined | false)[]
  action?: RunAction
  details?: ReactNode
}

export function StatusCard({ tone, icon, headline, facts = [], action, details }: StatusCardProps) {
  const { t } = useTranslation()
  const { token } = theme.useToken()
  const [open, setOpen] = useState(readDetailsOpen)
  const drawerId = useId()
  const failed = tone === 'error'
  const color = { success: token.colorSuccess, info: token.colorPrimary, warning: token.colorWarning, error: token.colorError }[tone]
  const border = `1px solid ${failed ? token.colorErrorBorder : token.colorBorderSecondary}`
  const subtitle = facts.filter(Boolean).join(' · ')
  const toggle = () => {
    setOpen(!open)
    writeDetailsOpen(!open)
  }
  return (
    <section style={{ overflow: 'hidden', border, borderRadius: token.borderRadiusLG, background: failed ? token.colorErrorBg : token.colorBgContainer }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 12px', padding: '10px 14px' }}>
        <div role={failed ? 'alert' : 'status'} style={{ flex: '1 1 200px', minWidth: 0, display: 'flex', alignItems: 'baseline', gap: 10 }}>
          {cloneElement(icon ?? TONE_ICON[tone], { style: { color, fontSize: 16, position: 'relative', top: 2 } })}
          <div style={{ minWidth: 0, display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '0 10px' }}>
            <Text strong>{headline}</Text>
            {subtitle !== '' && <Text type="secondary" style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>{subtitle}</Text>}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginInlineStart: 'auto' }}>
          {details && (
            <Button type="text" size="small" iconPlacement="end" icon={<DownOutlined rotate={open ? 180 : 0} />} aria-expanded={open} aria-controls={drawerId} style={{ color: token.colorTextSecondary }} onClick={toggle}>
              {t('results.details')}
            </Button>
          )}
          {action && <RunButton {...action} />}
        </div>
      </div>
      {details && (
        <div id={drawerId} className="status-drawer" data-open={open} inert={!open}>
          <div style={{ minHeight: 0, overflow: 'hidden' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '10px 14px', borderTop: border, background: token.colorFillQuaternary }}>
              {details}
            </div>
          </div>
        </div>
      )}
    </section>
  )
}

export function FactGrid({ facts }: { facts: readonly Fact[] }) {
  const { token } = theme.useToken()
  if (facts.length === 0) return null
  return (
    <dl className="status-facts">
      {facts.map(({ label, value }) => (
        <div key={label} style={{ minWidth: 0 }}>
          <dt style={{ fontSize: 11, color: token.colorTextSecondary }}>{label}</dt>
          <dd style={{ margin: 0, fontSize: 12, fontFamily: token.fontFamilyCode, fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}>{value}</dd>
        </div>
      ))}
    </dl>
  )
}
