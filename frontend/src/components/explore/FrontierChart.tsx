import { createContext, memo, useContext, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Typography, theme } from 'antd'
import { ScatterChart, Scatter, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import type { ExplorePoint } from '../../api/client'
import { ApproximateTag } from '../common/ResultStatus'
import { RichTip } from '../common/RichTip'
import { Stat } from '../common/Stat'
import type { AxisScale } from './exploreAxis'
import { pointLabelOf, pointTedOf, samePoint, tedLabelKey } from './exploreBuild'

const { Text } = Typography

export interface ChartSeries {
  id: string
  name: string
  color: string
  data: ExplorePoint[]
}

interface Marks {
  pinnedPoint: ExplorePoint | null
  inspectedPoint: ExplorePoint | null
  tabStop: ExplorePoint | undefined
  onFocus: (point: ExplorePoint) => void
  onPin: (point: ExplorePoint, cx: number, cy: number) => void
}

const MarksContext = createContext<Marks>({ pinnedPoint: null, inspectedPoint: null, tabStop: undefined, onFocus: () => {}, onPin: () => {} })

const ARROW_STEPS: Partial<Record<string, 1 | -1>> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }

const compactPrice = (v: number) => v.toLocaleString(undefined, { notation: 'compact' })

function PointMark({ point, cx, cy, color }: { point: ExplorePoint; cx: number; cy: number; color: string }) {
  const { t } = useTranslation()
  const { token } = theme.useToken()
  const { pinnedPoint, inspectedPoint, tabStop, onFocus, onPin } = useContext(MarksContext)
  const isPinned = [pinnedPoint, inspectedPoint].some(p => p !== null && samePoint(p, point))
  const pin = (event: MouseEvent | KeyboardEvent) => {
    event.stopPropagation()
    onPin(point, cx, cy)
  }
  const onKeyDown = (event: KeyboardEvent<SVGGElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      pin(event)
      return
    }
    const step = ARROW_STEPS[event.key]
    if (step === undefined) return
    event.preventDefault()
    const marks = [...(event.currentTarget.ownerSVGElement?.querySelectorAll<SVGGElement>('[data-point]') ?? [])]
    marks[marks.indexOf(event.currentTarget) + step]?.focus()
  }
  return (
    <g
      data-point
      role="button"
      tabIndex={tabStop !== undefined && samePoint(tabStop, point) ? 0 : -1}
      aria-pressed={isPinned}
      aria-label={pointLabelOf(point, t)}
      onFocus={() => onFocus(point)}
      onClick={pin}
      onKeyDown={onKeyDown}
      style={{ cursor: 'pointer' }}
    >
      <circle cx={cx} cy={cy} r={10} fill="transparent" />
      <circle cx={cx} cy={cy} r={isPinned ? 7 : 5.5} fill={color} stroke={isPinned ? token.colorText : token.colorBgContainer} strokeWidth={isPinned ? 2 : 1.5} />
    </g>
  )
}

const markOf = (color: string) => ({ cx, cy, payload }: { cx?: number; cy?: number; payload?: ExplorePoint }) =>
  cx === undefined || cy === undefined || payload === undefined ? <g /> : <PointMark point={payload} cx={cx} cy={cy} color={color} />

function PointTooltip({ point, comparing }: { point: ExplorePoint; comparing: boolean }) {
  const { t } = useTranslation()
  const { pinnedPoint } = useContext(MarksContext)
  if (pinnedPoint !== null) return null
  const ted = pointTedOf(point)
  return (
    <div className="chart-tip">
      <RichTip heading={comparing && point.weapon_name}>
        {ted !== undefined && <Text>{t(tedLabelKey(point.loaded))}: <Text strong><Stat kind="ted" value={ted} /></Text></Text>}
        <Text>{t('ui.chart_ergonomics')}: <Text strong><Stat kind="ergo" value={point.ergo} /></Text></Text>
        <Text>{t('sidebar.recoil_v')}: <Text strong><Stat kind="recoil" value={point.recoil_v} /></Text></Text>
        <Text>{t('ui.chart_price')}: <Stat kind="price" value={point.price} /></Text>
        <ApproximateTag result={point} />
      </RichTip>
    </div>
  )
}

interface PlotProps {
  series: ChartSeries[]
  xKey: 'ergo' | 'ted' | 'recoil_v'
  yKey: 'price' | 'recoil_v'
  xLabel: string
  yLabel: string
  ergoAxis: AxisScale | null
  comparing: boolean
  isMobile: boolean
}

/** Memoised: Recharts replaces every dot when the chart re-renders, and a dot that is replaced loses the keyboard focus. */
const Plot = memo(function Plot({ series, xKey, yKey, xLabel, yLabel, ergoAxis, comparing, isMobile }: PlotProps) {
  const { token } = theme.useToken()
  return (
    <ResponsiveContainer width="100%" height="100%">
      <ScatterChart accessibilityLayer={false} style={{ fontVariantNumeric: 'tabular-nums' }} margin={isMobile ? { top: 12, right: 12, bottom: 32, left: 0 } : { top: comparing ? 12 : 20, right: 20, bottom: 40, left: 40 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={token.colorBorderSecondary} />
        <XAxis type="number" dataKey={xKey} name={xLabel} domain={ergoAxis?.domain ?? ['auto', 'auto']} ticks={ergoAxis?.ticks} stroke={token.colorTextTertiary} tick={{ fill: token.colorTextSecondary }} label={{ value: xLabel, fill: token.colorTextSecondary, position: 'bottom', offset: 20 }} />
        <YAxis type="number" dataKey={yKey} name={yLabel} domain={['auto', 'auto']} tickFormatter={isMobile && yKey === 'price' ? compactPrice : undefined} stroke={token.colorTextTertiary} tick={{ fill: token.colorTextSecondary }} label={{ value: yLabel, fill: token.colorTextSecondary, angle: -90, position: 'insideLeft', offset: isMobile ? 8 : -20 }} />
        <Tooltip content={({ active, payload }) => active && payload && payload.length ? <PointTooltip point={payload[0].payload as ExplorePoint} comparing={comparing} /> : null} />
        {series.map(s => (
          <Scatter key={s.id} name={s.name} data={s.data} fill={s.color} line={{ strokeWidth: 2 }} isAnimationActive={false} shape={markOf(s.color)} />
        ))}
      </ScatterChart>
    </ResponsiveContainer>
  )
})

interface FrontierChartProps extends PlotProps {
  pinnedPoint: ExplorePoint | null
  /** Marked like a pinned point, but hovering the others still shows their figures. */
  inspectedPoint: ExplorePoint | null
  onPin: Marks['onPin']
}

export function FrontierChart({ pinnedPoint, inspectedPoint, onPin, ...plot }: FrontierChartProps) {
  const [lastFocused, setLastFocused] = useState<ExplorePoint | null>(null)
  const points = plot.series.flatMap(s => s.data)
  const tabStop = points.find(p => lastFocused !== null && samePoint(p, lastFocused)) ?? points[0]
  return (
    <MarksContext value={{ pinnedPoint, inspectedPoint, tabStop, onFocus: setLastFocused, onPin }}>
      <Plot {...plot} />
    </MarksContext>
  )
}
