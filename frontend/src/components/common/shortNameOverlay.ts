import type { CSSProperties } from 'react'
import type { GlobalToken } from 'antd'

export const shortNameOverlayStyle = (token: GlobalToken, compact = false): CSSProperties => ({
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
  background: token.colorBgSpotlight,
  color: token.colorTextLightSolid,
  pointerEvents: 'none',
  letterSpacing: '-0.01em',
})
