// The accent colours offered on the Theme page (and reused for highlights).
// `light` / `dark` are the swatch shown in each theme and mirror the palettes
// in assets/css/main.css (`:root[data-accent=…]`), which is what actually
// recolours the app. Black & White ("mono") is drawn half and half.
export const ACCENT_SWATCHES = Object.freeze([
  { id: 'purple', label: 'Purple', light: '#8a2be2', dark: '#a855f7' },
  { id: 'pastel-purple', label: 'Pastel Purple', light: '#a685e2', dark: '#c9b3f5' },
  { id: 'blue', label: 'Blue', light: '#007aff', dark: '#0a84ff' },
  { id: 'pastel-blue', label: 'Pastel Blue', light: '#5f9fd8', dark: '#a9cdf0' },
  { id: 'pastel-pink', label: 'Pastel Pink', light: '#e2789f', dark: '#f4a7c4' },
  { id: 'pastel-yellow', label: 'Pastel Yellow', light: '#d4b13e', dark: '#f3df8f' },
  { id: 'burgundy', label: 'Burgundy', light: '#8c1c3a', dark: '#c94b64' },
  { id: 'sage', label: 'Sage', light: '#6f8f6a', dark: '#9cb897' },
  { id: 'green', label: 'Green', light: '#2ea44f', dark: '#30d158' },
  { id: 'pastel-green', label: 'Pastel Green', light: '#5fb87e', dark: '#98e0ad' },
  {
    id: 'mono',
    label: 'Black & White',
    light: 'linear-gradient(135deg, #1c1c1e 50%, #f2f2f7 50%)',
    dark: 'linear-gradient(135deg, #1c1c1e 50%, #f2f2f7 50%)',
    // Solid colours where a gradient cannot go (the selection ring, a highlight).
    ring: '#8e8e93',
    solidLight: '#1c1c1e',
    solidDark: '#f2f2f7',
  },
])

export const accentLabel = (id) => ACCENT_SWATCHES.find((accent) => accent.id === id)?.label || 'Purple'

// One solid colour per accent and theme (for highlights and other tints).
export const accentSolid = (id, dark) => {
  const accent = ACCENT_SWATCHES.find((item) => item.id === id) || ACCENT_SWATCHES[0]
  return dark ? (accent.solidDark || accent.dark) : (accent.solidLight || accent.light)
}

// Full brand palette per accent, mirroring the `:root[data-accent=…]` blocks
// in assets/css/main.css. Used where ONE page wears an accent of its own (the
// book detail page's "Change Accent Colour"): those vars are set inline on the
// page root, so everything inside it recolours while the app keeps its accent.
const ACCENT_PALETTES = Object.freeze({
  purple: { light: ['#8a2be2', '#6a0dad', '#590a96', '#f3e8ff'], dark: ['#a855f7', '#c084fc', '#7e22ce', 'color-mix(in srgb, #a855f7 22%, #141317)'] },
  'pastel-purple': { light: ['#a685e2', '#9370d6', '#7f5cc4', '#f3edfc'], dark: ['#c9b3f5', '#d9c9f8', '#b49ae8', '#2a2236'] },
  blue: { light: ['#007aff', '#0066d6', '#0052ad', '#e5f1ff'], dark: ['#0a84ff', '#409cff', '#0071e3', '#0b2540'] },
  'pastel-blue': { light: ['#5f9fd8', '#4c8bc4', '#3d78ae', '#eaf3fb'], dark: ['#a9cdf0', '#c1dbf4', '#8fbbe6', '#1d2a36'] },
  'pastel-pink': { light: ['#e2789f', '#cc5f88', '#b54d75', '#fdeef4'], dark: ['#f4a7c4', '#f8c2d6', '#e38bae', '#3a2430'] },
  'pastel-yellow': { light: ['#d4b13e', '#bf9d31', '#a68826', '#fbf5dd'], dark: ['#f3df8f', '#f7e8ad', '#e6cd70', '#343020'] },
  burgundy: { light: ['#8c1c3a', '#741630', '#5e1127', '#f7e6eb'], dark: ['#c94b64', '#d66d82', '#ad3b52', '#351820'] },
  sage: { light: ['#6f8f6a', '#5d7b58', '#4c6748', '#eef3ec'], dark: ['#9cb897', '#b5ccb1', '#839f7e', '#222b21'] },
  green: { light: ['#2ea44f', '#258a42', '#1d7036', '#e6f6ea'], dark: ['#30d158', '#5fdd7e', '#24b548', '#11301a'] },
  'pastel-green': { light: ['#5fb87e', '#4ea06b', '#3f8a5a', '#eaf7ee'], dark: ['#98e0ad', '#b3e9c3', '#7dcf95', '#1c3324'] },
  mono: { light: ['#1c1c1e', '#000000', '#000000', '#ececf0'], dark: ['#f2f2f7', '#ffffff', '#d1d1d6', '#2c2c2e'] },
})

export const isAccentId = (id) => Object.prototype.hasOwnProperty.call(ACCENT_PALETTES, id)

// CSS custom properties that make a subtree wear `id`. Black & White keeps its
// selective rules: white progress and play fills with black ink on them.
export const accentScopeVars = (id, dark) => {
  if (!isAccentId(id)) return {}
  const [primary, hover, pressed, soft] = ACCENT_PALETTES[id][dark ? 'dark' : 'light']
  const mono = id === 'mono'
  const onBrand = mono && dark ? '#000000' : '#ffffff'
  const progress = mono ? '#ffffff' : primary
  return {
    '--color-brand-primary': primary,
    '--color-brand-primary-hover': hover,
    '--color-brand-primary-pressed': pressed,
    '--color-brand-primary-soft': soft,
    '--color-brand-primary-faint': `color-mix(in srgb, ${primary} ${dark ? 14 : 10}%, transparent)`,
    '--color-brand-primary-muted': `color-mix(in srgb, ${primary} ${dark ? 24 : 25}%, transparent)`,
    '--color-text-on-brand': onBrand,
    '--color-book-progress': progress,
    '--gradient-library-progress': progress,
    '--color-play-fill': mono ? '#ffffff' : primary,
    '--color-play-ink': mono ? '#000000' : onBrand,
    '--color-progress-ink': mono ? '#000000' : onBrand,
  }
}

// Settings → Theme → Advanced: parts of the app that can wear an accent of
// their own. 'accent' (or nothing) follows the app's.
export const ACCENT_PARTS = Object.freeze([
  { id: 'modals', setting: 'modalAccent', label: 'Book Modals' },
  { id: 'progress', setting: 'progressAccent', label: 'Progress Bars' },
  { id: 'filter', setting: 'filterAccent', label: 'Filter Modal' },
])

const block = (selector, vars) => `${selector}{${Object.entries(vars).map(([name, value]) => `${name}:${value}`).join(';')}}`

// The stylesheet that recolours those parts. Modals and the filter sheet carry
// data-accent-part; progress bars all read two variables. Empty when every part
// follows the app, so nothing is overridden.
export const accentPartsCss = (settings, dark) => {
  const css = []
  for (const part of ['modals', 'filter']) {
    const id = settings?.[ACCENT_PARTS.find((item) => item.id === part).setting]
    if (isAccentId(id)) css.push(block(`[data-accent-part="${part}"]`, accentScopeVars(id, dark)))
  }
  const progress = settings?.progressAccent
  if (isAccentId(progress)) {
    const vars = accentScopeVars(progress, dark)
    const solid = accentSolid(progress, dark)
    // Repeated so it outranks the Black & White rules in main.css.
    const root = 'html' + '[data-progress-accent]'.repeat(4)
    css.push(block(root, {
      '--color-book-progress': vars['--color-book-progress'],
      '--color-progress-fill': solid,
      '--color-progress-ink': vars['--color-progress-ink'],
    }))
    // On a book page white would vanish in the light theme, so there Black &
    // White fills in ink. A book with a colour of its own keeps it.
    const inkFill = progress === 'mono' && !dark
    css.push(block(`${root} .book-detail-page:not(.own-accent)`, {
      '--detail-progress-fill': inkFill ? solid : vars['--color-book-progress'],
      '--color-progress-ink': inkFill ? '#ffffff' : vars['--color-progress-ink'],
    }))
  }
  return css.join('\n')
}
