import { useState, useRef, useCallback, useId } from 'react'
import { theme } from 'antd'
import { useTranslation } from 'react-i18next'
import { weightShares } from './common/weightPresets'
import { stepWeights, TERNARY_KEYS, type TernaryKey, type Weights } from './ternaryKeys'

const { useToken } = theme

interface TernaryPlotProps {
  weights: Weights
  onChange: (weights: Weights) => void
}

const width = 300
const paddingX = 50
const paddingTop = 46
const paddingBottom = 44
const sideLength = width - paddingX * 2
const triangleHeight = sideLength * (Math.sqrt(3) / 2)
const height = paddingTop + triangleHeight + paddingBottom
const topX = width / 2
const topY = paddingTop
const leftX = paddingX
const leftY = paddingTop + triangleHeight
const rightX = width - paddingX
const rightY = paddingTop + triangleHeight

const vertices: readonly { key: keyof Weights; label: string; x: number; labelY: number; valueY: number }[] = [
  { key: 'ergo', label: 'sidebar.ergonomics', x: topX, labelY: topY - 32, valueY: topY - 17 },
  { key: 'recoil', label: 'item.recoil', x: rightX, labelY: rightY + 25, valueY: rightY + 40 },
  { key: 'price', label: 'sidebar.price', x: leftX, labelY: leftY + 25, valueY: leftY + 40 },
]

export function TernaryPlot({ weights, onChange }: TernaryPlotProps) {
  const { t } = useTranslation()
  const { token } = useToken()
  const svgRef = useRef<SVGSVGElement>(null)
  const [dragging, setDragging] = useState(false)
  const toSVG = useCallback((ergo: number, recoil: number, price: number) => {
    const total = ergo + recoil + price
    const e = ergo / total
    const r = recoil / total
    const p = price / total
    const x = e * topX + r * rightX + p * leftX
    const y = e * topY + r * rightY + p * leftY
    return { x, y }
  }, [])
  const toBarycentric = useCallback((x: number, y: number) => {
    const x1 = topX - leftX
    const y1 = topY - leftY
    const x2 = rightX - leftX
    const y2 = rightY - leftY
    const xp = x - leftX
    const yp = y - leftY
    const det = x1 * y2 - x2 * y1
    const e = (xp * y2 - yp * x2) / det
    const r = (x1 * yp - y1 * xp) / det
    const p = 1 - e - r
    return { e: Math.max(0, Math.min(1, e)), r: Math.max(0, Math.min(1, r)), p: Math.max(0, Math.min(1, p)) }
  }, [])
  const svgCoords = useCallback((ev: React.PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current
    if (!svg) return null
    const rect = svg.getBoundingClientRect()
    const scaleX = width / rect.width
    const scaleY = height / rect.height
    const x = (ev.clientX - rect.left) * scaleX
    const y = (ev.clientY - rect.top) * scaleY
    return { x, y }
  }, [])
  const applyPoint = useCallback((ev: React.PointerEvent<SVGSVGElement>) => {
    const coords = svgCoords(ev)
    if (!coords) return
    const { e: ergo, r: recoil, p: price } = toBarycentric(coords.x, coords.y)
    const total = ergo + recoil + price
    const ergoNorm = Math.round((ergo / total) * 100)
    const recoilNorm = Math.round((recoil / total) * 100)
    onChange({ ergo: ergoNorm, recoil: recoilNorm, price: 100 - ergoNorm - recoilNorm })
  }, [onChange, toBarycentric, svgCoords])
  const handlePointerDown = useCallback((ev: React.PointerEvent<SVGSVGElement>) => {
    ev.preventDefault()
    ev.currentTarget.setPointerCapture(ev.pointerId)
    setDragging(true)
    applyPoint(ev)
  }, [applyPoint])
  const handlePointerMove = useCallback((ev: React.PointerEvent<SVGSVGElement>) => {
    if (ev.currentTarget.hasPointerCapture(ev.pointerId)) applyPoint(ev)
  }, [applyPoint])
  const gridLines = []
  for (let i = 1; i < 10; i++) {
    const t = i / 10
    const topStart = toSVG(1 - t, t, 0)
    const topEnd = toSVG(1 - t, 0, t)
    gridLines.push(<line key={`top-${i}`} x1={topStart.x} y1={topStart.y} x2={topEnd.x} y2={topEnd.y} />)
    const bottomStart = toSVG(t, 0, 1 - t)
    const bottomEnd = toSVG(0, t, 1 - t)
    gridLines.push(<line key={`bottom-${i}`} x1={bottomStart.x} y1={bottomStart.y} x2={bottomEnd.x} y2={bottomEnd.y} />)
    const leftStart = toSVG(t, 1 - t, 0)
    const leftEnd = toSVG(0, 1 - t, t)
    gridLines.push(<line key={`left-${i}`} x1={leftStart.x} y1={leftStart.y} x2={leftEnd.x} y2={leftEnd.y} />)
  }
  const shares = weightShares(weights)
  const handle = toSVG(shares.ergo, shares.recoil, shares.price)
  const summary = `${t('sidebar.ergonomics')} ${shares.ergo}%, ${t('item.recoil')} ${shares.recoil}%, ${t('sidebar.price')} ${shares.price}%`
  const hintId = useId()
  const handleKeyDown = (ev: React.KeyboardEvent<SVGSVGElement>) => {
    if (ev.ctrlKey || ev.altKey || ev.metaKey || !TERNARY_KEYS.includes(ev.key)) return
    ev.preventDefault()
    const to = stepWeights(shares, ev.key as TernaryKey, ev.shiftKey)
    if (to.ergo !== shares.ergo || to.recoil !== shares.recoil || to.price !== shares.price) onChange(to)
  }
  return (
    <div style={{ position: 'relative' }}>
      <svg
        ref={svgRef}
        className="ternary-plot"
        role="group"
        tabIndex={0}
        aria-label={summary}
        aria-describedby={hintId}
        onKeyDown={handleKeyDown}
        viewBox={`0 0 ${width} ${height}`}
        style={{ '--ternary-ring': token.colorPrimary, display: 'block', width: '100%', maxWidth: 340, height: 'auto', margin: '0 auto', cursor: dragging ? 'grabbing' : 'crosshair', userSelect: 'none', touchAction: 'none' } as React.CSSProperties}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={() => setDragging(false)}
        onLostPointerCapture={() => setDragging(false)}
      >
        <polygon
          points={`${topX},${topY} ${rightX},${rightY} ${leftX},${leftY}`}
          fill={token.colorPrimary}
          fillOpacity={0.06}
          stroke={token.colorBorder}
          strokeWidth={1.25}
          strokeLinejoin="round"
        />
        <g stroke={token.colorBorder} strokeOpacity={0.5} strokeWidth={0.8}>{gridLines}</g>
        {vertices.map(({ key, label, x, labelY, valueY }) => (
          <g key={key} textAnchor="middle">
            <text x={x} y={labelY} fontSize={11} fill={token.colorTextSecondary}>{t(label)}</text>
            <text x={x} y={valueY} fontSize={13} fontWeight={600} fill={token.colorText} style={{ fontVariantNumeric: 'tabular-nums' }}>{shares[key]}%</text>
          </g>
        ))}
        <g transform={`translate(${handle.x} ${handle.y})`} stroke={token.colorPrimary} style={{ pointerEvents: 'none' }}>
          <circle r={13} fill={token.colorPrimary} fillOpacity={dragging ? 0.3 : 0.18} stroke="none" />
          <path d="M0-14V-7M0 14V7M-14 0H-7M14 0H7" strokeWidth={1.25} />
          <circle r={6.5} fill={token.colorBgContainer} strokeWidth={1.75} />
          <circle r={3} fill={token.colorPrimary} stroke="none" />
        </g>
      </svg>
      <span id={hintId} className="visually-hidden">{t('ui.ternary_hint')}</span>
      <span className="visually-hidden" aria-live="polite">{summary}</span>
    </div>
  )
}
