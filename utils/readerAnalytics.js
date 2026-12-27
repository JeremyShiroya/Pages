import { bookGenres } from '~/utils/genreIntelligence'
import { bookStreak, localDay, longestBookStreak } from '~/composables/useBookAnalytics'
import { formatDuration } from '~/utils/analyticsFormat'

// The reader's own analytics (/analytics), worked out on the device from the
// per-book activity records. Pure: books, records, a range and "today" in,
// numbers out.

export const READER_RANGES = [
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
  { id: 'year', label: 'Year' },
  { id: 'all', label: 'All time' },
]

const number = (value) => Math.max(0, Number(value) || 0)
const dayTime = (row) => number(row?.read) + number(row?.listened)
const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate())
const addDays = (date, days) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)

// The half-open span [start, end) a range covers, `offset` periods back.
export function periodSpan(range, today, offset = 0) {
  const day = startOfDay(today)
  if (range === 'week') {
    const start = addDays(day, -day.getDay() - offset * 7)
    return { start, end: addDays(start, 7) }
  }
  if (range === 'month') {
    return { start: new Date(day.getFullYear(), day.getMonth() - offset, 1), end: new Date(day.getFullYear(), day.getMonth() - offset + 1, 1) }
  }
  if (range === 'year') {
    return { start: new Date(day.getFullYear() - offset, 0, 1), end: new Date(day.getFullYear() - offset + 1, 0, 1) }
  }
  return { start: null, end: null }
}

export function periodLabel(range, today, offset = 0) {
  if (range === 'all') return 'All time'
  const { start, end } = periodSpan(range, today, offset)
  if (range === 'year') return String(start.getFullYear())
  if (range === 'month') return start.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
  if (offset === 0) return 'This week'
  if (offset === 1) return 'Last week'
  const short = (date) => date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  return `${short(start)} – ${short(addDays(end, -1))}`
}

// Time per calendar day over every book.
export function combineDays(records) {
  const days = {}
  for (const record of Object.values(records || {})) {
    for (const [key, row] of Object.entries(record?.days || {})) {
      const total = days[key] ||= { read: 0, listened: 0 }
      total.read += number(row?.read)
      total.listened += number(row?.listened)
    }
  }
  return days
}

const within = (key, from, to) => (!from || key >= from) && (!to || key < to)

function sumDays(days, from, to) {
  const total = { read: 0, listened: 0, activeDays: 0 }
  for (const [key, row] of Object.entries(days || {})) {
    if (!within(key, from, to)) continue
    total.read += number(row?.read)
    total.listened += number(row?.listened)
    if (dayTime(row)) total.activeDays += 1
  }
  return total
}

function chartRows(days, range, span, today) {
  const todayKey = localDay(today)
  const rows = []
  if (range === 'week' || range === 'month') {
    for (let date = span.start; date < span.end; date = addDays(date, 1)) {
      const key = localDay(date)
      rows.push({
        key,
        read: number(days[key]?.read),
        listened: number(days[key]?.listened),
        tick: range === 'week' ? date.toLocaleDateString(undefined, { weekday: 'narrow' }) : String(date.getDate()),
        label: date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }),
        isCurrent: key === todayKey,
        future: key > todayKey,
      })
    }
    return rows
  }
  // Year: its twelve months. All time: the twelve months up to this one.
  const first = range === 'year' ? span.start : new Date(today.getFullYear(), today.getMonth() - 11, 1)
  for (let index = 0; index < 12; index += 1) {
    const month = new Date(first.getFullYear(), first.getMonth() + index, 1)
    const next = new Date(first.getFullYear(), first.getMonth() + index + 1, 1)
    const total = sumDays(days, localDay(month), localDay(next))
    rows.push({
      key: localDay(month),
      read: total.read,
      listened: total.listened,
      tick: month.toLocaleDateString(undefined, { month: 'narrow' }),
      label: month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
      isCurrent: today >= month && today < next,
      future: month > today,
    })
  }
  return rows
}

const isFinished = (book) => {
  const status = String(book?.status || '').toLowerCase()
  return status === 'read' || status === 'completed' || Number(book?.progress) >= 100
}

function ranked(map, limit) {
  return [...map.values()].sort((a, b) => b.seconds - a.seconds || b.books - a.books || a.name.localeCompare(b.name)).slice(0, limit)
}

export function buildReaderAnalytics({ books = [], records = {}, range = 'week', offset = 0, today = new Date() }) {
  const span = periodSpan(range, today, offset)
  const from = span.start && localDay(span.start)
  const to = span.end && localDay(span.end)
  const days = combineDays(records)
  const total = sumDays(days, from, to)
  const seconds = total.read + total.listened

  // Against the same stretch of the period before, so half a week is not
  // compared with a whole one.
  let previousSeconds = null
  if (range !== 'all') {
    const before = periodSpan(range, today, offset + 1)
    const elapsed = offset === 0 ? Math.round((startOfDay(today) - span.start) / 86400000) + 1 : null
    const until = elapsed ? addDays(before.start, elapsed) : before.end
    const earlier = sumDays(days, localDay(before.start), localDay(until < before.end ? until : before.end))
    previousSeconds = earlier.read + earlier.listened
  }

  const timedBooks = books.map((book) => {
    const time = sumDays(records[book.id]?.days, from, to)
    return { book, read: time.read, listened: time.listened, seconds: time.read + time.listened }
  }).filter((item) => item.seconds > 0).sort((a, b) => b.seconds - a.seconds)

  const genres = new Map()
  const authors = new Map()
  const note = (map, name, item) => {
    const entry = map.get(name) || { name, seconds: 0, books: 0 }
    entry.seconds += item.seconds
    entry.books += 1
    map.set(name, entry)
  }
  for (const item of timedBooks) {
    const [genre] = bookGenres(item.book)
    if (genre) note(genres, genre, item)
    const author = String(item.book.author || '').split(/\s*(?:,|;|&|\band\b)\s*/i)[0].trim()
    if (author && !/^unknown/i.test(author)) note(authors, author, item)
  }

  // A finish date exists only for books finished since activity was recorded;
  // "all time" also counts the ones simply marked as read.
  const finished = books.filter((book) => {
    const at = records[book.id]?.completedAt
    if (range === 'all') return Boolean(at) || isFinished(book)
    return at ? within(localDay(new Date(at)), from, to) : false
  }).sort((a, b) => String(records[b.id]?.completedAt || '').localeCompare(String(records[a.id]?.completedAt || '')))

  const weekdays = Array.from({ length: 7 }, (_, index) => ({
    index,
    // 4 January 2026 was a Sunday.
    label: new Date(2026, 0, 4 + index).toLocaleDateString(undefined, { weekday: 'long' }),
    seconds: 0,
  }))
  for (const [key, row] of Object.entries(days)) {
    if (!within(key, from, to)) continue
    const [year, month, day] = key.split('-').map(Number)
    weekdays[new Date(year, month - 1, day).getDay()].seconds += dayTime(row)
  }

  const records_ = Object.values(records)
  const result = {
    range,
    label: periodLabel(range, today, offset),
    read: total.read,
    listened: total.listened,
    seconds,
    previousSeconds,
    activeDays: total.activeDays,
    chart: chartRows(days, range, span, today),
    books: timedBooks,
    genres: ranked(genres, 5),
    authors: ranked(authors, 5),
    finished,
    weekdays,
    streak: bookStreak(days, today),
    bestStreak: longestBookStreak(days),
    pagesTurned: records_.reduce((sum, record) => sum + number(record?.pagesAdvanced), 0),
    sessions: records_.reduce((sum, record) => sum + number(record?.sessions), 0),
    days,
  }
  return { ...result, summary: readerSummary(result) }
}

// "This week you spent 3 hrs with 4 books, mostly Thriller. ..."
export function readerSummary(stats) {
  const { seconds, range } = stats
  if (!seconds) return range === 'all' ? 'Your story starts with the next page you turn.' : 'Nothing recorded in this stretch yet.'
  const when = { week: stats.label.includes('–') ? `In the week of ${stats.label}` : stats.label, month: `In ${stats.label}`, year: `In ${stats.label}`, all: 'Since you started' }[range]
  const count = stats.books.length
  const lines = [`${when} you spent ${formatDuration(seconds)}${count ? ` with ${count} book${count === 1 ? '' : 's'}` : ''}${stats.genres[0] ? `, mostly ${stats.genres[0].name}` : ''}.`]

  if (stats.read && stats.listened) {
    const share = stats.read / seconds
    lines.push(share >= 0.65 ? 'Most of it was on the page.' : share <= 0.35 ? 'Most of it was by ear.' : 'You split it between the page and your ears.')
  }
  const peak = [...stats.weekdays].sort((a, b) => b.seconds - a.seconds)[0]
  if (stats.activeDays >= 3 && peak.seconds / seconds >= 0.25) lines.push(`${peak.label} is your day for books.`)
  return lines.join(' ')
}
