import { buildPdfManifest } from './usePdfManifest.js'
import { selectPdfEvidencePages, collectDocumentEvidence } from './documentIntelligence.js'

// Intelligence reads a bounded set of real pages independently of reading-text
// extraction. Preserve their original page numbers for verification.
export async function extractPdfEvidence(source, { fileName = '', path = '' } = {}) {
  const pdf = await loadPdfDocument(source)
  if (!pdf) throw new Error('PDF source unavailable')
  try {
    let metadata = null
    try { metadata = await pdf.getMetadata() } catch {}
    const tocItems = await extractPdfOutline(pdf)
    const parts = []
    for (const pageNumber of selectPdfEvidencePages(pdf.numPages, tocItems)) {
      const page = await pdf.getPage(pageNumber)
      try {
        const text = await page.getTextContent()
        const lines = bucketTextLines(text.items).map((line) => `<p>${escapeHtml(line.text)}</p>`).join('')
        parts.push(`<div data-pdf-page="${pageNumber}">${lines}</div>`)
      } finally { page.cleanup() }
    }
    return collectDocumentEvidence({ format: 'pdf', content: parts.join(''), pages: pdf.numPages,
      fileName, path, tocItems, embeddedTitle: metadata?.info?.Title, embeddedAuthor: metadata?.info?.Author })
  } finally { await pdf.destroy() }
}

const escapeHtml = (str) =>
  str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export function buildPdfPagesHtml(pageParagraphs = []) {
  return pageParagraphs
    .map((paragraphs, index) => {
      const content = (paragraphs || [])
        .map(value => String(value || '').trim())
        .filter(Boolean)
        .map(value => `<p>${escapeHtml(value)}</p>`)
        .join('\n')
      return `<div data-pdf-page="${index + 1}">${content}</div>`
    })
    .join('\n<hr class="chapter-break" />\n')
}

export function formatPdfTocTitle(title, page) {
  const value = String(title || '').trim()
  const pageNumber = Number(page)
  if (!value || !Number.isFinite(pageNumber)) return value.replace(/\s+/g, ' ')

  const escapedPage = String(pageNumber).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return value
    .replace(new RegExp(`(?:\\.{2,}|\\s{2,})\\s*${escapedPage}\\s*$`), '')
    .replace(/\.{2,}\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

async function resolveOutlinePage(pdf, dest) {
  try {
    const resolvedDest = typeof dest === 'string'
      ? await pdf.getDestination(dest)
      : dest

    const pageRef = Array.isArray(resolvedDest) ? resolvedDest[0] : null
    if (!pageRef) return null

    if (typeof pageRef === 'number') return pageRef
    return (await pdf.getPageIndex(pageRef)) + 1
  } catch {
    return null
  }
}

export async function extractPdfOutline(pdf) {
  const outline = await pdf.getOutline()
  if (!outline?.length) return []

  const tocItems = []

  async function walk(items, level = 0) {
    for (const item of items) {
      const title = item.title?.replace(/\s+/g, ' ').trim()
      const page = await resolveOutlinePage(pdf, item.dest)

      if (title && page) {
        tocItems.push({ title, page, level })
      }

      if (item.items?.length) {
        await walk(item.items, level + 1)
      }
    }
  }

  await walk(outline)
  return tocItems
}

export const pdfSourceToBytes = async (source) => {
  if (!source) return null
  if (source instanceof Uint8Array) return source
  if (source instanceof ArrayBuffer) return new Uint8Array(source.slice(0))
  if (typeof Blob !== 'undefined' && source instanceof Blob) {
    return new Uint8Array(await source.arrayBuffer())
  }
  if (typeof source === 'string') {
    // A device-file / remote URL (not inline base64): fetch its bytes.
    if (!source.startsWith('data:') && /^(https?:|capacitor:|file:|blob:)/i.test(source)) {
      try {
        const response = await fetch(source)
        return new Uint8Array(await response.arrayBuffer())
      } catch {
        return null
      }
    }
    const base64 = source.includes(',') ? source.split(',')[1] : source
    const binary = atob(base64)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    return bytes
  }
  return null
}

function bucketTextLines(items, tolerance = 3) {
  const buckets = []

  for (const item of items) {
    const text = item.str?.replace(/\s+/g, ' ').trim()
    if (!text) continue

    const x = item.transform?.[4] ?? 0
    const y = item.transform?.[5] ?? 0
    let bucket = buckets.find(line => Math.abs(line.y - y) <= tolerance)

    if (!bucket) {
      bucket = { y, items: [] }
      buckets.push(bucket)
    }

    bucket.items.push({ text, x, width: Number(item.width) || 0 })
  }

  return buckets
    .sort((a, b) => b.y - a.y)
    .map(line => {
      const items = line.items.sort((a, b) => a.x - b.x)
      // `spaced` keeps a visible wide gap as "   ", so a contents line with a
      // right-aligned page number and no dot leaders ("The Boy Who Lived   1")
      // can still be told apart from a title that merely ends in a number.
      let spaced = ''
      items.forEach((item, index) => {
        const previous = items[index - 1]
        if (previous) {
          const charWidth = previous.width && previous.text.length ? previous.width / previous.text.length : 0
          const gap = previous.width ? item.x - (previous.x + previous.width) : 0
          spaced += gap > Math.max(12, charWidth * 3) ? '   ' : ' '
        }
        spaced += item.text
      })
      return {
        y: line.y,
        text: items.map(item => item.text).join(' ').replace(/\s+/g, ' ').trim(),
        spaced: spaced.replace(/ {4,}/g, '   ').trim(),
      }
    })
    .filter(line => line.text)
}

async function loadPdfDocument(source) {
  const bytes = await pdfSourceToBytes(source)
  if (!bytes?.byteLength) return null

  const pdfjsLib = await import('pdfjs-dist')
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.mjs',
    import.meta.url
  ).toString()

  return await pdfjsLib.getDocument({ data: bytes.slice(0) }).promise
}

async function collectPdfPageLines(pdf) {
  const pageLines = []

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum)
    const textContent = await page.getTextContent()
    const lines = bucketTextLines(textContent.items)

    if (lines.length) {
      pageLines.push({ page: pageNum, lines: lines.map(line => line.spaced) })
    }
  }

  return pageLines
}

async function collectPdfPageParagraphs(pdf) {
  const pageParagraphs = []

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum)
    const textContent = await page.getTextContent()
    const lines = bucketTextLines(textContent.items)
    const paragraphs = []
    let paragraph = []
    let lastY = null

    for (const line of lines) {
      const gap = lastY !== null ? lastY - line.y : 0
      if (lastY !== null && gap > 18) {
        if (paragraph.length) paragraphs.push(paragraph.join(' '))
        paragraph = [line.text.trim()]
      } else {
        paragraph.push(line.text.trim())
      }
      lastY = line.y
    }
    if (paragraph.length) paragraphs.push(paragraph.join(' '))
    pageParagraphs.push(paragraphs)
  }

  return pageParagraphs
}

async function collectPdfPageRecords(pdf) {
  const records = []

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum)
    const viewport = page.getViewport({ scale: 1 })
    const textContent = await page.getTextContent()
    records.push({
      page: pageNum,
      width: viewport.width,
      height: viewport.height,
      items: textContent.items
        .filter(item => typeof item?.str === 'string')
        .map(item => ({
          str: item.str,
          width: item.width,
          height: item.height,
          transform: item.transform,
          hasEOL: item.hasEOL,
        })),
    })
  }

  return records
}

function pageParagraphsFromRecords(records) {
  return records.map(record => {
    const lines = bucketTextLines(record.items)
    const paragraphs = []
    let paragraph = []
    let lastY = null

    for (const line of lines) {
      const gap = lastY !== null ? lastY - line.y : 0
      if (lastY !== null && gap > 18) {
        if (paragraph.length) paragraphs.push(paragraph.join(' '))
        paragraph = [line.text.trim()]
      } else {
        paragraph.push(line.text.trim())
      }
      lastY = line.y
    }
    if (paragraph.length) paragraphs.push(paragraph.join(' '))
    return paragraphs
  })
}

export function extractVisiblePdfToc(pageLines) {
  const tocItems = []
  const tocHeadingRe = /^(?:table\s+of\s+contents|contents)$/i
  const dotLeaderRe = /^(.{2,140}?)\s*\.{2,}\s*(\d{1,4})$/i
  const spacedPageRe = /^(.{2,110}?)\s{2,}(\d{1,4})$/i
  const noiseRe = /^(?:page|contents|table\s+of\s+contents)$/i
  let inToc = false
  let pagesScanned = 0
  let lastTocPage = 0

  for (const { page: pdfPage, lines } of pageLines) {
    const candidateLines = lines
      .map(line => line.trim())
      .filter(Boolean)
    const normalizedLines = candidateLines.map(line => line.replace(/\s+/g, ' ').trim())

    if (!inToc) {
      const headingIndex = normalizedLines.findIndex(line => tocHeadingRe.test(line))
      if (headingIndex === -1) continue
      inToc = true
      pagesScanned = 0
      candidateLines.splice(0, headingIndex + 1)
      normalizedLines.splice(0, headingIndex + 1)
    }

    pagesScanned++
    let entriesOnPage = 0

    for (let i = 0; i < candidateLines.length; i++) {
      const rawLine = candidateLines[i]
      const normalizedLine = normalizedLines[i] || rawLine.replace(/\s+/g, ' ').trim()
      if (noiseRe.test(normalizedLine)) continue

      const matches = [...normalizedLine.matchAll(/(.{2,140}?)\s*\.{2,}\s*(\d{1,4})(?=\s+[A-Z0-9]|\s*$)/g)]
      if (!matches.length) {
        const singleMatch = normalizedLine.match(dotLeaderRe) || rawLine.match(spacedPageRe)
        if (singleMatch) matches.push(singleMatch)
      }

      for (const match of matches) {
        const title = match[1]
          .replace(/\s+/g, ' ')
          .replace(/[.:;-]+$/, '')
          .trim()
        const page = Number(match[2])

        if (!title || Number.isNaN(page)) continue

        tocItems.push({
          title,
          page: Math.max(1, page),
          level: 0,
        })
        entriesOnPage++
      }
    }

    if (tocItems.length && entriesOnPage === 0) break
    if (entriesOnPage) lastTocPage = Number(pdfPage) || lastTocPage
    if (pagesScanned >= 6) break
  }

  return alignPrintedPageNumbers(tocItems, pageLines, lastTocPage)
}

const foldTocText = (value) => String(value || '').toLowerCase().replace(/[^\p{Letter}\p{Number}]+/gu, ' ').trim()

// A printed contents page lists the BOOK's page numbers, but navigation needs
// the PDF's own page index. They differ by the cover and front matter (often
// 5–20 pages), which sent every printed-TOC link that far off. Find where each
// listed title actually opens (its first appearance near the top of a page
// after the contents) and shift every entry by the offset most entries agree on.
export function alignPrintedPageNumbers(tocItems = [], pageLines = [], lastTocPage = 0) {
  if (!tocItems.length) return tocItems
  const pages = (pageLines || [])
    .filter(({ page }) => Number(page) > lastTocPage)
    .map(({ page, lines = [] }) => ({ page: Number(page), head: ` ${lines.slice(0, 6).map(foldTocText).join(' ')} ` }))
  const votes = new Map()
  let checked = 0
  for (const item of tocItems.slice(0, 20)) {
    const key = foldTocText(item.title)
    if (key.length < 4) continue
    checked += 1
    const found = pages.find(({ head }) => head.includes(` ${key} `))
    if (!found) continue
    const offset = found.page - item.page
    if (offset < -5 || offset > 80) continue
    votes.set(offset, (votes.get(offset) || 0) + 1)
  }
  const [offset, count] = [...votes.entries()].sort((a, b) => b[1] - a[1])[0] || [0, 0]
  // Agreement, not one coincidence: two titles (or the only one checked).
  if (!offset || count < Math.min(2, checked)) return tocItems
  const lastPage = Math.max(0, ...(pageLines || []).map(({ page }) => Number(page) || 0))
  return tocItems.map((item) => ({
    ...item,
    page: Math.max(1, lastPage ? Math.min(lastPage, item.page + offset) : item.page + offset),
  }))
}

// Some books have chapter headings but neither bookmarks nor a printed TOC.
// Only use strong, standalone headings near the start of a page: ordinary body
// text and printed TOC entries must not become navigation targets.
export function inferPdfChapterToc(pageLines = []) {
  const candidates = []
  const numberWords = new Set('one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' '))
  const heading = /^(?:(?:chapter|part|book|section)\s+(?:\d+|[ivxlcdm]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)(?:\s*[:.\-–—]\s*|\s+)?(?:.{1,75})?|prologue|epilogue|introduction|preface|afterword|conclusion)$/i
  for (const { page, lines = [] } of pageLines) {
    const firstLines = lines.map(line => String(line).replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 10)
    let title = null
    for (let i = 0; i < firstLines.length; i++) {
      const line = firstLines[i]
      if (line.length > 90 || /\.{2,}\s*\d+$/.test(line)) continue
      const compact = /^[A-Z](?:\s+[A-Z]){1,20}$/i.test(line) ? line.replace(/\s+/g, '').toLowerCase() : ''
      const label = numberWords.has(compact)
        ? `Chapter ${compact[0].toUpperCase()}${compact.slice(1)}`
        : compact === 'epilogue' ? 'Epilogue'
          : compact === 'prologue' ? 'Prologue'
            : compact === 'inthebeginning' ? 'In the Beginning' : null
      if (label || heading.test(line)) {
        const next = firstLines[i + 1] || ''
        const subtitle = next.length <= 75 && /^[A-Z][A-Z\s,'’:\-–—]+$/.test(next) && !/^\d+$/.test(next)
          ? next.toLowerCase().replace(/(^|[\s\-–—])\p{L}/gu, match => match.toUpperCase())
          : ''
        title = `${label || line}${subtitle ? ` — ${subtitle}` : ''}`
        break
      }
    }
    if (title) candidates.push({ title, page: Number(page), level: 0 })
  }
  // A single apparent heading could be a cover or running header.
  if (candidates.length < 2) return []
  const seen = new Set()
  return candidates.filter(item => {
    const key = item.title.toLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    return Number.isInteger(item.page) && item.page > 0
  })
}

export async function extractPdfTocFromDocument(pdf, pageLines = null) {
  const outlineItems = await extractPdfOutline(pdf)
  if (outlineItems.length) return outlineItems

  const lines = pageLines ?? await collectPdfPageLines(pdf)
  const printedToc = extractVisiblePdfToc(lines)
  return printedToc.length ? printedToc : inferPdfChapterToc(lines)
}

export async function extractPdfTocFromSource(source) {
  let pdf = null

  try {
    pdf = await loadPdfDocument(source)
    if (!pdf) return []
    return await extractPdfTocFromDocument(pdf)
  } catch (error) {
    console.warn('[PDF] Table of contents extraction failed.', error)
    return []
  } finally {
    try {
      await pdf?.destroy?.()
    } catch {}
  }
}

export async function extractPdf(file) {
  const arrayBuffer = await file.arrayBuffer()
  const source = arrayBuffer.slice(0)
  let pdf = null
  try {
    pdf = await loadPdfDocument(arrayBuffer)
    const numPages = pdf.numPages
    let embedded = null
    try { embedded = await pdf.getMetadata?.() } catch {}
    let tocItems = await extractPdfOutline(pdf)
    const pageRecords = await collectPdfPageRecords(pdf)
    const pageLinesForToc = pageRecords.map(record => ({
      page: record.page,
      lines: bucketTextLines(record.items).map(line => line.spaced),
    }))

    if (!tocItems.length) tocItems = extractVisiblePdfToc(pageLinesForToc)
    if (!tocItems.length) tocItems = inferPdfChapterToc(pageLinesForToc)

    const html = buildPdfPagesHtml(pageParagraphsFromRecords(pageRecords))
    const pdfManifest = buildPdfManifest(pageRecords)
    return { content: html || null, pages: numPages, source, tocItems, pdfManifest,
      embeddedTitle: embedded?.info?.Title || '', embeddedAuthor: embedded?.info?.Author || '' }
  } catch (error) {
    console.warn('[PDF] Text extraction failed; preserving original PDF source for page rendering.', error)
    return { content: null, pages: 0, source, tocItems: [] }
  } finally { if (pdf) await pdf.destroy() }
}

export async function extractPdfContentFromSource(source) {
  let pdf = null
  try {
    pdf = await loadPdfDocument(source)
    if (!pdf) return { content: null, pages: 0 }
    const pageRecords = await collectPdfPageRecords(pdf)
    return {
      content: buildPdfPagesHtml(pageParagraphsFromRecords(pageRecords)),
      pages: pdf.numPages,
      pdfManifest: buildPdfManifest(pageRecords),
    }
  } finally {
    try {
      await pdf?.destroy?.()
    } catch {}
  }
}

export async function extractPdfManifestFromSource(source) {
  let pdf = null
  try {
    pdf = await loadPdfDocument(source)
    if (!pdf) return null
    return buildPdfManifest(await collectPdfPageRecords(pdf))
  } finally {
    try {
      await pdf?.destroy?.()
    } catch {}
  }
}

// Figures for Reflow. Kept here so every pdf.js document load in the app goes
// through the same worker setup.
export async function extractPdfFiguresFromSource(source, options = {}) {
  let pdf = null
  try {
    pdf = await loadPdfDocument(source)
    if (!pdf) return null
    const { extractPdfFigures } = await import('./usePdfFigures.js')
    return await extractPdfFigures(pdf, options)
  } finally {
    try {
      await pdf?.destroy?.()
    } catch {}
  }
}

export async function extractPdfTextFromSource(source) {
  const pdf = await loadPdfDocument(source)
  if (!pdf) return ''
  try {
  const pages = []

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum)
    const textContent = await page.getTextContent()
    const lines = bucketTextLines(textContent.items).map(line => line.text)

    if (lines.length) {
      pages.push(lines.join('\n'))
    }
  }

  return pages
    .join('\n\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  } finally { await pdf.destroy() }
}
