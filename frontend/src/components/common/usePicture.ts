import { useState } from 'react'
import type { ComponentProps } from 'react'
import { theme } from 'antd'
import { isDarkColor } from './galleryEffects'

/** tarkov.dev paints a dark square into `icon`, so a light theme shows `cutout`, the same picture on a transparent ground. */
export function pictureFor(onDark: boolean, icon?: string, cutout?: string, failed?: string): string | undefined {
  return !onDark && cutout && cutout !== failed ? cutout : icon
}

export function usePicture(icon?: string, cutout?: string): Pick<ComponentProps<'img'>, 'src' | 'className' | 'onError'> {
  const { token } = theme.useToken()
  const [failed, setFailed] = useState<string>()
  const src = pictureFor(isDarkColor(token.colorBgBase), icon, cutout, failed)
  if (!src || src !== cutout) return { src }
  return { src, className: 'lit-picture', onError: () => setFailed(cutout) }
}
