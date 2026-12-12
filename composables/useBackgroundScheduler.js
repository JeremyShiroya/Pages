// The one loop that runs the app's background metadata work.
//
// The jobs keep their own logic; this only decides what runs next and when:
//   1. books the reader just added or is reading            (book details)
//   2. books missing real details: cover, blurb, series...   (book details)
//   3. series suggestions: rosters, card details, AI gaps    (series sweep)
//   4. old genres waiting to be reclassified                 (book details)
//   5. series realign: link owned books into roster gaps,
//      and the 30-day recheck of books with no series        (realign)
// Book details and the series sweep take turns every cycle, so a long
// book backlog never starves the series pages. When the book backlog is
// empty, the sweep and the realign get several steps per cycle instead of one.
//
// Goodreads is shared by all of it. Every Goodreads request already queues at
// one gate (server/utils/goodreadsGate.ts); while Goodreads is pushing back,
// this loop runs the work that does not need it and leaves the rest for later.

import {
  autoState,
  countPendingTargets,
  needsGoodreads,
  nextCooldownMs,
  pickAutoTargets,
  priorityOf,
  runFillBatch,
  AUTO_BATCH_SIZE,
} from '~/composables/useAutoMetadata'
import { goodreadsCoolingDown } from '~/server/utils/goodreadsGate'

const START_DELAY_MS = 2 * 1000
const IDLE_SERIES_STEPS = 3
const RECHECK_BATCH = 3
const GOODREADS_PAUSE_REST_MS = 20 * 1000
// Priorities from priorityOf: -2 new, 0 reading, 1–3 everything else missing
// details, 4 an old genre waiting for the genre mind.
const GENRE_UPGRADE_PRIORITY = 4

let _deps = null
let _timer = null
let _wake = null
let _realignRequested = false

const wait = (ms) => new Promise((resolve) => {
  _wake = () => { clearTimeout(_timer); _timer = null; _wake = null; resolve() }
  _timer = setTimeout(_wake, ms)
})

const online = () => (_deps?.isOnline ? _deps.isOnline() : (typeof navigator === 'undefined' || navigator.onLine !== false))
const foreground = () => typeof document === 'undefined' || document.visibilityState !== 'hidden'
const fillEnabled = () => !_deps?.isFillEnabled || _deps.isFillEnabled()
const seriesEnabled = () => Boolean(_deps?.isSeriesEnabled?.())

// The next books to look up, in priority order. Pure so it can be tested.
export function planFillBatch(books, { now = Date.now(), goodreadsPaused = false, limit = AUTO_BATCH_SIZE } = {}) {
  const ordered = pickAutoTargets(books, { now, limit: Infinity })
    // While Goodreads is pushing back, a book that needs it would only fail.
    .filter((book) => !goodreadsPaused || !needsGoodreads(book, now))
  const urgent = ordered.filter((book) => priorityOf(book, now) < GENRE_UPGRADE_PRIORITY)
  return {
    details: urgent.slice(0, limit),
    genreUpgrades: ordered.filter((book) => priorityOf(book, now) >= GENRE_UPGRADE_PRIORITY).slice(0, limit),
  }
}

async function runSeries(maxActions) {
  if (!seriesEnabled() || goodreadsCoolingDown()) return []
  try {
    const outcome = await _deps.runSeriesSweep?.({ maxActions })
    if (Array.isArray(outcome)) return outcome
    return outcome && !['idle', 'busy', 'offline', 'disabled'].includes(outcome) ? [outcome] : []
  } catch {
    // The series sweep reports its own problems; never let it stop this loop.
    return []
  }
}

async function runRealign() {
  if (!seriesEnabled() || !fillEnabled()) {
    // Switched off: drop the request rather than keep the loop busy with it.
    _realignRequested = false
    return { worked: false, more: false }
  }
  let worked = false
  if (_realignRequested) {
    _realignRequested = false
    try {
      await _deps.realignGaps?.()
      worked = true
    } catch {}
  }
  if (goodreadsCoolingDown()) return { worked, more: false }
  try {
    const result = await _deps.recheckSeries?.(RECHECK_BATCH)
    return { worked: worked || Boolean(result?.checked), more: Boolean(result?.remaining) }
  } catch {
    return { worked, more: false }
  }
}

// One cycle. Returns what the cooldown needs to know.
export async function runSchedulerCycle() {
  const idle = { attempted: 0, failed: 0, pending: 0 }
  if (!autoState.enabled || autoState.running) return idle
  if (_deps?.isBackfillRunning?.()) return idle
  if (!online()) return idle

  const books = _deps.getBooks() || []
  const now = Date.now()
  const { details, genreUpgrades } = fillEnabled()
    ? planFillBatch(books, { now, goodreadsPaused: goodreadsCoolingDown(now) })
    : { details: [], genreUpgrades: [] }

  let attempted = 0
  let failed = 0
  const fill = async (targets) => {
    const result = await runFillBatch(targets, { getBooks: _deps.getBooks, updateBook: _deps.updateBook })
    attempted += result.attempted
    failed += result.failed
  }

  let seriesMore = false
  if (details.length) {
    // 1–2. Books missing details, then the series sweep takes its turn.
    await fill(details)
    if (!autoState.enabled) return idle
    seriesMore = (await runSeries(1)).length > 0
  } else {
    // 3. Nothing urgent: let the series pages catch up properly.
    const outcomes = await runSeries(IDLE_SERIES_STEPS)
    seriesMore = outcomes.length >= IDLE_SERIES_STEPS
    if (!autoState.enabled) return idle
    // 4. Old genres.
    if (genreUpgrades.length) await fill(genreUpgrades)
    // 5. Realign, when there is nothing else.
    else if (!outcomes.length) {
      const realign = await runRealign()
      seriesMore = seriesMore || realign.more
    }
  }

  autoState.pending = fillEnabled() ? countPendingTargets(_deps.getBooks()) : 0
  const realignWaiting = _realignRequested && seriesEnabled() && fillEnabled()
  const pending = autoState.pending + (seriesMore ? 1 : 0) + (realignWaiting ? 1 : 0)
  return { attempted, failed, pending }
}

async function loop() {
  await wait(START_DELAY_MS)
  while (autoState.enabled) {
    const { attempted, failed, pending } = await runSchedulerCycle()
    if (!autoState.enabled) break
    let rest = nextCooldownMs({ pending, attempted, failed, isForeground: foreground() })
    // Goodreads is pushing back and the work left needs it: don't spin.
    if (!attempted && goodreadsCoolingDown()) rest = Math.max(rest, GOODREADS_PAUSE_REST_MS)
    autoState.nextRunAt = Date.now() + rest
    await wait(rest)
  }
}

// deps: { getBooks, updateBook, isBackfillRunning, isFillEnabled,
//         isSeriesEnabled, isOnline, runSeriesSweep({ maxActions }),
//         realignGaps(), recheckSeries(limit) → { checked, remaining } }
export function startBackgroundScheduler(deps) {
  _deps = deps
  if (autoState.enabled) return
  autoState.enabled = true
  loop()
}

export function stopBackgroundScheduler() {
  autoState.enabled = false
  _wake?.()
  if (_timer) {
    clearTimeout(_timer)
    _timer = null
  }
}

// A book changed, the app came back online: look now instead of after the rest.
export function wakeBackgroundScheduler() {
  if (!autoState.enabled) return
  _wake?.()
}

// The app came back to the foreground: link owned books into series gaps on
// the next quiet cycle (the caller rate-limits this to once per 15 minutes).
export function requestSeriesRealign() {
  _realignRequested = true
  wakeBackgroundScheduler()
}

// Tests only.
export function resetBackgroundScheduler() {
  stopBackgroundScheduler()
  _deps = null
  _realignRequested = false
}
export function setSchedulerDepsForTest(deps) {
  _deps = deps
  autoState.enabled = true
}
