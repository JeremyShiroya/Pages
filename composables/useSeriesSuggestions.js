import { metadataEligible, seriesAwareSourceConsulted } from './metadataPolicy'
// Metadata for the installments of a series the library does not own yet, so
// the series detail page can show the real cover, title, author, and year of
// "the book you're missing" rather than a bare number.
//
// WHY NOT the per-book metadata engine: querying the metadata providers for a
// series name returns only the book you searched for (and box sets), never its
// siblings — the providers index books by their real titles, and we don't know
// the missing books' titles yet. The ONE source that enumerates an entire
// series in order — with cover, title, author, and year for every installment
// — is the Goodreads SERIES page. So resolution follows a book the user owns to
// its series page and reads the whole roster from there (server/util
// fetchGoodreadsSeriesBooks, on-device via CapacitorHttp).
//
// The background scheduler (composables/useBackgroundScheduler.js) runs the
// sweep between book-detail lookups, and fills in any series detail page that
// still has blank suggestion slots — the user never has to open the page or add a book.
// Results persist in localStorage AND in a shared reactive store, so an open
// series page updates live as the sweep resolves its gaps.

import { computed } from 'vue'
import { useState, useRuntimeConfig } from '#app'
import { useApiEndpoint } from '~/composables/useApiEndpoint'
import { fetchBookMetadataResults } from '~/composables/useBookMetadataSearch'
import { metadataResultMatchesBook } from '~/composables/useAutoMetadata'
import { mergeMetadataIntoBook } from '~/composables/useDeviceLibrarySync'
import { seriesMembership } from '~/utils/bookSeriesState'
import { isNativeCapacitorPlatform } from '~/composables/useNativePlatform'
import { parseGoodreadsReview } from '~/composables/useGoodreadsRating'

const loadDeviceSearch = () => import('~/composables/useDeviceMetadataSearch')

// Public runtime config, captured while a Nuxt instance is definitely active.
//
// useRuntimeConfig() only resolves inside setup or before the first await —
// after that it throws "nuxt instance unavailable". The AI fallback runs from a
// click handler and from a background timer, both well past that point, so
// reading the config down there returned nothing and the whole feature quietly
// did nothing at all: no key found, no request made, no error logged. Grab it
// once from a context that is guaranteed valid and hand it down instead.
let _publicConfig = null

export const rememberPublicConfig = () => {
  if (_publicConfig) return _publicConfig
  try {
    _publicConfig = useRuntimeConfig()?.public || null
  } catch {
    // Called outside a Nuxt context — a later call from one will fill this in.
  }
  return _publicConfig
}

// The AI provider settings a native build carries, or null when none are set.
const nativeAiConfig = () => {
  const config = rememberPublicConfig()
  const apiKey = config?.aiSeriesApiKey
  if (!apiKey) return null
  return {
    provider: String(config.aiSeriesProvider || '').toLowerCase() === 'groq' ? 'groq' : 'gemini',
    apiKey,
    model: config.aiSeriesModel || '',
  }
}

const CACHE_PREFIX = 'bookish:series-suggestions:'
import { isSeriesRepairProtected } from '~/composables/seriesMutationGuard'
const CACHE_TTL_MS = 1000 * 60 * 60 * 24 * 30 // 30 days
// Failed lookups get a short TTL: cache them so an offline session doesn't
// hammer the network, but retry soon — a blank slot must not stick for a month.
const EMPTY_CACHE_TTL_MS = 1000 * 60 * 15

// How far the stored "N works" total may sit above the highest installment the
// roster actually lists before we stop trusting it. One or two is the usual
// novella/box-set padding and gets trimmed; a bigger gap is treated as a roster
// page the fetch missed, so the claimed total is kept and no real book hides.
export const TRAILING_PHANTOM_MARGIN = 2

// Letters and digits in ANY script: a Latin-only key turned every Cyrillic,
// Greek or CJK series name into "", so they all shared one cache entry.
export const normalizeSeriesKey = (value) => String(value || '')
  .normalize('NFKD')
  .replace(/\p{Mark}/gu, '')
  .toLowerCase()
  .replace(/[^\p{Letter}\p{Number}]/gu, '')

// The key rosters were saved under before normalizeSeriesKey learned other
// scripts. Read as a fallback so nothing already stored is lost.
const legacySeriesKey = (value) => String(value || '')
  .normalize('NFKD')
  .replace(/[̀-ͯ]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]/g, '')

const cacheKey = (seriesName) => `${CACHE_PREFIX}${normalizeSeriesKey(seriesName)}`

// Words that decorate a series name without identifying it: "The Red Rising
// Saga" and "Red Rising" are one series, as are Goodreads' "(Publication Order)"
// variants.
const GENERIC_SERIES_WORDS = new Set([
  'the', 'a', 'an', 'series', 'saga', 'trilogy', 'duology', 'quartet', 'cycle',
  'sequence', 'books', 'book', 'novels', 'novel', 'universe', 'collection',
])

const seriesTokens = (value) => String(value || '')
  .replace(/\([^)]*\)/g, ' ')
  .normalize('NFKD')
  .replace(/\p{Mark}/gu, '')
  .toLowerCase()
  .split(/[^\p{Letter}\p{Number}]+/u)
  .filter((token) => token && !GENERIC_SERIES_WORDS.has(token))

// Same series? Compared on identifying words, not raw substrings: substring
// matching made "Dune" equal "Prelude to Dune" and let a short name like "Saga"
// match half the catalog. A shorter name may sit inside a longer one only as
// whole words, and only when it is at least two words long.
export const seriesMatches = (a, b) => {
  const tokensA = seriesTokens(a)
  const tokensB = seriesTokens(b)
  if (!tokensA.length || !tokensB.length) {
    const keyA = normalizeSeriesKey(a)
    return !!keyA && keyA === normalizeSeriesKey(b)
  }
  const joinedA = tokensA.join(' ')
  const joinedB = tokensB.join(' ')
  if (joinedA === joinedB) return true
  const [shorter, longer] = tokensA.length <= tokensB.length ? [tokensA, joinedB] : [tokensB, joinedA]
  return shorter.length >= 2 && ` ${longer} `.includes(` ${shorter.join(' ')} `)
}

const readStoredEntry = (seriesName) => {
  if (typeof localStorage === 'undefined') return null
  const keys = [cacheKey(seriesName)]
  const legacy = legacySeriesKey(seriesName)
  if (legacy && `${CACHE_PREFIX}${legacy}` !== keys[0]) keys.push(`${CACHE_PREFIX}${legacy}`)
  for (const key of keys) {
    try {
      const parsed = JSON.parse(localStorage.getItem(key) || 'null')
      if (parsed && typeof parsed === 'object') return parsed
    } catch {
      // Corrupt entry: try the next key.
    }
  }
  return null
}

// An incomplete roster is retried on a growing interval: 15 min, 30, 60 … up to
// a day. A flat 15 minutes re-read up to 12 Goodreads pages per owned book, for
// every series with an unfillable gap, forever — enough to get the device
// rate-limited, which is what kept the gaps open in the first place.
const MAX_EMPTY_CACHE_TTL_MS = 1000 * 60 * 60 * 24
const incompleteTtl = (misses = 1) => Math.min(
  MAX_EMPTY_CACHE_TTL_MS,
  EMPTY_CACHE_TTL_MS * 2 ** Math.max(0, (Number(misses) || 1) - 1),
)

// Shared reactive store: { [seriesKey]: { [installment]: { title, author, cover, year } } }.
// The detail page renders from this, so background resolutions appear live.
// Kept once obtained: most writes happen after a network await (the author's
// books, a roster, a downloaded cover), where useState can no longer find the
// Nuxt app — it threw there, so the data reached localStorage but never the
// page, which only showed it after a restart. The app is client-only
// (ssr: false), so one store for the session is exactly right.
let suggestionsStoreRef = null
const useSuggestionsStore = () => {
  if (suggestionsStoreRef) return suggestionsStoreRef
  const store = useState('series-suggestions-store', () => ({}))
  if (import.meta.client) suggestionsStoreRef = store
  return store
}

// Every write of a series' (or author's) entry goes through here. A write whose
// content is already there is skipped: the detail pages watch the entry, and
// handing them an equal-but-new object re-ran their lookup, which wrote it
// again — an endless loop that froze the page and then crashed the app.
const setStoreEntry = (key, installments) => {
  const store = useSuggestionsStore()
  const next = installments || {}
  const current = store.value[key]
  if (current === next) return
  if (current && JSON.stringify(current) === JSON.stringify(next)) return
  store.value = { ...store.value, [key]: next }
}

const readCache = (seriesName, neededInstallments = []) => {
  if (typeof localStorage === 'undefined') return null
  try {
    const parsed = readStoredEntry(seriesName)
    if (!parsed) return null
    // Saved under the old roster rules: due for a fresh fetch.
    if (!(Number(parsed.v) >= ROSTER_VERSION)) return null
    const installments = parsed.installments ? sanitizeStoredInstallments(parsed.installments) : null

    // A cached result only earns the long TTL if it actually answers the
    // question being asked — it must resolve at least one of the installments
    // the library is currently missing. Anything less retries on the short
    // TTL, so blank slots only ever mean "the last fetch failed recently".
    // A cached roster only earns the long TTL when it answers the question in
    // FULL — every installment the library is missing. Settling for "resolved
    // at least one" is what left series stuck showing empty slots for 30 days:
    // a roster covering 1-28 of 30 looked like a success and was never retried.
    const needed = (neededInstallments || []).map(Number).filter(Number.isFinite)
    const complete = installments
      && Object.keys(installments).length
      && (!needed.length || needed.every((installment) => installments[installment]))

    const ttl = complete ? CACHE_TTL_MS : incompleteTtl(parsed.misses)
    if (Date.now() - (parsed.savedAt || 0) > ttl) return null
    return installments
  } catch {
    return null
  }
}

// The stored map regardless of whether it answers a particular gap — used by
// the detail top-up pass and by hydration, which both want whatever is on disk.
//
// Stored details never expire for DISPLAY: a book's title, cover and year do not
// change, so a month-old answer is still the right thing to paint. The TTLs only
// decide when the background sweep may ask the network again (readCache).
const readCacheRaw = (seriesName) => {
  const installments = readStoredEntry(seriesName)?.installments
  return installments ? sanitizeStoredInstallments(installments) : null
}

// Rosters saved before ROSTER_VERSION could hold another series' books in a
// slot (crossover numbering), foreign split editions, or a "universe" listing's
// mixed numbering. They are re-fetched from scratch (see fetchSeriesInstallments)
// and, until then, cleaned on read.
const ROSTER_VERSION = 2
const storedRosterIsCurrent = (seriesName) => Number(readStoredEntry(seriesName)?.v) >= ROSTER_VERSION

// Numbered slots only (author groups are keyed by slug and left alone): titles
// lose a leftover "(Series, #n)", and a non-Latin title in a Latin-script
// roster is dropped. Entries the reader edited are never touched.
function sanitizeStoredInstallments(installments) {
  if (!installments || typeof installments !== 'object') return installments
  const numbered = Object.keys(installments).filter((key) => /^\d+(?:\.\d+)?$/.test(key))
  if (!numbered.length) return installments
  const latin = numbered.some((key) => hasLatinLetters(installments[key]?.title))
  let changed = false
  const next = { ...installments }
  for (const key of numbered) {
    const entry = next[key]
    if (!entry || entry.userEdited || !entry.title) continue
    if (latin && !hasLatinLetters(entry.title)) { delete next[key]; changed = true; continue }
    const title = cleanRosterTitle(entry.title)
    if (title && title !== entry.title) { next[key] = { ...entry, title }; changed = true }
  }
  return changed ? next : installments
}

// `misses` counts consecutive fetches that left a needed installment unnamed;
// it sets the retry interval (incompleteTtl).
const writeCache = (seriesName, installments, { misses } = {}) => {
  if (typeof localStorage === 'undefined') return
  try {
    const previous = readStoredEntry(seriesName) || {}
    localStorage.setItem(cacheKey(seriesName), JSON.stringify({
      savedAt: Date.now(),
      misses: misses ?? previous.misses ?? 0,
      v: ROSTER_VERSION,
      installments,
    }))
  } catch {
    // Quota/private-mode — the suggestions just re-fetch next time.
  }
  // Copy the covers onto the device in the background, so the next open paints
  // them from disk instead of waiting on the network for every image.
  localizeSuggestionCovers(seriesName).catch(() => {})
}

// Rewrite the stored entry WITHOUT touching savedAt — saving a downloaded cover,
// fetched details or a user edit must not reset the sweep's retry clock.
const patchCache = (seriesName, installments) => {
  if (typeof localStorage === 'undefined') return
  try {
    const parsed = readStoredEntry(seriesName) || {}
    localStorage.setItem(cacheKey(seriesName), JSON.stringify({
      savedAt: parsed.savedAt || Date.now(),
      misses: parsed.misses || 0,
      ...(parsed.v ? { v: parsed.v } : {}),
      installments,
    }))
  } catch {
    // Quota/private-mode — nothing else to do.
  }
}

// The cover a suggestion should paint: the on-device copy first.
// The local copy only counts while it is still a copy of the CURRENT cover — an
// edited cover must not keep showing the old download.
export const suggestionCover = (entry) => (
  entry?.coverLocal && entry.coverLocalFor === entry.cover ? entry.coverLocal : entry?.cover || null
)

const _localizing = new Set()

// Native only: copy every remote suggestion cover into the app's covers folder
// (the same store library covers use) and remember the local file URL. On the
// web there is no file store, and data URLs would blow the localStorage quota,
// so the browser's own image cache does the job there.
export const localizeSuggestionCovers = async (seriesName) => {
  if (!seriesName || !isNativeCapacitorPlatform()) return 0
  const key = normalizeSeriesKey(seriesName)
  if (_localizing.has(key)) return 0
  _localizing.add(key)
  try {
    const { assetsAvailable } = await import('~/composables/useDeviceAssets')
    if (!assetsAvailable()) return 0
    const { useCoverImageCache, isRemoteCoverUrl } = await import('~/composables/useCoverImageCache')
    const { cacheCoverImage } = useCoverImageCache()
    let saved = 0
    const pending = Object.entries(readCacheRaw(seriesName) || {})
      .filter(([, entry]) => isRemoteCoverUrl(entry?.cover) && entry?.coverLocalFor !== entry.cover)
    for (const [installment, entry] of pending) {
      const local = await cacheCoverImage(entry.cover).catch(() => null)
      if (!local || local === entry.cover) continue
      // Re-read: the sweep may have written this series while we downloaded.
      const current = readCacheRaw(seriesName) || {}
      if (!current[installment] || current[installment].cover !== entry.cover) continue
      current[installment] = { ...current[installment], coverLocal: local, coverLocalFor: entry.cover }
      patchCache(seriesName, current)
      saved += 1
    }
    if (saved) {
      setStoreEntry(key, readCacheRaw(seriesName) || {})
    }
    return saved
  } finally {
    _localizing.delete(key)
  }
}

// Fetch the Goodreads series roster, seeded by a book the user owns. On the web
// this hits the Nuxt endpoint; on native (no bundled server) the same scraper
// runs in the WebView via CapacitorHttp.
const fetchRoster = async (seedTitle, author, seriesName) => {
  const { apiUrl, apiBaseUrl } = useApiEndpoint()
  const native = isNativeCapacitorPlatform()

  if (native && !apiBaseUrl) {
    const { fetchSeriesBooksOnDevice } = await loadDeviceSearch()
    return fetchSeriesBooksOnDevice(seedTitle, author, seriesName)
  }

  try {
    const query = new URLSearchParams({ title: seedTitle })
    if (author) query.set('author', author)
    if (seriesName) query.set('series', seriesName)
    const response = await fetch(apiUrl(`/api/books/series-books?${query.toString()}`))
    if (!response.ok) throw new Error(`Series lookup failed with ${response.status}`)
    return await response.json()
  } catch (error) {
    if (native) {
      const { fetchSeriesBooksOnDevice } = await loadDeviceSearch()
      return fetchSeriesBooksOnDevice(seedTitle, author, seriesName)
    }
    throw error
  }
}

// Ask the configured model which books the series contains. This is the
// fallback for the ONE question the metadata providers cannot answer — "what is
// book #31 called?" — used when the Goodreads series page (the only scrapeable
// source that enumerates a series) is rate-limiting us. Returns candidates only;
// resolveGapsWithAi verifies each one before anything is stored. Never throws:
// a failure here must leave the roster path exactly as it was.
const fetchAiSeriesOrder = async ({ seriesName, author, anchors = {}, missing = [] }) => {
  const empty = { books: [], provider: null, anchored: false }
  const { apiUrl, apiBaseUrl } = useApiEndpoint()
  const native = isNativeCapacitorPlatform()

  // Read BEFORE any await, while the Nuxt instance is still reachable.
  const aiConfig = nativeAiConfig()
  const publicConfig = rememberPublicConfig()
  const sharedEndpoint = publicConfig?.aiSeriesEndpoint
  const sharedEndpointKey = publicConfig?.aiSeriesEndpointKey

  // PREFERRED path: the shared service. The model key stays on the server, and
  // the answer is cached per series there, so a series is resolved once for all
  // readers rather than once per reader — which is the only arrangement that
  // survives the app being shared widely.
  const viaSharedService = async () => {
    const response = await fetch(sharedEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(sharedEndpointKey ? { Authorization: `Bearer ${sharedEndpointKey}` } : {}),
      },
      body: JSON.stringify({ series: seriesName, author, anchors, missing }),
    })
    if (!response.ok) throw new Error(`Series ordering failed with ${response.status}`)
    const payload = await response.json()
    // The service reports its own misconfiguration rather than returning a
    // silent empty list — surface it instead of looking like an ignorant model.
    if (payload?.error) console.warn('[AI series] Shared service:', payload.error)
    return payload
  }

  const onDevice = async () => {
    if (!aiConfig) {
      // Loud on purpose: an unset key is the single likeliest reason this
      // feature appears to do nothing on a phone, and it used to fail silently.
      console.warn('[AI series] No on-device AI key configured (NUXT_PUBLIC_AI_SERIES_API_KEY) — skipping the ordering fallback.')
      return empty
    }
    const { enumerateSeriesOnDevice } = await loadDeviceSearch()
    return enumerateSeriesOnDevice({ seriesName, author, anchors, missing, config: aiConfig })
  }

  try {
    // Shared service first wherever it is configured: it is the only path that
    // works for a reader who was handed the APK and has no key of their own.
    if (sharedEndpoint) return await viaSharedService()
    if (native && !apiBaseUrl) return await onDevice()

    const query = new URLSearchParams({ series: seriesName })
    if (author) query.set('author', author)
    const anchorParam = Object.entries(anchors)
      .map(([installment, title]) => `${installment}:${String(title).replace(/[|]/g, ' ')}`)
      .join('|')
    if (anchorParam) query.set('anchors', anchorParam)
    if (missing.length) query.set('missing', missing.join(','))

    const response = await fetch(apiUrl(`/api/books/series-order?${query.toString()}`))
    if (!response.ok) throw new Error(`Series ordering failed with ${response.status}`)
    return await response.json()
  } catch {
    if (native) {
      try {
        return await onDevice()
      } catch {
        return empty
      }
    }
    return empty
  }
}

// The author every AI-proposed title is checked against. Owned books are the
// most trustworthy source; the roster's own entries are the fallback. Verifying
// against an author gives the check a second axis, which is what makes an
// unattended write safe — see resolveGapsWithAi.
export const dominantSeriesAuthor = (seedBooks = [], installments = {}) => {
  const counts = new Map()
  const add = (value) => {
    const name = String(value ?? '').trim()
    if (!name) return
    const key = name.toLowerCase()
    const entry = counts.get(key)
    if (entry) entry.count += 1
    else counts.set(key, { name, count: 1 })
  }

  for (const book of seedBooks || []) add(book?.author)
  for (const entry of Object.values(installments || {})) add(entry?.author)

  let best = null
  for (const entry of counts.values()) {
    if (!best || entry.count > best.count) best = entry
  }
  return best?.name || null
}

// THE step that makes an AI-proposed book safe to store — and the one that
// makes the whole idea work.
//
// Measured behaviour, not theory: asked for the Lucas Davenport installments a
// walled roster could not supply, a model recited every confirmed book perfectly
// and then answered "33: Ocean Prey", "31: Righteous Prey", "34: Hellfire" —
// two real books at the WRONG numbers and one that is not in this series at all.
// Its numbering is simply not reliable.
//
// But its TITLES are useful, and a title is the one thing the providers cannot
// guess. So the model's numbering is discarded outright: we search for the title
// it suggested and let the provider say where the book belongs — Goodreads
// search answers "Ocean Prey → Lucas Davenport #31" even while the series PAGE
// is rate-limited, which is the whole reason the gap existed. The model points
// at a book; the providers place it. Every stored fact, the number included,
// comes from a provider, so a misnumbered or invented suggestion cannot corrupt
// the series — it just finds nothing, or lands correctly somewhere else.
export const confirmPlacement = (results = [], { title, author, seriesName } = {}) => {
  for (const result of results || []) {
    if (!installmentMatchesBook({ title, author: author || '' }, result)) continue
    // The provider must place it in THIS series...
    if (!seriesMatches(result?.series, seriesName)) continue
    // ...at a whole number. A half-number (novella "#4.5") is not a slot.
    const stated = Number(result?.seriesInstallment)
    if (!Number.isSafeInteger(stated) || stated < 1) continue
    return { result, installment: stated }
  }

  return null
}

// SECOND route to a verified placement, for when the first cannot run.
//
// confirmPlacement needs a provider to state "this book is installment N", and
// Goodreads is the ONLY provider that reports an installment at all — Google
// Books and Open Library return none. So on a device Goodreads is rate-limiting
// (HTTP 202, measured on the reader's phone) nothing can ever confirm a
// position, and the AI fallback is blocked by the very wall it exists to route
// around.
//
// Publication years are the way out, because the reachable providers DO supply
// them. A series runs forward in time, so a proposed slot has to sit between the
// years of the books already confirmed either side of it. That is a real
// structural test, not a softening: it rejects every misplacement measured from
// a weaker model — "Storm Prey" (2010) offered as book 33 lands before book 30's
// 2020 and is thrown out — while accepting a correct 31=2021 between 30=2020 and
// 36=2025.
//
// The year checked is always the PROVIDER's, never the model's, so no fact the
// model asserted is ever what justifies the write.
export const yearFitsBetweenAnchors = ({ installment, year, anchors = {} } = {}) => {
  const slot = Number(installment)
  const value = Number(year)
  if (!Number.isSafeInteger(slot) || slot < 1) return false
  if (!Number.isFinite(value) || value < 1400 || value > 2200) return false

  const known = Object.entries(anchors || {})
    .map(([number, entry]) => [Number(number), Number(entry?.year)])
    .filter(([number, entryYear]) => (
      Number.isSafeInteger(number) && number >= 1
      && Number.isFinite(entryYear) && entryYear > 1400
      && number !== slot
    ))

  if (!known.length) return false

  for (const [number, entryYear] of known) {
    // Earlier books cannot be published after this one, later ones cannot come
    // before it. Equality is allowed: two installments do ship in one year.
    if (number < slot && entryYear > value) return false
    if (number > slot && entryYear < value) return false
  }

  return true
}

// At least this many roster-confirmed books must exist before an AI ordering is
// used for writes. The model's contribution is POSITION — which title sits at
// which number — and anchors are the only way to check it got positions right.
// With too few, a plausible-but-shifted ordering would be undetectable.
// One is enough now that a book the reader OWNS counts: a model that cannot
// place their own book at the number their own library records is plainly not
// recalling this series, and every proposal is provider-verified afterwards
// regardless. Requiring two locked out every series where the reader owns a
// single book and Goodreads was unreachable — which is most of them.
const MIN_AI_ANCHORS = 1

// The year test only proves something when the slot is BRACKETED by dated
// books. With dates on one side only ("owns #16 from 2007"), any later book by
// the same author fits every later slot — including books from the author's
// other series. Unbracketed slots are left to the stated-placement route.
export const hasAnchorsOnBothSides = (installment, anchors = {}) => {
  const slot = Number(installment)
  const dated = Object.entries(anchors || {})
    .filter(([, entry]) => Number(entry?.year) > 1400)
    .map(([number]) => Number(number))
  return dated.some((number) => number < slot) && dated.some((number) => number > slot)
}

// A 40-book roster would make an unwieldy URL and a needlessly expensive prompt,
// so the model gets an evenly-spread SAMPLE of the confirmed books. Spread
// rather than the first N, because early books alone would not catch a model
// that drifts in the later stretch — which is exactly where the gaps are.
export const sampleAnchors = (anchors = {}, max = 12) => {
  const entries = Object.entries(anchors)
    .map(([installment, title]) => [Number(installment), title])
    .filter(([installment, title]) => Number.isSafeInteger(installment) && installment >= 1 && !!title)
    .sort((a, b) => a[0] - b[0])
  if (entries.length <= max) return Object.fromEntries(entries)

  const step = (entries.length - 1) / (max - 1)
  const picked = new Map()
  for (let i = 0; i < max; i += 1) {
    const [installment, title] = entries[Math.round(i * step)]
    picked.set(installment, title)
  }
  return Object.fromEntries(picked)
}

// Turn AI candidates into stored installments — but only ones the real metadata
// providers confirm. For each proposed title we search the cross-checked
// pipeline (Google Books, Open Library, Kobo, Internet Archive, Goodreads) and
// require a title AND author match, then keep the PROVIDER'S cover, author and
// year. Nothing the model said about a book is stored; it only suggested where
// to look. A hallucinated title finds no match and is silently dropped.
export const resolveGapsWithAi = async ({
  seriesName,
  cached = {},
  missing = [],
  seedBooks = [],
  shouldStop,
  onCandidate,
} = {}) => {
  const gaps = (missing || []).filter((installment) => !cached[installment]?.title)
  if (!seriesName || !gaps.length) return {}

  // Anchors steer the model and catch it when it is reconstructing rather than
  // recalling. They come from BOTH the roster and the books the reader owns.
  //
  // Owning books used to be ignored here, and that was the bug that made this
  // whole fallback useless in exactly the case it exists for: when Goodreads
  // refuses outright the roster cache is EMPTY, so there were no anchors, so the
  // model was never asked, so the series stayed blank forever. Meanwhile the
  // reader's own shelf held the best anchor available — a title, an installment
  // and a year that came from a provider and that they can see is right.
  const anchors = {}
  const dateAnchors = {}
  for (const [installment, entry] of Object.entries(cached)) {
    if (entry?.title) anchors[installment] = entry.title
    if (entry?.year) dateAnchors[installment] = { year: entry.year }
  }
  for (const book of seedBooks || []) {
    const installment = Number(book?.seriesInstallment)
    if (!Number.isSafeInteger(installment) || installment < 1) continue
    // The reader's own record wins over the roster: it is what they see.
    if (book.title) anchors[installment] = book.title
    const year = Number(book.publishYear)
    if (Number.isFinite(year) && year > 1400) dateAnchors[installment] = { year }
  }
  if (Object.keys(anchors).length < MIN_AI_ANCHORS) return {}

  const author = dominantSeriesAuthor(seedBooks, cached)
  // Without a known author the verification has only the title to go on, which
  // is not enough to safely place someone else's book into this series.
  if (!author) return {}

  const { books, anchored } = await fetchAiSeriesOrder({
    seriesName,
    author,
    anchors: sampleAnchors(anchors),
    missing: gaps,
  })
  if (!anchored || !books?.length) return {}

  // Titles already placed somewhere in the series — a proposal that repeats one
  // is the model shuffling a book it knows into a slot it does not.
  // The reader's own books count too: a model re-offering a book they already
  // own must not land it in a second slot.
  const placed = new Set([
    ...Object.values(cached).map((entry) => normalizeSeriesKey(entry?.title)),
    ...(seedBooks || []).map((book) => normalizeSeriesKey(book?.title)),
  ].filter(Boolean))

  const wanted = new Set(gaps.map(Number))
  const resolved = {}

  for (const proposal of books) {
    if (shouldStop?.()) break
    // Stop as soon as every gap is closed — no point paying for more lookups.
    if (Object.keys(resolved).length >= wanted.size) break
    const proposedKey = normalizeSeriesKey(proposal.title)
    // Already sitting somewhere in this series: the model is recycling a book
    // it knows rather than naming the one we are missing.
    if (!proposedKey || placed.has(proposedKey)) continue

    try {
      const results = await fetchBookMetadataResults(proposal.title, author, undefined, { light: true })

      // FIRST choice: a provider states the number outright. Strongest evidence,
      // and it overrides whatever the model believed the number was.
      let match = null
      let installment = 0
      const stated = confirmPlacement(results, { title: proposal.title, author, seriesName })
      if (stated) {
        match = stated.result
        installment = stated.installment
      } else {
        // FALLBACK: no provider will state a position — the usual case when
        // Goodreads is rate-limiting this device, since nothing else reports an
        // installment. Confirm the book exists, then require the PROVIDER's
        // publication year to sit correctly among the books already dated. The
        // model's number is only a hypothesis the years have to support.
        const found = bestResultForInstallment({ title: proposal.title, author }, results)
        const providerYear = Number(found?.publishYear)
        const candidate = Number(proposal.installment)
        // A provider that files this title under ANOTHER series has answered
        // the question: it is not ours. (An author's other series is exactly
        // what the same-author check cannot tell apart.)
        const filedElsewhere = (results || []).some((result) => (
          result?.series
          && installmentMatchesBook({ title: proposal.title, author }, result)
          && !seriesMatches(result.series, seriesName)
        ))
        if (
          found
          && !filedElsewhere
          && Number.isFinite(providerYear)
          && wanted.has(candidate)
          && hasAnchorsOnBothSides(candidate, dateAnchors)
          && yearFitsBetweenAnchors({ installment: candidate, year: providerYear, anchors: dateAnchors })
        ) {
          match = found
          installment = candidate
        }
      }

      if (!match || !installment) continue
      // The providers may place it at a number we already have, or outside the
      // gaps entirely. Either way it is not something we need.
      if (!wanted.has(installment) || resolved[installment] || cached[installment]?.title) continue

      resolved[installment] = {
        title: match.title || proposal.title,
        author: match.author || author,
        cover: match.cover || null,
        // The provider's year is authoritative; the model's is a last resort.
        year: Number(match.publishYear) || proposal.year || null,
      }
      placed.add(proposedKey)
      // Each confirmed book tightens the constraint on the ones still to come:
      // a series resolved from one owned book ends up fully bracketed by the
      // time it reaches the end, rather than judged against that single date.
      const resolvedYear = Number(match.publishYear) || Number(proposal.year)
      if (Number.isFinite(resolvedYear) && resolvedYear > 1400) {
        dateAnchors[installment] = { year: resolvedYear }
      }
      onCandidate?.({ installment, title: match.title || proposal.title })
    } catch {
      // Providers unreachable — leave this gap for a later sweep.
    }
  }

  return resolved
}

// Roster payload → the { [installment]: { title, author, cover, year } } map
// the detail page indexes into. Rejects a roster whose series name is clearly a
// different series (a seed like "The Girl…" matches many unrelated books).
export const indexRoster = (payload, seriesName) => {
  const installments = {}
  const books = Array.isArray(payload?.books) ? payload.books : []

  const rosterSeries = normalizeSeriesKey(payload?.series)
  const target = normalizeSeriesKey(seriesName)
  if (rosterSeries && target && !seriesMatches(payload.series, seriesName)) return installments

  // Every candidate per number, then one choice each.
  const latinSeries = hasLatinLetters(seriesName || payload?.series)
  const byNumber = new Map()
  for (const book of books) {
    const installment = Number(book?.installment)
    if (!Number.isSafeInteger(installment) || installment < 1) continue
    const title = cleanRosterTitle(book?.title)
    if (!title) continue
    // A Japanese split edition of an English series is not an installment.
    if (latinSeries && !hasLatinLetters(title)) continue
    if (!byNumber.has(installment)) byNumber.set(installment, [])
    byNumber.get(installment).push({ ...book, title })
  }

  // A "universe" listing (Revelation Space) numbers several sub-series 1, 2, 3
  // at once: most of its numbers are claimed by different books, so none of
  // them means anything. One stray duplicate (a translation) is tolerated.
  const conflicted = [...byNumber.values()].filter((candidates) => (
    new Set(candidates.map((candidate) => normalizeTitleKey(candidate.title))).size > 1
  )).length
  if (conflicted >= 3 && conflicted / Math.max(1, byNumber.size) >= 0.3) return installments

  for (const [installment, candidates] of byNumber) {
    // Listed first is Goodreads' primary edition; among duplicates, prefer the
    // title written most like the series name (plain Latin over accented).
    const pick = [...candidates].sort((a, b) => foreignScore(a.title) - foreignScore(b.title))[0]
    installments[installment] = {
      title: pick.title || null,
      author: pick.author || null,
      cover: pick.cover || null,
      year: Number(pick.year) || null,
    }
  }
  return installments
}

const hasLatinLetters = (value) => /[A-Za-z]/.test(String(value || ''))
const normalizeTitleKey = (value) => String(value || '').toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '')
// Accented or non-Latin letters: higher means less like an English title.
const foreignScore = (title) => {
  const text = String(title || '')
  const letters = text.replace(/[^\p{L}]/gu, '')
  if (!letters) return 1
  const plain = letters.replace(/[^A-Za-z]/g, '').length
  return 1 - plain / letters.length
}
// Goodreads titles can still carry their series parenthetical, sometimes cut
// short: "Hidden Prey (Lucas Davenport, #15)", "Hidden Prey (Lucas Davenport".
export const cleanRosterTitle = (value) => String(value || '')
  .replace(/\s*\([^()]*#\s*[\d.]+[^()]*\)\s*$/, '')
  .replace(/\s*\([^()]*$/, '')
  .replace(/\s+/g, ' ')
  .trim()

// Union of two installment maps: existing entries win on a field-by-field
// basis, so a later thinner roster tops up gaps without ever removing detail.
export function mergeInstallments(existing = {}, incoming = {}) {
  const merged = { ...existing }
  for (const [installment, entry] of Object.entries(incoming || {})) {
    if (!entry) continue
    const current = merged[installment]
    // A suggestion the reader edited by hand is theirs: no roster overrides it.
    if (current?.userEdited) continue
    merged[installment] = current
      ? {
        // Keep every extra stored field (synopsis, genre, rating, the on-device
        // cover) — the roster only knows the four display fields.
        ...entry,
        ...current,
        title: current.title || entry.title || null,
        author: current.author || entry.author || null,
        cover: current.cover || entry.cover || null,
        year: current.year || entry.year || null,
      }
      : entry
  }
  return merged
}

// Give a different owned book the first go each time a series is retried, so a
// series that keeps resolving partially isn't asked the same failing question
// forever. Deterministic per attempt count, not random, so it is testable.
export function rotateSeeds(seeds, seriesName, attempt = attemptCountFor(seriesName)) {
  const list = (seeds || []).filter(Boolean)
  if (list.length < 2) return list.slice(0, 2)
  const offset = attempt % list.length
  return [...list.slice(offset), ...list.slice(0, offset)].slice(0, 3)
}

// How many times this series has been fetched, so seed rotation can advance.
const ATTEMPT_PREFIX = 'bookish:series-attempts:'

function attemptCountFor(seriesName) {
  if (typeof localStorage === 'undefined') return 0
  return Number(localStorage.getItem(ATTEMPT_PREFIX + normalizeSeriesKey(seriesName))) || 0
}

function bumpAttemptCount(seriesName) {
  if (typeof localStorage === 'undefined') return
  try {
    const key = ATTEMPT_PREFIX + normalizeSeriesKey(seriesName)
    localStorage.setItem(key, String((Number(localStorage.getItem(key)) || 0) + 1))
  } catch {}
}

// Fetch (and cache) the resolvable installments for a series, seeded by the
// books the user owns. `neededInstallments` — the numbers the library is
// missing — decides whether a cached result is still useful.
export const fetchSeriesInstallments = async (seriesName, seedBooks = [], neededInstallments = [], { forceRefresh = false, preferStored = false } = {}) => {
  if (!seriesName) return {}
  const store = useSuggestionsStore()
  const key = normalizeSeriesKey(seriesName)

  // Opening a series page must not go back to the network for details already
  // on the device — that is what made the cards repaint on every open. What is
  // stored is shown as-is; the background sweep and the explicit "Search for
  // missing books" action are what refresh an incomplete roster.
  if (preferStored && !forceRefresh) {
    const stored = readCacheRaw(seriesName)
    if (stored && Object.keys(stored).length) {
      setStoreEntry(key, stored)
      // Rosters saved before covers were kept on the device get their copies
      // now, in the background — the cards already show the remote images.
      localizeSuggestionCovers(seriesName).catch(() => {})
      return stored
    }
  }

  // The explicit "Search for missing books" action bypasses the cache — the
  // roster on disk may be a stale partial page, and the whole point is to go
  // and fetch the rest.
  const cached = forceRefresh ? null : readCache(seriesName, neededInstallments)
  if (cached) {
    setStoreEntry(key, cached)
    return cached
  }

  // Start from whatever is already on disk: a fetch that comes back thinner
  // than last time must never erase installments already resolved.
  // A roster saved under the old rules starts over (keeping only what the
  // reader edited), because merging keeps existing entries and would preserve
  // its wrong slots forever.
  let installments = { ...(readCacheRaw(seriesName) || {}) }
  const previousRoster = installments
  const rebuilding = !storedRosterIsCurrent(seriesName)
  let fetchedAny = false
  if (rebuilding) {
    installments = Object.fromEntries(Object.entries(installments).filter(([, entry]) => entry?.userEdited))
  }

  // Every seed gets a turn, and the results are merged. Stopping at the first
  // seed that returned anything meant a thin roster won over a fuller one that
  // the next owned book would have found. Seeds are rotated per attempt so a
  // series that keeps coming back partial tries a different door each cycle.
  const seeds = rotateSeeds(seedBooks.filter((book) => book?.title), seriesName)
  const needed = (neededInstallments || []).map(Number).filter(Number.isFinite)
  // With no specific gaps to close (a background refresh), a roster that runs
  // 1..N without holes, covers every owned number and reaches the known total
  // is the whole series: asking the next owned book would return it again.
  const ownedNumbers = seedBooks.map((book) => Number(book?.seriesInstallment))
    .filter((n) => Number.isSafeInteger(n) && n >= 1)
  const claimedTotal = seriesTotalOf(seedBooks) || 0
  const rosterComplete = () => {
    const { max, contiguous } = rosterCoverage(installments)
    return max > 0 && contiguous && max >= claimedTotal && ownedNumbers.every((n) => installments[n])
  }

  for (const seed of seeds) {
    try {
      const roster = await fetchRoster(seed.title, seed.author || undefined, seriesName)
      const indexed = indexRoster(roster, seriesName)
      if (Object.keys(indexed).length) fetchedAny = true
      installments = mergeInstallments(installments, indexed)
    } catch {
      // Try the next owned book before giving up.
    }
    // Stop early once the gaps are actually closed, or the roster is whole.
    if (needed.length ? needed.every((n) => installments[n]) : rosterComplete()) break
  }

  // If gaps remain unfilled after standard roster lookups, automatically
  // run AI gap resolution so missing books populate without manual clicks.
  const remainingGaps = needed.filter((n) => !installments[n])
  // The AI ordering is a paid call, so this path asks at most once a day per
  // series — the same limit the rest of the sweep keeps. Only an explicit
  // refresh may ask again sooner.
  if (remainingGaps.length > 0 && (forceRefresh || !aiAttemptedRecently(seriesName))) {
    markAiAttempt(seriesName)
    try {
      const aiResolved = await resolveGapsWithAi({
        seriesName,
        cached: installments,
        missing: remainingGaps,
        seedBooks,
      })
      if (aiResolved && Object.keys(aiResolved).length > 0) {
        installments = mergeInstallments(installments, aiResolved)
      }
    } catch {
      // AI fallback error ignored gracefully
    }
  }

  bumpAttemptCount(seriesName)
  const previousMisses = Number(readStoredEntry(seriesName)?.misses) || 0
  // Rebuilding an old roster and no source answered (offline, throttled): keep
  // what was there — a failed fetch must never wipe a series' suggestions. It
  // stays on the old version, so the next sweep tries again.
  if (rebuilding && !fetchedAny) {
    setStoreEntry(key, previousRoster)
    return previousRoster
  }
  const answered = !needed.length || needed.every((n) => installments[n])
  writeCache(seriesName, installments, { misses: answered ? 0 : previousMisses + 1 })
  setStoreEntry(key, installments)
  return installments
}

// Load every cached series into the reactive store in one pass.
//
// The cache always lived on the device, but the store started empty on each
// app open, so a series page rendered blank slots and only filled them after
// its own fetch resolved — a visible wait for data already on disk. Hydrating
// up front means the page paints from the store on first render.
export const hydrateSeriesSuggestions = () => {
  if (typeof localStorage === 'undefined') return 0
  const store = useSuggestionsStore()
  const next = { ...store.value }
  let loaded = 0

  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i)
    if (!key || !key.startsWith(CACHE_PREFIX)) continue
    try {
      const parsed = JSON.parse(localStorage.getItem(key) || 'null')
      if (!parsed?.installments) continue
      // No age check: stored details are always worth painting immediately.
      next[key.slice(CACHE_PREFIX.length)] = sanitizeStoredInstallments(parsed.installments)
      loaded += 1
    } catch {
      // Corrupt entry — skip it; the sweep will rebuild that series.
    }
  }

  store.value = next
  return loaded
}

// A suggestion is only finished when it can be shown properly: cover, author
// and year. The roster often returns just a title and a number.
export const installmentNeedsDetails = (entry) => (
  !entry?.title || !entry?.cover || !entry?.author || !entry?.year
)

const filledDisplayFields = (entry) => (
  ['title', 'cover', 'author', 'year'].filter((field) => Boolean(entry?.[field])).length
)

const installmentImproved = (before, after) => (
  filledDisplayFields(after) > filledDisplayFields(before)
)

const countIncompleteInstallments = (installments = {}, missing = []) => (
  (missing || []).filter((installment) => installmentNeedsDetails(installments[installment])).length
)

// Does an owned book look like this missing installment? Title must match (or
// one contain the other — sources vary on subtitles), and the author agree
// when both are known. Same shape as the metadata guard, so a wrong book never
// gets pulled into the series.
export const installmentMatchesBook = (entry, book) => {
  if (!entry?.title || !book?.title) return false
  return metadataResultMatchesBook(
    { title: entry.title, author: entry.author || '' },
    { title: book.title, author: book.author || '' },
  )
}

// Pick the metadata result that is REALLY this installment — the first one that
// matches, not blindly results[0]. Goodreads/Google routinely return a box set,
// an omnibus, or a different edition as the top hit; taking only [0] made the
// match guard reject it and leave the slot blank even when the right book sat
// at [1] or [2]. Scanning for the first true match is what finally fills them.
export const bestResultForInstallment = (entry, results = []) => (
  (results || []).find((result) => installmentMatchesBook(entry, result)) || null
)

// Same idea for an owned book: the first result that is genuinely this book.
export const bestResultForOwnedBook = (book, results = []) => (
  (results || []).find((result) => metadataResultMatchesBook(book, result)) || null
)

// What a resolved roster actually covers: its highest installment, and whether
// every installment from 1 to that high point is present. A contiguous roster
// is treated as the authoritative length of the series — the metadata "works"
// count Goodreads reports overcounts (novellas, box sets, announced numbers),
// which is what puts phantom "Book 29 / Book 30" cards past the real last book.
export const rosterCoverage = (installments = {}) => {
  const numbers = Object.keys(installments || {})
    .map(Number)
    .filter((n) => Number.isSafeInteger(n) && n >= 1)
  if (!numbers.length) return { max: 0, contiguous: false }
  const max = Math.max(...numbers)
  const present = new Set(numbers)
  let contiguous = true
  for (let n = 1; n <= max; n += 1) {
    if (!present.has(n)) { contiguous = false; break }
  }
  return { max, contiguous }
}

// A partial provider roster can raise a known total but cannot prove it smaller.
export const reconcileEffectiveTotal = ({ contiguous = false, rosterMax = 0, claimedTotal = 0 } = {}) => {
  const claimed = Number(claimedTotal) || 0
  // Contiguity of a partial result does not prove the series is complete.
  return Math.max(rosterMax, claimed)
}

// Installment numbers past the end of a complete roster. The stored total is
// never lowered (above), but when the named books run 1..max with no holes and
// the claimed total is only a book or two beyond that, those trailing numbers
// are the "N works" count's novellas and box sets, not books. They can never be
// named, so they are neither shown as cards nor searched for.
export const trailingPhantomInstallments = ({ total = 0, installments = {}, owned = [] } = {}) => {
  const claimed = Number(total) || 0
  const named = Object.entries(installments || {})
    .filter(([, entry]) => entry?.title)
    .map(([number]) => Number(number))
  if (!named.length) return []
  const known = {}
  for (const number of [...named, ...(owned || []).map(Number)]) known[number] = true
  const coverage = rosterCoverage(known)
  if (!coverage.contiguous || claimed <= coverage.max) return []
  if (claimed - coverage.max > TRAILING_PHANTOM_MARGIN) return []
  const phantoms = []
  for (let n = coverage.max + 1; n <= claimed; n += 1) phantoms.push(n)
  return phantoms
}

// The installments a series is really missing: every number up to the known
// total that is not owned, minus trailing phantoms. With no total, only the
// holes below the highest owned book — never speculative numbers past it,
// which no roster can fill and which kept the sweep retrying forever.
export const missingSeriesInstallments = ({ books = [], total = null, installments = {} } = {}) => {
  const owned = (books || [])
    .map((book) => Number(book?.seriesInstallment))
    .filter((n) => Number.isSafeInteger(n) && n >= 1)
  const ownedSet = new Set(owned)
  // No owned book has a number and no roster names any slot: the series has no
  // usable numbering (a "universe" grouping, an anthology), so "Book 1 … Book
  // N" placeholders would be invented, not missing.
  const named = Object.keys(installments || {}).some((key) => /^\d+$/.test(key) && installments[key]?.title)
  if (!owned.length && !named) return []
  const claimed = Number(total)
  const limit = Number.isSafeInteger(claimed) && claimed > 0 ? claimed : Math.max(0, ...owned)
  const phantoms = new Set(trailingPhantomInstallments({ total: limit, installments, owned }))
  const missing = []
  for (let n = 1; n <= limit; n += 1) {
    if (!ownedSet.has(n) && !phantoms.has(n)) missing.push(n)
  }
  return missing
}

// PHASE 1 — the visible sweep. Re-fetch the roster in full (paginated), then for
// every missing installment fill any blank cover / title / author / year from
// the cross-checked metadata engine, reporting progress so the page can show a
// modal. Everything it fills is written to the device cache and the live store,
// so the cards update in place. Returns the roster's coverage so the caller can
// reconcile the series total.
export const fillMissingInstallmentDetails = async ({
  seriesName,
  seedBooks = [],
  ownedInstallments = [],
  claimedTotal = 0,
  onProgress,
  shouldStop,
} = {}) => {
  const empty = { coverage: { max: 0, contiguous: false }, effectiveTotal: 0, cached: {}, unresolved: 0 }
  if (!seriesName) return empty

  const beforeFetch = { ...(readCacheRaw(seriesName) || {}) }

  // Force a fresh, fully-paginated roster first — this is what pulls in the
  // installments a stale first-page-only cache was missing.
  await fetchSeriesInstallments(seriesName, seedBooks, [], { forceRefresh: true })

  const store = useSuggestionsStore()
  const key = normalizeSeriesKey(seriesName)
  const cached = { ...(readCacheRaw(seriesName) || {}) }

  // The stored total is never lowered (a partial roster cannot prove it
  // smaller). Trailing "works count" phantoms — a book or two past a complete
  // roster — are dropped from the missing list instead (missingSeriesInstallments),
  // so they are neither shown nor searched for, while the data stays intact.
  const coverage = rosterCoverage(cached)
  const rosterMax = coverage.max
  const effectiveTotal = reconcileEffectiveTotal({
    contiguous: coverage.contiguous,
    rosterMax,
    claimedTotal,
  })

  // The real missing list, recomputed against the fresh roster and the
  // reconciled total, without the trailing phantoms no search can name.
  const missing = missingSeriesInstallments({
    books: (ownedInstallments || []).map((seriesInstallment) => ({ seriesInstallment })),
    total: effectiveTotal,
    installments: cached,
  })

  const total = missing.length
  let done = 0
  const improvedInstallments = new Set(missing.filter((installment) => (
    installmentImproved(beforeFetch[installment], cached[installment])
  )))
  let filled = improvedInstallments.size
  let unresolved = countIncompleteInstallments(cached, missing)
  // A metadata lookup that throws means a source was down or rate-limiting us —
  // the book is fillable, just not right now, so we must not tell the reader it
  // is permanently missing.
  let sourceThrew = false
  onProgress?.({ done, total, filled, unresolved, current: null })

  // ── AI gap fill ────────────────────────────────────────────────────────────
  // Installments the roster never named cannot be filled by the metadata
  // providers, because searching for them requires a title we do not have. Ask
  // the model which books belong at those numbers, then verify every proposal
  // against the real providers before storing it (resolveGapsWithAi). This is
  // what finally closes gaps left by a Goodreads series page we cannot reach.
  const rosterGaps = missing.filter((installment) => !cached[installment]?.title)
  if (rosterGaps.length && !shouldStop?.()) {
    onProgress?.({ done, total, filled, unresolved, current: 'Working out which books are missing…' })
    try {
      const resolved = await resolveGapsWithAi({
        seriesName,
        cached,
        missing: rosterGaps,
        seedBooks,
        shouldStop,
        onCandidate: ({ title }) => {
          onProgress?.({ done, total, filled, unresolved, current: title })
        },
      })

      for (const [installment, entry] of Object.entries(resolved)) {
        if (installmentImproved(cached[installment], entry)) improvedInstallments.add(Number(installment))
        cached[installment] = entry
      }
      if (Object.keys(resolved).length) {
        filled = improvedInstallments.size
        unresolved = countIncompleteInstallments(cached, missing)
        writeCache(seriesName, cached)
        setStoreEntry(key, { ...cached })
      }
    } catch {
      // The ordering fallback is best-effort; the roster pass still stands.
      sourceThrew = true
    }
  }

  for (const installment of missing) {
    if (shouldStop?.()) break
    const entry = cached[installment]

    if (entry?.title && installmentNeedsDetails(entry)) {
      try {
        const results = await fetchBookMetadataResults(
          entry.title,
          entry.author || undefined,
          undefined,
          { light: true },
        )
        const top = bestResultForInstallment(entry, results)
        if (top) {
          const next = {
            title: entry.title,
            author: entry.author || top.author || null,
            cover: entry.cover || top.cover || null,
            year: entry.year || Number(top.publishYear) || null,
          }
          if (installmentImproved(entry, next)) {
            improvedInstallments.add(installment)
            filled = improvedInstallments.size
          }
          cached[installment] = next
          unresolved = countIncompleteInstallments(cached, missing)
          // Publish as we go so each card fills before the sweep finishes.
          writeCache(seriesName, cached)
          setStoreEntry(key, { ...cached })
        }
      } catch {
        // Source down or rate-limited — leave this one for a later pass.
        sourceThrew = true
      }
    }

    done += 1
    onProgress?.({ done, total, filled, unresolved, current: entry?.title || `Book ${installment}` })
  }

  unresolved = countIncompleteInstallments(cached, missing)
  writeCache(seriesName, cached)
  setStoreEntry(key, cached)

  // Why are the leftovers still blank? A missing installment the roster never
  // named at all (no title in the cache) is a book the series-page fetch didn't
  // return — usually because Goodreads rate-limited (HTTP 202) this device, not
  // because the book does not exist. Those, plus any lookup that threw, mean the
  // sources were unreachable and trying again later genuinely helps. This is the
  // difference between an honest "the database is busy, they'll fill in" and a
  // misleading "already up to date" / "try again in a moment" that never moved.
  const absentFromRoster = missing.filter((n) => !cached[n]?.title)
  const sourcesUnreachable = sourceThrew || absentFromRoster.length > 0
  return {
    coverage,
    effectiveTotal,
    cached,
    unresolved,
    absent: absentFromRoster.length,
    sourcesUnreachable,
  }
}

// PHASE 2 — the background reconcile. A book the reader already owns but that
// was never tagged with this series shows up as a "missing" gap. Match each
// resolved installment against the whole library and, where an owned book is
// the same book, tag it with the series and installment so it slides from
// "missing" into its real place — and fill in the rest of ITS metadata while
// there. No modal: this runs quietly after the visible sweep.
export const reconcileSeriesWithLibrary = async ({
  seriesName,
  missing = [],
  allBooks = [],
  updateBook,
  shouldStop,
} = {}) => {
  if (!seriesName || !missing.length || typeof updateBook !== 'function') return { linked: 0 }

  const cached = readCacheRaw(seriesName) || {}
  const key = normalizeSeriesKey(seriesName)
  const linkedBookIds = new Set()
  let linked = 0

  for (const installment of missing) {
    if (shouldStop?.()) break
    const entry = cached[installment]
    if (!entry?.title) continue

    const match = allBooks.find((book) => (
      book?.id
      && metadataEligible(book)
      && !linkedBookIds.has(book.id)
      // Not already correctly placed in this series.
      && !(normalizeSeriesKey(book.series) === key && Number(book.seriesInstallment) === installment)
      && installmentMatchesBook(entry, book)
    ))
    if (!match) continue
    if (isSeriesRepairProtected(match)) continue

    linkedBookIds.add(match.id)

    // Tag it into the series, then top up whatever else the book itself is
    // missing from the metadata engine — this is the "fetch and populate the
    // metadata for that specific book" step, done in the background.
    let record = {
      ...match,
      series: seriesName,
      seriesInstallment: Number(match.seriesInstallment) || installment,
    }
    try {
      const results = await fetchBookMetadataResults(
        match.title,
        match.author || undefined,
        undefined,
        { light: true },
      )
      const top = bestResultForOwnedBook(match, results)
      if (top) {
        record = mergeMetadataIntoBook(record, top) || record
      }
    } catch {
      // Metadata top-up failed; the tag alone still moves it into the series.
    }

    await updateBook(record, { automaticSeriesRepair: true, allowMetadata: true, source: 'series-suggestions' })
    linked += 1
  }

  return { linked }
}

// ── Whole-library series realign ────────────────────────────────────────────
// Two parts, run by the background scheduler when the app comes back to the
// foreground and after a format change refreshes the library.
//
// 1. Gaps: link books the library already owns into the roster slots their
//    series is missing. Local (only a book that gets linked is looked up).
//    Only REAL gaps count — up to the known total, or the holes below the
//    highest owned book — never the old speculative "1..max(highest, 6)".
// 2. Rechecks: a book settled as standalone is asked once more, at
//    most every 30 days. This used to search every book without a series, one
//    by one, on every resume — hundreds of lookups that found nothing new.

const SERIES_RECHECK_MS = 1000 * 60 * 60 * 24 * 30

export const realignSeriesGaps = async ({ books = [], seriesList = [], updateBook, shouldStop } = {}) => {
  if (typeof updateBook !== 'function' || !books.length) return { linked: 0 }
  let linked = 0
  const names = new Set([
    ...(seriesList || []).map((series) => series?.name).filter(Boolean),
    ...(books || []).map((book) => book?.series).filter(Boolean),
  ])
  for (const seriesName of names) {
    if (shouldStop?.()) break
    const owned = books.filter((book) => normalizeSeriesKey(book.series) === normalizeSeriesKey(seriesName))
    const missing = missingSeriesInstallments({
      books: owned,
      total: seriesTotalOf(owned),
      installments: readCacheRaw(seriesName) || {},
    })
    if (!missing.length) continue
    try {
      const result = await reconcileSeriesWithLibrary({ seriesName, missing, allBooks: books, updateBook, shouldStop })
      linked += result?.linked || 0
    } catch {}
  }
  return { linked }
}

export const dueSeriesRechecks = (books = [], { now = Date.now(), recheckAfterMs = SERIES_RECHECK_MS } = {}) => (
  (books || []).filter((book) => (
    metadataEligible(book)
    && book?.title
    && !String(book?.series ?? '').trim()
    && !isSeriesRepairProtected(book)
    // Only books settled as standalone: a book whose series is still unknown
    // belongs to the book-details loop, with its own backoff.
    && seriesMembership(book) === 'standalone'
    && now - (Number(book?.seriesRecheckedAt) || 0) >= recheckAfterMs
  ))
)

export const recheckBookSeries = async (book, { updateBook, searchFn = fetchBookMetadataResults, now = Date.now() } = {}) => {
  const results = await searchFn(book.title, book.author || undefined, undefined, { light: true, needs: ['series'] })
  const match = bestResultForOwnedBook(book, results)
  // A series is only believed from a lookup a series-aware source answered.
  const record = match?.series && seriesAwareSourceConsulted(match) ? mergeMetadataIntoBook(book, match) : null
  if (record?.series) {
    await updateBook({ ...record, seriesRecheckedAt: now }, { automaticSeriesRepair: true, allowMetadata: true, source: 'series-realignment' })
    return true
  }
  await updateBook({ ...book, seriesRecheckedAt: now }, { automaticMetadata: true })
  return false
}

export const realignEntireLibrarySeries = async ({
  books = [],
  seriesList = [],
  updateBook,
  searchFn = fetchBookMetadataResults,
  now = Date.now(),
  recheckAfterMs = SERIES_RECHECK_MS,
  recheckLimit = Infinity,
  shouldStop,
} = {}) => {
  if (typeof updateBook !== 'function' || !books.length) return { updated: 0 }
  const { linked } = await realignSeriesGaps({ books, seriesList, updateBook, shouldStop })
  let updated = linked
  for (const book of dueSeriesRechecks(books, { now, recheckAfterMs }).slice(0, recheckLimit)) {
    if (shouldStop?.()) break
    try {
      if (await recheckBookSeries(book, { updateBook, searchFn, now })) updated += 1
    } catch {
      // Source down: not stamped, so it is asked again next time.
    }
  }
  return { updated }
}

let _hydrated = false

// Live view of one series' resolved suggestions, for the detail page.
export const useSeriesSuggestions = (seriesNameRef) => {
  // Runs in setup, so the runtime config is reachable here — capture it now for
  // the sweep, which runs from handlers and timers where it would not be.
  rememberPublicConfig()
  const store = useSuggestionsStore()
  // The native plugin hydrates on app open; this covers the web and any route
  // reached before that ran. Once per session either way.
  if (!_hydrated) {
    _hydrated = true
    hydrateSeriesSuggestions()
  }
  const installments = computed(() => store.value[normalizeSeriesKey(seriesNameRef?.value)] || {})
  return {
    installments,
    fetchSeriesInstallments,
    fillMissingInstallmentDetails,
    reconcileSeriesWithLibrary,
  }
}

// ── One suggested installment: detail page + edit page ─────────────────────

// Route segment for a suggestion's pages. The series NAME (not the normalized
// key) travels in the URL so the page can show it as written.
export const suggestionPath = (seriesName, installment, suffix = '') => (
  `/suggestion/${encodeURIComponent(String(seriesName || ''))}/${encodeURIComponent(String(installment))}${suffix}`
)

const ensureHydrated = () => {
  if (_hydrated) return
  _hydrated = true
  hydrateSeriesSuggestions()
}

// The stored entry for one installment, read straight from the device.
export const readSuggestion = (seriesName, installment) => (
  readCacheRaw(seriesName)?.[String(installment)] || null
)

// ── Author groups ───────────────────────────────────────────────────────────
// A standalone book's "More by <author>" row lists the author's other books.
// Those the library doesn't have are stored here exactly like a series' missing
// installments — same store, same on-device covers, same detail and edit pages —
// under the group name "author:<name>", keyed by a slug of the title instead of
// an installment number.
export const AUTHOR_GROUP_PREFIX = 'author:'
export const authorGroupName = (author) => `${AUTHOR_GROUP_PREFIX}${String(author || '').trim()}`
export const isAuthorGroup = (name) => String(name || '').startsWith(AUTHOR_GROUP_PREFIX)
export const authorFromGroup = (name) => (isAuthorGroup(name) ? String(name).slice(AUTHOR_GROUP_PREFIX.length) : '')

// Merge freshly fetched works into the author's group. Stored entries keep
// everything already learned about them (details, edits, the local cover); only
// the rank and any empty display fields are refreshed. Then the covers are
// copied onto the device, as for a series.
export const saveAuthorGroup = (author, works = []) => {
  const group = authorGroupName(author)
  const current = readCacheRaw(group) || {}
  const next = { ...current }
  works.forEach((work, rank) => {
    if (!work?.slug || !work.title) return
    const existing = next[work.slug] || {}
    next[work.slug] = {
      ...existing,
      rank,
      title: existing.title || work.title,
      author: existing.author || author,
      cover: existing.cover || work.cover || null,
      year: existing.year || work.year || null,
    }
  })
  patchCache(group, next)
  const store = useSuggestionsStore()
  setStoreEntry(normalizeSeriesKey(group), next)
  localizeSuggestionCovers(group).catch(() => {})
  return next
}

// A suggestion dressed as a book object, so the shared detail/edit UI and the
// rating display can treat it like any library book.
export const suggestionAsBook = (seriesName, installment, entry) => {
  if (!entry) return null
  const number = Number(installment)
  if (isAuthorGroup(seriesName)) {
    return {
      ...suggestionAsBook('', installment, entry),
      id: `suggestion:${normalizeSeriesKey(seriesName)}:${installment}`,
      author: entry.author || authorFromGroup(seriesName),
      series: '',
      seriesInstallment: null,
      seriesTotal: null,
    }
  }
  return {
    id: `suggestion:${normalizeSeriesKey(seriesName)}:${installment}`,
    suggestion: true,
    documentType: 'book',
    title: entry.title || `Book ${installment}`,
    author: entry.author || '',
    cover: suggestionCover(entry),
    coverRemote: entry.cover || null,
    publishYear: entry.year || null,
    series: seriesName,
    seriesInstallment: Number.isFinite(number) ? number : installment,
    seriesTotal: entry.seriesTotal || null,
    genre: entry.genre || '',
    blurb: entry.blurb || '',
    publisher: entry.publisher || '',
    pages: entry.pages || 0,
    webReview: entry.webReview || null,
    externalRatings: entry.externalRatings || null,
    rating: entry.rating || 0,
  }
}

// Live view of one suggested installment.
export const useSeriesSuggestion = (seriesNameRef, installmentRef) => {
  rememberPublicConfig()
  ensureHydrated()
  const store = useSuggestionsStore()
  const entry = computed(() => (
    store.value[normalizeSeriesKey(seriesNameRef?.value)]?.[String(installmentRef?.value)] || null
  ))
  const book = computed(() => suggestionAsBook(seriesNameRef?.value, installmentRef?.value, entry.value))
  return { entry, book }
}

const writeSuggestionEntry = (seriesName, installment, entry) => {
  const current = { ...(readCacheRaw(seriesName) || {}), [String(installment)]: entry }
  patchCache(seriesName, current)
  const store = useSuggestionsStore()
  setStoreEntry(normalizeSeriesKey(seriesName), current)
  return entry
}

// How long a details lookup that found nothing is left alone before retrying.
const DETAILS_RETRY_MS = 1000 * 60 * 60 * 24 * 7

// Does this suggestion still lack the fuller details the detail page shows?
export const suggestionNeedsFullDetails = (entry, now = Date.now()) => {
  if (!entry?.title) return false
  if (entry.blurb && entry.genre) return false
  return !entry.detailsCheckedAt || now - entry.detailsCheckedAt > DETAILS_RETRY_MS
}

// Fold a verified metadata result into a stored suggestion. Only empty fields
// are filled, so a user edit is never overwritten.
export const applyResultToSuggestion = (entry, result, now = Date.now()) => {
  const next = { ...entry, detailsCheckedAt: now }
  if (!result) return next
  const fill = (field, value) => {
    if (!next[field] && value) next[field] = value
  }
  fill('author', result.author)
  fill('cover', result.cover)
  fill('year', Number(result.publishYear) || null)
  fill('blurb', result.blurb)
  fill('genre', result.genre)
  fill('publisher', result.publisher)
  fill('pages', Number(result.pages || result.pageCount) || null)
  fill('webReview', result.webReview)
  if (!next.externalRatings?.goodreads && result.webReview) {
    const parsed = parseGoodreadsReview(result.webReview)
    if (parsed.hasRating) {
      next.externalRatings = {
        ...(next.externalRatings || {}),
        goodreads: { rating: parsed.rating, ratingsCount: parsed.ratingsCount || null, url: result.goodreadsUrl || null, fetchedAt: now },
      }
    }
  }
  return next
}

const _detailLookups = new Map()

// Fetch the synopsis, genre, rating and the rest for one suggestion — once — and
// keep them on the device. Later opens paint straight from storage.
export const fetchSuggestionDetails = (seriesName, installment, { force = false } = {}) => {
  const lookupKey = `${normalizeSeriesKey(seriesName)}:${installment}`
  if (_detailLookups.has(lookupKey)) return _detailLookups.get(lookupKey)
  const run = (async () => {
    const entry = readSuggestion(seriesName, installment)
    if (!entry?.title) return entry
    if (!force && !suggestionNeedsFullDetails(entry)) return entry
    let result = null
    try {
      const results = await fetchBookMetadataResults(entry.title, entry.author || undefined, undefined, { light: true })
      result = bestResultForInstallment(entry, results)
    } catch {
      // Offline or throttled — stamp nothing, so the next open tries again.
      return entry
    }
    // Re-read: an edit or the sweep may have landed while the lookup ran.
    const latest = readSuggestion(seriesName, installment) || entry
    return writeSuggestionEntry(seriesName, installment, applyResultToSuggestion(latest, result))
  })().finally(() => _detailLookups.delete(lookupKey))
  _detailLookups.set(lookupKey, run)
  return run
}

// Save the reader's own edits to a suggestion. Marked userEdited so the roster
// merge and the background top-ups never write over them.
export const saveSuggestionEdits = async (seriesName, installment, patch = {}) => {
  const current = readSuggestion(seriesName, installment) || {}
  const allowed = ['title', 'author', 'blurb', 'genre', 'publisher', 'cover', 'year', 'rating', 'pages']
  const next = { ...current, userEdited: true, editedAt: Date.now() }
  for (const field of allowed) {
    if (field in patch) next[field] = patch[field] === '' ? null : patch[field]
  }
  writeSuggestionEntry(seriesName, installment, next)
  localizeSuggestionCovers(seriesName).catch(() => {})
  return next
}

// ── Background sweep ────────────────────────────────────────────────────────

let _sweepInFlight = false

// `maxActions`: how many phase actions one call may take. The scheduler asks
// for one while the book-details loop is busy and several while it is idle;
// one action per four-minute cycle took hours to settle a library.
export const runSeriesSuggestionSweep = async ({ seriesList, settings, maxActions = 1 }) => {
  if (_sweepInFlight) return 'busy'
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'offline'
  if (settings?.value?.seriesSuggestions !== true) return 'disabled'

  _sweepInFlight = true
  try {
    // A name two authors' series share cannot be resolved by name alone.
    const list = (seriesList?.value || []).filter((series) => !series?.sharedName)
    // Three jobs share the cycle — refresh a roster, fill a suggestion's cover
    // and details, name a gap with the AI fallback — and they take turns going
    // first. With a fixed order, roster refreshes won every cycle whenever any
    // series was due, and the two jobs that actually fill blank cards almost
    // never ran.
    const phases = [
      () => refreshOneRoster(list),
      () => topUpSuggestionDetails(list),
      () => fillRosterGapsWithAi(list),
    ]
    const outcomes = []
    for (let action = 0; action < Math.max(1, maxActions); action += 1) {
      const start = _sweepCycle % phases.length
      _sweepCycle += 1
      let outcome = null
      for (let i = 0; i < phases.length && !outcome; i += 1) {
        outcome = await phases[(start + i) % phases.length]()
      }
      if (!outcome) break
      outcomes.push(outcome)
      if (typeof navigator !== 'undefined' && navigator.onLine === false) break
    }
    if (!outcomes.length) return 'idle'
    return maxActions > 1 ? outcomes : outcomes[0]
  } finally {
    _sweepInFlight = false
  }
}

let _sweepCycle = 0

const seriesTotalOf = (books = []) => {
  const totals = books.map((book) => Number(book.seriesTotal)).filter((total) => Number.isSafeInteger(total) && total > 0)
  return totals.length ? Math.max(...totals) : null
}

// Refresh the roster of the first series that is due. Only real gaps count:
// speculative numbers past the last book (the old "highest + 2, at least 6")
// could never be answered, so those series were refetched forever.
const refreshOneRoster = async (list) => {
  for (const series of list) {
    const books = series?.books || []
    const missing = missingSeriesInstallments({
      books,
      total: seriesTotalOf(books),
      installments: readCacheRaw(series?.name) || {},
    })
    if (!missing.length) continue

    // Fresh, useful cache → nothing to do for this series.
    if (readCache(series.name, missing)) continue

    await fetchSeriesInstallments(series.name, books, missing)
    return `resolved:${series.name}`
  }
  return null
}

// How many under-detailed suggestions to enrich per cycle. Small on purpose:
// this shares the metadata sources with the automatic book-details backfill.
const DETAIL_BATCH = 2
// How long a suggestion whose lookup found no cover/year waits before retrying.
const DISPLAY_RETRY_MS = 1000 * 60 * 60 * 12

// The AI ordering costs a paid API call, and a series' book list does not change
// hour to hour — so the unattended sweep asks at most once a day per series.
// The manual "Search for missing books" button ignores this: the reader asked.
const AI_ATTEMPT_PREFIX = 'bookish:series-ai-attempt:'
const AI_RETRY_AFTER_MS = 1000 * 60 * 60 * 24

const aiAttemptedRecently = (seriesName) => {
  if (typeof localStorage === 'undefined') return false
  const at = Number(localStorage.getItem(AI_ATTEMPT_PREFIX + normalizeSeriesKey(seriesName))) || 0
  return Date.now() - at < AI_RETRY_AFTER_MS
}

const markAiAttempt = (seriesName) => {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(AI_ATTEMPT_PREFIX + normalizeSeriesKey(seriesName), String(Date.now()))
  } catch {
    // Quota/private mode — worst case the sweep asks again next cycle.
  }
}

// Background counterpart to the AI phase of the visible sweep: find the first
// series whose roster still has unnamed installments and try to close them,
// so a series page is complete before it is ever opened. Same verification —
// every proposed title is confirmed by the real providers before it is stored.
const fillRosterGapsWithAi = async (seriesList) => {
  const store = useSuggestionsStore()

  for (const series of seriesList) {
    const books = series?.books || []
    const total = seriesTotalOf(books)
    if (!total) continue

    const cached = readCacheRaw(series?.name)
    if (!cached) continue

    const gaps = missingSeriesInstallments({ books, total, installments: cached })
      .filter((n) => !cached[n]?.title)
    if (!gaps.length || aiAttemptedRecently(series.name)) continue

    markAiAttempt(series.name)
    const resolved = await resolveGapsWithAi({
      seriesName: series.name,
      cached,
      missing: gaps,
      seedBooks: books,
    })
    if (!Object.keys(resolved).length) continue

    const merged = { ...cached, ...resolved }
    writeCache(series.name, merged)
    setStoreEntry(normalizeSeriesKey(series.name), merged)
    return `named:${series.name}`
  }

  return null
}

// Find the first series holding suggestions that are missing a cover, author or
// year, fill a couple of them from the cross-checked metadata engine, and write
// the result back to the device so it is there on the next open.
const topUpSuggestionDetails = async (seriesList) => {
  const store = useSuggestionsStore()

  for (const series of seriesList) {
    const cached = readCacheRaw(series?.name)
    if (!cached) continue

    const now = Date.now()
    const gaps = Object.keys(cached)
      .filter((installment) => {
        const entry = cached[installment]
        // Nothing to search by without a title.
        if (!entry?.title) return false
        // A lookup that already came back without the cover or year waits
        // before it is asked again. Retrying every cycle with no pause kept the
        // same two unfillable cards at the head of the queue forever, and
        // nothing behind them was ever looked up.
        const displayDue = installmentNeedsDetails(entry)
          && (!entry?.detailsCheckedAt || now - entry.detailsCheckedAt > DISPLAY_RETRY_MS)
        return displayDue || suggestionNeedsFullDetails(entry, now)
      })
      .slice(0, DETAIL_BATCH)
    if (!gaps.length) continue

    let changed = false
    for (const installment of gaps) {
      const entry = cached[installment]
      if (!entry?.title) continue
      try {
        const results = await fetchBookMetadataResults(
          entry.title,
          entry.author || undefined,
          undefined,
          { light: true },
        )
        // Same guard the automatic backfill uses: never accept another book's
        // details just because the search returned something — and scan every
        // result for the real match, not just the first.
        const top = bestResultForInstallment(entry, results)
        if (!top) {
          // Stamp the miss so the synopsis lookup waits a week before asking
          // again (the four display fields keep their own every-cycle retry).
          cached[installment] = { ...entry, detailsCheckedAt: Date.now() }
          changed = true
          continue
        }
        // The same lookup also carries the synopsis, genre and rating — keep
        // them, so tapping the suggestion later needs no request at all.
        cached[installment] = applyResultToSuggestion({
          ...entry,
          author: entry.author || top.author || null,
          cover: entry.cover || top.cover || null,
          year: entry.year || Number(top.publishYear) || null,
        }, top)
        changed = true
      } catch {
        // Source down or throttled — try again on a later cycle.
      }
    }

    if (!changed) continue
    writeCache(series.name, cached)
    setStoreEntry(normalizeSeriesKey(series.name), cached)
    return `detailed:${series.name}`
  }

  return null
}
