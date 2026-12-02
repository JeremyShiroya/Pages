import { beforeEach, describe, expect, test, vi } from 'vitest'
import { booksNeedingVideos, videoCacheKey } from './useBookVideos'

describe('book videos prefetch', () => {
  beforeEach(() => {
    const data = new Map()
    vi.stubGlobal('localStorage', {
      getItem: (key) => (data.has(key) ? data.get(key) : null),
      setItem: (key, value) => data.set(key, String(value)),
    })
  })

  test('books being read come first, then the newest', () => {
    const books = [
      { title: 'Old', author: 'A', createdAt: '2026-01-01' },
      { title: 'Reading', author: 'B', createdAt: '2025-01-01', lastReadAt: '2026-11-30' },
      { title: 'New', author: 'C', createdAt: '2026-11-01' },
    ]
    expect(booksNeedingVideos(books).map((book) => book.title)).toEqual(['Reading', 'New', 'Old'])
  })

  test('fresh results and duplicate editions are skipped', () => {
    const now = Date.now()
    localStorage.setItem(videoCacheKey('Cached', 'A'), JSON.stringify({ savedAt: now, videos: [{ id: 'x' }] }))
    localStorage.setItem(videoCacheKey('Stale', 'A'), JSON.stringify({ savedAt: now - 1000 * 60 * 60 * 24 * 30, videos: [{ id: 'x' }] }))
    const books = [
      { title: 'Cached', author: 'A' },
      { title: 'Stale', author: 'A' },
      { title: 'Twice', author: 'A' },
      { title: 'twice', author: 'a' },
      { title: '' },
    ]
    expect(booksNeedingVideos(books, now).map((book) => book.title)).toEqual(['Stale', 'Twice'])
  })
})
