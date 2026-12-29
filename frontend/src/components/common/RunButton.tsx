import { useContext, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from 'antd'
import { LoadingOutlined } from '@ant-design/icons'
import { RunButtonsHidden } from './runBar'
import { createRunClick } from './runClick'

export interface RunAction {
  label: string
  icon: ReactNode
  running: boolean
  cancelling: boolean
  disabled: boolean
  onRun: () => void
  onCancel: () => void
}

/** While cancelling it is `loading`, not `disabled`: antd ignores the clicks, and the browser does not take the keyboard focus away. */
export function RunButton({ label, icon, running, cancelling, disabled, onRun, onCancel, size, secondary = false }: RunAction & { size?: 'large'; secondary?: boolean }) {
  const { t } = useTranslation()
  const [click] = useState(() => createRunClick())
  if (useContext(RunButtonsHidden)) return null
  const labelsSharingOneCell = [label, t('ui.cancel_btn'), t('ui.cancelling')]
  const shown = !running ? 0 : cancelling ? 2 : 1
  return (
    <Button
      type={running || secondary ? 'default' : 'primary'}
      danger={running}
      size={size}
      icon={running ? <LoadingOutlined /> : icon}
      loading={running && cancelling}
      aria-disabled={running && cancelling}
      disabled={!running && disabled}
      onClick={() => click({ running, onRun, onCancel })}
    >
      <span style={{ display: 'grid' }}>
        {labelsSharingOneCell.map((text, i) => (
          <span key={i} style={{ gridArea: '1 / 1', visibility: i === shown ? 'visible' : 'hidden' }}>{text}</span>
        ))}
      </span>
    </Button>
  )
}
