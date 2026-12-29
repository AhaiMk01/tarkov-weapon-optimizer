import { memo, type CSSProperties } from 'react'
import { CheckIcon, CloseIcon, MinusIcon } from '../icons'
import { PartIcon } from './PartIcon'

export type ModCardState = 'none' | 'included' | 'banned'

export const ModCard = memo(function ModCard({ id, name, shortName, shortNameStyle, icon, iconSize, meta, state, cannotRequireReason, banLabel, onPick, onBan }: {
  id: string
  name: string
  shortName?: string
  shortNameStyle: CSSProperties
  icon?: string
  iconSize: number
  meta: string
  state: ModCardState
  cannotRequireReason?: string
  banLabel: string
  onPick: (id: string) => void
  onBan: (id: string) => void
}) {
  return (
    <div className="mod-card" data-state={state} data-blocked={cannotRequireReason ? true : undefined} title={cannotRequireReason ? `${name}\n${cannotRequireReason}` : name}>
      <button
        type="button"
        className="mod-card-pick"
        aria-pressed={state === 'included'}
        aria-disabled={cannotRequireReason ? true : undefined}
        onClick={cannotRequireReason ? undefined : () => onPick(id)}
      >
        <PartIcon src={icon} size={iconSize} loading="lazy">
          {shortName && <span aria-hidden className="mod-card-short" style={shortNameStyle}>{shortName}</span>}
        </PartIcon>
        <span className="mod-card-name">{name}</span>
        {meta && <span className="mod-card-meta">{meta}</span>}
      </button>
      <button type="button" className="mod-card-ban" title={banLabel} aria-label={`${name} — ${banLabel}`} aria-pressed={state === 'banned'} onClick={() => onBan(id)}>
        <MinusIcon />
      </button>
      {state !== 'none' && <span className="mod-card-mark">{state === 'included' ? <CheckIcon /> : <CloseIcon />}</span>}
    </div>
  )
})
