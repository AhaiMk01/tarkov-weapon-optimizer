import { useEffect, useRef, type ReactNode } from 'react'
import { Grid } from 'antd'
import { RunButton, type RunAction } from '../components/common/RunButton'
import { RunButtonsHidden } from '../components/common/runBar'
import { shouldRevealRight } from './revealRight'

interface ResponsiveLayoutProps {
  left: ReactNode
  right: ReactNode
  /** When this turns true while the panes are stacked, the right pane scrolls into view. */
  revealRight?: boolean
  /** The tab's run button, always in reach: at the foot of the rail, or at the bottom of the screen while the panes are stacked. */
  action: RunAction
}

export function ResponsiveLayout({ left, right, revealRight = false, action }: ResponsiveLayoutProps) {
  const split = !!Grid.useBreakpoint().lg
  const rightRef = useRef<HTMLDivElement>(null)
  const previous = useRef<boolean | undefined>(undefined)
  useEffect(() => {
    if (shouldRevealRight(previous.current, revealRight, !split)) {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      rightRef.current?.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' })
    }
    previous.current = revealRight
  }, [revealRight, split])
  const runBar = <div className="run-bar"><RunButton {...action} size="large" /></div>
  return (
    <div className="workbench" data-split={split}>
      <div className="workbench-rail">
        <div className="workbench-rail-scroll">{left}</div>
        {split && runBar}
      </div>
      <div ref={rightRef} className="workbench-canvas">
        <RunButtonsHidden value={!split}>{right}</RunButtonsHidden>
      </div>
      {!split && runBar}
    </div>
  )
}
