import type { Ref } from 'react'

export function WeaponSwatch({ name, color, current = false }: { name: string; color: string; current?: boolean }) {
  return (
    <span className="weapon-swatch" aria-current={current || undefined}>
      <span className="weapon-dot" style={{ background: color }} />
      {name}
    </span>
  )
}

interface WeaponLegendProps {
  weapons: readonly { id: string; name: string; color: string }[]
  currentId?: string
  ref?: Ref<HTMLDivElement>
}

export function WeaponLegend({ weapons, currentId, ref }: WeaponLegendProps) {
  return (
    <div ref={ref} className="weapon-legend">
      {weapons.map(({ id, name, color }) => <WeaponSwatch key={id} name={name} color={color} current={id === currentId} />)}
    </div>
  )
}
