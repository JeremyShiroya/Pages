// Shared sentence-chunk → DOM-span mapping.
//
// Wraps every readable chunk of a rendered section in a
// `<span data-tts-chunk="N">` so narration can highlight the exact sentence.
// Used by the desktop/scroll reader (pages/reader/[id].vue) and the mobile
// paged renderer (components/mobile/ReaderPagedEpub.vue).

export const normalizeForSearch = (value) => (value || '').replace(/\s+/g, ' ').trim()

export function decodeHtmlEntities(text) {
  if (!import.meta.client || !text) return text || ''
  if (!text.includes('&')) return text
  const el = document.createElement('textarea')
  // Protect raw "<" so the parser can't swallow following text as a tag
  el.innerHTML = text.replace(/</g, '&lt;')
  return el.value
}

export function buildTextIndex(container) {
  const map = []
  let text = ''

  const appendSpace = (node, offset) => {
    if (!text || text.endsWith(' ')) return
    text += ' '
    map.push({ node, offset: Math.min(offset, node.nodeValue.length), synthetic: true })
  }

  const walker = (container.ownerDocument || document).createTreeWalker(
    container,
    NodeFilter.SHOW_TEXT,
    {
      acceptNode(node) {
        if (!node.nodeValue?.trim()) return NodeFilter.FILTER_REJECT
        if (node.parentElement?.closest('script, style')) return NodeFilter.FILTER_REJECT
        return NodeFilter.FILTER_ACCEPT
      },
    }
  )

  let node
  while ((node = walker.nextNode())) {
    const value = node.nodeValue
    for (let i = 0; i < value.length; i++) {
      const ch = value[i]
      const code = ch.charCodeAt(0)
      // Soft hyphens / zero-width chars are stripped from chunk targets too
      if (code === 0xAD || (code >= 0x200B && code <= 0x200D) || code === 0xFEFF) continue
      if (/\s/.test(ch)) {
        appendSpace(node, i)
      } else {
        text += ch
        map.push({ node, offset: i, synthetic: false })
      }
    }
    appendSpace(node, value.length)
  }

  return { text, map }
}

export function resolveRangePoint(map, index, direction) {
  let cursor = index
  while (cursor >= 0 && cursor < map.length && map[cursor]?.synthetic) {
    cursor += direction
  }
  return map[cursor] || null
}

// Wrap every chunk of ONE section in a <span data-tts-chunk> for highlighting.
// Matching is scoped to the section element and chunks are matched in order,
// so an identical sentence elsewhere can't steal the match. The whole sentence
// is matched when possible (exact start AND end); otherwise a prefix locates
// the start and a suffix pins the end, so length drift between the chunk text
// and the rendered DOM never clips the first or last letters.
// `registerSpan(chunkIdx, span)` receives each created span.
export function mapSectionChunks(sectionEl, chunks, baseIdx, registerSpan) {
  const { text, map } = buildTextIndex(sectionEl)
  if (!map.length) return
  const flatLower = text.toLowerCase()
  const ranges = []
  let searchFrom = 0

  for (let i = 0; i < chunks.length; i++) {
    const target = normalizeForSearch(decodeHtmlEntities(chunks[i])).toLowerCase()
    if (!target) continue

    let start = flatLower.indexOf(target, searchFrom)
    let end
    if (start !== -1) {
      // Exact whole-sentence match: both ends are real DOM positions.
      end = start + target.length - 1
    } else {
      const key = target.slice(0, Math.min(120, target.length))
      start = flatLower.indexOf(key, searchFrom)
      if (start === -1 && key.length > 48) start = flatLower.indexOf(key.slice(0, 48), searchFrom)
      if (start === -1) continue
      const suffix = target.slice(-Math.min(24, target.length))
      const suffixFrom = start + Math.max(0, target.length - suffix.length - 12)
      const suffixPos = flatLower.indexOf(suffix, suffixFrom)
      end = suffixPos !== -1 && suffixPos >= start
        ? suffixPos + suffix.length - 1
        : start + target.length - 1
    }
    end = Math.min(end, map.length - 1)
    ranges.push({ chunkIdx: baseIdx + i, start, end })
    searchFrom = end + 1
  }

  // Apply in reverse so wrapping earlier ranges doesn't invalidate later offsets.
  // ONE Range, reused: every live Range in a document is updated on every DOM
  // mutation, so a fresh Range per sentence made wrapping quadratic — measured
  // at ~9 ms per sentence (2.5 s per chapter) on a mid-range phone.
  const doc = sectionEl.ownerDocument || document
  const range = doc.createRange()
  for (let i = ranges.length - 1; i >= 0; i--) {
    const info = ranges[i]
    const startPt = resolveRangePoint(map, info.start, 1)
    const endPt = resolveRangePoint(map, info.end, -1)
    if (!startPt || !endPt) continue
    const runs = blockRuns(map, info.start, info.end, startPt, endPt, sectionEl)
    // Last run first, so earlier runs' boundary nodes stay where they were.
    for (let r = runs.length - 1; r >= 0; r--) {
      const run = runs[r]
      try {
        setRunBoundaries(range, run, sectionEl)
        if (range.collapsed) continue
        const span = doc.createElement('span')
        span.dataset.ttsChunk = String(info.chunkIdx)
        span.appendChild(range.extractContents())
        range.insertNode(span)
        registerSpan?.(info.chunkIdx, span)
      } catch {
        // Overlapping or detached range — skip this piece's highlight.
      }
    }
  }
}

// Elements that start a new block. A sentence's span must never contain one:
// wrapping a heading and a blockquote in one <span> moved them out of place
// and left empty shells (a stray quote bar, an empty bullet, a split <h1>).
const BLOCK_TAGS = new Set([
  'ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'BODY', 'CAPTION', 'DD', 'DETAILS', 'DIV',
  'DL', 'DT', 'FIELDSET', 'FIGCAPTION', 'FIGURE', 'FOOTER', 'FORM', 'H1', 'H2', 'H3', 'H4',
  'H5', 'H6', 'HEADER', 'HGROUP', 'HR', 'HTML', 'LI', 'MAIN', 'NAV', 'OL', 'P', 'PRE',
  'SECTION', 'SUMMARY', 'TABLE', 'TBODY', 'TD', 'TFOOT', 'TH', 'THEAD', 'TR', 'UL',
])
const isBlock = (el) => !!el && el.nodeType === 1 && BLOCK_TAGS.has(el.nodeName.toUpperCase())

function blockOf(node, root) {
  let el = node.parentNode
  while (el && el !== root && !isBlock(el)) el = el.parentNode
  return el || root
}

// Split one chunk's character range into runs of text nodes that share a block.
// Each run becomes its own span, so text from a heading and the quote after it
// is wrapped twice in place instead of once around both blocks.
function blockRuns(map, start, end, startPt, endPt, root) {
  const runs = []
  let current = null
  let lastNode = null
  for (let k = start; k <= end; k++) {
    const entry = map[k]
    if (!entry || entry.synthetic || entry.node === lastNode) continue
    lastNode = entry.node
    const block = blockOf(entry.node, root)
    if (current && current.block === block) {
      current.endNode = entry.node
    } else {
      current = { block, startNode: entry.node, endNode: entry.node }
      runs.push(current)
    }
  }
  for (const run of runs) {
    run.startOffset = run.startNode === startPt.node ? startPt.offset : 0
    run.endOffset = run.endNode === endPt.node
      ? Math.min(endPt.node.nodeValue.length, endPt.offset + 1)
      : run.endNode.nodeValue.length
  }
  // A block nested inside a run's block (text, <p>, more text) sits between its
  // nodes: split there too, so the span never swallows the inner block.
  return runs.flatMap((run) => splitAroundInnerBlocks(run))
}

function splitAroundInnerBlocks(run) {
  if (run.startNode === run.endNode) return [run]
  const pieces = []
  let piece = { ...run, endNode: run.startNode, endOffset: run.startNode.nodeValue.length }
  const doc = run.startNode.ownerDocument
  const walker = doc.createTreeWalker(run.block, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT)
  walker.currentNode = run.startNode
  let crossedBlock = false
  let node
  while ((node = walker.nextNode())) {
    if (node.nodeType === 1) {
      if (isBlock(node)) crossedBlock = true
      continue
    }
    if (!node.nodeValue?.trim()) { if (node === run.endNode) break; else continue }
    if (crossedBlock) {
      pieces.push(piece)
      piece = { ...run, startNode: node, startOffset: 0 }
      crossedBlock = false
    }
    piece.endNode = node
    piece.endOffset = node === run.endNode ? run.endOffset : node.nodeValue.length
    if (node === run.endNode) break
  }
  pieces.push(piece)
  return pieces
}

// Set the range to one run, widened past inline wrappers the run fully covers
// (<span class="label">Chapter 1. </span>) so extracting it leaves no empty
// inline shell behind — never past the run's block.
function setRunBoundaries(range, run, root) {
  // Whitespace at the edge of an inline wrapper belongs to no sentence: take it
  // in, so <span class="label">Chapter 1. </span> isn't split into a
  // whitespace-only copy. Bare whitespace between sentences stays outside.
  const inWrapper = (node) => node.parentNode !== run.block && node.parentNode !== root
    && !isBlock(node.parentNode)
  if (inWrapper(run.startNode) && !run.startNode.previousSibling
    && !run.startNode.nodeValue.slice(0, run.startOffset).trim()) run.startOffset = 0
  if (inWrapper(run.endNode) && !run.endNode.nextSibling
    && !run.endNode.nodeValue.slice(run.endOffset).trim()) run.endOffset = run.endNode.nodeValue.length
  let startContainer = run.startNode
  let startOffset = run.startOffset
  if (startOffset === 0) {
    let node = run.startNode
    while (node.parentNode && node.parentNode !== run.block && node.parentNode !== root
      && !isBlock(node.parentNode) && !node.previousSibling) node = node.parentNode
    if (node !== run.startNode) {
      startContainer = node.parentNode
      startOffset = Array.prototype.indexOf.call(node.parentNode.childNodes, node)
    }
  }
  let endContainer = run.endNode
  let endOffset = run.endOffset
  if (endOffset === run.endNode.nodeValue.length) {
    let node = run.endNode
    while (node.parentNode && node.parentNode !== run.block && node.parentNode !== root
      && !isBlock(node.parentNode) && !node.nextSibling) node = node.parentNode
    if (node !== run.endNode) {
      endContainer = node.parentNode
      endOffset = Array.prototype.indexOf.call(node.parentNode.childNodes, node) + 1
    }
  }
  range.setStart(startContainer, startOffset)
  range.setEnd(endContainer, endOffset)
}

// ── Offscreen wrapping ─────────────────────────────────────────────────────
//
// Wrapping sentences inside the LIVE page edits a fully laid-out document a
// few hundred times per chapter; each edit invalidates style/layout and every
// live Range. On a phone that was multi-second main-thread freezes (taps not
// responding, blank areas while scrolling). The same work in a fresh, inert
// offscreen document takes a few milliseconds; the result is swapped into the
// page with ONE innerHTML assignment.
const WRAP_CACHE_LIMIT = 80
const wrapCache = new Map()

// A fresh document per section: inert (no image loads, no scripts) and free of
// the main page's accumulated live Ranges (~8 ms per chapter on a phone). Some
// DOM emulators cannot run Ranges in such a document; there an inert <template>
// is used instead. Probed once.
let offscreenMode = null
function freshDocumentRoot() {
  const doc = document.implementation.createHTMLDocument('')
  const root = doc.createElement('div')
  doc.body.appendChild(root)
  return root
}
function templateRoot() {
  const template = document.createElement('template')
  template.innerHTML = '<div></div>'
  return template.content.firstChild
}
function offscreenRoot() {
  if (!offscreenMode) {
    offscreenMode = 'template'
    try {
      const probe = freshDocumentRoot()
      probe.innerHTML = '<p>ab cd</p>'
      mapSectionChunks(probe, ['ab cd'], 0)
      if (probe.querySelector('span[data-tts-chunk]')?.textContent === 'ab cd') offscreenMode = 'document'
    } catch {}
  }
  return offscreenMode === 'document' ? freshDocumentRoot() : templateRoot()
}

export function wrapSectionHtml(html, chunks, baseIdx) {
  const source = String(html || '')
  if (!import.meta.client || !source || !chunks?.length) return source
  const key = `${baseIdx}:${chunks.length}:${source.length}`
  const hit = wrapCache.get(key)
  if (hit && hit.source === source && hit.first === chunks[0]) return hit.html
  const root = offscreenRoot()
  root.innerHTML = source
  mapSectionChunks(root, chunks, baseIdx)
  const wrapped = root.innerHTML
  wrapCache.set(key, { source, first: chunks[0], html: wrapped })
  while (wrapCache.size > WRAP_CACHE_LIMIT) wrapCache.delete(wrapCache.keys().next().value)
  return wrapped
}

// Register the spans already present in a container (from wrapSectionHtml).
export function collectChunkSpans(container, registerSpan) {
  if (!container) return 0
  let count = 0
  for (const span of container.querySelectorAll('span[data-tts-chunk]')) {
    const idx = Number(span.dataset.ttsChunk)
    if (!Number.isFinite(idx)) continue
    registerSpan?.(idx, span)
    count += 1
  }
  return count
}

// Every span of the chunk `el` belongs to, in document order. A sentence that
// runs across blocks is one span per block, so highlighting paints all of them.
export function chunkFragments(el) {
  if (!el) return []
  if (!el.isConnected) return [el]
  const idx = el.dataset?.ttsChunk
  const root = el.closest('[id^="ch-"]') || el.closest('.paged-content') || el.parentElement
  const fragments = idx !== undefined && root
    ? [...root.querySelectorAll('span[data-tts-chunk="' + idx + '"]')]
    : [el]
  return fragments.length ? fragments : [el]
}

// Character-exact reading position inside one chunk. A sentence that runs
// across paragraphs is wrapped as several spans with the same data-tts-chunk;
// offsets count across ALL of them, in document order, so any fragment can be
// handed in. Offsets are indices into the combined buildTextIndex map — the
// same unit the paged reader saves as charOffset — so both surfaces speak one
// coordinate.
export function chunkTextIndex(el) {
  if (!el?.isConnected) return { map: [], text: '' }
  const fragments = chunkFragments(el)
  if (fragments.length === 1) return buildTextIndex(fragments[0])
  const map = []
  let text = ''
  for (const fragment of fragments) {
    const part = buildTextIndex(fragment)
    if (text && !text.endsWith(' ') && part.map.length) {
      text += ' '
      map.push({ ...part.map[0], synthetic: true })
    }
    text += part.text
    map.push(...part.map)
  }
  return { map, text }
}

const charRectAt = (map, index) => {
  const point = resolveRangePoint(map, index, 1)
  if (!point) return null
  const range = document.createRange()
  range.setStart(point.node, point.offset)
  range.setEnd(point.node, Math.min(point.node.length, point.offset + 1))
  const rect = range.getBoundingClientRect()
  // A collapsed or detached range measures as an empty box at 0,0 — not a place.
  return rect && (rect.width || rect.height) ? rect : null
}

// The first character whose line reaches the reading line `y` (viewport px).
export function charOffsetAtLine(el, y) {
  if (!el?.isConnected) return 0
  const { map } = chunkTextIndex(el)
  let lo = 0
  let hi = map.length - 1
  // None reaching the line: the sentence ends above it — its last character.
  let found = Math.max(0, map.length - 1)
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const rect = charRectAt(map, mid)
    if (!rect) break
    if (rect.bottom > y + 1) { found = mid; hi = mid - 1 } else lo = mid + 1
  }
  return found
}

// Viewport rect of the character at `offset` inside a chunk (null if unknown).
export function charRectInChunk(el, offset) {
  if (!el?.isConnected || !Number.isFinite(offset) || offset < 0) return null
  const { map } = chunkTextIndex(el)
  if (!map.length) return null
  return charRectAt(map, Math.min(map.length - 1, offset))
}

// Viewport top of the character at `offset` inside a chunk.
export function charTopAt(el, offset) {
  return charRectInChunk(el, offset)?.top ?? null
}
