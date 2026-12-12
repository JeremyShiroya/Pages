import { describe, expect, test } from 'vitest'
import { searchChunks, sectionOfChunk } from '../utils/wordSearch.js'

describe('word search', () => {
  const chunks = ['He ordered a café au lait.', 'Nothing here.', 'The CAFE closed; cafeteria too.']

  test('ignores case and accents but returns the book text', () => {
    const { results, total } = searchChunks(chunks, 'cafe')
    expect(total).toBe(3)
    expect(results.map((r) => r.chunk)).toEqual([0, 2, 2])
    expect(results[0].match).toBe('café')
    expect(results[1].match).toBe('CAFE')
  })

  test('whole words skips matches inside longer words', () => {
    const { total } = searchChunks(chunks, 'cafe', { wholeWord: true })
    expect(total).toBe(2)
  })

  test('needs two letters and caps the list', () => {
    expect(searchChunks(chunks, 'c').total).toBe(0)
    const many = Array.from({ length: 10 }, () => 'word word')
    const found = searchChunks(many, 'word', { limit: 5 })
    expect(found.total).toBe(20)
    expect(found.results).toHaveLength(5)
    expect(found.truncated).toBe(true)
  })

  test('PDF entries keep their page', () => {
    const { results } = searchChunks([{ text: 'Harry Hole', page: 12 }], 'hole')
    expect(results[0].page).toBe(12)
  })

  test('maps a chunk to its section', () => {
    expect(sectionOfChunk([3, 2], 0)).toBe(0)
    expect(sectionOfChunk([3, 2], 3)).toBe(1)
    expect(sectionOfChunk([3, 2], 9)).toBe(-1)
  })
})
