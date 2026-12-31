import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Space, Typography, theme } from 'antd'
import { CloseIcon, PlusIcon, SwapIcon } from '../icons'
import type { Gun } from '../../api/client'
import { WeaponGallery } from './WeaponGallery'
import { caliberLabel } from './caliberLabels'
import { FocusTooltip } from './FocusTooltip'
import { galleryVars } from './galleryEffects'
import { PanelLabel } from './PanelLabel'
import { PartIcon } from './PartIcon'
import { Section } from './Section'
import { weaponShortLabel } from './weaponShortLabel'

const { useToken } = theme

interface WeaponSelectorProps {
  guns: Gun[]
  selectedGunId: string
  onGunChange: (id: string) => void
  /** Explore: pick 1..n weapons in this same card. Optimize leaves this off. */
  multiple?: boolean
  selectedGunIds?: string[]
  onGunIdsChange?: (ids: string[]) => void
  maxCount?: number
  hint?: string
}

/**
 * The picked weapon doubles as the control that opens the gallery, so there is
 * no separate trigger to keep in sync with it.
 */
function SelectedRow({ gun, onOpen }: { gun: Gun; onOpen: () => void }) {
  const { token } = useToken()
  const [hover, setHover] = useState(false)
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={gun.name}
      onClick={onOpen}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onOpen()
        }
      }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        textAlign: 'center',
        gap: 2,
        padding: '10px 8px 8px',
        cursor: 'pointer',
        border: `1px solid ${hover ? token.colorPrimary : token.colorBorderSecondary}`,
        borderRadius: token.borderRadius,
        background: hover ? token.colorPrimaryBg : token.colorFillQuaternary,
        transition: 'border-color 0.15s, background 0.15s',
      }}
    >
      {gun.image && (
        <div style={{ alignSelf: 'stretch', height: 76, marginBottom: 6 }}>
          <img
            className="lit-picture"
            src={gun.image}
            alt=""
            style={{
              display: 'block',
              width: '100%',
              height: '100%',
              objectFit: 'contain',
              filter: hover ? 'var(--picture-tone,) brightness(1.1)' : undefined,
              transition: 'filter 0.2s',
              userSelect: 'none',
              pointerEvents: 'none',
            }}
          />
        </div>
      )}
      <div style={{ fontSize: 13, lineHeight: 1.3, width: '100%' }} title={gun.name}>
        {gun.name}
      </div>
      <Typography.Text type="secondary" style={{ fontSize: 11 }}>
        {caliberLabel(gun.caliber)}
      </Typography.Text>
    </div>
  )
}

/** One picked weapon in Explore: short enough that a whole caliber fits in a few rows. The full name is in the tooltip. */
function SelectedChip({ gun, onOpen, onRemove }: { gun: Gun; onOpen: () => void; onRemove: () => void }) {
  const { t } = useTranslation()
  const fireModes = gun.fire_modes.map(mode => t(`fire_mode.${mode}`)).join(' / ')
  const details = [gun.name, caliberLabel(gun.caliber), fireModes].filter(Boolean).join(' · ')
  return (
    <FocusTooltip title={details}>
      <div className="wg-chip">
        <button type="button" className="wg-chip-pick" aria-label={gun.name} onClick={onOpen} />
        {gun.icon && <PartIcon src={gun.icon} cutout={gun.cutout} size={34} />}
        <span className="wg-chip-name" aria-hidden>{weaponShortLabel(gun.name)}</span>
        <button type="button" className="wg-chip-remove" aria-label={`${gun.name} ✕`} onClick={onRemove}>
          <CloseIcon />
        </button>
      </div>
    </FocusTooltip>
  )
}

/** Dashed slot shown when nothing is picked yet, or when more picks are allowed. */
function AddSlot({ label, onOpen }: { label: string; onOpen: () => void }) {
  const { token } = useToken()
  const [hover, setHover] = useState(false)
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onOpen()
        }
      }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        minHeight: 46,
        cursor: 'pointer',
        border: `1px dashed ${hover ? token.colorPrimary : token.colorBorder}`,
        borderRadius: token.borderRadius,
        color: hover ? token.colorPrimary : token.colorTextTertiary,
        fontSize: 13,
        transition: 'border-color 0.15s, color 0.15s',
      }}
    >
      <PlusIcon />
      {label}
    </div>
  )
}

export function WeaponSelector({
  guns,
  selectedGunId,
  onGunChange,
  multiple = false,
  selectedGunIds,
  onGunIdsChange,
  maxCount,
  hint,
}: WeaponSelectorProps) {
  const { t } = useTranslation()
  const { token } = useToken()
  const [galleryOpen, setGalleryOpen] = useState(false)

  const selectedIds = multiple
    ? (selectedGunIds ?? [])
    : (selectedGunId ? [selectedGunId] : [])
  const selectedGuns = selectedIds
    .map(id => guns.find(g => g.id === id))
    .filter((g): g is Gun => g != null)
  const canAddMore = multiple && (maxCount == null || selectedIds.length < maxCount)

  const addId = (id: string) => {
    if (!id || selectedIds.includes(id)) return
    if (maxCount != null && selectedIds.length >= maxCount) return
    onGunIdsChange?.([...selectedIds, id])
  }

  const removeId = (id: string) => {
    onGunIdsChange?.(selectedIds.filter(wid => wid !== id))
  }

  // One state update for a whole group: toggling ids one at a time through
  // onGunIdsChange would read a stale selectedIds for every call after the first.
  const setMany = (ids: string[], select: boolean) => {
    if (!multiple) return
    let next = select
      ? [...new Set([...selectedIds, ...ids])]
      : selectedIds.filter(id => !ids.includes(id))
    if (maxCount != null) next = next.slice(0, maxCount)
    onGunIdsChange?.(next)
  }

  const pickFromGallery = (id: string) => {
    if (multiple) {
      if (selectedIds.includes(id)) removeId(id)
      else addId(id)
    } else {
      onGunChange(id)
    }
  }

  const addLabel = selectedGuns.length === 0 ? t('gallery.nothing_selected') : t('gallery.add_weapon')
  const clearAll = () => onGunIdsChange?.([])
  const open = () => setGalleryOpen(true)

  return (
    <Section
      label={<PanelLabel title={t('sidebar.select_weapon')} />}
      extra={
        selectedGuns.length > 0 ? (
          <Space size={4}>
            <Button size="small" type="text" icon={<SwapIcon />} onClick={open}>
              {t('gallery.change_weapon')}
            </Button>
            {multiple && (
              <Button size="small" type="text" danger onClick={clearAll}>
                {t('gallery.clear_all')}
              </Button>
            )}
          </Space>
        ) : undefined
      }
    >
      <Space orientation="vertical" style={{ width: '100%' }} size={8}>
        {multiple ? (
          <div className="wg-chips" style={galleryVars(token)}>
            {selectedGuns.map(gun => (
              <SelectedChip key={gun.id} gun={gun} onOpen={open} onRemove={() => removeId(gun.id)} />
            ))}
            {canAddMore && (
              <button type="button" className="wg-chip-add" title={addLabel} aria-label={addLabel} onClick={open}>
                <PlusIcon />
                {selectedGuns.length === 0 && addLabel}
              </button>
            )}
          </div>
        ) : (
          <>
            {selectedGuns.map(gun => (
              <SelectedRow key={gun.id} gun={gun} onOpen={open} />
            ))}
            {selectedGuns.length === 0 && (
              <AddSlot label={t('gallery.nothing_selected')} onOpen={open} />
            )}
          </>
        )}

        {multiple && (
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {hint ?? (maxCount == null
              ? t('gallery.selected_count_nomax', { count: selectedIds.length })
              : t('gallery.selected_count', { count: selectedIds.length, max: maxCount }))}
          </Typography.Text>
        )}
      </Space>

      <WeaponGallery
        open={galleryOpen}
        onClose={() => setGalleryOpen(false)}
        guns={guns}
        multiple={multiple}
        selectedIds={selectedIds}
        onPick={pickFromGallery}
        onPickMany={setMany}
        onClearAll={clearAll}
        maxCount={maxCount}
      />
    </Section>
  )
}
