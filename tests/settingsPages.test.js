import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, test } from 'vitest'

const root = resolve(process.cwd())
const read = (path) => readFileSync(resolve(root, path), 'utf8')

describe('settings pages wiring', () => {
  test('settings links route to storage, about, and privacy pages (audio removed)', () => {
    const settings = read('components/mobile/SettingsMobile.vue')

    expect(existsSync(resolve(root, 'pages/settings/index.vue'))).toBe(true)
    // pages/settings.vue is the parent route only: the tablet directory shell,
    // or a bare <NuxtPage /> on phones — never a page of its own.
    const parent = read('pages/settings.vue')
    expect(parent).toContain('<main class="shell-content"><NuxtPage /></main>')
    expect(parent).toContain('<NuxtPage v-else />')
    expect(existsSync(resolve(root, 'pages/settings/audio.vue'))).toBe(false)
    expect(existsSync(resolve(root, 'pages/settings/storage.vue'))).toBe(true)
    expect(existsSync(resolve(root, 'pages/settings/about.vue'))).toBe(true)
    expect(existsSync(resolve(root, 'pages/settings/privacy.vue'))).toBe(true)

    expect(settings).not.toContain("to: '/settings/audio'")
    expect(settings).toContain("to: '/settings/storage'")
    expect(settings).toContain("to: '/settings/about'")
    expect(settings).toContain("to: '/settings/privacy'")
    expect(settings).toContain('navigate(row.to)')
  })

  test('theme row opens the Theme page (System / Light / Dark and accent colour)', () => {
    const settings = read('components/mobile/SettingsMobile.vue')
    expect(settings).toContain("to: '/settings/theme'")
    expect(settings).not.toContain('aria-label="Toggle dark mode"')

    const page = read('components/mobile/ThemeSettingsMobile.vue')
    for (const label of ['System', 'Light', 'Dark', 'Accent Colour']) expect(page).toContain(label)
    expect(read('pages/settings/theme.vue')).toContain('ThemeSettingsMobile')
  })

  test('mobile settings mirrors Najibudget list structure with settings nav and no row buttons', () => {
    const settings = read('components/mobile/SettingsMobile.vue')

    expect(settings).toContain('class="profile"')
    expect(settings).toContain('<MobileSettingsNav title="Settings"')
    expect(settings).toContain('class="profile-container"')
    expect(settings).toContain('class="section"')
    expect(settings).toContain('class="setting-item"')
    expect(settings).toContain('class="setting-info"')
    expect(settings).toContain('grid-template-columns: minmax(0, 1fr) auto')
    expect(settings).not.toContain('<button')
    expect(settings).not.toContain('mobile-settings-header')
    expect(settings).not.toContain('mobile-settings-list')
  })

  test('settings groups related rows; Profile lives in the bottom bar', () => {
    const settings = read('components/mobile/SettingsMobile.vue')

    // Since 1.3.1 the Profile shortcut is a bottom-bar tab (with the avatar),
    // so Settings no longer opens with one.
    expect(settings).not.toContain('class="profile-link"')
    const nav = read('components/mobile/MobileBottomNav.vue')
    expect(nav).toContain("item.path === '/profile'")
    expect(nav).toContain('profileAvatarSrc')
    expect(settings).toContain('settingsGroups')
    for (const group of ['Appearance', 'Library', 'Pages']) {
      expect(settings).toContain(`label: '${group}'`)
    }
  })

  test('settings version comes from runtime config instead of hardcoded text', () => {
    const settings = read('components/mobile/SettingsMobile.vue')

    expect(settings).toContain('runtimeConfig.public.appVersion')
    expect(settings).toContain('Version {{ appVersion }}')
    expect(settings).not.toContain('Version 1.2.0')
  })

  test('mobile pages no longer carry hidden desktop page headers', () => {
    expect(read('components/mobile/SeriesMobile.vue')).not.toContain('series-header')
    expect(read('components/mobile/PlaylistsMobile.vue')).not.toContain('playlists-header')
    expect(read('components/mobile/FavouritesMobile.vue')).not.toContain('favourites-header')
    expect(read('components/mobile/BooksMobile.vue')).not.toContain('data-table')
    expect(read('components/mobile/BooksMobile.vue')).not.toContain('pagination')
  })

  test('mobile books page: status segments on the page, the rest in a Filter & Sort sheet (All default)', () => {
    const books = read('components/mobile/BooksMobile.vue')

    // Reading status is an iOS segmented control (All / Unread / Reading /
    // Read) on the page; type, format and sort live in the filter sheet that
    // the round filter-2 button beside the search opens.
    expect(books).toContain('status-segments')
    expect(books).toContain('ri-filter-3-line')
    expect(books).toContain('LibraryFilterSheet')
    expect(books).toContain("setStatus('all')")
    expect(books).toContain('readingStatuses')
    // All is the default, and the choice is scoped to this page and persisted
    // rather than living in a ref that dies when the page unmounts.
    expect(books).toContain('useLibraryFilters("books")')
    expect(books).toContain('filters.value.status')
    // The old sliding-chip status selector is gone.
    expect(books).not.toContain('status-chips')
  })

  test('every library filter panel offers the shared Format pills', () => {
    // The Books page still owns its inline filter; Favourites now delegates to
    // the shared controls row, so it is checked for the delegation instead.
    expect(read('components/mobile/FavouritesMobile.vue')).toContain('LibraryControlsRow')

    for (const path of [
      'components/mobile/BooksMobile.vue',
      'components/shared/LibraryControlsRow.vue',
    ]) {
      const source = read(path)
      expect(source, path).toContain('FORMAT_FILTER_CHOICES')
      expect(source, path).toContain('Format')
      // Format is a PER-PAGE filter now. It used to be written straight into the
      // library-wide setting from every panel, which is why choosing "PDF" on
      // Favourites also changed Series.
      expect(source, path).toMatch(/setFormat|update:format/)
      expect(source, path).not.toContain('formatFilter: value')
    }

    // Every list filters through its OWN scope. Sharing one setting is what made
    // the filters bleed across pages, and holding status in a component-local
    // ref is what reset them on the way back from a book.
    const scopes = {
      'components/mobile/BooksMobile.vue': '"books"',
      'components/mobile/FavouritesMobile.vue': "'favourites'",
      'components/mobile/HiddenBooksMobile.vue': "'hidden'",
      'components/mobile/SeriesDetailMobile.vue': '`series:${route.params.id}`',
      'components/mobile/PlaylistDetailMobile.vue': '`playlist:${route.params.id}`',
    }
    for (const [path, scope] of Object.entries(scopes)) {
      const source = read(path)
      expect(source, path).toContain(`useLibraryFilters(${scope}`)
      // The scope's own `matches` folds in the app-wide hide (Preferences →
      // "Book format") as well as this page's filter, so a page never has to
      // remember to apply both.
      expect(source, path).toMatch(/matches\(book[,)]/)
      expect(source, path).not.toContain('matchesFormatFilter')
    }
  })
})

// A user-facing connection test: the point is that someone who does not read
// stack traces can still tell us WHICH service is failing and why.
describe('connection test page', () => {
  const readFile = (p) => readFileSync(resolve(process.cwd(), p), 'utf8')

  test('the page exists and is reachable from settings', () => {
    expect(existsSync(resolve(process.cwd(), 'pages/settings/connection.vue'))).toBe(true)
    expect(readFile('components/mobile/SettingsMobile.vue')).toContain("to: '/settings/connection'")
    // Desktop settings shows the same panel rather than hiding the feature.
    expect(readFile('components/tablet/SettingsDesktop.vue')).toContain('ConnectionTestPanel')
  })

  test('every online capability is covered by a check', () => {
    const checks = readFile('composables/useConnectionChecks.js')
    for (const id of ['internet', 'googleKey', 'googleSearch', 'openLibrary', 'archive', 'goodreads', 'metadata', 'series']) {
      expect(checks, id).toContain(`id: '${id}'`)
    }
    // The headline check must run the REAL pipeline, not a simplified probe,
    // or a pass would not mean the feature works.
    expect(checks).toContain('fetchBookMetadataOnDevice')
    expect(checks).toContain('/api/books/metadata')
  })

  test('failures are explained in plain language and stay reportable', () => {
    const checks = readFile('composables/useConnectionChecks.js')
    // Quota and key-restriction errors are the ones a user can act on.
    expect(checks).toMatch(/per day/i)
    expect(checks).toContain('Application restrictions')
    expect(checks).toContain('buildDiagnosticsReport')

    const panel = readFile('components/shared/ConnectionTestPanel.vue')
    // Clipboard access is refused in some webviews, so there must be a
    // fallback or the results cannot be got out at all.
    expect(panel).toContain('showReportText')
    expect(panel).toContain('textarea')
  })
})

// Hidden books get their own screen: restoring them one at a time is the
// common case, and "Restore all" alone made that impossible.
describe('hidden books screen', () => {
  const readFile = (p) => readFileSync(resolve(process.cwd(), p), 'utf8')

  test('the page exists and Storage links to it', () => {
    expect(existsSync(resolve(process.cwd(), 'pages/settings/hidden.vue'))).toBe(true)
    const storage = readFile('components/mobile/SettingsStorageMobile.vue')
    expect(storage).toContain("/settings/hidden")
    expect(storage).toContain('View hidden books')
  })

  test('it reads hidden books from storage, not the in-memory library', () => {
    // Hidden books are filtered out of books.value by design, so the screen
    // cannot be built from it.
    const books = readFile('composables/useBooks.js')
    expect(books).toContain('listHiddenBooks')
    expect(books).toContain('restoreHiddenBook')

    const page = readFile('components/mobile/HiddenBooksMobile.vue')
    expect(page).toContain('listHiddenBooks')
    expect(page).toContain('grid')
    expect(page).toContain('list')
  })

  test('a hidden book offers restore and nothing else', () => {
    const card = readFile('components/shared/LibraryBookCard.vue')
    expect(card).toContain('restoreOnly')
    expect(card).toContain("emit('restore', book)")
    const page = readFile('components/mobile/HiddenBooksMobile.vue')
    expect(page).toContain('restore-only')
    // Favourite/playlist/edit/delete would act on something not visible.
    expect(page).not.toContain('@favourite=')
    expect(page).not.toContain('@delete=')
  })

  test('the device summary counts books, not file types', () => {
    const storage = readFile('components/mobile/SettingsStorageMobile.vue')
    expect(storage).toContain('Total books')
    expect(storage).toContain('Hidden books')
    expect(storage).toContain('Space used')
    expect(storage).not.toContain('Readable books')
    expect(storage).not.toContain('PDF files')
  })
})

describe('support the project', () => {
  test('settings link to the support page, which reads its links from one config', async () => {
    expect(existsSync(resolve(root, 'pages/settings/support.vue'))).toBe(true)
    expect(read('components/mobile/SettingsMobile.vue')).toContain("to: '/settings/support'")
    expect(read('components/tablet/SettingsDesktop.vue')).toContain("to: '/settings/support'")
    const page = read('pages/settings/support.vue')
    expect(page).toContain('SUPPORT_CONFIG')
    expect(page).toContain('MobileSettingsNav')
    const { supportOptionsAvailable } = await import('../utils/supportConfig.js')
    expect(supportOptionsAvailable({ paystackUrl: '', mpesaNumber: '' })).toBe(false)
    expect(supportOptionsAvailable({ paystackUrl: '', mpesaNumber: '0700 000 000' })).toBe(true)
  })

  test('support stays hidden until support.json in the repo switches it on', async () => {
    const { parseSupportStatus } = await import('../composables/useSupportAvailability.js')
    expect(parseSupportStatus({ supportEnabled: true })).toBe(true)
    expect(parseSupportStatus({ supportEnabled: 'true' })).toBe(false)
    expect(parseSupportStatus(null)).toBe(false)
    expect(JSON.parse(read('support.json'))).toHaveProperty('supportEnabled')
    expect(read('components/mobile/SettingsMobile.vue')).toContain('supportEnabled.value ?')
    expect(read('components/tablet/SettingsDesktop.vue')).toContain('supportEnabled.value ?')
    expect(read('pages/settings/support.vue')).toContain("router.replace('/settings')")
    const { SUPPORT_CONFIG } = await import('../utils/supportConfig.js')
    expect(SUPPORT_CONFIG.statusUrl).toMatch(/raw\.githubusercontent\.com\/JeremyShiroya\/Pages\/master\/support\.json$/)
  })
})
