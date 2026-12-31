import { useState, useEffect, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, ConfigProvider, Slider, InputNumber, Space, Typography, Segmented, Spin, theme } from 'antd'
import { ReloadIcon } from '../icons'
import { stepperIcons } from '../icons/antdIcons'
import { AmmoPicker, type AmmoPickerProps } from './AmmoPicker'
import { TernaryPlot } from '../TernaryPlot'
import { CancelButton } from './ResultStatus'
import { ResetButton } from './ResetButton'
import { FocusTooltip } from './FocusTooltip'
import { HelpTip } from './HelpTip'
import { PanelLabel } from './PanelLabel'
import { CollapsibleSection } from './Section'
import { SwitchRow } from './SwitchRow'
import { floorLineOf } from './floorView'
import { groupedNumber } from './groupedNumber'
import { defaultMinMag, labelledCapacities } from './magCapacity'
import type { FloorView } from './floorView'
import { shownReason } from './resultView'
import { BALANCED, matchesPreset, WEIGHT_PRESETS, weightShares } from './weightPresets'
import { MIN_PRICE_WEIGHT, type Weights } from '../ternaryKeys'
import type { FloorState } from '../../runs/runState'

const { Text } = Typography

const labelStyle = { fontSize: 12 } as const
const toggleRowStyle = { display: 'flex', alignItems: 'center', justifyContent: 'space-between' } as const

interface WeightAdjusterProps {
  ergoWeight: number
  recoilWeight: number
  priceWeight: number
  onWeightChange: (ergo: number, recoil: number, price: number) => void
  useTrueErgo: boolean
  onUseTrueErgoChange: (v: boolean) => void
  useBudget: boolean
  onUseBudgetChange: (v: boolean) => void
  maxPrice: number
  onMaxPriceChange: (v: number) => void
  minErgo: number
  onMinErgoChange: (v: number) => void
  useMinMag: boolean
  onUseMinMagChange: (v: boolean) => void
  minMagCapacity: number
  onMinMagCapacityChange: (v: number) => void
  availableMagCapacities: number[]
  useMOA: boolean
  onUseMOAChange: (v: boolean) => void
  maxMOA: number
  onMaxMOAChange: (v: number) => void
  moaRange: { base: number; min: number; max: number }
  useExactMOAFloor: boolean
  onUseExactMOAFloorChange: (v: boolean) => void
  /** The latest floor question: being asked, its last answer (provisional MOA model) and the message of a failed request. */
  floor: FloorState
  onCancelMOAFloor: () => void
  cancellingMOAFloor: boolean
  onRetryMOAFloor: () => void
  preventOverswing: boolean
  onPreventOverswingChange: (v: boolean) => void
  equipErgoPenalty: number
  onEquipErgoPenaltyChange: (v: number) => void
  ammo: AmmoPickerProps
}

/**
 * The status of the MOA floor request under the slider, plain by default: one short line ("Lowest MOA: 1.73", "Lowest MOA found: 1.80 (may go
 * lower)", "Couldn't find the lowest MOA - using an estimate", "No build meets your other constraints") and an info icon. The icon's tooltip holds
 * the rest: the floor is a result of the PROVISIONAL MOA model, not a game-physical minimum; the proved lower end; the reason; the error of a
 * failed request. The slider falls back to its estimate whenever the line says so. A running request keeps its Cancel button, a cut-short one Retry.
 */
function MoaFloorStatus({ computing, view, error, onCancel, cancelling, onRetry }: {
  computing: boolean
  view: FloorView | null
  error: string | null
  onCancel: () => void
  cancelling: boolean
  onRetry: () => void
}) {
  const { t } = useTranslation()
  if (computing) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <Spin size="small" />
        <Text type="secondary" style={labelStyle}>{t('moa_floor.computing')}</Text>
        <CancelButton size="small" onCancel={onCancel} cancelling={cancelling} />
      </div>
    )
  }
  const line = floorLineOf(view, error)
  if (line === null) return null
  const reason = view === null ? null : shownReason(view.reason, view.display !== null)
  const tooltip = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div>{t('moa_floor.provisional_note')}</div>
      {view !== null && view.provedLower !== null && view.kind !== 'proved' && <div>{t('moa_floor.proved_lower', { lower: view.provedLower })}</div>}
      {reason !== null && <div>{reason.key !== null ? t(reason.key) : reason.text}</div>}
      {error !== null && <div>{t('moa_floor.error', { message: error })}</div>}
    </div>
  )
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', margin: '0 4px' }}>
      <Space size={4}>
        <Text
          type={line.tone === 'success' ? 'success' : line.tone === 'error' ? 'danger' : line.tone === 'warning' ? 'warning' : 'secondary'}
          style={labelStyle}
        >
          {t(line.key, { floor: line.floor ?? '' })}
        </Text>
        <HelpTip icon="info" tone="tertiary" title={tooltip} />
      </Space>
      {line.retry && <Button size="small" icon={<ReloadIcon />} onClick={onRetry}>{t('moa_floor.retry')}</Button>}
    </div>
  )
}

const AXES: readonly { key: keyof Weights; label: string; min: number }[] = [
  { key: 'ergo', label: 'sidebar.ergonomics', min: 0 },
  { key: 'recoil', label: 'item.recoil', min: 0 },
  { key: 'price', label: 'sidebar.price', min: MIN_PRICE_WEIGHT },
]

function WeightPanel({ weights, onChange, useTrueErgo, onUseTrueErgoChange }: {
  weights: Weights
  onChange: (weights: Weights) => void
  useTrueErgo: boolean
  onUseTrueErgoChange: (v: boolean) => void
}) {
  const { t } = useTranslation()
  const { token } = theme.useToken()
  const [slidersMode, setSlidersMode] = useState(() => localStorage.getItem('weightUiSliders') === 'true')
  useEffect(() => { localStorage.setItem('weightUiSliders', String(slidersMode)) }, [slidersMode])
  const shares = weightShares(weights)
  const hairline = `1px solid ${token.colorBorderSecondary}`
  const neutralControls = {
    Button: { defaultBg: token.colorFillQuaternary, defaultBorderColor: token.colorBorderSecondary, defaultShadow: 'none', contentFontSizeSM: 12, paddingInlineSM: 2 },
    Segmented: { itemSelectedBg: token.colorBgElevated, itemSelectedColor: token.colorText, fontSize: 12 },
  }

  return (
    <ConfigProvider theme={{ components: neutralControls }}>
      <div className="weight-panel" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div role="group" aria-label={t('optimize.header')} className="weight-presets">
          {WEIGHT_PRESETS.map(preset => {
            const active = matchesPreset(weights, preset.weights)
            const split = weightShares(preset.weights)
            return (
              <FocusTooltip key={preset.label} title={AXES.map(axis => <div key={axis.key}>{t(axis.label)} {split[axis.key]}%</div>)}>
                <Button
                  size="small"
                  autoInsertSpace={false}
                  aria-pressed={active}
                  onClick={() => onChange(preset.weights)}
                  style={{
                    gridColumn: preset.columns && `span ${preset.columns}`,
                    ...(active && { background: token.colorPrimaryBg, borderColor: token.colorPrimary, color: token.colorPrimary, fontWeight: 600 }),
                  }}
                >
                  <span className="weight-preset-label" data-label={t(preset.label)}>{t(preset.label)}</span>
                </Button>
              </FocusTooltip>
            )
          })}
        </div>
        <div style={{ background: token.colorFillQuaternary, border: hairline, borderRadius: 8 }}>
          <div style={{ ...toggleRowStyle, gap: 8, padding: '6px 6px 6px 12px', borderBottom: hairline }}>
            <Text type="secondary" style={labelStyle}>{t('optimize.weight_ui_label')}</Text>
            <Segmented
              size="small"
              aria-label={t('optimize.weight_ui_label')}
              value={slidersMode ? 'sliders' : 'triangle'}
              onChange={v => setSlidersMode(v === 'sliders')}
              options={[
                { label: t('optimize.weight_ui_triangle'), value: 'triangle' },
                { label: t('optimize.weight_ui_sliders'), value: 'sliders' },
              ]}
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 12 }}>
            {slidersMode ? AXES.map(axis => (
              <div key={axis.key}>
                <div style={{ ...toggleRowStyle, ...labelStyle, fontVariantNumeric: 'tabular-nums' }}>
                  <Text type="secondary" style={labelStyle}>{t(axis.label)}</Text>
                  <span style={{ color: token.colorTextSecondary }}>
                    {weights[axis.key]} <span style={{ color: token.colorText, fontWeight: 600 }}>({shares[axis.key]}%)</span>
                  </span>
                </div>
                <Slider ariaLabelForHandle={t(axis.label)} style={{ margin: '4px 6px 0' }} value={weights[axis.key]} onChange={v => onChange({ ...weights, [axis.key]: v })} min={axis.min} max={100} />
              </div>
            )) : <TernaryPlot weights={weights} onChange={onChange} />}
          </div>
        </div>
        <div style={{ paddingTop: 12, borderTop: hairline }}>
          <SwitchRow label={t('optimize.true_ergo')} help={t('optimize.true_ergo_tooltip')} checked={useTrueErgo} onChange={onUseTrueErgoChange} />
        </div>
      </div>
    </ConfigProvider>
  )
}

export function WeightAdjuster({
  ergoWeight,
  recoilWeight,
  priceWeight,
  onWeightChange,
  useTrueErgo,
  onUseTrueErgoChange,
  useBudget,
  onUseBudgetChange,
  maxPrice,
  onMaxPriceChange,
  minErgo,
  onMinErgoChange,
  onUseMinMagChange,
  minMagCapacity,
  onMinMagCapacityChange,
  availableMagCapacities,
  useMOA,
  onUseMOAChange,
  maxMOA,
  onMaxMOAChange,
  preventOverswing,
  equipErgoPenalty,
  onEquipErgoPenaltyChange,
  ammo,
  onPreventOverswingChange,
  moaRange,
  useExactMOAFloor,
  onUseExactMOAFloorChange,
  floor,
  onCancelMOAFloor,
  cancellingMOAFloor,
  onRetryMOAFloor,
}: WeightAdjusterProps) {
  const { t, i18n } = useTranslation()
  // InputNumber rewrites a half-typed value whenever its formatter is a new function.
  const budget = useMemo(() => groupedNumber(i18n.language), [i18n.language])
  const labelledMags = labelledCapacities(availableMagCapacities, minMagCapacity)

  const changeWeights = ({ ergo, recoil, price }: Weights) => onWeightChange(ergo, recoil, price)

  // MOA slider range — moaRange.min is already ceilinged to 2 decimals in App.tsx so the
  // slider's leftmost position is always feasible; avoid re-flooring here.
  const sliderMin = moaRange.min
  const sliderMax = moaRange.max
  const moaMarks: Record<number, { label: string; style?: React.CSSProperties } | string> = {}
  if (moaRange.base > 0) {
    moaMarks[sliderMin] = { label: sliderMin.toFixed(2), style: { fontSize: 12 } }
    moaMarks[sliderMax] = { label: sliderMax.toFixed(2), style: { fontSize: 12 } }
  }

  return (
    <>
      <CollapsibleSection defaultOpen label={<PanelLabel title={t('optimize.header')} />} extra={<ResetButton onReset={() => changeWeights(BALANCED)} />}>
        <WeightPanel
          weights={{ ergo: ergoWeight, recoil: recoilWeight, price: priceWeight }}
          onChange={changeWeights}
          useTrueErgo={useTrueErgo}
          onUseTrueErgoChange={onUseTrueErgoChange}
        />
      </CollapsibleSection>
      <CollapsibleSection
        defaultOpen
        label={<PanelLabel title={t('constraints.header')} />}
        extra={<ResetButton onReset={() => { onUseBudgetChange(false); onMaxPriceChange(200000); onMinErgoChange(0); onUseMinMagChange(false); onMinMagCapacityChange(0); onUseMOAChange(false); onMaxMOAChange(0); onPreventOverswingChange(false); onEquipErgoPenaltyChange(0); ammo.count?.onChange(false); ammo.onClear() }} />}
      >
        <Space orientation="vertical" style={{ width: '100%' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <SwitchRow label={t('constraints.prevent_overswing')} help={t('constraints.prevent_overswing_tooltip')} checked={preventOverswing} onChange={onPreventOverswingChange} />
            {(useTrueErgo || preventOverswing) && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, margin: '0 4px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Space size={4}>
                    <Text type="secondary" style={{ fontSize: 12 }}>{t('constraints.equip_ergo_penalty')}</Text>
                    <HelpTip heading={t('constraints.equip_ergo_penalty')} title={t('constraints.equip_ergo_penalty_tooltip')} size={11} />
                  </Space>
                  <InputNumber
                    size="small"
                    controls={stepperIcons}
                    aria-label={t('constraints.equip_ergo_penalty')}
                    style={{ width: 75 }}
                    min={-50}
                    max={0}
                    step={1}
                    value={equipErgoPenalty}
                    onChange={(v) => onEquipErgoPenaltyChange(v ?? 0)}
                    formatter={(v) => `${v}%`}
                    parser={(v) => Number(v?.replace('%', '') || 0)}
                  />
                </div>
                <Slider
                  ariaLabelForHandle={t('constraints.equip_ergo_penalty')}
                  style={{ margin: '4px 6px 18px 6px' }}
                  min={-40}
                  max={0}
                  step={1}
                  value={equipErgoPenalty}
                  onChange={onEquipErgoPenaltyChange}
                  marks={{
                    [-40]: { label: '-40%', style: { fontSize: 11 } },
                    [-30]: { label: '-30%', style: { fontSize: 11 } },
                    [-20]: { label: '-20%', style: { fontSize: 11 } },
                    [-10]: { label: '-10%', style: { fontSize: 11 } },
                    0: { label: '0%', style: { fontSize: 11 } },
                  }}
                  tooltip={{ formatter: (v) => `${v}%` }}
                />
              </div>
            )}
            <AmmoPicker {...ammo} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <SwitchRow label={t('constraints.budget_limit')} checked={useBudget} onChange={onUseBudgetChange} />
            {useBudget && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <Slider ariaLabelForHandle={t('constraints.budget_limit')} style={{ flex: 1, margin: '0 8px' }} value={maxPrice} onChange={onMaxPriceChange} min={10000} max={1000000} step={10000} tooltip={{ formatter: v => `₽${budget.format(v)}` }} />
                <InputNumber size="small" controls={stepperIcons} aria-label={t('constraints.budget_limit')} style={{ width: 110 }} value={maxPrice} onChange={(v) => onMaxPriceChange(v || 10000)} min={10000} step={10000} prefix="₽" formatter={budget.format} parser={budget.parse} />
              </div>
            )}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <SwitchRow label={t('constraints.min_ergo')} checked={minErgo > 0} onChange={checked => onMinErgoChange(checked ? 40 : 0)} />
            {minErgo > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <Slider ariaLabelForHandle={t('constraints.min_ergo')} style={{ flex: 1, margin: '0 8px' }} value={minErgo} onChange={onMinErgoChange} min={1} max={100} />
                <InputNumber size="small" controls={stepperIcons} aria-label={t('constraints.min_ergo')} style={{ width: 60 }} min={1} max={100} value={minErgo} onChange={(v) => onMinErgoChange(v || 1)} />
              </div>
            )}
          </div>
          {availableMagCapacities.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <SwitchRow
                label={t('constraints.min_mag_capacity')}
                checked={minMagCapacity > 0}
                onChange={checked => {
                  onMinMagCapacityChange(checked ? defaultMinMag(availableMagCapacities) : 0)
                  onUseMinMagChange(checked)
                }}
              />
              {minMagCapacity > 0 && (
                availableMagCapacities.length > 1 ? (
                  <Slider
                    ariaLabelForHandle={t('constraints.min_mag_capacity')}
                    style={{ margin: '4px 8px 24px 8px' }}
                    value={minMagCapacity}
                    onChange={(v) => { onMinMagCapacityChange(v); onUseMinMagChange(true); }}
                    min={availableMagCapacities[0]}
                    max={availableMagCapacities[availableMagCapacities.length - 1]}
                    marks={Object.fromEntries(availableMagCapacities.map(c => [c, { label: `${c}`, style: { fontSize: 12, visibility: labelledMags.has(c) ? 'visible' : 'hidden' } }] as const))}
                    step={null}
                  />
                ) : (
                  <div style={{ margin: '0 8px' }}>
                    <Typography.Text type="secondary" style={labelStyle}>
                      {availableMagCapacities[0]}
                    </Typography.Text>
                  </div>
                )
              )}
            </div>
          )}
          {moaRange.base > 0 && sliderMin !== sliderMax && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <SwitchRow
                label={t('constraints.max_moa')}
                checked={useMOA}
                onChange={checked => {
                  onUseMOAChange(checked)
                  if (checked && maxMOA === 0) onMaxMOAChange(moaRange.base)
                }}
              />
              {useMOA && (
                <>
                  <SwitchRow label={t('constraints.exact_moa_floor')} help={t('constraints.exact_moa_floor_tooltip')} checked={useExactMOAFloor} onChange={onUseExactMOAFloorChange}>
                    {floor.computing && <Spin size="small" />}
                  </SwitchRow>
                  {useExactMOAFloor && (
                    <MoaFloorStatus
                      computing={floor.computing}
                      view={floor.view}
                      error={floor.error}
                      onCancel={onCancelMOAFloor}
                      cancelling={cancellingMOAFloor}
                      onRetry={onRetryMOAFloor}
                    />
                  )}
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                    <Slider
                      ariaLabelForHandle={t('constraints.max_moa')}
                      style={{ flex: 1, margin: '4px 8px 24px 8px' }}
                      value={maxMOA}
                      onChange={onMaxMOAChange}
                      min={sliderMin}
                      max={sliderMax}
                      step={0.01}
                      marks={moaMarks}
                    />
                    <InputNumber size="small" controls={stepperIcons} aria-label={t('constraints.max_moa')} style={{ width: 70 }} min={sliderMin} max={sliderMax} step={0.01} value={maxMOA} onChange={(v) => onMaxMOAChange(v || sliderMin)} />
                  </div>
                </>
              )}
            </div>
          )}
        </Space>
      </CollapsibleSection>
    </>
  )
}
