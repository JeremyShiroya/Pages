// How the app is used, for Settings → Developer → App stats: which screens are
// opened, for how long, what is tapped there, and what goes wrong.
//
// What it never holds: book titles, authors, search words, notes, file names
// or addresses. A screen is recorded by its route pattern ("/book/:id"), a tap
// by the control's class name in the source, and error text is scrubbed.
//
// Everything is counted on the device first, as totals per screen per day, and
// sent as those totals. Sending the same day again replaces the totals with
// the newer, larger ones, so a retry can never count anything twice.
// The switch in Settings → Privacy Policy turns all of it off.
import { getSupabase, isAccountConfigured } from '~/composables/useAccount'
import { appCountsHere, DEVICE_ID_KEY, resolveDeviceId, utcDay } from '~/composables/useAppActivity'
import { readAppEndings, readAppInfo } from '~/composables/useAppInfo'
import { isNativeCapacitorPlatform } from '~/composables/useNativePlatform'

export const USAGE_KEY = 'bookish:usage:v1'
const KEEP_DAYS = 14
const MAX_CRASHES = 20
const MAX_ACTIONS_PER_PAGE = 60
// A screen left open and untouched stops counting after this long. The
// reader is exempt: pages there are read, not tapped.
const IDLE_MS = 3 * 60_000
const LONG_SCREENS = ['/reader/:id']

const emptyDay = () => ({ sessions: 0, seconds: 0, hours: {}, pages: {}, actions: {} })
const emptyPage = () => ({ opens: 0, seconds: 0, exits: 0, loadMs: 0, loads: 0 })

export function readUsage(storage = globalThis.localStorage) {
  try {
    const value = JSON.parse(storage?.getItem(USAGE_KEY) || 'null')
    if (value && typeof value === 'object') return { days: {}, crashes: [], sent: {}, live: null, checkedAt: 0, ...value }
  } catch { /* start over */ }
  return { days: {}, crashes: [], sent: {}, live: null, checkedAt: 0 }
}

function writeUsage(usage, storage = globalThis.localStorage) {
  const oldest = utcDay(new Date(Date.now() - KEEP_DAYS * 86400000))
  for (const day of Object.keys(usage.days)) if (day < oldest) { delete usage.days[day]; delete usage.sent[day] }
  usage.crashes = usage.crashes.slice(-MAX_CRASHES)
  try { storage?.setItem(USAGE_KEY, JSON.stringify(usage)) } catch { /* storage full: this stretch is lost */ }
}

export function clearUsage(storage = globalThis.localStorage) {
  try { storage?.removeItem(USAGE_KEY) } catch { /* nothing to clear */ }
}

// "/book/abc?from=x" → "/book/:id". The matched route's own pattern, so a new
// page needs no list to be kept in step.
export function routePattern(route) {
  const pattern = route?.matched?.at?.(-1)?.path
  if (!pattern) return '/unknown'
  const clean = pattern.replace(/\(.*?\)[*+?]*/g, '').replace(/\/+$/, '')
  return (clean || '/').slice(0, 80)
}

// The name a control has in the source code. Its visible text and label are
// never read, because those can contain a book's title.
export function actionName(target) {
  const control = target?.closest?.('button, a, [role="button"], input, select, summary')
  if (!control) return null
  const generic = /^(active|selected|open|disabled|primary|secondary|is-|has-|router-link|ri-|v-|nuxt)/
  const ownClass = (element) => [...(element?.classList || [])].find((name) => !generic.test(name) && /^[a-z][\w-]{1,38}$/i.test(name))
  const own = ownClass(control)
  const kind = control.tagName === 'INPUT' ? (control.type || 'input') : control.tagName.toLowerCase()
  if (own) return own
  const icon = [...(control.querySelector?.('i[class*="ri-"]')?.classList || [])].find((name) => name.startsWith('ri-'))
  if (icon) return icon.slice(0, 40)
  let parent = control.parentElement
  for (let depth = 0; parent && depth < 4; depth += 1, parent = parent.parentElement) {
    const near = ownClass(parent)
    if (near) return `${near} ${kind}`.slice(0, 48)
  }
  return kind
}

// Error text can quote what the app was working on. Anything quoted, any
// address, path, email or long id goes; the wording that says what broke stays.
export function scrubErrorText(value, limit = 300) {
  return String(value ?? '')
    .replace(/data:[^\s"')]+/gi, '<data>')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '<email>')
    .replace(/\b(?:https?|capacitor|content|file|blob):\/*[^\s"')]+/gi, (url) => {
      // Keep the script's file name and line: that is what locates a bug.
      const script = url.match(/([\w.-]+\.m?js)(?:\?[^\s:]*)?((?::\d+){0,2})/)
      return script ? `${script[1]}${script[2]}` : '<address>'
    })
    // Quoted words can be a title. Only the property name in JavaScript's own
    // "(reading 'x')" wording is kept, because that one comes from the code.
    .replace(/(\((?:reading|setting) )?(?<!\w)(["“‘'`])[^"”’'`\n]*["”’'`]/g, (match, wording) => (wording ? match : '<text>'))
    .replace(/(?:\/storage|\/data|\/sdcard|[A-Z]:\\)[^\s"')]*/g, '<path>')
    .replace(/\b[0-9a-f]{8}-[0-9a-f-]{20,}\b/gi, '<id>')
    .replace(/\b[\w-]{32,}\b/g, '<id>')
    .slice(0, limit)
}

// Failures that are the network's or the browser's doing, not the app's.
const NOT_A_FAULT = /AbortError|The operation was aborted|ResizeObserver loop|Failed to fetch|NetworkError|Load failed|net::ERR|play\(\) request was interrupted|NotAllowedError/i

const uuid = () => {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
  const hex = [...globalThis.crypto.getRandomValues(new Uint8Array(16))]
  hex[6] = (hex[6] & 0x0f) | 0x40
  hex[8] = (hex[8] & 0x3f) | 0x80
  const text = hex.map((byte) => byte.toString(16).padStart(2, '0')).join('')
  return [text.slice(0, 8), text.slice(8, 12), text.slice(12, 16), text.slice(16, 20), text.slice(20)].join('-')
}

export function createUsageTracker({ storage = globalThis.localStorage, now = () => Date.now(), appVersion = '' } = {}) {
  let current = null // { page, since, lastTouch }
  let visible = false
  const recentErrors = new Map()

  const change = (update) => {
    const usage = readUsage(storage)
    update(usage)
    writeUsage(usage, storage)
  }
  const dayOf = (usage) => (usage.days[utcDay(new Date(now()))] ||= emptyDay())
  const pageOf = (day, page) => (day.pages[page] ||= emptyPage())

  // Adds the time since the last settle to the screen in front.
  const settle = (usage) => {
    if (!current || !visible) return
    const at = now()
    const until = LONG_SCREENS.includes(current.page) ? at : Math.min(at, current.lastTouch + IDLE_MS)
    // A suspended phone can wake with hours on the clock.
    const seconds = Math.min(3600, Math.max(0, (until - current.since) / 1000))
    current.since = at
    if (!seconds) return
    const day = dayOf(usage)
    day.seconds += seconds
    pageOf(day, current.page).seconds += seconds
    const hour = new Date(at).getHours()
    day.hours[hour] = (day.hours[hour] || 0) + seconds
  }

  return {
    show() {
      if (visible) return
      visible = true
      const at = now()
      change((usage) => {
        // Coming back within half an hour is the same visit.
        if (!usage.hiddenAt || at - usage.hiddenAt > 30 * 60_000) dayOf(usage).sessions += 1
        if (current) {
          current.since = at
          current.lastTouch = at
          usage.live = { page: current.page, at }
        }
      })
    },
    hide() {
      if (!visible) return
      change((usage) => {
        settle(usage)
        if (current) pageOf(dayOf(usage), current.page).exits += 1
        usage.live = null
        usage.hiddenAt = now()
      })
      visible = false
    },
    open(page, loadMs = 0) {
      if (current?.page === page) return
      change((usage) => {
        settle(usage)
        const at = now()
        current = { page, since: at, lastTouch: at }
        const row = pageOf(dayOf(usage), page)
        row.opens += 1
        if (loadMs > 0 && loadMs < 60_000) {
          row.loadMs += Math.round(loadMs)
          row.loads += 1
        }
        if (visible) usage.live = { page, at }
      })
    },
    touch() {
      if (!current) return
      const at = now()
      // Time before an idle stretch counts up to the cap; the stretch does not.
      if (at - current.lastTouch > IDLE_MS && !LONG_SCREENS.includes(current.page)) change(settle)
      current.lastTouch = at
    },
    action(name) {
      if (!name || !current) return
      change((usage) => {
        const actions = (dayOf(usage).actions[current.page] ||= {})
        if (!(name in actions) && Object.keys(actions).length >= MAX_ACTIONS_PER_PAGE) return
        actions[name] = (actions[name] || 0) + 1
      })
    },
    beat() {
      if (!current || !visible) return
      change((usage) => {
        settle(usage)
        usage.live = { page: current.page, at: now() }
      })
    },
    // Runs before anything else writes: a leftover `live` means the last run
    // was cut off while a screen was in front.
    takeInterruptedRun() {
      const { live } = readUsage(storage)
      if (live) change((usage) => { usage.live = null })
      return live
    },
    crash(kind, { message = '', stack = '', page = current?.page, at = now() } = {}) {
      const text = scrubErrorText(message)
      if (kind === 'error' && NOT_A_FAULT.test(`${message}`)) return false
      const key = `${kind}|${page}|${text}`
      // One faulty loop must not fill the report with copies of itself.
      if (at - (recentErrors.get(key) || -Infinity) < 60_000) return false
      recentErrors.set(key, at)
      change((usage) => {
        usage.crashes.push({
          id: uuid(), kind, page: page || '/unknown', message: text, stack: scrubErrorText(stack, 1500),
          at: new Date(at).toISOString(), version: appVersion,
        })
      })
      return true
    },
    current: () => current?.page || null,
  }
}

// What one day looks like on the wire: whole numbers, nothing nested deeper
// than the server expects.
export function dayPayload(day, row) {
  return {
    day,
    sessions: row.sessions,
    seconds: Math.round(row.seconds),
    hours: Array.from({ length: 24 }, (_, hour) => Math.round(row.hours[hour] || 0)),
    pages: Object.entries(row.pages).map(([page, value]) => ({
      page, opens: value.opens, seconds: Math.round(value.seconds), exits: value.exits, load_ms: value.loadMs, loads: value.loads,
    })),
    actions: Object.entries(row.actions).flatMap(([page, names]) => Object.entries(names).map(([action, count]) => ({ page, action, count }))),
  }
}

// Which totals the server already has, as a short fingerprint per day.
const fingerprint = (payload) => {
  let hash = 5381
  for (const char of JSON.stringify(payload)) hash = ((hash * 33) ^ char.charCodeAt(0)) >>> 0
  return hash
}

let sending = null
export async function flushUsage({ appVersion = '' } = {}) {
  if (!import.meta.client || !isAccountConfigured() || !appCountsHere()) return false
  if (sending) return sending
  sending = (async () => {
    try {
      const usage = readUsage()
      const days = Object.entries(usage.days).map(([day, row]) => dayPayload(day, row))
        .filter((payload) => usage.sent[payload.day] !== fingerprint(payload))
      const crashes = usage.crashes
      if (!days.length && !crashes.length) return true
      const [{ id, previous }, info, supabase] = await Promise.all([resolveDeviceId(), readAppInfo(), getSupabase()])
      if (!id || !supabase) return false
      if (previous) {
        // The daily check-in has to hand the old id over first; put it back.
        localStorage.setItem(DEVICE_ID_KEY, previous)
        return false
      }
      const { error } = await supabase.rpc('record_app_usage', {
        p_device: id,
        p_payload: {
          version: String(appVersion).slice(0, 32),
          platform: isNativeCapacitorPlatform() ? 'android' : 'web',
          os: info?.os || null,
          model: info?.model || null,
          days,
          crashes,
        },
      })
      if (error) return false
      const latest = readUsage()
      for (const payload of days) latest.sent[payload.day] = fingerprint(payload)
      const done = new Set(crashes.map((crash) => crash.id))
      latest.crashes = latest.crashes.filter((crash) => !done.has(crash.id))
      writeUsage(latest)
      return true
    } catch {
      return false // offline: the totals are still here for next time
    } finally {
      sending = null
    }
  })()
  return sending
}

// How earlier runs ended, once per start. Android knows about crashes and
// freezes; a run cut off with a screen in front fills in which screen it was.
export async function reportEarlierEndings(tracker) {
  const interrupted = tracker.takeInterruptedRun()
  const usage = readUsage()
  const since = usage.checkedAt || Date.now()
  usage.checkedAt = Date.now()
  writeUsage(usage)
  const endings = await readAppEndings(since)
  if (!endings) return
  const pageAt = (at) => (interrupted && Math.abs(at - interrupted.at) < 2 * 60_000 ? interrupted.page : '/unknown')
  if (endings.stack) tracker.crash('native-crash', { message: endings.stack.split('\n')[0], stack: endings.stack, at: endings.stackAt, page: pageAt(endings.stackAt) })
  for (const exit of endings.exits || []) {
    // The saved stack already covers this one, in more detail.
    if (endings.stack && exit.kind === 'native-crash' && Math.abs(exit.at - endings.stackAt) < 10_000) continue
    const page = pageAt(exit.at)
    // Android clears background apps for memory all the time; only one that
    // was in front of the user is a fault.
    if (exit.kind === 'out-of-memory' && page === '/unknown') continue
    tracker.crash(exit.kind, { message: exit.detail || exit.kind, at: exit.at, page })
  }
}
