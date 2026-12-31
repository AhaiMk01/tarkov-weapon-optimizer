import { useTranslation } from 'react-i18next'
import { Button, Tag, Tooltip, Typography } from 'antd'
import type { ItemDetail, PresetDetail } from '../../api/client'
import { BanIcon, ChevronIcon, LockIcon, NutIcon, UnlockIcon } from '../icons'
import { ItemStats, ItemTooltip, TraderIcon } from '../ItemRow'
import { CopyName } from './CopyName'
import { PartIcon } from './PartIcon'
import { usePicture } from './usePicture'
import { PartPrice, Stat } from './Stat'
import { PresetTooltipContent } from './UsingPresetCard'
import { collectExpandableKeys, toggleCollapsed, type ManifestTreeNode, type ManifestTreeRoot } from './manifestTree'
import { useCopyText } from './useCopyText'

const { Text } = Typography

interface RuleProps {
  lockedIds?: string[]
  excludedIds?: string[]
  onToggleLock?: (id: string) => void
  onToggleExclude?: (id: string) => void
}

interface CollapseProps {
  collapsedIds: ReadonlySet<string>
  onCollapsedChange: (ids: ReadonlySet<string>) => void
}

type TreeProps = RuleProps & CollapseProps

function BranchToggle({ id, name, collapsedIds, onCollapsedChange }: CollapseProps & { id: string; name: string }) {
  const { t } = useTranslation()
  const open = !collapsedIds.has(id)
  const label = t(open ? 'ui.collapse_branch' : 'ui.expand_branch')
  return (
    <Tooltip title={label} placement="topLeft">
      <Button
        className="tree-toggle"
        size="small"
        type="text"
        icon={<ChevronIcon rotate={open ? 0 : -90} />}
        onClick={() => onCollapsedChange(toggleCollapsed(collapsedIds, id))}
        aria-expanded={open}
        aria-label={`${label}: ${name}`}
      />
    </Tooltip>
  )
}

function RuleButtons({ item, lockedIds, excludedIds, onToggleLock, onToggleExclude }: RuleProps & { item: ItemDetail }) {
  const { t } = useTranslation()
  if (!onToggleLock && !onToggleExclude) return null
  const locked = lockedIds?.includes(item.id) ?? false
  const banned = excludedIds?.includes(item.id) ?? false
  const lockLabel = t(locked ? 'ui.lock_action_tooltip_remove' : 'ui.lock_action_tooltip_add')
  const banLabel = t(banned ? 'ui.ban_action_tooltip_remove' : 'ui.ban_action_tooltip_add')
  return (
    <div className="tree-rules">
      {onToggleLock && (
        <Tooltip title={lockLabel} placement="topRight">
          <Button
            size="small"
            type={locked ? 'primary' : 'text'}
            icon={locked ? <LockIcon /> : <UnlockIcon />}
            onClick={() => onToggleLock(item.id)}
            aria-label={`${lockLabel}: ${item.name}`}
            aria-pressed={locked}
          />
        </Tooltip>
      )}
      {onToggleExclude && (
        <Tooltip title={banLabel} placement="topRight">
          <Button
            size="small"
            type={banned ? 'primary' : 'text'}
            danger={banned}
            icon={<BanIcon />}
            onClick={() => onToggleExclude(item.id)}
            aria-label={`${banLabel}: ${item.name}`}
            aria-pressed={banned}
          />
        </Tooltip>
      )}
    </div>
  )
}

function PartRow({ node, collapsedIds, onCollapsedChange, ...rules }: TreeProps & { node: ManifestTreeNode }) {
  const { t } = useTranslation()
  const copy = useCopyText()
  const { item, instanceId, fromPreset, descendantCount } = node
  const isBranch = descendantCount > 0
  const path = item.handbook_categories
  return (
    <div className="tree-row" data-branch={isBranch} data-open={isBranch && !collapsedIds.has(instanceId)}>
      {isBranch && <BranchToggle id={instanceId} name={item.name} collapsedIds={collapsedIds} onCollapsedChange={onCollapsedChange} />}
      <ItemTooltip item={item}>
        <PartIcon src={item.icon} cutout={item.cutout} alt={item.name} size={isBranch ? 40 : 36} fallback={<NutIcon />} />
      </ItemTooltip>
      <div className="tree-main">
        <div className="tree-name">
          <CopyName name={item.name} copy={copy} />
          {isBranch && <span className="tree-count" title={t('gallery.mods_count', { count: descendantCount })}>{descendantCount}</span>}
          {fromPreset && <Tag title={t('ui.acq_preset_tooltip')}>{t('ui.acq_preset')}</Tag>}
        </div>
        <div className="tree-meta">
          <Text type="secondary" title={path?.length ? path.toReversed().join(' > ') : item.category}>
            {path?.[0] ?? item.category?.split(/->|>|\//).pop()?.trim()}
          </Text>
          <ItemStats item={item} style={{ display: 'contents' }} />
          {item.weight ? <Stat kind="weight" value={item.weight} /> : null}
        </div>
      </div>
      <div className="tree-offer">
        {fromPreset ? <Stat kind="price" value={0} /> : (
          <>
            <PartPrice item={item} />
            <TraderIcon source={item.source} traderLevel={item.trader_level} size={20} barterRequirements={item.barter_requirements} />
          </>
        )}
      </div>
      <RuleButtons item={item} {...rules} />
    </div>
  )
}

function baseLabel(base: PresetDetail): string {
  if (base.acquisition.source === 'owned') return 'ui.acq_owned'
  return base.id === base.receiver_id ? 'ui.naked_receiver' : 'ui.base_preset_used'
}

function WeaponRow({ tree, collapsedIds, onCollapsedChange }: CollapseProps & { tree: ManifestTreeRoot }) {
  const { t } = useTranslation()
  const copy = useCopyText()
  const { base, children, descendantCount, instanceId } = tree
  const picture = usePicture(base?.icon, base?.cutout)
  const name = base?.name ?? t('ui.naked_receiver')
  const branchIds = collectExpandableKeys(children)
  const isBranch = descendantCount > 0
  return (
    <div className="tree-row tree-weapon" data-open={isBranch && !collapsedIds.has(instanceId)}>
      {isBranch && <BranchToggle id={instanceId} name={name} collapsedIds={collapsedIds} onCollapsedChange={onCollapsedChange} />}
      {picture.src && base && (
        <Tooltip title={<PresetTooltipContent preset={base} />}>
          <img {...picture} className={`tree-weapon-image ${picture.className ?? ''}`} alt="" />
        </Tooltip>
      )}
      <div className="tree-main">
        <div className="tree-name"><CopyName name={name} copy={copy} /></div>
        <div className="tree-meta">
          {base && <Tag>{t(baseLabel(base))}</Tag>}
          <span className="tree-count">{t('gallery.mods_count', { count: descendantCount })}</span>
          {branchIds.length > 0 && (
            <span className="tree-all">
              <Button size="small" type="link" onClick={() => onCollapsedChange(new Set())}>{t('ui.expand_all')}</Button>
              <Button size="small" type="link" onClick={() => onCollapsedChange(new Set(branchIds))}>{t('ui.collapse_all')}</Button>
            </span>
          )}
        </div>
      </div>
      {base?.acquisition.source === 'offer' && (
        <div className="tree-offer">
          <Stat kind="price" value={base.price} />
          <TraderIcon source={base.source} traderLevel={base.trader_level} size={20} barterRequirements={base.barter_requirements} />
        </div>
      )}
    </div>
  )
}

function PartList({ nodes, ...props }: TreeProps & { nodes: readonly ManifestTreeNode[] }) {
  return (
    <ul className="tree-parts" data-deep={nodes[0].depth > 4}>
      {nodes.map(node => (
        <li key={node.instanceId} className="tree-node">
          <PartRow node={node} {...props} />
          {node.children.length > 0 && !props.collapsedIds.has(node.instanceId) && <PartList nodes={node.children} {...props} />}
        </li>
      ))}
    </ul>
  )
}

export function ManifestTreeView({ tree, ...props }: TreeProps & { tree: ManifestTreeRoot }) {
  return (
    <div className="manifest-tree tree-node">
      <WeaponRow tree={tree} collapsedIds={props.collapsedIds} onCollapsedChange={props.onCollapsedChange} />
      {tree.children.length > 0 && !props.collapsedIds.has(tree.instanceId) && <PartList nodes={tree.children} {...props} />}
    </div>
  )
}
