import { searchGoodreads, scrapeGoodreadsBook, normalizeGoodreadsImage } from './goodreadsScraper'
import { searchGoogleBooks } from './googleBooksApi'
import { searchOpenLibrary } from './openLibraryApi'
import { searchKobo, scrapeKoboBook } from './koboScraper'
import { searchHardcover } from './hardcoverApi'
import { searchAppleBooksCovers } from './appleBooksApi'
import { settleUntilEnough, timeBox } from './lookupTiming'
import { addUniqueImage, isUsefulCoverUrl } from './imageSearch'
import { matchesRequestedBook } from '../../utils/bookCoverMatch'

// Shared by the server endpoint and the on-device native search. Only catalog
// records with matching title AND author are eligible; search rank is not proof.
export type CoverImage = { url: string; source: string; label: string }

const SOURCE_LABELS: Record<string, string> = {
  goodreads: 'Goodreads',
  googleBooks: 'Google Books',
  openLibrary: 'Open Library',
  kobo: 'Kobo',
  hardcover: 'Hardcover',
  appleBooks: 'Apple Books',
}

function addCover(images: CoverImage[], seen: Set<string>, url: string | null | undefined, source: string) {
  if (!url) return
  let candidate = normalizeGoodreadsImage(url) || url
  // Open Library returns a 1px blank image for missing covers by default.
  if (candidate.includes('covers.openlibrary.org/')) {
    try {
      const parsed = new URL(candidate)
      parsed.searchParams.set('default', 'false')
      candidate = parsed.toString()
    } catch { return }
  }
  const urls: string[] = []
  addUniqueImage(urls, seen, candidate, isUsefulCoverUrl)
  if (urls.length) images.push({ url: urls[0], source, label: SOURCE_LABELS[source] })
}

function addMatching(
  images: CoverImage[], seen: Set<string>,
  wantedTitle: string, wantedAuthor: string | undefined,
  item: { title?: string | null; author?: string | null; cover?: string | null } | null,
  source: string,
) {
  if (!item || !matchesRequestedBook(wantedTitle, wantedAuthor, item.title, item.author)) return
  addCover(images, seen, item.cover, source)
}

async function matchingOpenLibraryEditions(
  works: Array<{ id: string; title: string; author: string }>,
  title: string,
  author?: string,
) {
  const work = works.find((item) =>
    /^\/works\/OL\d+W$/.test(item.id)
    && matchesRequestedBook(title, author, item.title, item.author))
  if (!work) return [] as Array<{ title: string; author: string; cover: string }>
  try {
    const response = await fetch(`https://openlibrary.org${work.id}/editions.json?limit=40`, {
      signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) return []
    const data = await response.json()
    return (Array.isArray(data.entries) ? data.entries : [])
      .filter((entry: any) => entry.title && Array.isArray(entry.covers) && entry.covers.length)
      .map((entry: any) => ({
        title: String(entry.title),
        author: work.author,
        cover: `https://covers.openlibrary.org/b/id/${Number(entry.covers[0])}-L.jpg`,
      }))
      .filter((entry: { title: string; author: string; cover: string }) =>
        matchesRequestedBook(title, author, entry.title, entry.author))
      .slice(0, 10)
  } catch {
    return []
  }
}

type CoverItem = { title?: string | null; author?: string | null; cover?: string | null } | null
type CoverSearchOptions = { onImages?: (images: CoverImage[]) => void }

// The order covers are listed in once everything has answered.
const SOURCE_ORDER = ['goodreads', 'googleBooks', 'openLibrary', 'kobo', 'hardcover', 'appleBooks']

// How long one provider may take from start to finish, and how much longer the
// slow ones get once there is already a full page of covers to choose from.
const PROVIDER_BUDGET_MS = 12_000
const PLENTY_OF_COVERS = 8
const PLENTY_GRACE_MS = 2_500

const CACHE_TTL_MS = 10 * 60_000
const CACHE_MAX = 40
const coverCache = new Map<string, { until: number; images: CoverImage[] }>()

/**
 * Covers for one book. Every provider runs its own pipeline, so a slow one
 * never holds up another's results: `onImages` receives the list each time it
 * grows (existing entries keep their place), and the promise resolves with the
 * final list in catalog order.
 */
export async function searchBookCovers(
  title: string,
  author?: string,
  _publisher?: string,
  { onImages }: CoverSearchOptions = {},
) {
  const cacheKey = `${title.trim().toLowerCase()}|${String(author || '').trim().toLowerCase()}`
  const cached = coverCache.get(cacheKey)
  if (cached && cached.until > Date.now()) {
    onImages?.(cached.images)
    return { images: cached.images }
  }

  const found: Record<string, CoverItem[]> = {}
  const arrived: CoverImage[] = []
  const arrivedUrls = new Set<string>()
  let closed = false

  const add = (source: string, items: CoverItem[]) => {
    found[source] = [...(found[source] || []), ...items]
    if (closed) return
    const before = arrived.length
    for (const item of items) addMatching(arrived, arrivedUrls, title, author, item, source)
    if (arrived.length > before) onImages?.(arrived.slice(0, 24))
  }

  const pipelines: Array<() => Promise<void>> = [
    async () => add('googleBooks', await searchGoogleBooks(title, author)),
    async () => {
      const works = await searchOpenLibrary(title, author, { details: false })
      add('openLibrary', works)
      add('openLibrary', await matchingOpenLibraryEditions(works, title, author))
    },
    async () => {
      const results = (await searchGoodreads(title, author)).filter((item) =>
        matchesRequestedBook(title, author, item.title, item.author)).slice(0, 6)
      add('goodreads', results)
      // A book page is ~900KB; it is only worth opening for a result that came
      // without its cover.
      const bare = results.filter((item) => !item.cover).slice(0, 2)
      await Promise.all(bare.map(async (item) => add('goodreads', [await scrapeGoodreadsBook(item.url, item)])))
    },
    async () => {
      const urls = (await searchKobo(title, author)).slice(0, 5)
      await Promise.all(urls.map(async (url) => add('kobo', [await scrapeKoboBook(url)])))
    },
    async () => add('hardcover', await searchHardcover(title, author)),
    async () => add('appleBooks', await searchAppleBooksCovers(title, author)),
  ]

  await settleUntilEnough(
    pipelines.map((run) => timeBox(run(), undefined, PROVIDER_BUDGET_MS)),
    () => (arrived.length >= PLENTY_OF_COVERS ? PLENTY_GRACE_MS : null),
  )
  closed = true

  const images: CoverImage[] = []
  const seen = new Set<string>()
  for (const source of SOURCE_ORDER) {
    for (const item of found[source] || []) addMatching(images, seen, title, author, item, source)
  }
  const result = images.slice(0, 24)
  if (result.length) {
    if (coverCache.size >= CACHE_MAX) coverCache.delete(coverCache.keys().next().value as string)
    coverCache.set(cacheKey, { until: Date.now() + CACHE_TTL_MS, images: result })
  }
  return { images: result }
}
