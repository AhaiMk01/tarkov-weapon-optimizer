import { useTranslation } from 'react-i18next'
import { Segmented, Space, Typography } from 'antd'
import { HelpTip } from './HelpTip'
import type { PrecisionRequest } from '../../api/client'
import { ResetButton } from './ResetButton'
import { PanelLabel } from './PanelLabel'
import { CollapsibleSection } from './Section'
import { SwitchRow } from './SwitchRow'
import { advancedSummary } from './panelSummary'
import { ADVANCED_DEFAULTS, isAdvancedDefault, repeatedPartsApply, TIME_LIMIT_CHOICES_SEC } from './advancedDefaults'
import type { TimeLimitSec } from './advancedDefaults'

const { Text } = Typography

const labelStyle = { fontSize: 12 } as const
const rowStyle = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' } as const

interface AdvancedOptionsProps {
  solverPrecision: PrecisionRequest
  onSolverPrecisionChange: (v: PrecisionRequest) => void
  allowRepeatedParts: boolean
  onAllowRepeatedPartsChange: (v: boolean) => void
  timeLimitSec: TimeLimitSec
  onTimeLimitSecChange: (v: TimeLimitSec) => void
  /** Sweet Spot Mode belongs to Optimize: a panel that has no such request leaves both props out and the row is not shown. */
  useTchebycheff?: boolean
  onUseTchebycheffChange?: (v: boolean) => void
}

/**
 * The power-user menu: a compact section, closed by default, at the end of the optimize and explore side panels. Solver precision first, then
 * "Allow repeated parts" right under it (it only matters to Fast), the time limit, then Sweet Spot Mode on the Optimize tab. Later options go here too.
 */
export function AdvancedOptions({
  solverPrecision,
  onSolverPrecisionChange,
  allowRepeatedParts,
  onAllowRepeatedPartsChange,
  timeLimitSec,
  onTimeLimitSecChange,
  useTchebycheff,
  onUseTchebycheffChange,
}: AdvancedOptionsProps) {
  const { t, i18n } = useTranslation()
  const seconds = new Intl.NumberFormat(i18n.language || 'en', { style: 'unit', unit: 'second', unitDisplay: 'narrow' })
  const showSweetSpot = useTchebycheff !== undefined && onUseTchebycheffChange !== undefined
  const current = { solverPrecision, allowRepeatedParts, timeLimitSec, useTchebycheff }
  const atDefaults = isAdvancedDefault(current)
  const reset = () => {
    onSolverPrecisionChange(ADVANCED_DEFAULTS.solverPrecision)
    onAllowRepeatedPartsChange(ADVANCED_DEFAULTS.allowRepeatedParts)
    onTimeLimitSecChange(ADVANCED_DEFAULTS.timeLimitSec)
    if (showSweetSpot) onUseTchebycheffChange(ADVANCED_DEFAULTS.useTchebycheff)
  }
  return (
    <CollapsibleSection
      label={<PanelLabel title={t('advanced.title')} summary={advancedSummary(current, t)} />}
      extra={<ResetButton onReset={reset} disabled={atDefaults} />}
    >
      <Space orientation="vertical" style={{ width: '100%' }}>
        <div style={rowStyle}>
          <Space size={4}>
            <Text style={labelStyle}>{t('advanced.solver_precision')}</Text>
            <HelpTip heading={t('advanced.solver_precision')} title={t('sidebar.solver_precision_tooltip')} />
          </Space>
          <Segmented
            size="small"
            aria-label={t('advanced.solver_precision')}
            value={solverPrecision}
            onChange={(v) => onSolverPrecisionChange(v as PrecisionRequest)}
            options={[
              { label: t('sidebar.auto'), value: 'auto' },
              { label: t('sidebar.fast'), value: 'fast' },
              { label: t('sidebar.precise'), value: 'precise' },
            ]}
          />
        </div>
        <SwitchRow
          label={t('advanced.allow_repeated_parts')}
          help={t('advanced.allow_repeated_parts_tooltip')}
          disabled={!repeatedPartsApply(solverPrecision)}
          checked={allowRepeatedParts}
          onChange={onAllowRepeatedPartsChange}
        />
        <div style={rowStyle}>
          <Space size={4}>
            <Text style={labelStyle}>{t('advanced.time_limit')}</Text>
            <HelpTip heading={t('advanced.time_limit')} title={t('advanced.time_limit_tooltip')} />
          </Space>
          <Segmented
            size="small"
            aria-label={t('advanced.time_limit')}
            value={timeLimitSec}
            onChange={onTimeLimitSecChange}
            options={TIME_LIMIT_CHOICES_SEC.map(sec => ({ label: seconds.format(sec), value: sec }))}
          />
        </div>
        {showSweetSpot && (
          <SwitchRow label={t('optimize.tchebycheff')} help={t('optimize.tchebycheff_tooltip')} checked={useTchebycheff} onChange={onUseTchebycheffChange} />
        )}
      </Space>
    </CollapsibleSection>
  )
}
