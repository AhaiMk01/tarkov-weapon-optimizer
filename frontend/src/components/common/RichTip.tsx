import type { ReactNode } from 'react'

/** In a string, each line is a paragraph and backticks hold formulas, one per line. */
function paragraphs(text: string): ReactNode {
  return text.split('`').map((part, i) => {
    const lines = part.split('\n').filter(line => line.trim())
    return i % 2
      ? <code key={i} className="rich-tip-formula">{lines.map(line => <span key={line}>{line}</span>)}</code>
      : lines.map(line => <p key={line}>{line}</p>)
  })
}

/** The content of a tooltip that explains something. A tooltip that only names a control takes a plain string instead. */
export function RichTip({ heading, children }: { heading?: ReactNode; children: ReactNode }) {
  return (
    <div className="rich-tip">
      {heading && <div className="rich-tip-heading">{heading}</div>}
      {typeof children === 'string' ? paragraphs(children) : children}
    </div>
  )
}
