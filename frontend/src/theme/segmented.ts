import { onColor } from './contrast'

/** antd's own selected pill (`colorBgElevated`) is nearly the colour of its track in the dark palettes, so the chosen option takes the accent colour. */
export const segmentedTokens = (accent: string) => ({ itemSelectedBg: accent, itemSelectedColor: onColor(accent) })
