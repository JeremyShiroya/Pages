import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, test } from 'vitest'

const root = resolve(process.cwd())
const read = (path) => readFileSync(resolve(root, path), 'utf8')
const exists = (path) => existsSync(resolve(root, path))

describe('responsive mobile component split', () => {
  test('portrait tablets use mobile UI and landscape tablets use the wide UI', async () => {
    const { MOBILE_VIEW_MEDIA_QUERY } = await import('../composables/useResponsiveView.js')

    expect(MOBILE_VIEW_MEDIA_QUERY).toContain('(max-width: 768px)')
    expect(MOBILE_VIEW_MEDIA_QUERY).toContain('(orientation: portrait)')
    expect(MOBILE_VIEW_MEDIA_QUERY).toContain('(min-width: 769px)')
    expect(MOBILE_VIEW_MEDIA_QUERY).toContain('(max-width: 1024px)')

    for (const shellPath of [
      'assets/css/main.css',
      'layouts/default.vue',
      'components/mobile/MobileBottomNav.vue',
      'components/mobile/MobileSettingsNav.vue',
    ]) {
      expect(read(shellPath), shellPath).toContain('(orientation: portrait) and (min-width: 769px) and (max-width: 1024px)')
    }
  })

  test('installed devices select stable phone/tablet architectures', () => {
    const detector = read('composables/useDeviceArchitecture.js')
    const viewSwitch = read('components/shared/ResponsiveViewSwitch.vue')

    expect(detector).toContain("INSTALLED_DEVICE_CLASS_KEY")
    expect(detector).toContain("classifyDevice(physicalScreenSize())")
    expect(detector).toContain("window.localStorage?.setItem")
    expect(detector).toContain("presentationForOrientation")
    expect(viewSwitch).toContain('name="phone"')
    expect(viewSwitch).toContain('name="tabletPortrait"')
    expect(viewSwitch).toContain('name="tabletLandscape"')
    expect(exists('architectures/mobile/deviceArchitecture.js')).toBe(true)
    expect(exists('architectures/tablet/deviceArchitecture.js')).toBe(true)
    expect(exists('architectures/mobile/readerDomState.js')).toBe(true)
    expect(exists('components/tablet/portrait/ReaderTabletPortrait.vue')).toBe(true)
  })

  test('tablet narration uses the playing chunk and rebuilds DOM-local highlights', () => {
    const readerPage = read('pages/reader/[id].vue')
    const jumpStart = readerPage.indexOf('async function jumpToNarration()')
    const jumpEnd = readerPage.indexOf('function observeChapters', jumpStart)
    const jump = readerPage.slice(jumpStart, jumpEnd)

    expect(jump).toContain('currentNarrationChunkIndex.value')
    expect(jump).toContain('await scrollToChunk(target)')
    expect(jump).toContain('_highlightChunk(target, { forceScroll: true })')
    expect(jump).not.toContain('ttsChunkIdx.value')
    expect(readerPage).toContain('chaptersContainerRef.value?.querySelector?.(`#ch-${sectionIndex}`)')
    expect(readerPage).toContain('createMobileReaderDomState()')
    expect(readerPage).toContain('Never let a span map from the previous surface survive a switch.')
  })

  test('major responsive surfaces have separate mobile and landscape-tablet components', () => {
    const surfaces = [
      ['Home', 'components/shared/HomeComp.vue', 'components/mobile/HomeMobile.vue', 'components/tablet/HomeDesktop.vue'],
      ['Settings', 'components/shared/SettingsComp.vue', 'components/mobile/SettingsMobile.vue', 'components/tablet/SettingsDesktop.vue'],
      ['Books', 'components/shared/BooksComp.vue', 'components/mobile/BooksMobile.vue', 'components/tablet/BooksDesktop.vue'],
      ['Series', 'components/shared/SeriesComp.vue', 'components/mobile/SeriesMobile.vue', 'components/tablet/SeriesDesktop.vue'],
      ['Playlists', 'components/shared/PlaylistComp.vue', 'components/mobile/PlaylistsMobile.vue', 'components/tablet/PlaylistsDesktop.vue'],
      ['Favourites', 'components/shared/FavouritesComp.vue', 'components/mobile/FavouritesMobile.vue', 'components/tablet/FavouritesDesktop.vue'],
    ]

    expect(exists('components/shared/ResponsiveViewSwitch.vue')).toBe(true)
    expect(exists('components/mobile')).toBe(true)
    expect(exists('components/tablet')).toBe(true)
    expect(exists('components/desktop')).toBe(false)
    expect(exists('components/shared')).toBe(true)

    for (const [name, wrapperPath, mobilePath, desktopPath] of surfaces) {
      expect(exists(mobilePath), `${name} mobile component`).toBe(true)
      expect(exists(desktopPath), `${name} desktop component`).toBe(true)

      const wrapper = read(wrapperPath)
      expect(wrapper, `${name} wrapper uses responsive switch`).toContain('<ResponsiveViewSwitch')
      expect(wrapper, `${name} wrapper mounts mobile view`).toContain(`<${name}Mobile />`)
      expect(wrapper, `${name} wrapper mounts desktop view`).toContain(`<${name}Desktop />`)
    }

    const profile = read('pages/profile.vue')
    expect(profile).toContain('<ResponsiveViewSwitch')
    expect(profile.match(/<ProfilePage \/>/g)).toHaveLength(3)
    expect(exists('components/shared/ProfilePage.vue')).toBe(true)

    expect(exists('components/home')).toBe(false)
    expect(exists('components/settings')).toBe(false)
    expect(exists('components/books')).toBe(false)
    expect(exists('components/series')).toBe(false)
    expect(exists('components/playlists')).toBe(false)
    expect(exists('components/favourites')).toBe(false)
    expect(exists('components/profile')).toBe(false)

    const rootVueFiles = readdirSync(resolve(root, 'components'))
      .filter((entry) => entry.endsWith('.vue'))
    expect(rootVueFiles).toEqual([])
  })

  test('landscape home follows the dashboard layout and has a persistent collapsible sidebar', () => {
    const home = read('components/tablet/HomeDesktop.vue')
    const sidebar = read('components/tablet/Sidebar.vue')
    const layout = read('layouts/default.vue')

    expect(home).toContain('class="home-columns"')
    expect(home).toContain('class="home-section currently-reading"')
    expect(home).toContain('class="recent-list"')
    expect(home).toContain('class="series-column"')
    expect(home).toMatch(/\.home-columns\s*\{[^}]*grid-template-columns:/s)
    expect(sidebar).toContain("useSidebarState")
    expect(sidebar).toContain("collapsed ? 'Expand sidebar' : 'Collapse sidebar'")
    expect(sidebar).toMatch(/\.sidebar\.collapsed\s*\{[^}]*width:\s*76px/s)
    expect(layout).toContain("'sidebar-collapsed': sidebarCollapsed")
    expect(layout).toMatch(/\.tablet-landscape-layout\.sidebar-collapsed \.main-content\s*\{[^}]*margin-left:\s*76px/s)
  })

  test('detail routes have dedicated mobile components instead of embedded mobile branches', () => {
    const detailSurfaces = [
      ['Book detail', 'pages/book/[id].vue', 'components/mobile/BookDetailMobile.vue'],
      ['Series detail', 'pages/serie/[id].vue', 'components/mobile/SeriesDetailMobile.vue'],
      ['Playlist detail', 'pages/playlist/[id].vue', 'components/mobile/PlaylistDetailMobile.vue'],
    ]

    for (const [name, pagePath, mobilePath] of detailSurfaces) {
      expect(exists(mobilePath), `${name} mobile component`).toBe(true)

      const page = read(pagePath)
      expect(page, `${name} page uses responsive switch`).toContain('<ResponsiveViewSwitch')
      expect(page, `${name} page mounts mobile detail`).toMatch(/<component :is="mobileDetailComponent"|<BookDetailMobile\s*\/>/)
      expect(page, `${name} page does not import mobile nav directly`).not.toContain('MobileSettingsNav')
    }

    const bookPage = read('pages/book/[id].vue')
    const groupDetail = read('components/shared/BookGroupDetail.vue')

    expect(bookPage).not.toMatch(/mobile-book-|mobile-detail-|mobile-synopsis/)
    expect(groupDetail).not.toMatch(/@media \(max-width:\s*760px\)|detail-books-grid[\s\S]*grid-template-columns:\s*1fr/)
  })

  test('book form and reader routes have dedicated mobile page components', () => {
    const mobileSurfaces = [
      ['Add book', 'pages/add.vue', 'components/mobile/AddBookMobile.vue'],
      ['Edit book', 'pages/edit/[id].vue', 'components/mobile/EditBookMobile.vue'],
      ['Reader', 'pages/reader/[id].vue', 'components/mobile/ReaderMobile.vue'],
    ]

    for (const [name, pagePath, mobilePath] of mobileSurfaces) {
      expect(exists(mobilePath), `${name} mobile component`).toBe(true)

      const page = read(pagePath)
      expect(page, `${name} page uses responsive switch`).toContain('<ResponsiveViewSwitch')
      expect(page, `${name} page mounts mobile component`).toMatch(/<component[\s\S]*:is="mobile/)
      expect(page, `${name} page does not import mobile nav directly`).not.toContain('MobileSettingsNav')
    }

    const readerMobile = read('components/mobile/ReaderMobile.vue')
    expect(readerMobile).toContain('reader-mobile-topbar')
    expect(readerMobile).toContain('reader-mode-toggle')
    expect(readerMobile).toContain('reader-listen-view')
    // Since 1.3.4 the headphone and equalizer buttons are one ⋮ menu per mode,
    // and the display sheet is its own component.
    expect(readerMobile).toContain('aria-label="Reading settings"')
    expect(readerMobile).toContain('aria-label="Listen settings"')
    expect(readerMobile).toContain('<ReaderDisplaySheet')
    expect(readerMobile).toContain('ReaderPagedEpub')
    expect(readerMobile).toContain('listenSentenceWords')
    expect(readerMobile).toContain('reader-chapter-dock')
    expect(existsSync(resolve(root, 'components/mobile/ReaderPagedEpub.vue'))).toBe(true)
    expect(readerMobile).toContain('chapter-pill')
    expect(readerMobile).toContain('reader-media-sheet')
    expect(readerMobile).toContain('aria-label="Choose narrator"')
    expect(readerMobile).not.toContain('class="chapter-step"')
  })

  test('the chapter dock and play button are fixed chrome over the page', () => {
    const readerMobile = read('components/mobile/ReaderMobile.vue')
    const readerPage = read('pages/reader/[id].vue')

    expect(readerMobile).toContain('class="reader-chapter-dock"')
    expect(readerMobile).toContain('class="chapter-play"')
    expect(readerMobile).toMatch(/\.reader-chapter-dock\s*\{[\s\S]*background:\s*var\(--mobile-reader-bg\)/)
    expect(readerMobile).toMatch(/\.chapter-play\s*\{[\s\S]*position:\s*fixed/)
    // The dock used to slide down into the space the app's tab bar vacated on
    // scroll. The reader renders no tab bar at all now, so there is no swap —
    // the dock simply sits at the screen edge in every reading mode.
    expect(readerMobile).not.toContain('replaceBottomNav')

    expect(readerPage).toContain('@read-current-position="playFromCurrentPosition"')
    expect(readerPage).toContain('async function playFromCurrentPosition()')
    expect(readerPage).not.toContain('@read-current-position="requestReadCurrentPosition"')
  })

  test('reader route uses cached book metadata before waiting on a full library fetch', () => {
    const readerPage = read('pages/reader/[id].vue')
    const loadBookStart = readerPage.indexOf('async function loadBook')
    const loadBookEnd = readerPage.indexOf('watch(rawContent', loadBookStart)
    const loadBook = readerPage.slice(loadBookStart, loadBookEnd)

    expect(loadBook.indexOf('const cached = books.value.find')).toBeGreaterThan(-1)
    expect(loadBook.indexOf('const cached = books.value.find')).toBeLessThan(loadBook.indexOf('await fetchAllData()'))
    // Since 1.3.5 a cached book is used as-is: merging a later full fetch over
    // it could replace the live reading position with an older one.
    expect(loadBook).toContain('if (!initialized.value) await fetchAllData()')
    expect(loadBook).not.toContain('fetchAllData().then')
  })

  test('mobile read actions prewarm reader content before navigation', () => {
    const prewarm = read('composables/useReaderPrewarm.js')
    const mobileDetail = read('components/mobile/BookDetailMobile.vue')
    const readerPage = read('pages/reader/[id].vue')
    const loadBookStart = readerPage.indexOf('async function loadBook')
    const loadBookEnd = readerPage.indexOf('watch(rawContent', loadBookStart)
    const loadBook = readerPage.slice(loadBookStart, loadBookEnd)

    expect(prewarm).toContain('const readerContentCache = new Map()')
    expect(prewarm).toContain('prewarmReaderContent')
    expect(prewarm).toContain('getPrewarmedReaderContent')
    expect(mobileDetail).toContain('prewarmReaderContent(book.value.id)')
    // Read/Listen open the reader in the requested mode.
    expect(mobileDetail).toContain('router.push(`/reader/${book.value.id}?mode=read`)')
    expect(mobileDetail).toContain('router.push(`/reader/${book.value.id}?mode=listen`)')
    expect(readerPage).toContain('getPrewarmedReaderContent')
    expect(readerPage).toContain('applyStoredReaderContent')
    expect(loadBook.indexOf('getPrewarmedReaderContent(id)')).toBeGreaterThan(-1)
    expect(loadBook.indexOf('getPrewarmedReaderContent(id)')).toBeLessThan(loadBook.indexOf('await getBookContent(id)'))
  })

  test('mobile reader keeps PDF pages readable and top navigation pinned', () => {
    const readerMobile = read('components/mobile/ReaderMobile.vue')

    expect(readerMobile).toContain('mobilePdfZoom')
    expect(readerMobile).toContain(':zoom="mobilePdfZoom"')
    expect(readerMobile).toContain('reader-mobile-pdf')
    expect(readerMobile).toMatch(/\.reader-mobile-topbar\s*\{[\s\S]*position:\s*fixed/)
    expect(readerMobile).toMatch(/\.reader-mobile-content\.is-pdf-reader\s*\{[\s\S]*padding-top:/)
    expect(readerMobile).toMatch(/\.reader-mobile-pdf\s*:deep\(\.pdf-viewer\)\s*\{[\s\S]*overflow-x:\s*hidden/)
  })

  test('mobile reader mounts chapters progressively around the reading position', () => {
    const readerMobile = read('components/mobile/ReaderMobile.vue')
    const readerPage = read('pages/reader/[id].vue')

    expect(readerPage).toContain('const mobileChapterList = computed')
    expect(readerPage).toContain(':chapter-list="mobileChapterList"')
    expect(readerPage).toContain('@mount-section="mountSection"')
    expect(readerPage).toContain('initializeSectionMounting()')
    expect(readerMobile).toContain('data-section-placeholder')
    expect(readerMobile).toContain('mount-section')
    // Off-screen chapters are skipped by the browser (content-visibility), which
    // took the page → scroll switch from ~1.6 s of blocked main thread to none.
    // It is only safe with a chapter column of exactly the reader's width: an
    // AUTO grid column sized itself from contained content, and that is what
    // once blew up percentage-sized images and stopped text wrapping.
    expect(readerMobile).toMatch(/\.reader-mobile-section \{[^}]*content-visibility: auto/)
    expect(readerMobile).toMatch(/\.reader-mobile-chapters \{[^}]*grid-template-columns: minmax\(0, 1fr\)/)
  })

  // The whole book must finish mounting quickly — that is what guarantees there
  // is nothing left to scroll into. Both the mount loop and the sentence-span
  // pre-warm are time-boxed so neither pegs the main thread.
  test('reader background work is time-boxed rather than dripped', () => {
    const readerPage = read('pages/reader/[id].vue')

    // Mounting no longer drips in time-boxed batches: sentence spans are wrapped
    // offscreen (wrapSectionHtml) and swapped in with one innerHTML write, so
    // the rest of the book mounts in one step after first paint.
    expect(readerPage).not.toContain('MOUNT_BATCH_BUDGET_MS')
    expect(readerPage).toContain('article.innerHTML = wrapSectionHtml(')
    expect(readerPage).toContain('CHUNK_MAP_BUDGET_MS')
    // requestIdleCallback is starved by exactly the scrolling that needs these.
    expect(readerPage).not.toContain('requestIdleCallback(step')
  })

  test('the chapter dock paints all the way to the screen bottom', () => {
    const readerMobile = read('components/mobile/ReaderMobile.vue')
    // It used to sit ON the safe-area inset (`bottom: var(--bottom-nav-space)`),
    // which left the strip beneath it unpainted — in scroll mode the book text
    // showed through that gap under the chapter pill. The inset moved into the
    // padding so the dock's background reaches the bottom of the viewport.
    expect(readerMobile).toMatch(/\.reader-chapter-dock\s*\{[^}]*bottom:\s*0/s)
    expect(readerMobile).toMatch(/\.reader-chapter-dock\s*\{[^}]*padding:[^;]*var\(--bottom-nav-space\)/s)
    expect(readerMobile).toMatch(/--bottom-nav-space:\s*env\(safe-area-inset-bottom\)/)
    // The end of the book still has to clear the fixed dock.
    expect(readerMobile).toMatch(/\.reader-mobile-chapters\s*\{[^}]*padding-bottom:[^;]*var\(--bottom-nav-space\)/s)
  })

  test('reader chrome follows the reader theme instead of hardcoded light colors', () => {
    const readerMobile = read('components/mobile/ReaderMobile.vue')

    expect(readerMobile).toContain('--mobile-reader-surface')
    expect(readerMobile).toMatch(/\.chapter-pill\s*\{[^}]*background:\s*var\(--mobile-reader-surface\)/)
    // Solid ink with the page colour inside (black on light pages, white on dark).
    expect(readerMobile).toMatch(/\.chapter-play\s*\{[^}]*background:\s*var\(--mobile-reader-text\)/)
    expect(readerMobile).toContain(':class="readerTheme"')
    expect(readerMobile).toContain('.reader-media-sheet.dark')
    expect(readerMobile).not.toMatch(/\.chapter-pill\s*\{[^}]*background:\s*#fff/)
  })

  test('the chapter pill keeps its page arrows either side of the title', () => {
    const readerMobile = read('components/mobile/ReaderMobile.vue')

    // The pill used to collapse its arrow columns when it dropped into the
    // vacated tab-bar space. There is no such state now: one pill, one layout,
    // the same in scroll mode and page mode.
    expect(readerMobile).toMatch(/\.chapter-pill\s*\{[^}]*grid-template-columns:\s*44px minmax\(0, 1fr\) 44px/)
    expect(readerMobile).toContain('class="chapter-pill-step step-prev"')
    expect(readerMobile).toContain('class="chapter-pill-step step-next"')
  })

  test('reader layout gives phone and tablet a full-screen reader in both modes', () => {
    const layout = read('layouts/reader.vue')

    expect(layout).toContain('<ResponsiveViewSwitch')
    expect(layout).toContain('<template #phone>')
    expect(layout).toContain('<template #tabletPortrait>')
    expect(layout).toContain('class="reader-mobile-layout"')
    expect(layout).toContain('<template #tabletLandscape>')
    expect(layout).toContain('class="reader-tablet-landscape-layout"')
    expect(layout).not.toContain('<Sidebar')
    expect(layout).not.toContain('<PlayingBar')
  })
})
