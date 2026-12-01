// Anonymous daily check-in for App stats (see composables/useAppActivity.js):
// once a day when the app opens or comes back to the front, and again when
// someone signs in. Runs after the app has painted and never blocks anything.
import { getSupabase } from '~/composables/useAccount'
import { recordAppActivity } from '~/composables/useAppActivity'

export default defineNuxtPlugin((nuxtApp) => {
  const appVersion = String(useRuntimeConfig().public.appVersion || '')
  const checkIn = (force = false) => { void recordAppActivity({ appVersion, force }) }

  nuxtApp.hook('app:mounted', () => {
    // A few seconds in: start-up work (library, covers, narration) goes first.
    setTimeout(() => checkIn(), 4000)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') checkIn()
    })
    getSupabase().then((supabase) => {
      supabase?.auth.onAuthStateChange((event) => {
        // The once-a-day gate is per person, so a sign-in is its own check-in.
        if (event === 'SIGNED_IN') checkIn()
      })
    }).catch(() => {})
  })
})
