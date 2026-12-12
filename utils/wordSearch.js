// Word search inside one book.
//
// Matching ignores case and accents ("cafe" finds "Café") but the snippet
// shows the book's own text. Results point at the reader's position units:
// a chunk index for reflowable text, a page for a PDF read as pages.

const fold = (value) => String(value || '').normalize('NFKD').replace(/\p{Mark}/gu, '').toLowerCase()

// Folded text plus, for each folded character, where it came from in the
// original, so a match found in folded text can be cut from the original.
const foldWithMap = (text) => {
  let folded = ''
  const map = []
  for (let i = 0; i < text.length; i += 1) {
    const piece = fold(text[i])
    for (let k = 0; k < piece.length; k += 1) map.push(i)
    folded += piece
  }
  map.push(text.length)
  return { folded, map }
}

const isWordChar = (ch) => !!ch && /[\p{Letter}\p{Number}]/u.test(ch)

/**
 * @param {Array<string|{text:string,page?:number}>} chunks
 * @param {string} query
 * @param {{ wholeWord?: boolean, limit?: number, context?: number }} options
 * @returns {{ results: Array<{ chunk:number, page:number|null, before:string, match:string, after:string }>, total:number, truncated:boolean }}
 */
export function searchChunks(chunks, query, { wholeWord = false, limit = 400, context = 60 } = {}) {
  const needle = fold(query).trim()
  const results = []
  let total = 0
  if (needle.length < 2 || !Array.isArray(chunks)) return { results, total, truncated: false }

  chunks.forEach((entry, chunk) => {
    const text = typeof entry === 'string' ? entry : String(entry?.text || '')
    if (!text) return
    // Quick reject before building the character map.
    if (!fold(text).includes(needle)) return
    const { folded, map } = foldWithMap(text)
    let from = 0
    for (;;) {
      const at = folded.indexOf(needle, from)
      if (at < 0) break
      from = at + needle.length
      const start = map[at]
      const end = map[at + needle.length]
      if (wholeWord && (isWordChar(text[start - 1]) || isWordChar(text[end]))) continue
      total += 1
      if (results.length >= limit) continue
      const beforeStart = Math.max(0, start - context)
      const afterEnd = Math.min(text.length, end + context)
      results.push({
        chunk,
        page: typeof entry === 'object' && Number.isFinite(entry?.page) ? entry.page : null,
        // A cut-off first word is dropped so the snippet starts on a whole word.
        before: beforeStart > 0
          ? `…${text.slice(beforeStart, start).replace(/^\S*\s/, '')}`
          : text.slice(0, start),
        match: text.slice(start, end),
        after: text.slice(end, afterEnd) + (afterEnd < text.length ? '…' : ''),
      })
    }
  })

  return { results, total, truncated: total > results.length }
}

// Which section (chapter) a chunk belongs to, from per-section chunk counts.
export function sectionOfChunk(sectionCounts, chunkIndex) {
  let offset = 0
  for (let i = 0; i < (sectionCounts || []).length; i += 1) {
    const count = Number(sectionCounts[i]) || 0
    if (chunkIndex < offset + count) return i
    offset += count
  }
  return -1
}
