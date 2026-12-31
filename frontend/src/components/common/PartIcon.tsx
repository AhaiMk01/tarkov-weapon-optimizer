import type { ComponentProps, ReactNode } from 'react'
import { usePicture } from './usePicture'

interface PartIconProps extends ComponentProps<'span'> {
  src?: string
  cutout?: string
  alt?: string
  size: number
  loading?: ComponentProps<'img'>['loading']
  /** Shown when the part has no picture. */
  fallback?: ReactNode
}

export function PartIcon({ src, cutout, alt = '', size, loading, fallback, children, ...rest }: PartIconProps) {
  const picture = usePicture(src, cutout)
  return (
    <span {...rest} className={size > 24 ? 'part-icon' : 'part-icon part-icon-small'} style={{ width: size, height: size }}>
      {picture.src ? <img {...picture} alt={alt} loading={loading} /> : fallback}
      {children}
    </span>
  )
}
