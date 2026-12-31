import { Fragment } from 'react'
import { useTranslation } from 'react-i18next'
import { Select, Space, Typography } from 'antd'
import { SearchIcon } from '../icons'
import type { Round } from '../../solver/types'
import { caliberLabel } from './caliberLabels'
import { HelpTip } from './HelpTip'
import type { RoundGroup } from './roundPicks'
import { SwitchRow } from './SwitchRow'

const { Text } = Typography
const small = { fontSize: 12 } as const

export interface AmmoPickerProps {
  groups: RoundGroup[]
  onPick: (caliber: string, roundId: string) => void
  onClear: () => void
  /** Absent where the search uses neither TrueErgo nor Prevent Overswing. */
  count?: { checked: boolean; onChange: (checked: boolean) => void }
  /** Of a comparison: the weapons in it without any round. */
  unloadableNames?: string[]
}

export function AmmoPicker({ groups, onPick, onClear, count, unloadableNames }: AmmoPickerProps) {
  const { t } = useTranslation()
  const labelOf = (group: RoundGroup) => caliberLabel(group.caliber.replace('Caliber', ''))
  const missing = groups.filter(group => group.picked === null)
  const optionOf = (round: Round) => ({ value: round.id, label: `${round.short_name} · ${round.weight} ${t('ui.weight_unit')}`, text: `${round.short_name} ${round.name}`.toLowerCase() })
  if (groups.length === 0 && !unloadableNames?.length) return unloadableNames ? null : <Text type="secondary" style={small}>{t('ammo.none')}</Text>
  const leftOutKey = groups.length > 0 ? 'ammo.left_out' : 'ammo.all_left_out'
  return (
    <div role="group" aria-label={t('ammo.title')} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {groups.length > 0 && (
        <Space size={4}>
          <Text style={small}>{t('ammo.title')}</Text>
          <HelpTip heading={t('ammo.title')} title={t('ammo.help')} />
        </Space>
      )}
      {groups.map(group => (
        <Fragment key={group.caliber}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {groups.length > 1 && <Text type="secondary" style={{ ...small, flex: '0 0 40%' }}>{labelOf(group)}</Text>}
            <Select
              size="small"
              aria-label={`${t('ammo.title')} ${labelOf(group)}`}
              style={{ flex: 1, minWidth: 0 }}
              allowClear
              placeholder={t('ammo.placeholder')}
              showSearch={{ searchIcon: <SearchIcon />, filterOption: (input, option) => option !== undefined && option.text.includes(input.toLowerCase()) }}
              value={group.picked?.id}
              onSelect={(id: string) => onPick(group.caliber, id)}
              onClear={onClear}
              options={group.rounds.toSorted((a, b) => a.short_name.localeCompare(b.short_name)).map(optionOf)}
            />
          </div>
          {group.switched && <Text type="secondary" style={small} role="status">{t('ammo.switched', { round: group.picked?.short_name })}</Text>}
        </Fragment>
      ))}
      {count && (
        <SwitchRow
          label={t('ammo.count')}
          help={t('ammo.count_help')}
          checked={count.checked}
          onChange={count.onChange}
          disabled={!count.checked && missing.length > 0}
        />
      )}
      {missing.length > 0 && (
        count?.checked
          ? <Text type="warning" style={small}>{t('ammo.missing', { caliber: missing.map(labelOf).join(', ') })}</Text>
          : <Text type="secondary" style={small}>{t('ammo.invite')}</Text>
      )}
      {!!unloadableNames?.length && (
        <Text type="warning" style={small}>{t(count?.checked && missing.length === 0 ? leftOutKey : 'ammo.none_for', { weapons: unloadableNames.join(', ') })}</Text>
      )}
    </div>
  )
}
