import { memo, type CSSProperties } from 'react'
import { BagIcon, CheckIcon, CloseIcon, MinusIcon } from '../icons'
import { PartIcon } from './PartIcon'

export type ModCardState = 'none' | 'included' | 'banned' | 'owned'

const MARKS = { included: <CheckIcon />, banned: <CloseIcon />, owned: <BagIcon /> }

export const ModCard = memo(function ModCard({ id, name, shortName, shortNameStyle, icon, cutout, iconSize, meta, state, cannotRequireReason, banLabel, onPick, onBan, ownedNote, unsoldNote, unsoldReason, ownLabel, onOwn }: {
  id: string
  name: string
  shortName?: string
  shortNameStyle: CSSProperties
  icon?: string
  cutout?: string
  iconSize: number
  meta: string
  state: ModCardState
  cannotRequireReason?: string
  banLabel?: string
  onPick: (id: string) => void
  onBan?: (id: string) => void
  ownedNote?: string
  unsoldNote?: string
  unsoldReason?: string
  ownLabel?: string
  onOwn?: (id: string) => void
}) {
  return (
    <div className="mod-card" data-state={state} data-blocked={cannotRequireReason ? true : undefined} data-owned={ownedNote ? true : undefined} data-unsold={unsoldNote ? true : undefined} title={[name, cannotRequireReason, unsoldReason].filter(Boolean).join('\n')}>
      <button
        type="button"
        className="mod-card-pick"
        aria-pressed={state === 'included' || state === 'owned'}
        aria-disabled={cannotRequireReason ? true : undefined}
        onClick={cannotRequireReason ? undefined : () => onPick(id)}
      >
        <PartIcon src={icon} cutout={cutout} size={iconSize} loading="lazy">
          {shortName && <span aria-hidden className="mod-card-short" style={shortNameStyle}>{shortName}</span>}
        </PartIcon>
        <span className="mod-card-name">{name}</span>
        {meta && <span className="mod-card-meta">{meta}</span>}
        {(ownedNote || unsoldNote) && (
          <span className="mod-card-supply">
            {ownedNote && <span className="mod-card-owned">{ownedNote}</span>}
            {unsoldNote && <span className="mod-card-unsold">{unsoldNote}</span>}
          </span>
        )}
      </button>
      {onBan && (
        <button type="button" className="mod-card-ban" title={banLabel} aria-label={`${name} — ${banLabel}`} aria-pressed={state === 'banned'} onClick={() => onBan(id)}>
          <MinusIcon />
        </button>
      )}
      {onOwn && (
        <button type="button" className="mod-card-own" title={ownLabel} aria-label={`${name} — ${ownLabel}`} aria-pressed={ownedNote !== undefined} onClick={() => onOwn(id)}>
          <BagIcon />
        </button>
      )}
      {state !== 'none' && <span className="mod-card-mark">{MARKS[state]}</span>}
    </div>
  )
})
