import { describe, expect, test } from 'vitest'
import { buildLines, classifyFont, structureBook } from '../utils/pdfToEpub.js'
import { countLigatureGaps, hasLigatureGaps, repairLigatures, repairLigaturesInHtml } from '../utils/ligatureRepair.js'

// Lay paragraphs out the way a novel's PDF prints them: justified lines that
// run to the right margin, a first-line indent, the last line short, pages
// that break wherever the text reaches the foot.
const FONT = classifyFont('ABCDEF+Charter-Roman')
const CHAR = 7 // points per character
function printNovel(paragraphs, { left = 72, indent = 22, right = 523, size = 14.4, lead = 17, top = 84, foot = 760 } = {}) {
  const width = right - left
  const pages = []
  let page = null
  let base = foot + 1
  const newPage = () => {
    page = { number: pages.length + 1, width: 595, height: 842, view: [1, 0, 0, -1, 0, 842], lines: [], images: [], equations: [], shapes: [], links: [] }
    pages.push(page)
    base = top
  }
  const runs = []
  const flush = () => { page.lines = buildLines(runs.splice(0)) }
  for (const text of paragraphs) {
    const words = text.split(' ')
    let first = true
    while (words.length) {
      const x = left + (first ? indent : 0)
      const room = Math.floor((right - x) / CHAR)
      const line = []
      while (words.length && [...line, words[0]].join(' ').length <= room) line.push(words.shift())
      if (!line.length) line.push(words.shift())
      if (base > foot) { if (page) flush(); newPage() }
      const str = line.join(' ')
      // Justified: every line but a paragraph's last runs to the margin.
      const w = words.length ? right - x : str.length * CHAR
      runs.push({ x, y: base, w, size, str, font: FONT })
      base += lead
      first = false
    }
  }
  flush()
  return { pages, outline: [], images: new Map(), meta: {} }
}

// Varied words (repeated text at a page's head would read as a running head).
const WORDS = 'the rain kept falling on quiet streets while she waited by an open window thinking of letters never sent home'.split(' ')
let seed = 7
const sentence = (n) => Array.from({ length: n }, () => { seed = (seed * 16807) % 2147483647; return WORDS[seed % WORDS.length] }).join(' ')
const blocksOf = (doc) => structureBook(doc).sections.flatMap((section) => section.blocks)
const textOf = (block) => block.lines.map((line) => line.text).join(' ')

describe('PDF → EPUB paragraphs (novel layout)', () => {
  // Long narration paragraphs with short lines of dialogue between them.
  const paragraphs = []
  for (let i = 0; i < 40; i += 1) {
    paragraphs.push(`Narration ${i} ${sentence(30 + (i % 5) * 9)} end.`)
    paragraphs.push(`“Maybe ${i}.”`)
    paragraphs.push(`“Line ${i} again.”`)
  }
  const doc = printNovel(paragraphs)
  const blocks = blocksOf(doc)

  test("a one-line paragraph at the paragraph indent is prose, not a quote", () => {
    const maybe = blocks.filter((block) => /^“Maybe \d+\.”$/.test(textOf(block)))
    expect(maybe.length).toBe(40)
    expect(maybe.every((block) => block.type === 'p')).toBe(true)
    expect(blocks.some((block) => block.type === 'quote')).toBe(false)
  })

  test('consecutive one-line paragraphs stay separate', () => {
    expect(blocks.some((block) => /“Maybe \d+\.” “Line/.test(textOf(block)))).toBe(false)
    expect(blocks.filter((block) => /^“Line \d+ again\.”$/.test(textOf(block))).length).toBe(40)
  })

  test('every paragraph comes out whole, across page breaks too', () => {
    expect(doc.pages.length).toBeGreaterThan(3)
    expect(blocks.length).toBe(paragraphs.length)
    blocks.forEach((block, i) => expect(textOf(block)).toBe(paragraphs[i]))
  })
})

describe('ligature repair', () => {
  test('fills the gaps a PDF left where ff / fi / fl were', () => {
    expect(repairLigatures('It looked di erent; the e ort was brie y o ered.')).toBe('It looked different; the effort was briefly offered.')
    expect(repairLigatures('She turned o the light and went to nd the rst o ice.')).toBe('She turned off the light and went to find the first office.')
    expect(repairLigatures('“I’m ne,” they’re ne.')).toBe('“I’m fine,” they’re fine.')
    expect(repairLigaturesInHtml('<p>Mu ed <em>voices</em> a ected him.</p>')).toBe('<p>Muffled <em>voices</em> affected him.</p>')
  })

  test('leaves ordinary text alone, and only books with the defect are repaired', () => {
    const fine = 'The flu season and the air of a fire are different. I fixed it off the record, at first light.'
    expect(countLigatureGaps(fine).count).toBe(0)
    expect(hasLigatureGaps(fine.repeat(20))).toBe(false)
    expect(hasLigatureGaps('di erent e ort brie y o ered mu ed su ered a ected re ect '.repeat(2))).toBe(true)
  })
})
