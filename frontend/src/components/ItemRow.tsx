import { cloneElement, type CSSProperties } from 'react'
import { BanIcon, BarterIcon, LockIcon, NutIcon, UnlockIcon } from './icons'
import { iconToast } from './icons/toneIcon'
import { Typography, theme, App, Tooltip, Button, Grid, Tag, type GlobalToken } from 'antd'
import { useTranslation } from 'react-i18next'
import type { ItemDetail } from '../api/client'
import { PartPrice, Stat } from './common/Stat'
import { formatPrice, type StatKind } from './common/statFormat'
import { spotlightAmber } from '../theme/themes'
import { CopyName } from './common/CopyName'
import { PartIcon } from './common/PartIcon'
import { isShownTedDelta } from '../solver/trueErgo'
import { FocusTooltip } from './common/FocusTooltip'
import { RichTip } from './common/RichTip'
import { formatSeller } from './common/shoppingList'

const { Text } = Typography
const { useToken } = theme


const base = import.meta.env.BASE_URL || '/'
const traderIcons: Record<string, { icon: string; name: string }> = {
  'prapor': { icon: base + 'traders/prapor.webp', name: 'Prapor' },
  'therapist': { icon: base + 'traders/therapist.webp', name: 'Therapist' },
  'fence': { icon: base + 'traders/fence.webp', name: 'Fence' },
  'skier': { icon: base + 'traders/skier.webp', name: 'Skier' },
  'peacekeeper': { icon: base + 'traders/peacekeeper.webp', name: 'Peacekeeper' },
  'mechanic': { icon: base + 'traders/mechanic.webp', name: 'Mechanic' },
  'ragman': { icon: base + 'traders/ragman.webp', name: 'Ragman' },
  'jaeger': { icon: base + 'traders/jaeger.webp', name: 'Jaeger' },
  'lightkeeper': { icon: base + 'traders/lightkeeper.webp', name: 'Lightkeeper' },
  'ref': { icon: base + 'traders/ref.webp', name: 'Ref' },
  'fleamarket': { icon: base + 'traders/flea-market-portrait.png', name: 'Flea Market' },
}

export type BarterReq = { name: string; count: number; unit_price: number; icon?: string }

function BarterTooltip({ requirements, name, children }: { requirements?: BarterReq[]; name: string; children: React.ReactElement }) {
  // Hooks must run before any early return — an instance that first renders
  // without requirements and later with them would otherwise change its hook
  // count and throw (e.g. toggling barters on and re-solving).
  const { t } = useTranslation()
  if (!requirements?.length) return children
  const total = requirements.reduce((s, r) => s + r.count * r.unit_price, 0)
  const content = (
    <RichTip heading={t('ui.barter_req_label')}>
      <div className="barter-tip">
        {requirements.map((r, i) => (
          <div key={i} className="barter-tip-row">
            {r.icon && <PartIcon src={r.icon} size={32} />}
            <span className="barter-tip-name">
              {r.count}× {r.name}
              {r.count > 1 && <small>{formatPrice(r.unit_price)} × {r.count}</small>}
            </span>
            <span>{formatPrice(r.count * r.unit_price)}</span>
          </div>
        ))}
        <div className="barter-tip-row barter-tip-total"><span>{t('ui.total_label')}</span><span>{formatPrice(total)}</span></div>
      </div>
    </RichTip>
  )
  return (
    <FocusTooltip title={content}>
      {cloneElement(children, { tabIndex: 0, 'aria-label': `${name}: ${t('ui.barter_details')}` } as object)}
    </FocusTooltip>
  )
}

export function TraderIcon({ source, traderLevel, compact, barterRequirements, size = 64 }: { source: string | undefined; traderLevel?: number; compact?: boolean; barterRequirements?: BarterReq[]; size?: number }) {
  const { t } = useTranslation()
  const { token } = theme.useToken()
  if (!source) return <Text type="secondary" style={compact ? { whiteSpace: 'nowrap' } : undefined}>—</Text>
  if (source === 'not_purchasable') {
    const label = compact ? t('ui.unlisted_label') : t('ui.not_on_market_label')
    return (
      <Text
        type="secondary"
        style={compact ? { whiteSpace: 'nowrap' } : undefined}
        title={t('ui.not_purchasable_tooltip')}
      >
        {label}
      </Text>
    )
  }
  const isBarter = source.startsWith('barter:')
  const sellerName = isBarter ? source.slice('barter:'.length) : source
  const key = sellerName.toLowerCase().replace(/\s+/g, '')
  const trader = traderIcons[key]
  const name = key === 'fleamarket' ? t('sidebar.flea_market_access') : t(`trader.${key}`, { defaultValue: trader?.name ?? sellerName })
  const label = formatSeller(name, traderLevel, isBarter ? t('ui.barter_badge_long') : null)
  const cursor = barterRequirements?.length ? 'help' : undefined
  if (compact) {
    return (
      <BarterTooltip requirements={barterRequirements} name={label}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, fontSize: 12, color: token.colorTextSecondary, cursor }}>
          <span><span style={{ whiteSpace: 'nowrap' }}>{name}</span>{isBarter && ` (${t('ui.barter_badge_long')})`}</span>
          {traderLevel !== undefined && <span style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>LL{traderLevel}</span>}
        </div>
      </BarterTooltip>
    )
  }
  if (!trader) {
    return <BarterTooltip requirements={barterRequirements} name={label}><Text type="secondary" style={{ fontSize: 12, cursor }}>{label}</Text></BarterTooltip>
  }
  const small = size < 40
  const portrait = <img src={trader.icon} alt="" style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover' }} />
  const barterBadge = isBarter && (
    <span style={{
      position: 'absolute', borderRadius: 3, display: 'flex', background: token.colorBgSpotlight, color: spotlightAmber,
      ...(small ? { bottom: 1, right: 1, padding: 1, fontSize: 9 } : { top: 3, left: 3, padding: 2, fontSize: 11 }),
    }}><BarterIcon /></span>
  )
  if (small) {
    return (
      <BarterTooltip requirements={barterRequirements} name={label}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, cursor }}>
          <div style={{ position: 'relative', flexShrink: 0, width: size, height: size, borderRadius: size > 24 ? 'var(--icon-radius)' : 'var(--icon-radius-small)', overflow: 'hidden' }}>
            {portrait}
            {barterBadge}
          </div>
          <Text style={{ fontSize: 11, lineHeight: 1.2 }}>{label}</Text>
        </div>
      </BarterTooltip>
    )
  }
  return (
    <BarterTooltip requirements={barterRequirements} name={label}>
      <div
        className="trader-tile"
        role="img"
        aria-label={label}
        title={barterRequirements?.length ? undefined : label}
        style={{ '--trader-tile-border': token.colorBorderSecondary, '--trader-tile-active': token.colorPrimary, width: size, height: size, background: token.colorFillQuaternary, cursor } as CSSProperties}
      >
        {portrait}
        {barterBadge}
        {traderLevel !== undefined && <span style={shortNameOverlayStyle(token)}>LL{traderLevel}</span>}
        <span className="trader-tile-name">{name}</span>
      </div>
    </BarterTooltip>
  )
}

const shortNameOverlayStyle = (token: GlobalToken): CSSProperties => ({
  position: 'absolute',
  top: 3,
  right: 3,
  maxWidth: 'calc(100% - 4px)',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  fontSize: 9,
  fontWeight: 600,
  lineHeight: '11px',
  padding: '1px 3px',
  borderRadius: 3,
  background: token.colorBgSpotlight,
  color: token.colorTextLightSolid,
  pointerEvents: 'none',
  letterSpacing: '-0.01em',
})

export function ItemTooltip({ item, children }: { item: ItemDetail; children: React.ReactElement }) {
  const { t } = useTranslation()
  const { token } = theme.useToken()
  const tooltipImg = item.image_large ?? item.icon
  if (!item.capacity && !tooltipImg) return children
  const content = (
    <RichTip>
      {tooltipImg && (
        <div className="media-stage" style={{ position: 'relative', width: 200, height: 140, margin: '0 auto' }}>
          <img src={tooltipImg} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} />
          {item.short_name && <span style={{ ...shortNameOverlayStyle(token), fontSize: 11, lineHeight: '14px', padding: '1px 5px' }}>{item.short_name}</span>}
        </div>
      )}
      {!!item.capacity && <p>{t('ui.capacity_label')}: {item.capacity} {t('ui.rounds_unit')}</p>}
    </RichTip>
  )
  return <Tooltip title={content}>{children}</Tooltip>
}

export function ItemNameCell({ item }: { item: ItemDetail }) {
  return (
    <ItemTooltip item={item}>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, verticalAlign: 'middle' }}>
        {item.icon && <PartIcon src={item.icon} size={32} />}
        <Text strong style={{ fontSize: 13, lineHeight: 1.3 }}>{item.name}</Text>
      </span>
    </ItemTooltip>
  )
}

const nameStyle = { display: 'block', textAlign: 'left', whiteSpace: 'normal', overflowWrap: 'anywhere' } as const

export function ItemStats({ item, style }: { item: ItemDetail; style?: CSSProperties }) {
  const { t } = useTranslation()
  const { token } = theme.useToken()
  const stats: { kind: StatKind; label: string; value: number; tip?: string }[] = []
  if (item.ergonomics !== 0) stats.push({ kind: 'partErgo', label: t('item.ergo'), value: item.ergonomics })
  if (isShownTedDelta(item.ted_delta)) stats.push({ kind: 'partTed', label: t('ui.ted_part_label'), value: item.ted_delta, tip: t('ui.ted_part_tooltip') })
  if (item.recoil_modifier !== 0) stats.push({ kind: 'partRecoil', label: t('item.recoil'), value: item.recoil_modifier })
  if (item.accuracy_modifier) stats.push({ kind: 'partAccuracy', label: t('ui.acc_label'), value: item.accuracy_modifier })
  if (item.sighting_range) stats.push({ kind: 'sightingRange', label: t('ui.sight_label'), value: item.sighting_range })
  if (!stats.length) return null
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', columnGap: 12, rowGap: 2, fontSize: 12, lineHeight: 1.4, ...style }}>
      {stats.map(({ kind, label, value, tip }) => (
        <Tooltip key={kind} title={tip && <RichTip>{tip}</RichTip>}>
          <span style={{ whiteSpace: 'nowrap', cursor: tip ? 'help' : undefined }}>
            <span style={{ color: token.colorTextSecondary }}>{label}</span> <Stat kind={kind} value={value} />
          </span>
        </Tooltip>
      ))}
    </div>
  )
}

interface ItemRowProps {
  item: ItemDetail
  hidePrice?: boolean
  fromPreset?: boolean
  lockedIds?: string[]
  excludedIds?: string[]
  onToggleLock?: (id: string) => void
  onToggleExclude?: (id: string) => void
}

export function ItemRow({ item, hidePrice = false, fromPreset = false, lockedIds, excludedIds, onToggleLock, onToggleExclude }: ItemRowProps) {
  const screens = Grid.useBreakpoint()
  const isMobile = !screens.sm
  const { t } = useTranslation()
  const { token } = useToken()
  const { message } = App.useApp()
  const copyToClipboard = (text: string) => {
    const successMsg = t('toast.copied')
    const failMsg = t('toast.copy_failed')
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(() => {
        message.open(iconToast('success', successMsg))
      }).catch(() => {
        fallbackCopy(text)
      })
    } else {
      fallbackCopy(text)
    }
    function fallbackCopy(txt: string) {
      const textArea = document.createElement('textarea')
      textArea.value = txt
      textArea.style.position = 'fixed'
      textArea.style.left = '-9999px'
      document.body.appendChild(textArea)
      textArea.select()
      try {
        document.execCommand('copy')
        message.open(iconToast('success', successMsg))
      } catch {
        message.open(iconToast('error', failMsg))
      }
      document.body.removeChild(textArea)
    }
  }
  const truncateStyle = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' as const }
  const isLocked = lockedIds?.includes(item.id) ?? false
  const isExcluded = excludedIds?.includes(item.id) ?? false
  const hasActions = !!(onToggleLock || onToggleExclude)
  const presetBadge = fromPreset ? (
    <Tag title={t('ui.acq_preset_tooltip')} style={{ margin: 0, flexShrink: 0 }}>{t('ui.acq_preset')}</Tag>
  ) : null
  const actionBtns = hasActions ? (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 0, flexShrink: 0 }}>
      {onToggleLock && (
        <Tooltip title={isLocked ? t('ui.lock_action_tooltip_remove') : t('ui.lock_action_tooltip_add')}>
          <Button
            type={isLocked ? 'primary' : 'text'}
            size="small"
            icon={isLocked ? <LockIcon /> : <UnlockIcon />}
            onClick={() => onToggleLock(item.id)}
            aria-label={`${isLocked ? t('ui.lock_action_tooltip_remove') : t('ui.lock_action_tooltip_add')}: ${item.name}`}
            aria-pressed={isLocked}
            style={{ padding: '0 4px', ...(isLocked ? {} : { color: token.colorTextSecondary }) }}
          />
        </Tooltip>
      )}
      {onToggleExclude && (
        <Tooltip title={isExcluded ? t('ui.ban_action_tooltip_remove') : t('ui.ban_action_tooltip_add')}>
          <Button
            type={isExcluded ? 'primary' : 'text'}
            danger={isExcluded}
            size="small"
            icon={<BanIcon />}
            onClick={() => onToggleExclude(item.id)}
            aria-label={`${isExcluded ? t('ui.ban_action_tooltip_remove') : t('ui.ban_action_tooltip_add')}: ${item.name}`}
            aria-pressed={isExcluded}
            style={{ padding: '0 4px', ...(isExcluded ? {} : { color: token.colorTextSecondary }) }}
          />
        </Tooltip>
      )}
    </div>
  ) : null

  if (isMobile) {
    return (
      <div style={{ padding: '10px 16px', borderBottom: `1px solid ${token.colorBorderSecondary}`, display: 'flex', gap: 12, background: fromPreset ? token.colorFillAlter : 'transparent', alignItems: 'flex-start' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          <ItemTooltip item={item}>
            <PartIcon src={item.icon} alt={item.name} size={48} fallback={<NutIcon style={{ fontSize: 20, color: token.colorTextQuaternary }} />}>
              {item.short_name && <span style={{ ...shortNameOverlayStyle(token), fontSize: 8, lineHeight: '10px', padding: '1px 2px' }}>{item.short_name}</span>}
            </PartIcon>
          </ItemTooltip>
          {hasActions && (
             <div style={{ display: 'flex', gap: 4, background: token.colorFillAlter, borderRadius: 12, padding: '2px 4px' }}>
                {onToggleLock && (
                  <Button type="text" size="small" icon={isLocked ? <LockIcon /> : <UnlockIcon />} onClick={() => onToggleLock(item.id)} aria-label={`${isLocked ? t('ui.lock_action_tooltip_remove') : t('ui.lock_action_tooltip_add')}: ${item.name}`} aria-pressed={isLocked} style={{ padding: 0, color: isLocked ? token.colorPrimary : token.colorTextSecondary }} />
                )}
                {onToggleExclude && (
                  <Button type="text" size="small" icon={<BanIcon />} onClick={() => onToggleExclude(item.id)} aria-label={`${isExcluded ? t('ui.ban_action_tooltip_remove') : t('ui.ban_action_tooltip_add')}: ${item.name}`} aria-pressed={isExcluded} style={{ padding: 0, color: isExcluded ? token.colorError : token.colorTextSecondary }} />
                )}
             </div>
          )}
        </div>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flexWrap: 'wrap' }}>
              <CopyName name={item.name} copy={copyToClipboard} style={{ ...nameStyle, fontSize: 13, lineHeight: 1.3 }} />
              {presetBadge}
            </div>
            {!hidePrice && <PartPrice item={item} style={{ flexShrink: 0, whiteSpace: 'nowrap' }} />}
          </div>

          <ItemStats item={item} />

          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', marginTop: 4, gap: 4 }}>
            <div style={{ display: 'flex', alignItems: 'center', columnGap: 6, rowGap: 2, flexWrap: 'wrap', flex: 1, minWidth: 0 }}>
               <TraderIcon source={item.source} traderLevel={item.trader_level} size={20} barterRequirements={item.barter_requirements} />
               <Text type="secondary" style={{ fontSize: 11, wordBreak: 'break-word' }} title={item.handbook_categories?.length ? item.handbook_categories.toReversed().join(' > ') : item.category}>{item.handbook_categories?.[0] ?? item.category?.split(/->|>|\//).pop()?.trim()}</Text>
            </div>
            {item.weight ? <span style={{ fontSize: 11 }}><Stat kind="weight" value={item.weight} /></span> : null}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div style={{ borderBottom: `1px solid ${token.colorBorderSecondary}`, padding: '8px 16px', background: fromPreset ? token.colorFillAlter : undefined, display: 'flex', gap: 10, alignItems: 'center' }}>
      {actionBtns}
      <ItemTooltip item={item}>
        <PartIcon src={item.icon} alt={item.name} size={64} fallback={<NutIcon style={{ fontSize: 24, color: token.colorTextQuaternary }} />}>
          {item.short_name && <span style={shortNameOverlayStyle(token)}>{item.short_name}</span>}
        </PartIcon>
      </ItemTooltip>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flexWrap: 'wrap' }}>
          <CopyName name={item.name} copy={copyToClipboard} style={{ ...nameStyle, fontSize: 14, lineHeight: 1.3 }} />
          {presetBadge}
        </div>
        {(item.handbook_categories?.[0] || item.category) && <Text type="secondary" style={{ fontSize: 11, ...truncateStyle, display: 'block' }} title={item.handbook_categories?.length ? item.handbook_categories.toReversed().join(' > ') : item.category}>{item.handbook_categories?.length ? item.handbook_categories.toReversed().join(' > ') : item.category}</Text>}
        <ItemStats item={item} style={{ marginTop: 4 }} />
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
        {!hidePrice && (
          <div style={{ width: 92, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <TraderIcon source={item.source} traderLevel={item.trader_level} barterRequirements={item.barter_requirements} />
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6, minWidth: hidePrice ? undefined : 80, flexShrink: 0 }}>
          {!hidePrice && <PartPrice item={item} style={{ whiteSpace: 'nowrap' }} />}
          {item.weight ? <span style={{ fontSize: 12 }}><Stat kind="weight" value={item.weight} /></span> : null}
        </div>
      </div>
    </div>
  )
}
