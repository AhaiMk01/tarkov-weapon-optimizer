import type { CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Typography, theme } from 'antd'
import { CloseOutlined, SettingOutlined } from '@ant-design/icons'
import type { ExplorePoint, ItemDetail } from '../../api/client'
import { ApproximateTag } from '../common/ResultStatus'
import { supplyOf } from '../common/manifest'
import { pointFiguresOf } from './exploreBuild'

const { Text } = Typography

function PartRow({ icon, name, note, price }: { icon?: string; name: string; note?: string; price: string }) {
  const { token } = theme.useToken()
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, fontSize: 11, padding: '2px 0' }}>
      <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }} title={name}>
        <span
          style={{
            width: 22,
            height: 22,
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
            background: token.colorFillQuaternary,
            borderRadius: 2,
          }}
        >
          {icon
            ? <img src={icon} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
            : <SettingOutlined style={{ fontSize: 11, color: token.colorTextQuaternary }} />}
        </span>
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
        {note !== undefined && <Text type="secondary" style={{ flexShrink: 0, fontSize: 11 }}>({note})</Text>}
      </span>
      <Text type="secondary" style={{ flexShrink: 0, fontSize: 11 }}>{price}</Text>
    </div>
  )
}

interface PinnedPointProps {
  point: ExplorePoint
  floating?: Pick<CSSProperties, 'left' | 'top' | 'width' | 'maxHeight'>
  onClose: () => void
  onViewBuild: () => void
  onOpenInOptimize: () => void
}

export function PinnedPoint({ point, floating, onClose, onViewBuild, onOpenInOptimize }: PinnedPointProps) {
  const { t } = useTranslation()
  const { token } = theme.useToken()
  const base = point.selected_preset
  const colorOf = { ted: token.colorPrimary, ergo: token.colorPrimary, recoil: token.colorSuccess, price: token.colorWarning }
  const priceOf = (item: ItemDetail) => {
    if (item.price > 0) return `₽${item.price.toLocaleString()}`
    const supply = supplyOf(item)
    return supply === 'preset' ? t('ui.acq_preset') : supply === 'owned' ? t('ui.acq_owned') : t('ui.acq_lot')
  }
  return (
    <div
      role="group"
      aria-label={point.weapon_name ?? t('explore.build_detail')}
      onClick={e => e.stopPropagation()}
      style={{
        display: 'flex',
        flexDirection: 'column',
        background: token.colorBgElevated,
        border: `1px solid ${token.colorBorderSecondary}`,
        borderRadius: token.borderRadius,
        ...(floating && { ...floating, position: 'absolute', zIndex: 10, boxShadow: token.boxShadowSecondary }),
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '8px 8px 4px' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 600, lineHeight: 1.3 }}>{point.weapon_name ?? t('explore.build_detail')}</div>
          <div style={{ fontSize: 12, marginTop: 2 }}>
            {pointFiguresOf(point, t).map(({ kind, text }, i) => (
              <span key={kind}>{i > 0 && ' · '}<Text style={{ color: colorOf[kind], fontSize: 12, whiteSpace: 'nowrap' }}>{text}</Text></span>
            ))}
          </div>
          <div style={{ marginTop: 4, display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            <ApproximateTag result={point} style={{ fontSize: 11 }} />
          </div>
        </div>
        <Button size="small" type="text" icon={<CloseOutlined />} aria-label={t('ui.close')} onClick={onClose} />
      </div>

      <div style={{ overflowY: 'auto', padding: '0 8px', flex: '1 1 auto', minHeight: 0 }}>
        {base && (
          <PartRow
            icon={base.icon}
            name={base.name}
            note={t('ui.shopping_base')}
            price={base.acquisition.source === 'owned' ? t('ui.acq_owned') : `₽${base.price.toLocaleString()}`}
          />
        )}
        {point.selected_items.map(item => <PartRow key={item.instanceId} icon={item.icon} name={item.name} price={priceOf(item)} />)}
      </div>

      <div style={{ padding: 8, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <Button size="small" style={{ flex: '1 1 auto' }} onClick={onViewBuild}>{t('explore.view_build', { count: point.selected_items.length })}</Button>
        <Button size="small" style={{ flex: '1 1 auto' }} onClick={onOpenInOptimize}>{t('explore.open_in_optimize')}</Button>
      </div>
    </div>
  )
}
