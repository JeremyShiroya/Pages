import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const source = (path) => readFileSync(resolve(process.cwd(), path), 'utf8')

describe('legacy reader pipelines', () => {
  it('does not search a DOM PDF text layer for highlights', () => {
    const viewer = source('components/shared/PdfViewer.vue')

    expect(viewer).not.toContain('usePdfHighlight')
    expect(viewer).not.toContain('findPdfHighlightRange')
    // Since 1.3.4 a hidden text layer exists only to MEASURE glyph boxes: the
    // highlighted spans come from the stored manifest (item index + offsets),
    // never from searching the rendered text.
    expect(viewer).toContain('class="pdf-text-metrics" aria-hidden="true"')
    expect(viewer).toContain('layer.textDivs[span.itemIndex]')
    expect(viewer).toContain('node.textContent !== page?.items?.[span.itemIndex]?.str')
  })

  it('does not infer PDF chunks from HTML section counts', () => {
    const reader = source('pages/reader/[id].vue')

    expect(reader).not.toContain('chunkIndexForSection')
    expect(reader).not.toContain('sectionForChunkIndex')
    expect(reader).not.toContain('sectionChunkCounts')
  })
})

describe('legacy author totals pipeline', () => {
  it('does not consume unvalidated provider work counts', () => {
    const detail = source('components/shared/AuthorDetailComp.vue')
    const route = source('server/api/authors/bio.get.ts')

    expect(detail).not.toContain('authorBooksCount')
    expect(detail).not.toContain('authorSeriesCount')
    expect(route).not.toContain('extractBibliographyStats')
  })
})
