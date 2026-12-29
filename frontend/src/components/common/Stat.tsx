import type { CSSProperties } from 'react'
import { Typography, theme } from 'antd'
import { useTranslation } from 'react-i18next'
import type { ItemDetail } from '../../api/client'
import { statView, type StatKind } from './statFormat'

const { Text } = Typography

/** One number of a build or a part. It takes the text size around it; `statFormat.ts` says how each kind reads. */
export function Stat({ kind, value }: { kind: StatKind; value: number }) {
  const { t } = useTranslation()
  const { token } = theme.useToken()
  const { text, tone } = statView(kind, value, t)
  const color = { secondary: token.colorTextSecondary, success: token.colorSuccess, error: token.colorError }
  return (
    <span style={{ color: tone && color[tone], fontWeight: kind === 'price' ? 600 : undefined, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
      {text}
    </span>
  )
}

/**
 * What one installed occurrence costs (ADR 0013 section 4A): the preset's own stock and an owned copy cost nothing and say so; a paid lot is
 * charged on its first unit and the other units of the lot ride on it at 0, which is labelled too, so no free-looking row is left unexplained.
 */
export function PartPrice({ item, style }: { item: Pick<ItemDetail, 'price' | 'acquisition'>; style?: CSSProperties }) {
  const { t } = useTranslation()
  const source = item.acquisition?.source
  const free = source === 'offer' ? item.price === 0 && 'lot' : source
  if (!free) return <span style={style}><Stat kind="price" value={item.price} /></span>
  return (
    <span title={t(`ui.acq_${free}_tooltip`)} style={style}>
      <Stat kind="price" value={0} /> <Text type="secondary">({t(`ui.acq_${free}`)})</Text>
    </span>
  )
}
