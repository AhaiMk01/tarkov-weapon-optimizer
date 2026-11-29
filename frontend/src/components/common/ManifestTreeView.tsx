import { Button, Grid, Tooltip, theme } from 'antd'
import { DownOutlined, RightOutlined } from '@ant-design/icons'
import { useTranslation } from 'react-i18next'
import { ItemRow } from '../ItemRow'
import type { ManifestTreeNode } from './manifestTree'

interface ManifestTreeProps {
  nodes: readonly ManifestTreeNode[]
  compactMode: boolean
  collapsedIds: ReadonlySet<string>
  onToggleCollapse: (instanceId: string) => void
  lockedIds?: string[]
  excludedIds?: string[]
  onToggleLock?: (id: string) => void
  onToggleExclude?: (id: string) => void
}

const TOGGLE_W = 24
const TRUNK_CENTER = TOGGLE_W / 2

interface BranchListProps extends ManifestTreeProps {
  depth: number
}

function BranchList({
  nodes,
  depth,
  compactMode,
  collapsedIds,
  onToggleCollapse,
  lockedIds,
  excludedIds,
  onToggleLock,
  onToggleExclude,
}: BranchListProps) {
  const { t } = useTranslation()
  const { token } = theme.useToken()
  const screens = Grid.useBreakpoint()
  const isMobile = !screens.sm

  const rowGap = compactMode ? 2 : 6
  const indent = isMobile ? 20 : 28
  const lineX = TRUNK_CENTER - indent
  const branchW = indent - TRUNK_CENTER - 2
  const anyBranchHere = nodes.some(n => n.children.length > 0)

  return (
    <div
      role={depth === 0 ? 'tree' : 'group'}
      style={{ display: 'flex', flexDirection: 'column', gap: depth === 0 ? rowGap : 0 }}
    >
      {nodes.map((node, index) => {
        const hasChildren = node.children.length > 0
        const isCollapsed = hasChildren && collapsedIds.has(node.instanceId)
        const isExpanded = hasChildren && !isCollapsed
        const isLast = index === nodes.length - 1
        const showConnector = depth > 0

        return (
          <div
            key={node.instanceId}
            role="treeitem"
            aria-expanded={hasChildren ? isExpanded : undefined}
            style={{
              position: 'relative',
              paddingTop: showConnector ? rowGap : 0,
            }}
          >
            {/* Full-height vertical trunk connecting non-last siblings across any expanded subtree */}
            {showConnector && !isLast && (
              <span
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  left: lineX,
                  top: 0,
                  bottom: 0,
                  width: 1,
                  background: token.colorBorder,
                  pointerEvents: 'none',
                }}
              />
            )}

            {/* This node's own row (connector ticks target the vertical midpoint of this card, not its subtree) */}
            <div style={{ position: 'relative', display: 'flex', alignItems: 'stretch' }}>
              {showConnector && !isLast && (
                <span
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    left: lineX,
                    top: '50%',
                    width: branchW,
                    height: 1,
                    background: token.colorBorder,
                    pointerEvents: 'none',
                  }}
                />
              )}

              {showConnector && isLast && (
                <span
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    left: lineX,
                    top: -rowGap,
                    width: branchW,
                    height: `calc(50% + ${rowGap}px)`,
                    borderLeft: `1px solid ${token.colorBorder}`,
                    borderBottom: `1px solid ${token.colorBorder}`,
                    borderBottomLeftRadius: 6,
                    boxSizing: 'border-box',
                    pointerEvents: 'none',
                  }}
                />
              )}

              {/* Vertical stub connecting an expanded parent's chevron down into its children */}
              {isExpanded && (
                <span
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    left: TRUNK_CENTER,
                    top: 'calc(50% + 12px)',
                    bottom: 0,
                    width: 1,
                    background: token.colorBorder,
                    pointerEvents: 'none',
                  }}
                />
              )}

              {anyBranchHere && (
                <div
                  style={{
                    width: TOGGLE_W,
                    flexShrink: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 2,
                    marginRight: 4,
                  }}
                >
                  {hasChildren && (
                    <>
                      <Tooltip title={isCollapsed ? t('ui.expand_branch') : t('ui.collapse_branch')}>
                        <Button
                          size="small"
                          type="text"
                          icon={isCollapsed ? <RightOutlined style={{ fontSize: 11 }} /> : <DownOutlined style={{ fontSize: 11 }} />}
                          onClick={() => onToggleCollapse(node.instanceId)}
                          aria-expanded={isExpanded}
                          aria-label={`${isCollapsed ? t('ui.expand_branch') : t('ui.collapse_branch')}: ${node.item.name}`}
                          style={{
                            width: 22,
                            height: 22,
                            minWidth: 22,
                            padding: 0,
                            color: token.colorTextSecondary,
                          }}
                        />
                      </Tooltip>
                      {isCollapsed && (
                        <button
                          type="button"
                          onClick={() => onToggleCollapse(node.instanceId)}
                          title={t('ui.expand_branch')}
                          style={{
                            border: `1px solid ${token.colorBorderSecondary}`,
                            background: token.colorFillAlter,
                            color: token.colorTextSecondary,
                            borderRadius: 8,
                            fontSize: 10,
                            lineHeight: '14px',
                            padding: '0 4px',
                            cursor: 'pointer',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          +{node.descendantCount}
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}

              <div style={{ flex: 1, minWidth: 0 }}>
                <ItemRow
                  item={node.item}
                  compactMode={compactMode}
                  fromPreset={node.fromPreset}
                  lockedIds={lockedIds}
                  excludedIds={excludedIds}
                  onToggleLock={onToggleLock}
                  onToggleExclude={onToggleExclude}
                />
              </div>
            </div>

            {isExpanded && (
              <div style={{ paddingLeft: indent }}>
                <BranchList
                  nodes={node.children}
                  depth={depth + 1}
                  compactMode={compactMode}
                  collapsedIds={collapsedIds}
                  onToggleCollapse={onToggleCollapse}
                  lockedIds={lockedIds}
                  excludedIds={excludedIds}
                  onToggleLock={onToggleLock}
                  onToggleExclude={onToggleExclude}
                />
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

export function ManifestTree(props: ManifestTreeProps) {
  return <BranchList {...props} depth={0} />
}
