interface TabEvent {
  key: string
  shiftKey: boolean
  target: unknown
  preventDefault(): void
  stopPropagation(): void
}

interface Focusable { focus(): void }

interface OptionList {
  querySelectorAll(selector: string): Iterable<Focusable>
  querySelector(selector: string): Focusable | null
}

/** antd's Select keeps the keyboard away from buttons inside its options: Tab in its box picks the highlighted option. */
export function tabThroughOptions(event: TabEvent, box: Focusable | null, options: OptionList | null, activeId: string | null): void {
  const buttons = [...options?.querySelectorAll('button') ?? []]
  const at = buttons.findIndex(button => button === event.target)
  const goTo = (target: Focusable | null | undefined) => {
    event.preventDefault()
    target?.focus()
  }
  if (event.key === 'Escape' && at >= 0) {
    event.stopPropagation()
    goTo(box)
  }
  if (event.key !== 'Tab') return
  event.stopPropagation()
  if (at < 0) {
    if (!event.shiftKey && buttons.length > 0) goTo((activeId !== null && options?.querySelector(`[data-option="${activeId}"] button`)) || buttons[0])
  } else if (event.shiftKey && at === 0) {
    goTo(box)
  } else if (!event.shiftKey && at === buttons.length - 1) {
    // The browser then moves on from the box, to what follows it on the page.
    box?.focus()
  }
}
