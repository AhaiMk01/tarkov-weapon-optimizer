import { useEffect, useRef, useState } from 'react'
import { Tooltip } from 'antd'
import type { GetRef, TooltipProps } from 'antd'

/**
 * A tooltip that also opens on keyboard focus. antd has no Escape handling, so a
 * focus-opened tooltip would cover nearby controls until focus leaves. Escape
 * closes it here, and stops there so it does not also close a surrounding modal.
 *
 * A closing modal gives focus back to the control that opened it. After a mouse
 * click that focus is not `:focus-visible`, and it must not open the tooltip.
 */
export function FocusTooltip(props: TooltipProps) {
  const [open, setOpen] = useState(false)
  const ref = useRef<GetRef<typeof Tooltip>>(null)
  const pointedAt = () => !!ref.current?.nativeElement?.matches(':hover, :focus-visible, :has(:focus-visible)')
  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      setOpen(false)
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [open])
  return <Tooltip ref={ref} trigger={['hover', 'focus']} {...props} open={open && !!props.title} onOpenChange={next => setOpen(next && pointedAt())} />
}
