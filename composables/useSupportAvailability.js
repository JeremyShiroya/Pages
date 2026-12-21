// Whether Settings shows "Support the Project".
//
// It stays hidden until the Paystack business is approved. The switch is
// support.json at the root of the public GitHub repo (SUPPORT_CONFIG.statusUrl):
// set "supportEnabled": true and push, and every phone shows it on its next
// check, without a new release. The last answer is kept on the device, so the
// row appears at once on later visits and offline.
import { ref } from 'vue'
import { SUPPORT_CONFIG } from '~/utils/supportConfig'

const CACHE_KEY = 'bookish:support-enabled'
const CHECK_INTERVAL_MS = 1000 * 60 * 30

const readCached = () => {
  if (typeof localStorage === 'undefined') return false
  try {
    return localStorage.getItem(CACHE_KEY) === 'true'
  } catch {
    return false
  }
}

const supportEnabled = ref(readCached())
let lastCheck = 0
let inFlight = null

export const parseSupportStatus = (data) => data?.supportEnabled === true

export async function refreshSupportAvailability({ force = false } = {}) {
  if (!SUPPORT_CONFIG.statusUrl || typeof fetch === 'undefined') return supportEnabled.value
  if (inFlight) return inFlight
  if (!force && Date.now() - lastCheck < CHECK_INTERVAL_MS) return supportEnabled.value
  inFlight = (async () => {
    try {
      const response = await fetch(`${SUPPORT_CONFIG.statusUrl}?t=${Date.now()}`, { cache: 'no-store' })
      if (!response.ok) return supportEnabled.value
      const enabled = parseSupportStatus(await response.json())
      supportEnabled.value = enabled
      lastCheck = Date.now()
      try { localStorage.setItem(CACHE_KEY, String(enabled)) } catch {}
    } catch {
      // Offline or GitHub unreachable: keep the last known answer.
    } finally {
      inFlight = null
    }
    return supportEnabled.value
  })()
  return inFlight
}

export function useSupportAvailability() {
  refreshSupportAvailability()
  return { supportEnabled, refreshSupportAvailability }
}
