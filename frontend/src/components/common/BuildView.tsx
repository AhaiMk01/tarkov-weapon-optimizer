import type { ComponentProps } from 'react'
import { Grid } from 'antd'
import { BuildManifest } from './BuildManifest'
import { UsingPresetCard } from './UsingPresetCard'
import { partitionManifest, presetUsage } from './manifest'

type BuildViewProps = Omit<ComponentProps<typeof BuildManifest>, 'roomy'> & {
  narrow?: boolean
}

export function BuildView({ narrow = false, ...manifest }: BuildViewProps) {
  const roomy = !!Grid.useBreakpoint().xxxl && !narrow
  const { result, viewMode } = manifest
  const preset = result.selected_preset
  return (
    <div className="build-view">
      {preset && <UsingPresetCard preset={preset} retainedItems={partitionManifest(result).preset} usage={presetUsage(result)} viewMode={viewMode} />}
      <div>
        <BuildManifest {...manifest} roomy={roomy} />
      </div>
    </div>
  )
}
