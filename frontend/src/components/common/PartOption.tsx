import { useTranslation } from 'react-i18next'
import { Button, Space, Typography, theme } from 'antd'
import type { ModInfo } from '../../api/client'
import { BagIcon, MinusIcon, PlusIcon } from '../icons'
import { PartIcon } from './PartIcon'

const { Text } = Typography

interface PartOptionProps {
  mod: Pick<ModInfo, 'id' | 'name' | 'icon' | 'cutout'>
  cannotRequire: boolean
  copies: number
  unsold: boolean
  onOwn: (id: string) => void
  onRequire: (id: string) => void
  onBan: (id: string) => void
}

export function PartOption({ mod: { id, name, icon, cutout }, cannotRequire, copies, unsold, onOwn, onRequire, onBan }: PartOptionProps) {
  const { t } = useTranslation()
  const { token } = theme.useToken()
  const owned = copies > 0
  const ownLabel = t(owned ? 'gallery.mod_disown' : 'gallery.mod_own')
  return (
    <div className="part-option" data-option={id} title={cannotRequire ? t('gallery.mod_blocked') : name}>
      {icon && <PartIcon src={icon} cutout={cutout} size={24} />}
      <span className="part-option-name">
        {name}
        {(owned || unsold) && (
          <span className="part-option-notes">
            {owned && <Text type="success">{t('gallery.owned_count', { count: copies })}</Text>}
            {unsold && <Text type="warning">{t('gallery.mod_unsold')}</Text>}
          </span>
        )}
      </span>
      <Space size={4} onClick={e => e.stopPropagation()}>
        <Button size="small" type="text" icon={<BagIcon />} title={ownLabel} aria-label={`${ownLabel}: ${name}`} aria-pressed={owned} onClick={() => onOwn(id)} style={{ color: owned ? token.colorSuccess : token.colorTextSecondary, background: owned ? token.colorSuccessBg : undefined }} />
        {!cannotRequire && <Button size="small" type="text" icon={<PlusIcon />} aria-label={`${t('ui.lock_action_tooltip_add')}: ${name}`} onClick={() => onRequire(id)} style={{ color: token.colorPrimary }} />}
        <Button size="small" type="text" icon={<MinusIcon />} aria-label={`${t('ui.ban_action_tooltip_add')}: ${name}`} onClick={() => onBan(id)} style={{ color: token.colorError }} />
      </Space>
    </div>
  )
}
