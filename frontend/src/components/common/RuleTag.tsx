import { Tag, theme, type TagProps } from 'antd'

/** A part or category the build must have (theme accent) or must not have (red), or a part the player has (green). */
export function RuleTag({ rule, style, ...props }: Omit<TagProps, 'color'> & { rule: 'required' | 'banned' | 'owned' }) {
  const { token } = theme.useToken()
  const tint = {
    required: { color: token.colorPrimary, background: token.colorPrimaryBg, borderColor: token.colorPrimaryBorder },
    banned: { color: token.colorError, background: token.colorErrorBg, borderColor: token.colorErrorBorder },
    owned: { color: token.colorSuccess, background: token.colorSuccessBg, borderColor: token.colorSuccessBorder },
  }[rule]
  return <Tag {...props} style={{ ...tint, ...style }} />
}
