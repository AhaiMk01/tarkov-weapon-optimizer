import { useId } from 'react'
import type { ReactNode } from 'react'
import { theme } from 'antd'
import { useTranslation } from 'react-i18next'
import { trueErgoDelta, weightPenalty } from '../../solver/trueErgo'

const { useToken } = theme

const WIDTH = 320

interface LegendEntry {
  mark: ReactNode
  text: string
}

function Diagram({ height, caption, legend = [], children }: { height: number; caption: string; legend?: LegendEntry[]; children: ReactNode }) {
  const { token } = useToken()
  const captionId = useId()
  return (
    <figure style={{ maxWidth: 420, margin: '12px auto 16px' }}>
      <svg viewBox={`0 0 ${WIDTH} ${height}`} role="img" aria-labelledby={captionId} style={{ display: 'block', width: '100%', height: 'auto' }}>
        {children}
      </svg>
      {legend.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '4px 16px', marginTop: 8, fontSize: 12, color: token.colorTextSecondary }}>
          {legend.map(({ mark, text }) => (
            <span key={text} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <svg width={16} height={16} viewBox="-8 -8 16 16" aria-hidden style={{ flexShrink: 0 }}>{mark}</svg>
              {text}
            </span>
          ))}
        </div>
      )}
      <figcaption id={captionId} style={{ marginTop: 6, fontSize: 13, textAlign: 'center', color: token.colorTextSecondary }}>{caption}</figcaption>
    </figure>
  )
}

interface Area {
  x: number
  y: number
  w: number
  h: number
}

/** SVG text does not wrap, and a translated label can need two lines. */
function Label({ x, y, w, h, size = 12, color, strong = false, children }: Area & { size?: number; color?: string; strong?: boolean; children: ReactNode }) {
  const { token } = useToken()
  return (
    <foreignObject x={x} y={y} width={w} height={h}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', textAlign: 'center', fontSize: size, lineHeight: 1.2, fontWeight: strong ? 600 : 400, color: color ?? token.colorText }}>
        {children}
      </div>
    </foreignObject>
  )
}

function Box({ x, y, w, h, border, dashed = false }: Area & { border?: string; dashed?: boolean }) {
  const { token } = useToken()
  return <rect x={x} y={y} width={w} height={h} rx={6} fill={token.colorFillQuaternary} stroke={border ?? token.colorTextTertiary} strokeDasharray={dashed ? '4 3' : undefined} />
}

function Arrow({ path }: { path: string }) {
  const { token } = useToken()
  const id = useId()
  return (
    <>
      <marker id={id} viewBox="0 0 8 8" refX={7} refY={4} markerWidth={7} markerHeight={7} orient="auto">
        <path d="M0 0 L8 4 L0 8 Z" fill={token.colorTextTertiary} />
      </marker>
      <path d={path} fill="none" stroke={token.colorTextTertiary} strokeWidth={1.2} markerEnd={`url(#${id})`} />
    </>
  )
}

export function EngineRoutingDiagram() {
  const { t } = useTranslation()
  const { token } = useToken()
  const engines = [
    { name: 'DP', x: 1, role: t('methodology.diagram.dp_role'), gap: t('methodology.diagram.gap_zero') },
    { name: 'MILP', x: 193, role: t('methodology.diagram.milp_role'), gap: t('methodology.diagram.gap_tolerance') },
  ]
  return (
    <Diagram height={268} caption={t('methodology.diagram.routing_caption')}>
      <Box x={60} y={1} w={200} h={30} />
      <Label x={62} y={1} w={196} h={30}>{t('methodology.diagram.request')}</Label>
      <Arrow path="M160 31 V49" />
      <Box x={90} y={50} w={140} h={32} dashed />
      <Label x={92} y={50} w={136} h={32}>{t('methodology.diagram.question')}</Label>
      <Arrow path="M90 66 H64 V103" />
      <Arrow path="M230 66 H256 V103" />
      <Label x={14} y={78} w={46} h={18}>{t('methodology.diagram.yes')}</Label>
      <Label x={260} y={78} w={46} h={18}>{t('methodology.diagram.no')}</Label>
      {engines.map(({ name, x, role, gap }) => (
        <g key={name}>
          <Box x={x} y={104} w={126} h={104} border={token.colorPrimary} />
          <Label x={x + 4} y={109} w={118} h={20} size={14} strong color={token.colorPrimary}>{name}</Label>
          <Label x={x + 4} y={129} w={118} h={50} size={11}>{role}</Label>
          <Label x={x + 4} y={180} w={118} h={26} size={11} strong color={token.colorSuccess}>{gap}</Label>
          <Arrow path={`M${x + 63} 208 V231`} />
        </g>
      ))}
      <Label x={128} y={114} w={64} h={36} size={11}>{t('methodology.diagram.limit')}</Label>
      <Arrow path="M127 156 H192" />
      <Box x={20} y={232} w={280} h={35} />
      <Label x={24} y={232} w={272} h={35}>{t('methodology.diagram.checked')}</Label>
    </Diagram>
  )
}

type Fate = 'kept' | 'dropped' | 'best'

function FateMark({ fate, x = 0, y = 0 }: { fate: Fate; x?: number; y?: number }) {
  const { token } = useToken()
  if (fate === 'dropped') {
    return (
      <g transform={`translate(${x} ${y})`} stroke={token.colorTextTertiary} fill="none">
        <circle r={5} strokeDasharray="2 2" />
        <path d="M-2.5 -2.5 L2.5 2.5 M2.5 -2.5 L-2.5 2.5" strokeWidth={1.4} />
      </g>
    )
  }
  if (fate === 'best') {
    return (
      <g transform={`translate(${x} ${y})`}>
        <circle r={4} fill={token.colorSuccess} />
        <circle r={6.5} fill="none" stroke={token.colorSuccess} strokeWidth={1.5} />
      </g>
    )
  }
  return <circle cx={x} cy={y} r={5} fill={token.colorPrimary} />
}

const TREE: { part: 'receiver' | 'barrel' | 'handguard' | 'muzzle' | 'foregrip'; x: number; y: number; fates: Fate[]; toParent?: string }[] = [
  { part: 'receiver', x: 105, y: 1, fates: ['kept', 'best', 'kept'] },
  { part: 'barrel', x: 25, y: 85, fates: ['kept', 'dropped', 'kept', 'dropped'], toParent: 'M80 85 V71 H130 V56' },
  { part: 'handguard', x: 185, y: 85, fates: ['dropped', 'kept', 'kept', 'dropped'], toParent: 'M240 85 V71 H190 V56' },
  { part: 'muzzle', x: 25, y: 169, fates: ['kept', 'dropped', 'kept'], toParent: 'M80 169 V140' },
  { part: 'foregrip', x: 185, y: 169, fates: ['kept', 'kept', 'dropped'], toParent: 'M240 169 V140' },
]

export function TreePruningDiagram() {
  const { t } = useTranslation()
  return (
    <Diagram
      height={224}
      caption={t('methodology.diagram.tree_caption')}
      legend={[
        { mark: <FateMark fate="kept" />, text: t('methodology.diagram.kept') },
        { mark: <FateMark fate="dropped" />, text: t('methodology.diagram.dropped') },
        { mark: <FateMark fate="best" />, text: t('results.best_build') },
      ]}
    >
      {TREE.map(({ part, x, y, fates, toParent }) => (
        <g key={part}>
          <Box x={x} y={y} w={110} h={54} />
          <Label x={x + 2} y={y + 2} w={106} h={30}>{t(`methodology.diagram.${part}`)}</Label>
          {fates.map((fate, i) => <FateMark key={i} fate={fate} x={x + 55 + (i - (fates.length - 1) / 2) * 20} y={y + 42} />)}
          {toParent && <Arrow path={toParent} />}
        </g>
      ))}
    </Diagram>
  )
}

interface ExampleBuild {
  ergo: number
  recoil: number
}

const EXAMPLE_BUILDS: ExampleBuild[] = [
  [10, 20], [30, 22], [50, 28], [68, 40], [82, 58], [92, 80],
  [18, 46], [36, 54], [46, 42], [60, 68], [28, 76], [74, 86], [12, 66],
].map(([ergo, recoil]) => ({ ergo, recoil }))

const beats = (a: ExampleBuild, b: ExampleBuild): boolean => a !== b && a.ergo >= b.ergo && a.recoil <= b.recoil
const EXAMPLE_FRONTIER = EXAMPLE_BUILDS.filter(b => !EXAMPLE_BUILDS.some(other => beats(other, b)))
const EXAMPLE_BEATEN = EXAMPLE_BUILDS.filter(b => !EXAMPLE_FRONTIER.includes(b))
const equalWeightScore = (b: ExampleBuild): number => b.ergo - b.recoil
const EXAMPLE_PICK = EXAMPLE_FRONTIER.reduce((best, b) => (equalWeightScore(b) > equalWeightScore(best) ? b : best))

const PLOT = { left: 30, right: 312, top: 22, bottom: 190 }
const scale = (from: number, to: number, start: number, end: number) => (v: number): number => start + ((v - from) / (to - from)) * (end - start)
const linePath = (points: readonly (readonly [number, number])[]): string => `M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L')}`

function Axes({ x, y }: { x: string; y: string }) {
  const { token } = useToken()
  return (
    <>
      <path d={`M${PLOT.left} ${PLOT.top} V${PLOT.bottom} H${PLOT.right}`} fill="none" stroke={token.colorTextTertiary} />
      <text x={PLOT.left} y={13} fontSize={12} fill={token.colorTextSecondary}>{y}</text>
      <text x={PLOT.right} y={PLOT.bottom + 32} fontSize={12} textAnchor="end" fill={token.colorTextSecondary}>{x}</text>
    </>
  )
}

export function ParetoDiagram() {
  const { t } = useTranslation()
  const { token } = useToken()
  const optimize = t('tabs.optimize')
  const px = scale(0, 100, PLOT.left, PLOT.right)
  const py = scale(0, 100, PLOT.bottom, PLOT.top)
  const at = (b: ExampleBuild) => [px(b.ergo), py(b.recoil)] as const
  const offset = equalWeightScore(EXAMPLE_PICK)
  const weightsLine = linePath([offset + 8, 100].map(ergo => at({ ergo, recoil: ergo - offset })))
  const beatenMark = (x: number, y: number) => <circle cx={x} cy={y} r={4} fill="none" stroke={token.colorTextTertiary} strokeWidth={1.4} />
  return (
    <Diagram
      height={228}
      caption={t('methodology.diagram.pareto_caption', { optimize, explore: t('tabs.explore') })}
      legend={[
        { mark: <circle r={4} fill={token.colorPrimary} />, text: t('methodology.diagram.frontier') },
        { mark: beatenMark(0, 0), text: t('methodology.diagram.beaten') },
        { mark: <path d="M-8 0 H8" stroke={token.colorWarning} strokeWidth={2} strokeDasharray="4 3" />, text: t('methodology.diagram.weights') },
        { mark: <FateMark fate="best" />, text: t('methodology.diagram.pick', { optimize }) },
      ]}
    >
      <Axes x={t('sidebar.ergonomics')} y={t('sidebar.recoil_v')} />
      <path d={linePath(EXAMPLE_FRONTIER.map(at))} fill="none" stroke={token.colorPrimary} strokeWidth={2} />
      <path d={weightsLine} stroke={token.colorWarning} strokeWidth={1.6} strokeDasharray="5 4" />
      {EXAMPLE_BEATEN.map(b => <g key={`${b.ergo}`}>{beatenMark(...at(b))}</g>)}
      {EXAMPLE_FRONTIER.map(b => (b === EXAMPLE_PICK
        ? <FateMark key={b.ergo} fate="best" x={px(b.ergo)} y={py(b.recoil)} />
        : <circle key={b.ergo} cx={px(b.ergo)} cy={py(b.recoil)} r={4} fill={token.colorPrimary} />))}
    </Diagram>
  )
}

const WEIGHT_KG = { min: 1, max: 8 }
const THRESHOLD_CURVE = Array.from({ length: 71 }, (_, i) => WEIGHT_KG.min + i / 10).map(kg => [kg, weightPenalty(kg)] as const)
const TED_EXAMPLES = [{ kg: 4.5, ergo: 62 }, { kg: 6.5, ergo: 26 }]

const signed = (value: number): string => `${value < 0 ? '−' : '+'}${Math.abs(value).toFixed(0)}`

export function TrueErgoDiagram() {
  const { t } = useTranslation()
  const { token } = useToken()
  const px = scale(WEIGHT_KG.min, WEIGHT_KG.max, PLOT.left, PLOT.right)
  const py = scale(0, 100, PLOT.bottom, PLOT.top)
  const curve = linePath(THRESHOLD_CURVE.map(([kg, ergo]) => [px(kg), py(ergo)]))
  return (
    <Diagram
      height={228}
      caption={t('methodology.diagram.ted_caption')}
      legend={[{ mark: <path d="M-8 0 H8" stroke={token.colorWarning} strokeWidth={2.5} />, text: t('methodology.diagram.threshold') }]}
    >
      <path d={`${curve} V${PLOT.top} H${PLOT.left} Z`} fill={token.colorSuccessBg} />
      <path d={`${curve} V${PLOT.bottom} Z`} fill={token.colorErrorBg} />
      <path d={curve} fill="none" stroke={token.colorWarning} strokeWidth={2.5} />
      <Axes x={`${t('ui.weight_label')} (${t('ui.weight_unit')})`} y={t('sidebar.ergonomics')} />
      {[1, 3, 5, 7].map(kg => <text key={kg} x={px(kg)} y={PLOT.bottom + 14} fontSize={11} textAnchor="middle" fill={token.colorTextSecondary}>{kg}</text>)}
      {[0, 50, 100].map(ergo => <text key={ergo} x={PLOT.left - 5} y={py(ergo) + 4} fontSize={11} textAnchor="end" fill={token.colorTextSecondary}>{ergo}</text>)}
      <text x={PLOT.left + 10} y={PLOT.top + 20} fontSize={12} fontWeight={600} fill={token.colorSuccess}>{t('methodology.diagram.safe')}</text>
      <text x={PLOT.right - 8} y={PLOT.bottom - 10} fontSize={12} fontWeight={600} textAnchor="end" fill={token.colorError}>{t('methodology.diagram.overswing')}</text>
      {TED_EXAMPLES.map(({ kg, ergo }) => {
        const ted = trueErgoDelta(ergo, kg)
        const color = ted < 0 ? token.colorError : token.colorSuccess
        return (
          <g key={kg}>
            <path d={`M${px(kg)} ${py(ergo)} V${py(weightPenalty(kg))}`} stroke={color} strokeWidth={1.6} strokeDasharray="3 2" />
            <circle cx={px(kg)} cy={py(ergo)} r={4.5} fill={color} />
            <text x={px(kg) + 8} y={py(ergo) + 4} fontSize={12} fontWeight={600} fill={color}>TED {signed(ted)}</text>
          </g>
        )
      })}
    </Diagram>
  )
}
