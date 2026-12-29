import { useTranslation } from 'react-i18next'
import { Checkbox, ConfigProvider, Slider, Segmented, Space, Divider, Typography, theme } from 'antd'
import { DEFAULT_TRADER_LEVELS, TRADER_DISABLED } from '../../solver/types'
import type { TraderLevels } from '../../solver/types'
import { ResetButton } from './ResetButton'
import { PanelLabel } from './PanelLabel'
import { CollapsibleSection } from './Section'
import { SwitchRow } from './SwitchRow'
import { DEFAULT_PLAYER_LEVEL, marketSummary } from './panelSummary'
import { commonTraderLevel, withAllTradersAt } from './traderLevels'

const { Text } = Typography

interface LevelConfigProps {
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

export function LevelConfig({
  fleaAvailable,
  onFleaChange,
  barterAvailable,
  onBarterChange,
  barterExcludeDogtags,
  onBarterExcludeDogsChange,
  playerLevel,
  onPlayerLevelChange,
  traderLevels,
  onTraderLevelsChange,
}: LevelConfigProps) {
  const { t } = useTranslation()
  const { token } = theme.useToken()
  const levelOptions = [1, 2, 3, 4].map(level => ({ label: t('ui.ll_level', { level }), value: level }))
  return (
    <CollapsibleSection
      label={<PanelLabel title={t('sidebar.player_trader_access')} summary={marketSummary({ fleaAvailable, barterAvailable, playerLevel, traderLevels }, t)} />}
      extra={<ResetButton onReset={() => { onFleaChange(true); onBarterChange(false); onBarterExcludeDogsChange(true); onPlayerLevelChange(DEFAULT_PLAYER_LEVEL); onTraderLevelsChange({ ...DEFAULT_TRADER_LEVELS }) }} />}
    >
      <Space orientation="vertical" style={{ width: '100%' }}>
        <SwitchRow label={t('sidebar.flea_market_access')} checked={fleaAvailable} onChange={onFleaChange} />
        <SwitchRow label={t('sidebar.barter_available')} checked={barterAvailable} onChange={onBarterChange} />
        {barterAvailable && (
          <Checkbox checked={barterExcludeDogtags} onChange={(e) => onBarterExcludeDogsChange(e.target.checked)}>
            <Text type="secondary" style={{ fontSize: 12 }}>{t('sidebar.barter_exclude_dogtags')}</Text>
          </Checkbox>
        )}
        <div>
          <Text type="secondary" style={{ fontSize: 12 }}>{t('sidebar.player_level')}: {playerLevel}</Text>
          <Slider ariaLabelForHandle={t('sidebar.player_level')} value={playerLevel} onChange={onPlayerLevelChange} min={1} max={79} />
        </div>
        <Divider style={{ margin: '8px 0' }} />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <Text strong style={{ fontSize: 12 }}>{t('sidebar.all_traders')}</Text>
          <Segmented size="small" aria-label={t('sidebar.all_traders')} value={commonTraderLevel(traderLevels) ?? 'mixed'} onChange={v => onTraderLevelsChange(withAllTradersAt(traderLevels, v as number))} options={levelOptions} />
        </div>
        {(Object.keys(traderLevels) as Array<keyof TraderLevels>).map(trader => {
          const disabled = traderLevels[trader] === TRADER_DISABLED
          return (
            <div key={trader} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <Text type="secondary" delete={disabled} style={{ fontSize: 12, minWidth: 70, opacity: disabled ? 0.45 : 1 }}>{t(`trader.${trader}`)}</Text>
              <ConfigProvider theme={{ components: { Segmented: disabled ? { itemSelectedBg: token.colorFill, itemSelectedColor: token.colorText } : {} } }}>
                <Segmented size="small" aria-label={t(`trader.${trader}`)} value={traderLevels[trader]} onChange={(v) => onTraderLevelsChange({ ...traderLevels, [trader]: v as number })} options={[{ label: t('ui.off'), value: TRADER_DISABLED }, ...levelOptions]} />
              </ConfigProvider>
            </div>
          )
        })}
      </Space>
    </CollapsibleSection>
  )
}
