import { App } from '@capacitor/app'
import {
  requestSeriesRealign,
  startBackgroundScheduler,
  wakeBackgroundScheduler,
} from '~/composables/useBackgroundScheduler'
import { useLibraryBackfill, unmarkFalseStandalones } from '~/composables/useMetadataBackfill'
import {
  dueSeriesRechecks,
  realignSeriesGaps,
  recheckBookSeries,
  rememberPublicConfig,
  runSeriesSuggestionSweep,
} from '~/composables/useSeriesSuggestions'
import { usePagesSettings } from '~/composables/usePagesSettings'
import { useBooks } from '~/composables/useBooks'

// Starts the background scheduler (composables/useBackgroundScheduler.js),
// which runs the automatic book-details fill (metadataAutoFill), the series
// suggestion sweep and the series realign as one loop.
export default defineNuxtPlugin((nuxtApp) => {
  nuxtApp.hook('app:mounted', () => {
    nuxtApp.runWithContext(async () => {
      const { settings } = usePagesSettings()
      const { books, seriesList, updateBook, initialized, fetchAllData } = useBooks()
      const { state: backfill } = useLibraryBackfill()
      // The series AI fallback reads its key from runtime config, which is
      // only reachable from a Nuxt context like this one.
      rememberPublicConfig()

      if (!initialized.value) {
        try {
          await fetchAllData()
        } catch {}
      }

      const REALIGN_KEY = 'bookish:migration:v3-series-status'
      if (typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function' && !localStorage.getItem(REALIGN_KEY)) {
        try {
          const list = books.value || []
          if (list.length > 0) {
            if (settings.value.metadataAutoFill && settings.value.seriesSuggestions) {
              await unmarkFalseStandalones(list, updateBook)
              // Network discovery belongs to the background worker. Waiting
              // for a whole series crawl here delays all metadata at startup.
            }
            localStorage.setItem?.(REALIGN_KEY, 'true')
          }
        } catch {}
      }

      startBackgroundScheduler({
        getBooks: () => books.value,
        updateBook,
        isBackfillRunning: () => backfill.running,
        isFillEnabled: () => settings.value.metadataAutoFill === true,
        isSeriesEnabled: () => settings.value.seriesSuggestions === true,
        isOnline: () => typeof navigator === 'undefined' || navigator.onLine !== false,
        runSeriesSweep: ({ maxActions } = {}) => nuxtApp.runWithContext(
          () => runSeriesSuggestionSweep({ seriesList, settings, maxActions }),
        ),
        realignGaps: () => nuxtApp.runWithContext(
          () => realignSeriesGaps({ books: books.value || [], seriesList: seriesList?.value || [], updateBook }),
        ),
        recheckSeries: (limit) => nuxtApp.runWithContext(async () => {
          const due = dueSeriesRechecks(books.value || [])
          let checked = 0
          for (const book of due.slice(0, limit)) {
            try {
              await recheckBookSeries(book, { updateBook })
              checked += 1
            } catch {
              // Source down: left unstamped, so it is asked again later.
            }
          }
          // Only "more to do" when this batch got through.
          return { checked, remaining: checked ? due.length - checked : 0 }
        }),
      })

      // Link owned books into series gaps on the first quiet cycle, and again
      // when the app returns to the foreground (at most every 15 minutes).
      let lastResumeRealign = Date.now()
      const RESUME_COOLDOWN_MS = 1000 * 60 * 15
      requestSeriesRealign()

      const handleAppResume = () => {
        const now = Date.now()
        if (now - lastResumeRealign >= RESUME_COOLDOWN_MS) {
          lastResumeRealign = now
          requestSeriesRealign()
          return
        }
        wakeBackgroundScheduler()
      }

      if (typeof App !== 'undefined' && typeof App.addListener === 'function') {
        try {
          App.addListener('appStateChange', ({ isActive }) => {
            if (isActive) handleAppResume()
          })
        } catch {}
      }

      if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') handleAppResume()
        })
      }

      if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        window.addEventListener('online', () => {
          wakeBackgroundScheduler()
        })
      }
    })
  })
})
