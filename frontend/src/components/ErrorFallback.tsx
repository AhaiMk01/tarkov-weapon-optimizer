import { useTranslation } from 'react-i18next'
import { Button, ConfigProvider, Result, theme } from 'antd'
import type { FallbackProps } from 'react-error-boundary'

export function ErrorFallback({ error }: FallbackProps) {
  const { t } = useTranslation()
  const errorMessage = error instanceof Error ? error.message : String(error)
  return (
    <ConfigProvider theme={{ algorithm: theme.darkAlgorithm, token: { colorTextDescription: 'rgba(255, 255, 255, 0.65)' } }}>
      <Result
        status="error"
        title={t('error.title')}
        subTitle={errorMessage}
        extra={<Button type="primary" onClick={() => window.location.reload()}>{t('error.retry')}</Button>}
      />
    </ConfigProvider>
  )
}
