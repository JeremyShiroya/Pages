import { metadataEligible, metadataCandidateMatches, normalizeMetadataText, selectMetadataCandidate, seriesAwareSourceConsulted } from './metadataPolicy'
import { reactive, readonly } from 'vue'
import { fetchBookMetadataResults } from '~/composables/useBookMetadataSearch'
import { mergeMetadataIntoBook } from '~/composables/useDeviceLibrarySync'
import { reconcileAndRepairBookSeries } from '~/composables/useSeriesRepair'
import { isSeriesRepairProtected } from '~/composables/seriesMutationGuard'
import { seriesMembership } from '~/utils/bookSeriesState'
import { cleanGenreValue, genreNeedsUpgrade, GENRE_MIND_VERSION } from '~/utils/genreIntelligence'

// Library-wide metadata backfill & Series Reconciliation used by Settings → Storage.

export function needsSeriesLookup(book) {
  if (!metadataEligible(book)) return false
  return seriesMembership(book) === 'unknown'
}

export function missingMetadataFields(book) {
  if (!metadataEligible(book)) return []
  if (!book?.title) return []
  const missing = []

  for (const field of ['author', 'blurb', 'genre']) {
    if (!String(book[field] ?? '').trim()) missing.push(field)
  }
  // A genre written before the genre mind ("Husbands, Police") is looked up
  // again once, so it can be replaced by a real primary + secondary genres.
  if (genreNeedsUpgrade(book)) missing.push('genre')
  if (!book.publishYear) missing.push('publishYear')
  // A cover the user removed (Remove Cover locks it) is not "missing".
  const coverLocked = book.userDefined === true || book.userDefined?.cover === true
  if (!coverLocked && (!book.cover || String(book.cover).startsWith('data:image/svg+xml'))) missing.push('cover')
  if (!book.webReview || !(Number(book.webReview.rating) > 0)) missing.push('goodreadsRating')

  if (needsSeriesLookup(book)) {
    missing.push('series')
  } else if (String(book.series ?? '').trim()) {
    if (!book.seriesInstallment) missing.push('seriesInstallment')
    if (!(Number(book.seriesTotal) > 0)) missing.push('seriesTotal')
  }

  return missing
}

export function bookNeedsMetadata(book) {
  return missingMetadataFields(book).length > 0
}

// ── What a lookup could not find ────────────────────────────────────────────
// A field no source has (a rating for an obscure book, a year for a pamphlet)
// used to be asked for again every 24 hours, forever. Each completed lookup now
// records the fields it asked for and still could not fill, and that field
// waits longer each time: 1 day, then 7, then 30. A field that gets filled
// drops its record; a new title or author starts the record over, since the
// lookup will be for a different book.
const DAY_MS = 24 * 60 * 60 * 1000
const MISS_BACKOFF_MS = [DAY_MS, 7 * DAY_MS, 30 * DAY_MS]

export const missBackoffMs = (count) => MISS_BACKOFF_MS[Math.min(Math.max(Number(count) || 1, 1), MISS_BACKOFF_MS.length) - 1]

const missKey = (book) => `${normalizeMetadataText(book?.title)}|${normalizeMetadataText(book?.author)}`

const currentMisses = (book) => (
  book?.metaMisses && book.metaMisses.key === missKey(book) ? (book.metaMisses.fields || {}) : {}
)

// The missing fields worth asking about now.
export function dueMissingFields(book, now = Date.now()) {
  const misses = currentMisses(book)
  return missingMetadataFields(book).filter((field) => {
    const miss = misses[field]
    return !miss || now - (Number(miss.at) || 0) >= missBackoffMs(miss.n)
  })
}

export function bookHasDueMetadata(book, now = Date.now()) {
  return dueMissingFields(book, now).length > 0
}

// Update the record after a completed lookup. `asked` is the list of fields the
// lookup was for; others keep their record untouched.
export function recordMetadataMisses(record, { asked = null, now = Date.now() } = {}) {
  const still = new Set(missingMetadataFields(record))
  const previous = currentMisses(record)
  const fields = {}
  for (const [field, miss] of Object.entries(previous)) {
    if (still.has(field)) fields[field] = miss
  }
  for (const field of asked || [...still]) {
    if (!still.has(field)) continue
    fields[field] = { n: (Number(previous[field]?.n) || 0) + 1, at: now }
  }
  if (Object.keys(fields).length) record.metaMisses = { key: missKey(record), fields }
  else record.metaMisses = null
  return record
}

export const metadataResultMatchesBook = metadataCandidateMatches
export const bestMetadataResultForBook = selectMetadataCandidate

export function markMetadataCheck(book, { now = Date.now(), lookedUp = true, asked = null } = {}) {
  const record = { ...book }
  // The lookup found the book but no genre evidence: settle for the old value,
  // cleaned of themes and places, rather than asking again every day.
  if (lookedUp && genreNeedsUpgrade(record)) {
    record.genre = cleanGenreValue(record.genre).join(', ')
    record.genreVersion = GENRE_MIND_VERSION
  }
  recordMetadataMisses(record, { asked, now })
  const missing = missingMetadataFields(record)
  if (!missing.length && lookedUp) {
    record.metaCompleteAt = now
    record.metaCheckedAt = now
  } else {
    delete record.metaCompleteAt
    record.metaCheckedAt = now
  }
  return record
}

export function friendlyMetadataFailure(error) {
  const message = String(error?.message || error || '').trim()
  if (/light is not defined|is not defined|referenceerror/i.test(message)) {
    return 'The metadata lookup hit an app error. Please update and try again.'
  }
  if (/failed with \d+|request failed|fetch failed|network|timeout|timed out/i.test(message)) {
    return 'The metadata sources could not be reached. Try again when the connection is steady.'
  }
  return 'Details are not available from the metadata sources yet.'
}

export function applyMetadataResult(book, meta, { didLookup = true, isLightPass = false } = {}) {
  const hadNoSeries = !String(book?.series ?? '').trim()
  const merged = mergeMetadataIntoBook(book, meta)
  const stillNoSeries = !String((merged || book).series ?? '').trim()

  // "No series" only means something when a source that REPORTS series
  // (Goodreads, Hardcover, Kobo, Wikidata) took part. A result built from
  // Google Books / Open Library alone has no series because those sources
  // never say — that is silence, not a standalone. (Results without source
  // tags predate tagging and are trusted as before.)
  const seriesAware = seriesAwareSourceConsulted(meta)

  const resolveStandalone = didLookup && !isLightPass && hadNoSeries && stillNoSeries && !book?.seriesChecked
    && seriesAware
    && metadataCandidateMatches(book, meta) && meta?.seriesStatus === 'standalone'

  if (!merged && !resolveStandalone) return { record: null, filled: false }
  const record = { ...(merged || book) }
  if (resolveStandalone) { record.seriesChecked = true; record.seriesStatus = 'standalone' }
  return { record, filled: !!merged }
}

export async function unmarkFalseStandalones(books, updateBook) {
  const falseStandalones = (books || []).filter((book) => metadataEligible(book) && seriesMembership(book) === 'unknown')
  for (const book of falseStandalones) {
    if (isSeriesRepairProtected(book)) continue
    await updateBook({ ...book, seriesChecked: false, metaCheckedAt: 0 }, {
      automaticSeriesRepair: true,
      allowMetadata: true,
      source: 'standalone-recheck',
    })
  }
}

/**
 * Two-Pass Sweep:
 * Pass 1: Missing metadata empty-field backfill
 * Pass 2: Full-library Series Reconciliation & Safe Repair Pass
 */
export async function backfillLibraryMetadata({ books, updateBook, onProgress, shouldStop, searchFn } = {}) {
  const allBooks = Array.isArray(books) ? books : []
  const failures = []
  const diagnostics = []

  let updated = 0
  let repairedCount = 0
  let protectedCount = 0
  let lowConfidenceCount = 0
  let unchangedCount = 0

  const totalSteps = allBooks.length
  const fetcher = searchFn || fetchBookMetadataResults

  for (let index = 0; index < allBooks.length; index += 1) {
    if (shouldStop?.()) break
    const book = allBooks[index]
    onProgress?.({ current: index + 1, total: totalSteps, title: book.title })

    if (!metadataEligible(book)) {
      diagnostics.push({ bookId: book.id, title: book.title, decision: 'SKIPPED', reason: 'PDF sorting: personal or undecided file; use its edit page to change its type.' })
      continue
    }
    try {
      // Step 1: Missing non-series metadata pass (cover, blurb, genre, publishYear)
      const results = await fetcher(book.title, book.author || undefined, undefined, { light: false, force: true })
      const match = bestMetadataResultForBook(book, results)
      const { record: backfilledRecord, filled } = applyMetadataResult(book, match, { didLookup: !!match, isLightPass: true })
      
      if (filled) updated += 1

      // Step 2: Series Reconciliation & Repair Pass against original book state
      const repairResult = reconcileAndRepairBookSeries(book, match ? [match] : [])
      
      const diagEntry = {
        bookId: book.id,
        title: book.title,
        previousState: repairResult.previousState,
        proposedState: repairResult.proposedState,
        confidence: repairResult.confidence,
        confidenceByField: repairResult.confidenceByField,
        evidenceSources: repairResult.evidenceSources,
        decision: repairResult.decision,
        reason: repairResult.reason,
      }
      diagnostics.push(diagEntry)

      if (repairResult.decision === 'PROTECTED') {
        protectedCount += 1
        if (backfilledRecord) {
          await updateBook(markMetadataCheck(backfilledRecord), { automaticMetadata: true })
        }
      } else if (repairResult.decision === 'LOW_CONFIDENCE') {
        lowConfidenceCount += 1
        if (backfilledRecord) {
          await updateBook(markMetadataCheck(backfilledRecord), { automaticMetadata: true })
        }
      } else if (repairResult.decision === 'UNCHANGED') {
        unchangedCount += 1
        if (backfilledRecord) {
          await updateBook(markMetadataCheck(backfilledRecord), { automaticMetadata: true })
        }
      } else if (repairResult.decision === 'REPAIRED') {
        repairedCount += 1
        const combinedRecord = backfilledRecord
          ? {
              ...backfilledRecord,
              series: repairResult.record.series,
              seriesInstallment: repairResult.record.seriesInstallment,
              seriesTotal: repairResult.record.seriesTotal,
              seriesChecked: true,
            }
          : repairResult.record
        await updateBook(markMetadataCheck(combinedRecord), { automaticMetadata: true })
      }
    } catch (error) {
      failures.push({ id: book.id, title: book.title, reason: friendlyMetadataFailure(error) })
      diagnostics.push({
        bookId: book.id,
        title: book.title,
        previousState: { series: book.series, seriesInstallment: book.seriesInstallment, seriesTotal: book.seriesTotal, seriesChecked: Boolean(book.seriesChecked) },
        proposedState: { series: book.series, seriesInstallment: book.seriesInstallment, seriesTotal: book.seriesTotal, seriesChecked: Boolean(book.seriesChecked) },
        confidence: 0,
        evidenceSources: [],
        decision: 'FAILED',
        reason: friendlyMetadataFailure(error),
      })
    }
  }

  return {
    total: allBooks.length,
    updated,
    searched: allBooks.length - diagnostics.filter((d) => d.decision === 'SKIPPED').length,
    skipped: diagnostics.filter((d) => d.decision === 'SKIPPED').length,
    repairedCount,
    protectedCount,
    lowConfidenceCount,
    unchangedCount,
    failures,
    diagnostics,
  }
}

const backfillState = reactive({
  running: false,
  finished: false,
  current: 0,
  total: 0,
  currentTitle: '',
  updated: 0,
  repairedCount: 0,
  protectedCount: 0,
  lowConfidenceCount: 0,
  unchangedCount: 0,
  failures: [],
  diagnostics: [],
})

let _stopRequested = false
let _runPromise = null

export const useLibraryBackfill = () => ({
  state: readonly(backfillState),
  start: startLibraryBackfill,
  stop: stopLibraryBackfill,
})

export function stopLibraryBackfill() {
  _stopRequested = true
}

export async function startLibraryBackfill({ books, updateBook, onDone, searchFn } = {}) {
  if (backfillState.running) return _runPromise

  _stopRequested = false
  Object.assign(backfillState, {
    running: true,
    finished: false,
    current: 0,
    total: 0,
    currentTitle: '',
    updated: 0,
    repairedCount: 0,
    protectedCount: 0,
    lowConfidenceCount: 0,
    unchangedCount: 0,
    failures: [],
    diagnostics: [],
  })

  _runPromise = (async () => {
    try {
      const result = await backfillLibraryMetadata({
        books,
        updateBook,
        searchFn,
        shouldStop: () => _stopRequested,
        onProgress: ({ current, total, title }) => {
          backfillState.current = current
          backfillState.total = total
          backfillState.currentTitle = title
        },
      })
      backfillState.updated = result.updated
      backfillState.repairedCount = result.repairedCount
      backfillState.protectedCount = result.protectedCount
      backfillState.lowConfidenceCount = result.lowConfidenceCount
      backfillState.unchangedCount = result.unchangedCount
      backfillState.total = result.total
      backfillState.failures = result.failures
      backfillState.diagnostics = result.diagnostics || []
      backfillState.finished = true
      onDone?.({ ...result, stopped: _stopRequested })
      return result
    } finally {
      backfillState.running = false
      _runPromise = null
    }
  })()

  return _runPromise
}
