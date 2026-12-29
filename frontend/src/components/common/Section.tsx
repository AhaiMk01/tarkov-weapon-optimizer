import type { ReactNode } from 'react'
import { Collapse } from 'antd'

interface SectionProps {
  label: ReactNode
  extra?: ReactNode
  children: ReactNode
}

export function Section({ label, extra, children }: SectionProps) {
  return (
    <div className="band section-static">
      <div className="section-header">
        {label}
        {extra}
      </div>
      {children}
    </div>
  )
}

interface CollapsibleSectionProps extends SectionProps {
  defaultOpen?: boolean
  flush?: boolean
  onOpenChange?: (open: boolean) => void
}

export function CollapsibleSection({ label, extra, children, defaultOpen = false, flush = false, onOpenChange }: CollapsibleSectionProps) {
  return (
    <Collapse
      ghost
      className={flush ? 'section section-flush' : 'section'}
      expandIconPlacement="end"
      defaultActiveKey={defaultOpen ? ['body'] : []}
      onChange={keys => onOpenChange?.(keys.length > 0)}
      items={[{ key: 'body', label, extra, children: flush ? <div className="band-rows">{children}</div> : children }]}
    />
  )
}
