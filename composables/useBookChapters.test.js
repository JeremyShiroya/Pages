import { describe, expect, test } from 'vitest'
import { buildReadableChunks } from '~/composables/useTTS'
import { chapterPosition, chaptersFromHtml, chaptersFromPdfToc, splitChapterTitle } from './useBookChapters'

const para = (n) => Array.from({ length: n }, (_, i) => `<p>Sentence ${i + 1} of the chapter is here. Another one follows it.</p>`).join('')
const html = [
  '<section><h1>Title Page</h1><p>Some front matter text.</p></section>',
  `<section><h2>Chapter 1: Down the Rabbit-Hole</h2>${para(10)}</section>`,
  `<section>${para(4)}</section>`,
  `<section><h2>Chapter 2: The Pool of Tears</h2>${para(6)}</section>`,
].join('<hr class="chapter-break"/>')
const toc = ['', 'Chapter 1: Down the Rabbit-Hole', '', 'Chapter 2: The Pool of Tears']

describe('book detail chapters', () => {
  test('chapters span their sections and line up with the reader chunk index', () => {
    const chapters = chaptersFromHtml(html, toc)
    const { sectionCounts } = buildReadableChunks(html)
    // Section 2 has no title of its own ("Page 3"), so it folds into Chapter 1.
    expect(chapters.map((chapter) => chapter.name)).toEqual(['Title Page', 'Down the Rabbit-Hole', 'The Pool of Tears'])
    expect(chapters[1].kicker).toBe('Chapter 1')
    expect(chapters[1].startChunk).toBe(sectionCounts[0])
    expect(chapters[1].chunkCount).toBe(sectionCounts[1] + sectionCounts[2])
    expect(chapters[2].startChunk).toBe(sectionCounts[0] + sectionCounts[1] + sectionCounts[2])
  })

  test('the current chapter and how far through it come from readingChunk', () => {
    const chapters = chaptersFromHtml(html, toc)
    const start = chapters[1].startChunk
    const middle = start + Math.floor(chapters[1].chunkCount / 2) - 1
    const position = chapterPosition(chapters, { readingChunk: middle, progress: 10 })
    expect(position.index).toBe(1)
    expect(position.fraction).toBeCloseTo(0.5, 1)
    expect(chapterPosition(chapters, { progress: 0 })).toBeNull()
  })

  test('PDF chapters come from the page TOC', () => {
    const chapters = chaptersFromPdfToc([{ title: 'Part One', page: 1 }, { title: 'Chapter 2 - Later', page: 11 }], 30)
    expect(chapters.map((chapter) => chapter.pages)).toEqual([10, 20])
    expect(chapterPosition(chapters, { readingPdfPage: 15, progress: 30 })).toEqual({ index: 1, fraction: 0.25 })
  })

  test('titles split into kicker and name', () => {
    expect(splitChapterTitle('Chapter 12. The End')).toEqual({ kicker: 'Chapter 12', name: 'The End' })
    expect(splitChapterTitle('Prologue')).toEqual({ kicker: '', name: 'Prologue' })
    expect(splitChapterTitle('Chapter One')).toEqual({ kicker: '', name: 'Chapter One' })
  })
})
