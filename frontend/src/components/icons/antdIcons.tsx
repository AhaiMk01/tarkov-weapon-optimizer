import type { ConfigProviderProps, InputNumberProps } from 'antd'
import { ChevronIcon, CloseIcon, ErrorIcon, LoadingIcon } from '.'
import { TONE_ICON } from './toneIcon'

const statusIcons = {
  successIcon: TONE_ICON.success,
  infoIcon: TONE_ICON.info,
  warningIcon: TONE_ICON.warning,
  errorIcon: TONE_ICON.error,
}

export const antdIcons = {
  alert: statusIcons,
  button: { loadingIcon: <LoadingIcon /> },
  collapse: { expandIcon: ({ isActive }) => <ChevronIcon rotate={isActive ? 0 : -90} /> },
  drawer: { closeIcon: <CloseIcon /> },
  modal: { ...statusIcons, closeIcon: <CloseIcon /> },
  select: { suffixIcon: <ChevronIcon />, clearIcon: <ErrorIcon />, loadingIcon: <LoadingIcon />, removeIcon: <CloseIcon /> },
  spin: { indicator: <LoadingIcon /> },
  tabs: { more: { icon: <ChevronIcon /> } },
} satisfies ConfigProviderProps

/** antd's InputNumber has no icon setting in ConfigProvider. */
export const stepperIcons: InputNumberProps['controls'] = { upIcon: <ChevronIcon rotate={180} />, downIcon: <ChevronIcon /> }
