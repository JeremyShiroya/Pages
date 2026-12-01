import { describe, expect, test } from 'vitest'
import { buildReadableChunks } from '~/composables/useTTS'
import { chapterPosition, chaptersFromHtml, chaptersFromPdfToc, looksLikeChapterTitle, splitChapterTitle } from './useBookChapters'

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
    // The book's own TOC leaves the title page untitled, so it is not a
    // chapter even though it has a heading. Section 3 has no TOC title either,
    // so it folds into Chapter 1.
    expect(chapters.map((chapter) => chapter.name)).toEqual(['Down the Rabbit-Hole', 'The Pool of Tears'])
    expect(chapters[0].kicker).toBe('Chapter 1')
    expect(chapters[0].startChunk).toBe(sectionCounts[0])
    expect(chapters[0].chunkCount).toBe(sectionCounts[1] + sectionCounts[2])
    expect(chapters[1].startChunk).toBe(sectionCounts[0] + sectionCounts[1] + sectionCounts[2])
  })

  test('without a TOC, chapter titles are inferred from headings (entities decoded)', () => {
    const plain = html.replace('Down the Rabbit-Hole', 'Tom &amp; Jerry&#8217;s Hole')
    const chapters = chaptersFromHtml(plain, [])
    expect(chapters.map((chapter) => chapter.name)).toEqual(['Title Page', 'Tom & Jerry’s Hole', 'The Pool of Tears'])
  })

  test('PDF outline levels: chapters come from one level and same-page parts collapse', () => {
    const chapters = chaptersFromPdfToc([
      { title: 'Part One', page: 5, level: 0 },
      { title: 'Chapter 1', page: 5, level: 1 },
      { title: 'Section 1.1', page: 6, level: 2 },
      { title: 'Chapter 2', page: 15, level: 1 },
      { title: 'Part Two', page: 25, level: 0 },
      { title: 'Chapter 3', page: 26, level: 1 },
    ], 40)
    expect(chapters.map((chapter) => chapter.title)).toEqual(['Chapter 1', 'Chapter 2', 'Part Two', 'Chapter 3'])
    expect(chapters.map((chapter) => chapter.pages)).toEqual([10, 10, 1, 15])
  })

  test('the current chapter and how far through it come from readingChunk', () => {
    const chapters = chaptersFromHtml(html, toc)
    const start = chapters[0].startChunk
    const middle = start + Math.floor(chapters[0].chunkCount / 2) - 1
    const position = chapterPosition(chapters, { readingChunk: middle, progress: 10 })
    expect(position.index).toBe(0)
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

// A novel converted into one file: chapter titles are bare paragraphs and the
// book's TOC has a single "Start" entry (American Psycho, as found on a phone).
const prose = (seed, sentences = 14) => Array.from({ length: sentences }, (_, i) => `${seed} walked along the river for the ${i + 1}th time and thought about nothing in particular.`).join(' ')
const oneFileNovel = () => {
  const cover = '<div><img src="cover.jpg"></div>'
  const body = [
    ['Morning', prose('Patrick')],
    ['Harry\'s', `<p>"Where are we going?" Price asks.</p><p>"Nowhere," I say.</p><p>${prose('Tim')}</p>`],
    ['Genesis', `<p>p</p><p>${prose('Phil')}</p>`],
    ['End of the 1980s', prose('Evelyn')],
  ].map(([title, text]) => `<p>${title}</p>${text.startsWith('<p>') ? text : `<p>${text}</p>`}<p>${prose('Paul', 60)}</p>`).join('')
  return `${cover}<hr class="chapter-break" /><p>Front matter that is long enough.</p><hr class="chapter-break" /><div>${body}</div>`
}

describe('chapters inside one long section', () => {
  test('bare title paragraphs become chapters at the sentence they open', () => {
    const html = oneFileNovel()
    const chapters = chaptersFromHtml(html, ['Start'])
    expect(chapters.map((chapter) => chapter.title)).toEqual(['Start', 'Morning', "Harry's", 'Genesis', 'End of the 1980s'])
    const { chunks } = buildReadableChunks(html)
    for (const chapter of chapters.slice(1)) {
      expect(chunks[chapter.startChunk].startsWith(chapter.title)).toBe(true)
    }
    // Ranges tile the book with no gaps.
    for (let i = 1; i < chapters.length; i += 1) {
      expect(chapters[i].startChunk).toBe(chapters[i - 1].startChunk + chapters[i - 1].chunkCount)
    }
  })

  test('dialogue, short lines and sentences are not titles', () => {
    expect(looksLikeChapterTitle('"Nope. No can do."')).toBe(false)
    expect(looksLikeChapterTitle('He shakes his head and leaves')).toBe(false)
    expect(looksLikeChapterTitle('p')).toBe(false)
    expect(looksLikeChapterTitle('Dear John,')).toBe(false)
    expect(looksLikeChapterTitle('Taking an Uzi to the Gym')).toBe(true)
    expect(looksLikeChapterTitle('CHAPTER SEVEN')).toBe(true)
  })

  test('a book whose own TOC already covers it is left alone', () => {
    const chapter = (title) => `<h2>${title}</h2><p>${prose('Ann', 60)}</p><p>Interlude</p><p>${prose('Bea', 60)}</p>`
    const html = ['One', 'Two', 'Three', 'Four'].map(chapter).join('<hr class="chapter-break" />')
    const chapters = chaptersFromHtml(html, ['One', 'Two', 'Three', 'Four'])
    expect(chapters.map((item) => item.title)).toEqual(['One', 'Two', 'Three', 'Four'])
  })
})
