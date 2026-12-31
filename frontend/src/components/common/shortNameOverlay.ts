import type { CSSProperties } from 'react'
import type { GlobalToken } from 'antd'
import { isDarkColor } from './galleryEffects'

/** Part pictures follow the theme; trader portraits do not, and most of them are dark. */
export const shortNameOverlayStyle = (token: GlobalToken, compact = false, onDark = isDarkColor(token.colorBgBase)): CSSProperties => ({
  position: 'absolute',
  top: 3,
  right: 3,
  boxSizing: 'border-box',
  maxWidth: 'calc(100% - 4px)',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  fontSize: compact ? 8 : 9,
  fontWeight: 600,
  lineHeight: compact ? '10px' : '11px',
  padding: compact ? '1px 2px' : '1px 3px',
  borderRadius: 3,
  ...(onDark
    ? { background: token.colorBgSpotlight, color: token.colorTextLightSolid }
    : { background: token.colorBgElevated, color: token.colorTextSecondary, boxShadow: `0 0 0 1px ${token.colorBorderSecondary}` }),
  pointerEvents: 'none',
  letterSpacing: '-0.01em',
})
