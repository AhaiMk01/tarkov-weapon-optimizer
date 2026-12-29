import type { CSSProperties, ReactElement } from 'react'
import type { Tone } from '../common/resultView'
import { ErrorIcon, InfoIcon, SuccessIcon, WarningIcon } from '.'

export type StatusIcon = ReactElement<{ style?: CSSProperties }>

export const TONE_ICON: Record<Tone, StatusIcon> = {
  success: <SuccessIcon />,
  info: <InfoIcon />,
  warning: <WarningIcon />,
  error: <ErrorIcon />,
}

/** antd's message has no icon setting in ConfigProvider, so each toast carries its own. */
export const iconToast = (tone: Tone, content: string) => ({ type: tone, content, icon: TONE_ICON[tone] })
