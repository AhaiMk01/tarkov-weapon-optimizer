import type { KeyboardEvent, ReactNode } from 'react'

export interface ModeTab {
  key: string
  icon: ReactNode
  label: string
}

interface ModeTabsProps {
  label: string
  tabs: readonly ModeTab[]
  value: string
  onChange: (key: string) => void
  panelId: string
}

export function ModeTabs({ label, tabs, value, onChange, panelId }: ModeTabsProps) {
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const current = tabs.findIndex(tab => tab.key === value)
    const target = new Map([['ArrowLeft', current - 1], ['ArrowRight', current + 1], ['Home', 0], ['End', tabs.length - 1]]).get(event.key)
    if (target === undefined) return
    event.preventDefault()
    const next = (target + tabs.length) % tabs.length
    onChange(tabs[next].key)
    event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[next].focus()
  }
  return (
    <div role="tablist" aria-label={label} className="mode-tabs" onKeyDown={onKeyDown}>
      {tabs.map(tab => (
        <button
          key={tab.key}
          type="button"
          role="tab"
          className="mode-tab"
          aria-selected={tab.key === value}
          aria-controls={panelId}
          tabIndex={tab.key === value ? 0 : -1}
          onClick={() => onChange(tab.key)}
        >
          {tab.icon}
          <span className="mode-tab-label" data-label={tab.label}>{tab.label}</span>
        </button>
      ))}
    </div>
  )
}
