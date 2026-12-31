import { LIFT_BY_BRIGHTNESS, PICTURE_LIFT } from '../../theme/pictureTone'

const BRIGHTNESS = '.5 .4 .1 0 0 '
const TABLE = LIFT_BY_BRIGHTNESS.map(share => share.toFixed(4)).join(' ')

/**
 * The `#picture-tone` filter of `.lit-picture` in index.css. One gain per pixel multiplies all three channels, so wood and tan keep their hue;
 * a curve per channel turns them yellow. Red counts for more than in luminance, or wood would be lifted as far as black steel.
 */
export function PictureTone() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <filter id="picture-tone" x="0" y="0" width="1" height="1" colorInterpolationFilters="sRGB">
        <feColorMatrix values={`${BRIGHTNESS.repeat(3)}0 0 0 0 1`} />
        <feComponentTransfer result="share">
          <feFuncR type="table" tableValues={TABLE} />
          <feFuncG type="table" tableValues={TABLE} />
          <feFuncB type="table" tableValues={TABLE} />
        </feComponentTransfer>
        <feComposite in="SourceGraphic" in2="share" operator="arithmetic" k1={PICTURE_LIFT} k2={1} />
        {/* The sum also raised the alpha of the soft edge pixels. */}
        <feComposite in2="SourceGraphic" operator="in" />
      </filter>
    </svg>
  )
}
