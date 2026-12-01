// Regression tests for the series / book-details / table-of-contents review.
import { describe, expect, it } from 'vitest'
import JSZip from 'jszip'
import {
  hasAnchorsOnBothSides,
  missingSeriesInstallments,
  normalizeSeriesKey,
  seriesMatches,
  trailingPhantomInstallments,
} from '../composables/useSeriesSuggestions'
import { groupBooksBySeries, normalizeLibrarySeriesName } from '../composables/useBooks.js'
import { metadataCandidateMatches } from '../utils/metadataIdentity'
import { buildMetadataResults, sanitizeMetadataResult } from '../server/utils/metadataAggregator'
import { alignPrintedPageNumbers, extractVisiblePdfToc } from '../composables/usePdfExtractor'

describe('series: missing installments', () => {
  it('never invents numbers past the last book when no total is known', () => {
    const books = [1, 2, 3].map((seriesInstallment) => ({ seriesInstallment }))
    expect(missingSeriesInstallments({ books, total: null })).toEqual([])
    expect(missingSeriesInstallments({ books: [{ seriesInstallment: 1 }, { seriesInstallment: 4 }] })).toEqual([2, 3])
  })

  it('drops trailing "works count" phantoms past a complete roster', () => {
    const installments = Object.fromEntries(Array.from({ length: 36 }, (_, i) => [i + 1, { title: `Prey ${i + 1}` }]))
    expect(trailingPhantomInstallments({ total: 37, installments, owned: [16] })).toEqual([37])
    expect(missingSeriesInstallments({ books: [{ seriesInstallment: 16 }], total: 37, installments })).not.toContain(37)
  })

  it('keeps the claimed total while the roster still has holes or falls far short', () => {
    const holes = { 1: { title: 'a' }, 2: { title: 'b' }, 36: { title: 'z' } }
    expect(trailingPhantomInstallments({ total: 37, installments: holes })).toEqual([])
    const short = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [i + 1, { title: `t${i}` }]))
    expect(trailingPhantomInstallments({ total: 37, installments: short })).toEqual([])
  })
})

describe('series: names', () => {
  it('matches on identifying words, not substrings', () => {
    expect(seriesMatches('Red Rising', 'The Red Rising Saga')).toBe(true)
    expect(seriesMatches('The Chronicles of Narnia (Publication Order)', 'Chronicles of Narnia')).toBe(true)
    expect(seriesMatches('Dune', 'Prelude to Dune')).toBe(false)
    expect(seriesMatches('Saga', 'Red Rising Saga')).toBe(false)
  })

  it('keeps non-Latin series names', () => {
    expect(normalizeSeriesKey('Метро 2033')).not.toBe('')
    expect(normalizeSeriesKey('Метро 2033')).not.toBe(normalizeSeriesKey('三体'))
    expect(normalizeLibrarySeriesName('三体')).toBe('三体')
    expect(groupBooksBySeries([{ id: '1', series: 'Метро', author: 'Дмитрий Глуховский' }])).toHaveLength(1)
    // Latin keys are unchanged, so stored rosters stay findable.
    expect(normalizeSeriesKey('The Wheel-of Time')).toBe('thewheeloftime')
  })

  it('splits a shared series name by author but keeps co-authored books together', () => {
    const groups = groupBooksBySeries([
      { id: '1', series: 'Legacy', author: 'Ann Writer' },
      { id: '2', series: 'Legacy', author: 'Bob Other' },
      { id: '3', series: 'Legacy', author: 'Ann Writer' },
      { id: '4', series: 'Oregon Files', author: 'Clive Cussler' },
      { id: '5', series: 'Oregon Files', author: 'Clive Cussler, Boyd Morrison' },
    ])
    const legacy = groups.filter((group) => group.name === 'Legacy')
    expect(legacy).toHaveLength(2)
    expect(legacy[0].id).toBe('Legacy')
    expect(legacy[0].books.map((book) => book.id)).toEqual(['1', '3'])
    expect(legacy[1].id).not.toBe('Legacy')
    expect(legacy.every((group) => group.sharedName)).toBe(true)
    const oregon = groups.filter((group) => group.name === 'Oregon Files')
    expect(oregon).toHaveLength(1)
    expect(oregon[0].sharedName).toBe(false)
  })

  it('only trusts the year test when dated books sit on both sides of the slot', () => {
    expect(hasAnchorsOnBothSides(31, { 16: { year: 2007 } })).toBe(false)
    expect(hasAnchorsOnBothSides(31, { 30: { year: 2020 }, 36: { year: 2025 } })).toBe(true)
  })
})

describe('book details', () => {
  it('different subtitles under one series prefix are different books', () => {
    const book = { title: 'The Witcher: Blood of Elves', author: 'Andrzej Sapkowski' }
    expect(metadataCandidateMatches(book, { title: 'The Witcher: Time of Contempt', author: 'Andrzej Sapkowski' })).toBe(false)
    expect(metadataCandidateMatches({ title: 'Sapiens: A Brief History of Humankind', author: 'Yuval Noah Harari' },
      { title: 'Sapiens: A Graphic History', author: 'Yuval Noah Harari' })).toBe(false)
  })

  it('series tags, missing subtitles and truncated subtitles still match', () => {
    const book = { title: 'Leviathan Wakes', author: 'James S. A. Corey', series: 'The Expanse' }
    expect(metadataCandidateMatches(book, { title: 'Leviathan Wakes: The Expanse, Book 1', author: 'James S. A. Corey' })).toBe(true)
    expect(metadataCandidateMatches({ ...book, title: 'Leviathan Wakes: Book One of the Expanse' },
      { title: 'Leviathan Wakes: The Expanse 1', author: 'James S. A. Corey', series: 'The Expanse' })).toBe(true)
    expect(metadataCandidateMatches({ title: 'Sapiens: A Brief History of Humankind', author: 'Yuval Noah Harari' },
      { title: 'Sapiens: A Brief History', author: 'Yuval Noah Harari' })).toBe(true)
  })

  it('the bogus-series filter only rejects whole labels', () => {
    const keep = (series) => sanitizeMetadataResult({ series, author: 'X Y' }).series
    expect(keep("The Author's Apprentice")).toBe("The Author's Apprentice")
    expect(keep('Book Reviews Club')).toBe('Book Reviews Club')
    expect(keep('Метро')).toBe('Метро')
    expect(keep('Reviews')).toBeNull()
    expect(keep('Contributors')).toBeNull()
    expect(keep('123')).toBeNull()
  })

  it('a title search with no resembling result returns nothing', () => {
    const unrelated = [{ source: 'googleBooks', id: 'g1', title: 'Totally Different', author: 'Someone Else' }]
    expect(buildMetadataResults('My Real Book', 'Real Author', { googleBooksSources: unrelated })).toEqual([])
  })
})

describe('PDF printed contents', () => {
  it('reads right-aligned page numbers without dot leaders', () => {
    const toc = extractVisiblePdfToc([
      { page: 3, lines: ['Contents', 'The Boy Who Lived   1', 'The Vanishing Glass   19'] },
    ])
    expect(toc.map((item) => [item.title, item.page])).toEqual([['The Boy Who Lived', 1], ['The Vanishing Glass', 19]])
  })

  it('shifts printed page numbers to PDF pages when the titles agree', () => {
    const pageLines = [
      { page: 3, lines: ['Contents'] },
      { page: 13, lines: ['Chapter One', 'The Boy Who Lived', 'Mr and Mrs Dursley…'] },
      { page: 31, lines: ['Chapter Two', 'The Vanishing Glass', 'Nearly ten years…'] },
    ]
    const toc = [{ title: 'The Boy Who Lived', page: 1, level: 0 }, { title: 'The Vanishing Glass', page: 19, level: 0 }]
    expect(alignPrintedPageNumbers(toc, pageLines, 3).map((item) => item.page)).toEqual([13, 31])
    // No agreement → unchanged.
    expect(alignPrintedPageNumbers(toc, [{ page: 3, lines: ['Contents'] }], 3)).toEqual(toc)
  })
})

describe('EPUB table of contents', () => {
  const buildEpub = async (files, { nav, spine }) => {
    const zip = new JSZip()
    zip.file('META-INF/container.xml', '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:schemas:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>')
    const items = Object.keys(files).map((name, i) => `<item id="f${i}" href="${name}" media-type="application/xhtml+xml"/>`).join('')
    zip.file('OEBPS/content.opf', `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0"><manifest>${items}<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/></manifest><spine>${spine.map((name) => `<itemref idref="f${Object.keys(files).indexOf(name)}"/>`).join('')}</spine></package>`)
    for (const [name, body] of Object.entries(files)) zip.file(`OEBPS/${name}`, body)
    zip.file('OEBPS/nav.xhtml', `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol>${nav.map(([href, title]) => `<li><a href="${href}">${title}</a></li>`).join('')}</ol></nav></body></html>`)
    const blob = await zip.generateAsync({ type: 'blob' })
    return new File([blob], 'book.epub')
  }
  const para = (text) => `<p>${text} ${'More words follow here. '.repeat(20)}</p>`

  it('splits a single-file book at its TOC anchors', async () => {
    const { extractEpub } = await import('../composables/useEpubExtractor.js')
    const file = await buildEpub({
      'book.xhtml': `<html xmlns="http://www.w3.org/1999/xhtml"><body><div class="book">${para('Front.')}<h2 id="c1">I. Start</h2>${para('One.')}<h2 id="c2">II. Middle</h2>${para('Two.')}<h2 id="c3">III. End</h2>${para('Three.')}</div></body></html>`,
    }, { nav: [['book.xhtml#c1', 'I. Start'], ['book.xhtml#c2', 'II. Middle'], ['book.xhtml#c3', 'III. End']], spine: ['book.xhtml'] })
    const { tocTitles, content } = await extractEpub(file)
    expect(tocTitles).toEqual([null, 'I. Start', 'II. Middle', 'III. End'])
    // Each piece keeps its wrapping element.
    expect(content.split('chapter-break').length).toBe(4)
    expect(content.match(/class="book"/g)?.length).toBe(4)
  })

  it('reads a chapter that is not well-formed XML in full', async () => {
    const { extractEpub } = await import('../composables/useEpubExtractor.js')
    const file = await buildEpub({
      'c1.xhtml': `<html><body><h1>One</h1>${para('Before&nbsp;the break.')}<br>${para('After the break must survive.')}</body></html>`,
    }, { nav: [['c1.xhtml', 'One']], spine: ['c1.xhtml'] })
    const { content } = await extractEpub(file)
    expect(content).toContain('After the break must survive.')
  })
})
