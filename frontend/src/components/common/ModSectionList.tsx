import type { CSSProperties, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { ModInfo } from '../../api/client'
import { BagIcon, CheckIcon, ChevronIcon, CloseIcon } from '../icons'
import { countIn, type ModSection } from './modSections'
import { RuleTag } from './RuleTag'

interface ModSectionListProps {
  sections: readonly ModSection<ModInfo>[]
  depth?: number
  collapsed: ReadonlySet<string>
  includedIds: ReadonlySet<string>
  excludedIds: ReadonlySet<string>
  ownedIds: Pick<ReadonlySet<string>, 'has'>
  onToggle: (key: string, header: HTMLElement) => void
  renderCard: (mod: ModInfo) => ReactNode
}

export function ModSectionList({ sections, depth = 0, ...shared }: ModSectionListProps) {
  const { t } = useTranslation()
  const { collapsed, includedIds, excludedIds, ownedIds, onToggle, renderCard } = shared
  return sections.map(section => {
    const { key, name, count, ownMods, children } = section
    const open = !collapsed.has(key)
    const included = countIn(section, includedIds)
    const excluded = countIn(section, excludedIds)
    const owned = countIn(section, ownedIds)
    const selected = [
      ...(included + excluded > 0 ? [t('gallery.mods_selected', { included, excluded })] : []),
      ...(owned > 0 ? [t('summary.owned', { count: owned })] : []),
    ].join(', ')
    return (
      <div key={key} className="mod-section" data-depth={depth} style={{ '--mod-depth': depth } as CSSProperties}>
        <div role="heading" aria-level={depth + 2} className="mod-section-header">
          <button type="button" aria-expanded={open} onClick={e => onToggle(key, e.currentTarget)}>
            <ChevronIcon rotate={open ? 0 : -90} />
            <span className="mod-section-name">{name}</span>
            <span className="mod-section-count">{count}</span>
            {included + excluded + owned > 0 && (
              <span role="img" className="mod-section-picks" aria-label={selected} title={selected}>
                {included > 0 && <RuleTag rule="required" icon={<CheckIcon />}>{included}</RuleTag>}
                {excluded > 0 && <RuleTag rule="banned" icon={<CloseIcon />}>{excluded}</RuleTag>}
                {owned > 0 && <RuleTag rule="owned" icon={<BagIcon />}>{owned}</RuleTag>}
              </span>
            )}
          </button>
        </div>
        {open && ownMods.length > 0 && <div className="wg-grid">{ownMods.map(renderCard)}</div>}
        {open && children.length > 0 && (
          <div className="mod-subsections">
            <ModSectionList sections={children} depth={depth + 1} {...shared} />
          </div>
        )}
      </div>
    )
  })
}
