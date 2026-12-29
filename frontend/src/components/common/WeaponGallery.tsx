import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { App as AntApp, Button, Card, Empty, Input, Modal, Select, Space, Typography, theme } from 'antd'
import { SearchOutlined } from '@ant-design/icons'
import type { Gun } from '../../api/client'
import { FIRE_MODES } from '../../solver/fireMode'
import { caliberLabel, caliberRank, categoryRank } from './caliberLabels'
import { GalleryCard } from './GalleryCard'
import { galleryVars, useCardProximityEffect } from './galleryEffects'
import { groupWeapons, NO_FILTERS, type WeaponFilters } from './weaponGroups'
import './WeaponGallery.css'

const { useToken } = theme

/** Group "select all" past this many weapons needs a confirm: a precise
 *  comparison is ~11 solves per weapon at ~21s each. */
const SELECT_ALL_WARN_AT = 12

interface WeaponGalleryProps {
  /** Fill the parent as part of the page instead of opening as a dialog. */
  embedded?: boolean
  open?: boolean
  onClose?: () => void
  guns: Gun[]
  /** Explore picks several weapons; Optimize picks one and closes. */
  multiple?: boolean
  selectedIds: string[]
  /** Single mode: called with the picked id. Multi mode: called to toggle an id. */
  onPick: (id: string) => void
  /** Multi mode bulk apply, so a whole group lands in one state update. */
  onPickMany?: (ids: string[], select: boolean) => void
  /** Multi mode: drop every pick at once. */
  onClearAll?: () => void
  maxCount?: number
}

export function WeaponGallery({
  embedded = false,
  open,
  onClose,
  guns,
  multiple = false,
  selectedIds,
  onPick,
  onPickMany,
  onClearAll,
  maxCount,
}: WeaponGalleryProps) {
  const { t } = useTranslation()
  const { token } = useToken()
  // Static Modal.confirm renders outside the ConfigProvider tree and so ignores
  // the active theme -- it comes up in default light on a dark app. The App
  // instance is themed.
  const { modal } = AntApp.useApp()
  // Narrowing lives here rather than in the sidebar: it is a way of reading this
  // grid, not app state, so it must not disturb the current pick.
  const [filters, setFilters] = useState<WeaponFilters>(NO_FILTERS)
  const narrow = (change: Partial<WeaponFilters>) => setFilters(prev => ({ ...prev, ...change }))
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null)

  const atLimit = maxCount != null && selectedIds.length >= maxCount
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])

  const groups = useMemo(() => groupWeapons(guns, filters), [guns, filters])

  const total = groups.reduce((n, g) => n + g.guns.length, 0)

  const caliberOptions = useMemo(() => {
    const labels = [...new Set(guns.map(g => caliberLabel(g.caliber)))].filter(Boolean)
    return labels
      .sort((a, b) => caliberRank(a) - caliberRank(b) || a.localeCompare(b))
      .map(value => ({ value, label: value }))
  }, [guns])

  const categoryOptions = useMemo(() => {
    const names = [...new Set(guns.map(g => g.category))].filter(Boolean)
    return names
      .sort((a, b) => categoryRank(a) - categoryRank(b) || a.localeCompare(b))
      .map(value => ({ value, label: value }))
  }, [guns])

  // Stagger only when the whole list changes shape, not on every selection.
  const staggerKey = Object.values(filters).join(':')
  useCardProximityEffect(scrollEl, [staggerKey, guns])

  useEffect(() => {
    scrollEl?.scrollTo({ top: 0 })
  }, [scrollEl, staggerKey])

  const handlePick = (id: string) => {
    if (multiple && atLimit && !selectedIds.includes(id)) return
    onPick(id)
    if (!multiple) onClose?.()
  }

  const title = (
    <Space>
      <span>{embedded ? t('gallery.nothing_selected') : t('gallery.title')}</span>
      <Typography.Text type="secondary" style={{ fontWeight: 400, fontSize: 13 }}>
        {t('gallery.count', { count: total })}
      </Typography.Text>
    </Space>
  )

  const body = (
    <div className="wg-root" style={{ ...galleryVars(token), '--wg-scroll-bg': embedded ? token.colorBgContainer : token.colorBgElevated, flex: 1, minHeight: 0 } as CSSProperties}>
      <div className="wg-toolbar">
        <Input
          allowClear
          autoFocus={!embedded}
          aria-label={t('gallery.search_placeholder')}
          prefix={<SearchOutlined />}
          placeholder={t('gallery.search_placeholder')}
          value={filters.search}
          onChange={e => narrow({ search: e.target.value })}
          className="wg-search"
        />
        <div className="wg-filters">
          <Select
            allowClear
            className="wg-filter wg-filter-short"
            aria-label={t('ui.caliber_type')}
            value={filters.caliber}
            onChange={v => narrow({ caliber: v ?? null })}
            placeholder={t('ui.caliber_type')}
            options={caliberOptions}
          />
          <Select
            allowClear
            className="wg-filter"
            aria-label={t('ui.fire_mode')}
            value={filters.fireMode}
            onChange={v => narrow({ fireMode: v ?? null })}
            placeholder={t('ui.fire_mode')}
            options={FIRE_MODES.map(value => ({ value, label: t(`fire_mode.${value}`) }))}
          />
          <Select
            allowClear
            className="wg-filter"
            aria-label={t('ui.weapon_category')}
            value={filters.category}
            onChange={v => narrow({ category: v ?? null })}
            placeholder={t('ui.weapon_category')}
            options={categoryOptions}
          />
        </div>
      </div>

      <div className="wg-scroll" ref={setScrollEl} style={{ flex: 1, minHeight: 0 }}>
        {total === 0 ? (
          <Empty description={t('gallery.no_match')} style={{ marginTop: 48 }}>
            <Button onClick={() => setFilters(NO_FILTERS)}>{t('gallery.clear_filters')}</Button>
          </Empty>
        ) : (
          groups.map(group => (
            <div className="wg-grid" key={`${staggerKey}:${group.caliber}:${group.fireMode}`}>
              <div className="wg-group-header">
                {[group.caliber, t(`fire_mode.${group.fireMode}`)].filter(Boolean).join(' · ')}
                <span className="wg-group-count">{group.guns.length}</span>
                {multiple && onPickMany && (
                  <Button
                    size="small"
                    type="link"
                    className="wg-group-action"
                    onClick={() => {
                      const ids = group.guns.map(g => g.id)
                      const allSelected = ids.every(id => selectedSet.has(id))
                      if (allSelected) {
                        onPickMany(ids, false)
                        return
                      }
                      const nextCount = new Set([...selectedIds, ...ids]).size
                      if (nextCount > SELECT_ALL_WARN_AT) {
                        modal.confirm({
                          title: t('gallery.select_all_confirm_title'),
                          content: t('gallery.select_all_confirm', { count: nextCount }),
                          okText: t('gallery.select_all'),
                          onOk: () => onPickMany(ids, true),
                        })
                        return
                      }
                      onPickMany(ids, true)
                    }}
                  >
                    {group.guns.every(g => selectedSet.has(g.id))
                      ? t('gallery.deselect_all')
                      : t('gallery.select_all')}
                  </Button>
                )}
              </div>
              {group.guns.map((gun, i) => {
                const selected = selectedSet.has(gun.id)
                return (
                  <GalleryCard
                    key={gun.id}
                    itemId={gun.id}
                    name={gun.name}
                    image={gun.image}
                    index={i}
                    state={selected ? 'on' : 'none'}
                    blocked={multiple && atLimit && !selected}
                    meta={gun.category}
                    showBadge={multiple}
                    onPick={handlePick}
                  />
                )
              })}
            </div>
          ))
        )}
      </div>
    </div>
  )

  if (embedded) {
    return (
      <Card
        size="small"
        title={title}
        style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}
        styles={{ body: { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' } }}
      >
        {body}
      </Card>
    )
  }

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width="min(1280px, 94vw)"
      centered
      destroyOnHidden
      title={title}
      footer={
        multiple ? (
          <Space>
            {onClearAll && (
              <Button danger disabled={selectedIds.length === 0} onClick={onClearAll}>
                {t('gallery.clear_all')}
              </Button>
            )}
            <Typography.Text type="secondary">
              {maxCount == null
                ? t('gallery.selected_count_nomax', { count: selectedIds.length })
                : t('gallery.selected_count', {
                    count: selectedIds.length,
                    max: maxCount,
                  })}
            </Typography.Text>
            <Button type="primary" onClick={onClose}>
              {t('gallery.done')}
            </Button>
          </Space>
        ) : null
      }
      styles={{ body: { display: 'flex', flexDirection: 'column', height: '72vh', minHeight: 0 } }}
    >
      {body}
    </Modal>
  )
}
