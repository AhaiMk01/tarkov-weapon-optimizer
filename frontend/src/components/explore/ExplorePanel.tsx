import { useTranslation } from 'react-i18next'
import { Card, InputNumber, Select, Segmented, Slider, Space, Typography } from 'antd'
import { CloseOutlined } from '@ant-design/icons'
import { WeaponSelector } from '../common/WeaponSelector'
import { ModFilter } from '../common/ModFilter'
import { LevelConfig } from '../common/LevelConfig'
import { AdvancedOptions } from '../common/AdvancedOptions'
import type { TimeLimitSec } from '../common/advancedDefaults'
import type { Gun, ModInfo, ModCompatibility, ModCategoryOption, PrecisionRequest } from '../../api/client'
import type { TraderLevels } from '../../solver/types'
import { FocusTooltip } from '../common/FocusTooltip'
import { HelpTip } from '../common/HelpTip'
import { StatusTag } from '../common/ResultStatus'
import { inheritedLimitsOf, overridingLimitOf } from './exploreLimits'
import type { InheritedLimitId, SharedRequest } from './exploreLimits'

/**
 * explorePareto clamps with Math.max(steps, 10), so anything lower is ignored.
 */
const MIN_EXPLORE_STEPS = 10

/**
 * Two of the three sweeps step over ergonomics with
 * stepSize = Math.max(1, range / steps), so once steps passes a weapon's ergo
 * range the step size hits its 1-unit floor and further steps add nothing.
 *
 * 81 is the widest ergo range across all 171 weapons, measured by
 * bench_ergo_range.ts (SVDS 7.62x54R, 10..91; median 33, p95 69). Past it no
 * ergo-axis sweep can gain a point. The recoil-axis sweep has no floor and would
 * keep refining, and with TrueErgo the TED range can be wider (it goes below zero),
 * but this is already far beyond a useful comparison size.
 */
const MAX_EXPLORE_STEPS = 81

interface ExplorePanelProps {
  guns: Gun[]
  selectedGunId: string
  onGunChange: (id: string) => void
  selectedGunIds: string[]
  onGunIdsChange: (ids: string[]) => void
  exploreTradeoff: 'price' | 'recoil' | 'ergo'
  /** TrueErgo is on: the two ergonomics curves sweep TED. */
  useTrueErgo: boolean
  onUseTrueErgoChange: (v: boolean) => void
  sharedRequest: SharedRequest
  onClearLimit: (id: InheritedLimitId) => void
  exploreSteps: number
  onExploreStepsChange: (v: number) => void
  onExploreTradeoffChange: (v: 'price' | 'recoil' | 'ergo') => void
  useExploreBudget: boolean
  onUseExploreBudgetChange: (v: boolean) => void
  exploreBudgetValue: number
  onExploreBudgetValueChange: (v: number) => void
  solverPrecision: PrecisionRequest
  onSolverPrecisionChange: (v: PrecisionRequest) => void
  allowRepeatedParts: boolean
  onAllowRepeatedPartsChange: (v: boolean) => void
  timeLimitSec: TimeLimitSec
  onTimeLimitSecChange: (v: TimeLimitSec) => void
  availableMods: ModInfo[]
  modCompat?: ModCompatibility
  loadingMods: boolean
  modCategoryOptions: ModCategoryOption[]
  includedCategories: string[]
  excludedCategories: string[]
  onIncludedCategoriesChange: (v: string[]) => void
  onExcludedCategoriesChange: (v: string[]) => void
  includedModIds: string[]
  excludedModIds: string[]
  onIncludedModIdsChange: (v: string[]) => void
  onExcludedModIdsChange: (v: string[]) => void
  onToggleModInclude: (id: string) => void
  onToggleModExclude: (id: string) => void
  categorySearch: string
  onCategorySearchChange: (v: string) => void
  modSearch: string
  onModSearchChange: (v: string) => void
  fleaAvailable: boolean
  onFleaChange: (v: boolean) => void
  barterAvailable: boolean
  onBarterChange: (v: boolean) => void
  barterExcludeDogtags: boolean
  onBarterExcludeDogsChange: (v: boolean) => void
  playerLevel: number
  onPlayerLevelChange: (v: number) => void
  traderLevels: TraderLevels
  onTraderLevelsChange: (v: TraderLevels) => void
}

export function ExplorePanel(props: ExplorePanelProps) {
  const { t } = useTranslation()
  const inheritedLimits = inheritedLimitsOf(props.sharedRequest, t)
  const overridingLimit = props.useExploreBudget ? overridingLimitOf(props.exploreTradeoff, props.sharedRequest, t) : null
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <WeaponSelector
        guns={props.guns}
        selectedGunId={props.selectedGunId}
        onGunChange={props.onGunChange}
        multiple
        selectedGunIds={props.selectedGunIds}
        onGunIdsChange={props.onGunIdsChange}
        hint={t('explore.compare_hint')}
      />
      <Card size="small" title={<span style={{ userSelect: 'none' }}>{t('explore.tradeoff_strategy')}</span>}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {inheritedLimits.length > 0 && (
            <div role="group" aria-label={t('explore.inherited_limits')} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>{t('explore.inherited_limits')}</Typography.Text>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {inheritedLimits.map(({ id, label }) => (
                  <StatusTag
                    key={id}
                    tone="warning"
                    closable
                    closeIcon={
                      <button
                        type="button"
                        aria-label={t('ui.remove_tag', { name: label })}
                        style={{ padding: 0, border: 0, background: 'none', color: 'inherit', font: 'inherit', lineHeight: 'inherit', cursor: 'pointer' }}
                      >
                        <CloseOutlined />
                      </button>
                    }
                    onClose={e => {
                      e.preventDefault()
                      props.onClearLimit(id)
                    }}
                    style={{ whiteSpace: 'normal' }}
                  >
                    {label}
                  </StatusTag>
                ))}
              </div>
            </div>
          )}
          <Select aria-label={t('explore.tradeoff_strategy')} style={{ width: '100%' }} value={props.exploreTradeoff} onChange={props.onExploreTradeoffChange} options={[
            { value: 'price', label: props.useTrueErgo ? t('ui.tradeoff_ted_vs_recoil') : t('ui.tradeoff_ergo_vs_recoil') },
            { value: 'recoil', label: props.useTrueErgo ? t('ui.tradeoff_ted_vs_price') : t('ui.tradeoff_ergo_vs_price') },
            { value: 'ergo', label: t('ui.tradeoff_recoil_vs_price') },
          ]} />
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <Space size={4}>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>{t('optimize.true_ergo')}</Typography.Text>
              <HelpTip title={t('optimize.true_ergo_tooltip')} />
            </Space>
            <Segmented size="small" aria-label={t('optimize.true_ergo')} value={props.useTrueErgo ? 'on' : 'off'} onChange={v => props.onUseTrueErgoChange(v === 'on')} options={[{ label: t('ui.on'), value: 'on' }, { label: t('ui.off'), value: 'off' }]} />
          </div>
          {props.useTrueErgo && props.exploreTradeoff !== 'ergo' && (
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>{t('explore.ted_axis_hint')}</Typography.Text>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <FocusTooltip title={t('explore.resolution_tooltip')}>
                <Typography.Text type="secondary" tabIndex={0} style={{ fontSize: 12 }}>
                  {t('explore.resolution')}
                </Typography.Text>
              </FocusTooltip>
              <Typography.Text style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
                {props.exploreSteps}
              </Typography.Text>
            </div>
            <Slider
              ariaLabelForHandle={t('explore.resolution')}
              value={props.exploreSteps}
              onChange={props.onExploreStepsChange}
              min={MIN_EXPLORE_STEPS}
              max={MAX_EXPLORE_STEPS}
              step={1}
              tooltip={{ open: false }}
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
             <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {props.exploreTradeoff === 'price' ? t('explore.limit_price') : props.exploreTradeoff === 'recoil' ? t('explore.limit_recoil') : t('explore.limit_ergo')}
                </Typography.Text>
                <Segmented size="small" aria-label={(props.exploreTradeoff === 'price' ? t('explore.limit_price') : props.exploreTradeoff === 'recoil' ? t('explore.limit_recoil') : t('explore.limit_ergo'))} value={props.useExploreBudget ? 'on' : 'off'} onChange={v => props.onUseExploreBudgetChange(v === 'on')} options={[{ label: t('ui.on', 'On'), value: 'on' }, { label: t('ui.off', 'Off'), value: 'off' }]} />
             </div>
             {props.useExploreBudget && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                   <InputNumber
                     size="small"
                     aria-label={(props.exploreTradeoff === 'price' ? t('explore.limit_price') : props.exploreTradeoff === 'recoil' ? t('explore.limit_recoil') : t('explore.limit_ergo'))}
                     value={props.exploreBudgetValue}
                     onChange={v => props.onExploreBudgetValueChange(v ?? 0)}
                     min={0}
                     style={{ flex: 1 }}
                     prefix={props.exploreTradeoff === 'price' ? '₽' : undefined}
                   />
                </div>
             )}
             {overridingLimit !== null && (
               <Typography.Text type="warning" style={{ fontSize: 12 }}>{t('explore.limit_overridden', { limit: overridingLimit })}</Typography.Text>
             )}
          </div>
        </div>
      </Card>
      <ModFilter
        availableMods={props.availableMods}
        modCompat={props.modCompat}
        loadingMods={props.loadingMods}
        modCategoryOptions={props.modCategoryOptions}
        includedCategories={props.includedCategories}
        excludedCategories={props.excludedCategories}
        onIncludedCategoriesChange={props.onIncludedCategoriesChange}
        onExcludedCategoriesChange={props.onExcludedCategoriesChange}
        includedModIds={props.includedModIds}
        excludedModIds={props.excludedModIds}
        onIncludedModIdsChange={props.onIncludedModIdsChange}
        onExcludedModIdsChange={props.onExcludedModIdsChange}
        onToggleModInclude={props.onToggleModInclude}
        onToggleModExclude={props.onToggleModExclude}
        categorySearch={props.categorySearch}
        onCategorySearchChange={props.onCategorySearchChange}
        modSearch={props.modSearch}
        onModSearchChange={props.onModSearchChange}
      />
      <LevelConfig
        fleaAvailable={props.fleaAvailable}
        onFleaChange={props.onFleaChange}
        barterAvailable={props.barterAvailable}
        onBarterChange={props.onBarterChange}
        barterExcludeDogtags={props.barterExcludeDogtags}
        onBarterExcludeDogsChange={props.onBarterExcludeDogsChange}
        playerLevel={props.playerLevel}
        onPlayerLevelChange={props.onPlayerLevelChange}
        traderLevels={props.traderLevels}
        onTraderLevelsChange={props.onTraderLevelsChange}
      />
      <AdvancedOptions
        solverPrecision={props.solverPrecision}
        onSolverPrecisionChange={props.onSolverPrecisionChange}
        allowRepeatedParts={props.allowRepeatedParts}
        onAllowRepeatedPartsChange={props.onAllowRepeatedPartsChange}
        timeLimitSec={props.timeLimitSec}
        onTimeLimitSecChange={props.onTimeLimitSecChange}
      />
    </div>
  )
}
