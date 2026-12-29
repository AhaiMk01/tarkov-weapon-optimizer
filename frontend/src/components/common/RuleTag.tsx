import { Tag, theme, type TagProps } from 'antd'

/** A part or category the build must have (theme accent) or must not have (red). */
export function RuleTag({ rule, style, ...props }: Omit<TagProps, 'color'> & { rule: 'required' | 'banned' }) {
  const { token } = theme.useToken()
  const tint = rule === 'required'
    ? { color: token.colorPrimary, background: token.colorPrimaryBg, borderColor: token.colorPrimaryBorder }
    : { color: token.colorError, background: token.colorErrorBg, borderColor: token.colorErrorBorder }
  return <Tag {...props} style={{ ...tint, ...style }} />
}
