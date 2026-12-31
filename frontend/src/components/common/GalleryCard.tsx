import { memo, useState } from 'react'
import { CheckIcon } from '../icons'
import './WeaponGallery.css'

/**
 * Own component so the entrance animation runs once per mount.
 * Keeping `wg-card-entering` in the parent's className string meant that any
 * change to the selected state rewrote the attribute and restarted the
 * animation, so picking a card (or selecting a whole group) made it blink out
 * and fade back in. Holding it as state, cleared on animationend, is immune to
 * that: the class only comes back on a real remount.
 */
export const GalleryCard = memo(function GalleryCard({
  itemId,
  name,
  image,
  meta,
  index,
  selected,
  blocked,
  showBadge,
  onPick,
}: {
  itemId: string
  name: string
  image?: string
  meta: string
  index: number
  selected: boolean
  blocked?: boolean
  showBadge: boolean
  onPick: (id: string) => void
}) {
  const [entering, setEntering] = useState(true)
  return (
    <div
      className={`wg-card${entering ? ' wg-card-entering' : ''}${selected ? ' wg-selected' : ''}`}
      style={{
        animationDelay: entering ? `${Math.min(index, 24) * 22}ms` : undefined,
        opacity: blocked ? 0.45 : undefined,
        cursor: blocked ? 'not-allowed' : undefined,
      }}
      onAnimationEnd={() => setEntering(false)}
    >
      <button
        type="button"
        className="wg-card-pick"
        aria-label={name}
        aria-pressed={showBadge ? selected : undefined}
        aria-disabled={blocked || undefined}
        onClick={() => onPick(itemId)}
      />
      <div className="wg-card-shadow" aria-hidden="true" />
      <div className="wg-card-media">
        {image && (
          <img
            className="lit-picture"
            src={image}
            alt=""
            loading="lazy"
            onLoad={e => e.currentTarget.classList.add('wg-loaded')}
            onError={e => e.currentTarget.classList.add('wg-loaded')}
          />
        )}
      </div>
      <div className="wg-name">{name}</div>
      <div className="wg-meta">{meta}</div>
      <div className="wg-card-light" aria-hidden="true" />
      <div className="wg-card-corners" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </div>
      {showBadge && selected && (
        <span className="wg-check">
          <CheckIcon />
        </span>
      )}
    </div>
  )
})
