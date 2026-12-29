import type { ComponentProps, ReactNode } from 'react'

interface PartIconProps extends ComponentProps<'span'> {
  src?: string
  alt?: string
  size: number
  /** Shown when the part has no picture. */
  fallback?: ReactNode
}

export function PartIcon({ src, alt = '', size, fallback, children, ...rest }: PartIconProps) {
  return (
    <span {...rest} className={size > 24 ? 'part-icon' : 'part-icon part-icon-small'} style={{ width: size, height: size }}>
      {src ? <img src={src} alt={alt} /> : fallback}
      {children}
    </span>
  )
}
