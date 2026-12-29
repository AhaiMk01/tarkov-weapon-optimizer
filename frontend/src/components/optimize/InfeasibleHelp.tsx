import { useTranslation } from 'react-i18next'
import { Space, Spin, Typography } from 'antd'
import type { DiagnosisState } from '../../runs/runState'
import type { TraderLevels } from '../../solver/types'
import { RecoveryCard } from '../common/RecoveryCard'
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
  if (actions.length === 0 && !diagnosis.running && !diagnosis.complete) return null
  return (
    <RecoveryCard hint={t('relax.intro')} actions={actions.map(({ label, patch }) => ({ label, onClick: () => onRelax(patch) }))}>
      {diagnosis.running && (
        <Space size={8}>
          <Spin size="small" />
          <Text type="secondary">{t('relax.checking')}</Text>
        </Space>
      )}
      {diagnosis.complete && actions.length === 0 && <Text>{t('relax.none')}</Text>}
    </RecoveryCard>
  )
}
