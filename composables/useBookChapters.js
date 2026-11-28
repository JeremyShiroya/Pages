// Chapters for the book detail page: the same TOC the reader shows, each with
// a page count and where the reader is inside it.
//
// EPUB (and anything else stored as assembled HTML) is split exactly the way
// the reader splits it — renderable `<hr chapter-break>` sections, chunked
// section by section — so a chapter's chunk range lines up with the saved
// `readingChunk` and with the reader's `?chunk=N` deep link. PDFs use their
// stored page TOC and `readingPdfPage`.
import { splitContentSections, splitToChunks, stripHtml } from '~/composables/useTTS'

// The EPUB extractor counts one page per 1500 characters of text; chapters use
// the same unit so they add up to the book's page count.
const CHARS_PER_PAGE = 1500

const CHAPTER_PREFIX = /^((?:chapter|part|book)\s+(?:\d{1,4}|[ivxlcdm]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|[a-z-]+ty(?:[- ][a-z]+)?))\b[\s.:\-–—]*(.*)$/i

// A section's title when the EPUB's own TOC has none: its first heading, or a
// recognisable "Chapter …" / front-matter opening line, else "Page N" (which
// callers treat as "not a TOC entry").
export function extractSectionTitle(html, index) {
  const headingMatch = html.match(/<h([1-4])[^>]*>([\s\S]*?)<\/h\1>/i)
  if (headingMatch) {
    const title = headingMatch[2].replace(/<[^>]+>/g, '').trim()
    if (title.length > 0 && title.length <= 120) return title
  }

  const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  const patterns = [
    /^(Chapter\s+(?:\d+|One|Two|Three|Four|Five|Six|Seven|Eight|Nine|Ten|\w+)(?:\s*[:-]\s*.{0,60})?)/i,
    /^(Part\s+(?:\d+|One|Two|Three|Four|Five|\w+)(?:\s*[:-]\s*.{0,60})?)/i,
    /^(Prologue|Epilogue|Introduction|Preface|Foreword|Afterword|Acknowledgements?|About the Author|Author'?s? Note|Dedication)/i,
  ]

  for (const pattern of patterns) {
    const match = text.match(pattern)
    if (match) return match[1].slice(0, 80)
  }

  return `Page ${index + 1}`
}

// "Chapter 1: Down the Rabbit-Hole" → kicker "Chapter 1", name "Down the
// Rabbit-Hole". A title that is only "Chapter 1" keeps it as the name.
export function splitChapterTitle(title) {
  const clean = String(title || '').replace(/\s+/g, ' ').trim()
  const match = clean.match(CHAPTER_PREFIX)
  if (!match) return { kicker: '', name: clean }
  const rest = match[2].trim()
  return rest ? { kicker: match[1], name: rest } : { kicker: '', name: match[1] }
}

const pagesFor = (chars) => Math.max(1, Math.round(chars / CHARS_PER_PAGE))

// Sections → TOC chapters. Each chapter spans from its section up to the next
// chapter's; sections before the first entry (cover, title page) belong to none.
export function chaptersFromHtml(content, tocTitles = []) {
  if (!content) return []
  const parts = splitContentSections(content)
  if (parts.length < 2) return []

  const sections = parts.map((part, index) => {
    const text = stripHtml(part)
    return {
      title: tocTitles?.[index] || extractSectionTitle(part, index),
      chunks: splitToChunks(text).length,
      chars: text.length,
    }
  })

  let chunkOffset = 0
  const starts = sections.map((section) => {
    const start = chunkOffset
    chunkOffset += section.chunks
    return start
  })

  const entries = sections
    .map((section, index) => ({ ...section, index }))
    .filter((section) => section.title.trim() && !/^Page \d+$/i.test(section.title))

  return entries.map((entry, position) => {
    const end = position + 1 < entries.length ? entries[position + 1].index : sections.length
    let chunks = 0
    let chars = 0
    for (let index = entry.index; index < end; index += 1) {
      chunks += sections[index].chunks
      chars += sections[index].chars
    }
    return {
      ...splitChapterTitle(entry.title),
      title: entry.title,
      startChunk: starts[entry.index],
      chunkCount: chunks,
      pages: pagesFor(chars),
    }
  })
}

export function chaptersFromPdfToc(tocItems = [], totalPages = 0) {
  const items = (tocItems || [])
    .filter((item) => item?.title && Number(item.page) > 0)
    .map((item) => ({ title: String(item.title).trim(), page: Math.floor(Number(item.page)) }))
    .sort((a, b) => a.page - b.page)
  const last = Math.max(Number(totalPages) || 0, items.at(-1)?.page || 0)
  return items.map((item, position) => {
    const nextPage = position + 1 < items.length ? items[position + 1].page : last + 1
    return {
      ...splitChapterTitle(item.title),
      title: item.title,
      startPage: item.page,
      pages: Math.max(1, nextPage - item.page),
    }
  })
}

// Which chapter the reader is in and how far through it (0–1). Null before the
// book has been opened, so an unread book shows no fill.
export function chapterPosition(chapters, book) {
  if (!chapters.length || !book) return null
  const isPdf = chapters[0].startPage !== undefined
  if (isPdf) {
    const page = Number(book.readingPdfPage)
    if (!Number.isFinite(page) || page < 1 || !(Number(book.progress) > 0)) return null
    let index = -1
    for (let i = 0; i < chapters.length; i += 1) {
      if (chapters[i].startPage <= page) index = i
      else break
    }
    if (index < 0) return null
    const chapter = chapters[index]
    return { index, fraction: Math.min(1, Math.max(0, (page - chapter.startPage + 1) / chapter.pages)) }
  }

  const saved = book.readingChunk === null || book.readingChunk === undefined || book.readingChunk === ''
    ? NaN
    : Number(book.readingChunk)
  const total = chapters.at(-1).startChunk + chapters.at(-1).chunkCount
  let chunk = saved
  if (!Number.isFinite(chunk) || chunk < 0) {
    const progress = Number(book.progress) || 0
    if (progress <= 0) return null
    chunk = Math.round((progress / 100) * Math.max(0, total - 1))
  }
  let index = -1
  for (let i = 0; i < chapters.length; i += 1) {
    if (chapters[i].startChunk <= chunk) index = i
    else break
  }
  if (index < 0) return null
  const chapter = chapters[index]
  const fraction = chapter.chunkCount > 0 ? (chunk - chapter.startChunk + 1) / chapter.chunkCount : 0
  return { index, fraction: Math.min(1, Math.max(0, fraction)) }
}

// Parsing a novel's sections takes a few tens of milliseconds; keep the result
// per book (and content length) so reopening the page is instant.
const cache = new Map()
const CACHE_LIMIT = 12

export function chaptersForStoredContent(bookId, stored, book) {
  if (!stored) return []
  const format = String(book?.format || stored.format || '').toLowerCase()
  const key = `${bookId}|${format}|${String(stored.content || '').length}|${(stored.tocTitles || []).length}|${(stored.tocItems || []).length}`
  if (cache.has(key)) return cache.get(key)

  const chapters = format === 'pdf'
    ? chaptersFromPdfToc(stored.tocItems, stored.pages || book?.pages)
    : chaptersFromHtml(stored.content, stored.tocTitles)

  cache.set(key, chapters)
  if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value)
  return chapters
}
