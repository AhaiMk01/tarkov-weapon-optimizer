import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { theme } from 'antd'
import { HelpTip } from './HelpTip'
import { Stat } from './Stat'
import { statView, type StatKind } from './statFormat'

interface BuildSummaryProps {
  ergonomics: number
  recoilVertical: number
  recoilHorizontal: number
  weight: number
  price: number
  moa?: number
  trueErgoDelta?: number
  /** Aim-in kick strength, 0-100. Shown only while the build overswings. */
  overswingPct?: number
}

export function BuildSummary({ ergonomics, recoilVertical, recoilHorizontal, weight, price, moa, trueErgoDelta, overswingPct }: BuildSummaryProps) {
  const { t } = useTranslation()
  const { token } = theme.useToken()
  const cell = (label: ReactNode, kind: StatKind, value: number, note?: ReactNode) => (
    <div className="kpi-cell">
      <dt>{label}</dt>
      <dd className="kpi-value">{statView(kind, value, t).text}</dd>
      {note}
    </div>
  )
  const ted = trueErgoDelta != null && (
    <>
      <dd style={{ fontSize: 12 }}>
        {/* TED is nonnegative exactly when the model predicts no overswing. */}
        <span style={{ color: token.colorTextSecondary }}>{trueErgoDelta >= 0 ? t('ui.ted_label_ok') : t('ui.ted_label_over')}</span> <Stat kind="ted" value={trueErgoDelta} />
      </dd>
      {trueErgoDelta < 0 && overswingPct != null && (
        <dd style={{ fontSize: 12, color: token.colorError }}>{t('ui.overswing_severity', { pct: Math.round(overswingPct) })}</dd>
      )}
    </>
  )

  return (
    <div className="band-raised" style={{ borderBottom: `1px solid ${token.colorBorderSecondary}` }}>
      <dl className="kpi-strip">
        {cell(t('ui.total_cost'), 'price', price)}
        {cell(t('sidebar.ergonomics'), 'ergo', Math.min(100, Math.max(0, ergonomics)), ted)}
        {cell(t('sidebar.recoil_v'), 'recoil', recoilVertical)}
        {cell(t('sidebar.recoil_h'), 'recoil', recoilHorizontal)}
        {cell(t('ui.weight_label'), 'weight', weight)}
        {moa != null && moa > 0 && cell(
          <>
            {/* The displayed MOA is the provisional model's value (ADR 0006), not a measured in-game figure: the label is plain, the caveat is in the info tooltip. */}
            {t('ui.moa_label')} <HelpTip icon="info" tone="tertiary" heading={t('ui.moa_label')} title={t('ui.moa_provisional_tooltip')} />
          </>,
          'moa',
          moa,
        )}
      </dl>
    </div>
  )
}
