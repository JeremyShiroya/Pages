// On-device metadata pipeline for native (Capacitor) builds.
//
// The full server pipeline in server/api/books/metadata.get.ts cannot run on
// the phone (no Nuxt server in the bundled app), but its core providers —
// Goodreads, Google Books, Kobo, Open Library, Internet Archive — are plain
// fetch + cheerio code with no Node dependencies, so we run them directly in
// the WebView. CapacitorHttp (capacitor.config.ts) proxies fetch through the
// native HTTP stack, which bypasses CORS and lets the scraper headers through.
//
// Publisher-site crawling and Groq verification stay server-only: the first
// is too slow for a phone, the second would ship the API key in the APK.
// This module is dynamically imported so the web bundle never carries cheerio.

import { useRuntimeConfig } from '#app'
import { searchGoodreads, scrapeGoodreadsBook, fetchGoodreadsSeriesBooks } from '~/server/utils/goodreadsScraper'
import { searchGoogleBooks, setGoogleBooksApiKey } from '~/server/utils/googleBooksApi'
import { searchInternetArchive } from '~/server/utils/internetArchiveApi'
import { searchOpenLibrary } from '~/server/utils/openLibraryApi'
import { searchHardcover } from '~/server/utils/hardcoverApi'
import { searchWikidata } from '~/server/utils/wikidataApi'
import { searchOpenAlex } from '~/server/utils/openAlexApi'
import { searchLibraryOfCongress } from '~/server/utils/libraryOfCongressApi'
import { searchKobo, scrapeKoboBook } from '~/server/utils/koboScraper'
import { buildMetadataResults } from '~/server/utils/metadataAggregator'
import { searchKnownPublisherSites, searchPublisherMetadata } from '~/server/utils/publisherMetadata'
import { settleUntilEnough, once } from '~/server/utils/lookupTiming'
import { metadataPlan, fieldsStillMissing, fallbackProviders } from '~/utils/metadataPlan'
import { normalizeMetadataText } from '~/utils/metadataIdentity'

// The providers live in server/utils and cannot read Nuxt's runtime config
// themselves, so hand the Books key down before any lookup runs. Without this
// the phone falls back to the shared anonymous project, whose daily quota is
// routinely already spent by other callers.
let _googleKeyApplied = false

function applyGoogleBooksKey() {
  if (_googleKeyApplied) return
  try {
    const key = useRuntimeConfig()?.public?.googleBooksApiKey
    if (key) setGoogleBooksApiKey(key)
    _googleKeyApplied = true
  } catch {
    // Outside a Nuxt context (tests, early startup) — the server-side
    // process.env path still applies, and the next call retries.
  }
}

async function withTimeout(task, fallback, timeoutMs) {
  let timeoutId
  try {
    return await Promise.race([
      task,
      new Promise((resolve) => {
        timeoutId = setTimeout(() => resolve(fallback), timeoutMs)
      }),
    ])
  } catch {
    return fallback
  } finally {
    if (timeoutId) clearTimeout(timeoutId)
  }
}

const asSource = (source) => (result) => ({
  id: result.url || result.id || `${source}:${result.title}:${result.author || ''}`,
  source,
  title: result.title ?? null,
  author: result.author ?? null,
  cover: result.cover ?? null,
  blurb: result.blurb ?? null,
  series: result.series ?? null,
  seriesInstallment: result.seriesInstallment ?? null,
  seriesTotal: result.seriesTotal ?? null,
  genre: result.genre ?? null,
  genreTags: result.genreTags ?? null,
  publishYear: result.publishYear ?? null,
  publisher: result.publisher ?? null,
  webReview: result.webReview ?? null,
})

const goodreadsSourceFrom = (search, details) => ({
  id: search.url,
  source: 'goodreads',
  title: details?.title ?? search.title ?? null,
  author: details?.author ?? search.author ?? null,
  cover: details?.cover ?? search.cover ?? null,
  blurb: details?.blurb ?? null,
  series: details?.series ?? search.series ?? null,
  seriesInstallment: details?.seriesInstallment ?? search.seriesInstallment ?? null,
  seriesTotal: details?.seriesTotal ?? search.seriesTotal ?? null,
  genre: details?.genre ?? null,
  genreTags: details?.genreTags ?? null,
  publishYear: details?.publishYear ?? null,
  publisher: details?.publisher ?? null,
  webReview: details?.webReview ?? search.webReview ?? null,
})

// Goodreads search results ALREADY carry title, author, cover and series; the
// per-book scrape only adds blurb/genre/year. On a slow connection a book page
// can take ~9s, so scraping several in parallel blew the old 15s budget and the
// timeout discarded everything — including the perfectly good search results.
// That was the main reason metadata "didn't work" on a real phone. Now the
// search results are the baseline and detail scrapes only enrich them.
async function getGoodreadsSources(title, author, { detailLimit = 2 } = {}) {
  const searchResults = await withTimeout(searchGoodreads(title, author), [], 25000)
  if (!searchResults.length) return []

  // Two, not four: each is a ~900KB page, and the extra pair added latency and
  // memory pressure for fields the search already mostly provides. A targeted
  // background lookup reads one page: the first hit whose title is the one
  // asked for (not a companion or summary edition that ranked above it).
  const wanted = normalizeMetadataText(String(title || '').split(/\s*[:—]\s*/)[0])
  const titleFits = (item) => normalizeMetadataText(item?.title).startsWith(wanted)
  const candidates = detailLimit === 1
    ? [searchResults.find(titleFits) || searchResults[0]]
    : searchResults.slice(0, detailLimit)
  const details = await withTimeout(
    Promise.allSettled(candidates.map((item) => scrapeGoodreadsBook(item.url, item))),
    [],
    25000,
  )

  return candidates.map((search, index) => {
    const entry = details[index]
    const scraped = entry?.status === 'fulfilled' ? entry.value : null
    return goodreadsSourceFrom(search, scraped)
  })
}

async function getKoboSources(title, author) {
  const koboUrls = await withTimeout(searchKobo(title, author), [], 7000)
  const koboDetails = await withTimeout(
    Promise.allSettled(koboUrls.slice(0, 4).map((url) => scrapeKoboBook(url))),
    [],
    7000,
  )
  return koboDetails
    .filter((entry) => entry.status === 'fulfilled' && entry.value !== null)
    .map((entry) => asSource('kobo')(entry.value))
}

const fromPublisher = (result) => ({
  id: result.id,
  source: 'publisher',
  title: result.title ?? null,
  author: result.author ?? null,
  cover: result.cover ?? null,
  blurb: result.blurb ?? null,
  series: null,
  seriesInstallment: null,
  seriesTotal: null,
  genre: null,
  publishYear: null,
  publisher: result.publisher ?? null,
  searchedPublisher: result.searchedPublisher,
  publisherSite: result.publisherSite,
})

function uniquePublishers(sources) {
  const seen = new Set()
  const publishers = []

  for (const source of sources) {
    const publisher = source.publisher?.trim()
    if (!publisher) continue
    const key = publisher.toLowerCase().replace(/[^a-z0-9]+/g, '')
    if (!key || seen.has(key)) continue
    seen.add(key)
    publishers.push(publisher)
  }

  return publishers.slice(0, 4)
}

// Every field a reader sees is filled for the book that was asked for, so more
// sources can only add alternatives.
function answersTheLookup(results) {
  const top = results?.[0]
  return Boolean(top?.title && top.author && top.cover && top.blurb && top.publishYear && top.genre)
}

// Mirrors the publisher stage of server/api/books/metadata.get.ts: try the
// publisher names found in provider records first, then research the major
// publisher sites directly.
async function getPublisherSources(title, author, publisherCandidates, onProgress, { light = false, early = null, complete = false } = {}) {
  const relayProgress = (event) => {
    onProgress?.({ type: 'step', id: event.stage, status: event.status, detail: event.message })
  }

  let publisherSources = []
  if (publisherCandidates.length) {
    onProgress?.({ type: 'step', id: 'publisherSearch', status: 'active', detail: 'Finding official publisher book pages' })
    // The search on the names the fast catalogs returned is already running
    // (see `early` below). A book that is already complete gives it a few more
    // seconds; an incomplete one gives it the full budget.
    if (early) publisherSources = await withTimeout(early.results, [], complete ? 2500 : 12000)
    const untried = publisherCandidates.filter((name) => !early?.names.includes(name))
    if (!publisherSources.length && untried.length && !complete) {
      publisherSources = await withTimeout(
        searchPublisherMetadata(title, author, untried, { onProgress: relayProgress }),
        [],
        12000,
      ).then((results) => results.map(fromPublisher))
    }
  }

  // The blind crawl of major publisher sites is the slowest stage by far: on a
  // real phone it was the difference between a 20s and a 35s lookup. It does
  // find extra options, so an interactive "Fetch Metadata" (where the user is
  // watching and wants the best result) still runs it. Bulk/background work
  // passes `light` and skips it — at ~300 books those 15s each are the
  // difference between a ~2 hour and a ~3 hour sweep.
  // It is also skipped when the catalogs already filled every field.
  if (!complete && !publisherSources.length && (publisherCandidates.length || !light)) {
    onProgress?.({
      type: 'step',
      id: 'publisherSearch',
      status: 'active',
      detail: publisherCandidates.length
        ? 'Publisher-name lookup found no book page; researching major publisher sites by title and author'
        : 'Searching major publisher websites directly',
    })
    publisherSources = await withTimeout(
      searchKnownPublisherSites(title, author, { onProgress: relayProgress }),
      [],
      12000,
    ).then((results) => results.map(fromPublisher))
  }

  onProgress?.({
    type: 'step',
    id: 'publisherSearch',
    status: publisherSources.length ? 'success' : (complete ? 'skipped' : 'error'),
    detail: publisherSources.length
      ? 'Found publisher-site metadata'
      : (complete ? 'The catalogs already had every detail' : 'No matching publisher book page was found'),
  })
  onProgress?.({
    type: 'step',
    id: 'publisherScrape',
    status: publisherSources.length ? 'success' : (complete ? 'skipped' : 'error'),
    detail: publisherSources.length
      ? `Scraped ${publisherSources.length} publisher result${publisherSources.length === 1 ? '' : 's'}`
      : 'Publisher pages could not be scraped or did not match this book',
  })

  return publisherSources
}

export async function fetchBookMetadataOnDevice(title, author, publisher, options = {}) {
  applyGoogleBooksKey()
  const onProgress = options.onProgress
  const light = options.light === true
  const skipGoodreads = options.skipGoodreads === true
  onProgress?.({
    type: 'step',
    id: 'core',
    status: 'active',
    detail: 'Searching Hardcover, Google Books, Open Library, Wikidata, and providers from this device',
  })

  // Background lookups say which fields they need (utils/metadataPlan.js):
  // the fast catalogs plus each field's primary provider run first, and the
  // fallbacks only for a field that is still empty afterwards.
  const plan = metadataPlan({ needs: options.needs, skipGoodreads })
  // A targeted lookup only needs the best Goodreads match's page.
  const goodreadsDetails = plan.targeted ? 1 : 2
  const providers = {
    hardcover: () => withTimeout(searchHardcover(title, author), [], 5000),
    openLibrary: () => withTimeout(searchOpenLibrary(title, author), [], 11000).then((list) => list.map(asSource('openLibrary'))),
    googleBooks: () => withTimeout(searchGoogleBooks(title, author), [], 9000).then((list) => list.map(asSource('googleBooks'))),
    wikidata: () => withTimeout(searchWikidata(title, author), [], 5000),
    openAlex: () => withTimeout(searchOpenAlex(title, author), [], 5000),
    libraryOfCongress: () => withTimeout(searchLibraryOfCongress(title, author), [], 5000),
    internetArchive: () => withTimeout(searchInternetArchive(title, author), [], 9000).then((list) => list.map(asSource('internetArchive'))),
    kobo: () => getKoboSources(title, author),
    goodreads: () => getGoodreadsSources(title, author, { detailLimit: goodreadsDetails }),
  }
  const found = {}
  const run = async (names, graceFor = () => null) => {
    await settleUntilEnough(names.map((name) => providers[name]()
      .catch(() => [])
      .then((list) => { found[name] = list || [] })), graceFor)
    names.forEach((name) => { found[name] ||= [] })
  }
  const merged = () => buildMetadataResults(title, author, {
    goodreadsSources: found.goodreads || [],
    googleBooksSources: found.googleBooks || [],
    internetArchiveSources: found.internetArchive || [],
    openLibrarySources: found.openLibrary || [],
    koboSources: found.kobo || [],
    publisherSources: [],
    hardcoverSources: found.hardcover || [],
    wikidataSources: found.wikidata || [],
    openAlexSources: found.openAlex || [],
    libraryOfCongressSources: found.libraryOfCongress || [],
  })

  // The publisher stage used to begin only after the slowest catalog. The names
  // it needs come from the fast ones, so it starts as soon as those answer.
  const startPublishers = once(() => {
    const names = uniquePublishers([
      ...(publisher ? [{ publisher }] : []),
      ...(found.googleBooks || []),
      ...(found.openLibrary || []),
      ...(found.internetArchive || []),
    ])
    if (!names.length) return null
    return {
      names,
      results: searchPublisherMetadata(title, author, names)
        .then((results) => results.map(fromPublisher))
        .catch(() => []),
    }
  })
  let earlyPublishers = null

  await run(['hardcover', 'openLibrary', 'googleBooks', ...plan.first], () => {
    if (plan.targeted) return null
    if (!light && !earlyPublishers && found.googleBooks && found.openLibrary) earlyPublishers = startPublishers()
    if (!answersTheLookup(merged())) return null
    // Complete already: the stragglers get a moment. Goodreads gets longer,
    // because the rating and the series usually come from nowhere else.
    return found.goodreads || skipGoodreads ? 1200 : 12000
  })
  if (plan.targeted) {
    const fallback = fallbackProviders(plan, fieldsStillMissing(merged(), plan.needs), Object.keys(found))
    if (fallback.length) await run(fallback)
  }

  const hardcoverSources = found.hardcover || []
  const wikidataSources = found.wikidata || []
  const openAlexSources = found.openAlex || []
  const libraryOfCongressSources = found.libraryOfCongress || []
  const internetArchiveSources = found.internetArchive || []
  const openLibrarySources = found.openLibrary || []
  const googleBooksSources = found.googleBooks || []
  const koboSources = found.kobo || []
  const goodreadsSources = found.goodreads || []

  const coreCount = hardcoverSources.length
    + wikidataSources.length
    + openAlexSources.length
    + libraryOfCongressSources.length
    + internetArchiveSources.length
    + openLibrarySources.length
    + googleBooksSources.length
    + koboSources.length
    + goodreadsSources.length
  onProgress?.({
    type: 'step',
    id: 'core',
    status: coreCount ? 'success' : 'error',
    detail: coreCount
      ? `Found ${coreCount} source result${coreCount === 1 ? '' : 's'}`
      : 'No metadata providers returned results',
  })

  onProgress?.({ type: 'step', id: 'publisherName', status: 'active', detail: 'Reading publisher fields from returned metadata' })
  const publisherCandidates = uniquePublishers([
    ...(publisher ? [{ publisher }] : []),
    ...hardcoverSources,
    ...googleBooksSources,
    ...openLibrarySources,
    ...wikidataSources,
    ...openAlexSources,
    ...libraryOfCongressSources,
    ...internetArchiveSources,
    ...koboSources,
    ...goodreadsSources,
  ])
  onProgress?.({
    type: 'step',
    id: 'publisherName',
    status: publisherCandidates.length ? 'success' : 'skipped',
    detail: publisherCandidates.length
      ? `Trying ${publisherCandidates.join(', ')}`
      : 'No publisher field was found; researching major publisher sites by title and author',
  })

  const complete = !publisher && answersTheLookup(merged())
  const publisherSources = light ? [] : await getPublisherSources(title, author, publisherCandidates, onProgress, {
    light,
    early: earlyPublishers || startPublishers(),
    complete,
  })

  onProgress?.({ type: 'step', id: 'merge', status: 'active', detail: 'Combining provider and publisher metadata' })
  const results = buildMetadataResults(title, author, {
    goodreadsSources,
    googleBooksSources,
    internetArchiveSources,
    openLibrarySources,
    koboSources,
    publisherSources,
    hardcoverSources,
    wikidataSources,
    openAlexSources,
    libraryOfCongressSources,
  })
  onProgress?.({
    type: 'step',
    id: 'merge',
    status: results.length ? 'success' : 'error',
    detail: results.length
      ? `Prepared ${results.length} metadata option${results.length === 1 ? '' : 's'}`
      : 'No metadata options could be prepared',
  })

  return results
}

import { fetchHardcoverSeriesRoster } from '~/server/utils/hardcoverApi'

export async function fetchSeriesBooksOnDevice(seedTitle, author, seriesName) {
  try {
    const hardcoverRoster = await withTimeout(fetchHardcoverSeriesRoster(seriesName || seedTitle, seedTitle), { series: null, books: [] }, 6000)
    if (hardcoverRoster.books?.length) {
      return hardcoverRoster
    }
  } catch {}
  return withTimeout(fetchGoodreadsSeriesBooks(seedTitle, author, seriesName), { series: null, books: [] }, 25000)
}

// On-device port of server/api/books/series-order.get.ts: ask the configured
// model which books a series contains, for the case the Goodreads series page
// (the only scrapeable source that can enumerate a series) is rate-limiting
// this device. Returns CANDIDATES only — useSeriesSuggestions verifies every
// proposed title against the real providers before storing anything.
//
// The key comes from public runtime config because the bundled app has no
// server to keep it behind, exactly like the Books key above. When it is not
// set, this returns nothing and the roster stays the only source.
// `config` comes from the caller, because useRuntimeConfig() cannot be read this
// far from a Nuxt context — see the note in useSeriesSuggestions. Reading it
// here is only a fallback for a caller that still has a live instance.
export async function enumerateSeriesOnDevice({ seriesName, author, anchors, missing, config }) {
  const { enumerateSeriesWithAi } = await import('~/server/utils/aiSeriesEnumerator')

  let resolved = config?.apiKey ? config : null
  if (!resolved) {
    let publicConfig
    try {
      publicConfig = useRuntimeConfig()?.public
    } catch {
      publicConfig = null
    }
    if (!publicConfig?.aiSeriesApiKey) return { books: [], provider: null, anchored: false }
    resolved = {
      provider: publicConfig.aiSeriesProvider,
      apiKey: publicConfig.aiSeriesApiKey,
      model: publicConfig.aiSeriesModel,
    }
  }

  const provider = String(resolved.provider || '').toLowerCase() === 'groq' ? 'groq' : 'gemini'
  const apiKey = resolved.apiKey
  const model = resolved.model
    // Evergreen alias: pinned Gemini versions retire and 404 on new keys.
    || (provider === 'groq' ? 'llama-3.3-70b-versatile' : 'gemini-flash-latest')

  return withTimeout(
    enumerateSeriesWithAi({
      seriesName,
      author,
      anchors,
      missing,
      config: { provider, apiKey, model },
    }),
    { books: [], provider: null, anchored: false },
    20000,
  )
}

// On-device port of server/api/books/series-total.get.ts.
export async function fetchSeriesTotalOnDevice(title, author) {
  const searchResults = await withTimeout(searchGoodreads(title, author), [], 15000)
  const details = await Promise.allSettled(
    searchResults.slice(0, 3).map((result) => scrapeGoodreadsBook(result.url, result)),
  )

  return details
    .filter((entry) => entry.status === 'fulfilled' && entry.value !== null)
    .map((entry) => entry.value)
    .filter((result) => result.series && Number(result.seriesTotal) > 0)
    .map((result) => ({
      title: result.title,
      author: result.author,
      series: result.series,
      seriesInstallment: result.seriesInstallment,
      seriesTotal: result.seriesTotal,
    }))
}
