<template>
  <div class="convert-page">
    <MobileSettingsNav title="Convert to EPUB" back-to="/settings" aria-label="Convert to EPUB navigation" />

    <main class="convert-body">
      <!-- Working -->
      <section v-if="state === 'working'" class="cv-group cv-status" aria-live="polite">
        <div class="cv-book">
          <img v-if="job.cover" :src="job.cover" alt="" class="cv-cover" />
          <div v-else class="cv-cover cv-cover-empty" aria-hidden="true"><i class="ri-file-pdf-2-line"></i></div>
          <div class="cv-book-text">
            <strong>{{ job.label }}</strong>
            <small>{{ stageLabel }}</small>
          </div>
        </div>
        <div class="cv-progress" role="progressbar" :aria-valuenow="percent" aria-valuemin="0" aria-valuemax="100">
          <span :style="{ width: `${percent}%` }"></span>
        </div>
        <div class="cv-progress-meta">
          <span>{{ percent }}%</span>
          <span>Stay on this screen until it finishes</span>
        </div>
        <button v-if="cancellable" type="button" class="cv-row cv-row-center cv-danger" @click="cancel">Cancel</button>
      </section>

      <!-- Done -->
      <template v-else-if="state === 'done' && result">
        <section class="cv-done">
          <img v-if="result.cover" :src="result.cover" alt="" class="cv-done-cover" />
          <div v-else class="cv-done-cover cv-cover-empty" aria-hidden="true"><i class="ri-book-2-line"></i></div>
          <div class="cv-done-badge"><i class="ri-checkbox-circle-fill" aria-hidden="true"></i> Added to your library</div>
          <h2>{{ result.title }}</h2>
          <p v-if="result.author">{{ result.author }}</p>
          <p class="cv-done-meta">EPUB · {{ formatSize(result.size) }} · {{ result.sections }} sections</p>
        </section>

        <section>
          <div class="cv-group">
            <button type="button" class="cv-row cv-row-center cv-brand" @click="router.push(`/reader/${result.bookId}`)">Read Now</button>
            <button type="button" class="cv-row cv-row-center cv-brand" :disabled="saving" @click="saveFile">
              {{ saving ? 'Preparing…' : 'Share EPUB' }}
            </button>
            <button type="button" class="cv-row cv-row-center cv-brand" @click="reset">Convert Another</button>
          </div>
          <p class="cv-footnote">
            <template v-if="result.path">Saved on this phone as {{ result.path.replace('/storage/emulated/0/', '') }}, so other reading apps can open it too.</template>
            <template v-else>Saved in Pages on this device.</template>
            <template v-if="result.deletedPdf"> The PDF was deleted.</template>
            <template v-else-if="result.keptPdfReason"> {{ result.keptPdfReason }}</template>
          </p>
        </section>
      </template>

      <!-- Choose -->
      <template v-else>
        <section class="cv-hero" aria-hidden="true">
          <div class="cv-hero-icons">
            <span class="cv-hero-tile pdf"><i class="ri-file-pdf-2-line"></i></span>
            <i class="ri-arrow-right-line cv-hero-arrow"></i>
            <span class="cv-hero-tile epub"><i class="ri-book-open-line"></i></span>
          </div>
          <p>A PDF becomes an EPUB that reflows to your screen, keeping its headings, pictures, sidebars, tables, notes and links. It all happens on this phone.</p>
        </section>

        <p v-if="state === 'error'" class="cv-error" role="alert">
          <i class="ri-error-warning-fill" aria-hidden="true"></i>
          <span>{{ errorMessage }}</span>
        </p>

        <section>
          <div class="cv-group">
            <div class="cv-row cv-switch-row">
              <span class="cv-label">Delete PDF After Converting</span>
              <button
                type="button"
                class="cv-toggle"
                role="switch"
                aria-label="Delete PDF after converting"
                :aria-checked="deleteAfter"
                :class="{ on: deleteAfter }"
                @click="setDeleteAfter(!deleteAfter)"
              >
                <span class="cv-knob"></span>
              </button>
            </div>
          </div>
          <p class="cv-footnote">
            The EPUB replaces the PDF in your library and on this phone. Turn this off to keep both.
          </p>
        </section>

        <section>
          <div class="cv-group">
            <button type="button" class="cv-row cv-link" @click="fileInput?.click()">
              <i class="ri-folder-open-line cv-lead" aria-hidden="true"></i>
              <span class="cv-label">Choose a PDF File</span>
              <i class="ri-arrow-right-s-line cv-chevron" aria-hidden="true"></i>
            </button>
          </div>
          <input ref="fileInput" type="file" accept="application/pdf,.pdf" class="visually-hidden" @change="onFilePicked" />
        </section>

        <section>
          <h3 class="cv-header">PDFs in Your Library</h3>
          <div v-if="libraryPdfs.length" class="cv-group">
            <button
              v-for="book in libraryPdfs"
              :key="book.id"
              type="button"
              class="cv-row cv-link cv-book-row"
              @click="convertLibraryBook(book)"
            >
              <img v-if="book.cover" :src="book.cover" alt="" class="cv-thumb" loading="lazy" />
              <span v-else class="cv-thumb cv-cover-empty" aria-hidden="true"><i class="ri-file-pdf-2-line"></i></span>
              <span class="cv-book-text">
                <strong>{{ book.title || 'Untitled' }}</strong>
                <small>{{ book.author || 'Unknown author' }}<template v-if="book.fileSize"> · {{ formatSize(book.fileSize) }}</template></small>
              </span>
              <i class="ri-arrow-right-s-line cv-chevron" aria-hidden="true"></i>
            </button>
          </div>
          <div v-else-if="!loading" class="cv-group cv-empty">No PDFs in your library yet.</div>
          <p class="cv-footnote">Works with PDFs that contain real text. Scanned pages can't be converted.</p>
        </section>
      </template>
    </main>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import MobileSettingsNav from './MobileSettingsNav.vue'
import { useBooks } from '~/composables/useBooks'
import { useBookStorage } from '~/composables/useBookStorage'
import { useToast } from '~/composables/useToast'
import { useDeviceAssets } from '~/composables/useDeviceAssets'
import { isNativeCapacitorPlatform } from '~/composables/useNativePlatform'
import { exportConvertedEpub, registerDeviceImport } from '~/composables/useDeviceLibrarySync'
import { readConvertDeletesPdf, writeConvertDeletesPdf } from '~/utils/convertToEpub'
import { carriedBookDetails } from '~/utils/bookCarry'
import { convertPdfToEpub, conversionPercent, epubMetadataFor, PDF_EPUB_VERSION } from '~/composables/usePdfToEpub'
import { bookGenres } from '~/utils/genreIntelligence'

const router = useRouter()
const route = useRoute()
const { books, fetchAllData, addBook, addDeviceBook, deleteBook, loading } = useBooks()
const storage = useBookStorage()
const deviceAssets = useDeviceAssets()
const { addToast } = useToast()

const fileInput = ref(null)
const state = ref('choose') // choose | working | done | error
const progress = ref(null)
const job = ref({ label: '', cover: null })
const errorMessage = ref('')
const result = ref(null)
const saving = ref(false)
const cancellable = ref(true)
const deleteAfter = ref(readConvertDeletesPdf())
let controller = null

function setDeleteAfter(value) {
  deleteAfter.value = value
  writeConvertDeletesPdf(value)
}

const libraryPdfs = computed(() => (books.value || [])
  .filter((book) => String(book.format || '').toLowerCase() === 'pdf' && !book.isHidden)
  .sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''))))

const percent = computed(() => (progress.value?.stage === 'save' ? 99 : conversionPercent(progress.value)))
const stageLabel = computed(() => {
  const stage = progress.value?.stage
  if (stage === 'read') return `Reading page ${progress.value.done} of ${progress.value.total}`
  if (stage === 'build') return 'Rebuilding the book'
  if (stage === 'pack') return 'Writing the EPUB'
  if (stage === 'open') return 'Checking the result'
  if (stage === 'save') return 'Adding it to your library'
  return 'Opening the PDF'
})

const formatSize = (bytes) => {
  const value = Number(bytes) || 0
  if (value >= 1024 * 1024) return `${(value / 1024 / 1024).toFixed(1)} MB`
  return `${Math.max(1, Math.round(value / 1024))} KB`
}

const safeFileName = (value) => String(value || 'book')
  .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
  .replace(/\s+/g, ' ')
  .trim()
  .slice(0, 100) || 'book'

async function runConversion(source, { label, title, author, fromBook = null, fallbackTitle = '' }) {
  controller?.abort()
  controller = new AbortController()
  const signal = controller.signal
  state.value = 'working'
  cancellable.value = true
  progress.value = null
  job.value = { label, cover: fromBook?.cover || null }
  result.value = null
  try {
    const converted = await convertPdfToEpub(source, {
      title,
      author,
      // The book's details travel inside the file, for other apps and installs.
      metadata: fromBook ? epubMetadataFor(fromBook, { genres: bookGenres(fromBook) }) : null,
      signal,
      onProgress: (value) => { progress.value = value },
    })
    if (signal.aborted) return
    progress.value = { stage: 'open', done: 0, total: 1 }
    // Opened with the same extractor the library uses, so the book reads
    // exactly like any other EPUB.
    const bookTitle = fromBook?.title || (converted.title && converted.title !== 'Untitled' ? converted.title : (fallbackTitle || 'Untitled'))
    const fileName = `${safeFileName(bookTitle)}.epub`
    const { extractEpub } = await import('~/composables/useEpubExtractor.js')
    const extracted = await extractEpub(new File([converted.bytes], fileName, { type: 'application/epub+zip' }))
    if (signal.aborted) return
    // From here on the book is being written: finish rather than leave half of it.
    cancellable.value = false
    progress.value = { stage: 'save', done: 0, total: 1 }
    const willDelete = deleteAfter.value && !!fromBook?.id
    // Kept PDF: its Reflow view is this same EPUB, so Reflow opens at once.
    if (fromBook?.id && !willDelete) {
      try { await storage.saveReflowEpub(fromBook.id, PDF_EPUB_VERSION, converted.bytes) } catch {}
    }
    const added = await addConvertedBook({ converted, extracted, fileName, bookTitle, fromBook })
    let deletedPdf = false
    let keptPdfReason = ''
    if (willDelete) {
      try {
        await deleteBook(fromBook.id)
        deletedPdf = true
      } catch (error) {
        console.warn('[ConvertToEpub] Could not delete the PDF:', error)
        keptPdfReason = 'The PDF could not be deleted, so it is still in your library.'
      }
    } else if (deleteAfter.value && !fromBook) {
      keptPdfReason = 'The PDF you picked is not in your library, so it was left where it is.'
    }
    result.value = {
      ...added,
      bytes: converted.bytes,
      title: bookTitle,
      author: added.author,
      size: converted.bytes.byteLength,
      sections: (extracted.tocTitles || []).length,
      deletedPdf,
      keptPdfReason,
    }
    state.value = 'done'
  } catch (error) {
    if (signal.aborted || error?.name === 'AbortError') {
      state.value = 'choose'
      return
    }
    console.warn('[ConvertToEpub] Conversion failed:', error)
    errorMessage.value = error?.message && !/^\w+Error$/.test(error.message)
      ? `This PDF could not be converted: ${error.message}`
      : 'This PDF could not be converted.'
    state.value = 'error'
  } finally {
    if (controller?.signal === signal) controller = null
  }
}

// The converted book is a real EPUB file on the phone (beside the PDF, or in
// Books), imported exactly as a device scan would import it — so it is found
// by a rescan, by every other Pages install and by other reading apps.
async function addConvertedBook({ converted, extracted, fileName, bookTitle, fromBook }) {
  const from = fromBook
  // The EPUB is the same book: it keeps EVERYTHING the library knows about the
  // PDF (author, blurb, year, publisher, genres, rating, series, favourite,
  // accent, lookup history…). Only what belongs to the file is new.
  const base = from ? carriedBookDetails(from) : {}
  const author = from?.author || converted.author || ''
  // A letter placeholder (an SVG) gives way to the picture inside the EPUB.
  const placeholder = /^data:image\/svg/.test(String(from?.cover || ''))
  const cover = (placeholder ? extracted.cover || from?.cover : from?.cover || extracted.cover) || undefined
  let deviceFile = null
  try {
    deviceFile = await exportConvertedEpub(converted.bytes, fileName, { sourcePath: from?.deviceImportPath || '', deviceAssets })
  } catch (error) {
    console.warn('[ConvertToEpub] Could not save the EPUB to the phone:', error)
  }
  const details = {
    ...base,
    documentType: 'book',
    title: bookTitle,
    author,
    format: 'epub',
    sourceFileName: deviceFile?.name || fileName,
    fileSize: deviceFile?.size || converted.bytes.byteLength,
    pages: extracted.pages || 0,
    progress: 0,
    status: from?.status === 'Read' ? 'Read' : 'Unread',
    isFavourite: from?.isFavourite === true,
    cover,
    ...(deviceFile ? {
      deviceImport: true,
      deviceImportPath: deviceFile.path,
      fileCreatedAt: deviceFile.modified ? new Date(Number(deviceFile.modified)).toISOString() : null,
    } : {}),
  }
  const saved = deviceFile ? (await addDeviceBook(details)).book : await addBook(details)
  if (deviceFile) registerDeviceImport(deviceFile, saved.id)
  try {
    await storage.saveBookContent(saved.id, {
      content: extracted.content,
      pages: extracted.pages || 0,
      tocTitles: extracted.tocTitles || [],
      tocItems: extracted.tocItems || [],
      source: converted.bytes.buffer.slice(converted.bytes.byteOffset, converted.bytes.byteOffset + converted.bytes.byteLength),
      format: 'epub',
    })
  } catch (error) {
    // Never leave an unreadable book behind; the device file stays for a rescan.
    try { await deleteBook(saved.id, { skipDeviceFile: true }) } catch {}
    throw error
  }
  return { bookId: saved.id, author, cover, path: deviceFile?.path || '' }
}

async function convertLibraryBook(book) {
  const stored = await storage.getBookContent(book.id)
  if (!stored?.source) {
    errorMessage.value = 'The PDF file for this book is not on this device. Re-import it, then try again.'
    state.value = 'error'
    return
  }
  await runConversion(stored.source, {
    label: book.title || 'PDF',
    title: book.title,
    author: book.author,
    fromBook: book,
    fallbackTitle: book.title,
  })
}

async function onFilePicked(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  // A picked file that is already in the library is that book: it keeps its
  // details, and "Delete PDF" can remove it.
  const fromBook = libraryPdfs.value.find((book) => book.sourceFileName === file.name
    && Number(book.fileSize) === Number(file.size)) || null
  const fallbackTitle = fromBook?.title || file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim()
  await runConversion(await file.arrayBuffer(), {
    label: fromBook?.title || file.name,
    title: fromBook?.title,
    author: fromBook?.author,
    fromBook,
    fallbackTitle,
  })
}

function cancel() {
  if (!cancellable.value) return
  controller?.abort()
  state.value = 'choose'
}

function reset() {
  result.value = null
  state.value = 'choose'
}

async function saveFile() {
  const converted = result.value
  if (!converted || saving.value) return
  saving.value = true
  const fileName = `${safeFileName(converted.title)}.epub`
  try {
    if (isNativeCapacitorPlatform()) {
      const { Capacitor } = await import('@capacitor/core')
      const nativeShare = Capacitor.Plugins?.ApkInstaller
      const saved = await deviceAssets.saveArrayBuffer('shared-books', fileName, converted.bytes)
      if (nativeShare?.shareFile && saved?.uri) {
        await nativeShare.shareFile({
          path: saved.uri,
          mimeType: 'application/epub+zip',
          subject: converted.title,
          title: 'Share EPUB',
          text: converted.title,
          fileName,
        })
        return
      }
      addToast('Sharing files is not available on this device.', 'error')
      return
    }
    const blob = new Blob([converted.bytes], { type: 'application/epub+zip' })
    const file = new File([blob], fileName, { type: 'application/epub+zip' })
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: converted.title })
      return
    }
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = fileName
    document.body.appendChild(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 10000)
  } catch (error) {
    if (error?.name !== 'AbortError') addToast('The EPUB could not be shared.', 'error')
  } finally {
    saving.value = false
  }
}

// Opened from a book's "Convert to EPUB" (already confirmed there): start at
// once. The query is dropped first, so going back or reloading never
// converts the same book twice.
onMounted(async () => {
  await fetchAllData()
  const bookId = typeof route.query.book === 'string' ? route.query.book : ''
  if (!bookId) return
  await router.replace({ path: route.path })
  const book = (books.value || []).find((item) => String(item.id) === bookId)
  if (book && String(book.format || '').toLowerCase() === 'pdf') await convertLibraryBook(book)
})
onBeforeUnmount(() => controller?.abort())
</script>

<style scoped>
.convert-page {
  min-height: 100vh;
  background: var(--color-settings-background);
  color: var(--color-text-primary);
  font-family: var(--mobile-font-family);
}

.convert-body {
  display: grid;
  gap: var(--settings-section-gap);
  max-width: 600px;
  margin: 0 auto;
  padding: 18px var(--settings-gutter) calc(var(--mobile-bottom-nav-height, 72px) + env(safe-area-inset-bottom) + 24px);
}

/* Inset grouped list, as in Settings. */
.cv-group {
  display: grid;
  overflow: hidden;
  border-radius: var(--settings-radius);
  background: var(--color-settings-group);
}

.cv-header {
  margin: 0 0 var(--settings-header-gap) var(--settings-row-inset);
  color: var(--color-text-muted);
  font-size: var(--settings-header-size);
  font-weight: 400;
  letter-spacing: 0.02em;
  text-transform: uppercase;
}

.cv-footnote {
  margin: 10px var(--settings-row-inset) 0;
  color: var(--color-text-muted);
  font-size: 15px;
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.cv-row {
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: var(--settings-row-min);
  padding: 10px var(--settings-row-inset);
  border: 0;
  background: transparent;
  color: var(--color-text-primary);
  font: inherit;
  text-align: left;
  -webkit-tap-highlight-color: transparent;
}

button.cv-row { cursor: pointer; }
button.cv-row:active { background: var(--color-surface-hover); }
button.cv-row:disabled { opacity: 0.55; cursor: default; }

/* Hairline dividers that start at the text, inside the card. */
.cv-row + .cv-row::before {
  content: '';
  position: absolute;
  top: 0;
  right: var(--settings-row-inset);
  left: var(--settings-row-inset);
  height: 1px;
  background: var(--color-border-subtle);
}

.cv-link:has(.cv-lead) + .cv-row::before,
.cv-book-row + .cv-book-row::before {
  left: calc(var(--settings-row-inset) + 50px);
}

.cv-label {
  flex: 1;
  min-width: 0;
  font-size: var(--settings-label-size);
}

.cv-lead {
  width: 22px;
  flex: none;
  color: var(--color-text-secondary);
  font-size: 21px;
  text-align: center;
}

.cv-chevron {
  flex: none;
  margin-left: auto;
  color: var(--color-text-muted);
  font-size: 22px;
}

.cv-row-center {
  justify-content: center;
  min-height: 54px;
  font-size: var(--settings-label-size);
}

.cv-brand { color: var(--color-brand-primary); }
.cv-danger { color: #ff3b30; }

/* Switch */
.cv-switch-row { min-height: var(--settings-switch-row-min); justify-content: space-between; }

.cv-toggle {
  position: relative;
  flex: none;
  width: var(--settings-switch-width);
  height: var(--settings-switch-height);
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: var(--color-border-card);
  cursor: pointer;
  transition: background 0.2s ease;
}

.cv-toggle.on { background: var(--color-switch-on); }

.cv-knob {
  position: absolute;
  top: 2px;
  left: 2px;
  width: var(--settings-switch-knob);
  height: var(--settings-switch-knob);
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 2px 5px rgba(15, 23, 42, 0.25);
  transition: transform 0.2s ease;
}

.cv-toggle.on .cv-knob {
  background: var(--color-switch-knob-on);
  transform: translateX(calc(var(--settings-switch-width) - var(--settings-switch-knob) - 4px));
}

/* Hero */
.cv-hero {
  display: grid;
  justify-items: center;
  gap: 14px;
  padding: 26px 22px 22px;
  border-radius: var(--settings-radius);
  background: var(--color-settings-group);
  text-align: center;
}

.cv-hero-icons {
  display: flex;
  align-items: center;
  gap: 14px;
}

.cv-hero-tile {
  display: grid;
  place-items: center;
  width: 56px;
  height: 56px;
  border-radius: 14px;
  font-size: 28px;
}

.cv-hero-tile.pdf {
  background: color-mix(in srgb, var(--color-text-muted) 16%, transparent);
  color: var(--color-text-secondary);
}

.cv-hero-tile.epub {
  background: var(--color-brand-primary-muted, color-mix(in srgb, var(--color-brand-primary) 16%, transparent));
  color: var(--color-brand-primary);
}

.cv-hero-arrow {
  color: var(--color-text-muted);
  font-size: 20px;
}

.cv-hero p {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: 15px;
  line-height: 1.45;
}

/* Book rows */
.cv-thumb {
  display: grid;
  place-items: center;
  width: 38px;
  height: 54px;
  flex: none;
  object-fit: cover;
  border-radius: 5px;
  background: var(--color-border-card);
}

.cv-cover-empty {
  display: grid;
  place-items: center;
  color: var(--color-text-muted);
  font-size: 20px;
}

.cv-book-text {
  display: grid;
  flex: 1;
  gap: 3px;
  min-width: 0;
}

.cv-book-text strong {
  overflow: hidden;
  font-size: var(--settings-label-size);
  font-weight: 400;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cv-book-text small {
  overflow: hidden;
  color: var(--color-text-muted);
  font-size: var(--settings-caption-size);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cv-empty {
  padding: 20px var(--settings-row-inset);
  color: var(--color-text-muted);
  font-size: var(--settings-label-size);
}

/* Working */
.cv-status { gap: 0; }

.cv-book {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 18px var(--settings-row-inset) 16px;
}

.cv-cover {
  width: 48px;
  height: 70px;
  flex: none;
  object-fit: cover;
  border-radius: 6px;
  background: var(--color-border-card);
}

.cv-progress {
  height: 4px;
  margin: 0 var(--settings-row-inset);
  overflow: hidden;
  border-radius: 999px;
  background: var(--color-border-card);
}

.cv-progress span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--color-brand-primary);
  transition: width 0.3s ease;
}

.cv-progress-meta {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 8px var(--settings-row-inset) 16px;
  color: var(--color-text-muted);
  font-size: var(--settings-caption-size);
  font-variant-numeric: tabular-nums;
}

.cv-status .cv-row::before,
.cv-progress-meta + .cv-row::before {
  content: '';
  position: absolute;
  top: 0;
  right: var(--settings-row-inset);
  left: var(--settings-row-inset);
  height: 1px;
  background: var(--color-border-subtle);
}

/* Done */
.cv-done {
  display: grid;
  justify-items: center;
  gap: 6px;
  padding-top: 8px;
  text-align: center;
}

.cv-done-cover {
  width: 116px;
  height: 172px;
  margin-bottom: 12px;
  object-fit: cover;
  border-radius: 8px;
  background: var(--color-settings-group);
  box-shadow: 0 10px 28px rgba(15, 23, 42, 0.18);
  font-size: 34px;
}

.cv-done-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--color-brand-primary);
  font-size: var(--settings-caption-size);
  font-weight: 600;
}

.cv-done h2 {
  margin: 4px 0 0;
  font-size: 22px;
  font-weight: 600;
  line-height: 1.25;
  overflow-wrap: anywhere;
}

.cv-done p {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: 15px;
}

.cv-done .cv-done-meta {
  color: var(--color-text-muted);
  font-size: var(--settings-caption-size);
}

/* Error */
.cv-error {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  margin: 0;
  padding: 14px var(--settings-row-inset);
  border-radius: var(--settings-radius);
  background: color-mix(in srgb, #ff3b30 10%, var(--color-settings-group));
  font-size: 15px;
  line-height: 1.45;
}

.cv-error i {
  color: #ff3b30;
  font-size: 19px;
  line-height: 1.2;
}

.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
</style>
