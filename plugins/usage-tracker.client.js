// Feeds composables/useUsageTracker.js: screens, taps, time and failures.
// Everything here is passive listeners; nothing waits on the network.
import { appCountsHere } from '~/composables/useAppActivity'
import { usePagesSettings } from '~/composables/usePagesSettings'
import { actionName, clearUsage, createUsageTracker, flushUsage, reportEarlierEndings, routePattern } from '~/composables/useUsageTracker'

export default defineNuxtPlugin((nuxtApp) => {
  if (!appCountsHere()) return
  const appVersion = String(useRuntimeConfig().public.appVersion || '')
  const { settings } = usePagesSettings()
  const tracker = createUsageTracker({ appVersion })
  const router = useRouter()
  const on = () => settings.value.shareUsage !== false

  const crash = (kind, error, extra = {}) => {
    if (on()) tracker.crash(kind, { message: error?.message || error, stack: error?.stack, ...extra })
  }
  // plugins/00.app-errors.client.js reports what it catches through this hook.
  nuxtApp.hook('pages:error', ({ error, fatal }) => crash(fatal ? 'page-crash' : 'error', error))
  nuxtApp.hook('app:error', (error) => {
    if (Number(error?.statusCode) !== 404) crash('page-crash', error)
  })
  window.addEventListener('error', (event) => { if (event.error) crash('error', event.error) })

  let navigationStart = 0
  router.beforeEach(() => { navigationStart = performance.now() })
  router.afterEach((to, _from, failure) => {
    if (failure) return
    const page = routePattern(to)
    // Two frames on, the new screen has been drawn.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (on()) tracker.open(page, navigationStart ? performance.now() - navigationStart : 0)
    }))
  })

  const flush = () => { if (on()) void flushUsage({ appVersion }) }
  nuxtApp.hook('app:mounted', () => {
    if (!on()) return void clearUsage()
    void reportEarlierEndings(tracker)
    tracker.open(routePattern(router.currentRoute.value))
    if (document.visibilityState === 'visible') tracker.show()
    // After start-up work, and then while the app stays open.
    setTimeout(flush, 8000)
    setInterval(() => { if (on() && document.visibilityState === 'visible') tracker.beat() }, 30_000)
    setInterval(() => { if (document.visibilityState === 'visible') flush() }, 5 * 60_000)
  })
  document.addEventListener('visibilitychange', () => {
    if (!on()) return
    if (document.visibilityState === 'visible') tracker.show()
    else { tracker.hide(); flush() }
  })
  window.addEventListener('pagehide', () => { if (on()) tracker.hide() })
  const touch = () => tracker.touch()
  for (const type of ['pointerdown', 'scroll', 'keydown']) window.addEventListener(type, touch, { capture: true, passive: true })
  document.addEventListener('click', (event) => { if (on()) tracker.action(actionName(event.target)) }, { capture: true, passive: true })

  watch(() => settings.value.shareUsage, (value) => { if (value === false) clearUsage() })
})
