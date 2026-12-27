import { useApiEndpoint } from '~/composables/useApiEndpoint'
import { isNativeCapacitorPlatform } from '~/composables/useNativePlatform'

// Single entry point for web cover search. On the web it calls the Nuxt
// endpoint; in the native app (which has no bundled server) it runs the same
// provider pipeline on the device, dynamically imported so the web bundle
// stays lean. Returns the endpoint's shape: an array of
// { url, source, label } images.
//
// `onImages` receives the covers found so far, so the picker fills as catalogs
// answer instead of waiting for the slowest one.
async function readCoverStream(response, onImages) {
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let images = null
  const take = (line) => {
    if (!line.trim()) return
    const event = JSON.parse(line)
    if (event.type === 'images') onImages(event.images || [])
    else if (event.type === 'result') images = event.images || []
    else if (event.type === 'error') throw new Error(event.message)
  }
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() || ''
    lines.forEach(take)
  }
  take(buffer)
  if (!images) throw new Error('Cover search ended early')
  return images
}

async function fetchWebCoverImages(title, author, publisher, onImages) {
  const { apiUrl, apiBaseUrl } = useApiEndpoint()
  const native = isNativeCapacitorPlatform()

  const searchOnDevice = async () => {
    const { searchBookCovers } = await import('~/server/utils/coverSearch')
    const data = await searchBookCovers(title, author || undefined, publisher || undefined, { onImages })
    return data.images || []
  }

  if (native && !apiBaseUrl) return searchOnDevice()

  try {
    const query = new URLSearchParams({ title })
    if (author) query.append('author', author)
    if (publisher) query.append('publisher', publisher)
    if (onImages) query.append('stream', '1')

    const response = await fetch(apiUrl(`/api/books/search-covers?${query.toString()}`))
    if (!response.ok) throw new Error(`Cover search failed with ${response.status}`)
    // An older server ignores stream=1 and answers with plain JSON.
    const streamed = (response.headers.get('content-type') || '').includes('ndjson')
    if (onImages && streamed && response.body) return await readCoverStream(response, onImages)
    const data = await response.json()
    return data.images || []
  } catch (error) {
    if (native) return searchOnDevice()
    throw error
  }
}

export async function fetchCoverImageResults(title, author, publisher, { onImages } = {}) {
  let shown = []
  const relay = onImages && ((images) => {
    shown = images
    onImages(images)
  })
  const images = await fetchWebCoverImages(title, author, publisher, relay)
  if (!shown.length) return images
  // Covers already on screen keep their place; anything new follows them.
  const urls = new Set(shown.map((image) => image.url))
  return [...shown, ...images.filter((image) => !urls.has(image.url))]
}
