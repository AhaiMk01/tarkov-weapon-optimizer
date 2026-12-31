import { theme, type ThemeConfig } from 'antd'
import { flatten, onColor } from './contrast'
import { themes, type Palette, type ThemeId } from './themes'

type Algorithm = Extract<NonNullable<ThemeConfig['algorithm']>, (...args: never[]) => unknown>

/** antd's algorithms repaint the seed colours (the dark one makes them darker), so a button and a value read from the palette would show two blues. */
const keepAccents: Algorithm = (seed, map = theme.defaultAlgorithm(seed)) => ({
  ...map,
  colorPrimary: seed.colorPrimary,
  colorPrimaryText: seed.colorPrimary,
  colorSuccess: seed.colorSuccess,
  colorSuccessText: seed.colorSuccess,
  colorWarning: seed.colorWarning,
  colorWarningText: seed.colorWarning,
  colorError: seed.colorError,
  colorErrorText: seed.colorError,
  colorInfo: seed.colorInfo,
  colorInfoText: seed.colorInfo,
  colorLink: seed.colorLink,
})

/**
 * The tinted fills and borders behind status and selected states, mixed with the theme's own panel instead of antd's fixed #141414 or white.
 * `<Tag color="gold">` and its siblings read the numbered steps, which antd paints the same in every theme and below 3:1 in a light one.
 */
function tints(palette: Palette): Record<string, string> {
  const tint = (color: string, opacity: number) => flatten(color, palette.colorBgContainer, opacity)
  const status = { Primary: palette.colorPrimary, Success: palette.colorSuccess, Warning: palette.colorWarning, Error: palette.colorError, Info: palette.colorInfo }
  const preset = { blue: palette.colorPrimary, green: palette.colorSuccess, gold: palette.colorWarning, orange: palette.colorWarning, red: palette.colorError, cyan: palette.colorInfo }
  return Object.fromEntries([
    ...Object.entries(status).flatMap(([name, color]) => [
      [`color${name}Bg`, tint(color, 0.1)],
      [`color${name}BgHover`, tint(color, 0.18)],
      [`color${name}Border`, tint(color, 0.35)],
    ]),
    // antd writes `gold7` and `gold-7` to one CSS variable and the later one wins, so both are set.
    ...Object.entries(preset).flatMap(([name, color]) => ['', '-'].flatMap(dash => [
      [`${name}${dash}1`, tint(color, 0.1)],
      [`${name}${dash}3`, tint(color, 0.35)],
      [`${name}${dash}7`, color],
    ])),
  ])
}

export function antdTheme(id: ThemeId): ThemeConfig {
  const { scheme, palette } = themes[id]
  const accent = palette.colorPrimary
  const onAccent = onColor(accent)
  const light = scheme === 'light'
  const control = light ? palette.colorBgElevated : palette.colorBgContainer
  return {
    algorithm: [scheme === 'dark' ? theme.darkAlgorithm : theme.defaultAlgorithm, keepAccents],
    token: {
      fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, 'Noto Sans', sans-serif, 'Apple Color Emoji', 'Segoe UI Emoji', 'Segoe UI Symbol', 'Noto Color Emoji'",
      ...palette,
      ...tints(palette),
      colorPrimaryHover: palette.colorLinkHover,
      colorPrimaryActive: palette.colorLinkActive,
      colorTextPlaceholder: palette.colorTextTertiary,
      borderRadiusLG: 10,
      fontSizeIcon: 14,
      screenMDMax: 1023,
      screenLGMin: 1024,
      screenLG: 1024,
    },
    components: {
      Button: { defaultBg: control, primaryColor: onAccent, dangerColor: onColor(palette.colorError), borderRadiusLG: 6 },
      Checkbox: { colorWhite: onAccent },
      Input: { colorBgContainer: control, hoverBg: control, activeBg: control },
      InputNumber: { colorBgContainer: control, hoverBg: control, activeBg: control, handleFontSize: 10 },
      Segmented: { trackBg: light ? palette.colorFillTertiary : palette.colorBgLayout, itemSelectedBg: accent, itemSelectedColor: onAccent },
      Select: { selectorBg: control },
      Slider: {
        railBg: palette.colorFill,
        railHoverBg: palette.colorFill,
        trackBg: accent,
        trackHoverBg: palette.colorLinkHover,
        handleColor: accent,
        dotActiveBorderColor: accent,
      },
      Table: { headerBorderRadius: 0, ...(light && { colorBgContainer: palette.colorBgLayout, headerBg: palette.colorBgContainer }) },
      Tag: { borderRadiusSM: 6 },
      Tooltip: {
        colorBgSpotlight: palette.colorBgElevated,
        colorTextLightSolid: palette.colorText,
        borderRadius: 7,
        controlHeight: 28,
        fontSize: 12,
        lineHeight: 1.5,
        maxWidth: 326,
        paddingSM: 10,
        paddingXS: 9,
      },
    },
  }
}
