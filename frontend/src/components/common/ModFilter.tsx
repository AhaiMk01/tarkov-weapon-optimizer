import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Select, Space, Button, Divider, theme, Typography } from 'antd'
import type { RefSelectProps } from 'antd'
import { CloseIcon, GridIcon, MinusIcon, PlusIcon, SearchIcon } from '../icons'
import type { ModInfo, ModCompatibility, ModCategoryOption } from '../../api/client'
import { ModGallery } from './ModGallery'
import { OwnedPartList, UnsoldRequiredParts } from './OwnedParts'
import { PartOption } from './PartOption'
import { copiesOf } from './partRules'
import { tabThroughOptions } from './optionTabbing'
import { computeBlockedModIds } from './modBlocking'
import { ResetButton } from './ResetButton'
import { RuleTag } from './RuleTag'
import { PanelLabel } from './PanelLabel'
import { CollapsibleSection } from './Section'
import { modFilterSummary } from './panelSummary'
import { partMatcher, searchMatcher } from './searchMatch'
import { FocusTooltip } from './FocusTooltip'

const { useToken } = theme
const { Text } = Typography

const hintStyle = { fontSize: 12, lineHeight: 1.45, display: 'block' as const }

interface ModFilterProps {
  availableMods: ModInfo[]
  modCompat?: ModCompatibility
  loadingMods: boolean
  modCategoryOptions: ModCategoryOption[]
  includedCategories: string[]
  excludedCategories: string[]
  onIncludedCategoriesChange: (v: string[]) => void
  onExcludedCategoriesChange: (v: string[]) => void
  includedModIds: string[]
  excludedModIds: string[]
  onIncludedModIdsChange: (v: string[]) => void
  onExcludedModIdsChange: (v: string[]) => void
  /** Move one part in/out of required / banned, keeping the two lists disjoint.
   *  Owned by App so the build manifest's lock/ban buttons follow the same rule. */
  onToggleModInclude: (id: string) => void
  onToggleModExclude: (id: string) => void
  ownedModIds: string[]
  onOwnedModIdsChange: (v: string[]) => void
  onToggleModOwned: (id: string) => void
  unsoldIds: ReadonlySet<string>
  categorySearch: string
  onCategorySearchChange: (v: string) => void
  modSearch: string
  onModSearchChange: (v: string) => void
}

/**
 * A chosen category or part. The label is a button that flips it between
 * required and banned; the close icon is a button too, because antd's own is a
 * bare span that keyboard users cannot reach. `canToggle` is false for a banned
 * part that can no longer be required.
 */
function ToggleTag({ banned, label, name, canToggle, onToggle, onClose }: {
  banned: boolean
  label: string
  name: string
  canToggle: boolean
  onToggle: () => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const tip = t(banned ? 'ui.tag_tip_to_require' : 'ui.tag_tip_to_ban')
  return (
    <RuleTag
      rule={banned ? 'banned' : 'required'}
      closable
      closeIcon={
        <button
          type="button"
          aria-label={t('ui.remove_tag', { name })}
          style={{ padding: 0, border: 0, background: 'none', font: 'inherit', lineHeight: 'inherit' }}
        >
          <CloseIcon />
        </button>
      }
      onClose={onClose}
    >
  {canToggle ? (
    <FocusTooltip title={tip}>
      <button
        type="button"
        aria-label={`${name}: ${tip}`}
        onClick={onToggle}
        style={{ padding: 0, border: 0, background: 'none', font: 'inherit', color: 'inherit', cursor: 'pointer' }}
      >
        {label}
      </button>
    </FocusTooltip>
  ) : label}
</RuleTag>
  )
}

export function ModFilter({
  availableMods,
  modCompat,
  loadingMods,
  modCategoryOptions,
  includedCategories,
  excludedCategories,
  onIncludedCategoriesChange,
  onExcludedCategoriesChange,
  includedModIds,
  excludedModIds,
  onIncludedModIdsChange,
  onExcludedModIdsChange,
  onToggleModInclude,
  onToggleModExclude,
  ownedModIds,
  onOwnedModIdsChange,
  onToggleModOwned,
  unsoldIds,
  categorySearch,
  onCategorySearchChange,
  modSearch,
  onModSearchChange,
}: ModFilterProps) {
  const { t } = useTranslation()
  const { token } = useToken()
  const [galleryOpen, setGalleryOpen] = useState(false)
  const searchRef = useRef<RefSelectProps>(null)
  const optionsRef = useRef<HTMLDivElement>(null)
  const activeOptionRef = useRef<string | null>(null)

  // One blocked set for both ways of requiring a part, so the dropdown cannot
  // add something the gallery has greyed out.
  const blockedIds = useMemo(
() => computeBlockedModIds(modCompat, includedModIds, availableMods),
[modCompat, includedModIds, availableMods],
  )

  const matchesModSearch = partMatcher(modSearch)
  const searchedMods = modSearch ? availableMods.filter(m => matchesModSearch(m) && !includedModIds.includes(m.id) && !excludedModIds.includes(m.id)).slice(0, 10) : []

  const leaveSearch = () => {
    onModSearchChange('')
    searchRef.current?.focus()
  }
  const requireFromSearch = (id: string) => {
    onIncludedModIdsChange([...includedModIds, id])
    leaveSearch()
  }
  const banFromSearch = (id: string) => {
    onExcludedModIdsChange([...excludedModIds, id])
    leaveSearch()
  }

  return (
<>
<CollapsibleSection
  label={<PanelLabel title={t('sidebar.include_exclude')} summary={modFilterSummary(includedModIds.length + includedCategories.length, excludedModIds.length + excludedCategories.length, new Set(ownedModIds).size, t)} />}
  extra={<ResetButton onReset={() => { onIncludedCategoriesChange([]); onExcludedCategoriesChange([]); onIncludedModIdsChange([]); onExcludedModIdsChange([]); onOwnedModIdsChange([]); onCategorySearchChange(''); onModSearchChange('') }} />}
>
      <Space orientation="vertical" style={{ width: '100%' }}>
        <Text type="secondary" style={hintStyle}>
          {t('sidebar.mod_filter_categories_hint')}
        </Text>
        <Select
          showSearch={{ searchIcon: <SearchIcon /> }}
          style={{ width: '100%' }}
          aria-label={t('sidebar.require_categories')}
          placeholder={t('sidebar.require_categories')}
          allowClear
          value={null}
          searchValue={categorySearch}
          onSearch={onCategorySearchChange}
          onSelect={(id) => {
            if (!id) return
            if (!includedCategories.includes(id) && !excludedCategories.includes(id)) {
              onIncludedCategoriesChange([...includedCategories, id])
            }
            onCategorySearchChange('')
          }}
          options={modCategoryOptions.map(o => ({
            value: o.id,
            label: (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>{o.name}</span>
                <Space size={4}>
                  {!includedCategories.includes(o.id) && !excludedCategories.includes(o.id) && (
                    <>
                      <Button size="small" type="text" icon={<PlusIcon />} aria-label={`${t('ui.lock_action_tooltip_add')}: ${o.name}`} onClick={(e) => { e.stopPropagation(); onIncludedCategoriesChange([...includedCategories, o.id]); onCategorySearchChange('') }} style={{ color: token.colorPrimary }} />
                      <Button size="small" type="text" icon={<MinusIcon />} aria-label={`${t('ui.ban_action_tooltip_add')}: ${o.name}`} onClick={(e) => { e.stopPropagation(); onExcludedCategoriesChange([...excludedCategories, o.id]); onCategorySearchChange('') }} style={{ color: token.colorError }} />
                    </>
                  )}
                </Space>
              </div>
            ),
            name: o.name,
          }))}
          filterOption={(input, option) => searchMatcher(input)(option?.name)}
        />
        <Space wrap>
          {includedCategories.map(catId => {
            const name = modCategoryOptions.find(o => o.id === catId)?.name || catId
            return (
              <ToggleTag
                key={catId}
                banned={false}
                label={`+ ${name}`}
                name={name}
                canToggle
                onToggle={() => { onIncludedCategoriesChange(includedCategories.filter(c => c !== catId)); onExcludedCategoriesChange([...excludedCategories, catId]) }}
                onClose={() => onIncludedCategoriesChange(includedCategories.filter(c => c !== catId))}
              />
            )
          })}
          {excludedCategories.map(catId => {
            const name = modCategoryOptions.find(o => o.id === catId)?.name || catId
            return (
              <ToggleTag
                key={catId}
                banned
                label={`- ${name}`}
                name={name}
                canToggle
                onToggle={() => { onExcludedCategoriesChange(excludedCategories.filter(c => c !== catId)); onIncludedCategoriesChange([...includedCategories, catId]) }}
                onClose={() => onExcludedCategoriesChange(excludedCategories.filter(c => c !== catId))}
              />
            )
          })}
        </Space>
        <Divider style={{ margin: '8px 0' }} />
        <Text type="secondary" style={hintStyle}>
          {t('sidebar.mod_filter_mods_hint')}
        </Text>
        <Button
          block
          icon={<GridIcon />}
          onClick={() => setGalleryOpen(true)}
          disabled={availableMods.length === 0}
          loading={loadingMods}
        >
          {t('gallery.browse_mods')}
        </Button>
        <div onKeyDownCapture={e => tabThroughOptions(e, searchRef.current, optionsRef.current, activeOptionRef.current)}>
          <Select
            ref={searchRef}
            // Every row stays in the page, so that Tab can reach its buttons.
            virtual={false}
            popupRender={menu => <div ref={optionsRef}>{menu}</div>}
            onActive={id => { activeOptionRef.current = id }}
            showSearch={{ searchIcon: <SearchIcon /> }}
            style={{ width: '100%' }}
            aria-label={t('sidebar.require_items')}
            placeholder={t('sidebar.require_items')}
            value={null}
            searchValue={modSearch}
            onSearch={onModSearchChange}
            onSelect={(v) => { if (v) { onIncludedModIdsChange([...includedModIds, v]); onModSearchChange('') } }}
            filterOption={false}
            notFoundContent={null}
            loading={loadingMods}
            options={searchedMods.map(m => ({ value: m.id, label: m.name, icon: m.icon, disabled: blockedIds.has(m.id) }))}
            optionRender={(option) => {
              const mod = searchedMods.find(m => m.id === option.value)
              if (!mod) return option.label
              return <PartOption mod={mod} cannotRequire={blockedIds.has(mod.id)} copies={copiesOf(ownedModIds, mod.id)} unsold={unsoldIds.has(mod.id)} onOwn={onToggleModOwned} onRequire={requireFromSearch} onBan={banFromSearch} />
            }}
          />
        </div>
        <Space wrap>
          {includedModIds.map(id => {
            const modName = availableMods.find(m => m.id === id)?.name ?? id
            return <ToggleTag key={id} banned={false} label={modName} name={modName} canToggle onToggle={() => onToggleModExclude(id)} onClose={() => onIncludedModIdsChange(includedModIds.filter(i => i !== id))} />
          })}
          {excludedModIds.map(id => {
            const modName = availableMods.find(m => m.id === id)?.name ?? id
            return <ToggleTag key={id} banned label={modName} name={modName} canToggle={!blockedIds.has(id)} onToggle={() => onToggleModInclude(id)} onClose={() => onExcludedModIdsChange(excludedModIds.filter(i => i !== id))} />
          })}
        </Space>
        <UnsoldRequiredParts parts={availableMods.filter(m => includedModIds.includes(m.id))} unsoldIds={unsoldIds} ownedModIds={ownedModIds} onToggleOwned={onToggleModOwned} />
        <OwnedPartList parts={availableMods} ownedModIds={ownedModIds} onOwnedModIdsChange={onOwnedModIdsChange} hint={t('sidebar.owned_parts_hint')} lock={{ includedModIds, blockedIds, onToggleInclude: onToggleModInclude }} />
      </Space>
    </CollapsibleSection>
    <ModGallery
      open={galleryOpen}
      onClose={() => setGalleryOpen(false)}
      mods={availableMods}
      loading={loadingMods}
      picks={{ blockedIds, includedIds: includedModIds, excludedIds: excludedModIds, onToggleInclude: onToggleModInclude, onToggleExclude: onToggleModExclude }}
      ownedIds={ownedModIds}
      unsoldIds={unsoldIds}
      onToggleOwned={onToggleModOwned}
      onClearAll={() => { onIncludedModIdsChange([]); onExcludedModIdsChange([]); onOwnedModIdsChange([]) }}
    />
    </>
  )
}
