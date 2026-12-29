const CANCEL_COOLDOWN_MS = 250

interface RunClick {
  running: boolean
  onRun: () => void
  onCancel: () => void
}

/** The run button turns into Cancel under the pointer, so a double press must not stop what its first half started. */
export function createRunClick(now: () => number = () => performance.now()): (click: RunClick) => void {
  let lastRunAt = -Infinity
  return ({ running, onRun, onCancel }) => {
    if (!running) {
      lastRunAt = now()
      onRun()
    } else if (now() - lastRunAt >= CANCEL_COOLDOWN_MS) {
      onCancel()
    }
  }
}
