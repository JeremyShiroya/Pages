// Which metadata providers a lookup should ask, from the fields it is trying to
// fill. Shared by the server pipeline (server/api/books/metadata.get.ts) and the
// on-device one (composables/useDeviceMetadataSearch.js).
//
// A lookup with no `needs` (the interactive "Fetch metadata" button) asks every
// provider, as before. A background lookup passes the fields the book is
// missing, and runs in two stages:
//   1. the three fast catalogs (always: they establish the book's identity and
//      cross-check each other) plus the providers that are the PRIMARY source
//      for a needed field — Goodreads for ratings, series and genre shelves;
//   2. only if a needed field is still empty after stage 1, the fallback
//      providers that can supply that field.
// So a book missing only its page year never waits on Kobo's four scrapes or a
// Goodreads search, while a field the fast catalogs can't fill still reaches
// every provider that could fill it.

export const CORE_PROVIDERS = ['hardcover', 'openLibrary', 'googleBooks']
export const OPTIONAL_PROVIDERS = ['goodreads', 'kobo', 'wikidata', 'openAlex', 'libraryOfCongress', 'internetArchive']

const SERIES_SOURCES = { first: ['goodreads'], then: ['kobo', 'wikidata'] }

const FIELD_SOURCES = {
  author: { first: [], then: ['goodreads', 'internetArchive'] },
  blurb: { first: [], then: ['goodreads', 'kobo'] },
  cover: { first: [], then: ['goodreads', 'kobo', 'internetArchive'] },
  publishYear: { first: [], then: ['wikidata', 'libraryOfCongress', 'openAlex', 'internetArchive'] },
  // Goodreads' voted shelves are what lets the genre mind tell a thriller
  // from a mystery; catalog subjects alone often can't.
  genre: { first: ['goodreads'], then: ['kobo', 'libraryOfCongress', 'internetArchive'] },
  goodreadsRating: { first: ['goodreads'], then: [] },
  series: SERIES_SOURCES,
  seriesInstallment: SERIES_SOURCES,
  seriesTotal: SERIES_SOURCES,
}

export const KNOWN_NEEDS = Object.keys(FIELD_SOURCES)

// Accepts an array or a comma-separated string (the server's query param).
// Returns null for "no needs given" — the full lookup.
export function normalizeNeeds(needs) {
  if (needs === undefined || needs === null || needs === '') return null
  const list = (Array.isArray(needs) ? needs : String(needs).split(','))
    .map((field) => String(field).trim())
    .filter((field) => KNOWN_NEEDS.includes(field))
  return [...new Set(list)].sort()
}

const without = (list, skip) => list.filter((name) => !skip.has(name))

export function metadataPlan({ needs, skipGoodreads = false } = {}) {
  const list = normalizeNeeds(needs)
  const skip = new Set(skipGoodreads ? ['goodreads'] : [])
  if (!list) {
    return { targeted: false, needs: null, first: without(OPTIONAL_PROVIDERS, skip), skip }
  }
  const first = new Set()
  for (const field of list) FIELD_SOURCES[field].first.forEach((name) => first.add(name))
  return { targeted: true, needs: list, first: without([...first], skip), skip }
}

const filled = (result, field) => {
  if (!result) return false
  switch (field) {
    case 'goodreadsRating': {
      const review = result.webReview
      if (!review) return false
      if (typeof review === 'object') return Number(review.rating) > 0
      return true
    }
    case 'genre':
      // A genre the mind was unsure of is worth a second opinion.
      return Boolean(result.genre) && !(Number(result.genreConfidence) > 0 && Number(result.genreConfidence) < 0.5)
    case 'series':
      // A series-aware source saying "standalone" answers the question too.
      return Boolean(result.series) || result.seriesStatus === 'standalone'
    default:
      return result[field] !== null && result[field] !== undefined && result[field] !== ''
  }
}

// The needed fields the best result still lacks after a stage.
export function fieldsStillMissing(results, needs) {
  const list = normalizeNeeds(needs) || []
  const top = Array.isArray(results) ? results[0] : null
  if (!top) return list
  return list.filter((field) => !filled(top, field))
}

// Stage-2 providers: the fallbacks for whatever is still missing, minus what
// already ran or was skipped.
export function fallbackProviders(plan, missing, alreadyRan = []) {
  if (!plan?.targeted || !missing?.length) return []
  const ran = new Set(alreadyRan)
  const out = new Set()
  for (const field of missing) {
    const sources = FIELD_SOURCES[field]
    if (!sources) continue
    for (const name of [...sources.first, ...sources.then]) {
      if (!ran.has(name) && !plan.skip.has(name)) out.add(name)
    }
  }
  return [...out]
}

// Can a cached answer from a broader lookup stand in for this plan? Only if
// every primary provider the plan wants actually answered in it: a "full"
// server lookup skips Goodreads when the catalogs are confident, and that
// answer would leave a missing rating or series unfilled.
export function answerCoversPlan(results, plan) {
  if (!Array.isArray(results) || !results.length) return false
  if (!plan?.targeted) return true
  const tags = new Set(results.flatMap((result) => (Array.isArray(result?.sourceTags) ? result.sourceTags : [])))
  // Untagged results predate source tagging: they came from a full lookup.
  if (!tags.size) return true
  return plan.first.every((name) => tags.has(name))
}

// A short, stable label for caching: two lookups with the same plan may share
// an answer; a full lookup's answer serves any plan.
export function planCacheSuffix(plan) {
  if (!plan?.targeted) return plan?.skip?.has('goodreads') ? 'nogr' : 'full'
  return `needs=${plan.needs.join('+')}${plan.skip.has('goodreads') ? ':nogr' : ''}`
}
