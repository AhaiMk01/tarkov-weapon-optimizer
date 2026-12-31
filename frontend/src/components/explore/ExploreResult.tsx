import { useLayoutEffect, useMemo, useRef, useState, type ComponentProps } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Drawer, Grid, Table, Typography, theme, type TableProps } from 'antd'
import { ChevronIcon, CloseIcon, ExploreIcon, OptimizeIcon, SuccessIcon, SwapIcon } from '../icons'
import { EmptyState } from '../common/EmptyState'
import { BuildSummary, type LoadProps } from '../common/BuildSummary'
import { BuildView } from '../common/BuildView'
import { PanelLabel } from '../common/PanelLabel'
import { CollapsibleSection } from '../common/Section'
import { EftforgeButton } from '../common/EftforgeButton'
import { ApproximateTag, PointStatusCard, StatusTag } from '../common/ResultStatus'
import { RecoveryCard } from '../common/RecoveryCard'
import { Stat } from '../common/Stat'
import type { ManifestView } from '../common/manifestView'
import type { RunAction } from '../common/RunButton'
import type { ExplorePoint, ExploreResponse, OptimizeResponse } from '../../api/client'
import { solvedTedOf } from '../../solver/loadedGun'
import { paletteColorAt, seriesPalette } from '../../theme/seriesPalette'
import { CoverageDetails, ExploreStatusCard } from './ExploreStatus'
import { FrontierChart } from './FrontierChart'
import { PinnedPoint } from './PinnedPoint'
import { WeaponLegend, WeaponSwatch } from './WeaponLegend'
import { ergoAxisOf } from './exploreAxis'
import { pointAsBuild, samePoint, tedLabelKey } from './exploreBuild'
import { hasNoBuildsUnderLimits, recoveryActionsOf } from './exploreLimits'
import type { AxisLimit, RecoveryId, SharedRequest } from './exploreLimits'
import { relaxationActionOf } from '../optimize/relaxation'
import type { ControlPatch, RelaxationContext } from '../optimize/relaxation'
import { cancelReasonOf, pointsOfRuns, runLineOf, settledResponseOf } from './exploreView'
import type { ExploreWeaponRun } from './exploreView'
import { showsExploreResults, type DiagnosisState, type ExploreState } from '../../runs/runState'

const { Text } = Typography
const { useToken } = theme

/** More weapons than this start closed on an ultrawide screen: every open row holds a table of its own. */
const MAX_WEAPONS_OPEN = 4

type RowExpandIconProps = ComponentProps<NonNullable<NonNullable<TableProps<{ name: string }>['components']>['ExpandIcon']>>

function RowExpandIcon({ expanded, expandable, onClick, record }: RowExpandIconProps) {
  const { t } = useTranslation()
  return expandable && (
    <Button
      type="text"
      size="small"
      icon={<ChevronIcon rotate={expanded ? 0 : -90} />}
      aria-expanded={expanded}
      aria-label={`${t(expanded ? 'ui.collapse_branch' : 'ui.expand_branch')}: ${record?.name}`}
      onClick={onClick}
    />
  )
}

const WEAPON_TABLE_COMPONENTS = { ExpandIcon: RowExpandIcon }

interface ExploreResultProps {
  /**
   * The latest request: one sweep per requested weapon, in order (the final response, or the live/retained snapshot of a run that is running or
   * did not finish), the weapons it asked for (denominator for n/m status) and the axis it left free.
   */
  run: ExploreState
  action: RunAction
  weaponId?: string
  sharedRequest: SharedRequest
  loadOf: (weaponId: string) => Pick<LoadProps, 'round'> | undefined
  axisLimit: AxisLimit | null
  onRecover: (id: RecoveryId) => void
  diagnosis: DiagnosisState | null
  relaxationContext: RelaxationContext
  onRelax: (patch: ControlPatch) => void
  onCopyBuild: (build: OptimizeResponse, weaponName: string) => void
  onOpenInOptimize: (build: OptimizeResponse, weaponId: string) => void
  viewMode: ManifestView
  onViewModeChange: (v: ManifestView) => void
}

function xKeyOf(tradeoff: 'price' | 'recoil' | 'ergo', tedAxis: boolean): 'ergo' | 'ted' | 'recoil_v' {
  return tradeoff === 'ergo' ? 'recoil_v' : tedAxis ? 'ted' : 'ergo'
}

export function ExploreResult({
  run,
  action,
  weaponId,
  sharedRequest,
  loadOf,
  axisLimit,
  onRecover,
  diagnosis,
  relaxationContext,
  onRelax,
  onCopyBuild,
  onOpenInOptimize,
  viewMode,
  onViewModeChange,
}: ExploreResultProps) {
  const { t } = useTranslation()
  const { runs, tradeoff: resultTradeoff, weaponIds: runWeaponIds } = run
  const exploring = run.phase === 'running'
  const { token } = useToken()
  const yKey = resultTradeoff === 'price' ? 'recoil_v' : 'price'
  const yLabel = resultTradeoff === 'price' ? t('sidebar.recoil_v') : t('ui.chart_price')

  const exploreResult = useMemo(() => pointsOfRuns(runs), [runs])
  /** The points say which axis was swept: with TrueErgo they carry TED, whatever the form has been changed to since. */
  const tedAxis = exploreResult.some(p => p.ted !== undefined)
  const tedLabel = t(tedLabelKey(exploreResult.some(p => p.loaded)))
  const xKey = xKeyOf(resultTradeoff, tedAxis)
  const xLabel = resultTradeoff === 'ergo' ? t('sidebar.recoil_v') : tedAxis ? tedLabel : t('ui.chart_ergonomics')
  const ergoAxis = useMemo(
    () => (xKey === 'recoil_v' || exploreResult.length === 0 ? null : ergoAxisOf(exploreResult.map(p => p[xKey] ?? 0))),
    [exploreResult, xKey],
  )
  const solveTime = useMemo(() => runs.reduce((sum, r) => sum + (r.response?.total_solve_time_ms ?? 0), 0), [runs])

  /** Series count drives the palette. Kept separate from `series` so appending a
   *  weapon's points mid-run does not regenerate every colour: the palette build
   *  is ~30ms at 171 weapons and the run appends once per weapon. */
  const paletteSize = useMemo(() => {
    const ids = new Set<string>()
    for (const point of exploreResult) ids.add(point.weapon_id || weaponId || 'default')
    return Math.max(ids.size, runWeaponIds?.length ?? 0, 1)
  }, [exploreResult, weaponId, runWeaponIds])
  const palette = useMemo(() => seriesPalette(token, paletteSize), [token, paletteSize])

  const series = useMemo(() => {
    const grouped = new Map<string, ExplorePoint[]>()
    for (const point of exploreResult) {
      const id = point.weapon_id || weaponId || 'default'
      const list = grouped.get(id)
      if (list) list.push(point)
      else grouped.set(id, [point])
    }
    const entries = [...grouped.entries()]
    return entries.map(([id, points], index) => {
      const runIndex = runWeaponIds?.indexOf(id) ?? -1
      const colorIndex = runIndex >= 0 ? runIndex : index
      return {
        id,
        name: points[0]?.weapon_name || id,
        color: paletteColorAt(palette, colorIndex),
        data: points.toSorted((a, b) => (a[xKey] ?? 0) - (b[xKey] ?? 0)),
      }
    })
  }, [exploreResult, weaponId, palette, xKey, runWeaponIds])


  const runTotal = Math.max(runWeaponIds?.length ?? 0, runs.length)
  const comparing = runTotal > 1
  const [detailPoint, setDetailPoint] = useState<ExplorePoint | null>(null)
  const [pinned, setPinned] = useState<{ point: ExplorePoint; x: number; y: number; w: number; h: number } | null>(null)
  const plotRef = useRef<HTMLDivElement>(null)
  // Collapsed by default: in that state the panel header renders the weapon
  // swatches, which is exactly what the chart legend used to be -- so the
  // default view is chart + legend, and the numbers are one click away.
  const [listOpen, setListOpen] = useState(false)

  /**
   * The plot takes whatever height the panel has left after the status card and
   * the results list. Measured rather than flex-grown: recharts' ResponsiveContainer
   * measures its own parent, so as a flex item with no definite height it settles
   * to a collapsed size instead of filling the space.
   */
  // Callback ref, not useRef: this component early-returns an EmptyState before a
  // result exists, so a plain ref is still null when the effect first runs and
  // nothing would re-trigger it once the real tree mounts.
  const [rootEl, setRootEl] = useState<HTMLDivElement | null>(null)
  const [legendEl, setLegendEl] = useState<HTMLDivElement | null>(null)
  const statusRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const screens = Grid.useBreakpoint()
  const isDesktop = !!screens.lg
  const isMobile = !screens.md
  const hasPoints = exploreResult.length > 0
  const split = !!screens.xxxl && hasPoints
  const [measured, setMeasured] = useState({ chart: 400, table: 320, plotWidth: 0 })
  // Below the desktop breakpoint (or before the panel exists) the plot has its fixed size; the measurement only applies on desktop.
  const chartHeight = rootEl && isDesktop ? measured.chart : 400
  const tableScrollY = rootEl && isDesktop ? measured.table : 320

  useLayoutEffect(() => {
    const root = rootEl
    if (!root || !isDesktop) return
    const PLOT_CHROME = 21 // band padding and hairline around the plot
    const CHART_FLOOR = 220
    const LIST_CHROME = 100 // section header + table head + padding + borders
    const measure = () => {
      const budget =
        root.clientHeight - (statusRef.current?.offsetHeight ?? 0) - (legendEl?.offsetHeight ?? 0) - PLOT_CHROME
      const available = budget - (split ? 0 : listRef.current?.offsetHeight ?? 0)
      // The table height is derived from the same budget rather than from the list's own height, so
      // the two measurements cannot feed each other into a resize loop.
      setMeasured({
        chart: Math.max(CHART_FLOOR, Math.round(available)),
        table: Math.round(Math.min(320, Math.max(160, budget - CHART_FLOOR - LIST_CHROME))),
        plotWidth: plotRef.current?.offsetWidth ?? 0,
      })
    }
    measure()
    // Observing the list covers expand/collapse without depending on listOpen.
    const ro = new ResizeObserver(measure)
    ro.observe(root)
    if (statusRef.current) ro.observe(statusRef.current)
    if (listRef.current) ro.observe(listRef.current)
    if (legendEl) ro.observe(legendEl)
    if (plotRef.current) ro.observe(plotRef.current)
    return () => ro.disconnect()
  }, [rootEl, legendEl, isDesktop, split, hasPoints])
  const activePin = useMemo(() => {
    if (pinned === null) return null
    const dotMovedFromPanel = !isMobile && (pinned.h !== chartHeight || (isDesktop && pinned.w !== measured.plotWidth))
    if (dotMovedFromPanel) return null
    const match = exploreResult.find(p => samePoint(p, pinned.point))
    return match === undefined ? null : { ...pinned, point: match }
  }, [pinned, chartHeight, measured.plotWidth, exploreResult, isMobile, isDesktop])
  const inspected = detailPoint && (exploreResult.find(p => samePoint(p, detailPoint)) ?? null)
  const opensByDefault = split && runTotal <= MAX_WEAPONS_OPEN
  const [toggledRows, setToggledRows] = useState<ReadonlySet<string>>(new Set())

  /** One row per weapon instead of one per frontier point: 16 weapons produced
   *  120 paginated rows, most of which just restate the chart's axes. A weapon
   *  whose sweep produced no point still has its row: its coverage status is the
   *  answer. */
  const weaponRows = useMemo(() => runs.map((run, index) => {
    const points = exploreResult.filter(p => p.weapon_id === run.weaponId)
    const colorIndex = runWeaponIds?.indexOf(run.weaponId) ?? -1
    return {
      key: run.weaponId,
      id: run.weaponId,
      name: run.weaponName,
      color: paletteColorAt(palette, colorIndex >= 0 ? colorIndex : index),
      run,
      points,
      bestErgo: points.length ? Math.max(...points.map(p => p.ted ?? p.ergo)) : null,
      lowestRecoil: points.length ? Math.min(...points.map(p => p.recoil_v)) : null,
      cheapest: points.length ? Math.min(...points.map(p => p.price)) : null,
    }
  }), [runs, exploreResult, palette, runWeaponIds])
  const liveRun = runs.find(r => r.phase === 'running')
  const weaponProgress = exploring && comparing && runs.length > 0
    ? t('explore.comparing', {
        name: liveRun?.weaponName ?? runs[runs.length - 1]?.weaponName ?? '',
        current: runs.length,
        total: runTotal,
      })
    : null

  const sortIndicator = ({ sortOrder }: { sortOrder?: 'ascend' | 'descend' | null }) => sortOrder
    ? <ChevronIcon rotate={sortOrder === 'ascend' ? 180 : 0} style={{ marginInlineStart: 4, color: token.colorPrimary }} />
    : <SwapIcon rotate={90} style={{ marginInlineStart: 4, color: token.colorTextQuaternary }} />
  /** Shared by the per-weapon expansion and the single-weapon table. The old
   *  "N attachments" count column is now the View build action -- the build was
   *  the one thing the table held and never showed. */
  const pointColumns = useMemo(() => [
    ...(tedAxis ? [{
      title: tedLabel,
      dataIndex: 'ted',
      align: 'right' as const,
      render: (_: unknown, record: ExplorePoint) => <Stat kind="ted" value={solvedTedOf(record.unrounded)} />,
    }] : []),
    {
      title: t('sidebar.ergonomics'),
      dataIndex: 'ergo',
      align: 'right' as const,
      render: (v: number) => <Stat kind="ergo" value={v} />,
    },
    {
      title: t('sidebar.recoil_v'),
      dataIndex: 'recoil_v',
      align: 'right' as const,
      render: (v: number) => <Stat kind="recoil" value={v} />,
    },
    {
      title: t('sidebar.recoil_h'),
      dataIndex: 'recoil_h',
      align: 'right' as const,
      render: (v: number) => <Stat kind="recoil" value={v} />,
    },
    {
      title: t('sidebar.price'),
      dataIndex: 'price',
      align: 'right' as const,
      render: (v: number) => <Stat kind="price" value={v} />,
    },
    {
      // Quiet by default: a small "Approximate" tag only for a build that is not a proved optimum; the full wording is in the build's own Details.
      title: '',
      dataIndex: 'physical_certificate',
      render: (_: unknown, record: ExplorePoint) => <ApproximateTag result={record} />,
    },
    {
      title: '',
      dataIndex: 'selected_items',
      render: (_: unknown, record: ExplorePoint) => (
        <Button size="small" type="link" onClick={() => setDetailPoint(record)}>
          {t('explore.view_build', { count: record.selected_items.length })}
        </Button>
      ),
    },
    {
      title: '',
      dataIndex: 'slot_pairs',
      render: (_: unknown, record: ExplorePoint) => (
        <EftforgeButton weaponId={record.weapon_id || weaponId} placements={record.slot_pairs} />
      ),
    },
  ], [t, weaponId, tedAxis, tedLabel])

  if (!showsExploreResults(run)) {
    return (
      <EmptyState
        icon={<ExploreIcon />}
        description={weaponProgress ?? t('explore.ready_description')}
      />
    )
  }

  const openInOptimize = (point: ExplorePoint) => onOpenInOptimize(pointAsBuild(point), point.weapon_id || weaponId || '')
  const detailBuild = inspected && pointAsBuild(inspected)
  const detailStats = detailBuild?.final_stats
  const openButton = inspected && (
    <Button type="primary" icon={<OptimizeIcon />} onClick={() => openInOptimize(inspected)}>{t('explore.open_in_optimize')}</Button>
  )
  const recoveryActions = hasNoBuildsUnderLimits(run) ? [
    ...(diagnosis?.relaxations.flatMap(r => relaxationActionOf(r, relaxationContext, t) ?? []) ?? []).map(({ label, patch }) => ({ label, onClick: () => onRelax(patch) })),
    ...recoveryActionsOf(sharedRequest, axisLimit, t).map(({ id, label }) => ({ label, onClick: () => onRecover(id) })),
  ] : []

  const inspect = (point: ExplorePoint) => {
    setDetailPoint(point)
    if (split) setPinned(null)
  }

  const pinnedPanel = (point: ExplorePoint, floating?: ComponentProps<typeof PinnedPoint>['floating']) => (
    <PinnedPoint point={point} floating={floating} onClose={() => setPinned(null)} onViewBuild={() => inspect(point)} onOpenInOptimize={() => openInOptimize(point)} />
  )

  const pinPoint = (point: ExplorePoint, x: number, y: number) => {
    const plot = plotRef.current
    if (split && inspected) setDetailPoint(point)
    else if (plot) setPinned({ point, x, y, w: plot.offsetWidth, h: plot.offsetHeight })
  }

  const load = inspected ? loadOf(inspected.weapon_id || weaponId || '') : undefined
  const inspection = inspected && detailBuild && (
    <>
      <PointStatusCard result={detailBuild} />
      {detailStats && (
        <BuildSummary
          base={detailBuild.selected_preset}
          ergonomics={detailStats.ergonomics}
          recoilVertical={detailStats.recoil_vertical}
          recoilHorizontal={detailStats.recoil_horizontal}
          weight={detailStats.total_weight}
          price={detailStats.total_price}
          trueErgoDelta={inspected.ted === undefined && !load?.round ? undefined : detailStats.true_ergo_delta}
          overswingPct={detailStats.overswing_pct}
          load={load && { ...load, parts: detailBuild.selected_items, stats: detailStats }}
        />
      )}
      <BuildView
        narrow
        result={detailBuild}
        viewMode={viewMode}
        onViewModeChange={onViewModeChange}
        showTed={sharedRequest.use_true_ergo}
        onCopy={() => onCopyBuild(detailBuild, inspected.weapon_name ?? '')}
        weaponId={inspected.weapon_id || weaponId}
      />
    </>
  )
  const inspectedName = inspected?.weapon_name ?? t('explore.build_detail')

  return (
    <div
      ref={setRootEl}
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: isDesktop ? '100%' : 'auto',
        minHeight: 0,
      }}
    >
      <div ref={statusRef} style={{ flex: '0 0 auto' }}>
        <ExploreStatusCard
          runs={runs}
          runTotal={runTotal}
          solveTimeMs={solveTime > 0 ? solveTime : undefined}
          weaponProgress={weaponProgress}
          action={action}
        />
        {run.leftOutNames && <div className="band"><Text type="warning" style={{ fontSize: 12 }}>{t('ammo.left_out', { weapons: run.leftOutNames.join(', ') })}</Text></div>}
        {recoveryActions.length > 0 && (
          <RecoveryCard hint={t('explore.recover_hint')} actions={recoveryActions} />
        )}
      </div>
      <div className="explore-panes" data-split={split}>
      {hasPoints && (
      <div className="band explore-chart">
        {comparing && split && inspected !== null && <WeaponLegend ref={setLegendEl} weapons={series} currentId={inspected.weapon_id} />}
        <div
          ref={plotRef}
          style={{ height: chartHeight, position: 'relative' }}
          onClick={() => {
            // A target-identity check never fires here: ResponsiveContainer covers
            // this wrapper completely, so clicks land on its svg, never on the div.
            // Both cases that must survive a background click -- the dot and the
            // panel itself -- stop propagation, so anything reaching this handler
            // is genuinely a click on empty plot.
            setPinned(null)
          }}
        >
          <FrontierChart series={series} xKey={xKey} yKey={yKey} xLabel={xLabel} yLabel={yLabel} ergoAxis={ergoAxis} comparing={comparing} isMobile={isMobile} pinnedPoint={activePin?.point ?? null} inspectedPoint={split ? inspected : null} onPin={pinPoint} />

          {activePin && !isMobile && (() => {
            const W = 300
            const maxH = Math.min(280, Math.max(150, activePin.h - 24))
            // Flip to the other side of the cursor near an edge so the panel is
            // never clipped by the plot bounds.
            const flipX = activePin.x + W + 20 > activePin.w
            const left = flipX ? Math.max(8, activePin.x - W - 12) : activePin.x + 12
            const top = Math.min(Math.max(8, activePin.y - 12), Math.max(8, activePin.h - maxH - 8))
            return pinnedPanel(activePin.point, { left, top, width: W, maxHeight: maxH })
          })()}
        </div>
        {activePin && isMobile && <div style={{ marginTop: 12 }}>{pinnedPanel(activePin.point)}</div>}
      </div>
      )}
      {(() => {
        type WeaponRow = (typeof weaponRows)[number]
        const table = comparing ? (
          <Table
            size="small"
            components={WEAPON_TABLE_COMPONENTS}
            dataSource={weaponRows}
            pagination={false}
            scroll={{ x: true, y: !split && weaponRows.length > 8 ? tableScrollY : undefined }}
            expandable={{
              expandedRowKeys: weaponRows.map(row => row.id).filter(id => toggledRows.has(id) !== opensByDefault),
              onExpand: (open, row) => setToggledRows(toggled => new Set(open === opensByDefault ? [...toggled].filter(id => id !== row.id) : [...toggled, row.id])),
              expandedRowRender: row => (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {settledResponseOf(row.run) !== null && <CoverageDetails response={settledResponseOf(row.run) as ExploreResponse} fallbackReason={cancelReasonOf(row.run)} />}
                  {row.run.error !== undefined && <Text type="secondary">{row.run.error}</Text>}
                  {row.points.length > 0 && (
                    <Table
                      size="small"
                      dataSource={row.points.map((pt, i) => ({ ...pt, key: `${row.id}-${i}` }))}
                      pagination={false}
                      scroll={{ x: true }}
                      style={{ wordBreak: 'keep-all' }}
                      columns={pointColumns}
                    />
                  )}
                </div>
              ),
              rowExpandable: row => row.run.response !== null || row.run.error !== undefined,
            }}
            columns={[
              {
                title: t('explore.weapon'),
                dataIndex: 'name',
                render: (name: string, row: WeaponRow) => <WeaponSwatch name={name} color={row.color} />,
              },
              {
                title: t('explore.status'),
                dataIndex: 'run',
                render: (run: ExploreWeaponRun) => {
                  const line = runLineOf(run)
                  if (line === null) return <><SuccessIcon style={{ color: token.colorSuccess }} /><span className="visually-hidden">{t('toast.explore_success')}</span></>
                  if (run.phase === 'running') return <StatusTag tone="info">{t(line.key, line.params)}</StatusTag>
                  return <Text type="secondary">{t(line.key, line.params)}</Text>
                },
              },
              {
                title: t('explore.frontier_points'),
                dataIndex: 'points',
                align: 'right',
                render: (points: ExplorePoint[]) => <Text type="secondary" style={{ fontVariantNumeric: 'tabular-nums' }}>{points.length}</Text>,
              },
              {
                title: tedAxis ? t('explore.best_ted') : t('explore.best_ergo'),
                dataIndex: 'bestErgo',
                align: 'right',
                sortIcon: sortIndicator,
                sorter: (a: WeaponRow, b: WeaponRow) => (a.bestErgo ?? -Infinity) - (b.bestErgo ?? -Infinity),
                render: (v: number | null) => (v === null ? <Text type="secondary">—</Text> : <Stat kind={tedAxis ? 'ted' : 'ergo'} value={v} />),
              },
              {
                title: t('explore.lowest_recoil'),
                dataIndex: 'lowestRecoil',
                align: 'right',
                sortIcon: sortIndicator,
                sorter: (a: WeaponRow, b: WeaponRow) => (a.lowestRecoil ?? Infinity) - (b.lowestRecoil ?? Infinity),
                render: (v: number | null) => (v === null ? <Text type="secondary">—</Text> : <Stat kind="recoil" value={v} />),
              },
              {
                title: t('explore.cheapest'),
                dataIndex: 'cheapest',
                align: 'right',
                sortIcon: sortIndicator,
                sorter: (a: WeaponRow, b: WeaponRow) => (a.cheapest ?? Infinity) - (b.cheapest ?? Infinity),
                render: (v: number | null) => (v === null ? <Text type="secondary">—</Text> : <Stat kind="price" value={v} />),
              },
            ]}
          />
        ) : (
          <Table
            size="small"
            dataSource={exploreResult.map((pt, i) => ({ ...pt, key: `${pt.weapon_id || weaponId || 'w'}-${i}` }))}
            pagination={exploreResult.length > 20 ? { pageSize: 15, showSizeChanger: false } : false}
            scroll={{ x: true }}
            style={{ wordBreak: 'keep-all' }}
            columns={pointColumns}
          />
        )

        const resultsTitle = <PanelLabel title={t('explore.results_list')} summary={[String(comparing ? weaponRows.length : exploreResult.length)]} />
        // Collapsed, the header doubles as the chart legend; expanded, the table's
        // own first column already carries the swatches, so it becomes a plain title.
        const header = !listOpen && comparing && weaponRows.length > 0 ? <WeaponLegend weapons={weaponRows} /> : resultsTitle

        if (split) {
          return inspection ? (
            <section className="explore-list" aria-label={inspectedName}>
              <div className="band band-raised" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Button type="text" autoFocus icon={<CloseIcon />} aria-label={t('ui.close')} onClick={() => setDetailPoint(null)} />
                <Text strong ellipsis style={{ flex: 1 }}>{inspectedName}</Text>
                {openButton}
              </div>
              {inspection}
            </section>
          ) : (
            <section className="explore-list" aria-label={t('explore.results_list')}>
              <div className="band band-raised">{resultsTitle}</div>
              <div className="band-rows">{table}</div>
            </section>
          )
        }
        return (
          <div ref={listRef}>
            <CollapsibleSection flush label={header} onOpenChange={setListOpen}>{table}</CollapsibleSection>
          </div>
        )
      })()}
      </div>

      <Drawer
        open={inspected !== null && !split}
        onClose={() => setDetailPoint(null)}
        size="min(760px, 96vw)"
        title={inspectedName}
        extra={!isMobile && openButton}
        styles={{ body: { padding: 0, background: token.colorBgLayout } }}
      >
        {isMobile && openButton && <div className="band band-raised" style={{ display: 'grid' }}>{openButton}</div>}
        {inspection}
      </Drawer>
    </div>
  )
}
