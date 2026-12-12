import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, test } from 'vitest'
import { groupBooksBySeries, normalizeLibrarySeriesName } from '../composables/useBooks.js'
import { DEFAULT_PAGES_SETTINGS, normalizePagesSettings } from '../composables/usePagesSettings.js'

describe('library series grouping', () => {
  test('normalizes manually entered series names into one group', () => {
    const groups = groupBooksBySeries([
      { id: '1', title: 'First', author: 'Author', series: 'Grant County' },
      { id: '2', title: 'Second', author: 'Author', series: ' grant   county ' },
    ])

    expect(groups).toHaveLength(1)
    expect(groups[0]).toMatchObject({
      id: 'Grant%20County',
      name: 'Grant County',
    })
    expect(groups[0].books.map((book) => book.id)).toEqual(['1', '2'])
  })

  test('normalizes punctuation and casing for matching but keeps the first display name', () => {
    expect(normalizeLibrarySeriesName('The Wheel-of Time')).toBe('the wheel of time')
    expect(normalizeLibrarySeriesName('  the   wheel of time  ')).toBe('the wheel of time')
  })

  test('keeps one series together across author spelling variants', () => {
    const groups = groupBooksBySeries([
      { id: '1', title: 'The Snowman', author: 'Jo Nesbø', series: 'Harry Hole', seriesTotal: 14 },
      { id: '2', title: 'Police', author: 'Jo Nesbo', series: 'Harry Hole' },
      { id: '3', title: 'The Leopard', author: 'Nesbø, Jo', series: 'Harry Hole' },
    ])
    expect(groups).toHaveLength(1)
    expect(groups[0].books.map((book) => book.id)).toEqual(['1', '2', '3'])
    expect(groups[0].sharedName).toBe(false)
  })

  test('still splits a shared series name between unrelated authors', () => {
    const groups = groupBooksBySeries([
      { id: '1', title: 'A', author: 'Jo Nesbø', series: 'Legacy' },
      { id: '2', title: 'B', author: 'Karin Slaughter', series: 'Legacy' },
    ])
    expect(groups).toHaveLength(2)
  })

  test('promotes the highest known total onto the series group', () => {
    const groups = groupBooksBySeries([
      { id: '1', title: 'First', author: 'Author', series: 'Grant County' },
      { id: '2', title: 'Second', author: 'Author', series: ' grant county ', seriesTotal: 4 },
    ])

    expect(groups[0].seriesTotal).toBe(4)
  })
})

// Series suggestions (Settings → Preferences): the series detail page shows the
// installments the library is missing as muted cards, in reading order.
describe('series suggestion placeholders', () => {
  const read = (file) => readFileSync(resolve(process.cwd(), file), 'utf8')

  test('the preference is on by default, and opting out is respected', () => {
    // On by default: it answers "which book next", needs no setup, and a reader
    // who never opens Preferences would otherwise never learn it exists.
    expect(DEFAULT_PAGES_SETTINGS.seriesSuggestions).toBe(true)
    // Never chosen -> the default applies. This is the case that matters: with
    // a strict `=== true` check here, every existing install would stay off
    // however the default was written.
    expect(normalizePagesSettings({}).seriesSuggestions).toBe(true)
    expect(normalizePagesSettings({ seriesSuggestions: undefined }).seriesSuggestions).toBe(true)
    // An explicit choice always wins, in both directions.
    expect(normalizePagesSettings({ seriesSuggestions: false }).seriesSuggestions).toBe(false)
    expect(normalizePagesSettings({ seriesSuggestions: true }).seriesSuggestions).toBe(true)
  })

  test('the series detail page renders placeholders in installment order', () => {
    const source = read('components/mobile/SeriesDetailMobile.vue')
    expect(source).toContain('seriesSuggestions')
    expect(source).toContain('missingInstallments')
    // Owned books and placeholders come from one ordered list, so a missing
    // book sits between the installments either side of it.
    expect(source).toContain('seriesEntries')
    expect(source).toContain('missing-book-card')
    // A missing book has no file format, so the format filter must not hide
    // it; only the Read/Reading status filters exclude suggestions.
    expect(source).toMatch(/filters\.value\.status !== 'Read'/)
    expect(source).not.toMatch(/suggestionsEnabled[\s\S]{0,200}\.format\b/)
  })

  test('missing installments resolve through the Goodreads series roster', () => {
    const source = read('components/mobile/SeriesDetailMobile.vue')
    expect(source).toContain('fetchSeriesInstallments')
    expect(source).toContain('installmentMeta')
    // Suggested installments now reuse the same library card as owned books;
    // the entry's synthetic book carries the resolved cover, name, author,
    // and year into that shared renderer.
    expect(source).toContain(':book="entry.book"')
    // The on-device copy of the cover first, the remote one as fallback.
    expect(source).toContain('cover: suggestionCover(meta)')
    expect(source).toContain('coverRemote: meta?.cover || null')
    expect(source).toContain('author: meta?.author ||')
    expect(source).toContain('publishYear: meta?.year || null')

    const suggestions = read('composables/useSeriesSuggestions.js')
    // The roster (which enumerates the whole series) is the resolver — the
    // per-book metadata engine can't return a series' siblings.
    expect(suggestions).toContain('fetchSeriesBooksOnDevice')
    expect(suggestions).toContain('series-books')
    // A shared reactive store lets the background sweep update an open page.
    expect(suggestions).toContain("useState('series-suggestions-store'")
    expect(suggestions).toContain('runSeriesSuggestionSweep')
  })

  test('the background sweep and silent device rescan are wired from the plugins', () => {
    const plugin = read('plugins/device-library-sync.client.js')
    // The device rescan keeps its own interval; the suggestion sweep moved to
    // the shared background scheduler so it takes turns with the book fill
    // instead of colliding with it on the same metadata sources.
    expect(plugin).toContain('setInterval')
    expect(plugin).toContain("syncDeviceLibrary({ silent: true })")
    expect(plugin).toContain('hydrateSeriesSuggestions')
    expect(read('plugins/auto-metadata.client.js')).toContain('runSeriesSuggestionSweep')

    const sync = read('composables/useDeviceLibrarySync.js')
    // Silent rescans never toast and never prompt for permissions.
    expect(sync).toContain('silent = false')
    expect(sync).toMatch(/silent \? \(\) => \{\} : realToast/)
  })
})
