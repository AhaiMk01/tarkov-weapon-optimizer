import type { ReactNode } from 'react'
import { Card, theme } from 'antd'

const { useToken } = theme

interface EmptyStateProps {
  icon: ReactNode
  title?: string
  description?: string
  action: ReactNode
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  const { token } = useToken()
  return (
    <Card style={{ width: '100%' }}>
      <div style={{ textAlign: 'center', padding: '48px 24px' }}>
        <div style={{ fontSize: 48, color: token.colorTextQuaternary, marginBottom: 16 }}>{icon}</div>
        {title && <div style={{ fontSize: 20, fontWeight: 600, marginBottom: 8 }}>{title}</div>}
        {description && <div style={{ color: token.colorTextSecondary, marginBottom: 24 }}>{description}</div>}
        {action}
      </div>
    </Card>
  )
}
