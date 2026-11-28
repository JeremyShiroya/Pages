import { describe, expect, test } from 'vitest'
import { normalizeWorkTitle, workSlug, worksFromSearch } from './useAuthorWorks'

describe('author works for standalone books', () => {
  test('keeps the author\'s own books once each, with covers', () => {
    const works = worksFromSearch([
      { title: "Alice's Adventures in Wonderland", author_name: ['Lewis Carroll'], first_publish_year: 1865, cover_i: 1 },
      { title: "Alice's Adventures in Wonderland: Illustrated", author_name: ['Lewis Carroll'] },
      { title: 'Through the Looking-Glass', author_name: ['Lewis Carroll'], first_publish_year: 1871 },
      { title: 'Summary of Alice in Wonderland', author_name: ['Lewis Carroll'] },
      { title: 'Great Victorian Stories', author_name: ['Lewis Carroll', 'A', 'B'] },
      { title: 'Someone Else', author_name: ['Other Writer'] },
      { title: 'Alice & Looking-Glass [collection/set]', author_name: ['Lewis Carroll'] },
      { title: 'Sylvie and Bruno [1/2]', author_name: ['Lewis Carroll'] },
    ], 'Lewis Carroll')
    expect(works.map((work) => work.title)).toEqual(["Alice's Adventures in Wonderland", 'Through the Looking-Glass', 'Sylvie and Bruno'])
    expect(works[0].cover).toBe('https://covers.openlibrary.org/b/id/1-M.jpg')
    expect(works[1].year).toBe(1871)
  })

  test('each work gets a URL slug from its title', () => {
    expect(workSlug('The Fellowship of the Ring')).toBe('fellowship-of-the-ring')
  })

  test('titles match regardless of subtitle and leading article', () => {
    expect(normalizeWorkTitle('The Hobbit: Or There and Back Again')).toBe(normalizeWorkTitle('Hobbit'))
  })

})
