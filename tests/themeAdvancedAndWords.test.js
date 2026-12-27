import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, test } from 'vitest'
import { ACCENT_PARTS, accentPartsCss } from '../utils/accentPalette'
import { applyAccentParts, normalizePagesSettings } from '../composables/usePagesSettings'

const read = (path) => readFileSync(join(process.cwd(), path), 'utf8')

describe('Theme → Advanced', () => {
  afterEach(() => applyAccentParts({ readerTheme: 'light' }))

  test('every part follows the app until it is given a colour', () => {
    const settings = normalizePagesSettings({ modalAccent: 'teal' })
    for (const part of ACCENT_PARTS) expect(settings[part.setting]).toBe('accent')
    expect(accentPartsCss(settings, false)).toBe('')
  })

  test('one part changes without touching the others', () => {
    const css = accentPartsCss({ modalAccent: 'green' }, false)
    expect(css).toContain('[data-accent-part="modals"]')
    expect(css).toContain('--color-brand-primary:#2ea44f')
    expect(css).not.toContain('filter')
    expect(css).not.toContain('--color-progress-fill')
  })

  test('Black & White progress is never white on a white page', () => {
    expect(accentPartsCss({ progressAccent: 'mono' }, false)).toContain('--color-progress-fill:#1c1c1e')
    expect(accentPartsCss({ progressAccent: 'mono' }, false)).toContain('--detail-progress-fill:#1c1c1e')
    expect(accentPartsCss({ progressAccent: 'mono' }, true)).toContain('--color-progress-fill:#f2f2f7')
  })

  test('going back to the app accent removes the override', () => {
    applyAccentParts({ readerTheme: 'light', progressAccent: 'blue' })
    expect(document.documentElement.dataset.progressAccent).toBe('blue')
    expect(document.getElementById('pages-accent-parts').textContent).toContain('#007aff')
    applyAccentParts({ readerTheme: 'light', progressAccent: 'accent' })
    expect(document.documentElement.dataset.progressAccent).toBeUndefined()
    expect(document.getElementById('pages-accent-parts')).toBeNull()
  })

  test('the previews are the real sheets and the parts are marked', () => {
    const page = read('pages/settings/accents.vue')
    for (const name of ['BookActionSheet', 'LibraryFilterSheet', 'HomeContinueReadingCard', 'Match Accent', 'Use App Accent for All']) expect(page).toContain(name)
    for (const file of ['BookActionSheet', 'CoverImageModal', 'SynopsisModal', 'AddToPlaylistModal']) expect(read(`components/shared/${file}.vue`)).toContain('data-accent-part="modals"')
    expect(read('components/shared/LibraryFilterSheet.vue')).toContain('data-accent-part="filter"')
  })
})

test('the spoken word is painted in page mode as well as scroll mode', () => {
  expect(read('components/mobile/ReaderPagedEpub.vue')).toMatch(/defineExpose\(\{[^}]*chunkElement/)
  expect(read('pages/reader/[id].vue')).toContain('pagedRef?.value?.chunkElement?.(chunkIdx)')
})

test('the WebView draws no scroll bars of its own', () => {
  const activity = read('android/app/src/main/java/com/bookish/app/MainActivity.java')
  expect(activity).toContain('setVerticalScrollBarEnabled(false)')
  expect(activity).toContain('setHorizontalScrollBarEnabled(false)')
})
