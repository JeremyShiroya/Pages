// Anonymous daily check-in, behind Settings → Developer → App stats.
//
// The first time Pages runs it makes a random device id and keeps it on the
// phone. Once a day the app is opened (and again the moment someone signs in),
// it records that id, the app version and the platform through the
// `record_app_activity` function; the database adds the day and, if someone is
// signed in, their account id. Nothing about the person or their library is
// sent. `app_stats` turns those rows into totals: devices and signed-in users
// active in the last 30, 14, 7 and 3 days and this calendar month.
import { getSupabase, isAccountConfigured } from '~/composables/useAccount'
import { isNativeCapacitorPlatform } from '~/composables/useNativePlatform'

export const DEVICE_ID_KEY = 'bookish:device-id'
export const LAST_CHECK_IN_KEY = 'bookish:activity-check-in'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

const randomUuid = () => {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
  const bytes = new Uint8Array(16)
  globalThis.crypto.getRandomValues(bytes)
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export function deviceId(storage = globalThis.localStorage) {
  try {
    const stored = storage?.getItem(DEVICE_ID_KEY)
    if (stored && UUID.test(stored)) return stored
    const id = randomUuid()
    storage?.setItem(DEVICE_ID_KEY, id)
    return id
  } catch {
    return null
  }
}

// A random id lives in app storage, so "Clear data" or Reset used to make the
// same phone count as a new device. On Android the id is instead derived from
// the app-scoped ANDROID_ID, which survives both. Only a salted SHA-256 of it
// is used, shaped as a UUID; the raw value never leaves the phone.
export async function stableIdFromKey(key) {
  const text = String(key || '').trim()
  if (!text || !globalThis.crypto?.subtle) return null
  const digest = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(`pages-device:${text}`)))
  const bytes = digest.slice(0, 16)
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

const nativeInstallKey = async () => {
  if (!isNativeCapacitorPlatform()) return null
  try {
    const { registerPlugin } = await import('@capacitor/core')
    const result = await registerPlugin('AppReset').installKey()
    return result?.key || null
  } catch {
    // An APK from before installKey existed: keep the stored random id.
    return null
  }
}

// Resolves this device's id and, the first time a stable id replaces an older
// random one, returns that old id too so the server can fold its history in.
export async function resolveDeviceId(storage = globalThis.localStorage, readKey = nativeInstallKey) {
  const stable = await stableIdFromKey(await readKey()).catch(() => null)
  if (!stable) return { id: deviceId(storage), previous: null }
  let previous = null
  try {
    const stored = storage?.getItem(DEVICE_ID_KEY)
    if (stored && UUID.test(stored) && stored !== stable) previous = stored
    storage?.setItem(DEVICE_ID_KEY, stable)
  } catch { /* the stable id needs no storage */ }
  return { id: stable, previous }
}

// The server counts days in UTC, so the once-a-day gate does too.
export const utcDay = (date = new Date()) => date.toISOString().slice(0, 10)

// "Already checked in today as this person": signed out and signed in are
// separate check-ins, so a sign-in later in the day is still counted.
export const checkInKey = (day, userId) => `${day}|${userId || ''}`

// Builds of the app running on a developer's computer would inflate the
// numbers; the phone app and the real website count.
export const appCountsHere = () => {
  if (isNativeCapacitorPlatform()) return true
  const host = globalThis.location?.hostname || ''
  return !!host && !/^(localhost|127\.|\[::1\]|0\.0\.0\.0|.*\.local$|.*\.localhost$)/i.test(host)
}

let inflight = null

export async function recordAppActivity({ appVersion = '', force = false } = {}) {
  if (!import.meta.client || !isAccountConfigured() || !appCountsHere()) return false
  if (inflight) return inflight
  inflight = (async () => {
    try {
      const { id, previous } = await resolveDeviceId()
      if (!id) return false
      const supabase = await getSupabase()
      if (!supabase) return false
      const { data } = await supabase.auth.getSession().catch(() => ({ data: null }))
      const key = checkInKey(utcDay(), data?.session?.user?.id)
      if (!force && !previous && localStorage.getItem(LAST_CHECK_IN_KEY) === key) return false
      const params = {
        p_device: id,
        p_version: String(appVersion || '').slice(0, 32) || null,
        p_platform: isNativeCapacitorPlatform() ? 'android' : 'web',
      }
      if (previous) params.p_previous = previous
      const { error } = await supabase.rpc('record_app_activity', params)
      if (error && previous) {
        // Server not migrated yet: keep the old id so the merge is retried.
        try { localStorage.setItem(DEVICE_ID_KEY, previous) } catch { /* ignore */ }
      }
      if (error) return false
      try { localStorage.setItem(LAST_CHECK_IN_KEY, key) } catch { /* retried next open */ }
      return true
    } catch {
      // Offline or the server is unreachable: try again next time the app opens.
      return false
    } finally {
      inflight = null
    }
  })()
  return inflight
}

// Only the app owner's account may read the totals (app_admins, checked in the
// database). Anyone else gets a plain explanation instead of an error code.
async function readAsOwner(call) {
  if (!isAccountConfigured()) throw new Error('App stats need the Pages server, which this build is not set up with.')
  const supabase = await getSupabase()
  if (!supabase) throw new Error('App stats are not available in this build.')
  const { data: { session } = {} } = await supabase.auth.getSession()
  if (!session) throw new Error('Sign in with the app owner’s Google account (Settings → Storage → Backup) to see app stats.')
  const { data, error } = await call(supabase)
  if (error) {
    if (error.code === '42501' || /owner|permission/i.test(error.message || '')) {
      throw new Error('App stats are only available to the app owner’s account.')
    }
    throw Object.assign(new Error(error.message || 'Could not load app stats.'), { code: error.code })
  }
  return data
}

export const fetchAppStats = () => readAsOwner((supabase) => supabase.rpc('app_stats'))

const readUpdated = async (call) => {
  try {
    return await readAsOwner(call)
  } catch (error) {
    if (error.code === 'PGRST202') {
      throw new Error('The database has not been updated for this page yet (supabase/migrations/20261227120000_app_own_devices.sql).')
    }
    throw error
  }
}

// Everything about one stretch of days ('YYYY-MM-DD', both included), for
// 'others' (without the owner's devices), 'mine' (only those) or 'all'.
export const fetchAppInsights = (from, to, scope = 'all') => (
  readUpdated((supabase) => supabase.rpc('app_insights', { p_from: from, p_to: to, p_scope: scope }))
)

// Every device that checked in, and whether it counts as the owner's.
export const fetchAppDevices = () => readUpdated((supabase) => supabase.rpc('app_devices'))
export const setOwnDevice = (id, mine) => (
  readUpdated((supabase) => supabase.rpc('app_set_own_device', { p_device: id, p_mine: mine }))
)
