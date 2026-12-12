// Automatic, background book-details backfill.
//
// The Settings → Storage "Book details" check finds books missing a cover,
// author, blurb, genre, year, Goodreads rating, or — for a series — its name,
// installment and total, and fills them from the web. This runs that same
// check on its own, forever, a few books at a time: scan the library, top up a
// small batch, cool down, repeat. It lives at module scope so it keeps running
// as the user moves around the app.
//
// It populates unattended, so it must not write wrong data. Two guards:
//   1. Sources are cross-referenced. fetchBookMetadataResults already merges
//      Google Books, Open Library, Internet Archive and Goodreads, preferring
//      values several sources agree on (see useBookMetadataSearch mergeResults).
//   2. A result is only accepted if it is actually THIS book — its title and
//      author must match (metadataResultMatchesBook), so a near-miss search hit
//      never overwrites empty fields with someone else's book.

import { reactive, readonly } from 'vue'
import { fetchBookMetadataResults } from '~/composables/useBookMetadataSearch'
import {
  applyMetadataResult,
  bestMetadataResultForBook,
  bookHasDueMetadata,
  dueMissingFields,
  markMetadataCheck,
} from '~/composables/useMetadataBackfill'
import { genreNeedsUpgrade } from '~/utils/genreIntelligence'

// Pacing parameters
const BATCH_SIZE = 3
const CONCURRENCY = 3
const RECHECK_AFTER_MS = 24 * 60 * 60 * 1000

const BUSY_COOLDOWN_MS = 5 * 1000
const IDLE_COOLDOWN_MS = 4 * 60 * 1000
const BACKGROUND_COOLDOWN_MS = 4 * 60 * 1000
const ERROR_COOLDOWN_MS = 90 * 1000
const ERROR_BACKOFF_RATIO = 0.5


export { metadataCandidateMatches as metadataResultMatchesBook } from './metadataPolicy'

// Goodreads is slow (a 25 s search cap plus a scrape per candidate) and is the
// only source for these fields, so it is consulted only when one of them is
// missing.
//
// This is deliberately not "use fewer sources for the same field": every field
// still being filled is still merged across every source that could supply it,
// so cross-verification is untouched. It only skips a source that has nothing
// left to contribute.
// Genre is not Goodreads-only, but its voted shelves are what lets the genre
// mind tell a thriller from a mystery; catalog subjects alone often can't.
const GOODREADS_ONLY_FIELDS = new Set([
  'goodreadsRating', 'series', 'seriesInstallment', 'seriesTotal', 'genre',
])

export function needsGoodreads(book, now = Date.now()) {
  return dueMissingFields(book, now).some((field) => GOODREADS_ONLY_FIELDS.has(field))
}

// Only an old genre waiting for the genre mind: real but least urgent work, so
// it goes behind every book that is actually missing something.
const onlyGenreUpgrade = (book, now) => {
  const due = dueMissingFields(book, now)
  return due.length === 1 && due[0] === 'genre' && genreNeedsUpgrade(book)
}

const addedAt = (book) => new Date(book?.createdAt || 0).getTime() || 0

export const priorityOf = (book, now = Date.now()) => {
  const status = String(book?.status || '').toLowerCase()
  if (book?.newlyImported) return -2
  if (status === 'reading') return 0
  if (onlyGenreUpgrade(book, now)) return 4
  if (!String(book?.series ?? '').trim() && !book?.seriesChecked) return 1
  if (book?.lastReadAt) return 2
  return 3
}

export function pickAutoTargets(books, { now = Date.now(), cooldownMs = RECHECK_AFTER_MS, limit = BATCH_SIZE } = {}) {
  return (books || [])
    // Only fields that are due: one no source had waits 1, then 7, then 30 days.
    .filter((book) => bookHasDueMetadata(book, now))
    .filter((book) => {
      const checkedAt = Number(book?.metaCheckedAt) || 0
      const errorCount = Number(book?.metaErrorCount) || 0
      // Exponential backoff for failed/rate-limited attempts: 1m -> 2m -> 4m -> 8m -> 16m -> 32m -> max 24h
      const effectiveCooldown = errorCount > 0
        ? Math.min(cooldownMs, 60 * 1000 * Math.pow(2, Math.min(errorCount - 1, 6)))
        : cooldownMs
      return now - checkedAt >= effectiveCooldown
    })
    .sort((a, b) => priorityOf(a, now) - priorityOf(b, now) || addedAt(b) - addedAt(a))
    .slice(0, limit)
}

// How many books still carry a gap — drives whether the loop hurries or rests.
export function countPendingTargets(books, { now = Date.now(), cooldownMs = RECHECK_AFTER_MS } = {}) {
  return (books || []).filter((book) => (
    bookHasDueMetadata(book, now) && now - (Number(book?.metaCheckedAt) || 0) >= cooldownMs
  )).length
}

// ── Background runner ────────────────────────────────────────────────────────

export const autoState = reactive({
  enabled: false,
  running: false, // a cycle is actively working right now
  lastRunAt: 0,
  lastUpdated: 0, // books filled in the last cycle
  totalUpdated: 0, // books filled since this session started
  pending: 0, // books still carrying a gap
  // Progress reporting for Settings → Storage.
  batchTotal: 0, // books in the batch being worked right now
  batchDone: 0, // how many of them are finished
  nextRunAt: 0, // epoch ms the next cycle is due
  lastError: 0, // failures in the last cycle
})

// How long to rest after a cycle. Pure so the rules can be tested directly.
export function nextCooldownMs({
  pending = 0,
  attempted = 0,
  failed = 0,
  isForeground = true,
} = {}) {
  // Nothing waiting: this is a watch, not a job — check back rarely.
  if (!pending) return IDLE_COOLDOWN_MS
  // Off screen: the user cannot see the benefit, so don't spend their battery.
  if (!isForeground) return BACKGROUND_COOLDOWN_MS
  // Most of the batch threw — the sources are refusing, not the books empty.
  if (attempted && failed / attempted >= ERROR_BACKOFF_RATIO) return ERROR_COOLDOWN_MS
  // Backlog, and things are working. Push on.
  return BUSY_COOLDOWN_MS
}

// Look one book up and write back whatever could be verified.
export async function fillOne(book, { search = fetchBookMetadataResults, save } = {}) {
  // Ask only for the fields that are due, so the lookup runs only the
  // providers that can fill them (utils/metadataPlan.js): Goodreads only for a
  // rating, series or genre, Kobo and the Tier-2 catalogs only as fallbacks.
  // The publisher crawl never runs in the background.
  const needs = dueMissingFields(book)
  try {
    const results = await search(
      book.title,
      book.author || undefined,
      undefined,
      { light: true, needs },
    )
    const match = bestMetadataResultForBook(book, results)
    const { record, filled } = applyMetadataResult(book, match, { didLookup: !!match, isLightPass: true })
    const updatedRecord = markMetadataCheck(record || book, { lookedUp: !!match, asked: needs })
    updatedRecord.metaErrorCount = 0
    await save(updatedRecord)
    return filled
  } catch (error) {
    const errorCount = (Number(book.metaErrorCount) || 0) + 1
    await save({
      ...book,
      metaCheckedAt: Date.now(),
      metaErrorCount: errorCount,
    })
    throw error
  }
}

// Work one batch of books, a few at a time. Called by the background scheduler
// (composables/useBackgroundScheduler.js), which decides when and which.
export async function runFillBatch(targets, { getBooks, updateBook, search = fetchBookMetadataResults } = {}) {
  if (!targets?.length) return { attempted: 0, failed: 0, filled: 0 }
  const save = (record) => updateBook(record, { automaticMetadata: true })
  autoState.running = true
  autoState.lastUpdated = 0
  autoState.batchTotal = targets.length
  autoState.batchDone = 0
  let failed = 0
  try {
    // Concurrently, not in single file: each lookup is almost entirely waiting
    // on someone else's server, so running the batch together costs nothing
    // locally and cuts the cycle to roughly the slowest lookup in it. Goodreads
    // requests from every lane still queue at the shared gate.
    const lanes = Math.max(1, Math.min(CONCURRENCY, targets.length))
    let cursor = 0
    const worker = async () => {
      while (autoState.enabled) {
        const queued = targets[cursor]
        cursor += 1
        if (!queued) return
        // The library may have changed while this batch waited its turn.
        const book = getBooks?.().find((item) => item?.id === queued.id) || queued
        try {
          if (await fillOne(book, { search, save })) {
            autoState.lastUpdated += 1
            autoState.totalUpdated += 1
          }
        } catch {
          // A source was down or rate-limited; leave the book for a later cycle.
          failed += 1
        }
        autoState.batchDone += 1
      }
    }
    await Promise.all(Array.from({ length: lanes }, worker))
    return { attempted: targets.length, failed, filled: autoState.lastUpdated }
  } finally {
    autoState.running = false
    autoState.lastRunAt = Date.now()
    autoState.lastError = failed
  }
}

export const AUTO_BATCH_SIZE = BATCH_SIZE

// Settings → Storage reads the progress; the scheduler owns start/stop/wake.
export const useAutoMetadata = () => ({
  state: readonly(autoState),
})
