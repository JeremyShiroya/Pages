import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('~/composables/useAccount', () => ({ getSupabase: vi.fn(), isAccountConfigured: () => true }))
import { actionName, createUsageTracker, dayPayload, readUsage, routePattern, scrubErrorText } from './useUsageTracker'

const memory = () => {
  const values = new Map()
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) }
}

describe('usage tracker', () => {
  let storage, clock, tracker
  beforeEach(() => {
    storage = memory()
    clock = Date.UTC(2026, 11, 27, 9)
    tracker = createUsageTracker({ storage, now: () => clock, appVersion: '1.5.0' })
  })
  const today = () => Object.values(readUsage(storage).days)[0]

  it('counts opens, time and where the app was left', () => {
    tracker.open('/books'); tracker.show()
    clock += 30_000; tracker.open('/book/:id', 220)
    clock += 10_000; tracker.hide()
    clock += 3_600_000
    expect(today().pages['/books']).toMatchObject({ opens: 1, seconds: 30, exits: 0 })
    expect(today().pages['/book/:id']).toMatchObject({ opens: 1, seconds: 10, exits: 1, loadMs: 220, loads: 1 })
    expect(today()).toMatchObject({ sessions: 1, seconds: 40 })
  })

  it('stops the clock on a screen nobody is touching, but not in the reader', () => {
    tracker.open('/books'); tracker.show()
    clock += 20 * 60_000; tracker.beat()
    expect(today().pages['/books'].seconds).toBe(180)
    tracker.open('/reader/:id')
    clock += 20 * 60_000; tracker.beat()
    expect(today().pages['/reader/:id'].seconds).toBe(1200)
  })

  it('a quick return is the same visit; a later one is new', () => {
    tracker.open('/'); tracker.show(); tracker.hide()
    clock += 60_000; tracker.show(); tracker.hide()
    expect(today().sessions).toBe(1)
    clock += 3_600_000; tracker.show()
    expect(today().sessions).toBe(2)
  })

  it('remembers which screen was in front when a run was cut off', () => {
    tracker.open('/reader/:id'); tracker.show(); tracker.beat()
    const next = createUsageTracker({ storage, now: () => clock })
    expect(next.takeInterruptedRun()).toMatchObject({ page: '/reader/:id' })
    expect(next.takeInterruptedRun()).toBeNull()
  })

  it('reports a fault once a minute at most and ignores network noise', () => {
    tracker.open('/books')
    expect(tracker.crash('error', { message: 'x is undefined' })).toBe(true)
    expect(tracker.crash('error', { message: 'x is undefined' })).toBe(false)
    expect(tracker.crash('error', { message: 'Failed to fetch' })).toBe(false)
    expect(readUsage(storage).crashes).toHaveLength(1)
    expect(readUsage(storage).crashes[0]).toMatchObject({ kind: 'error', page: '/books', version: '1.5.0' })
  })

  it('sends whole-number totals', () => {
    tracker.open('/books'); tracker.show(); tracker.action('book-card'); tracker.action('book-card')
    clock += 1_400; tracker.hide()
    const payload = dayPayload('2026-12-27', today())
    expect(payload.actions).toEqual([{ page: '/books', action: 'book-card', count: 2 }])
    expect(payload.pages[0].seconds).toBe(1)
    expect(payload.hours).toHaveLength(24)
  })
})

describe('what leaves the device', () => {
  it('records the kind of screen, never which book', () => {
    expect(routePattern({ matched: [{ path: '/book/:id()' }] })).toBe('/book/:id')
    expect(routePattern({ matched: [{ path: '/' }] })).toBe('/')
    expect(routePattern({ matched: [] })).toBe('/unknown')
  })

  it('names a control from the source, never from its label', () => {
    document.body.innerHTML = '<div class="library-book-card"><button aria-label="Open Gone Girl">Gone Girl</button><button class="menu-button active"><i class="ri-more-line"></i></button></div>'
    const [first, second] = document.querySelectorAll('button')
    expect(actionName(first)).toBe('library-book-card button')
    expect(actionName(second.querySelector('i'))).toBe('menu-button')
    expect(actionName(document.body)).toBeNull()
  })

  it('takes titles, addresses, paths and ids out of error text', () => {
    const text = scrubErrorText('Cannot open "The Seven Husbands of Evelyn Hugo" at /storage/emulated/0/Books/x.epub for me@mail.com from https://a.example/_nuxt/reader.a1b2.js:10:22 and https://site.example/q?title=dune')
    for (const secret of ['Evelyn', 'emulated', 'me@mail', 'dune', 'a.example']) expect(text).not.toContain(secret)
    expect(text).toContain('reader.a1b2.js:10:22')
    expect(scrubErrorText('No chapter in "Dune"')).toBe('No chapter in <text>')
    expect(scrubErrorText("Cannot read properties of undefined (reading 'cover')")).toContain("(reading 'cover')")
    expect(scrubErrorText("Can't open it, don't know why")).toBe("Can't open it, don't know why")
  })
})
