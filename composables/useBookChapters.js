// Chapters for the book detail page: the same TOC the reader shows, each with
// a page count and where the reader is inside it.
//
// EPUB (and anything else stored as assembled HTML) is split exactly the way
// the reader splits it — renderable `<hr chapter-break>` sections, chunked
// section by section — so a chapter's chunk range lines up with the saved
// `readingChunk` and with the reader's `?chunk=N` deep link. PDFs use their
// stored page TOC and `readingPdfPage`.
import { decodeEntities, splitContentSections, splitToChunks, stripHtml } from '~/composables/useTTS'

// The EPUB extractor counts one page per 1500 characters of text; chapters use
// the same unit so they add up to the book's page count.
const CHARS_PER_PAGE = 1500

const CHAPTER_PREFIX = /^((?:chapter|part|book)\s+(?:\d{1,4}|[ivxlcdm]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|[a-z-]+ty(?:[- ][a-z]+)?))\b[\s.:\-–—]*(.*)$/i

// A section's title when the EPUB's own TOC has none: its first heading, or a
// recognisable "Chapter …" / front-matter opening line, else "Page N" (which
// callers treat as "not a TOC entry").
// Titles are read out of raw HTML, so "Tom &amp; Jerry" must become "Tom & Jerry".
const textOf = (html) => decodeEntities(String(html || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()

export function extractSectionTitle(html, index) {
  const headingMatch = html.match(/<h([1-4])[^>]*>([\s\S]*?)<\/h\1>/i)
    || html.match(/<(\w+)[^>]*class=["'][^"']*chapter-?title[^"']*["'][^>]*>([\s\S]*?)<\/\1>/i)
  if (headingMatch) {
    const title = textOf(headingMatch[2])
    if (title.length > 0 && title.length <= 120) return title
  }

  const text = textOf(html)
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

  // With a real TOC, a section it leaves untitled is not a chapter (copyright,
  // "Also by", the second half of a split chapter). Guessing a title from its
  // first heading undid that and listed front matter as chapters.
  const hasToc = (tocTitles || []).some((title) => String(title || '').trim())
  const sectionChunks = parts.map((part) => splitToChunks(stripHtml(part)))
  const starts = []
  const chunkChars = []
  for (const chunks of sectionChunks) {
    starts.push(chunkChars.length)
    for (const chunk of chunks) chunkChars.push(chunk.length + 1)
  }
  const total = chunkChars.length

  const sectionEntries = parts
    .map((part, index) => ({
      title: hasToc ? (tocTitles[index] || '') : extractSectionTitle(part, index),
      startChunk: starts[index],
    }))
    .filter((entry) => entry.title.trim() && !/^Page \d+$/i.test(entry.title))
  const inner = innerChapterEntries(parts, { tocTitles, sectionChunks, sectionStarts: starts })
  const entries = mergeChapterEntries(sectionEntries, inner)

  return entries.map((entry, position) => {
    const end = position + 1 < entries.length ? entries[position + 1].startChunk : total
    let chars = 0
    for (let index = entry.startChunk; index < end; index += 1) chars += chunkChars[index]
    return {
      ...splitChapterTitle(entry.title),
      title: entry.title,
      startChunk: entry.startChunk,
      chunkCount: Math.max(0, end - entry.startChunk),
      pages: pagesFor(chars),
    }
  })
}

// ── Chapters hidden inside one long section ──────────────────────────────────
// Some EPUBs (calibre conversions especially) put the whole novel in one file,
// with chapter titles as ordinary short paragraphs and a table of contents of
// one entry ("Start"). American Psycho is one: 54 chapters, none of them in the
// TOC or marked up as headings. When the book's own TOC cannot account for the
// text, the titles are found in the text itself: a short, title-like line on
// its own, followed by body text, spaced the way chapters are. Each becomes an
// entry pointing at the exact sentence it starts on; sections are never split,
// so chunk indices (saved positions, highlights, narration) do not move.

// A section must hold this much text before its inside is searched.
const INNER_MIN_SECTION_CHARS = 20000
// Titles closer together than this are a list, a poem or a letter, not chapters.
const INNER_MIN_GAP_CHARS = 250
const INNER_MIN_FOUND = 3
const SMALL_WORDS = new Set(['a', 'an', 'and', 'the', 'of', 'in', 'on', 'at', 'to', 'for', 'with', 'by', 'from', 'or', 'nor', 'but', 'as', 'then', 'into', 'over', 'de', 'la', 'le', 'von', 'van'])

// The section's text as its block-level lines (paragraphs, divs, headings).
const blockLines = (html) => decodeEntities(String(html || '')
  .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
  .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
  .replace(/<\/(p|div|h[1-6]|li|blockquote|section|tr)>|<br\s*\/?>|<hr[^>]*>/gi, '\n')
  .replace(/<[^>]+>/g, ' '))
  .split('\n')
  .map((line) => line.replace(/\s+/g, ' ').trim())
  .filter(Boolean)

export function looksLikeChapterTitle(line) {
  const text = String(line || '').trim()
  if (text.length < 2 || text.length > 60) return false
  if (!/^[\p{Lu}\p{N}]/u.test(text)) return false
  // Sentences, dialogue and list items end or start with punctuation.
  if (/[.,;:…"“”‘’'\-–—)]$/.test(text) || /^["“”‘’'\-–—(*•]/.test(text)) return false
  const words = text.split(/\s+/)
  if (words.length > 8) return false
  if (CHAPTER_PREFIX.test(text) || /^[IVXLCDM]+$/.test(text) || /^\d{1,3}$/.test(text)) return true
  const letters = text.replace(/[^\p{L}]/gu, '')
  if (letters.length >= 3 && letters === letters.toUpperCase()) return true
  // Title case: every word that matters starts with a capital or a digit.
  const significant = words.filter((word, index) => index === 0 || !SMALL_WORDS.has(word.toLowerCase()))
  const capitalised = significant.filter((word) => /^[\p{Lu}\p{N}&'’]/u.test(word))
  return capitalised.length === significant.length
}

const normaliseForMatch = (value) => String(value || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

// Inner chapter titles of one section, as { title, offset } (offset in the
// section's text), or [] when what is there does not look like chapters.
export function innerChapterTitles(html) {
  const lines = blockLines(html)
  const found = []
  let offset = 0
  let lastAt = -Infinity
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]
    // A title introduces prose: the line after it is a real paragraph. Scraps
    // of a line or two (a drop-cap letter split off by the converter) are
    // looked past.
    let n = i + 1
    while (n < lines.length && n <= i + 2 && lines[n].length <= 3) n += 1
    // Prose: not another title, and the next few lines carry real text (a
    // chapter may open on short lines of dialogue).
    const following = lines.slice(n, n + 3)
    const next = following.length && !looksLikeChapterTitle(following[0])
      ? following.join(' ')
      : ''
    if (looksLikeChapterTitle(line) && next.length >= 120 && offset - lastAt >= INNER_MIN_GAP_CHARS) {
      found.push({ title: line, offset })
      lastAt = offset
    }
    offset += line.length + 1
  }
  if (found.length < INNER_MIN_FOUND) return []
  // Chapters cover the text; a handful of hits in the first pages is a title page.
  const span = found.at(-1).offset - found[0].offset
  if (span < offset * 0.3) return []
  return found
}

// Entries for chapters inside sections, as { title, startChunk } (global chunk
// index). Only searched when the book's own TOC leaves most of the text without
// an entry: no TOC at all, fewer than three entries, or one section holding
// most of the book.
export function innerChapterEntries(parts, { tocTitles = [], sectionChunks, sectionStarts } = {}) {
  const titled = (tocTitles || []).filter((title) => String(title || '').trim()).length
  const lengths = parts.map((part) => stripHtml(part).length)
  const totalChars = lengths.reduce((sum, value) => sum + value, 0) || 1
  const entries = []
  parts.forEach((part, index) => {
    if (lengths[index] < INNER_MIN_SECTION_CHARS) return
    if (titled >= 3 && lengths[index] / totalChars < 0.4) return
    const titles = innerChapterTitles(part)
    if (!titles.length) return
    const text = stripHtml(part)
    const chunks = sectionChunks?.[index] || splitToChunks(text)
    const base = sectionStarts?.[index] ?? 0
    // Where each chunk sits in the section text (chunks are cut from it in order).
    const chunkAt = []
    let from = 0
    for (const chunk of chunks) {
      // A chunk's text can differ slightly from the section text (quotes,
      // spacing), so a short head is tried too; failing both, it is assumed to
      // follow on directly — an estimate, which the search below corrects.
      let found = text.indexOf(chunk.slice(0, 24), from)
      if (found < 0 || found - from > 400) found = text.indexOf(chunk.slice(0, 10), from)
      const at = found >= 0 && found - from <= 400 ? found : from
      chunkAt.push(at)
      from = at + Math.max(1, chunk.length - 2)
    }
    const opensWith = (chunk, key) => {
      const value = normaliseForMatch(chunk)
      return value === key || value.startsWith(`${key} `)
    }
    let previous = -1
    for (const { title, offset } of titles) {
      // The title's own occurrence nearest where the line scan saw it — never a
      // sentence elsewhere that happens to begin with the same words ("Girls").
      let pos = -1
      let best = Infinity
      for (let hit = text.indexOf(title, Math.max(0, offset - 3000)); hit >= 0 && hit <= offset + 3000; hit = text.indexOf(title, hit + 1)) {
        const distance = Math.abs(hit - offset)
        if (distance < best) { best = distance; pos = hit }
      }
      if (pos < 0) continue
      // The chunk holding the title's first character.
      let lo = 0
      let hi = chunkAt.length - 1
      let at = 0
      while (lo <= hi) {
        const mid = (lo + hi) >> 1
        if (chunkAt[mid] <= pos) { at = mid; lo = mid + 1 } else hi = mid - 1
      }
      // The estimate can be off by a few sentences; the chapter starts on the
      // nearby sentence that opens with its title ("Rat The…"). Nearest wins,
      // so a sentence elsewhere starting with the same word cannot take it.
      const key = normaliseForMatch(title)
      if (!opensWith(chunks[at], key)) {
        let pick = -1
        for (let step = 1; step <= 120 && pick < 0; step += 1) {
          if (at + step < chunks.length && opensWith(chunks[at + step], key)) pick = at + step
          else if (at - step > previous && at - step >= 0 && opensWith(chunks[at - step], key)) pick = at - step
        }
        if (pick >= 0) at = pick
      }
      if (at <= previous) continue
      // A title the converter ran into the sentence before it ("…looks like
      // this Rat The following…") starts mid-sentence: keep where, so a jump
      // can land on the title itself rather than the sentence's first line.
      const within = chunks[at].indexOf(title)
      // Chunk text is whitespace-collapsed, the same unit as the reader's
      // character offsets (buildTextIndex), so the index carries over.
      const charOffset = within > 0 ? within : 0
      entries.push({ title, startChunk: base + at, ...(charOffset ? { charOffset } : {}) })
      previous = at
    }
  })
  return entries
}

// Section entries and inner entries in reading order; at the same sentence the
// book's own TOC title wins.
export function mergeChapterEntries(sectionEntries = [], innerEntries = []) {
  const taken = new Set(sectionEntries.map((entry) => entry.startChunk))
  const inner = []
  for (const entry of innerEntries) {
    if (taken.has(entry.startChunk)) continue
    taken.add(entry.startChunk)
    inner.push({ ...entry, inner: true })
  }
  // Stable: sections that share a start (an image-only cover before chapter 1)
  // keep their order, and a section entry sorts before an inner one.
  return [...sectionEntries, ...inner]
    .map((entry, order) => ({ entry, order }))
    .sort((a, b) => a.entry.startChunk - b.entry.startChunk || a.order - b.order)
    .map(({ entry }) => entry)
}

// A PDF outline is a tree (Part → Chapter → Section). Flattening all of it
// listed sub-sections as chapters and gave "Part One" a 1-page chapter when it
// shares a page with "Chapter 1". Chapters come from ONE level: the top level,
// unless it only holds a few parts and the next level down is where the
// chapters are. Same-page entries collapse into the deeper one.
export function chaptersFromPdfToc(tocItems = [], totalPages = 0) {
  const all = (tocItems || [])
    .filter((item) => item?.title && Number(item.page) > 0)
    .map((item, order) => ({
      title: String(item.title).trim(),
      page: Math.floor(Number(item.page)),
      level: Math.max(0, Math.floor(Number(item.level) || 0)),
      order,
    }))
  const countAt = (level) => all.filter((item) => item.level === level).length
  const chapterLevel = countAt(0) < 4 && countAt(1) > countAt(0) ? 1 : 0
  const items = []
  for (const item of all
    .filter((entry) => entry.level <= chapterLevel)
    .sort((a, b) => a.page - b.page || a.order - b.order)) {
    const previous = items.at(-1)
    if (previous && previous.page === item.page) {
      if (item.level > previous.level) items[items.length - 1] = item
      continue
    }
    items.push(item)
  }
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
