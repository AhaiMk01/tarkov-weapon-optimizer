import type { ComponentProps } from 'react'

export interface IconProps extends ComponentProps<'span'> {
  spin?: boolean
  rotate?: number
}

/** The class `anticon` is what antd's component styles size, align and spin. */
export function Icon({ spin = false, rotate, strokeWidth = 1.5, className, children, ...rest }: IconProps & { strokeWidth?: number }) {
  return (
    <span aria-hidden="true" {...rest} className={['anticon', spin && 'anticon-spin', className].filter(Boolean).join(' ')}>
      <svg
        viewBox="0 0 16 16"
        width="1em"
        height="1em"
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        style={rotate ? { transform: `rotate(${rotate}deg)` } : undefined}
      >
        {children}
      </svg>
    </span>
  )
}
