import type { GlobalToken } from 'antd'
import { amoledDarkPalette } from './amoledDark'
import { githubDarkPalette, oneDarkPalette, tokyoNightPalette } from './darkPalettes'
import { flexokiPaperPalette, nordSnowPalette } from './lightPalettes'

/**
 * What a theme decides. The surface tiers are the page (`colorBgLayout`), the panel (`colorBgContainer`) and the overlay (`colorBgElevated`),
 * from dark to light; in a light theme the page, where the results are, is lighter than the panel. Cards and rows on any tier use
 * `colorFillQuaternary`, which is lighter than the tier in every theme. The other fills are darker than the tier in a light theme.
 */
export type Palette = Pick<GlobalToken,
  | 'colorPrimary' | 'colorSuccess' | 'colorWarning' | 'colorError' | 'colorInfo'
  | 'colorLink' | 'colorLinkHover' | 'colorLinkActive'
  | 'colorBgBase' | 'colorBgLayout' | 'colorBgContainer' | 'colorBgElevated' | 'colorBgSpotlight'
  | 'colorText' | 'colorTextSecondary' | 'colorTextTertiary' | 'colorTextQuaternary'
  | 'colorBorder' | 'colorBorderSecondary'
  | 'colorFill' | 'colorFillSecondary' | 'colorFillTertiary' | 'colorFillQuaternary'>
  & Partial<Pick<GlobalToken, 'colorBgMask'>>

export const themes = {
  dark_onedark: { scheme: 'dark', palette: oneDarkPalette },
  dark_github: { scheme: 'dark', palette: githubDarkPalette },
  dark_tokyo: { scheme: 'dark', palette: tokyoNightPalette },
  amoled: { scheme: 'dark', palette: amoledDarkPalette },
  light_primer: { scheme: 'light', palette: nordSnowPalette },
  light_paper: { scheme: 'light', palette: flexokiPaperPalette },
} satisfies Record<string, { scheme: 'dark' | 'light'; palette: Palette }>

export const spotlightAmber = '#ffb84d'

export type ThemeId = keyof typeof themes

const STORAGE_KEY = 'theme'
const LEGACY_KEYS = ['themeChoice', 'themeMode']

export function readStoredTheme(): ThemeId {
  try {
    const raw = [STORAGE_KEY, ...LEGACY_KEYS].map(key => localStorage.getItem(key)).find(value => value !== null)
    return raw != null && Object.hasOwn(themes, raw) ? raw as ThemeId : 'dark_onedark'
  } catch {
    return 'dark_onedark'
  }
}

export function storeTheme(id: ThemeId): void {
  localStorage.setItem(STORAGE_KEY, id)
  for (const key of LEGACY_KEYS) localStorage.removeItem(key)
}
