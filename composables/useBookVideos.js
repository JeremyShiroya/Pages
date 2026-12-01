// YouTube videos about a book, for the book page's Videos section.
//
// Found and ranked by server/utils/youtubeVideos.ts: the native app runs it on
// the device (its fetch goes through CapacitorHttp, so youtube.com is
// reachable); the web app asks the server. Results are kept on the device per
// book so the section paints at once on later visits and the search runs at
// most every two weeks (a day when nothing was found).
import { ref, watch } from 'vue'
import { useApiEndpoint } from '~/composables/useApiEndpoint'
import { isNativeCapacitorPlatform } from '~/composables/useNativePlatform'

const CACHE_PREFIX = 'bookish:book-videos:v2:'
const FOUND_TTL_MS = 1000 * 60 * 60 * 24 * 14
const EMPTY_TTL_MS = 1000 * 60 * 60 * 24
const SEARCH_DELAY_MS = 1800

export const videoCacheKey = (title, author) => `${CACHE_PREFIX}${String(title || '').toLowerCase().trim()}|${String(author || '').toLowerCase().trim()}`

const readCache = (key) => {
  if (typeof localStorage === 'undefined') return null
  try {
    return JSON.parse(localStorage.getItem(key) || 'null')
  } catch {
    return null
  }
}

const writeCache = (key, videos) => {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), videos }))
  } catch {}
}

const inFlight = new Map()

export async function fetchBookVideos(title, author, { apiUrl, apiBaseUrl } = {}) {
  if (!title) return []
  const native = isNativeCapacitorPlatform()
  if (native && !apiBaseUrl) {
    const { searchBookVideos } = await import('~/server/utils/youtubeVideos')
    return searchBookVideos(title, author)
  }
  const query = new URLSearchParams({ title })
  if (author) query.set('author', author)
  try {
    const response = await fetch(apiUrl(`/api/books/videos?${query.toString()}`))
    if (!response.ok) throw new Error(`Video search failed with ${response.status}`)
    const data = await response.json()
    return Array.isArray(data?.videos) ? data.videos : []
  } catch (error) {
    if (native) {
      const { searchBookVideos } = await import('~/server/utils/youtubeVideos')
      return searchBookVideos(title, author)
    }
    throw error
  }
}

// Reactive videos for the book a page shows. `source` is a ref/getter of
// { title, author } (null for none).
export function useBookVideos(source) {
  const videos = ref([])
  const loading = ref(false)
  const { apiUrl, apiBaseUrl } = useApiEndpoint()

  // Keyed on title + author: the book object is rebuilt on every save
  // (reading progress, metadata), which must not restart the search.
  const sourceKey = () => (source.value?.title ? videoCacheKey(source.value.title, source.value.author) : '')
  watch(sourceKey, async (key) => {
    const book = source.value
    const title = book?.title
    if (!key || !import.meta.client) { videos.value = []; return }
    const cached = readCache(key)
    if (cached) videos.value = Array.isArray(cached.videos) ? cached.videos : []
    else videos.value = []
    const ttl = cached?.videos?.length ? FOUND_TTL_MS : EMPTY_TTL_MS
    if (cached && Date.now() - (cached.savedAt || 0) < ttl) return
    if (navigator.onLine === false) return

    // After the page's own lookups (the series, the author's books): the
    // video search is the least important thing on the page.
    await new Promise((resolve) => setTimeout(resolve, SEARCH_DELAY_MS))
    if (sourceKey() !== key) return

    loading.value = true
    try {
      if (!inFlight.has(key)) {
        inFlight.set(key, fetchBookVideos(title, book.author, { apiUrl, apiBaseUrl }).finally(() => inFlight.delete(key)))
      }
      const found = await inFlight.get(key)
      writeCache(key, found)
      // Still the same book?
      if (sourceKey() === key) videos.value = found
    } catch (error) {
      console.warn('[book videos] Search failed:', error)
    } finally {
      loading.value = false
    }
  }, { immediate: true })

  return { videos, loading }
}
