import { describe, expect, it } from 'vitest'
import { buildReaderAnalytics, periodSpan } from './readerAnalytics'
import { axisLabel, clockDuration, formatDuration, timeAxisTop } from './analyticsFormat'

const today = new Date(2026, 11, 23, 15) // a Wednesday
const books = [
  { id: 'a', title: 'A', author: 'Ann Lee, Bo Ray', genre: 'Thriller', status: 'Read' },
  { id: 'b', title: 'B', author: 'Cy Dow', genre: 'Fantasy', status: 'Reading' },
]
const records = {
  a: { completedAt: new Date(2026, 11, 22, 9).toISOString(), pagesAdvanced: 10, sessions: 2, days: { '2026-12-21': { read: 600, listened: 0 }, '2026-12-22': { read: 0, listened: 1200 }, '2026-12-15': { read: 900 } } },
  b: { pagesAdvanced: 5, sessions: 1, days: { '2026-12-22': { read: 300 }, '2026-11-02': { read: 60 }, '2026-12-19': { read: 9000 } } },
  removed: { days: { '2026-12-23': { read: 100 } } },
}

describe('reader analytics', () => {
  it('adds up one week over every book, removed ones included', () => {
    const week = buildReaderAnalytics({ books, records, range: 'week', today })
    expect(week).toMatchObject({ read: 1000, listened: 1200, seconds: 2200, activeDays: 3, label: 'This week', streak: 3 })
    expect(week.books.map((item) => [item.book.id, item.seconds])).toEqual([['a', 1800], ['b', 300]])
    expect(week.genres[0]).toMatchObject({ name: 'Thriller', books: 1 })
    expect(week.authors[0].name).toBe('Ann Lee')
    expect(week.finished.map((book) => book.id)).toEqual(['a'])
    expect(week.chart).toHaveLength(7)
    expect(week.chart.filter((day) => day.future)).toHaveLength(3)
  })

  it('compares with the same part of the week before, not all of it', () => {
    // Saturday 19 December is past the point this week has reached.
    expect(buildReaderAnalytics({ books, records, range: 'week', today }).previousSeconds).toBe(900)
  })

  it('covers months, years and all time', () => {
    expect(buildReaderAnalytics({ books, records, range: 'month', today }).chart).toHaveLength(31)
    expect(buildReaderAnalytics({ books, records, range: 'month', offset: 1, today }).seconds).toBe(60)
    expect(buildReaderAnalytics({ books, records, range: 'year', today }).chart[11]).toMatchObject({ isCurrent: true })
    const all = buildReaderAnalytics({ books, records, range: 'all', today })
    expect(all).toMatchObject({ pagesTurned: 15, sessions: 3, previousSeconds: null })
    expect(all.finished).toHaveLength(1)
    expect(periodSpan('month', new Date(2026, 2, 31), 1).start.getMonth()).toBe(1)
  })

  it('has something to say when there is no history', () => {
    const empty = buildReaderAnalytics({ today })
    expect(empty.seconds).toBe(0)
    expect(empty.summary).toMatch(/Nothing recorded/)
  })
})

describe('analytics time wording', () => {
  it('formats durations and axis steps', () => {
    expect(clockDuration(4080)).toBe('1h 08m')
    expect(clockDuration(54)).toBe('54s')
    expect(formatDuration(0)).toBe('0 min')
    expect(timeAxisTop(0)).toBe(120)
    expect(timeAxisTop(700)).toBe(1200)
    expect(axisLabel(5400)).toBe('1.5h')
  })
})
