import { cloneElement, type CSSProperties } from 'react'
import { SettingOutlined, LockOutlined, UnlockOutlined, StopOutlined } from '@ant-design/icons'
import { Typography, theme, App, Tooltip, Button, Grid, Tag, type GlobalToken } from 'antd'
import { useTranslation } from 'react-i18next'
import type { ItemDetail } from '../api/client'
import { priceCell } from './priceCell'
import { isDarkColor } from './common/galleryEffects'
import { CopyName } from './common/CopyName'
import { isShownTedDelta } from '../solver/trueErgo'
import { FocusTooltip } from './common/FocusTooltip'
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
  const lines = requirements.map((r, i) => (
    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
      {r.icon && <img src={r.icon} alt="" style={{ width: 40, height: 40, objectFit: 'contain', flexShrink: 0 }} />}
      <span>{r.count}x {r.name} — ₽{r.unit_price.toLocaleString()}{r.count > 1 ? ` (₽${(r.count * r.unit_price).toLocaleString()})` : ''}</span>
    </div>
  ))
  const total = requirements.reduce((s, r) => s + r.count * r.unit_price, 0)
  return (
    <FocusTooltip styles={{ root: { maxWidth: 400 } }} title={<div style={{ fontSize: 13 }}><div style={{ fontWeight: 600, marginBottom: 6 }}>{t('ui.barter_req_label')}:</div>{lines}<div style={{ marginTop: 6, borderTop: '1px solid rgba(255,255,255,0.2)', paddingTop: 6, fontWeight: 600 }}>{t('ui.total_label')}: ₽{total.toLocaleString()}</div></div>}>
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
  if (compact || !trader) {
    return <BarterTooltip requirements={barterRequirements} name={label}><Text type="secondary" style={{ fontSize: 12, cursor }}>{label}</Text></BarterTooltip>
  }
  const small = size < 40
  const portrait = <img src={trader.icon} alt="" style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover' }} />
  const barterBadge = isBarter && (
    <span style={{
      position: 'absolute', ...(small ? { bottom: 0, right: 0, borderRadius: '4px 0 4px 0' } : { top: 3, left: 3, borderRadius: 3 }),
      background: token.colorWarning, color: isDarkColor(token.colorWarning) ? token.colorTextLightSolid : '#000', fontSize: small ? 8 : 10, fontWeight: 700,
      padding: small ? '0 2px' : '1px 4px', lineHeight: 1.2,
    }}>{t('ui.barter_badge_short')}</span>
  )
  if (small) {
    return (
      <BarterTooltip requirements={barterRequirements} name={label}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, cursor }}>
          <div style={{ position: 'relative', flexShrink: 0, width: size, height: size, borderRadius: 4, overflow: 'hidden' }}>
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
        {traderLevel !== undefined && <span style={{ ...shortNameOverlayStyle(token), top: 3, right: 3, borderRadius: 3 }}>LL{traderLevel}</span>}
        <span className="trader-tile-name">{name}</span>
      </div>
    </BarterTooltip>
  )
}

const shortNameOverlayStyle = (token: GlobalToken): CSSProperties => ({
  position: 'absolute',
  top: 1,
  right: 2,
  maxWidth: 'calc(100% - 4px)',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  fontSize: 9,
  fontWeight: 600,
  lineHeight: '11px',
  padding: '1px 3px',
  borderRadius: 2,
  background: token.colorBgSpotlight,
  color: token.colorTextLightSolid,
  pointerEvents: 'none',
  letterSpacing: '-0.01em',
})

export function ItemTooltip({ item, children }: { item: ItemDetail; children: React.ReactElement }) {
  const { t } = useTranslation()
  const { token } = theme.useToken()
  const lines: React.ReactNode[] = []
  if (item.capacity) lines.push(<div key="cap">{t('ui.capacity_label')}: {item.capacity} {t('ui.rounds_unit')}</div>)
  const tooltipImg = item.image_large ?? item.icon
  if (!lines.length && !tooltipImg) return children
  const content = (
    <div style={{ fontSize: 12 }}>
      {tooltipImg && (
        <div style={{ position: 'relative', width: 200, height: 140, margin: '0 auto 6px' }}>
          <img src={tooltipImg} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} />
          {item.short_name && <span style={{ ...shortNameOverlayStyle(token), top: 2, right: 2, fontSize: 11, lineHeight: '14px', padding: '1px 5px' }}>{item.short_name}</span>}
        </div>
      )}
      {lines}
    </div>
  )
  return <Tooltip title={content} styles={{ root: { maxWidth: 240 } }}>{children}</Tooltip>
}

export function ItemNameCell({ item }: { item: ItemDetail }) {
  const { token } = theme.useToken()
  return (
    <ItemTooltip item={item}>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, verticalAlign: 'middle' }}>
        {item.icon && <img src={item.icon} alt="" style={{ width: 32, height: 32, objectFit: 'contain', flexShrink: 0, background: token.colorFillQuaternary, borderRadius: 2 }} />}
        <Text strong style={{ fontSize: 13, lineHeight: 1.3 }}>{item.name}</Text>
      </span>
    </ItemTooltip>
  )
}

const nameStyle = { display: 'block', textAlign: 'left', whiteSpace: 'normal', overflowWrap: 'anywhere' } as const

/** The part's stat changes as one quiet line: the label is secondary, the value is plain text and red only when it hurts the build. */
function ItemStats({ item, full = false, style }: { item: ItemDetail; full?: boolean; style?: CSSProperties }) {
  const { t } = useTranslation()
  const { token } = theme.useToken()
  const stats: { key: string; label: string; value: string; bad?: boolean; tip?: string }[] = []
  if (item.ergonomics !== 0) stats.push({ key: 'ergo', label: t('item.ergo'), value: `${item.ergonomics > 0 ? '+' : ''}${item.ergonomics}`, bad: item.ergonomics < 0 })
  if (isShownTedDelta(item.ted_delta)) stats.push({ key: 'ted', label: t('ui.ted_part_label'), value: `${item.ted_delta > 0 ? '+' : ''}${item.ted_delta.toFixed(1)}`, tip: t('ui.ted_part_tooltip') })
  if (item.recoil_modifier !== 0) stats.push({ key: 'recoil', label: t('item.recoil'), value: `${item.recoil_modifier > 0 ? '+' : ''}${(item.recoil_modifier * 100).toFixed(1)}%`, bad: item.recoil_modifier > 0 })
  if (full && item.accuracy_modifier) stats.push({ key: 'acc', label: t('ui.acc_label'), value: `${item.accuracy_modifier > 0 ? '+' : ''}${item.accuracy_modifier}%` })
  if (full && item.sighting_range) stats.push({ key: 'sight', label: t('ui.sight_label'), value: `${item.sighting_range}m` })
  if (!stats.length) return null
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', columnGap: 12, rowGap: 2, fontSize: 12, lineHeight: 1.4, fontVariantNumeric: 'tabular-nums', ...style }}>
      {stats.map(s => {
        const node = (
          <span key={s.key} style={{ whiteSpace: 'nowrap', cursor: s.tip ? 'help' : undefined }}>
            <span style={{ color: token.colorTextSecondary }}>{s.label}</span>{' '}
            <span style={s.bad ? { color: token.colorError } : undefined}>{s.value}</span>
          </span>
        )
        return s.tip ? <Tooltip key={s.key} title={s.tip}>{node}</Tooltip> : node
      })}
    </div>
  )
}

function PriceText({ item, style }: { item: ItemDetail; style?: CSSProperties }) {
  const { token } = theme.useToken()
  return <span style={{ color: token.colorWarning, fontVariantNumeric: 'tabular-nums', fontWeight: 500, textAlign: 'right', whiteSpace: 'nowrap', ...style }}>{priceCell(item)}</span>
}

interface ItemRowProps {
  item: ItemDetail
  hidePrice?: boolean
  compactMode?: boolean
  fromPreset?: boolean
  lockedIds?: string[]
  excludedIds?: string[]
  onToggleLock?: (id: string) => void
  onToggleExclude?: (id: string) => void
}

export function ItemRow({ item, hidePrice = false, compactMode = false, fromPreset = false, lockedIds, excludedIds, onToggleLock, onToggleExclude }: ItemRowProps) {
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
        message.success(successMsg)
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
        message.success(successMsg)
      } catch {
        message.error(failMsg)
      }
      document.body.removeChild(textArea)
    }
  }
  const truncateStyle = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' as const }
  const isLocked = lockedIds?.includes(item.id) ?? false
  const isExcluded = excludedIds?.includes(item.id) ?? false
  const hasActions = !!(onToggleLock || onToggleExclude)
  const presetBadge = fromPreset ? (
    <Tag
      color="blue"
      title={t('ui.acq_preset_tooltip')}
      style={{ margin: 0, fontSize: 11, lineHeight: '18px', padding: '0 6px', flexShrink: 0 }}
    >
      {t('ui.acq_preset')}
    </Tag>
  ) : null
  const actionBtns = hasActions ? (
    <div style={{ display: 'flex', flexDirection: compactMode ? 'row' : 'column', gap: 0, flexShrink: 0 }}>
      {onToggleLock && (
        <Tooltip title={isLocked ? t('ui.lock_action_tooltip_remove') : t('ui.lock_action_tooltip_add')}>
          <Button
            type={isLocked ? 'primary' : 'text'}
            size="small"
            icon={isLocked ? <LockOutlined /> : <UnlockOutlined />}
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
            icon={<StopOutlined />}
            onClick={() => onToggleExclude(item.id)}
            aria-label={`${isExcluded ? t('ui.ban_action_tooltip_remove') : t('ui.ban_action_tooltip_add')}: ${item.name}`}
            aria-pressed={isExcluded}
            style={{ padding: '0 4px', ...(isExcluded ? {} : { color: token.colorTextSecondary }) }}
          />
        </Tooltip>
      )}
    </div>
  ) : null

  if (compactMode) {
    if (isMobile) {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '8px', borderBottom: `1px solid ${token.colorBorderSecondary}`, background: fromPreset ? token.colorFillAlter : undefined }}>
           <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
             {actionBtns}
             <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
               <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                 <ItemTooltip item={item}>
                   <CopyName name={item.name} copy={copyToClipboard} style={{ ...nameStyle, fontSize: 13, lineHeight: 1.3 }} />
                 </ItemTooltip>
                 {presetBadge}
               </div>
               <ItemStats item={item} />
             </div>
           </div>
           <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, paddingLeft: hasActions ? 34 : 0 }}>
             <TraderIcon source={item.source} traderLevel={item.trader_level} compact barterRequirements={item.barter_requirements} />
             {!hidePrice && <PriceText item={item} />}
           </div>
        </div>
      )
    }
    return (
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '6px 8px', borderBottom: `1px solid ${token.colorBorderSecondary}`, background: fromPreset ? token.colorFillAlter : undefined }}>
        {actionBtns}
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <ItemTooltip item={item}>
              <CopyName name={item.name} copy={copyToClipboard} style={{ ...nameStyle, fontSize: 13, lineHeight: 1.3 }} />
            </ItemTooltip>
            {presetBadge}
          </div>
          <ItemStats item={item} />
        </div>
        <div style={{ width: 110, textAlign: 'left', flexShrink: 0 }}>
          <TraderIcon source={item.source} traderLevel={item.trader_level} compact barterRequirements={item.barter_requirements} />
        </div>
        {!hidePrice && <div style={{ minWidth: 70, textAlign: 'right', flexShrink: 0 }}><PriceText item={item} style={{ fontSize: 13 }} /></div>}
      </div>
    )
  }

  if (isMobile) {
    return (
      <div style={{ padding: '10px 12px', borderBottom: `1px solid ${token.colorBorderSecondary}`, display: 'flex', gap: 12, background: fromPreset ? token.colorFillAlter : 'transparent', alignItems: 'flex-start' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          <ItemTooltip item={item}>
            <div style={{ position: 'relative', width: 48, height: 48, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', background: token.colorFillQuaternary, borderRadius: 2 }}>
              {item.icon ? (
                <img src={item.icon} alt={item.name} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
              ) : (
                <SettingOutlined style={{ fontSize: 20, color: token.colorTextQuaternary }} />
              )}
              {item.short_name && <span style={{ ...shortNameOverlayStyle(token), fontSize: 8, lineHeight: '10px', padding: '1px 2px' }}>{item.short_name}</span>}
            </div>
          </ItemTooltip>
          {hasActions && (
             <div style={{ display: 'flex', gap: 4, background: token.colorFillAlter, borderRadius: 12, padding: '2px 4px' }}>
                {onToggleLock && (
                  <Button type="text" size="small" icon={isLocked ? <LockOutlined /> : <UnlockOutlined />} onClick={() => onToggleLock(item.id)} aria-label={`${isLocked ? t('ui.lock_action_tooltip_remove') : t('ui.lock_action_tooltip_add')}: ${item.name}`} aria-pressed={isLocked} style={{ padding: 0, color: isLocked ? token.colorPrimary : token.colorTextSecondary }} />
                )}
                {onToggleExclude && (
                  <Button type="text" size="small" icon={<StopOutlined />} onClick={() => onToggleExclude(item.id)} aria-label={`${isExcluded ? t('ui.ban_action_tooltip_remove') : t('ui.ban_action_tooltip_add')}: ${item.name}`} aria-pressed={isExcluded} style={{ padding: 0, color: isExcluded ? token.colorError : token.colorTextSecondary }} />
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
            {!hidePrice && <PriceText item={item} style={{ flexShrink: 0 }} />}
          </div>

          <ItemStats item={item} full />

          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', marginTop: 4, gap: 4 }}>
            <div style={{ display: 'flex', alignItems: 'center', columnGap: 6, rowGap: 2, flexWrap: 'wrap', flex: 1, minWidth: 0 }}>
               <TraderIcon source={item.source} traderLevel={item.trader_level} size={20} barterRequirements={item.barter_requirements} />
               <Text type="secondary" style={{ fontSize: 11, wordBreak: 'break-word' }} title={item.handbook_categories?.length ? item.handbook_categories.toReversed().join(' > ') : item.category}>{item.handbook_categories?.[0] ?? item.category?.split(/->|>|\//).pop()?.trim()}</Text>
            </div>
            {item.weight ? <Text type="secondary" style={{ fontSize: 11, whiteSpace: 'nowrap' }}>{item.weight.toFixed(2)} {t('ui.weight_unit')}</Text> : null}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div style={{ border: `1px ${fromPreset ? 'dashed' : 'solid'} ${token.colorBorderSecondary}`, borderRadius: 8, padding: '8px 12px', background: fromPreset ? token.colorFillAlter : token.colorBgElevated, display: 'flex', gap: 10, alignItems: 'center' }}>
      {actionBtns}
      <ItemTooltip item={item}>
        <div style={{ position: 'relative', width: 64, height: 64, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0, background: token.colorFillQuaternary, borderRadius: 2 }}>
          {item.icon ? (
            <img src={item.icon} alt={item.name} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
          ) : (
            <SettingOutlined style={{ fontSize: 24, color: token.colorTextQuaternary }} />
          )}
          {item.short_name && <span style={shortNameOverlayStyle(token)}>{item.short_name}</span>}
        </div>
      </ItemTooltip>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flexWrap: 'wrap' }}>
          <CopyName name={item.name} copy={copyToClipboard} style={{ ...nameStyle, fontSize: 14, lineHeight: 1.3 }} />
          {presetBadge}
        </div>
        {(item.handbook_categories?.[0] || item.category) && <Text type="secondary" style={{ fontSize: 11, ...truncateStyle, display: 'block' }} title={item.handbook_categories?.length ? item.handbook_categories.toReversed().join(' > ') : item.category}>{item.handbook_categories?.length ? item.handbook_categories.toReversed().join(' > ') : item.category}</Text>}
        <ItemStats item={item} full style={{ marginTop: 4 }} />
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
        <div style={{ width: 92, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <TraderIcon source={item.source} traderLevel={item.trader_level} barterRequirements={item.barter_requirements} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6, minWidth: 80, flexShrink: 0 }}>
          {!hidePrice && <PriceText item={item} style={{ fontSize: 14 }} />}
          {item.weight ? <Text type="secondary" style={{ fontSize: 12, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{item.weight.toFixed(2)} {t('ui.weight_unit')}</Text> : null}
        </div>
      </div>
    </div>
  )
}
