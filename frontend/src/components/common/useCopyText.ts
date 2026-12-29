import { App } from 'antd'
import { useTranslation } from 'react-i18next'
import { iconToast } from '../icons/toneIcon'
import { copyText } from './copyText'

export function useCopyText(): (text: string) => Promise<void> {
  const { t } = useTranslation()
  const { message } = App.useApp()
  return async text => {
    message.open(await copyText(text) ? iconToast('success', t('toast.copied')) : iconToast('error', t('toast.copy_failed')))
  }
}
