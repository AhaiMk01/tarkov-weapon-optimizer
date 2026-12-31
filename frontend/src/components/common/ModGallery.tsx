import { useDeferredValue, useEffect, useMemo, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { Button, Empty, Grid, Input, Modal, Select, Space, TreeSelect, Typography, theme } from 'antd'
import { ChevronIcon, ErrorIcon, SearchIcon } from '../icons'
import type { ModInfo } from '../../api/client'
import { toggleCollapsed } from './manifestTree'
import { ModCard } from './ModCard'
import { categorizeMods, categoryLabel, isWithinCategory, type ModCategoryNode } from './modCategories'
import { ALL_OPEN, collapsedKeys, modSections, sectionKeys, underFilter, withCollapsed } from './modSections'
import { ModSectionList } from './ModSectionList'
import { partMatcher, searchMatcher } from './searchMatch'
import { shortNameOverlayStyle } from './shortNameOverlay'
import { galleryVars } from './galleryEffects'
import './WeaponGallery.css'
import './ModGallery.css'

const { useToken } = theme

/**
 * The dropdown it supplements only ever showed results once you typed, capped at
 * ten -- so finding a part required already knowing its name. People generally
 * do not: they know the shape ("the red dot with the sharp ears") and the role
 * ("a 1-4x"). Grouping by handbook category and showing every icon in that group
 * turns recall into recognition, and incidentally scopes the search for people
 * who do know the name.
 */

interface GalleryPicks {
  /** Parts ruled out by the current picks; see computeBlockedModIds. */
  blockedIds: ReadonlySet<string>
  includedIds: string[]
  excludedIds: string[]
  /** Toggles the mod in/out of the required set. Must be referentially stable:
   *  it is handed straight to a thousand memoised cards. */
  onToggleInclude: (id: string) => void
  /** Toggles the mod in/out of the banned set. Same stability requirement. */
  onToggleExclude: (id: string) => void
}

interface ModGalleryProps {
  open: boolean
  onClose: () => void
  mods: ModInfo[]
  loading?: boolean
  /** Omitted: parts can only be marked as owned here, with a click on the card. */
  picks?: GalleryPicks
  ownedIds: string[]
  unsoldIds: ReadonlySet<string>
  /** Same stability requirement as `picks.onToggleInclude`. */
  onToggleOwned: (id: string) => void
  onClearAll: () => void
}

const NO_PARTS: string[] = []

const fmtPower = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1))

/** "4x", "1-4x", or nothing for parts that are not sights. */
function zoomLabel(mod: ModInfo): string {
  const { zoom_min: lo, zoom_max: hi } = mod
  if (lo == null || hi == null) return ''
  return lo === hi ? `${fmtPower(lo)}x` : `${fmtPower(lo)}-${fmtPower(hi)}x`
}

const withoutRoot = (path: readonly string[]) => (path.length > 1 ? path.slice(1) : path)

interface CategoryOption {
  value: string
  name: string
  title: ReactNode
  label: string
  children: CategoryOption[]
}

const categoryOption = ({ key, path, count, children }: ModCategoryNode): CategoryOption => {
  const name = path[path.length - 1]
  return {
    value: key,
    name,
    title: <>{name}<span className="mod-tree-count">{count}</span></>,
    label: `${categoryLabel(withoutRoot(path))} (${count})`,
    children: children.map(categoryOption),
  }
}

export function ModGallery({
  open,
  onClose,
  mods,
  loading,
  picks,
  ownedIds,
  unsoldIds,
  onToggleOwned,
  onClearAll,
}: ModGalleryProps) {
  const { t } = useTranslation()
  const { token } = useToken()
  const { includedIds, excludedIds } = picks ?? { includedIds: NO_PARTS, excludedIds: NO_PARTS }
  const phone = Grid.useBreakpoint().sm === false
  const shortNameStyle = useMemo(() => shortNameOverlayStyle(token, phone), [token, phone])
  const [search, setSearch] = useState('')
  // The grid is the expensive part; deferring it keeps the input responsive
  // while a thousand cards re-filter behind it.
  const deferredSearch = useDeferredValue(search)
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null)
  const [zoomFilter, setZoomFilter] = useState<string | null>(null)
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null)

  const includedSet = useMemo(() => new Set(includedIds), [includedIds])
  const excludedSet = useMemo(() => new Set(excludedIds), [excludedIds])
  const ownedCopies = useMemo(() => {
    const copies = new Map<string, number>()
    for (const id of ownedIds) copies.set(id, (copies.get(id) ?? 0) + 1)
    return copies
  }, [ownedIds])

  const categories = useMemo(() => categorizeMods(mods, t('gallery.mod_group_other')), [mods, t])
  const categoryOptions = useMemo(() => categories.tree.map(categoryOption), [categories])

  /** Powers actually present in this weapon's sights, so the control never offers
   *  a magnification that would return nothing. */
  const zoomOptions = useMemo(() => {
    const powers = new Set<number>()
    let anyVariable = false
    let anyNonMagnifying = false
    for (const m of mods) {
      if (m.zoom_min == null || m.zoom_max == null) continue
      powers.add(m.zoom_min)
      powers.add(m.zoom_max)
      if (m.zoom_min !== m.zoom_max) anyVariable = true
      if (m.zoom_max <= 1) anyNonMagnifying = true
    }
    // "1x" means non-magnifying sights only (see the filter below), so the low
    // end of a 1-6x must not conjure a 1x option that then matches nothing.
    if (!anyNonMagnifying) powers.delete(1)
    if (powers.size === 0) return []
    const opts = [...powers]
      .sort((a, b) => a - b)
      .map(p => ({ value: String(p), label: `${fmtPower(p)}x` }))
    if (anyVariable) opts.push({ value: 'variable', label: t('gallery.zoom_variable') })
    return opts
  }, [mods, t])

  const activeCategory = categoryFilter != null && categories.pathOf.has(categoryFilter) ? categoryFilter : null
  const activeZoom = zoomFilter != null && zoomOptions.some(o => o.value === zoomFilter) ? zoomFilter : null

  const sections = useMemo(() => {
    const matches = partMatcher(deferredSearch)
    const matched = mods.filter(m => {
      if (activeCategory && !isWithinCategory(categories.keyOf.get(m.id) ?? '', activeCategory)) return false
      if (activeZoom) {
        const lo = m.zoom_min
        const hi = m.zoom_max
        if (lo == null || hi == null) return false
        // "1x" is the exception: it means non-magnifying sights (red dots,
        // irons), so a 1-6x stays out of it. Every other power matches any sight
        // whose range reaches it, so a 2-7x shows under 2x, 4x and 7x alike.
        if (activeZoom === '1') {
          if (hi > 1) return false
        } else if (activeZoom === 'variable') {
          if (lo === hi) return false
        } else {
          const want = Number(activeZoom)
          if (!(lo <= want && want <= hi)) return false
        }
      }
      return matches(m)
    })

    matched.sort((a, b) => a.name.localeCompare(b.name))
    return modSections(categories, matched)
  }, [mods, categories, deferredSearch, activeCategory, activeZoom])

  const total = sections.reduce((n, section) => n + section.count, 0)

  const filters = [deferredSearch.trim(), activeCategory, activeZoom]
  const filter = filters.some(Boolean) ? JSON.stringify(filters) : ''
  const [storedCollapse, setCollapse] = useState(ALL_OPEN)
  const collapse = underFilter(storedCollapse, filter)
  if (collapse !== storedCollapse) setCollapse(collapse)
  const collapsed = collapsedKeys(collapse)

  const toggleKeepingHeaderInPlace = (key: string, header: HTMLElement) => {
    const { top } = header.getBoundingClientRect()
    flushSync(() => setCollapse(withCollapsed(collapse, toggleCollapsed(collapsed, key))))
    scrollEl?.scrollBy({ top: header.getBoundingClientRect().top - top })
  }

  useEffect(() => {
    scrollEl?.scrollTo({ top: 0 })
  }, [scrollEl, filter])

  const iconSize = phone ? 44 : 64
  const vars = { ...galleryVars(token), '--mod-icon': `${iconSize}px` }
  const banLabel = t('gallery.mod_ban')
  const unbanLabel = t('gallery.mod_unban')
  const blockedTitle = t('gallery.mod_blocked')
  const ownLabel = t('gallery.mod_own')
  const disownLabel = t('gallery.mod_disown')
  const unsoldLabel = t('gallery.mod_unsold')
  const unsoldTitle = t('gallery.mod_unsold_tooltip')

  return (
    <Modal
      open={open}
      onCancel={onClose}
      afterClose={() => setSearch('')}
      width="94vw"
      centered
      destroyOnHidden
      title={
        <Space>
          <span>{t(picks ? 'gallery.mods_title' : 'sidebar.owned_parts')}</span>
          <Typography.Text type="secondary" style={{ fontWeight: 400, fontSize: 13 }}>
            {t('gallery.mods_count', { count: total })}
          </Typography.Text>
        </Space>
      }
      footer={
        <div className="mod-gallery-footer">
          <Button
            danger
            disabled={includedIds.length === 0 && excludedIds.length === 0 && ownedIds.length === 0}
            onClick={onClearAll}
          >
            {t('gallery.clear_all')}
          </Button>
          <Typography.Text type="secondary" className="mod-gallery-counts">
            {picks && picks.blockedIds.size > 0 && <span>{t('gallery.mods_blocked_count', { count: picks.blockedIds.size })}</span>}
            {picks && (
              <span>
                {t('gallery.mods_selected', {
                  included: includedIds.length,
                  excluded: excludedIds.length,
                })}
              </span>
            )}
            {ownedCopies.size > 0 && <span>{t('summary.owned', { count: ownedCopies.size })}</span>}
          </Typography.Text>
          <Button type="primary" onClick={onClose}>
            {t('gallery.done')}
          </Button>
        </div>
      }
      styles={{
        container: { padding: '12px clamp(8px, 1.2vw, 16px)' },
        close: { top: 8, insetInlineEnd: 8 },
        header: { marginBottom: 8 },
        body: { display: 'flex', flexDirection: 'column', height: '78vh', minHeight: 0 },
        footer: { marginTop: 8 },
      }}
    >
      <div className="wg-root wg-parts" style={{ ...vars, flex: 1, minHeight: 0 }}>
        <div className="wg-toolbar">
          <Input
            allowClear={{ clearIcon: <ErrorIcon /> }}
            autoFocus
            aria-label={t('gallery.mods_search_placeholder')}
            prefix={<SearchIcon />}
            placeholder={t('gallery.mods_search_placeholder')}
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="wg-search"
          />
          <div className="wg-filters">
            <TreeSelect
              // TreeSelect does not take the select icons from ConfigProvider.
              allowClear={{ clearIcon: <ErrorIcon /> }}
              suffix={({ open }) => (open ? <SearchIcon /> : <ChevronIcon />)}
              switcherIcon={<ChevronIcon />}
              showSearch={{ filterTreeNode: (input, node) => searchMatcher(input)(node.name) }}
              treeDefaultExpandAll
              treeNodeLabelProp="label"
              listHeight={560}
              popupMatchSelectWidth={false}
              aria-label={t('gallery.mod_category')}
              value={activeCategory}
              onChange={v => setCategoryFilter(v ?? null)}
              placeholder={t('gallery.mod_category')}
              treeData={categoryOptions}
              className="wg-filter wg-filter-long"
            />
            {zoomOptions.length > 0 && (
              <Select
                allowClear
                aria-label={t('gallery.zoom')}
                value={activeZoom}
                onChange={v => setZoomFilter(v ?? null)}
                placeholder={t('gallery.zoom')}
                options={zoomOptions}
                className="wg-filter wg-filter-short"
              />
            )}
          </div>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {t(picks ? 'gallery.mods_hint' : 'gallery.owned_hint')}
          </Typography.Text>
          <span className="tree-all">
            <Button size="small" type="link" disabled={total === 0} onClick={() => setCollapse(withCollapsed(collapse, new Set()))}>{t('ui.expand_all')}</Button>
            <Button size="small" type="link" disabled={total === 0} onClick={() => setCollapse(withCollapsed(collapse, new Set(sectionKeys(sections))))}>{t('ui.collapse_all')}</Button>
          </span>
        </div>

        <div className="wg-scroll" ref={setScrollEl} style={{ flex: 1, minHeight: 0 }}>
          {total === 0 ? (
            <Empty
              description={loading ? t('gallery.mods_loading') : t('gallery.mods_no_match')}
              style={{ marginTop: 48 }}
            >
              {!loading && (
                <Button
                  onClick={() => {
                    setSearch('')
                    setCategoryFilter(null)
                    setZoomFilter(null)
                  }}
                >
                  {t('gallery.clear_filters')}
                </Button>
              )}
            </Empty>
          ) : (
            <ModSectionList
              sections={sections}
              collapsed={collapsed}
              includedIds={includedSet}
              excludedIds={excludedSet}
              ownedIds={ownedCopies}
              onToggle={toggleKeepingHeaderInPlace}
              renderCard={mod => {
                const copies = ownedCopies.get(mod.id) ?? 0
                const unsold = unsoldIds.has(mod.id)
                const state = includedSet.has(mod.id) ? 'included' : excludedSet.has(mod.id) ? 'banned' : !picks && copies > 0 ? 'owned' : 'none'
                return (
                  <ModCard
                    key={mod.id}
                    id={mod.id}
                    name={mod.name}
                    shortName={mod.short_name}
                    shortNameStyle={shortNameStyle}
                    icon={mod.icon}
                    cutout={mod.cutout}
                    iconSize={iconSize}
                    meta={zoomLabel(mod)}
                    state={state}
                    cannotRequireReason={picks?.blockedIds.has(mod.id) ? blockedTitle : undefined}
                    banLabel={state === 'banned' ? unbanLabel : banLabel}
                    onPick={picks?.onToggleInclude ?? onToggleOwned}
                    onBan={picks?.onToggleExclude}
                    ownedNote={copies > 0 ? t('gallery.owned_count', { count: copies }) : undefined}
                    unsoldNote={unsold ? unsoldLabel : undefined}
                    unsoldReason={unsold ? unsoldTitle : undefined}
                    ownLabel={copies > 0 ? disownLabel : ownLabel}
                    onOwn={picks && onToggleOwned}
                  />
                )
              }}
            />
          )}
        </div>
      </div>
    </Modal>
  )
}
