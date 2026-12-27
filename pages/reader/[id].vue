<template>
  <ResponsiveViewSwitch>
    <template #phone>
      <component
        :is="mobileReaderComponent"
        :reader-refs="mobileReaderRefs"
        :reader-theme="readerTheme"
        :book="book"
        :loading="loading"
        :content-loading="contentLoading"
        :is-pdf-renderable="isPdfRenderable"
        :is-pdf-book="!readsAsEpub"
        :pdf-reflow-available="pdfReflowAvailable"
        :pdf-source="pdfSource"
        :zoom-level="zoomLevel"
        :pdf-manifest="pdfManifest"
        :active-tts-chunk-index="activeTtsChunkIndex"
        :narration-compatible="narrationCompatible"
        :active-word-range="activeWordRange"
        :has-cover="hasCover"
        :chapter-list="mobileChapterList"
        :current-chapter-idx="currentChapterIdx"
        :current-pdf-page="currentPdfPage"
        :total-pages="totalPages"
        :toc-position="tocPosition"
        :current-chapter-title="currentChapterTitle"
        :sanitize-html="sanitizeHtml"
        :resolve-chunk-at-point="resolveChunkAtPoint"
        :prewarm-chunk="prewarmChunkAudio"
        :prebuffer-narration="prebufferNarrationHere"
        :readable-chunks="allReadableChunks"
        :section-counts="epubSectionCounts"
        :full-sections="chapterList"
        :toc-items="tocItemsForView"
        :open-to-chunk="pagedStartChunk"
        :pdf-figures-loading="pdfFiguresLoading"
        :pdf-figures-progress="pdfFiguresProgress"
        @back="router.back()"
        @open-toc="tocOpen = true"
        @page-change="handlePdfPageChange"
        @pdf-loaded="handlePdfLoaded"
        @read-current-position="playFromCurrentPosition"
        @read-from-chunk="playFromChunk"
        @previous-chapter="goToAdjacentChapter(-1)"
        @next-chapter="goToAdjacentChapter(1)"
        @mount-section="mountSection"
        @position-change="handleMobilePosition"
        @page-sync="handlePageSync"
        @mode-change="onReaderModeChange"
        @go-to-section="goToSectionFromMobile"
        @jump-to-toc="goToTocItem"
      />
    </template>

    <template #tabletPortrait>
      <component
        :is="tabletPortraitReaderComponent"
        :reader-refs="mobileReaderRefs"
        :reader-theme="readerTheme"
        :book="book"
        :loading="loading"
        :content-loading="contentLoading"
        :is-pdf-renderable="isPdfRenderable"
        :is-pdf-book="!readsAsEpub"
        :pdf-reflow-available="pdfReflowAvailable"
        :pdf-source="pdfSource"
        :zoom-level="zoomLevel"
        :pdf-manifest="pdfManifest"
        :active-tts-chunk-index="activeTtsChunkIndex"
        :narration-compatible="narrationCompatible"
        :active-word-range="activeWordRange"
        :has-cover="hasCover"
        :chapter-list="mobileChapterList"
        :current-chapter-idx="currentChapterIdx"
        :current-pdf-page="currentPdfPage"
        :total-pages="totalPages"
        :toc-position="tocPosition"
        :current-chapter-title="currentChapterTitle"
        :sanitize-html="sanitizeHtml"
        :resolve-chunk-at-point="resolveChunkAtPoint"
        :prewarm-chunk="prewarmChunkAudio"
        :prebuffer-narration="prebufferNarrationHere"
        :readable-chunks="allReadableChunks"
        :section-counts="epubSectionCounts"
        :full-sections="chapterList"
        :toc-items="tocItemsForView"
        :open-to-chunk="pagedStartChunk"
        :pdf-figures-loading="pdfFiguresLoading"
        :pdf-figures-progress="pdfFiguresProgress"
        @back="router.back()"
        @open-toc="tocOpen = true"
        @page-change="handlePdfPageChange"
        @pdf-loaded="handlePdfLoaded"
        @read-current-position="playFromCurrentPosition"
        @read-from-chunk="playFromChunk"
        @previous-chapter="goToAdjacentChapter(-1)"
        @next-chapter="goToAdjacentChapter(1)"
        @mount-section="mountSection"
        @position-change="handleMobilePosition"
        @page-sync="handlePageSync"
        @mode-change="onReaderModeChange"
        @go-to-section="goToSectionFromMobile"
        @jump-to-toc="goToTocItem"
      />
    </template>

    <template #tabletLandscape>
      <component
        :is="tabletPortraitReaderComponent"
        :reader-refs="mobileReaderRefs"
        :reader-theme="readerTheme"
        :book="book"
        :loading="loading"
        :content-loading="contentLoading"
        :is-pdf-renderable="isPdfRenderable"
        :is-pdf-book="!readsAsEpub"
        :pdf-reflow-available="pdfReflowAvailable"
        :pdf-source="pdfSource"
        :zoom-level="zoomLevel"
        :pdf-manifest="pdfManifest"
        :active-tts-chunk-index="activeTtsChunkIndex"
        :narration-compatible="narrationCompatible"
        :active-word-range="activeWordRange"
        :has-cover="hasCover"
        :chapter-list="mobileChapterList"
        :current-chapter-idx="currentChapterIdx"
        :current-pdf-page="currentPdfPage"
        :total-pages="totalPages"
        :toc-position="tocPosition"
        :current-chapter-title="currentChapterTitle"
        :sanitize-html="sanitizeHtml"
        :resolve-chunk-at-point="resolveChunkAtPoint"
        :prewarm-chunk="prewarmChunkAudio"
        :prebuffer-narration="prebufferNarrationHere"
        :readable-chunks="allReadableChunks"
        :section-counts="epubSectionCounts"
        :full-sections="chapterList"
        :toc-items="tocItemsForView"
        :open-to-chunk="pagedStartChunk"
        :pdf-figures-loading="pdfFiguresLoading"
        :pdf-figures-progress="pdfFiguresProgress"
        @back="router.back()"
        @open-toc="tocOpen = true"
        @page-change="handlePdfPageChange"
        @pdf-loaded="handlePdfLoaded"
        @read-current-position="playFromCurrentPosition"
        @read-from-chunk="playFromChunk"
        @previous-chapter="goToAdjacentChapter(-1)"
        @next-chapter="goToAdjacentChapter(1)"
        @mount-section="mountSection"
        @position-change="handleMobilePosition"
        @page-sync="handlePageSync"
        @mode-change="onReaderModeChange"
        @go-to-section="goToSectionFromMobile"
        @jump-to-toc="goToTocItem"
      />
      <div v-if="false" ref="readerPageRef" class="reader-page" :class="readerTheme">
    <header class="reader-topbar">
      <div class="tb-section tb-left">
        <button class="tb-btn" @click="router.back()" title="Back to Library">
          <i class="ri-arrow-left-line"></i>
        </button>
        <span class="tb-sep" />
        <button class="tb-btn" @click="tocOpen = !tocOpen" title="Table of Contents">
          <i class="ri-menu-2-line"></i>
        </button>
        <span class="tb-sep" />
        <button class="tb-btn" @click="zoomOut" :disabled="zoomLevel <= MIN_ZOOM" title="Zoom out">
          <i class="ri-subtract-line"></i>
        </button>
        <span class="tb-size">{{ Math.round(zoomLevel * 100) }}%</span>
        <button class="tb-btn" @click="zoomIn" :disabled="zoomLevel >= MAX_ZOOM" title="Zoom in">
          <i class="ri-add-line"></i>
        </button>
      </div>

      <div class="tb-section tb-center">
        <span class="chapter-counter" v-if="book">
          <template v-if="isPdfRenderable">
            <b class="ch-num">{{ currentPdfPage }} / {{ totalPages || book.pages || 1 }}</b>
            <span class="ch-sep">&nbsp;Page</span>
          </template>
          <template v-else-if="tocPosition">
            <b class="ch-num">{{ tocPosition.number }} / {{ tocPosition.total }}</b>
            <span class="ch-sep" v-if="tocPosition.title">&nbsp;-&nbsp;</span>
            <span class="ch-title">{{ tocPosition.title }}</span>
          </template>
          <template v-else-if="chapterList.length">
            <b class="ch-num">{{ currentChapterIdx + 1 }} / {{ chapterList.length }}</b>
            <span class="ch-sep" v-if="currentChapterTitle">&nbsp;-&nbsp;</span>
            <span class="ch-title">{{ currentChapterTitle }}</span>
          </template>
        </span>
      </div>

      <div class="tb-section tb-right">
        <button
          class="tb-btn"
          :disabled="!book || !allReadableChunks.length"
          @click="requestReadCurrentPosition"
          title="Read from here"
        >
          <i class="ri-file-transfer-line"></i>
        </button>
        <button
          class="tb-btn"
          :disabled="!isCurrentBookNarrating"
          @click="jumpToNarration"
          title="Jump to narration"
        >
          <i class="ri-focus-3-line"></i>
        </button>
        <span class="tb-sep" />
        <button
          class="tb-btn"
          @click="toggleTheme"
          :title="readerTheme === 'light' ? 'Dark mode' : 'Light mode'"
        >
          <i :class="readerTheme === 'light' ? 'ri-moon-line' : 'ri-sun-line'"></i>
        </button>
      </div>
    </header>

    <div class="toc-backdrop" :class="{ visible: tocOpen }" @click="tocOpen = false" />

    <aside class="toc-sidebar" :class="{ open: tocOpen }" ref="tocSidebarRef">
      <div class="toc-head">
        <div class="toc-head-info">
          <span class="toc-head-label">Contents</span>
          <span v-if="book" class="toc-head-book">{{ book.title }}</span>
        </div>
        <button class="tb-btn" @click="tocOpen = false" title="Close contents">
          <i class="ri-close-line"></i>
        </button>
      </div>

      <nav v-if="displayTocItems.length" class="toc-nav" ref="tocNavRef">
        <button
          v-for="(item, i) in tocItemsForView"
          :key="`${item.type}-${item.page ?? item.index}-${i}`"
          class="toc-item"
          :class="{ active: isTocItemActive(item) }"
          :style="{ paddingLeft: `${1 + (item.level || 0) * 0.8}rem` }"
          @click="goToTocItem(item)"
        >
          <span class="toc-indicator"></span>
          <span class="toc-title">{{ item.title }}</span>
        </button>
      </nav>

      <div v-else-if="isPdfBook && tocLoading" class="toc-skeleton">
        <SkeletonLoader variant="toc" :count="6" />
      </div>

      <div v-else class="toc-empty">
        {{ tocEmptyMessage }}
      </div>
    </aside>

    <main class="reader-body">
      <div v-if="loading || contentLoading" class="state-center">
        <SkeletonLoader variant="reader" />
      </div>

      <div v-else-if="!book" class="state-center state-error">
        <i class="ri-error-warning-line"></i>
        <h2>Book not found</h2>
        <button class="btn-primary" @click="router.back()">Return to Library</button>
      </div>

      <template v-else>
        <PdfViewer
          v-if="isPdfRenderable"
          ref="pdfViewerRef"
          :src="pdfSource"
          :zoom="zoomLevel"
          :manifest="pdfManifest"
          :active-chunk-id="activeTtsChunkIndex"
          :active-word="activeWordRange"
          @page-change="handlePdfPageChange"
          @loaded="handlePdfLoaded"
        />

        <div v-else-if="isPdfBook" class="pdf-unavailable-card">
          <i class="ri-file-pdf-2-line"></i>
          <p>This PDF was imported before original-page rendering was available.</p>
          <p class="hint">Re-upload the PDF once so Pages can display the document exactly as it is.</p>
        </div>

        <div v-else class="chapters-container" ref="chaptersContainerRef">
          <section v-if="hasCover" id="ch-cover" class="chapter-section cover-section">
            <div class="cover-artwork">
              <img :src="book.cover" :alt="book.title + ' cover'" class="cover-img" />
            </div>
            <div class="cover-meta">
              <h1 class="cover-title">{{ book.title }}</h1>
              <p class="cover-author">by {{ book.author }}</p>
            </div>
          </section>

          <section
            v-for="(ch, i) in chapterList"
            :key="i"
            :id="'ch-' + i"
            class="chapter-section"
            :style="{ zoom: zoomLevel }"
          >
            <article
              class="chapter-content epub-content"
              v-html="sanitizeHtml(ch.html)"
            />
          </section>

          <div v-if="!chapterList.length && !contentLoading" class="empty-notice">
            <i class="ri-book-open-line"></i>
            <p>No readable content found.</p>
            <p class="hint">Re-upload the book to enable in-app reading.</p>
          </div>
        </div>
      </template>
    </main>

    <div
      v-if="confirmReadFromHereOpen"
      class="read-confirm-backdrop"
      @click="cancelReadFromHere"
    >
      <section
        class="read-confirm-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="read-confirm-title"
        @click.stop
      >
        <h2 id="read-confirm-title">Read from here?</h2>
        <p>This will stop the current narration and start from the position currently on screen.</p>
        <div class="read-confirm-actions">
          <button type="button" class="read-confirm-btn secondary" @click="cancelReadFromHere">
            Cancel
          </button>
          <button type="button" class="read-confirm-btn primary" @click="confirmReadFromHere">
            Read from here
          </button>
        </div>
      </section>
    </div>
      </div>
    </template>
  </ResponsiveViewSwitch>
</template>

<script setup>
// The reader owns its scroll position. Nuxt's default scrollBehavior scrolls to
// the top once the page transition ENDS — after the reader has already scrolled
// to the saved position — and that scroll was then saved as the new position.
// That reset every in-app open of a scroll-mode EPUB or an original-view PDF.
definePageMeta({ layout: 'reader', scrollToTop: false })

import { computed, nextTick, onMounted, onUnmounted, ref, toRaw, watch } from 'vue'
import { createMobileReaderDomState } from '~/architectures/mobile/readerDomState'
import { useBooks } from '~/composables/useBooks'
import { isRenderableSection, splitContentSections, buildReadableChunks, buildReadableSectionChunks, useTTS } from '~/composables/useTTS'
import { useNarratorActivity } from '~/composables/useNarratorActivity'
import { isLocalTtsVoice } from '~/composables/tts/localTtsDriver'
import { extractSectionTitle, innerChapterEntries } from '~/composables/useBookChapters'
import { useBookStorage } from '~/composables/useBookStorage'
import { recordBookActivity } from '~/composables/useBookAnalytics'
import { usePagesSettings } from '~/composables/usePagesSettings'
import { sanitizeBookHtml } from '~/composables/useHtmlSanitizer'
import {
  resolveRangePoint,
  wrapSectionHtml,
  collectChunkSpans,
  chunkFragments,
  chunkTextIndex,
  charOffsetAtLine,
  charTopAt,
} from '~/composables/useChunkSpans'
import { getPrewarmedReaderContent } from '~/composables/useReaderPrewarm'
import {
  extractPdfContentFromSource,
  extractPdfTocFromSource,
  formatPdfTocTitle,
  inferPdfChapterToc,
  pdfSourceToBytes,
} from '~/composables/usePdfExtractor'
import { PDF_MANIFEST_VERSION, firstChunkForPage, pageForChunk } from '~/composables/usePdfManifest'
import { reflowPdfManifest } from '~/composables/usePdfReflow'
import { loadPdfReflowEpub, conversionPercent } from '~/composables/usePdfToEpub'
import { useMobileReaderPrefs } from '~/composables/useMobileReaderPrefs'
import { pdfProgressForPage } from '~/composables/useReaderPosition'
import { openReadingPosition, POSITION_FIELDS } from '~/composables/readingPositionStore'
import { buildLocationIndex, textAnchor, resolveTextAnchor, validReadingLocation, sameReadingLocation } from '~/utils/readingLocation'
import { isNativeCapacitorPlatform } from '~/composables/useNativePlatform'
import {
  progressForChunk,
  resolveStartChunk,
  statusForProgress,
} from '~/composables/useReadingPosition'
import ReaderMobile from '~/components/mobile/ReaderMobile.vue'
import ReaderTabletPortrait from '~/components/tablet/portrait/ReaderTabletPortrait.vue'
import PdfViewer from '~/components/shared/PdfViewer.vue'
import ResponsiveViewSwitch from '~/components/shared/ResponsiveViewSwitch.vue'
import SkeletonLoader from '~/components/shared/SkeletonLoader.vue'

const mobileReaderComponent = ReaderMobile
const tabletPortraitReaderComponent = ReaderTabletPortrait
const route = useRoute()
const router = useRouter()
const { books, initialized, fetchAllData, fetchBookById } = useBooks()
const bookStorage = useBookStorage()
const { getBookContent, saveBookContent } = bookStorage
const { settings, updateSettings } = usePagesSettings()
const {
  ttsBook,
  ttsChunkIdx,
  ttsPlayingChunkIdx,
  ttsPlayingChunkText,
  ttsChunkSource,
  ttsVoiceId,
  ttsSpeed,
  ttsPlaybackClock,
  ttsStatus,
  ttsWordIdx,
  ttsBoundaries,
  play: playTTS,
  pause: pauseTTS,
  resume: resumeTTS,
  prewarmText,
  prebufferNarration,
} = useTTS()

const MIN_ZOOM = 0.5
const MAX_ZOOM = 2.5

const readerPageRef = ref(null)
const chaptersContainerRef = ref(null)
const pdfViewerRef = ref(null)
const tocNavRef = ref(null)
const chunkMapVersion = ref(0)
const pagedRef = ref(null)
const positionTrackingReady = ref(false)
const resumeLocation = ref(null)
let positionWriter = null
let readerDisposed = false
let positionErrorShown = false
const positionToast = useToast()
let nativePauseListener = null
const locationIndex = computed(() => buildLocationIndex(allReadableChunks.value))

const mobileReaderRefs = {
  readerPageRef,
  chaptersContainerRef,
  pdfViewerRef,
  pagedRef,
  chunkMapVersion,
  resumeLocation,
}

const book = ref(null)
let readingActivityTimer = null
let lastReadingActivityAt = 0
function saveReadingActivity() {
  if (!import.meta.client || !readerReady.value || !book.value || document.hidden) {
    lastReadingActivityAt = Date.now()
    return
  }
  const now = Date.now()
  const elapsed = Math.max(0, Math.min(15, (now - lastReadingActivityAt) / 1000))
  lastReadingActivityAt = now
  if (ttsBook.value?.id === book.value.id && ttsStatus.value === 'playing') return
  if (elapsed > 0) recordBookActivity(book.value.id, {
    mode: 'read', seconds: elapsed, completed: book.value.status === 'Read',
  })
}
const loading = ref(true)
const contentLoading = ref(false)
const rawContent = ref('')
const tocTitles = ref([])
const tocItems = ref([])
const pdfTocChecked = ref(false)
const tocLoading = ref(false)
const pdfSource = ref(null)
const pdfManifest = ref(null)

const zoomLevel = ref(settings.value.readerZoom)
const readerTheme = ref(settings.value.readerTheme)
const tocOpen = ref(false)
const currentChapterIdx = ref(0)

// "Open in book" from a highlight or note arrives as ?chunk=N. The mobile
// reader lands on that chunk instead of the last saved position. Read once at
// mount, not reactively: turning pages afterwards must not keep yanking back.
const openToChunk = (() => {
  const n = Number(route.query?.chunk)
  return Number.isFinite(n) && n >= 0 ? n : -1
})()
// Word search opens a PDF match as ?page=N (page numbers mean the same thing
// in both PDF views; chunk ids do not).
const openToPdfPage = (() => {
  const n = Number(route.query?.page)
  return Number.isSafeInteger(n) && n > 0 ? n : 0
})()

// The sentence the reader is on, in BOTH modes. Paged reports it per page turn,
// scroll resolves it from the anchor line — so switching modes keeps the place.
const currentReadingChunk = ref(-1)
// Page mode: the last sentence on the visible page (for the TOC highlight).
const pageLastChunk = ref(-1)

// Where the paged surface should open. "Open in book" (?chunk=N) wins; otherwise
// it is the shared reading position, which is what carries a switch out of
// scroll mode onto the right page instead of back to chapter one.
const pagedStartChunk = computed(() => (
  openToChunk >= 0 ? openToChunk : currentReadingChunk.value
))
const currentPdfPage = ref(1)
const totalPages = ref(0)
const restoredInitialPdfScroll = ref(false)
const readerReady = ref(false)
const confirmReadFromHereOpen = ref(false)
const pendingReadFromHereChunk = ref(0)
const pendingReadFromHerePage = ref(1)
const pendingReadFromHereWasPlaying = ref(false)

const bookFormat = computed(() => (book.value?.format || '').toLowerCase())
const isPdfBook = computed(() => bookFormat.value === 'pdf')

// ── PDF Reflow (mobile) ─────────────────────────────────────────────────────
//
// WPS-style: 'original' renders the fixed page on canvas as before; 'reflow'
// rebuilds the text into EPUB-shaped sections (see usePdfReflow) and hands them
// to the very same reading surfaces EPUBs use, which is how it inherits paged
// and scroll mode, the typography controls and the narration highlight.
//
// A scan has no text layer, so there is nothing to reflow. This has to be a
// CHEAP test: it decides whether to offer the control on every PDF open, and
// running the full reflow to answer it would put a pass over every page of a
// 500-page document on the main thread before the reader had even painted.
const pdfReflowAvailable = computed(() => (
  isPdfBook.value && (pdfManifest.value?.chunks?.length || 0) > 0
))

const usePdfReflowView = computed(() => (
  isPdfBook.value
  && isMobileViewport.value
  && mobileReaderPrefs.value.pdfViewMode === 'reflow'
  && pdfReflowAvailable.value
))

// Reflow IS the book as an EPUB: the PDF is converted once (utils/pdfToEpub.js
// rebuilds the publisher's structure — headings, figures at full resolution,
// sidebars, tables, footnotes, links) and that EPUB is opened through the same
// extractor an imported EPUB goes through, so a reflowed PDF reads like the
// EPUB edition of the same book. The converted file is kept beside the PDF;
// only the first visit to Reflow pays for the conversion.
//
// Until it is ready the reader shows the conversion's progress. Should the
// conversion fail, the older text-only reflow of the stored manifest stands in.
const pdfReflowEpub = shallowRef(null)
const pdfReflowFailed = ref(false)
const pdfReflow = computed(() => {
  if (!usePdfReflowView.value) return null
  if (pdfReflowEpub.value?.sections?.length) return pdfReflowEpub.value
  if (pdfReflowFailed.value) return reflowPdfManifest(pdfManifest.value, null)
  return { sections: [], preparing: true }
})

// The pages of the PDF, located in the reflowed text: every block the
// converter starts a page with carries data-pdf-page, so each page maps to the
// chunk its first block begins (computed per section, only while reflowing).
const reflowPageMarks = computed(() => {
  const sections = pdfReflowEpub.value?.sections
  if (!usePdfReflowView.value || !sections?.length) return []
  const marks = []
  let offset = 0
  sections.forEach((section, index) => {
    // Image data never makes text: drop it once so the per-mark passes stay cheap.
    const html = (section.html || '').replace(/src="data:[^"]*"/g, 'src=""')
    const pattern = /<[a-z][^>]*\sdata-pdf-page="(\d+)"/gi
    let match
    while ((match = pattern.exec(html))) {
      const before = buildReadableChunks(`${html.slice(0, match.index)}`).chunks.length
      marks.push({ page: Number(match[1]), chunk: offset + before, section: index })
    }
    offset += epubSectionCounts.value[index] || 0
  })
  return marks
})

function reflowChunkForPage(page) {
  const marks = reflowPageMarks.value
  if (!marks.length) return 0
  let best = marks[0]
  for (const mark of marks) {
    if (mark.page <= page) best = mark
    else break
  }
  return best.chunk
}

function reflowPageForChunk(chunk) {
  const marks = reflowPageMarks.value
  let page = marks[0]?.page || 1
  for (const mark of marks) {
    if (mark.chunk <= chunk) page = mark.page
    else break
  }
  return page
}

function reflowSectionForChunk(chunk) {
  const counts = epubSectionCounts.value || []
  let offset = 0
  for (let i = 0; i < counts.length; i += 1) {
    offset += counts[i] || 0
    if (chunk < offset) return i
  }
  return Math.max(0, counts.length - 1)
}

// Kept under their old names: the reading surface already shows this progress.
const pdfFiguresLoading = ref(false)
const pdfFiguresProgress = ref(0)
let _reflowRequestedFor = null

async function ensurePdfReflowEpub() {
  if (!isPdfBook.value || !pdfSource.value) return
  if (pdfReflowEpub.value || pdfFiguresLoading.value) return

  const id = route.params.id
  // One attempt per book per visit: a PDF that fails to convert must not
  // retry the whole conversion on every switch back into Reflow.
  if (_reflowRequestedFor === id) return
  _reflowRequestedFor = id

  pdfFiguresLoading.value = true
  pdfFiguresProgress.value = 0
  try {
    const reflow = await loadPdfReflowEpub({
      bookId: id,
      source: pdfSource.value,
      title: book.value?.title,
      author: book.value?.author,
      storage: bookStorage,
      onProgress: (progress) => { pdfFiguresProgress.value = conversionPercent(progress) },
    })
    if (route.params.id !== id) return
    pdfReflowEpub.value = {
      sections: reflow.sections.map((section, i) => ({
        ...section,
        title: section.title || extractTitle(section.html, i),
      })),
    }
  } catch (error) {
    console.warn('[Reader] Could not convert this PDF for Reflow:', error)
    pdfReflowFailed.value = true
  } finally {
    pdfFiguresLoading.value = false
  }
}

watch([usePdfReflowView, pdfSource], ([reflowing]) => {
  if (reflowing) ensurePdfReflowEpub()
}, { immediate: true })

// A failed conversion falls back to the text-only reflow: land on the page's
// section there instead.
watch(pdfReflowFailed, (failed) => {
  if (!failed || !usePdfReflowView.value) return
  const page = Math.max(1, Number(reflowPageInView.value) || Number(currentPdfPage.value) || 1)
  const token = ++_modeSwitchToken
  _scrollRestoringPosition = true
  nextTick(() => {
    const sections = pdfReflow.value?.sections || []
    const index = sections.findIndex((section) => section.page >= page)
    const target = index === -1 ? Math.max(0, sections.length - 1) : index
    const chunk = sectionStartChunk(target)
    currentChapterIdx.value = target
    currentReadingChunk.value = chunk
    void landTextSurface(chunk, token)
  })
})

// The conversion lands after the switch into Reflow already ran: take the
// reader to the page it was on now that the pages can be located.
watch(() => pdfReflowEpub.value, (reflow) => {
  if (!reflow || !usePdfReflowView.value) return
  const page = Math.max(1, Number(reflowPageInView.value) || Number(currentPdfPage.value) || Number(book.value?.readingPdfPage) || 1)
  const token = ++_modeSwitchToken
  _scrollRestoringPosition = true
  nextTick(() => {
    const chunk = reflowChunkForPage(page)
    currentChapterIdx.value = reflowSectionForChunk(chunk)
    currentReadingChunk.value = chunk
    reflowPageInView.value = page
    void landTextSurface(chunk, token)
  })
})

// Only the canvas viewer counts as "renderable" — in reflow the PDF is read
// through the EPUB surfaces instead, so every `isPdfRenderable` branch (page
// scrolling, page-based progress, the page counter) correctly stands down.
const isPdfRenderable = computed(() => (
  isPdfBook.value && !!pdfSource.value && !usePdfReflowView.value
))

// The reading pipeline's real question is not "is this file a PDF" but "is this
// being read as flowing text". A reflowed PDF answers yes, so it takes the EPUB
// path for chapters, chunking, narration, highlights and position — one code
// path, not a parallel PDF-shaped copy of it.
const readsAsEpub = computed(() => !isPdfBook.value || usePdfReflowView.value)
const playbackSource = computed(() => usePdfReflowView.value ? 'pdf-reflow' : bookFormat.value)
const narrationCompatible = computed(() => !ttsChunkSource.value || ttsChunkSource.value === playbackSource.value)

function hasCoverVal() {
  const cover = book.value?.cover
  return !!(cover && !cover.startsWith('data:image/svg+xml'))
}

const hasCover = computed(() => hasCoverVal())

const currentChapterTitle = computed(() => {
  const ch = chapterList.value[currentChapterIdx.value]
  return ch ? ch.title : ''
})

// Position among real TOC chapters (sections are page-level file splits,
// so "section 214 / 369" would misrepresent the chapter count).
const tocPosition = computed(() => {
  if (!readsAsEpub.value) return null
  const entries = displayTocItems.value
  if (!entries.length) return null
  const pos = Math.max(0, activeTocPosition.value)
  return { number: pos + 1, total: entries.length, title: entries[pos].title }
})

const epubStyle = computed(() => {
  if (!rawContent.value || !readsAsEpub.value) return ''
  const match = rawContent.value.match(/<style[^>]*>([\s\S]*?)<\/style>/i)
  return match?.[1] ?? ''
})

// Publisher EPUB CSS belongs only to the tablet's wide reading surface. Phone
// and tablet portrait are distinct architectures but intentionally share the
// compact presentation rules.
// Every device now uses the compact reading surface. On landscape tablets this
// deliberately preserves the better portrait reader instead of switching to
// the old desktop-style canvas.
const isMobileViewport = computed(() => true)

// Which reading surface is live. The page needs this (not just ReaderMobile) so
// it can hand the reading position across when the two are swapped.
const { prefs: mobileReaderPrefs } = useMobileReaderPrefs()
const usePagedReader = computed(() => (
  isMobileViewport.value && readsAsEpub.value && mobileReaderPrefs.value.readingMode === 'page'
))

useHead(() => ({
  style: epubStyle.value && !isMobileViewport.value
    ? [{ key: 'epub-book-styles', innerHTML: epubStyle.value }]
    : [],
}))

const extractTitle = extractSectionTitle

function parseChapters(content) {
  if (!content || !readsAsEpub.value) return []

  const html = content
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/^\s*<div[^>]+class=["'][^"']*epub-content[^"']*["'][^>]*>\s*/i, '')
    .replace(/\s*<\/div>\s*$/, '')

  return html
    .split(/<hr[^>]*chapter-break[^>]*\/?>/i)
    .map(part => part.trim())
    .filter(isRenderableSection)
    .map((html, i) => ({ title: extractTitle(html, i), html }))
}

const chapterList = computed(() => {
  // Reflowed PDFs arrive already shaped like chapters — one section per page —
  // so they flow into the EPUB pipeline without a second representation.
  if (usePdfReflowView.value) return pdfReflow.value?.sections ?? []

  const chapters = parseChapters(rawContent.value)
  if (!chapters.length) return []

  return chapters.map((ch, i) => ({
    ...ch,
    title: tocTitles.value[i] ?? ch.title,
  }))
})

// Scroll mode paints the chapters around the reading position first, so the
// book opens on the right page in one short frame, then mounts every other
// chapter in ONE step right after that first paint. Mounting a whole novel
// before the first paint was a ~350 ms wait at open; mounting it chapter by
// chapter over many frames was worse (each insertion re-lays-out the whole very
// tall document). Everything is mounted within moments of opening — never "on
// approach" during a fling, which is what used to leave blank gaps — and
// browser scroll anchoring keeps the visible text still as chapters above it
// arrive.
const mountedSections = ref([])
const mobileChapterList = computed(() => {
  const mounted = mountedSections.value
  return chapterList.value.map((chapter, index) => (
    mounted[index] === false ? { ...chapter, html: null } : chapter
  ))
})
let _progressiveMountToken = 0
const _cancelIdleSectionMounting = () => { _progressiveMountToken += 1 }

// Scroll-mode restore target, held until the reader touches the screen. Every
// event that moves text around after open — the first render, the webfont
// arriving, the remaining chapters mounting above — re-places the view on it
// synchronously, before the browser paints, so the reader never sees the text
// jump or a blank stretch while the book settles.
let _pendingScrollTarget = null

function _placeScrollTarget() {
  const target = _pendingScrollTarget
  if (!target || readerDisposed || usePagedReader.value || !readsAsEpub.value) return false
  const section = sectionForChunk(target.chunk)
  if (mountedSections.value[section] === false) mountSection(section)
  _mapOneSection(section)
  const el = _readerDom().chunkEls[target.chunk]
  if (!el?.isConnected) return false
  const rect = el.getBoundingClientRect()
  // Same reading line (80 px) the position tracker saves against. A character
  // offset (from a view switch) puts that exact line there.
  // Measured across every fragment of the sentence: the stored element is its
  // LAST paragraph piece, whose top is not where the sentence starts.
  const charTop = target.charOffset > 0 || !Number(target.fraction) ? charTopAt(el, Number(target.charOffset) || 0) : null
  const top = charTop !== null
    ? window.scrollY + charTop - 80
    : window.scrollY + rect.top - 80 + rect.height * (Number(target.fraction) || 0)
  _scrollRestoringPosition = true
  window.scrollTo({ top: Math.max(0, top), behavior: 'instant' })
  target.placedY = window.scrollY
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (_pendingScrollTarget === target) _scrollRestoringPosition = false
  }))
  return true
}

function _setScrollTarget(chunk, fraction = 0, charOffset = 0) {
  if (usePagedReader.value || !readsAsEpub.value || !Number.isFinite(chunk) || chunk < 0) return
  _pendingScrollTarget = { chunk, fraction, charOffset }
  nextTick(_placeScrollTarget)
  document.fonts?.ready?.then(() => nextTick(_placeScrollTarget))
}

function _releaseScrollTarget() {
  if (!_pendingScrollTarget) return
  _pendingScrollTarget = null
  _scrollRestoringPosition = false
}

function _mountRemainingSections() {
  const token = ++_progressiveMountToken
  // After the first paint: rAF fires before it, the timeout after it.
  requestAnimationFrame(() => setTimeout(() => {
    if (token !== _progressiveMountToken || readerDisposed) return
    if (!mountedSections.value.some(mounted => mounted === false)) return
    // If the reader is already scrolling on their own, keep whatever is under
    // the reading line exactly where it is as chapters above it arrive.
    const anchorEl = _pendingScrollTarget ? null
      : document.elementFromPoint(Math.round(window.innerWidth / 2), 80)?.closest?.('[data-tts-chunk], [id^="ch-"]')
    const anchorTop = anchorEl?.getBoundingClientRect().top
    mountedSections.value = new Array(chapterList.value.length).fill(true)
    nextTick(() => {
      if (token !== _progressiveMountToken) return
      if (!_placeScrollTarget() && anchorEl?.isConnected && Number.isFinite(anchorTop)) {
        const delta = anchorEl.getBoundingClientRect().top - anchorTop
        if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: 'instant' })
      }
      // Wrap the newly mounted chapters' sentences; the time-sliced chunk map
      // picks up any it has already passed.
      _buildChunkMap()
    })
  }, 0))
}

// The chunk this book should open at. Narration wins while it is playing;
// otherwise it is the saved reading position, which both surfaces write.
// Where a PDF page begins in the reflowed text: exact for the converted EPUB
// (page marks), per section for the text-only fallback.
function reflowStartChunk(page) {
  if (pdfReflowEpub.value) return reflowChunkForPage(page)
  const section = chapterList.value.findIndex(section => section.page >= page)
  return sectionStartChunk(Math.max(0, section))
}

function initialReadingChunk() {
  if (openToChunk >= 0) return openToChunk
  if (openToPdfPage && usePdfReflowView.value) return reflowStartChunk(openToPdfPage)
  if (narrationCompatible.value && ttsBook.value?.id === book.value?.id && ttsStatus.value === 'playing') {
    return Math.max(0, Number(ttsChunkIdx.value) || 0)
  }
  if (isPdfBook.value && book.value?.readingPdfView !== mobileReaderPrefs.value.pdfViewMode) {
    const page = book.value?.readingPdfPage || Math.round((Number(book.value?.progress) || 0) / 100 * Math.max(0, totalPages.value - 1)) + 1
    if (usePdfReflowView.value) return reflowStartChunk(page)
    return firstChunkForPage(pdfManifest.value, page)?.id || 0
  }
  if (validReadingLocation(resumeLocation.value)) {
    return resolveTextAnchor(locationIndex.value, resumeLocation.value.text, resumeLocation.value.chunk).chunk
  }
  return resolveStartChunk(book.value, allReadableChunks.value.length)
}

function initializeSectionMounting() {
  const total = chapterList.value.length
  // Paged mode and PDFs never render this list; mount everything (no cost).
  if (!total || usePagedReader.value || !readsAsEpub.value) {
    _cancelIdleSectionMounting()
    mountedSections.value = new Array(total).fill(true)
    return
  }
  const center = Math.max(0, Math.min(total - 1, currentChapterIdx.value))
  const mounted = new Array(total).fill(false)
  for (const index of [center - 1, center, center + 1]) {
    if (index >= 0 && index < total) mounted[index] = true
  }
  mountedSections.value = mounted
  _mountRemainingSections()
}

// Decide where the book opens in the SAME tick its content arrives, before the
// reading surface mounts. The paged surface mounts as soon as it has sections;
// if it saw no start chunk it rendered page one, and its first geometry
// re-layout then captured "page one" and raced the later restore jump — the
// loser of that race was the saved position, which the next save overwrote.
// That race only lost when content was already prewarmed (opening from the book
// page), which is why tracking "worked for some books" and not others.
function primeReadingTarget() {
  if (!readsAsEpub.value || !chapterList.value.length || currentReadingChunk.value >= 0) return
  const hasSavedPosition = !!resumeLocation.value || Number(book.value?.readingChunk) >= 0
    || Number(book.value?.progress) > 0 || openToChunk >= 0
  if (!hasSavedPosition && !isCurrentBookNarrating.value) return
  const target = initialReadingChunk()
  if (!Number.isFinite(target) || target < 0) return
  currentChapterIdx.value = sectionForChunk(target)
  currentReadingChunk.value = target
}

function mountSection(index) {
  mountedSections.value[index] = true
}

const pdfTocItems = computed(() => {
  if (readsAsEpub.value) return []
  if (tocItems.value?.length) return tocItems.value
  // Older imports may have been marked "TOC checked" before chapter inference
  // existed. Their stored manifest already contains the complete page text.
  const pages = (pdfManifest.value?.pages || []).map(page => {
    const lines = []
    let line = ''
    let previousY = null
    for (const item of page.items || []) {
      const y = Number(item.transform?.[5])
      if (line && Number.isFinite(y) && previousY !== null && Math.abs(y - previousY) > 3) {
        lines.push(line)
        line = ''
      }
      line += `${line ? ' ' : ''}${item.str || ''}`
      if (Number.isFinite(y)) previousY = y
      if (item.hasEOL) { lines.push(line); line = '' }
    }
    if (line) lines.push(line)
    return { page: page.page, lines }
  })
  return inferPdfChapterToc(pages)
})

const displayTocItems = computed(() => {
  if (!readsAsEpub.value) {
    return (pdfTocItems.value || [])
      .filter(item => item?.title && item?.page)
      .map(item => ({
        ...item,
        title: formatPdfTocTitle(item.title, item.page),
        type: 'pdf',
      }))
  }

  // With the book's own TOC, a section it leaves untitled is not an entry —
  // the same rule as the book page's chapter list (chaptersFromHtml).
  const hasToc = (tocTitles.value || []).some(title => String(title || '').trim())
  const sectionItems = chapterList.value
    .map((chapter, index) => ({ title: hasToc ? (tocTitles.value[index] || '') : chapter.title, index, chunk: sectionStartChunk(index), level: 0, type: 'chapter' }))
    .filter(item => item.title && item.title.trim())
    .filter(item => !/^Page \d+$/i.test(item.title))
  // Chapters whose titles are only paragraphs inside one long section (the
  // same detection as the book page's chapter list). They point at a sentence.
  const taken = new Set(sectionItems.map(item => item.chunk))
  const innerItems = innerTocEntries.value
    .filter(entry => !taken.has(entry.startChunk))
    .map(entry => ({ title: entry.title, index: sectionForChunk(entry.startChunk), chunk: entry.startChunk, level: 0, type: 'chapter', inner: true, charOffset: entry.charOffset || 0 }))
  if (!innerItems.length) return sectionItems
  return [...sectionItems, ...innerItems].sort((a, b) => a.chunk - b.chunk || (a.inner ? 1 : 0) - (b.inner ? 1 : 0))
})

// Detected once per book content, after the book is on screen: a whole novel
// in one section takes a few hundred ms on a phone, which must not delay the
// open. Until then the TOC shows the book's own entries.
const innerTocEntries = ref([])
let _innerTocTimer = null
watch([rawContent, tocTitles, usePdfReflowView], () => {
  if (_innerTocTimer) clearTimeout(_innerTocTimer)
  innerTocEntries.value = []
  if (!import.meta.client || !readsAsEpub.value || usePdfReflowView.value || !rawContent.value) return
  _innerTocTimer = setTimeout(() => {
    _innerTocTimer = null
    if (readerDisposed) return
    innerTocEntries.value = detectInnerTocEntries()
  }, 1200)
})
onUnmounted(() => { if (_innerTocTimer) clearTimeout(_innerTocTimer) })

function detectInnerTocEntries() {
  if (!readsAsEpub.value || usePdfReflowView.value || !rawContent.value) return []
  const parts = splitContentSections(rawContent.value)
  const { chunks, sectionCounts } = readableChunkData.value
  if (parts.length !== sectionCounts.length) return []
  const sectionChunks = []
  const sectionStarts = []
  let offset = 0
  for (const count of sectionCounts) {
    sectionStarts.push(offset)
    sectionChunks.push(chunks.slice(offset, offset + count))
    offset += count
  }
  try {
    return innerChapterEntries(parts, { tocTitles: tocTitles.value, sectionChunks, sectionStarts })
  } catch (error) {
    console.warn('[Reader] Chapter detection failed:', error)
    return []
  }
}

// The TOC entry being read: the last one starting at or before the sentence on
// screen. Entries inside a section need the sentence, not just the section.
const activeTocPosition = computed(() => {
  const entries = displayTocItems.value
  if (!readsAsEpub.value || !entries.length) return -1
  let chunk = currentReadingChunk.value >= 0 ? currentReadingChunk.value : sectionStartChunk(currentChapterIdx.value)
  // In page mode the whole page is "being read": a title lower on it counts.
  if (usePagedReader.value && pageLastChunk.value > chunk) chunk = pageLastChunk.value
  let active = -1
  for (let i = 0; i < entries.length; i += 1) {
    if (entries[i].chunk <= chunk) active = i
    else break
  }
  return active
})

const tocItemsForView = computed(() => {
  const active = activeTocPosition.value
  return displayTocItems.value.map((item, i) => (item.type === 'pdf' ? item : { ...item, active: i === active }))
})

const tocEmptyMessage = computed(() => {
  if (!readsAsEpub.value && !isPdfRenderable.value) {
    return 'Re-upload this PDF to load its table of contents.'
  }

  return 'This document has no table of contents.'
})

// True while the Listen screen covers the reading surface (onReaderModeChange).
const listenScreenOpen = ref(false)

// The section highlight can be turned off in Preferences. Gating it here
// disables both the EPUB sentence band and the PDF chunk overlay at once.
const highlightEnabled = computed(() => settings.value.readerHighlight !== false)

const currentNarrationChunkIndex = computed(() => {
  if (!narrationCompatible.value || ttsBook.value?.id !== book.value?.id || ttsStatus.value === 'idle') return -1
  return ttsPlayingChunkIdx.value
})

const activeTtsChunkIndex = computed(() => (
  highlightEnabled.value ? currentNarrationChunkIndex.value : -1
))

// On-device narrators (Charles, Nicole) report no word timings, so the word is
// estimated from the narration clock, as on the Listen screen.
const { estimatedWordIndex } = useNarratorActivity({
  clock: () => ttsPlaybackClock?.() ?? null,
  playing: computed(() => activeTtsChunkIndex.value >= 0 && ttsStatus.value === 'playing'
    && isLocalTtsVoice(ttsVoiceId.value) && !listenScreenOpen.value),
  text: computed(() => ttsPlayingChunkText.value || ''),
  boundaries: ttsBoundaries,
  speed: ttsSpeed,
  target: ref(null),
})
const estimatedWordRange = computed(() => {
  if (estimatedWordIndex.value < 0 || ttsBoundaries.value?.length) return null
  const word = [...String(ttsPlayingChunkText.value || '').matchAll(/\S+/g)][estimatedWordIndex.value]
  return word ? { start: word.index, end: word.index + word[0].length } : null
})

const activeWordRange = computed(() => {
  if (activeTtsChunkIndex.value < 0) return null
  if (estimatedWordRange.value) return estimatedWordRange.value
  const boundary = ttsBoundaries.value?.[ttsWordIdx.value]
  if (!boundary || typeof boundary.charIndex !== 'number' || boundary.charIndex < 0) return null
  const end = boundary.charIndex + (boundary.word?.length || 0)
  if (end <= boundary.charIndex) return null
  return { start: boundary.charIndex, end }
})

const isCurrentBookNarrating = computed(() => (
  narrationCompatible.value && ttsBook.value?.id === book.value?.id && ttsStatus.value !== 'idle'
))

// Canonical chunk data: the flat chunk list (TTS playback order) plus the
// per-section chunk counts. Built section-by-section so indices line up with
// the reader's `ch-N` sections, the highlight spans, and the chapter splits.
const readableChunkData = computed(() => {
  if (!usePdfReflowView.value) return buildReadableChunks(rawContent.value || '')
  return buildReadableSectionChunks(chapterList.value)
})
const epubSectionCounts = computed(() => readableChunkData.value.sectionCounts)
const allReadableChunks = computed(() => (
  !readsAsEpub.value
    ? (pdfManifest.value?.chunks || []).map(chunk => chunk.text)
    : readableChunkData.value.chunks
))

// The active entry is decided by activeTocPosition (chapters usually span many
// sections, and a chapter found inside a section starts mid-section).
function isTocItemActive(item) {
  if (item.type === 'pdf') return currentPdfPage.value === item.page
  return item.active === true
}

function goToTocItem(item) {
  if (item.type === 'pdf') {
    pdfViewerRef.value?.scrollToPage(item.page)
  } else if (item.inner && Number.isFinite(item.chunk)) {
    // A chapter that starts inside a section: land on its opening sentence.
    currentChapterIdx.value = item.index
    currentReadingChunk.value = item.chunk
    if (usePagedReader.value) void mobileReaderRefs.pagedRef?.value?.goToChunk?.(item.chunk, { chunk: item.chunk, charOffset: item.charOffset || 0 })
    else void scrollToChunk(item.chunk).then(() => _setScrollTarget(item.chunk, 0, item.charOffset || 0))
  } else {
    // Set the index directly — the mobile paged reader navigates from this
    // prop; scroll readers additionally scroll the section into view.
    currentChapterIdx.value = item.index
    mountSection(item.index)
    scrollToChapter(item.index)
  }
  tocOpen.value = false
}

// Mobile paged reader position (section + page) — keep the chapter index and
// saved progress in step without any scroll observation.
function handleMobilePosition(position) {
  if (!positionTrackingReady.value) return
  const section = Number(position?.section)
  if (!Number.isFinite(section)) return
  if (section !== currentChapterIdx.value) currentChapterIdx.value = section
  const pageInSection = Number(position?.pageInSection)
  if (Number.isInteger(pageInSection) && pageInSection >= 0 && book.value) {
    recordBookActivity(book.value.id, { page: `${section}:${pageInSection}` })
  }

  // The page's own chunk, so a page turn inside one chapter is a real position
  // change — that is what scroll mode reads back when the modes are swapped.
  const chunk = Number(position?.chunk)
  if (Number.isFinite(chunk) && chunk >= 0 && chunk !== currentReadingChunk.value) {
    currentReadingChunk.value = chunk
  }
  const last = Number(position?.lastChunk)
  pageLastChunk.value = Number.isFinite(last) ? last : -1
  queueProgressSave()
}

// Page Sync commits the located page as the shared reading position. The
// existing progress watcher then persists it for both Listen and Read.
async function handlePageSync({ page, chunk }) {
  if (isPdfRenderable.value) {
    currentPdfPage.value = page
    pdfViewerRef.value?.scrollToPage?.(page, 'instant')
  } else {
    const target = Number(chunk)
    if (!Number.isFinite(target) || target < 0) return
    if (pagedRef.value?.goToChunk) await pagedRef.value.goToChunk(target)
    else {
      currentChapterIdx.value = sectionForChunk(target)
      await scrollToChunk(target)
    }
    currentReadingChunk.value = target
  }
  await flushPendingSave()
}
// Mobile Listen stepper (scroll mode) jumping to the section that owns a page.
function goToSectionFromMobile(index) {
  if (!chapterList.value.length) return
  const target = Math.max(0, Math.min(chapterList.value.length - 1, Number(index) || 0))
  currentChapterIdx.value = target
  mountSection(target)
  scrollToChapter(target)
}

function goToAdjacentChapter(delta) {
  if (isPdfRenderable.value) {
    const targetPage = Math.max(1, Math.min(totalPages.value || book.value?.pages || 1, currentPdfPage.value + delta))
    pdfViewerRef.value?.scrollToPage?.(targetPage)
    currentPdfPage.value = targetPage
    return
  }

  if (!chapterList.value.length) return
  const target = Math.max(0, Math.min(chapterList.value.length - 1, currentChapterIdx.value + delta))
  // Set the index directly so chapter stepping works even when the scroll
  // can't be observed (the mobile Listen layer covers the reading content).
  currentChapterIdx.value = target
  mountSection(target)
  scrollToChapter(target)
}

function scrollToChapter(index) {
  _releaseScrollTarget()
  const el = document.getElementById(`ch-${index}`)
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

// First flat chunk index of section `sectionIndex`, from the per-section counts.
function sectionStartChunk(sectionIndex) {
  const counts = epubSectionCounts.value
  let offset = 0
  for (let i = 0; i < sectionIndex && i < counts.length; i += 1) offset += counts[i] || 0
  return offset
}

// Which section (ch-N) a flat chunk index falls in.
function sectionForChunk(chunkIndex) {
  const counts = epubSectionCounts.value
  const target = Math.max(0, Number(chunkIndex) || 0)
  let offset = 0
  for (let index = 0; index < counts.length; index += 1) {
    const count = Math.max(0, Number(counts[index]) || 0)
    if (target < offset + count) return index
    offset += count
  }
  return Math.max(0, counts.length - 1)
}

function chunkIndexForCurrentPosition() {
  const chunks = allReadableChunks.value
  if (!chunks.length) return 0

  if (!readsAsEpub.value) {
    return firstChunkForPage(pdfManifest.value, currentPdfPage.value)?.id ?? 0
  }

  // Preferred: the highlight span nearest the top of the viewport is the exact
  // sentence on screen, so "read from here" begins at the visible page — not a
  // proportional estimate that drifts toward where narration last was.
  const anchorY = 80
  // Only the section under the anchor line can hold the answer, so map that one
  // rather than forcing the whole book's map to exist first.
  let anchorSection = -1
  if (import.meta.client) anchorSection = sectionAtReadingLine(anchorY)
  if (Number.isFinite(anchorSection) && anchorSection >= 0) _mapOneSection(anchorSection)
  else anchorSection = NaN
  // Scope the search to just the visible section's chunk range. Iterating the
  // full _chunkEls array from 0 caused off-screen chapters above the viewport
  // (negative getBoundingClientRect().top) to satisfy the `<= anchorY` check,
  // returning a chunk from Chapter 0 and wiping the user's progress.
  const chunkEls = _readerDom().chunkEls
  if (import.meta.client && chunkEls.length && Number.isFinite(anchorSection)) {
    const counts = epubSectionCounts.value
    const rangeStart = sectionStartChunk(anchorSection)
    const rangeEnd = rangeStart + (counts[anchorSection] || 0)
    let best = -1
    let firstConnected = -1
    for (let i = rangeStart; i < rangeEnd && i < chunkEls.length; i += 1) {
      const el = chunkEls[i]
      if (!el?.isConnected) continue
      if (firstConnected === -1) firstConnected = i
      const top = el.getBoundingClientRect().top
      if (top <= anchorY + 4) best = i
      else break
    }
    if (best !== -1) return best
    if (firstConnected !== -1) return firstConnected
  }

  // Nothing measurable under the line: keep the sentence already known rather
  // than snapping to the top of the chapter (that snap, saved, is what sent
  // readers back to a chapter's start).
  if (currentReadingChunk.value >= 0) return currentReadingChunk.value
  const chapterIndex = Math.max(0, Math.min(currentChapterIdx.value, chapterList.value.length - 1))
  return Math.max(0, Math.min(chunks.length - 1, sectionStartChunk(chapterIndex)))
}

// The chapter section under the reading line, looking THROUGH whatever is
// layered on top (the reader's top bar, a sheet, a toast). A hit-test that
// stopped at the overlay found no section, and the position fell back to the
// start of the chapter.
function sectionAtReadingLine(y) {
  const x = Math.round(window.innerWidth / 2)
  for (const el of document.elementsFromPoint?.(x, y) || [document.elementFromPoint(x, y)]) {
    const index = Number(el?.closest?.('[id^="ch-"]')?.id?.slice(3))
    if (Number.isFinite(index)) return index
  }
  return -1
}

function requestReadCurrentPosition() {
  if (!book.value || !allReadableChunks.value.length) return
  const visiblePdfPage = isPdfRenderable.value
    ? pdfViewerRef.value?.getVisiblePage?.()
    : null
  const targetPage = visiblePdfPage || currentPdfPage.value
  const targetPdfChunk = !readsAsEpub.value
    ? firstChunkForPage(pdfManifest.value, targetPage)
    : null
  const targetChunkId = !readsAsEpub.value
    ? targetPdfChunk?.id
    : chunkIndexForCurrentPosition()
  if (targetChunkId === null || targetChunkId === undefined) return

  pendingReadFromHereWasPlaying.value = ttsStatus.value === 'playing'
  if (ttsStatus.value === 'playing') pauseTTS()
  pendingReadFromHerePage.value = targetPdfChunk?.page || targetPage
  pendingReadFromHereChunk.value = targetChunkId
  confirmReadFromHereOpen.value = true

  const targetText = allReadableChunks.value[targetChunkId]
  if (targetText) prewarmText(targetText)
}

// Charles and Nicole: start synthesizing from where the Listen button would
// start, while the reader is still looking at the Listen screen.
function prebufferNarrationHere() {
  if (!book.value || !allReadableChunks.value.length || ttsStatus.value !== 'idle') return
  const index = !readsAsEpub.value
    ? firstChunkForPage(pdfManifest.value, pdfViewerRef.value?.getVisiblePage?.() || currentPdfPage.value)?.id
    : (currentReadingChunk.value >= 0 ? currentReadingChunk.value : chunkIndexForCurrentPosition())
  if (index === null || index === undefined) return
  void prebufferNarration({ chunks: allReadableChunks.value, index })
}

async function playFromCurrentPosition() {
  if (!book.value || !allReadableChunks.value.length) return

  if (ttsBook.value?.id === book.value.id && ttsStatus.value === 'paused') {
    resumeTTS()
    return
  }

  if (ttsBook.value?.id === book.value.id && ttsStatus.value === 'playing') {
    pauseTTS()
    return
  }

  const visiblePdfPage = isPdfRenderable.value
    ? pdfViewerRef.value?.getVisiblePage?.()
    : null
  const targetPage = visiblePdfPage || currentPdfPage.value
  const targetPdfChunk = !readsAsEpub.value
    ? firstChunkForPage(pdfManifest.value, targetPage)
    : null
  const targetChunkId = !readsAsEpub.value
    ? targetPdfChunk?.id
    : chunkIndexForCurrentPosition()
  if (targetChunkId === null || targetChunkId === undefined) return

  pendingReadFromHereWasPlaying.value = false
  pendingReadFromHerePage.value = targetPdfChunk?.page || targetPage
  pendingReadFromHereChunk.value = targetChunkId

  const targetText = allReadableChunks.value[targetChunkId]
  if (targetText) prewarmText(targetText)

  await confirmReadFromHere()
}

function cancelReadFromHere() {
  confirmReadFromHereOpen.value = false
  // Resume if TTS was playing when the user opened the modal
  if (pendingReadFromHereWasPlaying.value && ttsBook.value?.id === book.value?.id) {
    resumeTTS()
  }
  pendingReadFromHereWasPlaying.value = false
}

async function confirmReadFromHere() {
  if (!book.value || !allReadableChunks.value.length) return
  confirmReadFromHereOpen.value = false
  pendingReadFromHereWasPlaying.value = false
  const targetPage = pendingReadFromHerePage.value

  // Move the reading marker back to the page being read from, so saved
  // progress reflects the new (earlier) position rather than where narration
  // previously was.
  if (!readsAsEpub.value) {
    currentPdfPage.value = targetPage
  } else {
    currentChapterIdx.value = sectionForChunk(pendingReadFromHereChunk.value)
  }

  await playTTS(book.value, {
    startChunkIdx: pendingReadFromHereChunk.value,
    ignoreSavedSession: true,
    chunks: allReadableChunks.value,
    sectionCounts: readsAsEpub.value ? epubSectionCounts.value : [],
    chunkSource: playbackSource.value,
  })
  if (isPdfRenderable.value) {
    currentPdfPage.value = targetPage
    await nextTick()
    pdfViewerRef.value?.scrollToPage(targetPage, 'instant', 'start')
  }
  await saveReadingProgress(!readsAsEpub.value ? { pdfPage: targetPage } : undefined)
}

// Locate the sentence under a touch point for the mobile long-press menu.
// Builds the chunk map on demand (it's deferred to idle after load).
function resolveChunkAtPoint(x, y) {
  if (!import.meta.client || !allReadableChunks.value.length) return -1

  // PDF: resolve the page under the finger → that page's first readable chunk.
  if (!readsAsEpub.value) {
    const pageEl = document.elementFromPoint(x, y)?.closest?.('[data-page]')
    const page = Number(pageEl?.dataset?.page)
    if (Number.isNaN(page)) return -1
    const chunk = firstChunkForPage(pdfManifest.value, page)
    return chunk?.id ?? -1
  }

  if (!_readerDom().chunkEls.length) _buildChunkMap()

  const spanAtPoint = () => {
    const range = document.caretRangeFromPoint?.(x, y)
    let node = range?.startContainer ?? document.elementFromPoint(x, y)
    if (node?.nodeType === Node.TEXT_NODE) node = node.parentElement
    return { node, span: node?.closest?.('[data-tts-chunk]') }
  }

  let { node, span } = spanAtPoint()
  if (!span && node?.closest?.('[id^="ch-"]')) {
    // The touched section mounted after the last map build — rebuild and retry.
    _buildChunkMap()
    ;({ node, span } = spanAtPoint())
  }
  if (span) {
    const chunkIdx = Number(span.dataset.ttsChunk)
    if (!Number.isNaN(chunkIdx)) return chunkIdx
  }

  const section = node?.closest?.('[id^="ch-"]')
  const sectionIdx = Number(section?.id?.slice(3))
  if (!Number.isNaN(sectionIdx)) {
    return Math.min(allReadableChunks.value.length - 1, sectionStartChunk(sectionIdx))
  }
  return -1
}

function prewarmChunkAudio(chunkIdx) {
  const text = allReadableChunks.value[chunkIdx]
  if (text) prewarmText(text)
}

// Start narration at an exact chunk (mobile long-press "Read from here").
async function playFromChunk(chunkIdx) {
  if (!book.value || !allReadableChunks.value.length) return
  const target = Math.max(0, Math.min(allReadableChunks.value.length - 1, Number(chunkIdx) || 0))

  pendingReadFromHereWasPlaying.value = false
  // For a PDF, resolve the page that owns the pressed chunk so playback and the
  // saved reading marker land on the long-pressed page.
  pendingReadFromHerePage.value = !readsAsEpub.value
    ? (pageForChunk(pdfManifest.value, target) || currentPdfPage.value)
    : currentPdfPage.value
  pendingReadFromHereChunk.value = target
  await confirmReadFromHere()
}

async function jumpToNarration() {
  if (!isCurrentBookNarrating.value) return
  const target = currentNarrationChunkIndex.value
  if (target < 0) return
  if (isPdfRenderable.value) {
    pdfViewerRef.value?.scrollToChunk?.(target)
    return
  }
  await scrollToChunk(target)
  _highlightChunk(target, { forceScroll: true })
}

function observeChapters() {
  if (_observer) _observer.disconnect()
  if (!readsAsEpub.value) return

  // Track the latest ratio of EVERY section, not just the entries in one
  // callback batch — a batch only contains sections whose ratio crossed a
  // threshold, so picking the best entry could crown a barely-visible
  // neighbour while the truly dominant section (unchanged, ratio 1) was absent.
  const ratios = new Map()

  _observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const index = Number(entry.target.id?.slice(3))
      if (Number.isNaN(index)) continue
      ratios.set(index, entry.isIntersecting ? entry.intersectionRatio : 0)
    }

    let best = -1
    let bestRatio = 0
    for (const [index, ratio] of ratios) {
      if (ratio > bestRatio || (ratio === bestRatio && ratio > 0 && index < best)) {
        best = index
        bestRatio = ratio
      }
    }

    if (best >= 0 && bestRatio > 0) currentChapterIdx.value = best
  }, { threshold: [0.1, 0.3, 0.5, 0.7] })

  chapterList.value.forEach((_, i) => {
    const el = document.getElementById(`ch-${i}`)
    if (el) _observer.observe(el)
  })
}

const zoomIn = async () => {
  if (zoomLevel.value >= MAX_ZOOM) return
  zoomLevel.value = Math.round((zoomLevel.value + 0.1) * 10) / 10
  updateSettings({ readerZoom: zoomLevel.value })
  await nextTick()
  updateBookEdge()
}

const zoomOut = async () => {
  if (zoomLevel.value <= MIN_ZOOM) return
  zoomLevel.value = Math.round((zoomLevel.value - 0.1) * 10) / 10
  updateSettings({ readerZoom: zoomLevel.value })
  await nextTick()
  updateBookEdge()
}

const toggleTheme = () => {
  readerTheme.value = readerTheme.value === 'light' ? 'dark' : 'light'
  updateSettings({ readerTheme: readerTheme.value })
}

function onKeydown(event) {
  if (event.target.tagName === 'INPUT' || event.target.tagName === 'TEXTAREA') return
  if (event.key === 'Escape') {
    if (confirmReadFromHereOpen.value) {
      cancelReadFromHere()
      return
    }
    tocOpen.value = false
  }
}

// Memoized: the template calls this for EVERY mounted section on EVERY
// re-render, and each progressive section mount re-renders the list — without
// the cache that re-parsed the entire mounted book through the sanitizer's
// DOM round-trip on every single mount (the mid-scroll freeze on mobile).
let _sanitizeCache = new Map()

function sanitizeHtml(html) {
  let clean = _sanitizeCache.get(html)
  if (clean === undefined) {
    clean = sanitizeBookHtml(html)
    _sanitizeCache.set(html, clean)
  }
  return clean
}

let _observer = null
const _mobileReaderDom = createMobileReaderDomState()
const _readerDom = () => _mobileReaderDom
let _ttsWordHighlight = null

function clearHtmlHighlight() {
  const state = _readerDom()
  if (state.activeEl) {
    // A sentence crossing blocks is several spans; all were painted.
    for (const el of state.activeEls || [state.activeEl]) el.classList.remove('tts-active')
    state.activeEl = null
    state.activeEls = null
  }
}

let _chunkMapIdleId = null
let _chunkMapTimerId = null

function _cancelScheduledChunkMapBuild() {
  if (_chunkMapIdleId !== null && typeof cancelIdleCallback === 'function') {
    cancelIdleCallback(_chunkMapIdleId)
  }
  if (_chunkMapTimerId !== null) clearTimeout(_chunkMapTimerId)
  _chunkMapIdleId = null
  _chunkMapTimerId = null
}

// Wrapping every sentence of the whole book in highlight spans walks the
// entire DOM — doing it synchronously blocked first paint on mobile. Defer it
// to idle time; anything that needs the map earlier builds it on demand.
function _scheduleChunkMapBuild() {
  if (!import.meta.client) return
  _cancelScheduledChunkMapBuild()
  if (typeof requestIdleCallback === 'function') {
    _chunkMapIdleId = requestIdleCallback(() => {
      _chunkMapIdleId = null
      _buildChunkMap()
    }, { timeout: 2000 })
  } else {
    _chunkMapTimerId = setTimeout(() => {
      _chunkMapTimerId = null
      _buildChunkMap()
    }, 300)
  }
}

// Wrapping every sentence of the book walks a character-level index over the
// whole document and allocates an object PER CHARACTER — millions of them for a
// real novel. As one synchronous sweep that is a multi-second freeze, so the
// pre-warm is spread across time-boxed slices. Anything that needs a specific
// section sooner calls _mapOneSection directly instead of waiting.
const CHUNK_MAP_BUDGET_MS = 6
const CHUNK_MAP_INTERVAL_MS = 16
let _chunkMapCursor = 0

// Sections in the order they are wrapped: the one on screen first, then
// outward in both directions, so whatever the reader reaches next is ready.
let _chunkMapOrder = []
const _mappedSections = new Set()

function _buildChunkMap() {
  _cancelScheduledChunkMapBuild()
  const container = chaptersContainerRef.value
  if (!container || !rawContent.value || !readsAsEpub.value) return

  clearHtmlHighlight()
  const state = _readerDom()
  state.chunkEls = []
  state.activeWordMap = null
  state.activeWordMapIdx = -1
  _mappedSections.clear()
  const total = readableChunkData.value.sectionCounts.length
  const start = Math.max(0, Math.min(total - 1, currentChapterIdx.value))
  _chunkMapOrder = [start]
  for (let step = 1; _chunkMapOrder.length < total; step += 1) {
    if (start + step < total) _chunkMapOrder.push(start + step)
    if (start - step >= 0) _chunkMapOrder.push(start - step)
  }
  _chunkMapCursor = 0
  _stepChunkMap()
}

function _stepChunkMap() {
  _chunkMapTimerId = null
  const deadline = performance.now() + CHUNK_MAP_BUDGET_MS

  // At least one section per slice (each is a few ms offscreen), then as many
  // more as fit the budget.
  do {
    if (_chunkMapCursor >= _chunkMapOrder.length) break
    _mapOneSection(_chunkMapOrder[_chunkMapCursor])
    _chunkMapCursor += 1
  } while (performance.now() < deadline)

  // Announce the slice: freshly wrapped sections are freshly anchorable, so
  // any highlight living in them can now be painted.
  chunkMapVersion.value += 1

  if (_chunkMapCursor < _chunkMapOrder.length) {
    _chunkMapTimerId = setTimeout(_stepChunkMap, CHUNK_MAP_INTERVAL_MS)
  }
}

// Wrap just one section's sentences. Sections mount progressively, so narration
// regularly reaches a chunk whose spans don't exist yet. Rebuilding the whole
// book's map to get them — unwrapping and re-wrapping every section of the
// document, synchronously — was a multi-second freeze on long books, and it
// recurred every time the reader moved into freshly mounted territory.
function _sectionElement(sectionIndex) {
  return chaptersContainerRef.value?.querySelector?.(`#ch-${sectionIndex}`) || null
}

function _mapOneSection(sectionIndex) {
  const { chunks, sectionCounts } = readableChunkData.value
  const count = sectionCounts[sectionIndex] || 0
  if (count <= 0) return

  const sectionEl = _sectionElement(sectionIndex)
  if (!sectionEl) return
  // A chapter still waiting to be mounted has no text to wrap yet.
  const article = sectionEl.querySelector('article')
  if (!article) return

  let offset = 0
  for (let s = 0; s < sectionIndex; s++) offset += sectionCounts[s] || 0

  const state = _readerDom()
  // Called on every scroll frame for the section under the anchor line: once a
  // section is mapped (and its spans are still the live ones), there is
  // nothing to do.
  if (_mappedSections.has(sectionIndex) && state.chunkEls[offset]?.isConnected) return

  // The wrapped HTML is built offscreen and swapped in with ONE assignment —
  // never sentence-by-sentence edits of the live, laid-out page (that was
  // seconds of main-thread work per chapter on a phone).
  const wrapKey = `${offset}:${count}`
  if (article.dataset.wrapKey !== wrapKey || !article.querySelector('span[data-tts-chunk]')) {
    const source = sanitizeHtml(chapterList.value[sectionIndex]?.html || '')
    article.innerHTML = wrapSectionHtml(source, chunks.slice(offset, offset + count), offset)
    article.dataset.wrapKey = wrapKey
    state.activeWordMap = null
    state.activeWordMapIdx = -1
  }
  // A sentence running across paragraphs is several spans; keep the FIRST, so
  // "where this sentence is" means where it starts (the last piece sits lower
  // and made the reading-line lookup pick the sentence before).
  const seen = new Set()
  collectChunkSpans(article, (chunkIdx, span) => {
    if (seen.has(chunkIdx)) return
    seen.add(chunkIdx)
    state.chunkEls[chunkIdx] = span
  })
  _mappedSections.add(sectionIndex)
}

function _isNearViewport(el) {
  if (!el?.isConnected) return false
  const margin = window.innerHeight * 1.5
  const rect = el.getBoundingClientRect()
  return rect.bottom > -margin && rect.top < window.innerHeight + margin
}

// Listen covers the reading surface. Following narration there — a smooth
// scroll of the whole laid-out book every sentence, a word highlight repainted
// every word — was main-thread work nobody could see, and it is what stalled
// the Listen screen's text and orb. It is caught up on the way back to Read.
function onReaderModeChange(mode) {
  const listening = mode === 'listen'
  if (listenScreenOpen.value === listening) return
  listenScreenOpen.value = listening
  if (listening || !readsAsEpub.value) return
  nextTick(() => {
    const index = activeTtsChunkIndex.value
    if (index >= 0 && !usePagedReader.value) _highlightChunk(index, { forceScroll: true, instant: true })
    _updateEpubWordHighlight()
  })
}

function _highlightChunk(index, { forceScroll = false, instant = false } = {}) {
  // Under Listen even the class change restyles the whole laid-out book.
  if (listenScreenOpen.value && !forceScroll) return
  const state = _readerDom()
  const previousEl = state.activeEl
  clearHtmlHighlight()
  if (!readsAsEpub.value || index < 0) return

  let el = state.chunkEls[index]
  if (!el) {
    // Map only the section that owns this chunk — its spans are missing
    // because the section mounted after the map was built, not because the
    // whole map is stale.
    _mapOneSection(sectionForChunk(index))
    el = state.chunkEls[index]
  }
  if (!el) return

  // Only paint the highlight band when the preference is on; still scroll so
  // "Jump to narration" works with highlighting disabled.
  if (highlightEnabled.value) {
    state.activeEls = chunkFragments(el)
    for (const fragment of state.activeEls) fragment.classList.add('tts-active')
    state.activeEl = el
  }

  // Follow narration only while the reader is near it. If the user scrolled
  // away, don't yank the viewport back — they can use "Jump to narration".
  const shouldFollow = forceScroll || !previousEl || _isNearViewport(previousEl) || _isNearViewport(el)
  if (shouldFollow) {
    _releaseScrollTarget()
    el.scrollIntoView({ behavior: instant ? 'instant' : 'smooth', block: 'center' })
  }
}

function _ensureWordHighlight() {
  if (!import.meta.client || typeof Highlight === 'undefined' || !CSS?.highlights) return null
  if (!_ttsWordHighlight) {
    _ttsWordHighlight = new Highlight()
    CSS.highlights.set('tts-word', _ttsWordHighlight)
  }
  return _ttsWordHighlight
}

function _updateEpubWordHighlight() {
  const highlight = _ensureWordHighlight()
  if (!highlight) return
  highlight.clear()
  if (!readsAsEpub.value || listenScreenOpen.value) return

  const chunkIdx = activeTtsChunkIndex.value
  const range = activeWordRange.value
  if (chunkIdx < 0 || !range) return

  // Page mode keeps its own sentence elements: only the chapter on screen is in
  // the page, rendered by ReaderPagedEpub. Looking here for scroll mode's alone
  // is why the word was never marked in page mode, the default.
  const state = _readerDom()
  const el = usePagedReader.value
    ? mobileReaderRefs.pagedRef?.value?.chunkElement?.(chunkIdx)
    : state.chunkEls[chunkIdx]
  if (!el?.isConnected) return

  if (state.activeWordMapIdx !== chunkIdx || state.activeWordMapEl !== el || !state.activeWordMap) {
    // Word offsets count across every fragment of a sentence that crosses blocks.
    state.activeWordMap = chunkTextIndex(el)
    state.activeWordMapIdx = chunkIdx
    state.activeWordMapEl = el
  }

  const map = state.activeWordMap.map
  const startPt = resolveRangePoint(map, range.start, 1)
  const endPt = resolveRangePoint(map, range.end - 1, -1)
  if (!startPt || !endPt) return

  try {
    const domRange = document.createRange()
    domRange.setStart(startPt.node, startPt.offset)
    domRange.setEnd(endPt.node, Math.min(endPt.node.nodeValue.length, endPt.offset + 1))
    highlight.add(domRange)
  } catch {
    // Detached or overlapping range — leave only the sentence band.
  }
}

async function ensurePdfToc(bookId) {
  if (!isPdfBook.value || !pdfSource.value || tocItems.value?.length || pdfTocChecked.value) return

  tocLoading.value = true
  try {
    const sourceBytes = await pdfSourceToBytes(toRaw(pdfSource.value))
    const extractedItems = await extractPdfTocFromSource(sourceBytes)
    tocItems.value = extractedItems
    pdfTocChecked.value = true

    await saveBookContent(bookId, {
      content: rawContent.value || null,
      pages: totalPages.value || book.value?.pages || 0,
      tocTitles: tocTitles.value,
      tocItems: extractedItems,
      format: bookFormat.value,
      pdfTocChecked: true,
      pdfManifest: pdfManifest.value,
    })
  } catch (error) {
    console.error('[Reader] Failed to extract PDF table of contents:', error)
    pdfTocChecked.value = true
  } finally {
    tocLoading.value = false
  }
}

// The reading position both surfaces agree on, expressed as a chunk index. PDFs
// resolve theirs from the visible page; EPUBs use whatever the active surface
// last reported (a page turn, or the chunk under the scroll anchor line).
function currentPositionChunk({ pdfPage } = {}) {
  if (!readsAsEpub.value) {
    return firstChunkForPage(pdfManifest.value, pdfPage ?? currentPdfPage.value)?.id ?? 0
  }
  if (currentReadingChunk.value >= 0) return currentReadingChunk.value
  // Nothing reported yet (the chunk map may still be building) — fall back to
  // the top of the section in view rather than to the top of the book.
  return sectionStartChunk(Math.max(0, currentChapterIdx.value))
}

function readingProgressSnapshot({ pdfPage } = {}) {
  // PDFs keep the page-based percentage: pages are what the reader shows and
  // what the user counts in, and the chunk map can be empty for scanned files.
  if (isPdfRenderable.value && totalPages.value > 0) {
    return pdfProgressForPage(pdfPage ?? currentPdfPage.value, totalPages.value)
  }

  const total = allReadableChunks.value.length
  if (readsAsEpub.value && total > 0) {
    const progress = progressForChunk(currentPositionChunk(), total)
    return { progress, status: statusForProgress(progress) }
  }

  // No chunk map (an EPUB with no readable text) — fall back to chapters so the
  // book still records that it was opened.
  if (readsAsEpub.value && chapterList.value.length > 1) {
    const idx = Math.max(0, currentChapterIdx.value)
    const progress = Math.round((idx / (chapterList.value.length - 1)) * 100)
    return { progress, status: statusForProgress(progress) }
  }

  return { progress: 0, status: 'Unread' }
}

let _progressSaveTimer = null

// The writer only reports a failure once it has proven persistent (several
// consecutive failed writes), and at most once per writer. The flag is never
// re-armed by a later success: alternating success/failure used to re-show the
// toast on every page turn.
function positionSaveError(error) {
  console.error('[Reader] Position persistence failed:', error)
  if (!positionErrorShown && !readerDisposed) {
    positionErrorShown = true
    positionToast.addToast('Your reading position could not be saved. Please reopen the book if this continues.', 'error')
  }
}

function captureReadingLocation(position) {
  const chunk = currentPositionChunk(position)
  const paged = usePagedReader.value ? mobileReaderRefs.pagedRef?.value?.getPosition?.() : null
  const pdf = isPdfRenderable.value ? pdfViewerRef.value?.getPosition?.() : null
  const targetChunk = paged?.firstChunkOfPage ?? chunk
  const span = !paged && readsAsEpub.value ? _readerDom().chunkEls[targetChunk] : null
  const rect = span?.getBoundingClientRect()
  const pdfPage = position?.pdfPage ?? pdf?.pdfPage ?? (usePdfReflowView.value
    ? (pdfReflowEpub.value ? reflowPageForChunk(targetChunk) : chapterList.value[currentChapterIdx.value]?.page)
    : currentPdfPage.value)
  return {
    version: 1, format: isPdfBook.value ? 'pdf' : 'epub',
    view: isPdfBook.value ? mobileReaderPrefs.value.pdfViewMode : 'epub',
    chunk: Math.max(0, targetChunk), section: Math.max(0, currentChapterIdx.value),
    text: textAnchor(locationIndex.value, targetChunk, paged?.charOffset || 0),
    ...(paged ? { pageInSection: paged.pageInSection, layout: paged.layout, charOffset: paged.charOffset } : {}),
    ...(!paged && rect ? { scrollFraction: Math.round(Math.max(0, Math.min(1, (80 - rect.top) / Math.max(1, rect.height))) * 1000) / 1000 } : {}),
    ...(isPdfBook.value ? { pdfPage: Math.max(1, pdfPage || 1),
      pdfOffset: position?.pdfPage ? 0 : (pdf?.pdfOffset || 0), pdfHorizontal: pdf?.pdfHorizontal || 0 } : {}),
  }
}

async function saveReadingProgress(position) {
  if (readerDisposed || !readerReady.value || !positionTrackingReady.value || _scrollRestoringPosition || !book.value || !positionWriter) return
  const location = captureReadingLocation(position)
  const snapshot = readingProgressSnapshot({ pdfPage: location.pdfPage })
  if (positionWriter.capture(location, snapshot)) {
    recordBookActivity(book.value.id, { page: location.pdfPage,
      chapter: readsAsEpub.value ? location.section + 1 : undefined, completed: snapshot.status === 'Read' })
  }
}

function queueProgressSave() {
  if (!readerReady.value || !positionTrackingReady.value) return
  // Capture synchronously; the writer coalesces I/O, never user activity.
  void saveReadingProgress()
}

async function flushPendingSave(position) {
  if (_progressSaveTimer) {
    clearTimeout(_progressSaveTimer)
    _progressSaveTimer = null
  }
  await saveReadingProgress(position)
  // Flush failures are already reported by the writer once they persist, and a
  // stopped writer (book merged away, newer session) is not an error to show.
  try { await positionWriter?.flush() } catch (error) { console.warn('[Reader] Position flush:', error) }
}

function updateBookEdge() {
  if (!import.meta.client) return

  const target = document.querySelector(
    '.pdf-page-wrap, .pdf-unavailable-card, .chapter-section'
  )
  const topbar = document.querySelector('.reader-topbar')

  const rect = target?.getBoundingClientRect()
  const sidebarWidth = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sidebar-width')) || 250
  const contentLeft = Math.max(0, topbar?.getBoundingClientRect()?.left ?? sidebarWidth)
  const bookLeft = Math.max(contentLeft, rect?.left ?? contentLeft)
  const preferredWidth = window.innerWidth <= 768
    ? Math.min(window.innerWidth * 0.82, 300)
    : 300
  const availableMargin = Math.max(0, bookLeft - contentLeft)
  const availableContentWidth = Math.max(0, window.innerWidth - contentLeft)
  const tocWidth = availableMargin > 0
    ? availableMargin
    : Math.min(preferredWidth, availableContentWidth)
  const tocLeft = contentLeft

  readerPageRef.value?.style.setProperty('--book-left', `${bookLeft}px`)
  readerPageRef.value?.style.setProperty('--reader-content-left', `${contentLeft}px`)
  readerPageRef.value?.style.setProperty('--toc-width', `${tocWidth}px`)
  readerPageRef.value?.style.setProperty('--toc-left', `${tocLeft}px`)
  readerPageRef.value?.style.setProperty('--toc-backdrop-left', `${tocLeft + tocWidth}px`)
}

let _scrollRaf = null
// Set while restoring a saved scroll position so that scroll events fired during
// the restore don't overwrite the saved chunk with a stale top-of-chapter value.
let _scrollRestoringPosition = false
// Bumped per page/scroll switch so a stale switch never releases a newer hold.
let _modeSwitchToken = 0

function updateCurrentChapterFromScroll() {
  // Page mode reports its own position; the window scroll there is layout noise.
  if (_scrollRestoringPosition || !positionTrackingReady.value || usePagedReader.value) return
  if (!readsAsEpub.value || !chapterList.value.length || !import.meta.client) return

  // O(1) hit-test at the reading anchor line instead of measuring every
  // section each frame. Reading a book with dozens of chapters used to call
  // getBoundingClientRect on all of them per scroll frame — the layout thrash
  // is what froze the chapter pill and the whole reader while scrolling.
  const index = sectionAtReadingLine(80)
  if (index >= 0 && index !== currentChapterIdx.value) {
    currentChapterIdx.value = index
  }

  // Scroll mode's half of the shared position. Resolving the exact sentence at
  // the anchor line is what lets a switch to page mode land on the same page
  // instead of at the top of the chapter.
  const chunk = chunkIndexForCurrentPosition()
  if (Number.isFinite(chunk) && chunk >= 0 && chunk !== currentReadingChunk.value) {
    currentReadingChunk.value = chunk
    queueProgressSave()
  }
}

function onReaderScroll() {
  if (_scrollRaf !== null) return
  _scrollRaf = requestAnimationFrame(() => {
    _scrollRaf = null
    updateCurrentChapterFromScroll()
    if (!_progressSaveTimer) _progressSaveTimer = setTimeout(() => {
      _progressSaveTimer = null
      queueProgressSave()
    }, 250)
  })
}

function handlePdfPageChange(page) {
  // A PDF viewer that is still mounting after a switch back from Reflow
  // reports its own first page; the page it is about to land on is the truth.
  if (_pendingPdfPage) return
  currentPdfPage.value = page
}

async function handlePdfLoaded(payload) {
  totalPages.value = payload.pages || totalPages.value || book.value?.pages || 0
  updateBookEdge()

  if (!restoredInitialPdfScroll.value && totalPages.value > 0) {
    restoredInitialPdfScroll.value = true
    const targetPage = Math.max(1, Math.min(
      totalPages.value,
      openToPdfPage || resumeLocation.value?.pdfPage || book.value.readingPdfPage || Math.round(((Number(book.value.progress) || 0) / 100) * Math.max(1, totalPages.value - 1)) + 1
    ))
    currentPdfPage.value = targetPage
    await nextTick()
    await pdfViewerRef.value?.restorePosition?.(openToPdfPage ? { pdfPage: targetPage } : { ...resumeLocation.value, pdfPage: targetPage })
  }

  // Back from Reflow: land on the page the reader was on, then let saving resume.
  if (_pendingPdfPage && totalPages.value > 0) {
    const token = _modeSwitchToken
    const page = Math.max(1, Math.min(totalPages.value, _pendingPdfPage))
    currentPdfPage.value = page
    await nextTick()
    await pdfViewerRef.value?.restorePosition?.({ pdfPage: page })
    if (token === _modeSwitchToken) {
      _pendingPdfPage = 0
      currentPdfPage.value = page
      releaseSwitchHold(token, -1)
    }
  }

  if (readerDisposed) return
  readerReady.value = true
  positionTrackingReady.value = true
}

function applyStoredReaderContent(stored) {
  if (!stored) return false

  rawContent.value = stored.content ?? ''
  tocTitles.value = stored.tocTitles ?? []
  tocItems.value = stored.tocItems ?? []
  pdfTocChecked.value = !!stored.pdfTocChecked
  pdfSource.value = stored.source ?? null
  pdfManifest.value = stored.pdfManifest ?? null
  totalPages.value = stored.pages || book.value?.pages || 0
  book.value = { ...book.value, content: stored.content ?? '', tocTitles: stored.tocTitles ?? [] }
  // Seed the mobile mounting window before the DOM renders so the first paint
  // only parses the sections around the reading position.
  primeReadingTarget()
  initializeSectionMounting()
  if (currentReadingChunk.value >= 0) {
    _setScrollTarget(currentReadingChunk.value, (openToChunk < 0 && !openToPdfPage) ? resumeLocation.value?.scrollFraction : 0)
  }
  return true
}

async function loadBook(id) {
  // Covers the whole open, including the moment between mounting and the
  // content being applied; the paged view otherwise showed its "no readable
  // content" message for that moment.
  contentLoading.value = true
  readerReady.value = false
  positionTrackingReady.value = false
  restoredInitialPdfScroll.value = false
  _sanitizeCache = new Map()
  const cached = books.value.find(b => String(b.id) === String(id))
  if (cached) {
    book.value = cached
    loading.value = false
  } else {
    if (!initialized.value) await fetchAllData()
    const meta = fetchBookById(id)
    if (!meta) {
      loading.value = false
      return
    }
    book.value = meta
    loading.value = false
  }

  const writerOptions = {
    onSaved(saved) {
      if (readerDisposed || saved.id !== book.value?.id) return
      const patch = Object.fromEntries([...POSITION_FIELDS, 'progress', 'status', 'lastReadAt', 'updatedAt']
        .filter(field => field in saved).map(field => [field, saved[field]]))
      book.value = { ...book.value, ...patch }
      const index = books.value.findIndex(item => item.id === saved.id)
      if (index >= 0) books.value[index] = { ...books.value[index], ...patch }
    },
    onError: positionSaveError,
  }
  const savedLocation = (record) => (
    validReadingLocation(record?.readingPosition) ? record.readingPosition
      : validReadingLocation(record?.previousReadingPosition) ? record.previousReadingPosition : null
  )
  // Opening the writer claims the reading session in the database. It runs IN
  // PARALLEL with putting the book on screen: the library record already holds
  // the saved position (every save patches it), so the reader opens on the
  // right page immediately instead of waiting a database round-trip first.
  // Retried, because a transient IndexedDB failure here used to mean "save
  // nothing for the whole session".
  const writerReady = (async () => {
    let openError = null
    for (let attempt = 0; attempt < 3 && !positionWriter && !readerDisposed; attempt += 1) {
      try {
        positionWriter = await openReadingPosition(book.value.id, writerOptions)
      } catch (error) {
        openError = error
        await new Promise(resolve => setTimeout(resolve, 250 * (attempt + 1)))
      }
    }
    if (!positionWriter && openError && !readerDisposed) positionSaveError(openError)
    return positionWriter
  })()
  resumeLocation.value = savedLocation(book.value)

  const prewarmed = getPrewarmedReaderContent(id)
  const prewarmedContent = prewarmed?.content ?? null
  const appliedPrewarmedContent = applyStoredReaderContent(prewarmedContent)

  contentLoading.value = !appliedPrewarmedContent
  try {
    // Reuse the prewarm result (or its in-flight promise) instead of issuing
    // a second IndexedDB read — on mobile that duplicate read is what made
    // opening a book feel slow.
    let stored = appliedPrewarmedContent ? prewarmedContent : null
    if (!stored && prewarmed?.promise) stored = await prewarmed.promise
    if (!stored && !appliedPrewarmedContent) stored = await getBookContent(id)
    if (bookFormat.value === 'epub' && !parseChapters(stored?.content || '').length) {
      try {
        let recovered = null
        if (book.value?.deviceImportPath) {
          const { repairDeviceEpubContent } = await import('~/composables/useDeviceLibrarySync')
          recovered = await repairDeviceEpubContent(book.value)
        } else if (stored?.source) {
          const source = stored.source
          const bytes = typeof source === 'string'
            ? await (await fetch(source)).arrayBuffer()
            : source
          const { extractEpub } = await import('~/composables/useEpubExtractor')
          recovered = await extractEpub(new File([bytes], `${id}.epub`, { type: 'application/epub+zip' }))
        }
        if (recovered && parseChapters(recovered.content).length) {
          await saveBookContent(id, {
            content: recovered.content,
            pages: recovered.pages,
            tocTitles: recovered.tocTitles,
            format: 'epub',
            ...(stored?.source ? {} : { source: recovered.source }),
          })
          stored = { ...stored, content: recovered.content, pages: recovered.pages, tocTitles: recovered.tocTitles }
          applyStoredReaderContent(stored)
        }
      } catch (error) {
        console.warn('[Reader] Could not recover EPUB content from its original file:', error)
      }
    }
    if (bookFormat.value === 'pdf' && !stored?.source && book.value?.deviceImportPath) {
      try {
        const { repairDevicePdfSource } = await import('~/composables/useDeviceLibrarySync')
        if (await repairDevicePdfSource(book.value)) {
          stored = await getBookContent(id)
          if (stored) applyStoredReaderContent(stored)
        }
      } catch (error) {
        console.warn('[Reader] Could not restore the original PDF pages:', error)
      }
    }
    if (stored) {
      if (!appliedPrewarmedContent) applyStoredReaderContent(stored)

      if (
        bookFormat.value === 'pdf'
        && stored.source
        && stored.pdfManifest?.version !== PDF_MANIFEST_VERSION
      ) {
        try {
          const rebuilt = await extractPdfContentFromSource(stored.source)
          if (rebuilt.pdfManifest) {
            rawContent.value = rebuilt.content || rawContent.value
            totalPages.value = rebuilt.pages || totalPages.value
            pdfManifest.value = rebuilt.pdfManifest
            book.value = { ...book.value, content: rebuilt.content || rawContent.value }
            await saveBookContent(id, {
              content: rebuilt.content,
              pages: totalPages.value,
              tocTitles: tocTitles.value,
              tocItems: tocItems.value,
              format: bookFormat.value,
              pdfTocChecked: pdfTocChecked.value,
              pdfTextMapVersion: 2,
              pdfManifest: rebuilt.pdfManifest,
            })
          }
        } catch (error) {
          console.warn('[Reader] Could not rebuild the PDF page map.', error)
        }
      }
    }
  } catch (error) {
    console.error('[Reader] Failed to load content from IndexedDB:', error)
  } finally {
    contentLoading.value = false
    // The reading list only exists once loading ends; place the view now,
    // still before the first paint of the text.
    nextTick(_placeScrollTarget)
  }

  // The writer's record is authoritative: it can carry a position recovered
  // from the crash journal that the in-memory library never saw. Only when it
  // differs from what the reader opened on does the reader move again.
  const writer = await writerReady
  if (readerDisposed) { await writer?.close().catch(() => {}); return }
  if (writer) {
    const opened = resumeLocation.value
    book.value = { ...book.value, ...writer.book }
    const authoritative = savedLocation(book.value)
    if (!sameReadingLocation(opened, authoritative)) {
      resumeLocation.value = authoritative
      currentReadingChunk.value = -1
      primeReadingTarget()
    }
  }

  await nextTick()
  await nextTick()
  if (readerDisposed) return
  _scheduleChunkMapBuild()
  observeChapters()
  updateBookEdge()
  ensurePdfToc(id)

  const hasSavedPosition = !!resumeLocation.value || Number(book.value?.readingChunk) >= 0 || book.value?.progress > 0 || openToChunk >= 0 || openToPdfPage > 0
  if (resumeLocation.value?.text) {
    const resolved = resolveTextAnchor(locationIndex.value, resumeLocation.value.text, resumeLocation.value.chunk)
    resumeLocation.value = { ...resumeLocation.value, charOffset: resolved.charOffset }
  }

  if (readsAsEpub.value && chapterList.value.length > 0
    && (hasSavedPosition || isCurrentBookNarrating.value)) {
    const targetChunk = initialReadingChunk()
    const safeIndex = sectionForChunk(targetChunk)
    currentChapterIdx.value = safeIndex
    currentReadingChunk.value = targetChunk

    if (!usePagedReader.value) {
      // Usually already in place from when the content arrived; this covers a
      // target that changed (crash-journal recovery, narration) and settles
      // it once images in the chapter have their real size.
      const fraction = (openToChunk < 0 && !openToPdfPage) ? resumeLocation.value?.scrollFraction : 0
      if (_pendingScrollTarget?.chunk !== targetChunk) _setScrollTarget(targetChunk, fraction)
      await nextTick()
      const sectionElement = _sectionElement(safeIndex)
      if (sectionElement) await Promise.allSettled([...sectionElement.querySelectorAll('img')].map(img => img.decode?.()))
      _placeScrollTarget()
    } else {
      await nextTick()
      await mobileReaderRefs.pagedRef?.value?.goToChunk?.(targetChunk, (openToChunk < 0 && !openToPdfPage) ? resumeLocation.value : null)
    }

    if (isCurrentBookNarrating.value && ttsStatus.value === 'playing') {
      setTimeout(() => {
        if (isCurrentBookNarrating.value) jumpToNarration()
      }, 200)
    }
  }

  if (!isPdfRenderable.value) {
    readerReady.value = true
    if (!_scrollRestoringPosition) updateCurrentChapterFromScroll()
  }

  if (!isPdfRenderable.value) positionTrackingReady.value = true
}

// Scroll mode's counterpart to the paged reader's goToChunk: mount the owning
// section, then bring that sentence to the reading anchor line.
function scrollToChunk(chunkIndex) {
  // A deliberate jump supersedes the open-time restore target.
  _releaseScrollTarget()
  return new Promise((resolve) => {
    if (!import.meta.client || !readsAsEpub.value) return resolve(false)
    const target = Number(chunkIndex)
    if (!Number.isFinite(target) || target < 0) return resolve(false)

    const section = sectionForChunk(target)
    mountSection(section)

    const executeScroll = () => {
      _mapOneSection(section)
      const el = _readerDom().chunkEls[target]
      if (el?.isConnected) {
        el.scrollIntoView({ behavior: 'instant', block: 'start' })
        resolve(true)
      } else {
        const chEl = _sectionElement(section)
        if (chEl) chEl.scrollIntoView({ behavior: 'instant', block: 'start' })
        resolve(false)
      }
    }

    nextTick(async () => {
      await document.fonts?.ready
      const sectionElement = _sectionElement(section)
      if (sectionElement) await Promise.allSettled([...sectionElement.querySelectorAll('img')].map(img => img.decode?.()))
      if (readerDisposed) return resolve(false)
      if (_sectionElement(section)) {
        executeScroll()
      } else {
        setTimeout(executeScroll, 50)
      }
    })
  })
}

watch([rawContent, pdfReflow], async () => {
  await nextTick()
  await nextTick()
  _scheduleChunkMapBuild()
  observeChapters()
  updateBookEdge()
})

// Switching between page and scroll mode swaps the entire reading surface: the
// scroll container is built fresh with no chunk spans in it, and nothing else
// schedules a rebuild. Narration highlighting and annotations both anchor to
// those spans, so without this they had nothing to attach to until the book was
// reopened.
watch(chaptersContainerRef, async (el) => {
  // Phone scroll mode, tablet portrait and tablet landscape are separate DOM
  // surfaces. Never let a span map from the previous surface survive a switch.
  clearHtmlHighlight()
  const state = _readerDom()
  state.chunkEls = []
  state.activeWordMap = null
  state.activeWordMapIdx = -1
  _ttsWordHighlight?.clear()
  if (!el || !readsAsEpub.value) return
  await nextTick()
  _buildChunkMap()
  observeChapters()
  const target = currentNarrationChunkIndex.value
  if (target >= 0) _highlightChunk(target)
})

watch(activeTtsChunkIndex, async (index) => {
  if (!readsAsEpub.value) return
  if (index < 0) {
    clearHtmlHighlight()
    return
  }
  // Narration may have moved into a chapter that hasn't been mounted yet
  // (progressive rendering). Mount it, wait for the DOM, rebuild the chunk
  // spans, then highlight — otherwise the highlight lands on nothing.
  const section = sectionForChunk(index)
  if (!mountedSections.value[section]) {
    mountSection(section)
    await nextTick()
    await nextTick()
    _buildChunkMap()
  } else if (!_readerDom().chunkEls[index]) {
    _buildChunkMap()
  }
  _highlightChunk(index)
})

watch([activeTtsChunkIndex, activeWordRange], () => {
  if (readsAsEpub.value) _updateEpubWordHighlight()
})

watch([currentPdfPage, currentChapterIdx, currentReadingChunk], queueProgressSave)

// ── View switches ──────────────────────────────────────────────────────────
// Page ⇄ scroll and Original ⇄ Reflow each tear one reading surface down and
// build another that knows nothing of where the reader was. The hand-over is
// done in one place, the same way for every switch:
//
//  1. The target is decided SYNCHRONOUSLY, in a pre-flush watcher, before the
//     new surface renders. The paged surface reads its start from
//     currentReadingChunk when it mounts; deciding after an await let it mount
//     on a stale value (a PDF's own units, or none at all) and open on page one
//     of the book — and that is what the next save then recorded.
//  2. Saving is held (_scrollRestoringPosition) from that moment until the new
//     surface has landed, so nothing the swap does on the way (the window
//     scroll resetting to the top, the PDF viewer starting on page 1, the paged
//     surface's first render) can be written down as the reader's position.
//  3. The new surface is told explicitly where to go once it exists, and the
//     hold is released two frames after it gets there.
let _pendingPdfPage = 0

function releaseSwitchHold(token, chunk) {
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (token !== _modeSwitchToken || readerDisposed) return
    _scrollRestoringPosition = false
    if (Number.isFinite(chunk) && chunk >= 0) currentReadingChunk.value = chunk
    void flushPendingSave()
  }))
}

// Land a text surface (paged or scroll, EPUB or reflowed PDF) on a chunk.
async function landTextSurface(target, token, charOffset = 0) {
  try {
    await nextTick()
    if (token !== _modeSwitchToken) return
    if (usePagedReader.value) {
      // Mounted with start-chunk already pointing here; landing again covers a
      // surface that was kept and only re-rendered. The character offset picks
      // the page holding the exact line, not the page where the sentence starts.
      await mobileReaderRefs.pagedRef?.value?.goToChunk?.(target, { chunk: target, charOffset })
    } else {
      // Held on the exact line until the reader touches the screen, through
      // chapters mounting and fonts arriving (see _placeScrollTarget).
      // First the full jump (mounts the chapter, waits for fonts and images),
      // then the exact line on top of it.
      await nextTick()
      await scrollToChunk(target)
      if (token !== _modeSwitchToken) return
      _setScrollTarget(target, 0, charOffset)
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    }
  } finally {
    if (token === _modeSwitchToken) {
      _scrollRestoringPosition = true
      releaseSwitchHold(token, target)
    }
  }
}

// Original ⇄ Reflow. The two views count in different units — fixed pages on
// one side, reflowed text chunks on the other — so the PAGE is what carries
// across. Reflow keeps one section per page, which makes the mapping exact in
// both directions. Leaving Reflow tears the reflow down (it is only computed
// while in use), so the page under the reader is recorded as it moves rather
// than read back after the fact.
const reflowPageInView = ref(0)

watch([currentChapterIdx, currentReadingChunk, usePdfReflowView], () => {
  if (!usePdfReflowView.value || pdfReflow.value?.preparing) return
  const page = pdfReflowEpub.value
    ? reflowPageForChunk(Number(currentReadingChunk.value) || 0)
    : pdfReflow.value?.sections?.[currentChapterIdx.value]?.page
  if (page) reflowPageInView.value = page
})

watch(usePdfReflowView, (reflowing, wasReflowing) => {
  if (!isPdfBook.value || reflowing === wasReflowing) return
  const token = ++_modeSwitchToken
  _scrollRestoringPosition = true

  if (reflowing) {
    const page = Math.max(1, Number(currentPdfPage.value) || Number(book.value?.readingPdfPage) || 1)
    reflowPageInView.value = page
    // Still converting: the reader lands on this page once it is ready.
    if (pdfReflow.value?.preparing) return
    if (pdfReflowEpub.value) {
      const chunk = reflowChunkForPage(page)
      currentChapterIdx.value = reflowSectionForChunk(chunk)
      currentReadingChunk.value = chunk
      void landTextSurface(chunk, token)
      return
    }
    const sections = pdfReflow.value?.sections || []
    const index = sections.findIndex((section) => section.page >= page)
    const target = index === -1 ? Math.max(0, sections.length - 1) : index
    const chunk = sectionStartChunk(target)
    currentChapterIdx.value = target
    currentReadingChunk.value = chunk
    reflowPageInView.value = sections[target]?.page || page
    void landTextSurface(chunk, token)
    return
  }

  // Back to the fixed page the reflowed section came from. The PDF viewer is
  // mounting from scratch: it lands on this page once it has loaded (see
  // handlePdfLoaded), and until then its own "page 1" is not a position.
  const page = Math.max(1, Number(reflowPageInView.value) || Number(currentPdfPage.value) || 1)
  _pendingPdfPage = page
  currentPdfPage.value = page
  // A viewer that never loads (no file, a broken one) must not hold saving off.
  setTimeout(() => {
    if (token !== _modeSwitchToken || !_pendingPdfPage) return
    _pendingPdfPage = 0
    releaseSwitchHold(token, -1)
  }, 8000)
})

// Page ⇄ scroll. The target is read here, synchronously, before the old surface
// is torn down: the swap resets the window scroll, and those scroll events used
// to resolve the top of the book as the new position (and save it) before the
// hand-over ran.
//
// The place is read character-exact from the surface being LEFT (it is still
// mounted in this pre-flush watcher): the first character on the page, or the
// first character on the reading line. Landing the new surface on that same
// character makes every switch a fixed point — the page holds that line, and
// that line is what the page reports back — so any number of switches comes
// back to the same page and top line. Landing on the sentence's start instead
// drifted a page whenever a sentence crossed a page break, and the scroll view
// put the sentence at the very top, so the reading line read the NEXT sentence.
watch(usePagedReader, (paged) => {
  if (!readsAsEpub.value) return
  let target = currentReadingChunk.value
  let charOffset = 0
  try {
    if (paged) {
      // Leaving scroll mode.
      // A parked landing counts only while the view is still exactly where it
      // was put; any scroll since (touch, keyboard, scrollbar) is the new place.
      const parked = _pendingScrollTarget
        && Number.isFinite(_pendingScrollTarget.placedY)
        && Math.abs(window.scrollY - _pendingScrollTarget.placedY) < 2
      if (!parked) {
        // The sentence comes from the scroll tracker (kept current while the
        // reader scrolls). Hit-testing now would hit the settings sheet the
        // switch is made from, not the page. The line inside it is pure
        // geometry, which the sheet does not affect.
        charOffset = charOffsetAtLine(_readerDom().chunkEls[target], 80)
      } else {
        // Still parked on a landing the reader has not moved from.
        target = _pendingScrollTarget.chunk
        charOffset = _pendingScrollTarget.charOffset || 0
      }
    } else {
      // Leaving page mode.
      const pos = mobileReaderRefs.pagedRef?.value?.getPosition?.()
      if (Number.isFinite(pos?.firstChunkOfPage) && pos.firstChunkOfPage >= 0) {
        target = pos.firstChunkOfPage
        charOffset = Number(pos.charOffset) || 0
      }
    }
  } catch (error) {
    console.warn('[Reader] Could not read the exact line before switching:', error)
  }
  if (!Number.isFinite(target) || target < 0) return
  const token = ++_modeSwitchToken
  _scrollRestoringPosition = true
  currentReadingChunk.value = target
  currentChapterIdx.value = sectionForChunk(target)
  // The paged surface mounts with this as its start position.
  resumeLocation.value = { ...(resumeLocation.value || {}), chunk: target, charOffset,
    section: undefined, pageInSection: undefined, layout: undefined, scrollFraction: undefined }
  void landTextSurface(target, token, charOffset)
})

watch(tocOpen, async (open) => {
  if (open) {
    updateBookEdge()
    await nextTick()
    const nav = tocNavRef.value
    if (!nav) return
    const activeEl = nav.querySelector('.toc-item.active')
    if (activeEl) activeEl.scrollIntoView({ block: 'center', behavior: 'instant' })
  }
})

watch(isPdfRenderable, async () => {
  await nextTick()
  updateBookEdge()
})

onBeforeRouteLeave(async (to, from, next) => {
  await flushPendingSave()
  next()
})

let _windowUnloadHandler = null
let _visibilityHandler = null

onMounted(async () => {
  lastReadingActivityAt = Date.now()
  readingActivityTimer = window.setInterval(saveReadingActivity, 10000)
  _windowUnloadHandler = () => { flushPendingSave() }
  if (import.meta.client) {
    window.addEventListener('beforeunload', _windowUnloadHandler)
    window.addEventListener('pagehide', _windowUnloadHandler)
    _visibilityHandler = () => { if (document.visibilityState === 'hidden') void flushPendingSave() }
    document.addEventListener('visibilitychange', _visibilityHandler)
    if (isNativeCapacitorPlatform()) {
      try {
      const { App } = await import('@capacitor/app')
      const listener = await App.addListener('pause', () => { void flushPendingSave() })
      if (readerDisposed) await listener.remove()
      else nativePauseListener = listener
      } catch (error) { console.warn('[Reader] Native pause listener unavailable:', error) }
    }
  }
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('resize', updateBookEdge)
  // With the router's scroll-to-top disabled, start from the top ourselves so a
  // book without a saved position does not inherit the library's scroll offset.
  window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
  window.addEventListener('scroll', onReaderScroll, { passive: true })
  for (const type of ['touchstart', 'wheel', 'keydown']) window.addEventListener(type, _releaseScrollTarget, { passive: true })
  await loadBook(route.params.id)

  // ?chunk=N — "Open in book" from the highlights/notes screens. Chunks are
  // the reader's own unit of position, so this lands on the exact sentence
  // rather than the top of a chapter.
  const target = Number(route.query?.chunk)
  if (Number.isFinite(target) && target >= 0) {
    await nextTick()
    const section = sectionForChunk(target)
    currentChapterIdx.value = section
    mountSection(section)
    await nextTick()
    _highlightChunk(target)
  }
})

onUnmounted(async () => {
  readerDisposed = true
  if (_progressSaveTimer) clearTimeout(_progressSaveTimer)
  saveReadingActivity()
  if (readingActivityTimer) clearInterval(readingActivityTimer)
  if (import.meta.client && _windowUnloadHandler) {
    window.removeEventListener('beforeunload', _windowUnloadHandler)
    window.removeEventListener('pagehide', _windowUnloadHandler)
    _windowUnloadHandler = null
  }
  if (_visibilityHandler) document.removeEventListener('visibilitychange', _visibilityHandler)
  void nativePauseListener?.remove()
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('resize', updateBookEdge)
  window.removeEventListener('scroll', onReaderScroll)
  for (const type of ['touchstart', 'wheel', 'keydown']) window.removeEventListener(type, _releaseScrollTarget)
  _cancelIdleSectionMounting()
  if (_scrollRaf !== null) cancelAnimationFrame(_scrollRaf)
  if (_observer) _observer.disconnect()
  _cancelScheduledChunkMapBuild()
  _cancelIdleSectionMounting()

  if (import.meta.client && CSS?.highlights) CSS.highlights.delete('tts-word')
  _ttsWordHighlight = null

  try { await positionWriter?.close() } catch (error) { console.error('[Reader] Final position checkpoint:', error) }
})
</script>

<style scoped>
.reader-page.light {
  --bg: var(--color-reader-light-background);
  --page-bg: var(--color-reader-light-page);
  --page-shadow: var(--shadow-reader-page);
  --topbar-bg: var(--color-reader-light-toolbar);
  --topbar-border: var(--color-reader-light-border);
  --text: var(--color-reader-light-text);
  --muted: var(--color-reader-light-muted);
  --border: var(--color-border-subtle);
  --btn-hover: var(--color-reader-light-button-hover);
  --sidebar-bg: var(--color-reader-light-toolbar);
  --toc-active: var(--color-reader-light-toc-active);
  --toc-color: var(--color-brand-primary);
}

.reader-page.dark {
  --bg: var(--color-reader-dark-background);
  --page-bg: var(--color-reader-dark-page);
  --page-shadow: var(--shadow-reader-page);
  --topbar-bg: var(--color-reader-dark-toolbar);
  --topbar-border: var(--color-reader-dark-border);
  --text: var(--color-reader-dark-text);
  --muted: var(--color-reader-dark-muted);
  --border: var(--color-reader-dark-border);
  --btn-hover: var(--color-reader-dark-button-hover);
  --sidebar-bg: var(--color-reader-dark-toolbar);
  --toc-active: var(--color-reader-dark-toc-active);
  --toc-color: var(--color-brand-primary);
}

.reader-page {
  --book-left: var(--sidebar-width, 250px);
  --reader-content-left: var(--sidebar-width, 250px);
  --toc-width: 300px;
  --toc-left: 0px;
  --toc-backdrop-left: var(--book-left);
  --reader-page-height: 920px;
  background: var(--bg);
  color: var(--text);
  min-height: 100vh;
  position: relative;
  transition: background 0.2s, color 0.2s;
}

.reader-topbar {
  position: fixed;
  top: 0;
  left: var(--sidebar-width, 250px);
  right: 0;
  z-index: 200;
  height: 48px;
  background: var(--topbar-bg);
  border-bottom: 1px solid var(--topbar-border);
  box-shadow: var(--shadow-card-subtle);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 0.75rem;
  gap: 0.5rem;
}

.tb-section {
  display: flex;
  align-items: center;
  flex: 1;
}

.tb-left { justify-content: flex-start; gap: 0.15rem; }
.tb-center { justify-content: center; flex: 0 1 auto; min-width: 0; overflow: hidden; padding: 0 0.5rem; }
.tb-right { justify-content: flex-end; gap: 0.25rem; }

.tb-btn {
  background: none;
  border: none;
  color: var(--muted);
  cursor: pointer;
  width: 32px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  font-size: 1rem;
  flex-shrink: 0;
  transition: background 0.12s, color 0.12s;
}

.tb-btn:hover:not(:disabled) {
  background: var(--btn-hover);
  color: var(--text);
}

.tb-btn:disabled {
  opacity: 0.35;
  cursor: default;
}

.tb-sep {
  width: 1px;
  height: 18px;
  background: var(--border);
  margin: 0 0.2rem;
  flex-shrink: 0;
}

.tb-size {
  font-size: 0.72rem;
  color: var(--muted);
  min-width: 34px;
  text-align: center;
  user-select: none;
}

.chapter-counter {
  font-size: 0.78rem;
  color: var(--muted);
  overflow: hidden;
  display: flex;
  align-items: center;
  max-width: 100%;
}

.ch-num {
  font-weight: 600;
  color: var(--text);
  flex-shrink: 0;
}

.ch-sep { flex-shrink: 0; }
.ch-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }

.toc-backdrop {
  display: none;
  position: fixed;
  top: 48px;
  left: var(--toc-backdrop-left);
  right: 0;
  bottom: 0;
  background: transparent;
  z-index: 298;
}

.toc-backdrop.visible {
  display: block;
}

.toc-sidebar {
  position: fixed;
  top: 48px;
  left: var(--toc-left);
  height: calc(100vh - 48px - 90px);
  width: var(--toc-width);
  background: var(--sidebar-bg);
  border-right: 1px solid var(--border);
  z-index: 299;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  transform: translateX(calc(-100% - 1px));
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transition:
    transform 0.24s ease,
    opacity 0.16s ease,
    visibility 0s linear 0.24s;
  box-shadow: var(--shadow-card-raised);
}

.toc-sidebar.open {
  transform: translateX(0);
  opacity: 1;
  visibility: visible;
  pointer-events: auto;
  transition:
    transform 0.24s ease,
    opacity 0.16s ease;
}

.toc-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.75rem 1rem;
  border-bottom: 1px solid var(--border);
  flex-shrink: 0;
  gap: 0.5rem;
}

.toc-head-info {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}

.toc-head-label {
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--text);
  line-height: 1.2;
}

.toc-head-book {
  font-size: 0.7rem;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  margin-top: 0.1rem;
}

.toc-nav {
  flex: 1;
  overflow-y: auto;
  padding: 0.4rem 0;
}

.toc-item {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  width: 100%;
  text-align: left;
  background: none;
  border: none;
  border-left: 2px solid transparent;
  color: var(--text);
  cursor: pointer;
  padding: 0.48rem 0.75rem 0.48rem 0.875rem;
  font-size: 0.8rem;
  line-height: 1.45;
  transition: background 0.1s, border-color 0.1s;
}

.toc-item:hover {
  background: var(--btn-hover);
  border-left-color: var(--border);
}

.toc-item.active {
  background: var(--toc-active);
  color: var(--toc-color);
  font-weight: 500;
  border-left-color: var(--toc-color);
}

.toc-indicator {
  display: none;
}

.toc-num {
  font-size: 0.68rem;
  color: var(--muted);
  min-width: 20px;
  flex-shrink: 0;
  margin-top: 0.15rem;
  text-align: right;
}

.toc-item.active .toc-num {
  color: var(--toc-color);
}

.toc-title {
  min-width: 0;
  flex: 1;
}

.toc-empty {
  padding: 1rem;
  color: var(--muted);
  font-size: 0.82rem;
  line-height: 1.5;
}

.toc-skeleton {
  padding: 1rem;
}

.reader-body {
  padding: calc(48px + 2rem) 1rem 4rem;
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.chapters-container {
  width: 100%;
  max-width: 760px;
  display: flex;
  flex-direction: column;
  gap: 2rem;
}

.chapter-section {
  width: 100%;
  min-height: var(--reader-page-height);
  background: var(--page-bg);
  box-shadow: var(--page-shadow);
  border-radius: 3px;
  transform-origin: top center;
}

.cover-section {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 3.5rem 2.5rem;
  gap: 2.25rem;
}

.cover-artwork {
  box-shadow: var(--shadow-cover);
  border-radius: 3px;
  overflow: hidden;
  max-width: 300px;
}

.cover-img {
  width: 100%;
  height: auto;
  display: block;
}

.cover-meta {
  text-align: center;
}

.cover-title {
  font-family: Georgia, serif;
  font-size: 1.9rem;
  color: var(--text);
  margin: 0 0 0.5rem;
  line-height: 1.2;
}

.cover-author {
  font-size: 1rem;
  color: var(--muted);
  margin: 0;
}

.chapter-section article.chapter-content {
  padding: 3.5rem 4rem;
  line-height: 1.9;
  color: var(--text);
  word-break: break-word;
}

.chapter-content :deep(b),
.chapter-content :deep(strong),
.chapter-content :deep(h1),
.chapter-content :deep(h2),
.chapter-content :deep(h3),
.chapter-content :deep(h4),
.chapter-content :deep(h5),
.chapter-content :deep(h6),
.chapter-content :deep(th) {
  font-weight: bold !important;
}

.chapter-content :deep(.tts-active) {
  background: var(--color-reader-highlight);
  border-radius: 3px;
  outline: 1.5px solid var(--color-reader-highlight-border);
  outline-offset: 1px;
  transition: background 0.2s;
}

.chapter-content :deep(img) { max-width: 100%; height: auto; border-radius: 4px; margin: 1.5rem auto; display: block; }
.chapter-content :deep(figure) { margin: 2rem auto; text-align: center; }
.chapter-content :deep(figcaption) { font-size: 0.85rem; color: var(--muted); font-style: italic; margin-top: 0.4rem; }
.chapter-content :deep(table) { border-collapse: collapse; width: 100%; margin: 1.5rem 0; font-size: 0.9em; }
.chapter-content :deep(th),
.chapter-content :deep(td) { border: 1px solid var(--border); padding: 0.4rem 0.75rem; text-align: left; vertical-align: top; }
.chapter-content :deep(ul),
.chapter-content :deep(ol) { margin: 0 0 1.5em; padding-left: 2em; }
.chapter-content :deep(hr) { border: none; border-top: 1px solid var(--border); margin: 2.5rem auto; width: 40%; }
.chapter-content :deep(pre) { background: var(--btn-hover); border-radius: 6px; padding: 1rem 1.25rem; overflow-x: auto; font-size: 0.875em; margin: 1.5rem 0; }
.chapter-content :deep(code) { font-family: 'Courier New', monospace; font-size: 0.875em; background: var(--btn-hover); border-radius: 3px; padding: 0.1em 0.3em; }
.chapter-content :deep(pre code) { background: none; padding: 0; }
.chapter-content :deep(svg) { max-width: 100%; height: auto; display: block; margin: 1.5rem auto; }
.chapter-content :deep(.epub-content) { margin: 0; padding: 0; }

.read-confirm-backdrop {
  position: fixed;
  inset: 0;
  z-index: 3000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
  background: var(--color-background-overlay-faint);
  backdrop-filter: blur(6px);
}

.read-confirm-modal {
  width: min(420px, 100%);
  background: var(--page-bg);
  color: var(--text);
  border: 1px solid var(--border);
  border-radius: 8px;
  box-shadow: var(--shadow-modal);
  padding: 1.25rem;
}

.read-confirm-modal h2 {
  margin: 0 0 0.5rem;
  font-size: 1.1rem;
  font-weight: 650;
  line-height: 1.25;
}

.read-confirm-modal p {
  margin: 0;
  color: var(--muted);
  font-size: 0.9rem;
  line-height: 1.5;
}

.read-confirm-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.6rem;
  margin-top: 1.25rem;
}

.read-confirm-btn {
  min-height: 36px;
  border-radius: 7px;
  border: 1px solid var(--border);
  padding: 0 0.95rem;
  font-size: 0.86rem;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s, color 0.15s;
}

.read-confirm-btn.secondary {
  background: transparent;
  color: var(--muted);
}

.read-confirm-btn.secondary:hover {
  background: var(--btn-hover);
  color: var(--text);
}

.read-confirm-btn.primary {
  background: var(--color-brand-primary);
  border-color: var(--color-brand-primary);
  color: var(--color-text-on-brand);
}

.read-confirm-btn.primary:hover {
  background: var(--color-brand-primary-hover);
  border-color: var(--color-brand-primary-hover);
}

.pdf-unavailable-card {
  width: min(100%, 760px);
  min-height: 360px;
  background: var(--page-bg);
  border-radius: 3px;
  box-shadow: var(--page-shadow);
  color: var(--muted);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  padding: 4rem 2rem;
  text-align: center;
}

.pdf-unavailable-card i {
  font-size: 3rem;
}

.pdf-unavailable-card p {
  margin: 0;
}

.empty-notice {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 360px;
  padding: 4rem 2rem;
  text-align: center;
  color: var(--muted);
  gap: 0.75rem;
  background: var(--page-bg);
  border-radius: 3px;
  box-shadow: var(--page-shadow);
}

.empty-notice i {
  font-size: 3rem;
}

.hint {
  font-size: 0.85rem;
  opacity: 0.7;
  margin: 0;
}

.state-center {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  flex: 1;
  min-height: calc(100vh - 96px);
  gap: 1rem;
  color: var(--muted);
}

.state-error i {
  font-size: 3rem;
  color: var(--color-status-danger-bright);
}

.btn-primary {
  background: var(--color-brand-primary);
  color: var(--color-text-on-brand);
  border: none;
  padding: 0.6rem 1.25rem;
  border-radius: 8px;
  cursor: pointer;
  font-size: 0.875rem;
  transition: background 0.15s;
}

.btn-primary:hover {
  background: var(--color-brand-primary-hover);
}

@media (max-width: 768px) {
  .tb-size {
    display: none;
  }

  .reader-body {
    padding: calc(48px + 1rem) 0.5rem 3rem;
  }

  .cover-section {
    padding: 2rem 1.25rem;
  }

  .chapter-section article.chapter-content {
    padding: 2rem 1.25rem;
  }
}
</style>
