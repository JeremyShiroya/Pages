export const normalizeMetadataText = (value) => String(value || '').normalize('NFKD')
  .replace(/\p{Mark}/gu, '').toLowerCase().replace(/['’]/g, '').replace(/[^\p{Letter}\p{Number}]+/gu, ' ').trim()

const titleCore = (value) => normalizeMetadataText(String(value || '').split(/\s*[:—]\s*/)[0]
  .replace(/\s*\([^)]*(?:edition|book\s*\d|series|#\s*\d)[^)]*\)\s*$/i, '')
  .replace(/\s+\d+(?:st|nd|rd|th)\s+(?:ed\.?|edition)$/i, ''))
  .replace(/\s+(?:a|an) (?:handbook|guide|introduction|novel|memoir)\b.*$/i, '')

// Words a subtitle carries when it only tags the series, number or edition.
const SUBTITLE_TAG_WORDS = new Set([
  'a', 'an', 'the', 'of', 'and', 'book', 'books', 'volume', 'vol', 'series', 'edition', 'novel', 'novella',
  'trilogy', 'saga', 'part', 'tome', 'episode', 'no', 'number', 'one', 'two', 'three', 'four', 'five', 'six',
  'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'first', 'second', 'third', 'unabridged', 'illustrated',
])

// The part after the first colon/dash, reduced to the words that identify a
// book. "Leviathan Wakes: The Expanse, Book 1" has no identifying subtitle;
// "The Witcher: Blood of Elves" does.
const meaningfulSubtitle = (title, seriesNames = []) => {
  const raw = String(title || '').split(/\s*[:—]\s*/).slice(1).join(' ')
  if (!raw) return ''
  const seriesWords = new Set(seriesNames.flatMap((name) => normalizeMetadataText(name).split(' ')).filter(Boolean))
  return normalizeMetadataText(raw)
    .split(' ')
    .filter((word) => word && !SUBTITLE_TAG_WORDS.has(word) && !seriesWords.has(word) && !/^\d+$/.test(word))
    .join(' ')
}

const subtitlesAgree = (a, b) => {
  if (!a || !b || a === b) return true
  // Catalogs truncate long subtitles: accept a whole-word prefix.
  return `${a} `.startsWith(`${b} `) || `${b} `.startsWith(`${a} `)
}

export function metadataCandidateMatches(book, result) {
  if (!result) return false
  const title = titleCore(book?.title)
  const titles = (item) => {
    const values = [titleCore(item?.title)]
    const parts = String(item?.title || '').split(':')
    // Catalogs sometimes prefix a classic with its author's name.
    if (parts.length === 2 && normalizeMetadataText(item?.author).split(' ').includes(normalizeMetadataText(parts[0]))) values.push(titleCore(parts[1]))
    return values
  }
  if (!title || !titles(book).some((value) => titles(result).includes(value))) return false
  // Comparing only the text before the colon made "The Witcher: Blood of Elves"
  // the same book as "The Witcher: Time of Contempt" (same author, so nothing
  // else caught it) and wrote the wrong cover and blurb. When both titles carry
  // an identifying subtitle, the subtitles must agree too.
  const seriesNames = [book?.series, result?.series].filter(Boolean)
  const authorPrefixed = (item) => {
    const parts = String(item?.title || '').split(':')
    return parts.length === 2 && normalizeMetadataText(item?.author).split(' ').includes(normalizeMetadataText(parts[0]))
  }
  if (!authorPrefixed(book) && !authorPrefixed(result)
    && !subtitlesAgree(meaningfulSubtitle(book?.title, seriesNames), meaningfulSubtitle(result?.title, seriesNames))) return false
  const author = normalizeMetadataText(book?.author)
  const other = normalizeMetadataText(result.author)
  if (!author) return true // Discovery is allowed; ambiguity is handled below.
  if (!other) return false
  if (author === other) return true
  const firstCreditedName = (raw) => String(raw || '').split(',').slice(0, 2).join(' ')
  if (String(book?.author).split(',').length >= 4 && normalizeMetadataText(firstCreditedName(book.author)).split(' ').sort().join(' ') === other.split(' ').sort().join(' ')) return true
  const tokens = (name) => name.split(' ').sort()
  const a = tokens(author), b = tokens(other)
  if (a.length !== b.length && Math.min(a.length, b.length) >= 2
    && a.filter((part) => part.length > 1).join(' ') === b.filter((part) => part.length > 1).join(' ')) return true
  return a.length === b.length && a.length >= 2 && a.every((part, i) => part === b[i]
    || (Math.min(part.length, b[i].length) === 1 && part[0] === b[i][0]))
}

export function selectMetadataCandidate(book, results = []) {
  const matching = results.filter((result) => metadataCandidateMatches(book, result))
  const authors = new Set(matching.map((result) => normalizeMetadataText(result.author)).filter(Boolean))
  if (!book?.author && authors.size > 1) return null
  const withAuthor = matching.filter((result) => result.author)
  if (withAuthor.length < 2) return withAuthor[0] || null
  // Every candidate here is this book; pick the best of them rather than the
  // first. An exact title (not a subtitle-prefix match) and an exact author
  // rank first; then the one that can fill more of what the book is missing.
  // Ties keep the engine's own order, which already ranks by match score.
  const fullTitle = normalizeMetadataText(book?.title)
  const author = normalizeMetadataText(book?.author)
  const gaps = BOOK_DETAIL_FIELDS.filter(([field]) => !hasValue(book?.[field]))
  const rank = (result) => (
    (normalizeMetadataText(result.title) === fullTitle ? 4 : 0)
    + (author && normalizeMetadataText(result.author) === author ? 2 : 0)
  )
  const fills = (result) => gaps.filter(([, resultField]) => hasValue(result?.[resultField])).length
  return withAuthor
    .map((result, index) => ({ result, index, rank: rank(result), fills: fills(result) }))
    .sort((a, b) => b.rank - a.rank || b.fills - a.fills || a.index - b.index)[0].result
}

const hasValue = (value) => value !== null && value !== undefined && String(value).trim() !== ''
  && !(typeof value === 'object' && !Array.isArray(value) && !Object.keys(value).length)

// [book field, result field]
const BOOK_DETAIL_FIELDS = [
  ['cover', 'cover'], ['blurb', 'blurb'], ['genre', 'genre'], ['publishYear', 'publishYear'],
  ['series', 'series'], ['seriesTotal', 'seriesTotal'], ['webReview', 'webReview'],
]
