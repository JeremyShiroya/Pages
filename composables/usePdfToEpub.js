// PDF → EPUB, in the app.
//
// utils/pdfToEpub.js does the reading and the rebuilding; this file is the
// browser glue around it: pdf.js loading, turning decoded image objects into
// PNG files with a canvas, rendering an equation's region, zipping, and the
// cached copy a PDF's Reflow view reads.
//
// Reflow IS the converted EPUB: the same bytes the Convert to EPUB page hands
// out, opened through extractEpub exactly like an imported EPUB — which is why
// a reflowed PDF looks the way the publisher's EPUB of the same book does.

import { readPdfForEpub, structureBook, buildEpubEntries, packageEpub, PDF_EPUB_VERSION } from '~/utils/pdfToEpub.js'
import { loadPdfDocument } from '~/composables/usePdfExtractor.js'
import { carriedBookDetails } from '~/utils/bookCarry.js'

export { PDF_EPUB_VERSION }

function makeCanvas(width, height) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

async function canvasToPng(canvas) {
  const blob = typeof canvas.convertToBlob === 'function'
    ? await canvas.convertToBlob({ type: 'image/png' })
    : await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) return null
  return new Uint8Array(await blob.arrayBuffer())
}

// pdf.js image kinds: 1 = 1-bit grey, 2 = RGB, 3 = RGBA.
function toRgba({ width, height, data, kind }) {
  const out = new Uint8ClampedArray(width * height * 4)
  if (kind === 3) {
    out.set(data.subarray ? data.subarray(0, out.length) : data.slice(0, out.length))
    return out
  }
  if (kind === 2) {
    for (let i = 0, j = 0; i < width * height; i += 1, j += 3) {
      out[i * 4] = data[j]
      out[i * 4 + 1] = data[j + 1]
      out[i * 4 + 2] = data[j + 2]
      out[i * 4 + 3] = 255
    }
    return out
  }
  if (kind === 1) {
    const rowBytes = (width + 7) >> 3
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const v = (data[y * rowBytes + (x >> 3)] >> (7 - (x & 7))) & 1 ? 255 : 0
        const o = (y * width + x) * 4
        out[o] = v; out[o + 1] = v; out[o + 2] = v; out[o + 3] = 255
      }
    }
    return out
  }
  return null
}

// A decoded pdf.js image object → PNG bytes at its native pixel size (the size
// the publisher's file had, which is what the EPUB carries).
async function encodeImage(object) {
  const width = Number(object?.width) || 0
  const height = Number(object?.height) || 0
  if (!width || !height) return null
  const canvas = makeCanvas(width, height)
  const ctx = canvas.getContext('2d')
  if (object.bitmap) {
    ctx.drawImage(object.bitmap, 0, 0)
  } else if (object.data) {
    const rgba = toRgba(object)
    if (!rgba) return null
    ctx.putImageData(new ImageData(rgba, width, height), 0, 0)
  } else {
    return null
  }
  const bytes = await canvasToPng(canvas)
  return bytes ? { bytes, mime: 'image/png', width, height } : null
}

// An equation set in a math font has no text form worth keeping: it becomes a
// sharp picture of exactly its region of the page.
async function renderRegion(page, box) {
  const scale = 3
  const width = Math.max(1, Math.ceil((box.right - box.left) * scale))
  const height = Math.max(1, Math.ceil((box.bottom - box.top) * scale))
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)
  const viewport = page.getViewport({ scale })
  await page.render({
    canvas,
    canvasContext: ctx,
    viewport,
    transform: [1, 0, 0, 1, -box.left * scale, -box.top * scale],
    background: 'rgba(255,255,255,0)',
  }).promise
  const bytes = await canvasToPng(canvas)
  return bytes ? { bytes, mime: 'image/png', width, height } : null
}

/**
 * Convert a PDF (any source the app stores) to EPUB bytes.
 *
 * onProgress({ stage: 'read' | 'build' | 'pack', done, total })
 * Resolves { bytes: Uint8Array, title, author, sectionPages }.
 */
export async function convertPdfToEpub(source, { title, author, metadata = null, onProgress, signal } = {}) {
  const pdf = await loadPdfDocument(source)
  if (!pdf) throw new Error('This PDF could not be opened.')
  try {
    const { OPS } = await import('pdfjs-dist')
    const doc = await readPdfForEpub(pdf, {
      OPS,
      encodeImage,
      renderRegion,
      signal,
      onProgress: (done, total) => onProgress?.({ stage: 'read', done, total }),
    })
    onProgress?.({ stage: 'build', done: 0, total: 1 })
    // Let the progress paint before the synchronous structure pass.
    await new Promise((resolve) => setTimeout(resolve, 0))
    const book = structureBook(doc)
    const built = buildEpubEntries(doc, book, { title, author, metadata })
    onProgress?.({ stage: 'pack', done: 0, total: 1 })
    const { default: JSZip } = await import('jszip')
    const bytes = await packageEpub(built.entries, JSZip)
    return { bytes, title: built.title, author: built.author, sectionPages: built.sectionPages }
  } finally {
    try { await pdf.destroy() } catch {}
  }
}

// One overall 0–100 figure for a progress bar: reading the pages is nearly
// all of the work.
export function conversionPercent(progress) {
  if (!progress) return 0
  if (progress.stage === 'read') return Math.round((progress.done / Math.max(1, progress.total)) * 90)
  if (progress.stage === 'build') return 92
  if (progress.stage === 'pack') return 96
  return 100
}

// The page a section starts on: its first page marker (the converter puts
// data-pdf-page on the first block of every page).
export function firstMarkedPage(html, fallback = 0) {
  const match = /data-pdf-page="(\d+)"/.exec(html || '')
  return match ? Number(match[1]) : fallback
}

/**
 * Reflow for a stored PDF: the cached converted EPUB (converting it the first
 * time), opened with the EPUB extractor. Resolves
 * { content, tocTitles, sections: [{ title, html, page }] }.
 */
export async function loadPdfReflowEpub({ bookId, source, title, author, storage, onProgress, signal }) {
  let bytes = null
  try { bytes = await storage.getReflowEpub(bookId, PDF_EPUB_VERSION) } catch {}
  if (!bytes) {
    const converted = await convertPdfToEpub(source, { title, author, onProgress, signal })
    bytes = converted.bytes
    try {
      await storage.saveReflowEpub(bookId, PDF_EPUB_VERSION, bytes)
    } catch (error) {
      // Still readable now; it converts again next time.
      console.warn('[Reflow] Could not keep the converted EPUB:', error)
    }
  }
  const { extractEpub } = await import('~/composables/useEpubExtractor.js')
  const { splitContentSections } = await import('~/composables/useTTS.js')
  const extracted = await extractEpub(new File([bytes], `${bookId}.epub`, { type: 'application/epub+zip' }))
  const parts = splitContentSections(extracted.content || '')
  let page = 1
  const sections = parts.map((html, i) => {
    page = firstMarkedPage(html, page)
    return { title: extracted.tocTitles?.[i] || '', html, page }
  })
  return { content: extracted.content, tocTitles: extracted.tocTitles || [], sections }
}

// The OPF metadata for a library book's EPUB (see opfBookMetadata).
export function epubMetadataFor(book, { genres = [] } = {}) {
  if (!book) return null
  const pagesBook = { ...carriedBookDetails(book), title: book.title || '', author: book.author || '' }
  // Local cover files mean nothing on another install; web addresses travel.
  if (!/^https?:/i.test(String(pagesBook.originalCover || ''))) delete pagesBook.originalCover
  return {
    description: book.blurb || '',
    publisher: book.publisher || '',
    date: book.publishYear || '',
    subjects: genres,
    series: book.series || '',
    seriesIndex: book.seriesInstallment || '',
    pagesBook,
  }
}
