declare const __APP_VERSION__: string;

import { Fragment, lazy, Suspense, useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback, useSyncExternalStore, type CSSProperties } from 'react'
import { flushSync } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { ConfigProvider, Layout, Select, Segmented, Spin, message, App as AntApp, theme, Typography, Space, Grid, Dropdown, Button, Tooltip } from 'antd'
import { BookIcon, BulbIcon, CloudIcon, DisplayIcon, ExploreIcon, GithubIcon, GlobeIcon, GunsmithIcon, HistoryIcon, MenuIcon, MoonIcon, OfflineIcon, OptimizeIcon, ReloadIcon, SunIcon } from './components/icons'
import { antdIcons } from './components/icons/antdIcons'
import { iconToast } from './components/icons/toneIcon'
import { getInfo, optimize, explore, getWeaponMods, getGunsmithTasks, computeMOAFloor, diagnose, clearDataCache } from './api/client'
import type { Gun, OptimizeResponse, ModInfo, ModCompatibility, ModCategoryOption, GunsmithTask, GameMode, PrecisionRequest } from './api/client'
import { exploreRequestOf, floorRequestKey, floorRequestOf, gunsmithRequestOf, optimizeRequestOf } from './api/requestDomain'
import type { RequestDomainState } from './api/requestDomain'
import { askedKeyOf } from './runs/askedKey'
import { ResponsiveLayout } from './layouts/ResponsiveLayout'
import { shoppingListLines } from './components/common/shoppingList'
import { useRequestController } from './components/common/useRequestController'
import { authorityOf, qualifierKey } from './components/common/resultView'
import { ALLOW_REPEATED_PARTS_STORAGE_KEY, readAllowRepeatedParts, readTimeLimitSec, TIME_LIMIT_STORAGE_KEY } from './components/common/advancedDefaults'
import { moaSliderRange } from './components/common/floorView'
import { WeaponGallery } from './components/common/WeaponGallery'
import { ModeTabs } from './components/common/ModeTabs'
import { EmptyState } from './components/common/EmptyState'
import type { RunAction } from './components/common/RunButton'
import { keepKnownPicks } from './components/common/weaponPick'
import { carryToOptimize, changeWeapons, clearRound, comparesLoaded, countedRounds, leftOutOf, loadOf, pickRound, roundGroupsOf, unloadable } from './components/common/roundPicks'
import type { AmmoTab, WeaponsByTab } from './components/common/roundPicks'
import { readSetup, SETUP_STORAGE_KEY } from './components/common/storedSetup'
import type { StoredSetup } from './components/common/storedSetup'
import { editRules, hasRules, NO_RULES, rulesThatApply, withCopies } from './components/common/partRules'
import type { KnownParts, PartRules } from './components/common/partRules'
import type { ExploreTradeoff } from './runs/runState'
import { createRunLifecycle } from './runs/runLifecycle'
import { unsoldPartIds } from './components/common/unsoldParts'
import { OptimizePanel } from './components/optimize/OptimizePanel'
import { OptimizeResult } from './components/optimize/OptimizeResult'
import type { ControlPatch } from './components/optimize/relaxation'
import { withoutCurveProof } from './components/explore/exploreBuild'
import type { RecoveryId, SharedRequest } from './components/explore/exploreLimits'
import { ExplorePanel } from './components/explore/ExplorePanel'
import { GunsmithPanel } from './components/gunsmith/GunsmithPanel'
import { GunsmithResult } from './components/gunsmith/GunsmithResult'
import { FLAGS, type FlagCode } from './flags'
import { antdTheme } from './theme/antdTheme'
import { readStoredTheme, storeTheme, type ThemeId } from './theme/themes'
import { includeCategoryInModFilter } from './solver/modCategoryFilter'
import { DEFAULT_TRADER_LEVELS, TRADER_DISABLED, type TraderLevels } from './solver/types'
import { createViewLoader } from './lazyView'
import { formatPrice } from './components/common/statFormat'
import { readManifestView, storeManifestView } from './components/common/manifestView'

const { Header, Content, Footer } = Layout
const { Text, Link } = Typography

/** Author GitHub profile (footer link). */
const GITHUB_PROFILE_URL = 'https://github.com/AhaiMk01'
/** Game item / mod API and site credit. */
const TARKOV_DEV_URL = 'https://tarkov.dev'
const { useToken } = theme
const MODE_PANEL_ID = 'mode-panel'

const viewLoader = createViewLoader({ storage: sessionStorage, reload: () => window.location.reload() })
const ChangelogModal = lazy(() => viewLoader.load('changelog', () => import('./components/common/ChangelogModal')).then(m => ({ default: m.ChangelogModal })))
const MethodologyModal = lazy(() => viewLoader.load('methodology', () => import('./components/common/MethodologyModal')).then(m => ({ default: m.MethodologyModal })))
const ExploreResult = lazy(() => viewLoader.load('explore', () => import('./components/explore/ExploreResult')).then(m => ({ default: m.ExploreResult })))

const Flag = ({ country, style, className }: { country: FlagCode; style?: CSSProperties; className?: string }) => (
  <img src={FLAGS[country]} width={20} height={15} alt="" className={className} style={{ width: '1.333333em', height: '1em', ...style }} />
)

const languages: { code: string; name: string; country: FlagCode }[] = [
  { code: 'en', name: 'English', country: 'us' },
  { code: 'ru', name: 'Русский', country: 'ru' },
  { code: 'zh', name: '中文', country: 'cn' },
  { code: 'es', name: 'Español', country: 'es' },
  { code: 'de', name: 'Deutsch', country: 'de' },
  { code: 'fr', name: 'Français', country: 'fr' },
  { code: 'it', name: 'Italiano', country: 'it' },
  { code: 'ja', name: '日本語', country: 'jp' },
  { code: 'ko', name: '한국어', country: 'kr' },
  { code: 'pl', name: 'Polski', country: 'pl' },
  { code: 'pt', name: 'Português', country: 'br' },
  { code: 'tr', name: 'Türkçe', country: 'tr' },
  { code: 'cs', name: 'Čeština', country: 'cz' },
  { code: 'hu', name: 'Magyar', country: 'hu' },
  { code: 'ro', name: 'Română', country: 'ro' },
  { code: 'sk', name: 'Slovenčina', country: 'sk' },
]

/** The browser may report a regional tag such as `en-US`. */
const languageOf = (tag: string | undefined) => languages.find(l => tag?.startsWith(l.code)) ?? languages[0]

const LEVEL_CONFIG_STORAGE_KEY = 'levelConfig'

const MIN_LOADING_MS = 500
const TOAST_TOP_CLEAR_OF_CONTROLS = 'calc(100dvh - 112px)'
const TOAST_CONFIG = { top: TOAST_TOP_CLEAR_OF_CONTROLS, maxCount: 1 }

/** PvP = `regular`, PvP season = `pvp-season`, PvE = `pve` (matches API / Tarkov.dev). */
const GAME_MODE_STORAGE_KEY = 'mode'
const GAME_MODE_LEGACY_KEY = 'gameMode'

const TRADER_LEVEL_KEYS: (keyof TraderLevels)[] = ['prapor', 'skier', 'peacekeeper', 'mechanic', 'jaeger', 'ref']

function readStoredGameMode(): GameMode {
  const fromMode = localStorage.getItem(GAME_MODE_STORAGE_KEY)
  const fromLegacy = localStorage.getItem(GAME_MODE_LEGACY_KEY)
  const raw = fromMode ?? fromLegacy
  const result: GameMode = raw === 'pve' || raw === 'pvp-season' ? raw : 'regular'
  if (!fromMode && fromLegacy) {
    try {
      localStorage.setItem(GAME_MODE_STORAGE_KEY, result)
      localStorage.removeItem(GAME_MODE_LEGACY_KEY)
    } catch {
      /* ignore */
    }
  }
  return result
}

function readStoredLevelConfig(): { playerLevel: number; fleaAvailable: boolean; barterAvailable: boolean; barterExcludeDogtags: boolean; traderLevels: TraderLevels } {
  const fallback = { playerLevel: 60, fleaAvailable: true, barterAvailable: false, barterExcludeDogtags: true, traderLevels: { ...DEFAULT_TRADER_LEVELS } }
  try {
    const raw = localStorage.getItem(LEVEL_CONFIG_STORAGE_KEY)
    if (!raw) return fallback
    const o = JSON.parse(raw) as {
      playerLevel?: unknown
      fleaAvailable?: unknown
      barterAvailable?: unknown
      barterExcludeDogtags?: unknown
      traderLevels?: Record<string, unknown>
    }
    const traderLevels = { ...DEFAULT_TRADER_LEVELS }
    if (o.traderLevels && typeof o.traderLevels === 'object') {
      for (const k of TRADER_LEVEL_KEYS) {
        const v = o.traderLevels[k as string]
        // TRADER_DISABLED (0) is a valid stored value — a trader the user turned
        // off must stay off across reloads, so the floor here is 0, not 1.
        if (typeof v === 'number' && Number.isInteger(v) && v >= TRADER_DISABLED && v <= 4) {
          traderLevels[k] = v
        }
      }
    }
    let playerLevel = fallback.playerLevel
    if (typeof o.playerLevel === 'number' && Number.isFinite(o.playerLevel)) {
      playerLevel = Math.max(1, Math.min(79, Math.round(o.playerLevel)))
    }
    const fleaAvailable = typeof o.fleaAvailable === 'boolean' ? o.fleaAvailable : fallback.fleaAvailable
    const barterAvailable = typeof o.barterAvailable === 'boolean' ? o.barterAvailable : fallback.barterAvailable
    const barterExcludeDogtags = typeof o.barterExcludeDogtags === 'boolean' ? o.barterExcludeDogtags : fallback.barterExcludeDogtags
    return { playerLevel, fleaAvailable, barterAvailable, barterExcludeDogtags, traderLevels }
  } catch {
    return fallback
  }
}

function modCategoryOptionsFrom(mods: ModInfo[]): ModCategoryOption[] {
  const usedIds = new Set(mods.map(m => m.category_id).filter(Boolean))
  const byId = new Map<string, { name: string; normalized: string; childIds: string[] }>()
  for (const m of mods) {
    if (!m.category_id || !m.category) continue
    if (!byId.has(m.category_id)) {
      const displayName = (m.handbook_categories && m.handbook_categories.length > 0)
        ? m.handbook_categories[0]
        : (m.category.split(' > ').pop() || m.category)
      byId.set(m.category_id, {
        name: displayName,
        normalized: m.category_normalized ?? '',
        childIds: m.category_child_ids ?? [],
      })
    }
  }
  return [...byId.entries()]
    .filter(([, meta]) =>
      includeCategoryInModFilter({
        categoryNormalized: meta.normalized,
        childCategoryIds: meta.childIds,
        usedCategoryIds: usedIds,
      }),
    )
    .map(([id, meta]) => ({ id, name: meta.name }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

const toggled = (ids: string[], id: string): string[] => ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]

const knownPartsOf = (mods: ModInfo[]): KnownParts => ({
  modIds: new Set(mods.map(m => m.id)),
  categoryIds: new Set(modCategoryOptionsFrom(mods).map(c => c.id)),
})

const NO_MODS: ModInfo[] = []

function AppContent({
  themeId,
  onThemeChange,
}: {
  themeId: ThemeId
  onThemeChange: (id: ThemeId) => void
}) {
  const { t, i18n } = useTranslation()
  const { token } = useToken()
  const screens = Grid.useBreakpoint()
  const isMobile = !screens.md
  const stacked = !screens.lg
  const [messageApi, contextHolder] = message.useMessage(TOAST_CONFIG)
  const [gameMode, setGameMode] = useState<GameMode>(() => readStoredGameMode())
  const [guns, setGuns] = useState<Gun[]>([])
  const [stored] = useState(() => readSetup(localStorage.getItem(SETUP_STORAGE_KEY)))
  const [selectedGunId, setSelectedGunId] = useState(stored.weaponId)
  const [pickerOpen, setPickerOpen] = useState(false)
  const activeLanguage = languageOf(i18n.language)
  const lang = activeLanguage.code
  const dataKey = `${gameMode}|${lang}`
  const [loaded, setLoaded] = useState<{ key: string; ok: boolean } | null>(null)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const loading = loaded?.key !== dataKey
  const dataReady = !loading && loaded.ok
  const [availableMods, setAvailableMods] = useState<ModInfo[]>([])
  const [availableModsFor, setAvailableModsFor] = useState('')
  const [modCompat, setModCompat] = useState<ModCompatibility>({ conflicts: {}, slots_by_item: {} })
  const [loadingMods, setLoadingMods] = useState(false)
  const [ergoWeight, setErgoWeight] = useState(stored.ergoWeight)
  const [recoilWeight, setRecoilWeight] = useState(stored.recoilWeight)
  const [priceWeight, setPriceWeight] = useState(stored.priceWeight)
  const [useTrueErgo, setUseTrueErgo] = useState<boolean>(() => (localStorage.getItem('useTrueErgo') ?? localStorage.getItem('useEvoErgo')) === 'true')
  const [useTchebycheff, setUseTchebycheff] = useState<boolean>(() => localStorage.getItem('useTchebycheff') === 'true')
  const [useBudget, setUseBudget] = useState(stored.useBudget)
  const [maxPrice, setMaxPrice] = useState(stored.maxPrice)
  const [minErgo, setMinErgo] = useState(stored.minErgo)
  const [useMinMag, setUseMinMag] = useState(stored.useMinMag)
  const [minMagCapacity, setMinMagCapacity] = useState(stored.minMagCapacity)
  const [useMOA, setUseMOA] = useState(stored.useMOA)
  const [preventOverswing, setPreventOverswing] = useState<boolean>(() => localStorage.getItem('preventOverswing') === 'true')
  const [equipErgoPenalty, setEquipErgoPenalty] = useState<number>(() => Number(localStorage.getItem('equipErgoPenalty') ?? 0))
  const [countRounds, setCountRounds] = useState(stored.countRounds)
  const [ammo, setAmmo] = useState(stored.ammo)
  const [maxMOA, setMaxMOA] = useState(stored.maxMOA)
  const [useExactMOAFloor, setUseExactMOAFloor] = useState<boolean>(() => localStorage.getItem('useExactMOAFloor') !== 'false')
  /** Raised by the Retry button: asks the floor again for an unchanged domain after a cancel or a failure. */
  const [floorRetry, setFloorRetry] = useState(0)
  const [rules, setRules] = useState<PartRules>(() => {
    const { includedModIds, excludedModIds, includedCategories, excludedCategories, ownedModIds } = stored
    return { includedModIds, excludedModIds, includedCategories, excludedCategories, ownedModIds }
  })
  const [modSearch, setModSearch] = useState('')
  const [categorySearch, setCategorySearch] = useState('')
  const initialLevelConfig = useMemo(() => readStoredLevelConfig(), [])
  const [playerLevel, setPlayerLevel] = useState(initialLevelConfig.playerLevel)
  const [fleaAvailable, setFleaAvailable] = useState(initialLevelConfig.fleaAvailable)
  const [barterAvailable, setBarterAvailable] = useState(initialLevelConfig.barterAvailable)
  const [barterExcludeDogtags, setBarterExcludeDogtags] = useState(initialLevelConfig.barterExcludeDogtags)
  const [solverPrecision, setSolverPrecision] = useState<PrecisionRequest>(() => {
    const s = localStorage.getItem('solverPrecision')
    if (s === 'fast' || s === 'precise' || s === 'auto') return s
    return 'auto'
  })
  /** Advanced menu, Fast only: allow several copies of one part (default off: one copy of each part). Precise ignores it. */
  const [allowRepeatedParts, setAllowRepeatedParts] = useState<boolean>(() => readAllowRepeatedParts(localStorage.getItem(ALLOW_REPEATED_PARTS_STORAGE_KEY)))
  /** Advanced menu: how long one Optimize, Explore (per weapon) or Gunsmith search may run. */
  const [timeLimitSec, setTimeLimitSec] = useState(() => readTimeLimitSec(localStorage.getItem(TIME_LIMIT_STORAGE_KEY)))
  const [traderLevels, setTraderLevels] = useState(initialLevelConfig.traderLevels)
  const [activeTab, setActiveTab] = useState<string>(viewLoader.reopened === 'explore' ? 'explore' : 'optimize')
  const [viewMode, setViewMode] = useState(() => readManifestView(localStorage))
  const [exploreTradeoff, setExploreTradeoff] = useState<ExploreTradeoff>(stored.exploreTradeoff)
  /** Sweep granularity per weapon. Costs roughly one solve per step, per weapon,
   *  so it multiplies with the number of weapons being compared. */
  const [exploreSteps, setExploreSteps] = useState(stored.exploreSteps)
  const [exploreWeaponIds, setExploreWeaponIds] = useState(stored.exploreIds)
  const [exploreModsByGun, setExploreModsByGun] = useState<ReadonlyMap<string, ModInfo[]>>(new Map())
  const [loadingExploreMods, setLoadingExploreMods] = useState(false)
  const exploreModsRequestSeq = useRef(0)
  const [useExploreBudget, setUseExploreBudget] = useState(stored.useExploreBudget)
  const [exploreBudgetValue, setExploreBudgetValue] = useState(stored.exploreBudgetValue)
  const [gunsmithTasks, setGunsmithTasks] = useState<GunsmithTask[]>([])
  const [gunsmithTasksSaved, setGunsmithTasksSaved] = useState(false)
  const [selectedTaskId, setSelectedTaskId] = useState(stored.gunsmithTaskId)
  const [taskParts, setTaskParts] = useState<{ key: string; mods: ModInfo[] }>({ key: '', mods: [] })
  const modsRequestSeq = useRef(0)
  const optimizeResultRef = useRef<HTMLDivElement>(null)
  const [changelogOpen, setChangelogOpen] = useState<boolean | null>(viewLoader.reopened === 'changelog' ? true : null)
  const [methodologyOpen, setMethodologyOpen] = useState<boolean | null>(viewLoader.reopened === 'methodology' ? true : null)
  const [refreshing, setRefreshing] = useState(false)
  const messageApiRef = useRef(messageApi)
  const tRef = useRef(t)
  /** The tab whose result is on screen, `null` while the weapon gallery covers it. */
  const shownTabRef = useRef<string | null>(null)
  const contentRef = useRef<HTMLElement>(null)
  const picksRef = useRef({ selectedId: selectedGunId, exploreIds: exploreWeaponIds })
  useLayoutEffect(() => {
    messageApiRef.current = messageApi
    tRef.current = t
    picksRef.current = { selectedId: selectedGunId, exploreIds: exploreWeaponIds }
  })
  const optimizeCtl = useRequestController()
  const exploreCtl = useRequestController()
  const gunsmithCtl = useRequestController()
  const floorCtl = useRequestController()
  /** The run lifecycle (`runs/`): sequences every Optimize, Explore, Gunsmith and MOA floor request; the component renders what it holds. */
  // `announce` reads the refs when a request finishes, never while this initializer runs.
  // eslint-disable-next-line react-hooks/refs
  const [runs] = useState(() => createRunLifecycle({
    api: { optimize, explore, computeMOAFloor, diagnose },
    controllers: { optimize: optimizeCtl, explore: exploreCtl, gunsmith: gunsmithCtl, floor: floorCtl },
    // A finished request says what its result's headline says: never "complete" for anything but a proved optimum.
    announce: toast => {
      if (toast.shownIn !== undefined && toast.shownIn === shownTabRef.current) return
      messageApiRef.current.open(iconToast(toast.type, tRef.current(toast.key, toast.params ?? {})))
    },
    logError: (message, error) => console.error(message, error),
    setTimer: (fn, ms) => {
      const timer = setTimeout(fn, ms)
      return () => clearTimeout(timer)
    },
  }))
  const { optimize: optimizeRun, lastBuild, diagnosis, explore: exploreRun, gunsmith: gunsmithRun, floor } = useSyncExternalStore(runs.subscribe, runs.getState)

  const changeLanguage = (code: string) => { if (code !== lang) void i18n.changeLanguage(code) }

  const handleForceRefresh = async () => {
    if (refreshing) return
    setRefreshing(true)
    try {
      await clearDataCache()
      messageApi.open(iconToast('success', t('toast.refresh_done')))
      setTimeout(() => window.location.reload(), 400)
    } catch (err) {
      console.error('Force refresh failed', err)
      messageApi.open(iconToast('error', t('toast.refresh_failed')))
      setRefreshing(false)
    }
  }

  useEffect(() => {
    localStorage.setItem(GAME_MODE_STORAGE_KEY, gameMode)
    localStorage.removeItem(GAME_MODE_LEGACY_KEY)
  }, [gameMode])
  useEffect(() => storeManifestView(localStorage, viewMode), [viewMode])
  useEffect(() => { localStorage.setItem('solverPrecision', solverPrecision) }, [solverPrecision])
  useEffect(() => { localStorage.setItem(ALLOW_REPEATED_PARTS_STORAGE_KEY, String(allowRepeatedParts)) }, [allowRepeatedParts])
  useEffect(() => { localStorage.setItem(TIME_LIMIT_STORAGE_KEY, String(timeLimitSec)) }, [timeLimitSec])
  useEffect(() => { localStorage.setItem('useExactMOAFloor', String(useExactMOAFloor)) }, [useExactMOAFloor])
  useEffect(() => { localStorage.setItem('useTrueErgo', String(useTrueErgo)); localStorage.removeItem('useEvoErgo') }, [useTrueErgo])
  useEffect(() => { localStorage.setItem('useTchebycheff', String(useTchebycheff)) }, [useTchebycheff])
  useEffect(() => { localStorage.setItem('preventOverswing', String(preventOverswing)) }, [preventOverswing])
  useEffect(() => { localStorage.setItem('equipErgoPenalty', String(equipErgoPenalty)) }, [equipErgoPenalty])
  useEffect(() => {
    localStorage.setItem(
      LEVEL_CONFIG_STORAGE_KEY,
      JSON.stringify({ playerLevel, fleaAvailable, barterAvailable, barterExcludeDogtags, traderLevels }),
    )
  }, [playerLevel, fleaAvailable, barterAvailable, barterExcludeDogtags, traderLevels])

  const filterScope = `${exploreWeaponIds[0] ?? selectedGunId}|${gameMode}`
  useEffect(() => {
    const setup: StoredSetup = {
      weaponId: selectedGunId, exploreIds: exploreWeaponIds, ergoWeight, recoilWeight, priceWeight, useBudget, maxPrice, minErgo, useMinMag, minMagCapacity,
      useMOA, maxMOA, filterScope, ...rules, exploreTradeoff, exploreSteps, useExploreBudget,
      exploreBudgetValue, gunsmithTaskId: selectedTaskId, countRounds, ammo,
    }
    localStorage.setItem(SETUP_STORAGE_KEY, JSON.stringify(setup))
  }, [selectedGunId, exploreWeaponIds, ergoWeight, recoilWeight, priceWeight, useBudget, maxPrice, minErgo, useMinMag, minMagCapacity, useMOA, maxMOA, filterScope,
    rules, exploreTradeoff, exploreSteps, useExploreBudget, exploreBudgetValue, selectedTaskId, countRounds, ammo])
  // Canonical theme list. Icon and text are kept apart so the same entry can
  // render as a full-width Select row (mobile sheet) and as a bare icon on the
  // header's compact trigger button.
  const themeOptions = useMemo(
    () => [
      { value: 'dark_onedark' as const, icon: <MoonIcon />, label: t('ui.theme_dark_onedark') },
      { value: 'dark_github' as const, icon: <GithubIcon />, label: t('ui.theme_dark_github') },
      { value: 'dark_tokyo' as const, icon: <CloudIcon />, label: t('ui.theme_dark_tokyo') },
      { value: 'amoled' as const, icon: <DisplayIcon />, label: t('ui.theme_amoled') },
      { value: 'light_primer' as const, icon: <SunIcon />, label: t('ui.theme_light_primer') },
      { value: 'light_paper' as const, icon: <BookIcon />, label: t('ui.theme_light_paper') },
    ],
    [t],
  )
  const gameModeOptions = [
    { label: t('ui.pvp'), value: 'regular' },
    { label: t('ui.pvp_season'), value: 'pvp-season', tooltip: t('ui.pvp_season_tooltip') },
    { label: t('ui.pve'), value: 'pve' },
  ]
  const themeSelectOptions = useMemo(
    () => themeOptions.map(o => ({ value: o.value, label: <Space size={6}>{o.icon}{o.label}</Space> })),
    [themeOptions],
  )
  const activeTheme = themeOptions.find(o => o.value === themeId) ?? themeOptions[0]
  useEffect(() => {
    document.title = t('app.title')
    document.documentElement.lang = i18n.language?.split('-')[0] || 'en'
  }, [t, i18n.language])

  useEffect(() => {
    let current = true
    runs.clearResults()
    Promise.all([getInfo(gameMode, lang), getGunsmithTasks(gameMode, lang), new Promise(resolve => setTimeout(resolve, MIN_LOADING_MS))])
      .then(([infoData, tasksData]) => {
        if (!current) return
        setGuns(infoData.guns)
        const picks = keepKnownPicks(picksRef.current, infoData.guns)
        setSelectedGunId(picks.selectedId)
        setExploreWeaponIds(picks.exploreIds)
        setGunsmithTasks(tasksData.tasks)
        setGunsmithTasksSaved(tasksData.saved)
        setSelectedTaskId(prev => tasksData.tasks.some(task => task.id === prev) ? prev : tasksData.tasks[0]?.id ?? '')
        setLoaded({ key: dataKey, ok: true })
      })
      .catch(err => {
        console.error('Failed to fetch data', err)
        if (current) setLoaded({ key: dataKey, ok: false })
      })
    return () => { current = false }
  }, [runs, gameMode, lang, dataKey, loadAttempt])

  const modsLoaded = availableModsFor === `${selectedGunId}|${dataKey}`
  const optimizeKnown = useMemo(() => {
    const mods = modsLoaded ? availableMods : exploreModsByGun.get(selectedGunId)
    return mods ? knownPartsOf(mods) : null
  }, [modsLoaded, availableMods, exploreModsByGun, selectedGunId])
  const optimizeRules = useMemo(() => rulesThatApply(rules, optimizeKnown), [rules, optimizeKnown])

  const exploreComparing = exploreWeaponIds.length > 1
  const exploreFilterMods = useMemo(
    () => exploreComparing ? [...new Map(exploreWeaponIds.flatMap(id => exploreModsByGun.get(id) ?? []).map(mod => [mod.id, mod])).values()] : availableMods,
    [exploreComparing, exploreWeaponIds, exploreModsByGun, availableMods],
  )
  const exploreKnown = useMemo(() => {
    if (!exploreComparing) return optimizeKnown
    return exploreWeaponIds.every(id => exploreModsByGun.has(id)) ? knownPartsOf(exploreFilterMods) : null
  }, [exploreComparing, optimizeKnown, exploreWeaponIds, exploreModsByGun, exploreFilterMods])
  const exploreRules = useMemo(() => rulesThatApply(rules, exploreKnown), [rules, exploreKnown])
  const market = useMemo(
    () => ({ traderLevels, playerLevel, fleaAvailable, barterAvailable, barterExcludeDogtags }),
    [traderLevels, playerLevel, fleaAvailable, barterAvailable, barterExcludeDogtags],
  )
  const optimizeUnsold = useMemo(() => unsoldPartIds(availableMods, market), [availableMods, market])
  const exploreUnsold = useMemo(() => unsoldPartIds(exploreFilterMods, market), [exploreFilterMods, market])

  const optimizeAmmo = useMemo(() => roundGroupsOf(guns, [selectedGunId], ammo, 'optimize'), [guns, selectedGunId, ammo])
  const exploreAmmo = useMemo(() => roundGroupsOf(guns, exploreWeaponIds, ammo, 'explore'), [guns, exploreWeaponIds, ammo])
  const countsRounds = countRounds && (useTrueErgo || preventOverswing)
  const loadedRound = countedRounds(optimizeAmmo, countsRounds).get(selectedGunId) ?? null
  const exploreRounds = useMemo(() => countedRounds(exploreAmmo, countsRounds), [exploreAmmo, countsRounds])
  const exploreUnloadable = useMemo(() => unloadable(guns, exploreWeaponIds), [guns, exploreWeaponIds])
  const exploreLeftOut = leftOutOf(guns, exploreWeaponIds, comparesLoaded(exploreAmmo, countsRounds))
  const comparedIds = exploreWeaponIds.filter(id => !exploreLeftOut.some(gun => gun.id === id))

  // The request domain of the current controls, shared by Optimize, Explore and the MOA floor. The floor is asked about the SAME hard constraints and
  // acquisition settings as Optimize (everything except the MOA cap it searches), not just the weapon id.
  const domainState = useMemo<RequestDomainState>(() => ({
    weaponId: selectedGunId,
    useBudget,
    maxPrice,
    minErgo,
    useMinMag,
    minMagCapacity,
    useTrueErgo,
    preventOverswing,
    equipErgoPenalty,
    loadedRound,
    ...optimizeRules,
    ...market,
  }), [selectedGunId, useBudget, maxPrice, minErgo, useMinMag, minMagCapacity, useTrueErgo, preventOverswing, equipErgoPenalty, loadedRound, optimizeRules, market])
  const exploreDomainState = useMemo<RequestDomainState>(() => ({ ...domainState, ...exploreRules }), [domainState, exploreRules])
  const floorRequest = useMemo(() => floorRequestOf(domainState), [domainState])
  const floorKey = floorRequestKey(floorRequest, gameMode, lang)

  // The MOA floor only drives the MOA control, so it is asked while that control is on, about the full request domain. A change of the domain asks
  // again (after a short pause, so dragging a slider does not start a solve per tick) and cancels the answer in flight.
  useEffect(
    () => runs.watchFloor(dataReady && selectedGunId && useMOA && useExactMOAFloor ? floorRequest : null, gameMode, lang),
    // The key covers every input of the request; the request object itself is rebuilt with the state and must not restart the effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [floorKey, dataReady, useMOA, useExactMOAFloor, floorRetry],
  )

  useEffect(() => {
    if (!selectedGunId || !dataReady) return
    const seq = ++modsRequestSeq.current
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the flag must be up before the request starts
    setLoadingMods(true)
    getWeaponMods(selectedGunId, gameMode, lang, { withCompat: true })
      .then(data => {
        if (seq !== modsRequestSeq.current) return
        setAvailableMods(data.mods)
        setAvailableModsFor(`${selectedGunId}|${dataKey}`)
        setModCompat({ conflicts: data.conflicts ?? {}, slots_by_item: data.slots_by_item ?? {} })
        setLoadingMods(false)
      })
      .catch(err => {
        console.error('Failed to fetch mods', err)
        if (seq !== modsRequestSeq.current) return
        setLoadingMods(false)
      })
  }, [selectedGunId, dataReady, gameMode, lang, dataKey])

  useEffect(() => {
    const ids = (exploreWeaponIds && exploreWeaponIds.length > 1)
      ? [...new Set(exploreWeaponIds)]
      : []
    if (ids.length <= 1 || !dataReady) {
      exploreModsRequestSeq.current += 1
      // eslint-disable-next-line react-hooks/set-state-in-effect -- fewer than two guns: drop the shared list
      setExploreModsByGun(new Map())
      setLoadingExploreMods(false)
      return
    }
    const seq = ++exploreModsRequestSeq.current
    setLoadingExploreMods(true)
    Promise.all(ids.map(id => getWeaponMods(id, gameMode, lang)))
      .then(results => {
        if (seq !== exploreModsRequestSeq.current) return
        setExploreModsByGun(new Map(ids.map((id, i) => [id, results[i].mods])))
        setLoadingExploreMods(false)
      })
      .catch(err => {
        console.error('Failed to fetch explore mods', err)
        if (seq !== exploreModsRequestSeq.current) return
        setLoadingExploreMods(false)
      })
  }, [exploreWeaponIds, dataReady, gameMode, lang])

  const filtersChosenFor = useRef(stored.filterScope)
  useEffect(() => {
    if (filtersChosenFor.current === filterScope) return
    filtersChosenFor.current = filterScope
    setRules(NO_RULES)
  }, [filterScope])

  const modCategoryOptions = useMemo(() => modCategoryOptionsFrom(availableMods), [availableMods])
  const exploreModCategoryOptions = useMemo(() => modCategoryOptionsFrom(exploreFilterMods), [exploreFilterMods])
  const availableMagCapacities = useMemo(() => {
    const caps = availableMods.filter(m => m.capacity && m.capacity > 0).map(m => m.capacity!)
    return [...new Set(caps)].sort((a, b) => a - b)
  }, [availableMods])
  const selectedGun = guns.find(g => g.id === selectedGunId)
  const moaRange = useMemo(() => {
    const baseMOA = selectedGun?.base_moa ?? 0
    if (baseMOA <= 0) return { base: 0, min: 0, max: 0 }
    // Effective base MOA can be replaced by a barrel mod's centerOfImpact (stored as base_moa on mods).
    // Widest achievable range: combine barrel-COI extremes with accuracy-modifier extremes.
    const bestByCategory: Record<string, number> = {}
    const worstByCategory: Record<string, number> = {}
    let minBarrelMOA = Infinity
    let maxBarrelMOA = -Infinity
    for (const m of availableMods) {
      const acc = m.accuracy_modifier ?? 0
      if (acc !== 0) {
        const cat = m.category_id || 'unknown'
        if (acc > 0) bestByCategory[cat] = Math.max(bestByCategory[cat] ?? 0, acc)
        if (acc < 0) worstByCategory[cat] = Math.min(worstByCategory[cat] ?? 0, acc)
      }
      const barrelMOA = m.base_moa ?? 0
      if (barrelMOA > 0) {
        if (barrelMOA < minBarrelMOA) minBarrelMOA = barrelMOA
        if (barrelMOA > maxBarrelMOA) maxBarrelMOA = barrelMOA
      }
    }
    const bestMod = Object.values(bestByCategory).reduce((s, v) => s + v, 0)
    const worstMod = Object.values(worstByCategory).reduce((s, v) => s + v, 0)
    // If the weapon has any replaceable-barrel mod with a COI, its barrel slot is (almost always) required,
    // so the weapon's intrinsic COI is unreachable. Use only barrel COIs as the achievable base range.
    const hasReplaceableBarrel = minBarrelMOA < Infinity
    const effMin = hasReplaceableBarrel ? minBarrelMOA : baseMOA
    const effMax = hasReplaceableBarrel ? maxBarrelMOA : baseMOA
    const effBase = hasReplaceableBarrel ? minBarrelMOA : baseMOA
    // If the solver answered the floor (a result of the provisional MOA model), its display_floor is the lower end: it respects slot-graph
    // reachability, conflicts and the caller's constraints, and is already an outward 2-decimal value that is never below the achieved floor, so it
    // is used as it is. Otherwise fall back to the theoretical per-category sum (an estimate that may be unreachable), rounded up.
    const approxMin = Math.max(0, effMin * (1 - bestMod / 100))
    return {
      base: Math.round(effBase * 100) / 100,
      ...moaSliderRange(floor.view?.sliderMin ?? null, approxMin, effMax * (1 - worstMod / 100)),
    }
  }, [selectedGun, availableMods, floor.view])
  // The cap actually used: never below the lower end of the control. A floor that arrives after the user picked a value moves that end up, and a cap
  // below it could only report "no build under the MOA limit"; the control shows the same value.
  const effectiveMaxMOA = Math.max(maxMOA, moaRange.min)
  const selectedTask = gunsmithTasks.find(task => task.id === selectedTaskId)
  const taskWeaponId = selectedTask?.weapon_id
  const ammoWeapons = useMemo<WeaponsByTab>(
    () => ({ optimize: [selectedGunId], explore: exploreWeaponIds, gunsmith: taskWeaponId === undefined ? [] : [taskWeaponId] }),
    [selectedGunId, exploreWeaponIds, taskWeaponId],
  )
  const taskPartsKey = `${taskWeaponId}|${dataKey}`
  const taskMods = taskParts.key === taskPartsKey ? taskParts.mods : null
  const gunsmithRules = useMemo(() => rulesThatApply(rules, taskMods && knownPartsOf(taskMods)), [rules, taskMods])
  const gunsmithUnsold = useMemo(() => unsoldPartIds(taskMods ?? NO_MODS, market), [taskMods, market])

  useEffect(() => {
    if (!taskWeaponId || !dataReady) return
    let current = true
    getWeaponMods(taskWeaponId, gameMode, lang)
      .then(({ mods }) => { if (current) setTaskParts({ key: taskPartsKey, mods }) })
      .catch(err => console.error('Failed to fetch the parts of the task weapon', err))
    return () => { current = false }
  }, [taskWeaponId, taskPartsKey, dataReady, gameMode, lang])

  const askedMaxMOA = useMOA ? effectiveMaxMOA : null
  useEffect(() => runs.settingsAre('optimize', { ...floorRequest, max_moa: askedMaxMOA ?? undefined }), [runs, floorRequest, askedMaxMOA])
  const sharedRequest = useMemo<SharedRequest>(() => {
    const [loadedRound = null] = exploreRounds.values()
    return { ...floorRequestOf({ ...exploreDomainState, loadedRound }), max_moa: askedMaxMOA ?? undefined }
  }, [exploreDomainState, exploreRounds, askedMaxMOA])

  const optimizeRequestFor = (state: RequestDomainState, maxMoa: number | null) => optimizeRequestOf(state, {
    ergoWeight,
    recoilWeight,
    priceWeight,
    useTchebycheff,
    maxMoa,
    precision: solverPrecision,
    allowRepeatedParts,
    timeLimitSec,
  })
  const optimizeStale = optimizeRun.result !== null && optimizeRun.result.askedKey !== askedKeyOf(optimizeRequestFor(domainState, askedMaxMOA), gameMode, lang)

  const optimizeWith = (state: RequestDomainState, maxMoa: number | null) => {
    if (!selectedGunId) return
    void runs.run('optimize', () => optimizeRequestFor(state, maxMoa), gameMode, () => languageOf(i18n.language).code)
  }

  const handleOptimize = () => optimizeWith(domainState, askedMaxMOA)

  const editOptimizeRules = (patch: Partial<PartRules>) => setRules(prev => editRules(prev, optimizeRules, patch))
  const editExploreRules = (patch: Partial<PartRules>) => setRules(prev => editRules(prev, exploreRules, patch))
  const editGunsmithRules = (patch: Partial<PartRules>) => setRules(prev => editRules(prev, gunsmithRules, patch))

  const controlSettersFor = (edit: (patch: Partial<PartRules>) => void): { [K in keyof ControlPatch]-?: (value: NonNullable<ControlPatch[K]>) => void } => ({
    maxPrice: setMaxPrice,
    minErgo: setMinErgo,
    useMinMag: setUseMinMag,
    minMagCapacity: setMinMagCapacity,
    preventOverswing: setPreventOverswing,
    loadedRound: () => setCountRounds(false),
    includedModIds: ids => edit({ includedModIds: [...ids] }),
    excludedModIds: ids => edit({ excludedModIds: [...ids] }),
    includedCategories: ids => edit({ includedCategories: [...ids] }),
    excludedCategories: ids => edit({ excludedCategories: [...ids] }),
    ownedModIds: ids => edit({ ownedModIds: [...ids] }),
    traderLevels: setTraderLevels,
    playerLevel: setPlayerLevel,
    fleaAvailable: setFleaAvailable,
    barterAvailable: setBarterAvailable,
    barterExcludeDogtags: setBarterExcludeDogtags,
    maxMoa: setMaxMOA,
  })

  // The new values reach the state on the next render, so the request is built from the patch itself.
  const applyPatch = (patch: ControlPatch, edit: (patch: Partial<PartRules>) => void) => {
    const controlSetters = controlSettersFor(edit)
    for (const key of Object.keys(patch) as (keyof ControlPatch)[]) (controlSetters[key] as (value: unknown) => void)(patch[key])
  }

  const handleRelax = (patch: ControlPatch) => {
    applyPatch(patch, editOptimizeRules)
    const { maxMoa = askedMaxMOA, ...domain } = patch
    optimizeWith({ ...domainState, ...domain }, maxMoa)
  }

  const clearOptimizeGunExtras = () => {
    runs.clearOptimizeResult()
    setMinMagCapacity(0)
    setUseMOA(false)
    setMaxMOA(0)
    setUseMinMag(false)
  }

  const selectOptimizeGun = (id: string) => {
    setSelectedGunId(id)
    setAmmo(prev => changeWeapons(prev, 'optimize', guns, [selectedGunId], [id]))
    clearOptimizeGunExtras()
  }

  const handleExploreWeaponIdsChange = (ids: string[]) => {
    const next = [...new Set(ids.filter(Boolean))]
    setExploreWeaponIds(next)
    setAmmo(prev => changeWeapons(prev, 'explore', guns, exploreWeaponIds, next))
    if (next.length === 0) return
    if (next.length === 1) {
      if (next[0] !== selectedGunId) selectOptimizeGun(next[0])
      return
    }
    if (selectedGunId && !next.includes(selectedGunId)) selectOptimizeGun(next[0])
  }

  const exploreRequestFor = (id: string, round = exploreRounds.get(id) ?? null) => exploreRequestOf({ ...exploreDomainState, weaponId: id, loadedRound: round }, {
    ignore: exploreTradeoff,
    steps: exploreSteps,
    maxMoa: askedMaxMOA,
    precision: solverPrecision,
    allowRepeatedParts,
    timeLimitSec,
    axisLimit: useExploreBudget ? exploreBudgetValue : null,
  })
  // The requests of one sweep differ in the weapon and its round only, so one key stands for all of them.
  const exploreKey = askedKeyOf(exploreRequestFor(comparedIds.toSorted().join(), exploreRounds.size > 0 ? [...new Set(exploreRounds.values())].sort().join() : null), gameMode, lang)
  const exploreStale = exploreRun.phase === 'settled' && exploreRun.askedKey !== exploreKey
  const shownExploreRun = useMemo(
    () => (exploreStale ? { ...exploreRun, runs: exploreRun.runs.map(run => ({ ...run, stale: true as const })) } : exploreRun),
    [exploreRun, exploreStale],
  )

  const handleExplore = () => {
    void runs.explore({
      weaponIds: comparedIds,
      leftOutNames: exploreLeftOut.map(gun => gun.name),
      tradeoff: exploreTradeoff,
      askedKey: exploreKey,
      weaponName: id => guns.find(g => g.id === id)?.name ?? id,
      requestOf: id => exploreRequestFor(id),
      gameMode,
      lang,
    })
  }

  const recoverSetters: Record<RecoveryId, () => void> = {
    max_price: () => setUseBudget(false),
    min_ergonomics: () => setMinErgo(0),
    min_mag_capacity: () => { setUseMinMag(false); setMinMagCapacity(0) },
    max_moa: () => setUseMOA(false),
    prevent_overswing: () => setPreventOverswing(false),
    include_items: () => editExploreRules({ includedModIds: [] }),
    include_categories: () => editExploreRules({ includedCategories: [] }),
    exclude_items: () => editExploreRules({ excludedModIds: [] }),
    exclude_categories: () => editExploreRules({ excludedCategories: [] }),
    axis_limit: () => setUseExploreBudget(false),
    loaded_round: () => setCountRounds(false),
    flea_available: () => setFleaAvailable(true),
    barter_available: () => setBarterAvailable(true),
  }

  const handleOpenInOptimize = (build: OptimizeResponse, weaponId: string) => {
    const otherWeapon = weaponId !== '' && weaponId !== selectedGunId
    if (otherWeapon) handleGunChange(weaponId)
    setAmmo(prev => carryToOptimize(prev, exploreAmmo, weaponId, optimizeAmmo))
    const loadedRound = exploreRounds.get(weaponId) ?? null
    const otherMods = exploreModsByGun.get(weaponId)
    const shownFor = otherWeapon ? optimizeRequestFor({ ...domainState, ...rulesThatApply(rules, otherMods ? knownPartsOf(otherMods) : null), weaponId, loadedRound, useMinMag: false }, null) : optimizeRequestFor({ ...domainState, loadedRound }, askedMaxMOA)
    runs.showOptimizeBuild(withoutCurveProof(build), exploreStale ? exploreRun.askedKey : askedKeyOf(shownFor, gameMode, lang))
    flushSync(() => openTab('optimize'))
    optimizeResultRef.current?.scrollIntoView({ block: 'start' })
  }

  const gunsmithDomainState = useMemo<RequestDomainState>(() => ({ ...domainState, ...gunsmithRules }), [domainState, gunsmithRules])
  const gunsmithRequest = useMemo(
    () => (selectedTask ? gunsmithRequestOf(gunsmithDomainState, selectedTask, allowRepeatedParts, timeLimitSec) : null),
    [gunsmithDomainState, selectedTask, allowRepeatedParts, timeLimitSec],
  )
  useEffect(() => { if (gunsmithRequest) runs.settingsAre('gunsmith', gunsmithRequest) }, [runs, gunsmithRequest])
  const gunsmithStale = gunsmithRun.result !== null && gunsmithRequest !== null && gunsmithRun.result.askedKey !== askedKeyOf(gunsmithRequest, gameMode, lang)

  const gunsmithWith = (state: RequestDomainState) => {
    if (!selectedTask) return
    void runs.run('gunsmith', () => gunsmithRequestOf(state, selectedTask, allowRepeatedParts, timeLimitSec), gameMode, () => languageOf(i18n.language).code, selectedTask)
  }

  const handleGunsmithOptimize = () => gunsmithWith(gunsmithDomainState)

  const handleGunsmithRelax = (patch: ControlPatch) => {
    applyPatch(patch, editGunsmithRules)
    gunsmithWith({ ...gunsmithDomainState, ...patch })
  }

  const handleTaskChange = (id: string) => {
    setSelectedTaskId(id)
    const task = gunsmithTasks.find(candidate => candidate.id === id)
    if (task) setAmmo(prev => changeWeapons(prev, 'gunsmith', guns, ammoWeapons.gunsmith, [task.weapon_id]))
    runs.clearGunsmithResult()
  }

  // Required and banned are one tri-state per part, so each toggle also clears
  // the other list -- otherwise a part could sit in both and the solve went
  // infeasible. Shared by the build manifest and the mod gallery; stable
  // identities because the gallery passes them to memoised cards.
  const toggleLock = useCallback((id: string) => {
    setRules(prev => ({ ...prev, includedModIds: toggled(prev.includedModIds, id), excludedModIds: prev.excludedModIds.filter(x => x !== id) }))
  }, [])
  const toggleExclude = useCallback((id: string) => {
    setRules(prev => ({ ...prev, excludedModIds: toggled(prev.excludedModIds, id), includedModIds: prev.includedModIds.filter(x => x !== id) }))
  }, [])

  const toggleOwned = useCallback((id: string) => {
    setRules(prev => ({ ...prev, ownedModIds: withCopies(prev.ownedModIds, id, prev.ownedModIds.includes(id) ? 0 : 1) }))
  }, [])

  const relaxationContextOf = (ownedModIds: string[], mods: ModInfo[]) => ({ traderLevels, ownedModIds, partName: (id: string) => mods.find(mod => mod.id === id)?.name ?? id })

  const copyToClipboard = (content: string) => {
    const successMsg = t('toast.copied')
    const failMsg = t('toast.copy_failed')
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(content).then(() => messageApi.open(iconToast('success', successMsg))).catch(() => fallbackCopy(content))
    } else {
      fallbackCopy(content)
    }
    function fallbackCopy(text: string) {
      const textArea = document.createElement('textarea')
      textArea.value = text
      textArea.style.position = 'fixed'
      textArea.style.left = '-9999px'
      document.body.appendChild(textArea)
      textArea.select()
      try {
        document.execCommand('copy')
        messageApi.open(iconToast('success', successMsg))
      } catch {
        messageApi.open(iconToast('error', failMsg))
      }
      document.body.removeChild(textArea)
    }
  }

  /** The words of the copied list. The list keeps the per-occurrence provenance (preset / owned / bought) and the true spend. */
  const shoppingLabels = {
    base: t('ui.shopping_base'),
    ownedBase: t('ui.owned_receiver_short'),
    preset: t('ui.acq_preset'),
    owned: t('ui.acq_owned'),
    barter: t('ui.barter_badge_long'),
    unknownSource: t('ui.unknown'),
    sellers: { fleamarket: t('sidebar.flea_market_access'), ...Object.fromEntries(TRADER_LEVEL_KEYS.map(trader => [trader, t(`trader.${trader}`)])) },
  }

  /** The status line of a copied build: its authority, and the model it ran on, so a copied approximate or feasible build is not mistaken for a proved one. */
  const authorityLine = (res: OptimizeResponse) => {
    const authority = authorityOf(res)
    const caveats = authority.qualifiers.map(q => t(qualifierKey(q)))
    return `${t('results.optimization_status')}: ${t(authority.titleKey)}${caveats.length > 0 ? ` (${caveats.join(', ')})` : ''}`
  }

  const copyWeaponBuild = (build: OptimizeResponse, weaponName: string | undefined) => {
    const stats = build.final_stats
    if (!stats) return
    copyToClipboard([
      `${weaponName} - ${t('ui.build_manifest')}`,
      authorityLine(build),
      '',
      `${t('sidebar.ergonomics')}: ${stats.ergonomics.toFixed(1)} | ${t('sidebar.recoil_v')}: ${stats.recoil_vertical.toFixed(1)} | ${t('sidebar.recoil_h')}: ${stats.recoil_horizontal.toFixed(1)} | ${t('ui.weight_label')}: ${stats.total_weight.toFixed(2)} ${t('ui.weight_unit')} | ${t('ui.total_cost')}: ~ ${formatPrice(stats.total_price)}`,
      '',
      `${t('ui.table_items')}:`,
      ...shoppingListLines(build, shoppingLabels),
    ].join('\n'))
  }

  const copyBuild = () => {
    const answer = optimizeRun.result?.response
    const result = answer && authorityOf(answer).hasBuild ? answer : lastBuild
    if (result) copyWeaponBuild(result, selectedGun?.name)
  }

  const copyGunsmithBuild = () => {
    const { response: gunsmithResult, task } = gunsmithRun.result ?? {}
    if (!gunsmithResult?.final_stats || !task) return
    const lines = [
      `${task.task_name} - ${task.weapon_name}`,
      authorityLine(gunsmithResult),
      '',
      `${t('sidebar.ergonomics')}: ${gunsmithResult.final_stats.ergonomics.toFixed(1)} | ${t('sidebar.recoil_v')}: ${gunsmithResult.final_stats.recoil_vertical.toFixed(1)} | ${t('sidebar.recoil_h')}: ${gunsmithResult.final_stats.recoil_horizontal.toFixed(1)} | ${t('ui.weight_label')}: ${gunsmithResult.final_stats.total_weight.toFixed(2)} ${t('ui.weight_unit')} | ${t('ui.total_cost')}: ~ ${formatPrice(gunsmithResult.final_stats.total_price)}`,
      '',
      `${t('ui.table_items')}:`,
      ...shoppingListLines(gunsmithResult, shoppingLabels)
    ]
    copyToClipboard(lines.join('\n'))
  }

  const handleGunChange = (id: string) => {
    setPickerOpen(false)
    if (id === selectedGunId) return
    selectOptimizeGun(id)
    if (exploreWeaponIds.length > 1) return
    setExploreWeaponIds([id])
    setAmmo(prev => changeWeapons(prev, 'explore', guns, exploreWeaponIds, [id]))
  }

  const openTab = (tab: string) => {
    setPickerOpen(false)
    setActiveTab(tab)
  }

  const openWeaponPicker = () => {
    setActiveTab('optimize')
    setPickerOpen(true)
  }

  const choosingWeapon = activeTab !== 'gunsmith' && dataReady && (pickerOpen || !selectedGunId)
  useLayoutEffect(() => { shownTabRef.current = choosingWeapon ? null : activeTab }, [choosingWeapon, activeTab])
  useLayoutEffect(() => { contentRef.current?.scrollTo(0, 0) }, [activeTab])

  const commonPanelProps = {
    guns,
    selectedGunId,
    onGunChange: handleGunChange,
    availableMods,
    modCompat,
    loadingMods,
    modCategoryOptions,
    onToggleModInclude: toggleLock,
    onToggleModExclude: toggleExclude,
    onToggleModOwned: toggleOwned,
    unsoldIds: optimizeUnsold,
    categorySearch,
    onCategorySearchChange: setCategorySearch,
    modSearch,
    onModSearchChange: setModSearch,
    fleaAvailable,
    onFleaChange: setFleaAvailable,
    barterAvailable,
    onBarterChange: setBarterAvailable,
    barterExcludeDogtags,
    onBarterExcludeDogsChange: setBarterExcludeDogtags,
    playerLevel,
    onPlayerLevelChange: setPlayerLevel,
    traderLevels,
    onTraderLevelsChange: setTraderLevels,
    solverPrecision,
    onSolverPrecisionChange: setSolverPrecision,
    allowRepeatedParts,
    onAllowRepeatedPartsChange: setAllowRepeatedParts,
    timeLimitSec,
    onTimeLimitSecChange: setTimeLimitSec,
  }

  const taskAmmo = roundGroupsOf(guns, ammoWeapons.gunsmith, ammo, 'gunsmith')
  const pickRoundIn = (tab: AmmoTab) => (caliber: string, roundId: string) => setAmmo(prev => pickRound(prev, tab, caliber, roundId, guns, ammoWeapons))
  const onClearRound = () => setAmmo(clearRound)
  const count = useTrueErgo || preventOverswing ? { checked: countRounds, onChange: setCountRounds } : undefined

  const rulePropsOf = (shown: PartRules, edit: (patch: Partial<PartRules>) => void) => ({
    ...shown,
    onIncludedCategoriesChange: (includedCategories: string[]) => edit({ includedCategories }),
    onExcludedCategoriesChange: (excludedCategories: string[]) => edit({ excludedCategories }),
    onIncludedModIdsChange: (includedModIds: string[]) => edit({ includedModIds }),
    onExcludedModIdsChange: (excludedModIds: string[]) => edit({ excludedModIds }),
    onOwnedModIdsChange: (ownedModIds: string[]) => edit({ ownedModIds }),
  })

  const optimizeAction: RunAction = {
    label: t(optimizeRun.result ? 'ui.reoptimize_btn' : 'optimize.generate_btn'),
    icon: <OptimizeIcon />,
    running: optimizeRun.phase === 'running',
    cancelling: optimizeCtl.cancelling,
    disabled: !selectedGunId || (loadingMods && optimizeKnown === null && hasRules(rules)),
    onRun: handleOptimize,
    onCancel: optimizeCtl.cancel,
  }
  const gunsmithAction: RunAction = {
    label: t(gunsmithRun.result ? 'ui.reoptimize_btn' : 'gunsmith.optimize_btn'),
    icon: <GunsmithIcon />,
    running: gunsmithRun.phase === 'running',
    cancelling: gunsmithCtl.cancelling,
    disabled: !selectedTask,
    onRun: handleGunsmithOptimize,
    onCancel: gunsmithCtl.cancel,
  }
  const exploreAction: RunAction = {
    label: t('ui.run_analysis'),
    icon: <ExploreIcon />,
    running: exploreRun.phase === 'running',
    cancelling: exploreCtl.cancelling,
    disabled: comparedIds.length === 0 || ((exploreComparing ? loadingExploreMods : loadingMods) && exploreKnown === null && hasRules(rules)),
    onRun: handleExplore,
    onCancel: exploreCtl.cancel,
  }

  const tabItems = [
    {
      key: 'optimize',
      icon: <OptimizeIcon />,
      label: t('tabs.optimize'),
      children: (
        <ResponsiveLayout
          revealRight={optimizeRun.phase === 'running'}
          action={optimizeAction}
          left={
            <OptimizePanel
              {...commonPanelProps}
              {...rulePropsOf(optimizeRules, editOptimizeRules)}
              ergoWeight={ergoWeight}
              recoilWeight={recoilWeight}
              priceWeight={priceWeight}
              onWeightChange={(e, r, p) => { setErgoWeight(e); setRecoilWeight(r); setPriceWeight(p) }}
              useTrueErgo={useTrueErgo}
              onUseTrueErgoChange={setUseTrueErgo}
              useTchebycheff={useTchebycheff}
              onUseTchebycheffChange={setUseTchebycheff}
              useBudget={useBudget}
              onUseBudgetChange={setUseBudget}
              maxPrice={maxPrice}
              onMaxPriceChange={setMaxPrice}
              minErgo={minErgo}
              onMinErgoChange={setMinErgo}
              useMinMag={useMinMag}
              onUseMinMagChange={setUseMinMag}
              minMagCapacity={minMagCapacity}
              onMinMagCapacityChange={setMinMagCapacity}
              availableMagCapacities={availableMagCapacities}
              useMOA={useMOA}
              onUseMOAChange={(v) => { setUseMOA(v); if (v && maxMOA === 0) setMaxMOA(moaRange.base) }}
              maxMOA={effectiveMaxMOA}
              onMaxMOAChange={setMaxMOA}
              preventOverswing={preventOverswing}
              onPreventOverswingChange={setPreventOverswing}
              equipErgoPenalty={equipErgoPenalty}
              onEquipErgoPenaltyChange={setEquipErgoPenalty}
              ammo={{ groups: optimizeAmmo, onPick: pickRoundIn('optimize'), onClear: onClearRound, count }}
              moaRange={moaRange}
              useExactMOAFloor={useExactMOAFloor}
              onUseExactMOAFloorChange={setUseExactMOAFloor}
              floor={floor}
              onCancelMOAFloor={floorCtl.cancel}
              cancellingMOAFloor={floorCtl.cancelling}
              onRetryMOAFloor={() => setFloorRetry(n => n + 1)}
            />
          }
          right={
            <div ref={optimizeResultRef} className="canvas-fill">
            <OptimizeResult
              run={optimizeRun}
              lastBuild={lastBuild}
              stale={optimizeStale}
              diagnosis={diagnosis.optimize}
              relaxationContext={relaxationContextOf(optimizeRules.ownedModIds, availableMods)}
              onRelax={handleRelax}
              viewMode={viewMode}
              onViewModeChange={setViewMode}
              action={optimizeAction}
              onCopy={copyBuild}
              load={loadOf(guns, optimizeAmmo, selectedGunId)}
              weaponId={selectedGunId}
              lockedIds={optimizeRules.includedModIds}
              excludedIds={optimizeRules.excludedModIds}
              onToggleLock={toggleLock}
              onToggleExclude={toggleExclude}
              showTed={useTrueErgo}
            />
            </div>
          }
        />
      ),
    },
    {
      key: 'explore',
      icon: <ExploreIcon />,
      label: t('tabs.explore'),
      children: (
        <ResponsiveLayout
          revealRight={exploreRun.phase === 'running'}
          action={exploreAction}
          left={
            <ExplorePanel
              {...commonPanelProps}
              {...rulePropsOf(exploreRules, editExploreRules)}
              availableMods={exploreFilterMods}
              unsoldIds={exploreUnsold}
              // One weapon's slot graph says nothing about the others, so blocking
              // is only offered when the list is a single weapon's.
              modCompat={exploreComparing ? undefined : modCompat}
              loadingMods={exploreComparing ? loadingExploreMods : loadingMods}
              modCategoryOptions={exploreModCategoryOptions}
              selectedGunIds={exploreWeaponIds}
              onGunIdsChange={handleExploreWeaponIdsChange}
              exploreTradeoff={exploreTradeoff}
              useTrueErgo={useTrueErgo}
              onUseTrueErgoChange={setUseTrueErgo}
              ammo={{ groups: exploreAmmo, onPick: pickRoundIn('explore'), onClear: onClearRound, count, unloadableNames: exploreUnloadable.map(gun => gun.name) }}
              sharedRequest={sharedRequest}
              onClearLimit={id => recoverSetters[id]()}
              onExploreTradeoffChange={setExploreTradeoff}
              exploreSteps={exploreSteps}
              onExploreStepsChange={setExploreSteps}
              useExploreBudget={useExploreBudget}
              onUseExploreBudgetChange={setUseExploreBudget}
              exploreBudgetValue={exploreBudgetValue}
              onExploreBudgetValueChange={setExploreBudgetValue}
            />
          }
          right={
            <Suspense fallback={<Spin style={{ display: 'block', margin: '48px auto' }} />}>
              <ExploreResult
                run={shownExploreRun}
                action={exploreAction}
                weaponId={exploreWeaponIds[0]}
                sharedRequest={sharedRequest}
                loadOf={id => loadOf(guns, exploreAmmo, id)}
                axisLimit={useExploreBudget ? { tradeoff: exploreTradeoff, value: exploreBudgetValue } : null}
                onRecover={id => recoverSetters[id]()}
                diagnosis={exploreStale ? null : diagnosis.explore}
                relaxationContext={relaxationContextOf(exploreRules.ownedModIds, exploreFilterMods)}
                onRelax={patch => applyPatch(patch, editExploreRules)}
                onCopyBuild={copyWeaponBuild}
                onOpenInOptimize={handleOpenInOptimize}
                viewMode={viewMode}
                onViewModeChange={setViewMode}
              />
            </Suspense>
          }
        />
      ),
    },
    {
      key: 'gunsmith',
      icon: <GunsmithIcon />,
      label: t('tabs.gunsmith'),
      children: (
        <ResponsiveLayout
          revealRight={gunsmithRun.phase === 'running'}
          action={gunsmithAction}
          left={
            <GunsmithPanel
              gunsmithTasks={gunsmithTasks}
              tasksSaved={gunsmithTasksSaved}
              onTaskChange={handleTaskChange}
              selectedTask={selectedTask}
              caliber={guns.find(g => g.id === taskWeaponId)?.caliber ?? ''}
              parts={taskMods ?? NO_MODS}
              ownedModIds={gunsmithRules.ownedModIds}
              onOwnedModIdsChange={ownedModIds => editGunsmithRules({ ownedModIds })}
              onToggleModOwned={toggleOwned}
              unsoldIds={gunsmithUnsold}
              ammo={{ groups: taskAmmo, onPick: pickRoundIn('gunsmith'), onClear: onClearRound }}
              fleaAvailable={fleaAvailable}
              onFleaChange={setFleaAvailable}
              barterAvailable={barterAvailable}
              onBarterChange={setBarterAvailable}
              barterExcludeDogtags={barterExcludeDogtags}
              onBarterExcludeDogsChange={setBarterExcludeDogtags}
              playerLevel={playerLevel}
              onPlayerLevelChange={setPlayerLevel}
              traderLevels={traderLevels}
              onTraderLevelsChange={setTraderLevels}
            />
          }
          right={
            <GunsmithResult
              run={gunsmithRun}
              stale={gunsmithStale}
              diagnosis={diagnosis.gunsmith}
              relaxationContext={relaxationContextOf(gunsmithRules.ownedModIds, taskMods ?? NO_MODS)}
              onRelax={handleGunsmithRelax}
              viewMode={viewMode}
              onViewModeChange={setViewMode}
              action={gunsmithAction}
              onCopy={copyGunsmithBuild}
              load={taskWeaponId === undefined ? undefined : loadOf(guns, taskAmmo, taskWeaponId)}
            />
          }
        />
      ),
    },
  ]

  const openTabItem = tabItems.find(i => i.key === activeTab)
  const modeTabs = <ModeTabs label={t('ui.main_mode')} tabs={tabItems} value={activeTab} onChange={openTab} panelId={MODE_PANEL_ID} />

  const gameModeControl = (
    <ConfigProvider theme={{ components: { Segmented: { controlHeight: 30, itemSelectedBg: token.colorBgElevated, itemSelectedColor: token.colorText } } }}>
      <Segmented
        block={isMobile}
        className="app-game-mode"
        style={{ '--app-game-mode-ring': token.colorBorderSecondary } as CSSProperties}
        styles={isMobile ? { item: { flex: 'auto' } } : undefined}
        aria-label={t('ui.game_mode')}
        value={gameMode}
        onChange={(v) => setGameMode(v as GameMode)}
        options={gameModeOptions}
      />
    </ConfigProvider>
  )

  const footer = (
    <Footer
      style={{
        flexShrink: 0,
        padding: stacked ? '12px 16px' : '5px 16px',
        background: token.colorBgContainer,
        borderTop: `1px solid ${token.colorBorderSecondary}`,
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: stacked ? '8px 16px' : '4px 12px', fontSize: 12, color: token.colorTextSecondary }}>
        <span>{t('ui.footer_copyright', { year: new Date().getFullYear() })}</span>
        <span aria-hidden="true" style={{ opacity: 0.3 }}>•</span>
        <Link href={GITHUB_PROFILE_URL} target="_blank" rel="noopener noreferrer" style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 'inherit' }}>
          <GithubIcon />
          {t('ui.footer_github')}
        </Link>
        <span aria-hidden="true" style={{ opacity: 0.3 }}>•</span>
        <Button type="link" size="small" icon={<BulbIcon />} style={{ padding: 0, height: 'auto', fontSize: 'inherit', gap: 4 }} onClick={() => setMethodologyOpen(true)}>
          {t('ui.methodology_title')}
        </Button>
        <span aria-hidden="true" style={{ opacity: 0.3 }}>•</span>
        <Button type="link" size="small" icon={<HistoryIcon />} style={{ padding: 0, height: 'auto', fontSize: 'inherit', gap: 4 }} onClick={() => setChangelogOpen(true)}>
          {t('ui.changelog_title')}
        </Button>
        <span aria-hidden="true" style={{ opacity: 0.3 }}>•</span>
        <span>
          {t('ui.footer_data_from')}{' '}
          <Link href={TARKOV_DEV_URL} target="_blank" rel="noopener noreferrer" style={{ fontSize: 'inherit' }}>
            Tarkov.dev
          </Link>
        </span>
        <span aria-hidden="true" style={{ opacity: 0.3 }}>•</span>
        <span>Made with ❤️</span>
      </div>
    </Footer>
  )

  return (
    <AntApp message={TOAST_CONFIG}>
      {contextHolder}
      {loading ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100dvh', flexDirection: 'column', gap: 16, background: token.colorBgLayout }}>
          <Spin size="large" />
          <Text type="secondary">{t('ui.initializing')}</Text>
        </div>
      ) : (
      <Layout style={{ display: 'flex', flexDirection: 'column', height: '100dvh', overflow: 'hidden' }}>
        <Header
          className="app-header"
          data-stacked={stacked}
          style={{ height: stacked ? 'auto' : 52, padding: '0 16px', lineHeight: 'normal', background: token.colorBgContainer, boxShadow: `inset 0 -1px ${token.colorBorderSecondary}` }}
        >
          <div className="app-brand">
            <img src={import.meta.env.BASE_URL + 'favicon.svg'} alt="" width={28} height={28} draggable={false} />
            <div className="app-brand-line">
              <h1>
                <button type="button" title={t('gallery.nothing_selected')} onClick={openWeaponPicker}>{t('app.title')}</button>
              </h1>
              <button type="button" className="app-version" aria-label={`${t('ui.changelog_title')} v${__APP_VERSION__}`} onClick={() => setChangelogOpen(true)}>v{__APP_VERSION__}</button>
            </div>
            <span className="app-tagline">{t('app.tagline')}</span>
          </div>
          {!stacked && <span aria-hidden className="app-brand-divider" />}
          {!stacked && modeTabs}
          <div style={{ marginLeft: 'auto', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4 }}>
            {isMobile ? (
              <Dropdown
                trigger={['click']}
                popupRender={() => (
                  <div style={{ width: 'min(360px, calc(100vw - 24px))', padding: 12, boxSizing: 'border-box', background: token.colorBgElevated, borderRadius: token.borderRadiusLG, boxShadow: token.boxShadowSecondary, display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <Button block icon={<ReloadIcon spin={refreshing} />} onClick={handleForceRefresh} loading={refreshing}>{t('ui.refresh_data')}</Button>
                    {gameModeControl}
                    <Select
                      aria-label={t('ui.theme')}
                      style={{ width: '100%' }}
                      popupMatchSelectWidth={false}
                      value={themeId}
                      onChange={onThemeChange}
                      options={themeSelectOptions}
                    />
                    <Select aria-label={t('ui.language')} style={{ width: '100%' }} value={lang} onChange={changeLanguage} options={languages.map(l => ({ value: l.code, label: <span><Flag country={l.country} style={{ marginRight: 6 }} />{l.name}</span> }))} />
                  </div>
                )}
              >
                <Button icon={<MenuIcon />} aria-label={t('ui.menu')} />
              </Dropdown>
            ) : (
              <>
                {gameModeControl}
                <Tooltip title={t('ui.refresh_data_tooltip')}>
                  <Button type="text" className="app-tool" icon={<ReloadIcon spin={refreshing} />} onClick={handleForceRefresh} loading={refreshing} aria-label={t('ui.refresh_data')} />
                </Tooltip>
                <span aria-hidden style={{ width: 1, height: 16, margin: '0 4px', background: token.colorBorderSecondary }} />
                {/* Tooltip must sit OUTSIDE Dropdown: Dropdown clones its single
                    child to inject the trigger handler, and a Tooltip in between
                    swallows the click so the menu never opens. */}
                <Tooltip title={activeTheme.label}>
                  <Dropdown
                    trigger={['click']}
                    menu={{
                      selectable: true,
                      selectedKeys: [themeId],
                      items: themeOptions.map(o => ({ key: o.value, icon: o.icon, label: o.label })),
                      onClick: ({ key }) => onThemeChange(key as ThemeId),
                    }}
                  >
                    <Button type="text" className="app-tool" icon={activeTheme.icon} aria-label={activeTheme.label} />
                  </Dropdown>
                </Tooltip>
                <Tooltip title={activeLanguage.name}>
                  <Dropdown
                    trigger={['click']}
                    menu={{
                      selectable: true,
                      selectedKeys: [activeLanguage.code],
                      style: { maxHeight: 360, overflowY: 'auto' },
                      items: languages.map(l => ({
                        key: l.code,
                        icon: <Flag country={l.country} />,
                        label: l.name,
                      })),
                      onClick: ({ key }) => changeLanguage(key),
                    }}
                  >
                    <Button type="text" className="app-tool" icon={<GlobeIcon />} aria-label={activeLanguage.name}>
                      <span className="app-language-code">{activeLanguage.code.toUpperCase()}</span>
                    </Button>
                  </Dropdown>
                </Tooltip>
              </>
            )}
          </div>
          {stacked && modeTabs}
        </Header>
        <Content
          ref={contentRef}
          style={{ flex: 1, minHeight: 0, overflowX: 'hidden', overflowY: stacked ? 'auto' : 'hidden', background: token.colorBgLayout, display: 'flex', flexDirection: 'column' }}
        >
          <div id={MODE_PANEL_ID} role="tabpanel" aria-label={openTabItem?.label} style={{ height: stacked && !choosingWeapon ? 'auto' : '100%', display: 'flex', flexDirection: 'column', flex: stacked && !choosingWeapon ? '1 0 auto' : '1 1 0', minHeight: stacked && !choosingWeapon ? undefined : 0 }}>
            {!dataReady ? (
              <EmptyState
                icon={<OfflineIcon />}
                title={t('error.load_title')}
                description={t('error.load_hint')}
                action={<Button type="primary" size="large" icon={<ReloadIcon />} onClick={() => { setLoaded(null); setLoadAttempt(n => n + 1) }}>{t('error.retry')}</Button>}
              />
            ) : choosingWeapon ? (
              <WeaponGallery embedded guns={guns} selectedIds={selectedGunId ? [selectedGunId] : []} onPick={handleGunChange} />
            ) : (
              <Fragment key={activeTab}>{openTabItem?.children}</Fragment>
            )}
          </div>
          {stacked && footer}
        </Content>
        {!stacked && footer}
        <Suspense fallback={null}>
          {changelogOpen !== null && <ChangelogModal open={changelogOpen} onClose={() => setChangelogOpen(false)} />}
          {methodologyOpen !== null && <MethodologyModal open={methodologyOpen} onClose={() => setMethodologyOpen(false)} />}
        </Suspense>
      </Layout>
      )}
    </AntApp>
  )
}

function App() {
  const [themeId, setThemeId] = useState(readStoredTheme)
  const changeTheme = (id: ThemeId) => {
    setThemeId(id)
    storeTheme(id)
  }
  useEffect(() => {
    document.documentElement.dataset.theme = themeId
  }, [themeId])
  const config = useMemo(() => antdTheme(themeId), [themeId])

  return (
    <ConfigProvider theme={config} {...antdIcons}>
      <AppContent themeId={themeId} onThemeChange={changeTheme} />
    </ConfigProvider>
  )
}

export default App
