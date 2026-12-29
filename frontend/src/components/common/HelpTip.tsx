import { useTranslation } from 'react-i18next'
import { theme } from 'antd'
import { HelpIcon, InfoIcon } from '../icons'
import { FocusTooltip } from './FocusTooltip'
import { RichTip } from './RichTip'

/**
 * Help icon that keyboard and screen-reader users can reach. Its click and key
 * events stop here so it is safe inside a Collapse header, like ResetButton.
 */
export function HelpTip({
  heading,
  title,
  icon = 'question',
  tone = 'secondary',
  size = 12,
}: {
  heading?: string
  title: React.ReactNode
  icon?: 'question' | 'info'
  tone?: 'secondary' | 'tertiary'
  size?: number
}) {
  const { t } = useTranslation()
  const { token } = theme.useToken()
  const Icon = icon === 'info' ? InfoIcon : HelpIcon
  return (
    <FocusTooltip title={<RichTip heading={heading}>{title}</RichTip>}>
      <button
        type="button"
        className="help-tip"
        aria-label={t('ui.help')}
        onClick={e => e.stopPropagation()}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation() }}
        style={{
          display: 'inline-flex',
          verticalAlign: '-0.125em',
          margin: 0,
          padding: 0,
          border: 0,
          background: 'none',
          font: 'inherit',
          lineHeight: 1,
          cursor: 'help',
          color: tone === 'tertiary' ? token.colorTextTertiary : token.colorTextSecondary,
          fontSize: size,
        }}
      >
        <Icon />
      </button>
    </FocusTooltip>
  )
}
