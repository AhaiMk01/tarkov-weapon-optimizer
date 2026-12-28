import { useTranslation } from 'react-i18next'
import { Button, Space, Spin, Typography } from 'antd'
import type { DiagnosisState } from '../../runs/runState'
import type { TraderLevels } from '../../solver/types'
import { relaxationActionOf } from './relaxation'
import type { ControlPatch } from './relaxation'

const { Text } = Typography

interface InfeasibleHelpProps {
  diagnosis: DiagnosisState
  traderLevels: TraderLevels
  onRelax: (patch: ControlPatch) => void
}

export function InfeasibleHelp({ diagnosis, traderLevels, onRelax }: InfeasibleHelpProps) {
  const { t } = useTranslation()
  const actions = diagnosis.relaxations.flatMap(r => relaxationActionOf(r, traderLevels, t) ?? [])
  return (
    <div aria-live="polite" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {actions.length > 0 && (
        <>
          <Text>{t('relax.intro')}</Text>
          <Space size={8} wrap>
            {actions.map(({ label, patch }) => (
              <Button key={label} style={{ height: 'auto', minHeight: 32, paddingBlock: 4, whiteSpace: 'normal', textAlign: 'start' }} onClick={() => onRelax(patch)}>{label}</Button>
            ))}
          </Space>
        </>
      )}
      {diagnosis.running && (
        <Space size={8}>
          <Spin size="small" />
          <Text type="secondary">{t('relax.checking')}</Text>
        </Space>
      )}
      {diagnosis.complete && actions.length === 0 && <Text>{t('relax.none')}</Text>}
    </div>
  )
}
