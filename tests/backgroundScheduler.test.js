import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  answerCoversPlan,
  fallbackProviders,
  fieldsStillMissing,
  metadataPlan,
} from '../utils/metadataPlan.js'
import { dueMissingFields, markMetadataCheck, missBackoffMs } from '../composables/useMetadataBackfill.js'
import { selectMetadataCandidate } from '../utils/metadataIdentity.js'
import { dueSeriesRechecks, recheckBookSeries } from '../composables/useSeriesSuggestions.js'
import {
  planFillBatch,
  requestSeriesRealign,
  resetBackgroundScheduler,
  runSchedulerCycle,
  setSchedulerDepsForTest,
} from '../composables/useBackgroundScheduler.js'
vi.mock('../composables/useBookMetadataSearch.js', () => ({
  fetchBookMetadataResults: vi.fn(async () => []),
  fetchSeriesTotalResults: vi.fn(async () => []),
}))

import { goodreadsCoolingDown, goodreadsFetch, goodreadsGateState, resetGoodreadsGate } from '../server/utils/goodreadsGate'

const DAY = 24 * 60 * 60 * 1000
const complete = {
  id: 'c', title: 'Complete', author: 'A. Writer', blurb: 'b', genre: 'Thriller', genreVersion: 1,
  publishYear: 2001, cover: 'https://x/c.jpg', webReview: { rating: 4.1 },
  seriesChecked: true, seriesStatus: 'standalone',
}

describe('lookup plan: only the providers the missing fields need', () => {
  it('a missing year runs the fast catalogs only, with year fallbacks after', () => {
    const plan = metadataPlan({ needs: ['publishYear'] })
    expect(plan.first).toEqual([])
    expect(fallbackProviders(plan, ['publishYear'], ['hardcover', 'openLibrary', 'googleBooks']))
      .toEqual(['wikidata', 'libraryOfCongress', 'openAlex', 'internetArchive'])
  })

  it('a rating, series or genre puts Goodreads in the first stage', () => {
    expect(metadataPlan({ needs: ['goodreadsRating'] }).first).toEqual(['goodreads'])
    expect(metadataPlan({ needs: 'series,publishYear' }).first).toEqual(['goodreads'])
    expect(metadataPlan({ needs: ['genre'] }).first).toEqual(['goodreads'])
  })

  it('no needs means the full lookup', () => {
    const plan = metadataPlan({})
    expect(plan.targeted).toBe(false)
    expect(plan.first).toContain('kobo')
  })

  it('fallbacks run only for what the first stage left empty', () => {
    const results = [{ title: 'X', blurb: 'yes', publishYear: null, cover: 'c' }]
    expect(fieldsStillMissing(results, ['blurb', 'publishYear'])).toEqual(['publishYear'])
    expect(fieldsStillMissing([], ['blurb'])).toEqual(['blurb'])
    // A standalone verdict from a series-aware source answers "series".
    expect(fieldsStillMissing([{ seriesStatus: 'standalone' }], ['series'])).toEqual([])
  })

  it('a broader cached answer stands in only if the providers this plan relies on answered', () => {
    const plan = metadataPlan({ needs: ['goodreadsRating'] })
    expect(answerCoversPlan([{ sourceTags: ['openLibrary', 'googleBooks'] }], plan)).toBe(false)
    expect(answerCoversPlan([{ sourceTags: ['openLibrary', 'goodreads'] }], plan)).toBe(true)
    expect(answerCoversPlan([{ sourceTags: ['openLibrary'] }], metadataPlan({ needs: ['publishYear'] }))).toBe(true)
  })
})

describe('fields no source has stop being asked for daily', () => {
  const now = 1_000 * DAY

  it('a field a lookup could not fill waits 1, then 7, then 30 days', () => {
    let book = { ...complete, publishYear: 0 }
    book = markMetadataCheck(book, { now, asked: ['publishYear'] })
    expect(dueMissingFields(book, now + DAY - 1)).toEqual([])
    expect(dueMissingFields(book, now + DAY)).toEqual(['publishYear'])
    book = markMetadataCheck(book, { now: now + DAY, asked: ['publishYear'] })
    expect(dueMissingFields(book, now + DAY + 6 * DAY)).toEqual([])
    expect(missBackoffMs(2)).toBe(7 * DAY)
    expect(missBackoffMs(9)).toBe(30 * DAY)
  })

  it('only the fields the lookup asked about are counted', () => {
    let book = { ...complete, publishYear: 0, blurb: '' }
    book = markMetadataCheck(book, { now, asked: ['publishYear'] })
    expect(dueMissingFields(book, now)).toEqual(['blurb'])
  })

  it('a new title or author starts the record over', () => {
    let book = { ...complete, publishYear: 0 }
    book = markMetadataCheck(book, { now, asked: ['publishYear'] })
    expect(dueMissingFields({ ...book, title: 'Another Book' }, now)).toEqual(['publishYear'])
  })

  it('a filled field drops its record', () => {
    let book = markMetadataCheck({ ...complete, publishYear: 0 }, { now, asked: ['publishYear'] })
    book = markMetadataCheck({ ...book, publishYear: 1999 }, { now })
    expect(book.metaMisses).toBeNull()
  })
})

describe('the best match, not the first', () => {
  const book = { title: 'Gone Girl', author: 'Gillian Flynn', cover: '', blurb: '' }

  it('prefers the exact title over a subtitle-prefix edition', () => {
    const pick = selectMetadataCandidate(book, [
      { title: 'Gone Girl: A Novel', author: 'Gillian Flynn', cover: 'a', blurb: 'a' },
      { title: 'Gone Girl', author: 'Gillian Flynn', cover: 'b' },
    ])
    expect(pick.cover).toBe('b')
  })

  it('among equals, the one that fills more of what is missing', () => {
    const pick = selectMetadataCandidate(book, [
      { title: 'Gone Girl', author: 'Gillian Flynn' },
      { title: 'Gone Girl', author: 'Gillian Flynn', cover: 'c', blurb: 'b' },
    ])
    expect(pick.cover).toBe('c')
  })

  it('keeps the engine order on a tie', () => {
    const pick = selectMetadataCandidate(book, [
      { title: 'Gone Girl', author: 'Gillian Flynn', cover: 'first' },
      { title: 'Gone Girl', author: 'Gillian Flynn', cover: 'second' },
    ])
    expect(pick.cover).toBe('first')
  })
})

describe('series rechecks on resume', () => {
  const now = 1_000 * DAY
  const standalone = { id: 's', title: 'Fallen', author: 'Lauren Kate', documentType: 'book', series: null, seriesChecked: true, seriesStatus: 'standalone' }

  it('only books settled as standalone, at most every 30 days', () => {
    const unknown = { ...standalone, id: 'u', seriesChecked: false, seriesStatus: undefined }
    expect(dueSeriesRechecks([standalone, unknown], { now }).map((b) => b.id)).toEqual(['s'])
    expect(dueSeriesRechecks([{ ...standalone, seriesRecheckedAt: now - 29 * DAY }], { now })).toEqual([])
    expect(dueSeriesRechecks([{ ...standalone, seriesRecheckedAt: now - 30 * DAY }], { now })).toHaveLength(1)
  })

  it('a series from a lookup no series-aware source answered is not believed', async () => {
    const updateBook = vi.fn()
    const searchFn = vi.fn().mockResolvedValue([
      { title: 'Fallen', author: 'Lauren Kate', series: 'Wrong', sourceTags: ['openLibrary'], primarySource: 'openLibrary' },
    ])
    expect(await recheckBookSeries(standalone, { updateBook, searchFn, now })).toBe(false)
    expect(updateBook).toHaveBeenCalledWith(expect.objectContaining({ series: null, seriesRecheckedAt: now }), { automaticMetadata: true })
  })
})

describe('the scheduler', () => {
  afterEach(() => resetBackgroundScheduler())
  const missing = (id, extra = {}) => ({ id, title: `Book ${id}`, author: 'A. Writer', documentType: 'book', blurb: '', genre: '', publishYear: 0, cover: '', ...extra })

  it('old genres wait behind books missing real details', () => {
    const upgrade = { ...complete, id: 'g', genre: 'Husbands, Police', genreVersion: undefined, documentType: 'book' }
    const plan = planFillBatch([upgrade, missing('m')])
    expect(plan.details.map((b) => b.id)).toEqual(['m'])
    expect(plan.genreUpgrades.map((b) => b.id)).toEqual(['g'])
  })

  it('while Goodreads pushes back, books that need it wait', () => {
    const plan = planFillBatch([
      { ...complete, id: 'rating', documentType: 'book', webReview: null },
      { ...complete, id: 'year', documentType: 'book', publishYear: 0 },
    ], { goodreadsPaused: true })
    expect(plan.details.map((b) => b.id)).toEqual(['year'])
  })

  const deps = (books, over = {}) => ({
    getBooks: () => books,
    updateBook: vi.fn(async () => {}),
    isFillEnabled: () => true,
    isSeriesEnabled: () => true,
    runSeriesSweep: vi.fn(async ({ maxActions }) => Array.from({ length: maxActions }, (_, i) => `step${i}`)),
    realignGaps: vi.fn(async () => {}),
    recheckSeries: vi.fn(async () => ({ checked: 0, remaining: 0 })),
    ...over,
  })

  it('with no details backlog, the series sweep gets several steps', async () => {
    const d = deps([])
    setSchedulerDepsForTest(d)
    await runSchedulerCycle()
    expect(d.runSeriesSweep).toHaveBeenCalledWith({ maxActions: 3 })
  })

  it('with a details backlog, books go first and the sweep still gets one step', async () => {
    const books = [missing('a'), missing('b')]
    const d = deps(books)
    setSchedulerDepsForTest(d)
    const result = await runSchedulerCycle()
    expect(result.attempted).toBe(2)
    expect(d.updateBook).toHaveBeenCalledTimes(2)
    expect(d.runSeriesSweep).toHaveBeenCalledWith({ maxActions: 1 })
    expect(d.recheckSeries).not.toHaveBeenCalled()
  })

  it('with series suggestions off, a realign request does not keep the loop busy', async () => {
    const d = deps([], { isSeriesEnabled: () => false, runSeriesSweep: vi.fn(async () => 'disabled') })
    setSchedulerDepsForTest(d)
    requestSeriesRealign()
    expect((await runSchedulerCycle()).pending).toBe(0)
    expect(d.realignGaps).not.toHaveBeenCalled()
  })

  it('realign runs only when nothing else had work', async () => {
    const d = deps([], { runSeriesSweep: vi.fn(async () => 'idle') })
    setSchedulerDepsForTest(d)
    await runSchedulerCycle()
    expect(d.recheckSeries).toHaveBeenCalledWith(3)
    const busy = deps([])
    setSchedulerDepsForTest(busy)
    await runSchedulerCycle()
    expect(busy.recheckSeries).not.toHaveBeenCalled()
  })
})

describe('one Goodreads gate', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    resetGoodreadsGate()
  })

  it('keeps at most three requests in flight', async () => {
    let inFlight = 0
    let peak = 0
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      inFlight += 1
      peak = Math.max(peak, inFlight)
      await new Promise((resolve) => setTimeout(resolve, 5))
      inFlight -= 1
      return new Response('ok', { status: 200 })
    })
    vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 50 })
    try {
      await Promise.all(Array.from({ length: 6 }, (_, i) => goodreadsFetch(`https://www.goodreads.com/book/show/${i}`)))
    } finally {
      vi.useRealTimers()
    }
    expect(peak).toBeLessThanOrEqual(3)
  })

  it('pauses after Goodreads pushes back twice in a row, not after one blocked page', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('blocked', { status: 202 }))
    await goodreadsFetch('https://www.goodreads.com/search?q=a')
    expect(goodreadsCoolingDown()).toBe(false)
    vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 100 })
    try {
      await goodreadsFetch('https://www.goodreads.com/search?q=b')
    } finally {
      vi.useRealTimers()
    }
    expect(goodreadsCoolingDown()).toBe(true)
    expect(goodreadsGateState().strikes).toBe(2)
  })

  it('lets other hosts straight through', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('ok'))
    await goodreadsFetch('https://search.yahoo.com/search?p=x')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(goodreadsGateState().active).toBe(0)
  })
})
