import { useTranslation } from 'react-i18next'
import { Space, Spin, Typography } from 'antd'
import type { DiagnosisState } from '../../runs/runState'
import { RecoveryCard } from '../common/RecoveryCard'
import { relaxationActionOf } from './relaxation'
import type { ControlPatch, RelaxationContext } from './relaxation'

const { Text } = Typography

interface InfeasibleHelpProps {
  diagnosis: DiagnosisState
  context: RelaxationContext
  onRelax: (patch: ControlPatch) => void
}

export function InfeasibleHelp({ diagnosis, context, onRelax }: InfeasibleHelpProps) {
  const { t } = useTranslation()
  const actions = diagnosis.relaxations.flatMap(r => relaxationActionOf(r, context, t) ?? [])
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
