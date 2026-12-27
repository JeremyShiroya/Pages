// Turns the app_insights answer into what the App stats page shows.

const pad = (value) => String(value).padStart(2, '0')
export const dayKey = (year, month, day) => `${year}-${pad(month + 1)}-${pad(day)}`

// First and last day of a month. The server counts days in UTC.
export function monthSpan(year, month) {
  return { from: dayKey(year, month, 1), to: dayKey(year, month, new Date(Date.UTC(year, month + 1, 0)).getUTCDate()) }
}

export const CALENDAR_MEASURES = [
  { id: 'devices', label: 'Devices' },
  { id: 'sessions', label: 'Visits' },
  { id: 'seconds', label: 'Time' },
  { id: 'crashes', label: 'Crashes' },
]

const keyBefore = (key) => new Date(Date.parse(`${key}T00:00:00Z`) - 86400000).toISOString().slice(0, 10)

// The month as weeks of cells. Each day carries its value, the change from the
// day before, and how full its square should be.
export function calendarCells({ year, month, daily = [], measure = 'devices', today }) {
  const byDay = new Map(daily.map((row) => [row.day, row]))
  const valueOn = (key) => Number(byDay.get(key)?.[measure]) || 0
  const { from, to } = monthSpan(year, month)
  const inMonth = daily.filter((row) => row.day >= from && row.day <= to)
  const peak = Math.max(1, ...inMonth.map((row) => Number(row[measure]) || 0))
  const lead = new Date(Date.UTC(year, month, 1)).getUTCDay()
  const count = Number(to.slice(-2))
  const cells = Array.from({ length: lead }, (_, index) => ({ key: `lead-${index}`, blank: true }))
  for (let day = 1; day <= count; day += 1) {
    const key = dayKey(year, month, day)
    const value = valueOn(key)
    cells.push({
      key,
      day,
      value,
      // Today is still filling up, so it is not called a drop.
      change: key > today || key === today ? null : value - valueOn(keyBefore(key)),
      level: value ? Math.round(18 + (value / peak) * 82) : 0,
      future: key > today,
      isToday: key === today,
    })
  }
  return cells
}

// "+25%" against the stretch before; null when there is nothing to compare.
export function changeFrom(now, before) {
  const current = Number(now) || 0
  const previous = Number(before) || 0
  if (!previous) return current ? { direction: 'up', text: 'New' } : null
  const percent = Math.round((current / previous - 1) * 100)
  if (!percent) return { direction: 'level', text: 'No change' }
  return { direction: percent > 0 ? 'up' : 'down', text: `${percent > 0 ? '+' : '−'}${Math.abs(percent) > 999 ? '999' : Math.abs(percent)}%` }
}

const PAGE_NAMES = {
  '/': 'Home',
  '/books': 'Books',
  '/book/:id': 'Book page',
  '/reader/:id': 'Reader',
  '/analytics': 'Your analytics',
  '/analytics/:id': 'Book analytics',
  '/add': 'Add a book',
  '/edit/:id': 'Edit a book',
  '/search/:id': 'Search inside a book',
  '/serie/:id': 'A series',
  '/series': 'Series',
  '/playlist/:id': 'A playlist',
  '/author/:id': 'An author',
  '/highlights/:id': 'Highlights',
  '/notes/:id': 'Notes',
  '/suggestion/:id': 'Series suggestion',
  '/listen-settings/:id': 'Listen settings',
  '/review-documents': 'Review files',
  '/editprofilepage': 'Edit profile',
  '/streak': 'Streak calendar',
  '/welcome': 'Welcome',
  '/settings': 'Settings',
  '/settings/accents': 'Settings: Theme, advanced',
  '/unknown': 'Unknown screen',
}

export function pageName(pattern) {
  if (PAGE_NAMES[pattern]) return PAGE_NAMES[pattern]
  const words = (text) => text.replace(/[-_]/g, ' ').replace(/^./, (letter) => letter.toUpperCase())
  const parts = String(pattern || '').split('/').filter((part) => part && !part.startsWith(':'))
  if (parts[0] === 'settings') return `Settings: ${parts.slice(1).map(words).join(', ')}`
  return parts.map(words).join(', ') || 'Unknown screen'
}

export const PAGE_SORTS = [
  { id: 'opens', label: 'Most opened' },
  { id: 'fewest', label: 'Least opened' },
  { id: 'seconds', label: 'Most time' },
  { id: 'average', label: 'Longest visits' },
  { id: 'crashes', label: 'Most crashes' },
  { id: 'load_ms', label: 'Slowest to open' },
]

export function rankPages(pages = [], sort = 'opens') {
  const rows = pages.map((page) => ({
    ...page,
    opens: Number(page.opens) || 0,
    seconds: Number(page.seconds) || 0,
    crashes: Number(page.crashes) || 0,
    load_ms: Number(page.load_ms) || 0,
    name: pageName(page.page),
    average: Number(page.opens) ? Number(page.seconds) / Number(page.opens) : 0,
  }))
  const by = sort === 'fewest' ? (a, b) => a.opens - b.opens : (a, b) => b[sort] - a[sort]
  return rows
    // A screen with no crashes has no place in a list of crashing ones.
    .filter((row) => (sort === 'crashes' ? row.crashes > 0 : sort === 'load_ms' ? row.load_ms > 0 : true))
    .sort((a, b) => by(a, b) || a.name.localeCompare(b.name))
}

// The device list: this phone first, then the owner's, then the rest. A phone
// of the same model as one of the owner's is pointed out, because a test build
// is a device of its own and may never have been signed in.
export function deviceRows(devices = [], thisDevice = '') {
  const ownModels = new Set(devices.filter((device) => device.mine && device.model).map((device) => device.model))
  return devices.map((device) => ({
    ...device,
    here: Boolean(thisDevice) && device.device_id === thisDevice,
    name: device.model || (device.platform === 'web' ? 'Website' : 'Android phone'),
    code: String(device.device_id).slice(0, 4).toUpperCase(),
    maybeMine: !device.mine && ownModels.has(device.model),
  })).sort((a, b) => (b.here - a.here) || (b.mine - a.mine) || (b.maybeMine - a.maybeMine)
    || String(b.last_day).localeCompare(String(a.last_day)) || b.days - a.days)
}

export const CRASH_KINDS = {
  'error': 'Error',
  'page-crash': 'Screen failed to open',
  'native-crash': 'App closed',
  'frozen': 'App froze',
  'out-of-memory': 'Ran out of memory',
}

// "book-card" → "Book card"; "ri-heart-line" → "Heart icon"
export function actionLabel(action) {
  const icon = /^ri-(.+?)(?:-(?:line|fill))?$/.exec(action)
  const text = (icon ? `${icon[1]} icon` : String(action)).replace(/[-_]+/g, ' ').trim()
  return text.replace(/^./, (letter) => letter.toUpperCase())
}
