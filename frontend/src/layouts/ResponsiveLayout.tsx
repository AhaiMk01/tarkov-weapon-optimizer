import { useEffect, useRef, type ReactNode } from 'react'
import { Grid, theme } from 'antd'
import { RunButton, type RunAction } from '../components/common/RunButton'
import { RunButtonsHidden } from '../components/common/runBar'
import { shouldRevealRight } from './revealRight'

interface ResponsiveLayoutProps {
  left: ReactNode
  right: ReactNode
  /** When this turns true while the panes are stacked, the right pane scrolls into view. */
  revealRight?: boolean
  /** The tab's run button, kept in reach at the bottom of a phone screen. */
  action: RunAction
}

export function ResponsiveLayout({ left, right, revealRight = false, action }: ResponsiveLayoutProps) {
  const screens = Grid.useBreakpoint()
  const isDesktop = screens.lg
  const showsRunBar = !screens.md
  const { token } = theme.useToken()
  const rightRef = useRef<HTMLDivElement>(null)
  const previous = useRef<boolean | undefined>(undefined)
  useEffect(() => {
    if (shouldRevealRight(previous.current, revealRight, !isDesktop)) {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      rightRef.current?.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' })
    }
    previous.current = revealRight
  }, [revealRight, isDesktop])
  return (
    <>
      <RunButtonsHidden value={showsRunBar}>
      <div style={{
        display: 'grid',
        gridTemplateColumns: isDesktop ? '360px minmax(0, 1fr)' : 'minmax(0, 1fr)',
        gap: 16,
        height: isDesktop ? '100%' : 'auto',
        flex: isDesktop ? 1 : 'none',
        minHeight: 0,
        overflowY: isDesktop ? 'hidden' : 'visible'
      }}>
        <div style={{ minWidth: 0, height: isDesktop ? '100%' : 'auto', overflowY: isDesktop ? 'auto' : 'visible', paddingRight: isDesktop ? 6 : 0, paddingBottom: 12 }}>
          {left}
        </div>
        <div ref={rightRef} style={{ minWidth: 0, height: isDesktop ? '100%' : 'auto', overflowY: isDesktop ? 'auto' : 'visible', paddingRight: isDesktop ? 6 : 0, paddingBottom: 12, scrollMarginTop: 8 }}>
          {right}
        </div>
      </div>
      </RunButtonsHidden>
      {showsRunBar && (
        <div style={{ display: 'grid', position: 'sticky', bottom: 0, zIndex: 10, margin: '0 -16px', padding: '8px 16px max(8px, env(safe-area-inset-bottom))', background: token.colorBgContainer, borderTop: `1px solid ${token.colorBorderSecondary}` }}>
          <RunButton {...action} />
        </div>
      )}
    </>
  )
}
