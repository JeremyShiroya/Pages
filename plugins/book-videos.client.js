// Fills the Videos section of every book page ahead of time (see
// prefetchLibraryVideos in composables/useBookVideos.js), so opening a book
// shows its videos at once. Starts well after start-up, again when the app
// comes back (at most every 20 minutes), and steps aside while a book is open
// in the reader so reading and Listen never compete with it.
import { prefetchLibraryVideos } from '~/composables/useBookVideos'
import { useApiEndpoint } from '~/composables/useApiEndpoint'
import { useBooks } from '~/composables/useBooks'
import { onMeteredConnection } from '~/composables/useCloudBackup'

const START_DELAY_MS = 15000
const RESUME_COOLDOWN_MS = 20 * 60 * 1000

export default defineNuxtPlugin((nuxtApp) => {
  nuxtApp.hook('app:mounted', () => {
    const router = useRouter()
    const { apiUrl, apiBaseUrl } = useApiEndpoint()
    const { books } = useBooks()
    let lastRun = 0

    const canRun = () => document.visibilityState !== 'hidden'
      && navigator.onLine !== false
      && !onMeteredConnection()
      && !String(router.currentRoute.value?.path || '').startsWith('/reader')

    const run = () => {
      if (!canRun()) return
      lastRun = Date.now()
      void prefetchLibraryVideos({ getBooks: () => books.value, apiUrl, apiBaseUrl, canRun })
    }

    setTimeout(run, START_DELAY_MS)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && Date.now() - lastRun > RESUME_COOLDOWN_MS) {
        setTimeout(run, START_DELAY_MS)
      }
    })
  })
})
