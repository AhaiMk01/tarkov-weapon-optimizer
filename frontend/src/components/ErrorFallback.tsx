import { useTranslation } from 'react-i18next'
import { Button, ConfigProvider, Result } from 'antd'
import type { FallbackProps } from 'react-error-boundary'
import { antdTheme } from '../theme/antdTheme'
import { readStoredTheme } from '../theme/themes'
import { ErrorIcon } from './icons'

export function ErrorFallback({ error }: FallbackProps) {
  const { t } = useTranslation()
  const errorMessage = error instanceof Error ? error.message : String(error)
  return (
    <ConfigProvider theme={antdTheme(readStoredTheme())}>
      <Result
        status="error"
        icon={<ErrorIcon />}
        title={t('error.title')}
        subTitle={errorMessage}
        extra={<Button type="primary" onClick={() => window.location.reload()}>{t('error.retry')}</Button>}
      />
    </ConfigProvider>
  )
}
