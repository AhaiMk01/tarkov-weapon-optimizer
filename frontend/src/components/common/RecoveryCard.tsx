import type { ReactNode } from 'react'
import { Button, Card, Typography } from 'antd'

const { Text } = Typography

interface RecoveryCardProps {
  hint: string
  actions: readonly { label: string; onClick: () => void }[]
  children?: ReactNode
}

export function RecoveryCard({ hint, actions, children }: RecoveryCardProps) {
  return (
    <Card size="small">
      <div aria-live="polite" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {actions.length > 0 && (
          <>
            <Text>{hint}</Text>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {actions.map(({ label, onClick }) => (
                <Button key={label} style={{ height: 'auto', minHeight: 32, paddingBlock: 4, whiteSpace: 'normal', textAlign: 'start' }} onClick={onClick}>{label}</Button>
              ))}
            </div>
          </>
        )}
        {children}
      </div>
    </Card>
  )
}
