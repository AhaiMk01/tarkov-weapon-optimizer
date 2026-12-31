import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Tooltip, theme } from 'antd'
import type { ItemDetail, PresetDetail } from '../../api/client'
import { loadedFigures, type LoadedFigures, type StatsToLoad } from '../../solver/loadedGun'
import type { GunRound } from '../../solver/types'
import { CopyName } from './CopyName'
import { FocusTooltip } from './FocusTooltip'
import { HelpTip } from './HelpTip'
import { Stat } from './Stat'
import { statView, type StatKind } from './statFormat'
import { PresetTooltipContent } from './UsingPresetCard'
import { useCopyText } from './useCopyText'

function WeaponStage({ base }: { base: PresetDetail }) {
  const copy = useCopyText()
  const image = base.image_large ?? base.icon
  return (
    <div className="hero-weapon">
      {image && (
        <Tooltip placement="right" title={<PresetTooltipContent preset={base} />}>
          <div className="hero-stage"><img src={image} className="lit-picture" alt="" /></div>
        </Tooltip>
      )}
      <FocusTooltip title={base.name}>
        <CopyName name={base.name} copy={copy} className="hero-name" />
      </FocusTooltip>
    </div>
  )
}

function TedFigure({ ted }: { ted: number }) {
  const { t } = useTranslation()
  const { token } = theme.useToken()
  return (
    <>
      {/* TED is nonnegative exactly when the model predicts no overswing. */}
      <span style={{ color: token.colorTextSecondary }}>{ted >= 0 ? t('ui.ted_label_ok') : t('ui.ted_label_over')}</span> <Stat kind="ted" value={ted} />
    </>
  )
}

export interface LoadProps {
  round: GunRound | null
  parts: readonly ItemDetail[]
  stats: StatsToLoad
}

const roundCount = ({ inMagazines, chambered }: LoadedFigures): string => [inMagazines, chambered].filter(n => n > 0).join('+')

function LoadedRow({ round, figures }: Pick<LoadProps, 'round'> & { figures: LoadedFigures | null }) {
  const { t } = useTranslation()
  const { token } = theme.useToken()
  if (round === null) return <div className="loaded-row" style={{ color: token.colorTextSecondary }}>{t('ammo.result_invite')}</div>
  if (figures === null) return <div className="loaded-row" style={{ color: token.colorTextSecondary }}>{t('ammo.no_magazine', { round: round.short_name })}</div>
  return (
    <div className="loaded-row">
      <strong>{t('ammo.loaded_title', { count: figures.inMagazines + figures.chambered, rounds: roundCount(figures), round: round.short_name })}</strong>
      <span><span style={{ color: token.colorTextSecondary }}>{t('ui.weight_label')}</span> <Stat kind="weight" value={figures.weight} /></span>
      <span><TedFigure ted={figures.ted} /></span>
      {figures.ted < 0 && <span style={{ color: token.colorError }}>{t('ui.overswing_severity', { pct: Math.round(figures.overswingPct) })}</span>}
    </div>
  )
}

interface BuildSummaryProps {
  base?: PresetDetail
  ergonomics: number
  recoilVertical: number
  recoilHorizontal: number
  weight: number
  price: number
  moa?: number
  trueErgoDelta?: number
  /** Aim-in kick strength, 0-100. Shown only while the build overswings. */
  overswingPct?: number
  load?: LoadProps
}

export function BuildSummary({ base, ergonomics, recoilVertical, recoilHorizontal, weight, price, moa, trueErgoDelta, overswingPct, load }: BuildSummaryProps) {
  const { t } = useTranslation()
  const { token } = theme.useToken()
  const cell = (label: ReactNode, kind: StatKind, value: number, note?: ReactNode) => (
    <div className="kpi-cell">
      <dt>{label}</dt>
      <dd className="kpi-value">{statView(kind, value, t).text}</dd>
      {note}
    </div>
  )
  const loaded = load?.round && trueErgoDelta != null ? loadedFigures(load.stats, load.parts, load.round) : null
  const unloadedNote = loaded && <dd style={{ fontSize: 12, color: token.colorTextSecondary }}>{t('ammo.unloaded_title')}</dd>
  const ted = trueErgoDelta != null && (
    <>
      {unloadedNote}
      <dd style={{ fontSize: 12 }}><TedFigure ted={trueErgoDelta} /></dd>
      {trueErgoDelta < 0 && overswingPct != null && (
        <dd style={{ fontSize: 12, color: token.colorError }}>{t('ui.overswing_severity', { pct: Math.round(overswingPct) })}</dd>
      )}
    </>
  )

  return (
    <div className="build-hero band-raised">
      <div className="hero-row">
        {base && <WeaponStage base={base} />}
        <dl className="kpi-grid">
          {cell(t('ui.total_cost'), 'price', price)}
          {cell(t('sidebar.ergonomics'), 'ergo', Math.min(100, Math.max(0, ergonomics)), ted)}
          {cell(t('sidebar.recoil_v'), 'recoil', recoilVertical)}
          {cell(t('sidebar.recoil_h'), 'recoil', recoilHorizontal)}
          {cell(t('ui.weight_label'), 'weight', weight, unloadedNote)}
          {moa != null && moa > 0 && cell(
            <>
              {/* The displayed MOA is the provisional model's value (ADR 0006), not a measured in-game figure: the label is plain, the caveat is in the info tooltip. */}
              {t('ui.moa_label')} <HelpTip icon="info" tone="tertiary" heading={t('ui.moa_label')} title={t('ui.moa_provisional_tooltip')} />
            </>,
            'moa',
            moa,
          )}
        </dl>
      </div>
      {load && trueErgoDelta != null && <LoadedRow round={load.round} figures={loaded} />}
    </div>
  )
}
