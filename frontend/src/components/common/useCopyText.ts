import { App } from 'antd'
import { useTranslation } from 'react-i18next'

function copyThroughSelection(text: string): boolean {
  const field = document.createElement('textarea')
  field.value = text
  field.style.position = 'fixed'
  field.style.left = '-9999px'
  document.body.appendChild(field)
  field.select()
  try {
    return document.execCommand('copy')
  } finally {
    field.remove()
  }
}

/** Copies a text and says whether it worked. A page served over plain HTTP has no `navigator.clipboard`, so it copies through a selection. */
export function useCopyText(): (text: string) => Promise<void> {
  const { t } = useTranslation()
  const { message } = App.useApp()
  return async text => {
    const copied = await navigator.clipboard?.writeText(text).then(() => true, () => false) || copyThroughSelection(text)
    if (copied) message.success(t('toast.copied'))
    else message.error(t('toast.copy_failed'))
  }
}
