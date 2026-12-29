import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfigProvider, Table, Space, Segmented, Button, Typography, Tooltip, Grid, theme } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { BanIcon, CollapseAllIcon, CopyIcon, ExpandAllIcon, LockIcon, UnlockIcon } from '../icons'
import { ItemRow, ItemNameCell, TraderIcon } from '../ItemRow'
import { PartPrice, Stat } from './Stat'
import { EftforgeButton } from './EftforgeButton'
import { partitionManifest } from './manifest'
import { buildManifestTree, collectExpandableKeys } from './manifestTree'
import { MANIFEST_VIEWS, type ManifestView } from './manifestView'
import { ManifestTree } from './ManifestTreeView'
import { PanelLabel } from './PanelLabel'
import { RichTip } from './RichTip'
import type { OptimizeResponse, ItemDetail } from '../../api/client'
import { isShownTedDelta } from '../../solver/trueErgo'

const { Text } = Typography
const EMPTY_SET: ReadonlySet<string> = new Set()

const TOOLBAR_CONTROL = { controlHeightSM: 28, borderRadiusSM: 6 }
const toolbarTheme = { components: { Button: { ...TOOLBAR_CONTROL, defaultShadow: 'none' }, Segmented: { ...TOOLBAR_CONTROL, borderRadiusXS: 4 } } }

const MOBILE_WIDTH = { item: 148, price: 92, trader: 116 }
const DESKTOP_WIDTH = { item: undefined, price: 110, trader: 140 }
const FLEXIBLE_COLUMN_MIN_WIDTH = 240

interface BuildManifestProps {
  result: OptimizeResponse
  viewMode: ManifestView
  onViewModeChange: (v: ManifestView) => void
  onCopy?: () => void
  weaponId?: string
  lockedIds?: string[]
  excludedIds?: string[]
  onToggleLock?: (id: string) => void
  onToggleExclude?: (id: string) => void
  /** The build was asked for with TrueErgo: the table shows what each part does to TED. */
  showTed?: boolean
  roomy?: boolean
}

/**
 * The instance-aware build manifest: one row per installed OCCURRENCE (repeated templates are separate rows, keyed by `instanceId`), split by the
 * occurrence's own acquisition: the occurrences the base preset supplies are on the preset card, everything else (purchased and owned) is listed
 * here. The Tree view shows the full assembly hierarchy from `slot_pairs` instead, with preset-supplied parents badged in place so attachment
 * chains never break.
 */
export function BuildManifest({
  result,
  viewMode,
  onViewModeChange,
  onCopy,
  weaponId,
  lockedIds,
  excludedIds,
  onToggleLock,
  onToggleExclude,
  showTed = false,
  roomy = false,
}: BuildManifestProps) {
  const { t } = useTranslation()
  const { token } = theme.useToken()
  const isMobile = !Grid.useBreakpoint().md
  const isTreeView = viewMode === 'tree'

  const [collapseState, setCollapseState] = useState<{ forResult: OptimizeResponse; ids: ReadonlySet<string> }>(() => ({
    forResult: result,
    ids: EMPTY_SET,
  }))
  const collapsedIds = collapseState.forResult === result ? collapseState.ids : EMPTY_SET

  const listedItems = useMemo(() => partitionManifest(result).listed, [result])
  const treeNodes = useMemo(() => (isTreeView ? buildManifestTree(result) : []), [isTreeView, result])
  const expandableKeys = useMemo(() => (isTreeView ? collectExpandableKeys(treeNodes) : []), [isTreeView, treeNodes])
  const allCollapsed = expandableKeys.length > 0 && expandableKeys.every(key => collapsedIds.has(key))

  const toggleCollapse = useCallback((instanceId: string) => {
    setCollapseState(prev => {
      const base = prev.forResult === result ? prev.ids : EMPTY_SET
      const next = new Set(base)
      if (next.has(instanceId)) next.delete(instanceId)
      else next.add(instanceId)
      return { forResult: result, ids: next }
    })
  }, [result])

  const handleToggleExpandAll = useCallback(() => {
    setCollapseState({
      forResult: result,
      ids: allCollapsed ? EMPTY_SET : new Set(expandableKeys),
    })
  }, [result, allCollapsed, expandableKeys])

  const width = isMobile ? MOBILE_WIDTH : DESKTOP_WIDTH
  const columns = useMemo<ColumnsType<ItemDetail>>(() => [
    {
      title: t('ui.table_item'),
      key: 'name',
      fixed: 'left',
      width: width.item,
      render: (_, record) => {
        const locked = lockedIds?.includes(record.id) ?? false
        const banned = excludedIds?.includes(record.id) ?? false
        return (
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 8px' }}>
            {(onToggleLock || onToggleExclude) && (
              <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                {onToggleLock && (
                  <Button
                    size="small"
                    type="text"
                    icon={locked ? <LockIcon style={{ color: token.colorPrimary }} /> : <UnlockIcon style={{ opacity: 0.3 }} />}
                    onClick={() => onToggleLock(record.id)}
                    title={t('ui.lock_tooltip')}
                    aria-label={`${t(locked ? 'ui.lock_action_tooltip_remove' : 'ui.lock_action_tooltip_add')}: ${record.name}`}
                    aria-pressed={locked}
                  />
                )}
                {onToggleExclude && (
                  <Button
                    size="small"
                    type="text"
                    danger={banned}
                    icon={<BanIcon style={banned ? undefined : { opacity: 0.3 }} />}
                    onClick={() => onToggleExclude(record.id)}
                    title={t('ui.exclude_tooltip')}
                    aria-label={`${t(banned ? 'ui.ban_action_tooltip_remove' : 'ui.ban_action_tooltip_add')}: ${record.name}`}
                    aria-pressed={banned}
                  />
                )}
              </div>
            )}
            <div style={{ flex: '1 1 120px', minWidth: 0 }}>
              <ItemNameCell item={record} />
            </div>
          </div>
        )
      },
    },
    {
      title: t('sidebar.price'),
      key: 'price',
      width: width.price,
      align: 'right',
      render: (_, record) => <PartPrice item={record} />,
    },
    {
      title: t('ui.table_trader'),
      key: 'trader',
      width: width.trader,
      render: (_, record) => <TraderIcon source={record.source} traderLevel={record.trader_level} compact barterRequirements={record.barter_requirements} />,
    },
    {
      title: t('sidebar.ergonomics'),
      dataIndex: 'ergonomics',
      key: 'ergonomics',
      width: 100,
      align: 'right',
      render: (val: number) => val !== 0 && <Stat kind="partErgo" value={val} />,
    },
    {
      title: t('item.recoil'),
      dataIndex: 'recoil_modifier',
      key: 'recoil',
      width: 100,
      align: 'right',
      render: (val: number) => val !== 0 && <Stat kind="partRecoil" value={val} />,
    },
    ...(showTed ? [{
      title: <Tooltip title={<RichTip>{t('ui.ted_part_tooltip')}</RichTip>}>{t('ui.ted_part_label')}</Tooltip>,
      dataIndex: 'ted_delta',
      key: 'ted_delta',
      width: 80,
      align: 'right' as const,
      render: (delta?: number) => isShownTedDelta(delta) && <Stat kind="partTed" value={delta} />,
    }] : []),
    {
      title: t('ui.weight_label'),
      dataIndex: 'weight',
      key: 'weight',
      width: 90,
      align: 'right',
      render: (val?: number) => val ? <Stat kind="weight" value={val} /> : null,
    },
    {
      title: t('ui.table_category'),
      key: 'category',
      width: roomy ? '20%' : 130,
      render: (_, { handbook_categories: path, category }) => (
        <Text type="secondary" style={{ fontSize: 12 }}>
          {roomy && path && path.length > 1 ? path.slice(0, -1).toReversed().join(' > ') : path?.[0] ?? category?.split(/->|>|\//).pop()?.trim()}
        </Text>
      ),
    },
  ], [t, token, width, roomy, showTed, lockedIds, excludedIds, onToggleLock, onToggleExclude])
  const tableWidth = columns.reduce((sum, column) => sum + (typeof column.width === 'number' ? column.width : FLEXIBLE_COLUMN_MIN_WIDTH), 0)

  const viewLabel: Record<ManifestView, string> = { detailed: t('ui.detailed'), tree: t('ui.tree_view'), table: t('ui.table_view') }
  const toolbar = (
    <div className="band band-raised" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
      <PanelLabel title={t('ui.build_manifest')} />
      <ConfigProvider theme={toolbarTheme}>
        <Space wrap size="small">
          <EftforgeButton weaponId={weaponId} placements={result.slot_pairs} />
          {onCopy && <Button size="small" icon={<CopyIcon />} onClick={onCopy}>{t('ui.copy_btn')}</Button>}
          {expandableKeys.length > 0 && (
            <Tooltip title={allCollapsed ? t('ui.expand_all') : t('ui.collapse_all')}>
              <Button
                size="small"
                type="text"
                icon={allCollapsed ? <ExpandAllIcon /> : <CollapseAllIcon />}
                onClick={handleToggleExpandAll}
                aria-label={allCollapsed ? t('ui.expand_all') : t('ui.collapse_all')}
              />
            </Tooltip>
          )}
          <Segmented<ManifestView>
            size="small"
            aria-label={t('ui.build_manifest')}
            style={{ boxShadow: `inset 0 0 0 1px ${token.colorBorder}` }}
            value={viewMode}
            onChange={onViewModeChange}
            options={MANIFEST_VIEWS.map(value => ({ value, label: viewLabel[value] }))}
          />
        </Space>
      </ConfigProvider>
    </div>
  )

  const renderContent = () => {
    if (viewMode === 'table') {
      return (
        <Table<ItemDetail>
          dataSource={listedItems}
          columns={columns}
          rowKey="instanceId"
          pagination={false}
          size="small"
          scroll={{ x: tableWidth }}
        />
      )
    }
    if (isTreeView) {
      return (
        <ManifestTree
          nodes={treeNodes}
          collapsedIds={collapsedIds}
          onToggleCollapse={toggleCollapse}
          lockedIds={lockedIds}
          excludedIds={excludedIds}
          onToggleLock={onToggleLock}
          onToggleExclude={onToggleExclude}
        />
      )
    }
    return (
      <div className="part-grid">
        {listedItems.map(item => (
          <ItemRow
            key={item.instanceId}
            item={item}
            lockedIds={lockedIds}
            excludedIds={excludedIds}
            onToggleLock={onToggleLock}
            onToggleExclude={onToggleExclude}
          />
        ))}
      </div>
    )
  }

  const isEmpty = isTreeView ? treeNodes.length === 0 : listedItems.length === 0

  return (
    <>
      {toolbar}
      <div className="band-rows">
        {isEmpty ? <Text type="secondary" style={{ display: 'block', padding: '12px 16px' }}>{t('ui.none')}</Text> : renderContent()}
      </div>
    </>
  )
}
