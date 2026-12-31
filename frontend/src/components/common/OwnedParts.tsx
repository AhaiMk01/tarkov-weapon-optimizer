import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, InputNumber, Tooltip, Typography, theme } from 'antd'
import type { ModInfo } from '../../api/client'
import { BagIcon, CloseIcon, LockIcon, UnlockIcon } from '../icons'
import { stepperIcons } from '../icons/antdIcons'
import { PartIcon } from './PartIcon'
import { copiesOf, withCopies } from './partRules'

const { Text } = Typography

const MAX_COPIES = 9

export type NamedPart = Pick<ModInfo, 'id' | 'name' | 'icon' | 'cutout'>

interface UnsoldRequiredPartsProps {
  parts: readonly NamedPart[]
  unsoldIds: ReadonlySet<string>
  ownedModIds: readonly string[]
  onToggleOwned: (id: string) => void
}

export function UnsoldRequiredParts({ parts, unsoldIds, ownedModIds, onToggleOwned }: UnsoldRequiredPartsProps) {
  const { t } = useTranslation()
  const missing = parts.filter(({ id }) => unsoldIds.has(id) && !ownedModIds.includes(id))
  if (missing.length === 0) return null
  return (
    <ul className="part-rule-list">
      {missing.map(({ id, name }) => (
        <li key={id}>
          <Text type="warning" className="part-rule-name">{t('sidebar.required_unsold', { name })}</Text>
          <Button size="small" icon={<BagIcon />} aria-label={`${t('gallery.mod_own')}: ${name}`} onClick={() => onToggleOwned(id)}>{t('gallery.mod_own')}</Button>
        </li>
      ))}
    </ul>
  )
}

interface OwnedPartLock {
  includedModIds: readonly string[]
  blockedIds: ReadonlySet<string>
  onToggleInclude: (id: string) => void
}

function LockButton({ id, name, includedModIds, blockedIds, onToggleInclude }: OwnedPartLock & { id: string; name: string }) {
  const { t } = useTranslation()
  const required = includedModIds.includes(id)
  const blocked = blockedIds.has(id)
  const label = t(required ? 'ui.lock_action_tooltip_remove' : 'ui.lock_action_tooltip_add')
  return (
    <Tooltip title={blocked ? t('gallery.mod_blocked') : label}>
      <Button
        size="small"
        type={required ? 'primary' : 'text'}
        icon={required ? <LockIcon /> : <UnlockIcon />}
        aria-label={`${label}: ${name}`}
        aria-pressed={required}
        aria-disabled={blocked || undefined}
        style={blocked ? { opacity: 0.45, cursor: 'not-allowed' } : undefined}
        onClick={blocked ? undefined : () => onToggleInclude(id)}
      />
    </Tooltip>
  )
}

interface OwnedPartListProps {
  parts: readonly NamedPart[]
  ownedModIds: string[]
  onOwnedModIdsChange: (ids: string[]) => void
  hint: string
  lock?: OwnedPartLock
  children?: ReactNode
}

export function OwnedPartList({ parts, ownedModIds, onOwnedModIdsChange, hint, lock, children }: OwnedPartListProps) {
  const { t } = useTranslation()
  const { token } = theme.useToken()
  const ids = [...new Set(ownedModIds)]
  if (ids.length === 0 && !children) return null
  return (
    <section aria-label={t('sidebar.owned_parts')}>
      <Text strong style={{ display: 'block', fontSize: 12 }}>{t('sidebar.owned_parts')}</Text>
      <Text type="secondary" style={{ display: 'block', fontSize: 12, lineHeight: 1.45 }}>{hint}</Text>
      {children}
      {ids.length > 0 && <ul className="part-rule-list">
        {ids.map(id => {
          const part = parts.find(p => p.id === id)
          const name = part?.name ?? id
          return (
            <li key={id}>
              <PartIcon src={part?.icon} cutout={part?.cutout} size={24} fallback={<BagIcon style={{ color: token.colorTextTertiary }} />} />
              <span className="part-rule-name">{name}</span>
              <InputNumber
                size="small"
                controls={stepperIcons}
                aria-label={`${t('sidebar.owned_copies')}: ${name}`}
                style={{ width: 52 }}
                min={1}
                max={MAX_COPIES}
                precision={0}
                value={copiesOf(ownedModIds, id)}
                onChange={copies => onOwnedModIdsChange(withCopies(ownedModIds, id, copies ?? 1))}
              />
              {lock && <LockButton id={id} name={name} {...lock} />}
              <Tooltip title={t('gallery.mod_disown')}>
                <Button size="small" type="text" icon={<CloseIcon />} aria-label={`${t('gallery.mod_disown')}: ${name}`} onClick={() => onOwnedModIdsChange(withCopies(ownedModIds, id, 0))} />
              </Tooltip>
            </li>
          )
        })}
      </ul>}
    </section>
  )
}
