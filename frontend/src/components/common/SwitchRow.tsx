import { useId, type ReactNode } from 'react'
import { Space, Switch, theme } from 'antd'
import { HelpTip } from './HelpTip'

interface SwitchRowProps {
  label: string
  help?: string
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  children?: ReactNode
}

export function SwitchRow({ label, help, checked, onChange, disabled, children }: SwitchRowProps) {
  const { token } = theme.useToken()
  const id = useId()
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 24 }}>
      <Space size={4}>
        <label htmlFor={id} style={{ fontSize: 12, color: token.colorText, cursor: disabled ? undefined : 'pointer' }}>{label}</label>
        {help && <HelpTip heading={label} title={help} />}
        {children}
      </Space>
      <Switch id={id} size="small" checked={checked} onChange={onChange} disabled={disabled} />
    </div>
  )
}
