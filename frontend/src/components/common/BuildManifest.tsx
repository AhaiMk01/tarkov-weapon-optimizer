import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Table, Card, Space, Segmented, Button, Typography, Tag, Checkbox, Tooltip, Grid, theme } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import {
  CopyOutlined,
  LockOutlined,
  UnlockOutlined,
  StopOutlined,
  ApartmentOutlined,
  PlusSquareOutlined,
  MinusSquareOutlined,
} from '@ant-design/icons'
import { ItemRow, ItemNameCell, TraderIcon } from '../ItemRow'
import { priceCell } from '../priceCell'
import { TedTag } from '../TedTag'
import { EftforgeButton } from './EftforgeButton'
import { partitionManifest } from './manifest'
import { buildManifestTree, collectExpandableKeys, toTableTreeData } from './manifestTree'
import type { ManifestTableTreeRow } from './manifestTree'
import { ManifestTree } from './ManifestTreeView'
import type { OptimizeResponse, ItemDetail } from '../../api/client'

const { Text } = Typography
const EMPTY_SET: ReadonlySet<string> = new Set()

const MOBILE_WIDTH = { item: 150, price: 96, trader: 110 }
const DESKTOP_WIDTH = { item: undefined, price: 110, trader: 120 }
const DESKTOP_ITEM_MIN_WIDTH = 240

interface BuildManifestProps {
  result: OptimizeResponse
  viewMode: 'detailed' | 'compact' | 'table'
  onViewModeChange: (v: 'detailed' | 'compact' | 'table') => void
  treeView?: boolean
  onTreeViewChange?: (v: boolean) => void
  onCopy?: () => void
  weaponId?: string
  lockedIds?: string[]
  excludedIds?: string[]
  onToggleLock?: (id: string) => void
  onToggleExclude?: (id: string) => void
  /** The build was asked for with TrueErgo: the table shows what each part does to TED. */
  showTed?: boolean
}

type ManifestTableRow = ItemDetail & {
  fromPreset?: boolean
  children?: ManifestTableTreeRow[]
}

const itemGridStyle = (viewMode: 'detailed' | 'compact' | 'table'): React.CSSProperties => ({
  display: 'grid',
  gridTemplateColumns: `repeat(auto-fit, minmax(max(${viewMode === 'compact' ? 'calc(33.33% - 8px)' : 'calc(50% - 4px)'}, min(100%, ${viewMode === 'compact' ? 560 : 640}px)), 1fr))`,
  gap: 8,
})

/**
 * The instance-aware build manifest: one row per installed OCCURRENCE (repeated templates are separate rows, keyed by `instanceId`), split by the
 * occurrence's own acquisition: the occurrences the base preset supplies are on the preset card, everything else (purchased and owned) is listed
 * here. When Tree view is toggled on, the full assembly hierarchy from `slot_pairs` is shown across Detailed, Compact, and Table views with
 * preset-supplied parents badged in place so attachment chains never break.
 */
export function BuildManifest({
  result,
  viewMode,
  onViewModeChange,
  treeView,
  onTreeViewChange,
  onCopy,
  weaponId,
  lockedIds,
  excludedIds,
  onToggleLock,
  onToggleExclude,
  showTed = false,
}: BuildManifestProps) {
  const { t } = useTranslation()
  const { token } = theme.useToken()
  const isMobile = !Grid.useBreakpoint().md
  const [internalTreeView, setInternalTreeView] = useState(false)
  const isTreeView = treeView ?? internalTreeView
  const setTreeView = onTreeViewChange ?? setInternalTreeView

  const [collapseState, setCollapseState] = useState<{ forResult: OptimizeResponse; ids: ReadonlySet<string> }>(() => ({
    forResult: result,
    ids: EMPTY_SET,
  }))
  const collapsedIds = collapseState.forResult === result ? collapseState.ids : EMPTY_SET

  const gridStyle = useMemo(() => itemGridStyle(viewMode), [viewMode])
  const listedItems = useMemo(() => partitionManifest(result).listed, [result])
  const treeNodes = useMemo(() => (isTreeView ? buildManifestTree(result) : []), [isTreeView, result])
  const expandableKeys = useMemo(() => (isTreeView ? collectExpandableKeys(treeNodes) : []), [isTreeView, treeNodes])
  const tableTreeData = useMemo(() => (isTreeView && viewMode === 'table' ? toTableTreeData(treeNodes) : []), [isTreeView, viewMode, treeNodes])
  const expandedRowKeys = useMemo(
    () => expandableKeys.filter(key => !collapsedIds.has(key)),
    [expandableKeys, collapsedIds],
  )
  const allCollapsed = expandableKeys.length > 0 && expandedRowKeys.length === 0

  const toggleCollapse = useCallback((instanceId: string) => {
    setCollapseState(prev => {
      const base = prev.forResult === result ? prev.ids : EMPTY_SET
      const next = new Set(base)
      if (next.has(instanceId)) next.delete(instanceId)
      else next.add(instanceId)
      return { forResult: result, ids: next }
    })
  }, [result])

  const handleTableExpand = useCallback((expanded: boolean, record: ManifestTableRow) => {
    setCollapseState(prev => {
      const base = prev.forResult === result ? prev.ids : EMPTY_SET
      const next = new Set(base)
      if (expanded) next.delete(record.instanceId)
      else next.add(record.instanceId)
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
  const columns = useMemo<ColumnsType<ManifestTableRow>>(() => [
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
                    icon={locked ? <LockOutlined style={{ color: token.colorPrimary }} /> : <UnlockOutlined style={{ opacity: 0.3 }} />}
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
                    icon={<StopOutlined style={banned ? undefined : { opacity: 0.3 }} />}
                    onClick={() => onToggleExclude(record.id)}
                    title={t('ui.exclude_tooltip')}
                    aria-label={`${t(banned ? 'ui.ban_action_tooltip_remove' : 'ui.ban_action_tooltip_add')}: ${record.name}`}
                    aria-pressed={banned}
                  />
                )}
              </div>
            )}
            <div style={{ flex: '1 1 120px', minWidth: 0, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '2px 8px' }}>
              <ItemNameCell item={record} />
              {record.fromPreset && (
                <Tag color="blue" title={t('ui.acq_preset_tooltip')} style={{ margin: 0, fontSize: 11, lineHeight: '18px' }}>
                  {t('ui.acq_preset')}
                </Tag>
              )}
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
      render: (_, record) => <Tag color="gold" style={{ margin: 0, fontWeight: 600, whiteSpace: 'normal' }}>{priceCell(record)}</Tag>,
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
      render: (val: number) => val !== 0 ? <Tag color={val > 0 ? 'blue' : 'red'} style={{ margin: 0 }}>{val > 0 ? '+' : ''}{val}</Tag> : null,
    },
    {
      title: t('ui.vert_recoil'),
      dataIndex: 'recoil_modifier',
      key: 'recoil',
      width: 100,
      align: 'right',
      render: (val: number) => val !== 0 ? <Tag color={val < 0 ? 'green' : 'red'} style={{ margin: 0 }}>{(val * 100).toFixed(1)}%</Tag> : null,
    },
    ...(showTed ? [{
      title: t('ui.ted_part_label'),
      key: 'ted_delta',
      width: 80,
      align: 'right' as const,
      render: (_: unknown, record: ManifestTableRow) => <TedTag item={record} style={{ margin: 0 }} />,
    }] : []),
    {
      title: t('ui.weight_label'),
      dataIndex: 'weight',
      key: 'weight',
      width: 90,
      align: 'right',
      render: (val: number) => val ? <Tag color="cyan" style={{ margin: 0 }}>{val.toFixed(2)}kg</Tag> : null,
    },
    {
      title: t('ui.table_category'),
      key: 'category',
      width: 130,
      render: (_, record) => <Text type="secondary" style={{ fontSize: 12 }}>{record.handbook_categories?.[0] ?? record.category?.split(/->|>|\//).pop()?.trim()}</Text>,
    },
  ], [t, token, width, showTed, lockedIds, excludedIds, onToggleLock, onToggleExclude])
  const tableWidth = columns.reduce((sum, column) => sum + Number(column.width ?? DESKTOP_ITEM_MIN_WIDTH), 0)

  const titleContent = (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', flexWrap: 'wrap', gap: 8 }}>
      <span style={{ userSelect: 'none' }}>{t('ui.build_manifest')}</span>
      <Space wrap size="small">
        <EftforgeButton weaponId={weaponId} placements={result.slot_pairs} />
        {onCopy && <Button size="small" icon={<CopyOutlined />} onClick={onCopy}>{t('ui.copy_btn')}</Button>}
        <Tooltip title={t('ui.tree_view_tooltip')}>
          <Checkbox
            checked={isTreeView}
            onChange={(e) => setTreeView(e.target.checked)}
            style={{ userSelect: 'none', fontWeight: 400, fontSize: 12, marginInlineEnd: 0 }}
          >
            <Space size={4}>
              <ApartmentOutlined />
              <span>{t('ui.tree_view')}</span>
            </Space>
          </Checkbox>
        </Tooltip>
        {isTreeView && expandableKeys.length > 0 && (
          <Tooltip title={allCollapsed ? t('ui.expand_all') : t('ui.collapse_all')}>
            <Button
              size="small"
              type="text"
              icon={allCollapsed ? <PlusSquareOutlined /> : <MinusSquareOutlined />}
              onClick={handleToggleExpandAll}
              aria-label={allCollapsed ? t('ui.expand_all') : t('ui.collapse_all')}
            />
          </Tooltip>
        )}
        <Segmented
          size="small"
          aria-label={t('ui.build_manifest')}
          value={viewMode}
          onChange={(v) => onViewModeChange(v as BuildManifestProps['viewMode'])}
          options={[
            { label: t('ui.detailed'), value: 'detailed' },
            { label: t('ui.compact'), value: 'compact' },
            { label: t('ui.table_view'), value: 'table' },
          ]}
        />
      </Space>
    </div>
  )

  const renderContent = () => {
    if (viewMode === 'table') {
      return (
        <Table<ManifestTableRow>
          dataSource={isTreeView ? tableTreeData : listedItems}
          columns={columns}
          rowKey="instanceId"
          pagination={false}
          size="small"
          scroll={{ x: tableWidth }}
          expandable={isTreeView ? {
            expandedRowKeys,
            onExpand: handleTableExpand,
            indentSize: isMobile ? 6 : 20,
          } : undefined}
        />
      )
    }
    if (isTreeView) {
      return (
        <ManifestTree
          nodes={treeNodes}
          compactMode={viewMode === 'compact'}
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
      <div style={gridStyle}>
        {listedItems.map(item => (
          <ItemRow
            key={item.instanceId}
            item={item}
            compactMode={viewMode === 'compact'}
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
    <Card title={titleContent} size="small" styles={{ body: { padding: viewMode === 'table' ? 0 : undefined } }}>
      <div>
        {!isEmpty && renderContent()}
        {isEmpty && <Text type="secondary" style={{ padding: '16px 24px', display: 'block' }}>{t('ui.none')}</Text>}
      </div>
    </Card>
  )
}
