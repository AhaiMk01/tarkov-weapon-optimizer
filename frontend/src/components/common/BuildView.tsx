import type { ComponentProps } from 'react'
import { Grid } from 'antd'
import { BuildManifest } from './BuildManifest'
import { UsingPresetCard } from './UsingPresetCard'
import { partitionManifest, presetUsage } from './manifest'

type BuildViewProps = Omit<ComponentProps<typeof BuildManifest>, 'roomy'> & {
  /** Set where the view is only part of the canvas: the preset then stays above the parts at every screen width. */
  narrow?: boolean
}

export function BuildView({ narrow = false, ...manifest }: BuildViewProps) {
  const roomy = !!Grid.useBreakpoint().xxxl && !narrow
  const { result, viewMode } = manifest
  const preset = result.selected_preset
  const retained = partitionManifest(result).preset
  const aside = roomy && preset != null && retained.length > 0
  return (
    <div className="build-view" data-aside={aside}>
      {preset && (
        <div>
          <UsingPresetCard key={String(aside)} aside={aside} preset={preset} retainedItems={retained} usage={presetUsage(result)} viewMode={viewMode} />
        </div>
      )}
      <div>
        <BuildManifest {...manifest} roomy={roomy} />
      </div>
    </div>
  )
}
