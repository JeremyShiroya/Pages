import { readonly, ref } from 'vue'
import { accentPartsCss, isAccentId } from '~/utils/accentPalette'

export const PAGES_SETTINGS_KEY = 'bookish:settings'

export const DEFAULT_PAGES_SETTINGS = Object.freeze({
  settingsVersion: 7,
  readerTheme: 'light',            // the theme in effect (light | dark); with themeMode 'system' it follows the device
  themeMode: 'light',              // what the user chose: 'system' | 'light' | 'dark'
  accentColor: 'purple',           // the app's tint: see ACCENT_COLOR_OPTIONS
  highlightColor: 'accent',        // reading highlights: 'accent' (follow accentColor) or an accent id
  launcherIcon: 'accent',          // home-screen launcher icon only: 'accent' or an accent id
  navAccent: 'accent',             // bottom navigation colour: 'accent' or an accent id
  modalAccent: 'accent',           // sheets and alerts about a book: 'accent' or an accent id
  progressAccent: 'accent',        // progress bars: 'accent' or an accent id
  filterAccent: 'accent',          // the Filter & Sort sheet: 'accent' or an accent id
  bookDetailAccent: 'accent',      // LEGACY (1.3.15–1.4.0), no longer read: book pages follow accentColor unless the book has its own detailAccent
  readerZoom: 1.0,
  libraryView: 'table',
  // Books page list view: 'standard' cards, or 'minimal' cover + title rows.
  libraryListStyle: 'standard',
  groupDetailView: 'table',
  librarySort: 'name',
  librarySortDirection: 'asc',
  libraryGridItemsPerPage: 12,
  libraryTableItemsPerPage: 10,
  ttsVoice: 'en-CA-LiamNeural',
  ttsSpeed: 1.0,
  ttsVolume: 1.0,
  metadataAutoFill: true,
  trackSplitting: false,
  // ── Appearance preferences (Settings → Preferences) ──────────────────────
  appBackground: 'white',          // 'white' | 'muted' (#dfe0eb canvas)
  darkAppBackground: 'muted',      // 'dark' (#000) | 'muted' (charcoal canvas)
  mobileTopNavDisplay: 'logo-title',// 'title' | 'logo' | 'logo-title' | 'greeting' on Home, Books, and Series
  mobileNavStyle: 'floating',       // 'standard' | 'floating'
  mobileNavSize: 'compact',         // 'standard' | 'compact'
  mobileNavOpacity: 95,            // percent, 50–100
  mobileNavBlur: 18,               // backdrop blur in px, 0–30
  mobileNavMaterial: 'current',     // 'current' (Flat) | 'frosted'
  mobileNavHighlight: 'soft',       // 'soft' | 'none'
  mobileNavActiveIconStyle: 'fill', // 'fill' | 'line'
  mobileNavProfileDisplay: 'avatar',// 'icon' | 'avatar'
  mobileNavShowTitles: true,
  seriesCardBackground: 'blur',    // 'blank' | 'blur'
  seriesCardLayout: 'fan',         // 'fan' (books centered) | 'cover'
  favouritesCardBackground: 'blur',// 'blur' | 'blank'
  favouritesCardLayout: 'list',    // 'grid' | 'list' (set from the Favourites controls row)
  profileFavouritesLayout: 'grid', // 'grid' | 'list' inside the Profile favourites tab
  playlistCardBackground: 'blur',  // 'blur' | 'blank' — matches series default
  playlistCardLayout: 'fan',       // 'fan' | 'cover' — matches series default
  bookActionDisplay: 'minimal',    // 'minimal' puts actions in a More menu; 'visible' keeps the icon row
  ratingSource: 'goodreads',       // 'goodreads' | 'storygraph' | 'personal' | 'none'
  personalRatingScale: 10,         // 5 | 10; values remain normalized to ten internally
  readerHighlight: true,           // highlight the section being read
  listenCoverBlur: true,           // blurred cover backdrop in Listen mode (cover visual only)
  listenVisual: 'orb',             // 'orb' (the narrator's orb) | 'cover' (book cover) in Listen mode
  listenOrbBackground: 'blur',     // orb mode backdrop: 'flat' (none) | 'soft' (light wash) | 'blur' (Full Bleed)
  listenOrbIntroSeen: false,       // the one-time 'Narrator Orb' introduction in Listen
  listenOrbRing: false,            // thin ring that pulses out around the orb as the narrator speaks
  listenOrbHalo: false,            // soft glow + drop shadow around the orb
  listenBackSeconds: 10,           // independent Listen skip intervals, 1–60 seconds
  listenForwardSeconds: 10,
  listenBarScope: 'book',           // 'book' | 'chapter'
  listenSummaryScope: 'book',       // 'book' | 'chapter'
  showStreak: true,                // reading-streak pill in the top nav
  streakIcon: 'flame',             // 'flame' | 'lightning' — the streak pill's icon
  streakBackground: true,          // the streak pill's tinted capsule behind icon + count
  formatFilter: 'all',             // 'all' | 'pdf' | 'epub' — legacy, see useLibraryFilters
  hideContent: false,              // preview the app as though the library were empty
  // The Settings list shows plain rows by default; developer mode can turn the
  // row icons and arrows back on to compare. New keys, so installs that saved
  // the old always-on values also start without them.
  settingsRowIcons: false,
  settingsRowArrows: false,
  // Show the series installments you don't own yet. ON by default: it is the
  // answer to "which book do I read next", it needs no setup, and a reader who
  // never opens Preferences would otherwise never discover it exists. Resolution
  // is cached and happens in the background, so it costs nothing visible.
  seriesSuggestions: true,
  // Which formats the app handles AT ALL. Removing one is not a filter: those
  // books are purged from the library and the device scanner stops detecting
  // that extension, so the app really does become an EPUB-only (or PDF-only)
  // reader. Files on the device are never touched.
  enabledFormats: ['epub', 'pdf'],
  formatChoiceMade: false,         // the first-boot chooser has been answered
  // The first-open setup flow (pages/welcome.vue) was finished or skipped.
  onboardingComplete: false,
  // Anonymous totals of how each screen is used, plus error reports
  // (composables/useUsageTracker.js). Switched off in the Privacy Policy page.
  shareUsage: true,
  developerMode: false,
})

export const SUPPORTED_FORMATS = Object.freeze(['epub', 'pdf'])

// 'both' | 'epub' | 'pdf' — the shape the chooser and the Preferences row speak.
export const formatModeFor = (enabledFormats) => {
  const list = normalizeEnabledFormats(enabledFormats)
  if (list.length === SUPPORTED_FORMATS.length) return 'both'
  return list[0]
}

export const enabledFormatsForMode = (mode) => (
  mode === 'epub' || mode === 'pdf' ? [mode] : [...SUPPORTED_FORMATS]
)

// An empty list would leave the app unable to open anything, so it falls back to
// every supported format rather than bricking the library.
export function normalizeEnabledFormats(value) {
  const list = Array.isArray(value)
    ? [...new Set(value.map((entry) => String(entry || '').toLowerCase()))]
        .filter((entry) => SUPPORTED_FORMATS.includes(entry))
    : []
  return list.length ? SUPPORTED_FORMATS.filter((format) => list.includes(format)) : [...SUPPORTED_FORMATS]
}

export const isFormatEnabled = (book, enabledFormats) => (
  normalizeEnabledFormats(enabledFormats).includes(String(book?.format || '').toLowerCase())
)

// The extension test the device scanner and the file picker share, so "the app
// no longer sees PDFs" is true at every entry point rather than at some of them.
export const enabledExtensionPattern = (enabledFormats) => (
  new RegExp(`\\.(${normalizeEnabledFormats(enabledFormats).join('|')})$`, 'i')
)

export const enabledAcceptAttribute = (enabledFormats) => (
  normalizeEnabledFormats(enabledFormats).map((format) => `.${format}`).join(',')
)

export const THEME_MODE_OPTIONS = Object.freeze(['system', 'light', 'dark'])
// Ids land on <html data-accent> and are matched by the palettes in main.css.
export const ACCENT_COLOR_OPTIONS = Object.freeze([
  'purple', 'pastel-purple', 'blue', 'pastel-blue', 'pastel-pink', 'pastel-yellow',
  'burgundy', 'sage', 'green', 'pastel-green', 'mono',
])
export const CARD_BACKGROUND_OPTIONS = Object.freeze(['blank', 'blur'])
export const APP_BACKGROUND_OPTIONS = Object.freeze(['white', 'muted'])
export const DARK_APP_BACKGROUND_OPTIONS = Object.freeze(['dark', 'muted'])
export const MOBILE_NAV_STYLE_OPTIONS = Object.freeze(['standard', 'floating'])
export const MOBILE_TOP_NAV_DISPLAY_OPTIONS = Object.freeze(['logo-title', 'greeting'])
export const MOBILE_NAV_SIZE_OPTIONS = Object.freeze(['standard', 'compact'])
export const MOBILE_NAV_MATERIAL_OPTIONS = Object.freeze(['current', 'frosted'])
export const MOBILE_NAV_HIGHLIGHT_OPTIONS = Object.freeze(['soft', 'none'])
export const MOBILE_NAV_ACTIVE_ICON_OPTIONS = Object.freeze(['line', 'fill'])
export const MOBILE_NAV_PROFILE_OPTIONS = Object.freeze(['icon', 'avatar'])
export const SERIES_CARD_LAYOUT_OPTIONS = Object.freeze(['fan', 'cover'])
export const PLAYLIST_CARD_LAYOUT_OPTIONS = Object.freeze(['fan', 'cover'])
export const FAVOURITES_CARD_LAYOUT_OPTIONS = Object.freeze(['grid', 'list'])
export const BOOK_ACTION_DISPLAY_OPTIONS = Object.freeze(['minimal', 'visible'])
export const RATING_SOURCE_OPTIONS = Object.freeze(['goodreads', 'storygraph', 'personal', 'none'])
export const PERSONAL_RATING_SCALE_OPTIONS = Object.freeze([5, 10])
export const FORMAT_FILTER_OPTIONS = Object.freeze(['all', 'pdf', 'epub'])

// The pills every library Filter panel renders under its "Format" heading.
export const FORMAT_FILTER_CHOICES = Object.freeze([
  { value: 'all', label: 'All' },
  { value: 'epub', label: 'EPUB' },
  { value: 'pdf', label: 'PDF' },
])

// Books carry `format` as a free-form string; 'all' matches everything.
export const matchesFormatFilter = (book, format) => (
  !format || format === 'all'
    ? true
    : String(book?.format || '').toLowerCase() === format
)

export const LIBRARY_GRID_ITEMS_PER_PAGE_OPTIONS = Object.freeze([6, 8, 10, 12])
export const LIBRARY_TABLE_ITEMS_PER_PAGE_OPTIONS = Object.freeze([8, 10, 20, 30, 50, 100])

const TTS_VOICE_IDS = new Set([
  'pocket:charles',
  'kokoro:af_nicole',
  'en-CA-LiamNeural',
  'en-US-EmmaNeural',
  'en-US-AvaNeural',
  'en-US-BrianNeural',
  'en-US-AndrewNeural',
  'en-GB-HollieNeural',
  'en-GB-OliverNeural',
  'en-AU-NatashaNeural',
])

const LEGACY_TTS_VOICE_REPLACEMENTS = Object.freeze({
  'en-US-ChristopherNeural': 'en-CA-LiamNeural',
  'en-US-GuyNeural': 'en-US-BrianNeural',
  'en-US-AriaNeural': 'en-US-AvaNeural',
  'en-US-AnaNeural': 'en-US-AvaNeural',
  'en-US-JennyNeural': 'en-US-EmmaNeural',
  'en-US-DavisNeural': 'en-US-AndrewNeural',
  // Microsoft retired both in 2026 and already answers their ids with these.
  'en-GB-SoniaNeural': 'en-GB-HollieNeural',
  'en-GB-RyanNeural': 'en-GB-OliverNeural',
})

const settingsState = ref({ ...DEFAULT_PAGES_SETTINGS })
let loadedFromStorage = false

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

const numberOrDefault = (value, fallback, min, max) => {
  const next = Number(value)
  return Number.isFinite(next) ? clamp(next, min, max) : fallback
}

const voiceOrDefault = (value) => {
  const savedVoice = typeof value === 'string' ? value.trim() : ''
  const voice = LEGACY_TTS_VOICE_REPLACEMENTS[savedVoice] || savedVoice
  return TTS_VOICE_IDS.has(voice) ? voice : DEFAULT_PAGES_SETTINGS.ttsVoice
}

export function normalizePagesSettings(value) {
  const source = value && typeof value === 'object' ? value : {}
  const legacyPageSize = Number(source.libraryItemsPerPage)
  const legacyGridPageSize = LIBRARY_GRID_ITEMS_PER_PAGE_OPTIONS.includes(legacyPageSize)
    ? legacyPageSize
    : DEFAULT_PAGES_SETTINGS.libraryGridItemsPerPage
  const legacyTablePageSize = LIBRARY_TABLE_ITEMS_PER_PAGE_OPTIONS.includes(legacyPageSize)
    && legacyPageSize <= DEFAULT_PAGES_SETTINGS.libraryTableItemsPerPage
    ? legacyPageSize
    : DEFAULT_PAGES_SETTINGS.libraryTableItemsPerPage

  return {
    readerTheme: ['light', 'dark'].includes(source.readerTheme)
      ? source.readerTheme
      : DEFAULT_PAGES_SETTINGS.readerTheme,
    // Settings saved before the Appearance page only had the light/dark switch.
    themeMode: THEME_MODE_OPTIONS.includes(source.themeMode)
      ? source.themeMode
      : (['light', 'dark'].includes(source.readerTheme) ? source.readerTheme : DEFAULT_PAGES_SETTINGS.themeMode),
    accentColor: ACCENT_COLOR_OPTIONS.includes(source.accentColor)
      ? source.accentColor
      : DEFAULT_PAGES_SETTINGS.accentColor,
    highlightColor: ACCENT_COLOR_OPTIONS.includes(source.highlightColor)
      ? source.highlightColor
      : DEFAULT_PAGES_SETTINGS.highlightColor,
    launcherIcon: ACCENT_COLOR_OPTIONS.includes(source.launcherIcon)
      ? source.launcherIcon
      : DEFAULT_PAGES_SETTINGS.launcherIcon,
    bookDetailAccent: ACCENT_COLOR_OPTIONS.includes(source.bookDetailAccent)
      ? source.bookDetailAccent
      : DEFAULT_PAGES_SETTINGS.bookDetailAccent,
    modalAccent: ACCENT_COLOR_OPTIONS.includes(source.modalAccent)
      ? source.modalAccent
      : DEFAULT_PAGES_SETTINGS.modalAccent,
    progressAccent: ACCENT_COLOR_OPTIONS.includes(source.progressAccent)
      ? source.progressAccent
      : DEFAULT_PAGES_SETTINGS.progressAccent,
    filterAccent: ACCENT_COLOR_OPTIONS.includes(source.filterAccent)
      ? source.filterAccent
      : DEFAULT_PAGES_SETTINGS.filterAccent,
    navAccent: ACCENT_COLOR_OPTIONS.includes(source.navAccent)
      ? source.navAccent
      : DEFAULT_PAGES_SETTINGS.navAccent,
    readerZoom: numberOrDefault(
      source.readerZoom,
      DEFAULT_PAGES_SETTINGS.readerZoom,
      0.5,
      2.5
    ),
    libraryView: ['grid', 'table'].includes(source.libraryView)
      ? source.libraryView
      : DEFAULT_PAGES_SETTINGS.libraryView,
    libraryListStyle: ['standard', 'minimal'].includes(source.libraryListStyle)
      ? source.libraryListStyle
      : DEFAULT_PAGES_SETTINGS.libraryListStyle,
    groupDetailView: ['grid', 'table'].includes(source.groupDetailView)
      ? source.groupDetailView
      : DEFAULT_PAGES_SETTINGS.groupDetailView,
    librarySort: ['name', 'rating', 'year', 'added'].includes(source.librarySort)
      ? source.librarySort
      : DEFAULT_PAGES_SETTINGS.librarySort,
    librarySortDirection: ['asc', 'desc'].includes(source.librarySortDirection)
      ? source.librarySortDirection
      : DEFAULT_PAGES_SETTINGS.librarySortDirection,
    libraryGridItemsPerPage: LIBRARY_GRID_ITEMS_PER_PAGE_OPTIONS.includes(Number(source.libraryGridItemsPerPage))
      ? Number(source.libraryGridItemsPerPage)
      : legacyGridPageSize,
    libraryTableItemsPerPage: LIBRARY_TABLE_ITEMS_PER_PAGE_OPTIONS.includes(Number(source.libraryTableItemsPerPage))
      ? Number(source.libraryTableItemsPerPage)
      : legacyTablePageSize,
    ttsVoice: voiceOrDefault(source.ttsVoice),
    ttsSpeed: numberOrDefault(
      source.ttsSpeed,
      DEFAULT_PAGES_SETTINGS.ttsSpeed,
      0.5,
      2.5
    ),
    ttsVolume: numberOrDefault(
      source.ttsVolume,
      DEFAULT_PAGES_SETTINGS.ttsVolume,
      0,
      1
    ),
    metadataAutoFill: source.metadataAutoFill === undefined
      ? DEFAULT_PAGES_SETTINGS.metadataAutoFill
      : source.metadataAutoFill !== false,
    trackSplitting: source.trackSplitting === undefined
      ? DEFAULT_PAGES_SETTINGS.trackSplitting
      : source.trackSplitting === true,
    // The canvas colours, the top bar and the nav size are no longer choices in
    // Preferences: every install uses Bright (light), Muted (dark), "Logo and
    // title" and the compact bar, including ones that had picked otherwise.
    appBackground: DEFAULT_PAGES_SETTINGS.appBackground,
    darkAppBackground: DEFAULT_PAGES_SETTINGS.darkAppBackground,
    mobileTopNavDisplay: DEFAULT_PAGES_SETTINGS.mobileTopNavDisplay,
    mobileNavStyle: MOBILE_NAV_STYLE_OPTIONS.includes(source.mobileNavStyle)
      ? source.mobileNavStyle
      : DEFAULT_PAGES_SETTINGS.mobileNavStyle,
    mobileNavSize: DEFAULT_PAGES_SETTINGS.mobileNavSize,
    mobileNavOpacity: numberOrDefault(source.mobileNavOpacity, DEFAULT_PAGES_SETTINGS.mobileNavOpacity, 50, 100),
    mobileNavBlur: numberOrDefault(source.mobileNavBlur, DEFAULT_PAGES_SETTINGS.mobileNavBlur, 0, 30),
    mobileNavMaterial: MOBILE_NAV_MATERIAL_OPTIONS.includes(source.mobileNavMaterial)
      ? source.mobileNavMaterial : DEFAULT_PAGES_SETTINGS.mobileNavMaterial,
    mobileNavHighlight: MOBILE_NAV_HIGHLIGHT_OPTIONS.includes(source.mobileNavHighlight)
      ? source.mobileNavHighlight : DEFAULT_PAGES_SETTINGS.mobileNavHighlight,
    mobileNavActiveIconStyle: MOBILE_NAV_ACTIVE_ICON_OPTIONS.includes(source.mobileNavActiveIconStyle)
      ? source.mobileNavActiveIconStyle : DEFAULT_PAGES_SETTINGS.mobileNavActiveIconStyle,
    mobileNavProfileDisplay: MOBILE_NAV_PROFILE_OPTIONS.includes(source.mobileNavProfileDisplay)
      ? source.mobileNavProfileDisplay : DEFAULT_PAGES_SETTINGS.mobileNavProfileDisplay,
    mobileNavShowTitles: typeof source.mobileNavShowTitles === 'boolean'
      ? source.mobileNavShowTitles : DEFAULT_PAGES_SETTINGS.mobileNavShowTitles,
    seriesCardBackground: 'blur',
    seriesCardLayout: 'fan',
    favouritesCardBackground: CARD_BACKGROUND_OPTIONS.includes(source.favouritesCardBackground)
      ? source.favouritesCardBackground
      : DEFAULT_PAGES_SETTINGS.favouritesCardBackground,
    favouritesCardLayout: FAVOURITES_CARD_LAYOUT_OPTIONS.includes(source.favouritesCardLayout)
      ? source.favouritesCardLayout
      : DEFAULT_PAGES_SETTINGS.favouritesCardLayout,
    // No longer a choice in Preferences: Profile favourites are always a grid.
    profileFavouritesLayout: DEFAULT_PAGES_SETTINGS.profileFavouritesLayout,
    playlistCardBackground: 'blur',
    playlistCardLayout: 'fan',
    bookActionDisplay: BOOK_ACTION_DISPLAY_OPTIONS.includes(source.bookActionDisplay)
      ? source.bookActionDisplay
      : DEFAULT_PAGES_SETTINGS.bookActionDisplay,
    ratingSource: RATING_SOURCE_OPTIONS.includes(source.ratingSource)
      ? source.ratingSource
      : DEFAULT_PAGES_SETTINGS.ratingSource,
    personalRatingScale: PERSONAL_RATING_SCALE_OPTIONS.includes(Number(source.personalRatingScale))
      ? Number(source.personalRatingScale)
      : DEFAULT_PAGES_SETTINGS.personalRatingScale,
    readerHighlight: source.readerHighlight === undefined
      ? DEFAULT_PAGES_SETTINGS.readerHighlight
      : source.readerHighlight !== false,
    listenCoverBlur: source.listenCoverBlur === undefined
      ? DEFAULT_PAGES_SETTINGS.listenCoverBlur
      : source.listenCoverBlur !== false,
    listenVisual: ['orb', 'cover'].includes(source.listenVisual)
      ? source.listenVisual
      : DEFAULT_PAGES_SETTINGS.listenVisual,
    listenOrbBackground: ['flat', 'soft', 'blur'].includes(source.listenOrbBackground)
      ? source.listenOrbBackground
      : DEFAULT_PAGES_SETTINGS.listenOrbBackground,
    listenOrbRing: source.listenOrbRing === true,
    listenOrbHalo: source.listenOrbHalo === true,
    listenOrbIntroSeen: source.listenOrbIntroSeen === true,
    listenBackSeconds: Math.round(numberOrDefault(
      source.listenBackSeconds ?? source.listenSkipSeconds, DEFAULT_PAGES_SETTINGS.listenBackSeconds, 1, 60,
    )),
    listenForwardSeconds: Math.round(numberOrDefault(
      source.listenForwardSeconds ?? source.listenSkipSeconds, DEFAULT_PAGES_SETTINGS.listenForwardSeconds, 1, 60,
    )),
    listenBarScope: ['book', 'chapter'].includes(source.listenBarScope)
      ? source.listenBarScope : DEFAULT_PAGES_SETTINGS.listenBarScope,
    listenSummaryScope: ['book', 'chapter'].includes(source.listenSummaryScope)
      ? source.listenSummaryScope : DEFAULT_PAGES_SETTINGS.listenSummaryScope,
    showStreak: source.showStreak === undefined
      ? DEFAULT_PAGES_SETTINGS.showStreak
      : source.showStreak !== false,
    streakIcon: ['flame', 'lightning'].includes(source.streakIcon) ? source.streakIcon : DEFAULT_PAGES_SETTINGS.streakIcon,
    streakBackground: source.streakBackground !== false,
    formatFilter: (
      normalizeEnabledFormats(source.enabledFormats).length <= 1
      || (source.formatFilter !== 'all' && !normalizeEnabledFormats(source.enabledFormats).includes(source.formatFilter))
    )
      ? 'all'
      : (FORMAT_FILTER_OPTIONS.includes(source.formatFilter) ? source.formatFilter : DEFAULT_PAGES_SETTINGS.formatFilter),
    hideContent: source.hideContent === true,
    settingsRowIcons: source.settingsRowIcons === true,
    settingsRowArrows: source.settingsRowArrows === true,
    // undefined means "never chosen", which must fall through to the default —
    // `=== true` would pin every existing install to off no matter what the
    // default says, so flipping the default alone would change nothing.
    seriesSuggestions: source.seriesSuggestions === undefined
      ? DEFAULT_PAGES_SETTINGS.seriesSuggestions
      : source.seriesSuggestions !== false,
    enabledFormats: normalizeEnabledFormats(source.enabledFormats),
    formatChoiceMade: source.formatChoiceMade === true,
    // Anyone who already answered the old first-boot format chooser is an
    // existing user: they never see the new setup flow.
    onboardingComplete: source.onboardingComplete === true || source.formatChoiceMade === true,
    shareUsage: source.shareUsage !== false,
    developerMode: source.developerMode === true,
    settingsVersion: Number(source.settingsVersion) || DEFAULT_PAGES_SETTINGS.settingsVersion,
  }
}

export function applyPagesTheme(
  theme,
  appBackground = DEFAULT_PAGES_SETTINGS.appBackground,
  darkAppBackground = DEFAULT_PAGES_SETTINGS.darkAppBackground,
  accentColor = DEFAULT_PAGES_SETTINGS.accentColor,
  highlightColor = DEFAULT_PAGES_SETTINGS.highlightColor,
  navAccent = DEFAULT_PAGES_SETTINGS.navAccent,
) {
  if (typeof document === 'undefined') return

  const normalizedTheme = theme === 'dark' ? 'dark' : 'light'
  const normalizedBackground = APP_BACKGROUND_OPTIONS.includes(appBackground)
    ? appBackground
    : DEFAULT_PAGES_SETTINGS.appBackground
  const normalizedDarkBackground = DARK_APP_BACKGROUND_OPTIONS.includes(darkAppBackground)
    ? darkAppBackground
    : DEFAULT_PAGES_SETTINGS.darkAppBackground
  document.documentElement.dataset.theme = normalizedTheme
  document.documentElement.dataset.appBackground = normalizedBackground
  document.documentElement.dataset.darkAppBackground = normalizedDarkBackground
  document.documentElement.style.colorScheme = normalizedTheme
  // Purple is the stylesheet's own palette; any other accent overrides it.
  if (ACCENT_COLOR_OPTIONS.includes(accentColor) && accentColor !== 'purple') {
    document.documentElement.dataset.accent = accentColor
  } else {
    delete document.documentElement.dataset.accent
  }
  // 'accent' leaves highlights on --color-brand-primary.
  if (ACCENT_COLOR_OPTIONS.includes(highlightColor)) {
    document.documentElement.dataset.highlight = highlightColor
  } else {
    delete document.documentElement.dataset.highlight
  }
  // 'accent' leaves the bottom navigation on the app's accent.
  if (ACCENT_COLOR_OPTIONS.includes(navAccent)) {
    document.documentElement.dataset.navAccent = navAccent
  } else {
    delete document.documentElement.dataset.navAccent
  }
  syncSystemBarAppearance(normalizedTheme === 'dark')
}

// The Android status and navigation bars are transparent, so the app's own
// background already shows through them in either theme — but their ICONS do
// not follow, and dark icons on the dark theme were unreadable. Android exposes
// that only as a window flag, so the theme switch tells the native side here.
// Fire-and-forget and fully optional: on the web (or before the bridge is up)
// there is simply nothing to call.
function syncSystemBarAppearance(dark) {
  try {
    const bridge = globalThis.Capacitor
    if (!bridge?.isNativePlatform?.()) return
    bridge.Plugins?.SystemBars?.setAppearance?.({ dark })?.catch?.(() => {})
  } catch {
    // Bridge not ready or plugin missing — the bars keep their current icons.
  }
}

const resolveStorage = (storage) => {
  if (storage) return storage
  if (typeof localStorage === 'undefined') return null
  return localStorage
}

export const CURRENT_SETTINGS_VERSION = 7

const LEGACY_NAV_DEFAULTS = Object.freeze({
  mobileNavStyle: 'standard', mobileNavSize: 'standard', mobileNavOpacity: 95,
  mobileNavBlur: 18, mobileNavMaterial: 'current', mobileNavHighlight: 'soft',
  mobileNavActiveIconStyle: 'fill', mobileNavProfileDisplay: 'icon',
  mobileNavShowTitles: true,
})

function migrateBottomNav(source) {
  // A single changed nav preference means the reader customized the whole nav.
  // Missing fields in older records still meant the former defaults.
  const previousNav = Object.fromEntries(Object.entries(LEGACY_NAV_DEFAULTS)
    .map(([key, fallback]) => [key, source?.[key] ?? fallback]))
  const untouched = Object.entries(LEGACY_NAV_DEFAULTS)
    .every(([key, value]) => previousNav[key] === value)
  return {
    ...previousNav,
    ...(untouched ? {
      mobileNavStyle: DEFAULT_PAGES_SETTINGS.mobileNavStyle,
      mobileNavSize: DEFAULT_PAGES_SETTINGS.mobileNavSize,
      mobileNavMaterial: DEFAULT_PAGES_SETTINGS.mobileNavMaterial,
      mobileNavProfileDisplay: DEFAULT_PAGES_SETTINGS.mobileNavProfileDisplay,
    } : {}),
  }
}

export function readPagesSettings(storage) {
  const targetStorage = resolveStorage(storage)
  if (!targetStorage) return { ...DEFAULT_PAGES_SETTINGS }

  try {
    const raw = targetStorage.getItem(PAGES_SETTINGS_KEY)
    if (!raw) return { ...DEFAULT_PAGES_SETTINGS }

    const parsed = JSON.parse(raw)
    const storedVersion = Number(parsed?.settingsVersion || 0)
    const navMigration = storedVersion < CURRENT_SETTINGS_VERSION ? migrateBottomNav(parsed) : null

    if (storedVersion < 3) {
      // One-time release migration: reset all appearance preferences to the new
      // defaults while preserving the user's format settings (formatFilter and enabledFormats).
      const preservedEnabledFormats = parsed?.enabledFormats
      const preservedFormatChoiceMade = parsed?.formatChoiceMade

      const migrated = normalizePagesSettings({
        ...parsed,
        seriesCardBackground: 'blur',
        seriesCardLayout: 'fan',
        playlistCardBackground: 'blur',
        playlistCardLayout: 'fan',
        bookActionDisplay: DEFAULT_PAGES_SETTINGS.bookActionDisplay,
        ratingSource: DEFAULT_PAGES_SETTINGS.ratingSource,
        personalRatingScale: DEFAULT_PAGES_SETTINGS.personalRatingScale,
        seriesSuggestions: DEFAULT_PAGES_SETTINGS.seriesSuggestions,
        readerHighlight: DEFAULT_PAGES_SETTINGS.readerHighlight,
        listenCoverBlur: DEFAULT_PAGES_SETTINGS.listenCoverBlur,
        listenVisual: DEFAULT_PAGES_SETTINGS.listenVisual,
        listenOrbBackground: DEFAULT_PAGES_SETTINGS.listenOrbBackground,
        listenOrbRing: DEFAULT_PAGES_SETTINGS.listenOrbRing,
        listenOrbHalo: DEFAULT_PAGES_SETTINGS.listenOrbHalo,
        showStreak: DEFAULT_PAGES_SETTINGS.showStreak,
        hideContent: DEFAULT_PAGES_SETTINGS.hideContent,
        formatFilter: 'all',
        enabledFormats: preservedEnabledFormats !== undefined ? preservedEnabledFormats : DEFAULT_PAGES_SETTINGS.enabledFormats,
        formatChoiceMade: preservedFormatChoiceMade !== undefined ? preservedFormatChoiceMade : DEFAULT_PAGES_SETTINGS.formatChoiceMade,
        settingsVersion: 3,
      })
      Object.assign(parsed, migrated)
    }

    if (storedVersion < CURRENT_SETTINGS_VERSION) {
      // v5: the orb's look moved to new defaults (soft bleed, no ring, no glow).
      // Settings saved before then only hold the old defaults, so take the new.
      const orbLook = storedVersion < 5 ? {
        listenOrbBackground: DEFAULT_PAGES_SETTINGS.listenOrbBackground,
        listenOrbRing: DEFAULT_PAGES_SETTINGS.listenOrbRing,
        listenOrbHalo: DEFAULT_PAGES_SETTINGS.listenOrbHalo,
      } : {}
      const migrated = normalizePagesSettings({
        ...parsed,
        ...navMigration,
        ...orbLook,
        // v6: the bottom nav's bar material is Flat for everyone (once); the
        // selected-tab choice is left as each user set it.
        ...(storedVersion < 6 ? { mobileNavMaterial: 'current' } : {}),
        // v7: the orb's background is Full Bleed for everyone (once).
        ...(storedVersion < 7 ? { listenOrbBackground: 'blur' } : {}),
        settingsVersion: CURRENT_SETTINGS_VERSION,
      })
      try { targetStorage.setItem(PAGES_SETTINGS_KEY, JSON.stringify(migrated)) } catch {}
      return migrated
    }

    return normalizePagesSettings(parsed)
  } catch {
    return { ...DEFAULT_PAGES_SETTINGS }
  }
}

export function writePagesSettings(nextSettings, storage) {
  const normalized = normalizePagesSettings({
    ...DEFAULT_PAGES_SETTINGS,
    ...nextSettings,
  })
  const targetStorage = resolveStorage(storage)

  if (targetStorage) {
    try {
      targetStorage.setItem(PAGES_SETTINGS_KEY, JSON.stringify(normalized))
    } catch {
      // localStorage can fail in private browsing or quota-limited contexts.
    }
  }

  return normalized
}

export function resetPagesSettingsForTests() {
  settingsState.value = { ...DEFAULT_PAGES_SETTINGS }
  loadedFromStorage = false
}

// 'system' follows the device's light/dark setting, live.
const systemPrefersDark = () => (
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-color-scheme: dark)')?.matches
)
const resolveThemeMode = (value) => (value.themeMode === 'system'
  ? { ...value, readerTheme: systemPrefersDark() ? 'dark' : 'light' }
  : { ...value, readerTheme: value.themeMode === 'dark' ? 'dark' : 'light' })

// Accents of single parts (Theme → Advanced) live in one small stylesheet.
export function applyAccentParts(settings) {
  if (typeof document === 'undefined') return
  if (isAccentId(settings.progressAccent)) document.documentElement.dataset.progressAccent = settings.progressAccent
  else delete document.documentElement.dataset.progressAccent
  const css = accentPartsCss(settings, settings.readerTheme === 'dark')
  let sheet = document.getElementById('pages-accent-parts')
  if (!css) { sheet?.remove(); return }
  if (!sheet) {
    sheet = document.createElement('style')
    sheet.id = 'pages-accent-parts'
    document.head.appendChild(sheet)
  }
  sheet.textContent = css
}

const applyCurrentTheme = () => {
  applyAccentParts(settingsState.value)
  applyPagesTheme(
    settingsState.value.readerTheme,
    settingsState.value.appBackground,
    settingsState.value.darkAppBackground,
    settingsState.value.accentColor,
    settingsState.value.highlightColor,
    settingsState.value.navAccent,
  )
}

let systemThemeWatched = false
const watchSystemTheme = () => {
  if (systemThemeWatched || typeof window === 'undefined' || !window.matchMedia) return
  systemThemeWatched = true
  const query = window.matchMedia('(prefers-color-scheme: dark)')
  const onChange = () => {
    if (settingsState.value.themeMode !== 'system') return
    const next = query.matches ? 'dark' : 'light'
    if (settingsState.value.readerTheme === next) return
    settingsState.value = writePagesSettings({ ...settingsState.value, readerTheme: next })
    applyCurrentTheme()
  }
  query.addEventListener?.('change', onChange)
}

export const usePagesSettings = () => {
  const applyMobileNavSpacing = () => {
    if (typeof document === 'undefined') return
    const compact = settingsState.value.mobileNavSize === 'compact'
    document.documentElement.style.setProperty(
      '--mobile-bottom-nav-height',
      settingsState.value.mobileNavStyle === 'standard'
        ? (compact ? '60px' : '70px')
        : (compact ? '84px' : '96px'),
    )
  }

  const loadSettings = () => {
    settingsState.value = resolveThemeMode(readPagesSettings())
    applyMobileNavSpacing()
    applyCurrentTheme()
    watchSystemTheme()
    loadedFromStorage = true
    return settingsState.value
  }

  if (!loadedFromStorage && import.meta.client) {
    loadSettings()
  }

  const updateSettings = (patch) => {
    // A plain light/dark switch (the reader's moon button) is an explicit
    // choice, so it also leaves 'system'.
    const next = { ...settingsState.value, ...patch }
    if ('readerTheme' in patch && !('themeMode' in patch)) next.themeMode = patch.readerTheme === 'dark' ? 'dark' : 'light'
    settingsState.value = writePagesSettings(resolveThemeMode(next))
    applyMobileNavSpacing()
    applyCurrentTheme()
    loadedFromStorage = true
    return settingsState.value
  }

  const setSetting = (key, value) => updateSettings({ [key]: value })

  return {
    settings: readonly(settingsState),
    loadSettings,
    updateSettings,
    setSetting,
  }
}

// The app icon in effect: its own choice, or the accent's when it follows it.
export const effectiveLauncherIcon = (value) => (
  ACCENT_COLOR_OPTIONS.includes(value?.launcherIcon) ? value.launcherIcon
    : (ACCENT_COLOR_OPTIONS.includes(value?.accentColor) ? value.accentColor : 'purple')
)
