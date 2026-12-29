import type { ReactNode } from 'react'
import { theme } from 'antd'

const { useToken } = theme

interface EmptyStateProps {
  icon: ReactNode
  title?: string
  description?: string
  action?: ReactNode
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  const { token } = useToken()
  return (
    <div style={{ boxSizing: 'border-box', maxWidth: 560, margin: '0 auto', padding: 'clamp(48px, 20vh, 220px) 24px 48px', textAlign: 'center' }}>
      <div style={{ fontSize: 48, color: token.colorTextQuaternary, marginBottom: 16 }}>{icon}</div>
      {title && <div style={{ fontSize: 20, fontWeight: 600, marginBottom: 8 }}>{title}</div>}
      {description && <div style={{ color: token.colorTextSecondary, marginBottom: 24 }}>{description}</div>}
      {action}
    </div>
  )
}
