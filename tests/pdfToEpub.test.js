import { describe, expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { escapeXml, renderNestedList, slugify, titleCase } from '../utils/pdfToEpub.js'
import { conversionPercent, firstMarkedPage } from '../composables/usePdfToEpub.js'

const read = (path) => readFileSync(resolve(process.cwd(), path), 'utf8')

describe('PDF → EPUB converter', () => {
  test('small helpers', () => {
    expect(escapeXml('a < b & "c"')).toBe('a &lt; b &amp; &quot;c&quot;')
    expect(slugify('Chapter 1. Jakob’s Law')).toMatch(/^chapter_1_jakob_s_law$/)
    expect(titleCase('PROGRESSIVE DISCLOSURE')).toBe('Progressive Disclosure')
  })

  test('index entries nest by level, one item per line', () => {
    const html = renderNestedList([
      { level: 0, html: 'accessibility' },
      { level: 1, html: 'color contrast' },
      { level: 0, html: 'Apple' },
    ])
    expect(html).toBe('<ul><li>accessibility<ul><li>color contrast</li></ul></li>\n<li>Apple</li></ul>')
  })

  test('progress and page marks', () => {
    expect(conversionPercent({ stage: 'read', done: 110, total: 220 })).toBe(45)
    expect(conversionPercent({ stage: 'pack', done: 0, total: 1 })).toBe(96)
    expect(firstMarkedPage('<p>x</p><h1 data-pdf-page="19">Jakob</h1>', 3)).toBe(19)
    expect(firstMarkedPage('<p>x</p>', 3)).toBe(3)
  })

  test('a wrapped link is one annotation over both lines: trimmed to its text', () => {
    const src = read('utils/pdfToEpub.js')
    expect(src).toContain('function trimWrappedUrlLinks(segments)')
    expect(src).toContain('function trimLinkEdges(chars)')
    // The smallest rectangle wins over a wrapped link's union rectangle.
    expect(src).toContain('if (area < bestArea)')
  })

  test('Convert to EPUB is reachable from Settings', () => {
    expect(read('components/mobile/SettingsMobile.vue')).toContain("to: '/settings/convert'")
    expect(read('pages/settings/convert.vue')).toContain('ConvertToEpubMobile')
    const page = read('components/mobile/ConvertToEpubMobile.vue')
    // A library PDF's conversion doubles as its Reflow copy.
    expect(page).toContain('storage.saveReflowEpub(fromBook.id, PDF_EPUB_VERSION, converted.bytes)')
  })
})

describe('Convert to EPUB page', () => {
  test('converted EPUBs land in a scanned folder, beside their PDF when it has one', async () => {
    const { convertedEpubPath } = await import('../composables/useDeviceLibrarySync.js')
    const all = ['/storage/emulated/0']
    expect(convertedEpubPath('Laws.epub', { sourcePath: '/storage/emulated/0/Download/Laws.pdf', folders: all }))
      .toBe('/storage/emulated/0/Download/Laws.epub')
    expect(convertedEpubPath('Laws.epub', { folders: all })).toBe('/storage/emulated/0/Books/Laws.epub')
    // Books is not scanned here, so the EPUB goes where the scan looks.
    expect(convertedEpubPath('Laws.epub', { folders: ['/storage/emulated/0/Download'] }))
      .toBe('/storage/emulated/0/Download/Laws.epub')
  })

  test('adds the book itself, as a device file, and can delete the PDF', () => {
    const page = read('components/mobile/ConvertToEpubMobile.vue')
    expect(page).not.toContain('Add to library</')
    expect(page).toContain('exportConvertedEpub(converted.bytes, fileName')
    expect(page).toContain('registerDeviceImport(deviceFile, saved.id)')
    expect(read('utils/convertToEpub.js')).toContain("storage?.getItem(CONVERT_DELETE_PDF_KEY) !== '0'")
    expect(page).toContain('await deleteBook(fromBook.id)')
    expect(read('android/app/src/main/java/com/bookish/app/DeviceBooksPlugin.java')).toContain('public void exportFile(PluginCall call)')
    // Deleting the PDF must not take the cover file its EPUB now shares.
    expect(read('composables/useBooks.js')).toContain('const shared = books.value.some(')
  })
})

describe('A converted book keeps its details', () => {
  const pdfBook = {
    id: 'pdf-1', title: 'Laws of UX', author: 'Jon Yablonski', format: 'pdf', pages: 220, progress: 0.4,
    status: 'Reading', blurb: 'Psychology for designers.', publisher: "O'Reilly", publishYear: 2024,
    genre: 'Design, Psychology, Technology', genreVersion: 2, rating: 9, externalRatings: { goodreads: { rating: 4.2 } },
    series: null, isFavourite: true, detailAccent: 'blue', readingChunk: 120, readingPdfPage: 37,
    deviceImport: true, deviceImportPath: '/storage/emulated/0/Books/laws.pdf', sourceFileName: 'laws.pdf',
    fileSize: 123, cover: 'file:///cover.jpg', originalCover: 'https://img.example/cover.jpg',
  }

  test('every library detail carries over; file facts and reading position do not', async () => {
    const { carriedBookDetails } = await import('../utils/bookCarry.js')
    const carried = carriedBookDetails(pdfBook)
    for (const key of ['title', 'author', 'blurb', 'publisher', 'publishYear', 'genre', 'genreVersion', 'rating', 'externalRatings', 'isFavourite', 'detailAccent', 'originalCover']) {
      expect(carried[key]).toEqual(pdfBook[key])
    }
    for (const key of ['id', 'format', 'pages', 'progress', 'status', 'readingChunk', 'readingPdfPage', 'deviceImport', 'deviceImportPath', 'sourceFileName', 'fileSize', 'cover']) {
      expect(carried).not.toHaveProperty(key)
    }
  })

  test('the details are written into the EPUB and read back by another install', async () => {
    const { opfBookMetadata } = await import('../utils/pdfToEpub.js')
    const { pagesBookFromOpf } = await import('../utils/bookCarry.js')
    const { carriedBookDetails } = await import('../utils/bookCarry.js')
    const opf = opfBookMetadata({
      description: pdfBook.blurb, publisher: pdfBook.publisher, date: 2024, subjects: ['Design', 'Psychology'],
      pagesBook: { ...carriedBookDetails(pdfBook), id: 'sneaky', readingChunk: 5 },
    })
    expect(opf).toContain('<dc:description>Psychology for designers.</dc:description>')
    expect(opf).toContain('<dc:subject>Psychology</dc:subject>')
    const json = opf.match(/name="pages:book" content="([^"]*)"/)[1]
      .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    const back = pagesBookFromOpf(json)
    expect(back.genre).toBe(pdfBook.genre)
    expect(back.externalRatings).toEqual(pdfBook.externalRatings)
    // A file can only ever add details, never an id or a position.
    expect(back).not.toHaveProperty('id')
    expect(back).not.toHaveProperty('readingChunk')
    expect(read('composables/useDeviceLibrarySync.js')).toContain("extension === 'epub' && extracted.pagesBook")
    expect(read('composables/useEpubExtractor.js')).toContain("el.getAttribute('name') === 'pages:book'")
  })
})

describe('Book page accent', () => {
  test('a book can keep its own accent, and the Black & White rules never outrank it', () => {
    const page = read('components/mobile/BookDetailMobile.vue')
    // Books follow the app's accent; only a book's own choice overrides it.
    expect(page).toContain("if (!isAccentId(own)) return null;")
    // In Adaptive Mode the cover wins, unless the accent was picked there.
    expect(page).toContain("return adaptive.value && !book.value.accentOverCover ? null : own;")
    expect(page).not.toMatch(/settings\.value\.bookDetailAccent/)
    expect(page).toContain("await updateBook({ ...target, detailAccent: next, accentOverCover: overCover });")
    expect(page).toContain(':global(html[data-accent="mono"] .book-detail-page:not(.own-accent))')
    expect(page).toContain(':global(html:not([data-theme="dark"])[data-accent="mono"] .book-detail-page:not(.own-accent))')
    const sheet = read('components/shared/BookAccentSheet.vue')
    expect(sheet).toContain('bookOnly: { type: Boolean, default: true }')
    expect(sheet).toContain('This Book Only')
  })
})

describe('Convert to EPUB from a PDF book', () => {
  test('the More sheet offers it for PDFs, confirms, then starts the conversion', () => {
    expect(read('components/shared/BookActionSheet.vue')).toContain("{ action: 'convert', icon: 'ri-file-transfer-line', label: 'Convert to EPUB' }")
    for (const file of ['components/mobile/BookDetailMobile.vue', 'components/shared/LibraryBookCard.vue']) {
      const source = read(file)
      expect(source).toContain('<ConvertToEpubConfirm')
      expect(source).toContain("query: { book:")
    }
    expect(read('components/shared/ConvertToEpubConfirm.vue')).toContain('Convert to EPUB?')
    const page = read('components/mobile/ConvertToEpubMobile.vue')
    expect(page).toContain('await router.replace({ path: route.path })')
    expect(page).toContain('await convertLibraryBook(book)')
  })
})
