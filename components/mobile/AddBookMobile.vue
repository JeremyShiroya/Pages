<template>
  <div class="add-book-page">
    <MobileSettingsNav title="Add Book" back-to="/books" aria-label="Book form navigation" />

    <!-- Metadata Selection Modal -->
    <div v-if="showMetadataModal" class="metadata-modal-overlay" @click="closeMetadataModal">
      <div class="metadata-modal-container metadata-search-glass" @click.stop>
        <div class="metadata-modal-header">
          <h2>{{ isFetchingMetadata ? 'Searching for metadata' : showMetadataProgress ? 'Metadata search complete' : 'Select Metadata' }}</h2>
          <button class="close-button" @click="closeMetadataModal">
            <i class="ri-close-line"></i>
          </button>
        </div>
        <div class="metadata-modal-body">
          <div v-if="showMetadataProgress" class="metadata-loading">
            <MultiStepLoader
              :loading="true"
              :loading-states="metadataLoadingStates"
              :duration="1450"
              :loop="false"
              eyebrow="Metadata fetch in progress"
              detail="Publisher-site lookup runs after the normal providers return a publisher name."
            />
            <div v-if="!isFetchingMetadata" class="metadata-progress-actions">
              <p class="metadata-progress-summary">
                {{ metadataResults.length ? `${metadataResults.length} metadata option${metadataResults.length === 1 ? '' : 's'} ready.` : 'Search finished with no metadata options.' }}
              </p>
              <button class="btn-primary metadata-continue-button" type="button" @click="continueToMetadataResults">
                Continue
              </button>
            </div>
          </div>
          <div v-else-if="metadataResults.length === 0" class="metadata-empty">
            <p>No results found for "{{ newBook.title }}" by "{{ newBook.author || 'any' }}".</p>
          </div>
          <div v-else class="metadata-results">
          <label v-if="coverPreview" class="keep-cover-option">
            <input v-model="keepCurrentCover" type="checkbox" />
            <span>Keep my current book cover</span>
          </label>
          <div 
            v-for="result in metadataResults" 
            :key="result.googleId" 
            class="metadata-card"
            @click="selectMetadata(result)"
          >
            <img :src="result.cover || '/default-cover.png'" alt="Cover" class="metadata-cover" />
            <div class="metadata-info">
              <h4>{{ result.title }}</h4>
              <p class="metadata-author">{{ result.author }}</p>
              <div class="metadata-source-tags" v-if="metadataSourceTags(result).length">
                <span
                  v-for="source in metadataSourceTags(result)"
                  :key="source"
                  class="metadata-source-tag"
                  :class="{ publisher: source === 'publisher' }"
                  :title="sourceTooltip(source, result)"
                >
                  <i :class="source === 'publisher' ? 'ri-building-4-line' : 'ri-links-line'"></i>
                  {{ sourceLabel(source, result) }}
                </span>
              </div>
              <p class="metadata-year" v-if="result.publishYear">{{ result.publishYear }} <span v-if="result.genre">• {{ result.genre }}</span></p>
              <p class="metadata-series" v-if="result.series">{{ result.series }} <span v-if="result.seriesInstallment">#{{ result.seriesInstallment }}</span></p>
              <GoodreadsRatingDisplay
                v-if="result.webReview"
                :web-review="result.webReview"
                compact
              />
            </div>
          </div>
          </div>
        </div>
      </div>
    </div>

    <CoverImageModal
      :visible="showCoverModal"
      :mode="coverModalMode"
      :loading="isSearchingCovers"
      :images="coverOptions"
      @close="closeCoverModal"
      @upload="triggerCoverInput"
      @search="searchBookCovers"
      @select="selectBookCover"
      :cover-url="coverPreview || ''"
      :book-title="newBook.title"
      :can-remove="!!coverPreview"
      :can-restore="!!fileCover && coverPreview !== fileCover"
      @photo="onCoverPhoto"
      @remove="removeCover"
      @restore="restoreOriginalCover"
    />

    <!-- Blurb chooser — appears after picking metadata when sources disagree on the blurb -->
    <div v-if="showBlurbChooser" class="metadata-modal-overlay" @click="closeBlurbChooser">
      <div class="metadata-modal-container" @click.stop>
        <div class="metadata-modal-header">
          <div>
            <h2>Choose a description</h2>
            <p class="blurb-modal-subtitle">Multiple sources had different blurbs for this book — pick the one you prefer.</p>
          </div>
          <button class="close-button" type="button" @click="closeBlurbChooser">
            <i class="ri-close-line"></i>
          </button>
        </div>
        <div class="blurb-options">
          <button
            v-for="option in blurbOptions"
            :key="option.source + option.blurb.slice(0, 40)"
            class="blurb-option"
            :class="{ active: pendingBlurb === option.blurb }"
            type="button"
            @click="pickBlurb(option.blurb)"
          >
            <div class="blurb-option-source">
              <i class="ri-quill-pen-line"></i>
              {{ sourceLabel(option.source) }}
            </div>
            <p class="blurb-option-text">{{ option.blurb }}</p>
          </button>
        </div>
        <div class="blurb-modal-actions">
          <button class="btn-cancel" type="button" @click="closeBlurbChooser">Keep current</button>
        </div>
      </div>
    </div>

    <form @submit.prevent="saveBook" class="add-form">
      <!-- Media Section -->
      <div class="media-column">
        <!-- Cover Upload -->
        <div class="cover-container" @click="openCoverModal">
          <img v-if="coverPreview" :src="coverPreview" alt="Book Cover" class="cover-image" />
          <div v-else class="cover-placeholder">
            <i class="ri-image-add-line"></i>
            <span>Upload Cover</span>
          </div>
          <div class="cover-overlay" :class="{ 'active': coverPreview }">
            <i class="ri-camera-line"></i>
            <span>Tap to change cover</span>
          </div>
          <input 
            type="file" 
            ref="coverInput" 
            @change="handleCoverChange" 
            accept="image/*" 
            style="display: none" 
          />
        </div>

        <!-- Document Upload -->
        <div class="document-section">
          <div 
            class="document-dropzone" 
            :class="{ 'has-file': documentFile, 'is-processing': isProcessing }"
            @click="triggerDocumentInput"
          >
            <div class="dropzone-icon">
              <i v-if="isProcessing" class="ri-loader-4-line spinner"></i>
              <i v-else-if="documentFile" class="ri-file-text-fill text-success"></i>
              <i v-else class="ri-upload-cloud-2-line"></i>
            </div>
            <div class="doc-info">
              <span class="doc-title">{{ isProcessing ? 'Processing File...' : (documentFile ? documentFile.name : 'Select Book Document') }}</span>
              <span class="doc-subtitle">{{ documentFile && !isProcessing ? formatFileSize(documentFile.size) : supportedFormatsHint }}</span>
            </div>
          </div>
          <input
            type="file"
            ref="documentInput"
            @change="handleDocumentChange"
            :accept="documentAccept"
            style="display: none"
            required
          />
          <p v-if="extractionError" class="error-message">
            <i class="ri-error-warning-line"></i> {{ extractionError }}
          </p>
        </div>
      </div>

      <!-- Details Section -->
      <div class="details-column">
        <div v-if="newBook.format === 'pdf'" class="form-group"><label>This file is</label><DocumentTypePicker :model-value="newBook.documentType" @update:model-value="chooseDocumentType" /></div>
        <!-- Web Fetch CTA -->
        <div v-if="newBook.documentType === 'book'" class="fetch-metadata-card">
          <div class="fetch-info">
            <i class="ri-file-search-line"></i>
            <div>
              <strong>Auto-fill Details</strong>
              <p>Search the web to automatically fetch book covers, blurbs, and details.</p>
            </div>
          </div>
          <button type="button" class="btn-fetch" @click="fetchMetadata" :disabled="!newBook.title">
            Fetch Metadata
          </button>
        </div>

        <div class="form-row">
          <div class="form-group">
            <label for="title">Book Title <span class="required">*</span></label>
            <input 
              type="text" 
              id="title" 
              v-model="newBook.title" 
              required 
              class="form-input"
              placeholder="e.g. The Lord of the Rings"
            />
          </div>
          <div class="form-group">
            <label for="author">Author <span v-if="newBook.documentType === 'book'" class="required">*</span></label>
            <input 
              type="text" 
              id="author" 
              v-model="newBook.author" 
              :required="newBook.documentType === 'book'"
              class="form-input"
              placeholder="e.g. J.R.R. Tolkien"
            />
          </div>
        </div>

        <div class="form-group">
          <label for="blurb">Blurb / Description</label>
          <textarea 
            id="blurb" 
            v-model="newBook.blurb" 
            class="form-input textarea"
            placeholder="Book description..."
            rows="4"
          ></textarea>
        </div>

        <div v-if="newBook.documentType === 'book'" class="form-group">
          <label>Series membership</label>
          <SeriesMembershipPicker :model-value="bookKind" @update:model-value="setBookKind" />
        </div>

        <div class="form-row" v-if="newBook.documentType === 'book' && bookKind === 'series'">
          <div class="form-group">
            <label for="series">Series</label>
            <input 
              type="text" 
              id="series" 
              v-model="newBook.series" 
              placeholder="e.g. Middle-earth Universe"
              class="form-input"
            />
          </div>
          <div class="form-group">
            <label for="seriesInstallment">Number / Installment</label>
            <input
              type="text"
              id="seriesInstallment"
              v-model="newBook.seriesInstallment"
              placeholder="e.g. 1"
              class="form-input"
            />
          </div>
          <div class="form-group">
            <label for="seriesTotal">Total in Series</label>
            <input
              type="number"
              id="seriesTotal"
              v-model.number="newBook.seriesTotal"
              placeholder="e.g. 6"
              class="form-input"
              min="1"
            />
          </div>
        </div>

        <div v-if="newBook.documentType === 'book'" class="form-row">
          <div class="form-group">
            <label for="publishYear">Publish Year</label>
            <input 
              type="number" 
              id="publishYear" 
              v-model="newBook.publishYear" 
              placeholder="e.g. 1954"
              class="form-input"
            />
          </div>
          <div class="form-group genre-fields">
            <label for="genrePrimary">Primary genre</label>
            <input
              type="text"
              id="genrePrimary"
              v-model="genrePrimary"
              list="genre-suggestions"
              placeholder="e.g. Fantasy"
              class="form-input"
            />
            <label for="genreSecondary" class="genre-secondary-label">Secondary genres</label>
            <input
              type="text"
              id="genreSecondary"
              v-model="genreSecondary"
              placeholder="e.g. Adventure, Classics"
              class="form-input"
            />
            <datalist id="genre-suggestions">
              <option v-for="name in GENRE_SUGGESTIONS" :key="name" :value="name" />
            </datalist>
          </div>
        </div>

        <div class="form-row">
          <div class="form-group">
            <label for="status">Reading Status</label>
            <PagesSelect
              input-id="status"
              v-model="newBook.status"
              :options="['Unread', 'Reading', 'Read']"
            />
          </div>
        </div>

        <div v-if="settings.ratingSource === 'personal'" class="form-group">
          <label>Personal Rating</label>
          <PersonalRatingInput v-model="newBook.rating" />
        </div>

        <div v-if="newBook.documentType === 'personal'" class="form-group">
          <label>File created</label>
          <div class="form-input">{{ newBook.fileCreatedAt ? new Date(newBook.fileCreatedAt).toLocaleDateString() : 'Unavailable from phone records' }}</div>
        </div>

        <div v-else-if="newBook.documentType === 'book' && settings.ratingSource !== 'none'" class="form-group">
          <label class="web-review-label">{{ settings.ratingSource === 'storygraph' ? 'StoryGraph' : 'Goodreads' }} Rating</label>
          <div class="readonly-review">
            <BookRatingDisplay :book="newBook" show-empty />
          </div>
        </div>

        <div class="page-actions">
          <button type="submit" class="btn-primary" :disabled="!documentFile || isProcessing">
            <i class="ri-add-line" v-if="!isProcessing"></i>
            <i class="ri-loader-4-line spinner" v-else></i>
            {{ isProcessing ? 'Adding Book...' : 'Add Book to Library' }}
          </button>
        </div>
      </div>
    </form>
  </div>
</template>

<script setup>
import { useGenreFields, GENRE_SUGGESTIONS } from '~/composables/useGenreFields'
import { applySeriesChoice } from '~/utils/bookSeriesState'
import { ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { reconcileStatusProgress, useBooks } from '~/composables/useBooks'
import { useToast } from '~/composables/useToast'
import { useBookStorage } from '~/composables/useBookStorage'
import { fetchBookMetadataResults } from '~/composables/useBookMetadataSearch'
import { fetchCoverImageResults } from '~/composables/useCoverSearch'
import { propagateSeriesTotal } from '~/composables/useSeriesProgress'
import { isRemoteCoverUrl, useCoverImageCache } from '~/composables/useCoverImageCache'
import { usePagesSettings } from '~/composables/usePagesSettings'
import { withDocumentType } from '~/composables/useDocumentReview'
import { collectDocumentEvidence, createIntelligenceSnapshot } from '~/composables/documentIntelligence'
import { useDocumentIntelligenceStore } from '~/composables/useDocumentIntelligenceStore'
import { runDocumentIntelligence } from '~/composables/useDocumentIntelligence'
import { readPagesSettings } from '~/composables/usePagesSettings'
import PagesSelect from '~/components/shared/PagesSelect.vue'
import CoverImageModal from '~/components/shared/CoverImageModal.vue'
import GoodreadsRatingDisplay from '~/components/shared/GoodreadsRatingDisplay.vue'
import BookRatingDisplay from '~/components/shared/BookRatingDisplay.vue'
import PersonalRatingInput from '~/components/shared/PersonalRatingInput.vue'
import MultiStepLoader from '~/components/shared/MultiStepLoader.vue'
import DocumentTypePicker from '~/components/shared/DocumentTypePicker.vue'
import SeriesMembershipPicker from '~/components/shared/SeriesMembershipPicker.vue'
import MobileSettingsNav from './MobileSettingsNav.vue'

const router = useRouter()
const { addBook, books, updateBook } = useBooks()
const { addToast } = useToast()
const { saveBookContent } = useBookStorage()
const { cacheCoverImage } = useCoverImageCache()
const { settings } = usePagesSettings()
const extractedContent = ref(null)
const extractedTocTitles = ref([])
const extractedSource = ref(null)
const extractedTocItems = ref([])
const extractedPdfManifest = ref(null)
const typeChosenManually = ref(false)
const extractedEmbedded = ref({ title: '', author: '' })
const chooseDocumentType = (type) => { newBook.value.documentType = type; typeChosenManually.value = true }

const { genrePrimary, genreSecondary, loadGenres, applyResultGenres, commitGenres } = useGenreFields()
const newBook = ref({
  documentType: 'book',
  title: '',
  author: '',
  blurb: '',
  series: '',
  seriesInstallment: '',
  seriesTotal: null,
  publishYear: null,
  publisher: '',
  webReview: '',
  format: '',
  pages: 0,
  rating: 0,
  progress: 0,
  status: 'Unread',
  isFavourite: false,
  genre: ''
})

const coverPreview = ref(null)
// The cover built into the chosen file: "Restore Original" brings it back,
// and the saved book remembers it.
const fileCover = ref(null)
// When checked, applying a metadata result leaves the existing cover alone.
const keepCurrentCover = ref(false)
const documentFile = ref(null)
const coverInput = ref(null)
const documentInput = ref(null)
const isProcessing = ref(false)
const extractionError = ref(null)

const showMetadataModal = ref(false)
const isFetchingMetadata = ref(false)
const metadataResults = ref([])
const showMetadataProgress = ref(false)
const showCoverModal = ref(false)
const coverModalMode = ref('choice')
const isSearchingCovers = ref(false)
const coverOptions = ref([])
const bookKind = ref('unknown')
const seriesChoiceChanged = ref(false)

const createMetadataLoadingStates = () => [
  { id: 'core', text: 'Searching core metadata providers', status: 'pending' },
  { id: 'publisherName', text: 'Reading publisher names from book records', status: 'pending' },
  { id: 'publisherSearch', text: 'Finding real publisher book pages', status: 'pending' },
  { id: 'publisherScrape', text: 'Scraping publisher blurbs and cover images', status: 'pending' },
  { id: 'merge', text: 'Merging publisher results into choices', status: 'pending' },
]

const metadataLoadingStates = ref(createMetadataLoadingStates())

const resetMetadataProgress = () => {
  metadataLoadingStates.value = createMetadataLoadingStates()
}

const closeMetadataModal = () => {
  showMetadataModal.value = false
  if (!isFetchingMetadata.value) {
    showMetadataProgress.value = false
  }
}

const continueToMetadataResults = () => {
  showMetadataProgress.value = false
}

const updateMetadataProgress = (event) => {
  const index = metadataLoadingStates.value.findIndex((state) => state.id === event.id)
  if (index === -1) return
  const current = metadataLoadingStates.value[index]
  metadataLoadingStates.value[index] = {
    ...current,
    status: event.status,
    detail: event.detail || current.detail,
  }
}

watch(
  () => newBook.value.status,
  (status, previous) => {
    if (status === previous) return
    newBook.value.progress = reconcileStatusProgress(status, newBook.value.progress)
  },
)

const openCoverModal = () => {
  coverModalMode.value = 'choice'
  showCoverModal.value = true
}

const closeCoverModal = () => {
  showCoverModal.value = false
  coverModalMode.value = 'choice'
}

const triggerCoverInput = () => {
  closeCoverModal()
  coverInput.value?.click()
}
const triggerDocumentInput = () => documentInput.value.click()

const handleCoverChange = (event) => {
  const file = event.target.files[0]
  if (file) {
    const reader = new FileReader()
    reader.onload = (e) => { coverPreview.value = e.target.result }
    reader.readAsDataURL(file)
  }
}

const onCoverPhoto = (event) => {
  closeCoverModal()
  handleCoverChange(event)
}

const removeCover = () => {
  closeCoverModal()
  coverPreview.value = null
}

const restoreOriginalCover = () => {
  closeCoverModal()
  coverPreview.value = fileCover.value
}

let coverSearchRun = 0

const searchBookCovers = async () => {
  if (!newBook.value.title) {
    addToast('Enter a title before searching for covers.', 'error')
    return
  }

  coverModalMode.value = 'picker'
  isSearchingCovers.value = true
  coverOptions.value = []
  const run = ++coverSearchRun

  try {
    const found = await fetchCoverImageResults(
      newBook.value.title,
      newBook.value.author,
      newBook.value.publisher,
      { onImages: (images) => { if (run === coverSearchRun) coverOptions.value = images } },
    )
    if (run !== coverSearchRun) return
    coverOptions.value = found
    if (!coverOptions.value.length) {
      addToast('No cover images found on the web.', 'error')
    }
  } catch (error) {
    console.error('Failed to search covers:', error)
    if (run === coverSearchRun) addToast('Failed to search for cover images.', 'error')
  } finally {
    if (run === coverSearchRun) isSearchingCovers.value = false
  }
}

const selectBookCover = (imageUrl) => {
  // Close immediately so the user isn't waiting on the cache round-trip;
  // cache the cover in the background and swap to the local URL when it lands.
  closeCoverModal()
  coverPreview.value = imageUrl
  cacheCoverImage(imageUrl)
    .then((cached) => {
      if (cached) coverPreview.value = cached
    })
    .catch((error) => {
      console.warn('Cover caching failed:', error)
    })
}

const generateCoverPlaceholder = (title) => {
  const colors = getThemeCssVars([
    { name: '--color-book-cover-placeholder-one', fallback: '#8A2BE2' },
    { name: '--color-book-cover-placeholder-two', fallback: '#6A0DAD' },
    { name: '--color-book-cover-placeholder-three', fallback: '#9370DB' },
    { name: '--color-book-cover-placeholder-four', fallback: '#BA55D3' },
    { name: '--color-book-cover-placeholder-five', fallback: '#DDA0DD' },
  ])
  const hash = [...title].reduce((acc, c) => acc + c.charCodeAt(0), 0)
  const color = colors[hash % colors.length]
  const initial = title.trim()[0]?.toUpperCase() || '?'
  const displayTitle = title.length > 18 ? `${title.substring(0, 18)}...` : title
  const softText = getThemeCssVar('--color-book-cover-placeholder-text-soft', 'rgba(255,255,255,0.25)')
  const strongText = getThemeCssVar('--color-book-cover-placeholder-text-strong', 'rgba(255,255,255,0.65)')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="280"><rect width="200" height="280" fill="${color}"/><text x="100" y="130" font-family="serif" font-size="100" fill="${softText}" text-anchor="middle" dominant-baseline="middle">${initial}</text><text x="100" y="230" font-family="sans-serif" font-size="11" fill="${strongText}" text-anchor="middle">${displayTitle}</text></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

// Plain text is always accepted — it is not one of the two book formats the
// app-level choice governs. EPUB and PDF are offered only while enabled, and the
// check is repeated below because `accept` is a hint the file picker is free to
// ignore.
const enabledBookFormats = computed(() => settings.value.enabledFormats || ['epub', 'pdf'])
const documentAccept = computed(() => (
  [...enabledBookFormats.value.map((format) => `.${format}`), '.txt'].join(',')
))
const supportedFormatsHint = computed(() => `Supports ${documentAccept.value.split(',').join(', ')}`)

const handleDocumentChange = async (event) => {
  const file = event.target.files[0]
  if (!file) return

  const chosenExtension = file.name.split('.').pop().toLowerCase()
  if (['epub', 'pdf'].includes(chosenExtension) && !enabledBookFormats.value.includes(chosenExtension)) {
    extractionError.value = `${chosenExtension.toUpperCase()} files are turned off in Settings → Preferences.`
    event.target.value = ''
    return
  }

  extractionError.value = null
  documentFile.value = file
  extractedContent.value = null
  extractedTocTitles.value = []
  extractedSource.value = null
  extractedTocItems.value = []
  extractedPdfManifest.value = null
  const extension = file.name.split('.').pop().toLowerCase()
  newBook.value.format = extension
  newBook.value.sourceFileName = file.name
  typeChosenManually.value = false
  extractedEmbedded.value = { title: '', author: '' }
  newBook.value.documentType = extension === 'pdf' ? 'unclassified' : 'book'

  if (!newBook.value.title) {
    newBook.value.title = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]/g, ' ')
  }

  if (['txt', 'html', 'htm'].includes(extension)) {
    isProcessing.value = true
    const reader = new FileReader()
    reader.onload = (e) => {
      extractedContent.value = e.target.result
      isProcessing.value = false
    }
    reader.onerror = () => {
      extractionError.value = 'Could not read file.'
      isProcessing.value = false
    }
    reader.readAsText(file)

  } else if (extension === 'epub') {
    isProcessing.value = true
    try {
      const { extractEpub } = await import('~/composables/useEpubExtractor.js')
      const result = await extractEpub(file)
      extractedContent.value = result.content
      extractedSource.value = result.source ?? await file.arrayBuffer()
      extractedTocTitles.value = result.tocTitles ?? []
      newBook.value.pages = result.pages || 0
      // Auto-populate cover from the EPUB's embedded cover image if the user
      // hasn't already selected one manually.
      fileCover.value = result.cover || null
      if (result.cover && !coverPreview.value) {
        coverPreview.value = result.cover
      }
    } catch (err) {
      extractionError.value = `Could not extract EPUB content. The book will be added without in-app reading.`
    } finally {
      isProcessing.value = false
    }

  } else if (extension === 'pdf') {
    isProcessing.value = true
    try {
      const { extractPdf } = await import('~/composables/usePdfExtractor.js')
      const result = await extractPdf(file)
      extractedContent.value = result.content
      extractedSource.value = result.source ?? null
      extractedTocItems.value = result.tocItems ?? []
      extractedPdfManifest.value = result.pdfManifest ?? null
      newBook.value.pages = result.pages || 0
      extractedEmbedded.value = { title: result.embeddedTitle || '', author: result.embeddedAuthor || '' }
      if (!typeChosenManually.value) newBook.value.documentType = createIntelligenceSnapshot(
        collectDocumentEvidence({ format: 'pdf', fileName: file.name, content: result.content,
          pages: result.pages, tocItems: result.tocItems,
          embeddedTitle: result.embeddedTitle, embeddedAuthor: result.embeddedAuthor }),
      ).kind
    } catch (err) {
      extractionError.value = 'Could not extract PDF text. The book will be added without in-app reading.'
    } finally {
      isProcessing.value = false
    }

  }
}

const formatFileSize = (bytes) => {
  if (bytes === 0) return '0 Bytes'
  const k = 1024
  const sizes = ['Bytes', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
}

const fetchMetadata = async () => {
  if (!newBook.value.title) return;
  
  isFetchingMetadata.value = true;
  showMetadataProgress.value = true;
  showMetadataModal.value = true;
  metadataResults.value = [];
  resetMetadataProgress();

  try {
    metadataResults.value = await fetchBookMetadataResults(
      newBook.value.title,
      newBook.value.author,
      newBook.value.publisher,
      { onProgress: updateMetadataProgress },
    );
  } catch (error) {
    console.error('Failed to fetch metadata:', error);
    // Surface the real reason: a fixed string made every failure look
    // identical and impossible to report or diagnose.
    addToast(error?.message || 'Failed to fetch metadata from the web.', 'error');
  } finally {
    isFetchingMetadata.value = false;
  }
}

const showBlurbChooser = ref(false)
const blurbOptions = ref([])
const pendingBlurb = ref('')

const sourceLabel = (source, result = null) => {
  switch (source) {
    case 'googleBooks': return 'Google Books'
    case 'goodreads': return 'Goodreads'
    case 'openLibrary': return 'Open Library'
    case 'internetArchive': return 'Internet Archive'
    case 'kobo': return 'Kobo'
    case 'hardcover': return 'Hardcover'
    case 'wikidata': return 'Wikidata'
    case 'openAlex': return 'OpenAlex'
    case 'libraryOfCongress': return 'Library of Congress'
    case 'publisher': {
      const publisher = result?.publisherSource
      const name = publisher?.name
      const site = publisher?.site
      if (name && site) return `Publisher site: ${name} (${site})`
      if (site) return `Publisher site: ${site}`
      if (name) return `Publisher site: ${name}`
      return "Publisher's site"
    }
    default: return source
  }
}

const sourceTooltip = (source, result) => {
  if (source !== 'publisher') return sourceLabel(source, result)
  const publisher = result?.publisherSource
  const details = []
  if (publisher?.url) details.push(`Publisher page: ${publisher.url}`)
  if (publisher?.searchedName) details.push(`Found by searching publisher record: ${publisher.searchedName}`)
  return details.length ? details.join('\n') : sourceLabel(source, result)
}

const metadataSourceTags = (result) => {
  if (Array.isArray(result?.sourceTags) && result.sourceTags.length) return result.sourceTags
  const id = String(result?.googleId || '')
  if (id.startsWith('hc:')) return ['hardcover']
  if (id.startsWith('wd:')) return ['wikidata']
  if (id.startsWith('oa:')) return ['openAlex']
  if (id.startsWith('loc:')) return ['libraryOfCongress']
  if (id.startsWith('ia:')) return ['internetArchive']
  if (id.startsWith('/works/')) return ['openLibrary']
  if (id.startsWith('gb:')) return ['googleBooks']
  if (id.includes('goodreads.com')) return ['goodreads']
  if (id.includes('kobo.com')) return ['kobo']
  return []
}

const openBlurbChooser = (options) => {
  blurbOptions.value = options
  pendingBlurb.value = newBook.value.blurb
  showBlurbChooser.value = true
}

const closeBlurbChooser = () => {
  showBlurbChooser.value = false
  blurbOptions.value = []
}

const pickBlurb = (blurb) => {
  pendingBlurb.value = blurb
  newBook.value.blurb = blurb
  closeBlurbChooser()
  addToast('Description updated', 'success')
}

const selectMetadata = (result) => {
  newBook.value.title = result.title || newBook.value.title;
  newBook.value.author = result.author || newBook.value.author;
  newBook.value.blurb = result.blurb || newBook.value.blurb;
  newBook.value.publishYear = result.publishYear || newBook.value.publishYear;
  newBook.value.publisher = result.publisher || newBook.value.publisher;
  newBook.value.series = result.series || newBook.value.series;
  newBook.value.seriesInstallment = result.seriesInstallment || newBook.value.seriesInstallment;
  newBook.value.seriesTotal = result.seriesTotal ? Number(result.seriesTotal) : (newBook.value.seriesTotal || null);
  newBook.value.webReview = result.webReview || newBook.value.webReview;
  applyResultGenres(result);
  if (newBook.value.series || newBook.value.seriesInstallment) {
    bookKind.value = 'series';
  }

  // Close the metadata modal immediately — caching the cover image is async and was
  // making the user wait for the network round-trip before the modal dismissed.
  showMetadataModal.value = false;
  addToast('Metadata applied successfully', 'success');

  // Cache the cover in the background; the form preview updates whenever it lands.
  if (result.cover && !(keepCurrentCover.value && coverPreview.value)) {
    coverPreview.value = result.cover;
    cacheCoverImage(result.cover)
      .then((cached) => {
        if (cached) coverPreview.value = cached;
      })
      .catch((error) => {
        console.warn('Cover caching failed:', error);
      });
  }

  // If multiple sources had different blurbs for this book, give the user a choice.
  const options = Array.isArray(result.blurbOptions) ? result.blurbOptions : [];
  if (options.length > 1) {
    openBlurbChooser(options);
  }
}

const setBookKind = (value) => { bookKind.value = value; handleBookKindChange() }
const handleBookKindChange = () => {
  seriesChoiceChanged.value = true
  if (bookKind.value !== 'series') {
    newBook.value.series = ''
    newBook.value.seriesInstallment = ''
    newBook.value.seriesTotal = null
  }
}

const getPdfSourceForStorage = async () => {
  if (extractedSource.value) return extractedSource.value
  if (newBook.value.format === 'pdf' && documentFile.value) {
    return await documentFile.value.arrayBuffer()
  }
  return null
}

const saveBook = async () => {
  if (!documentFile.value || isProcessing.value) return
  
  isProcessing.value = true;
  const cachedCover = await cacheCoverImage(coverPreview.value);

  const evidence = collectDocumentEvidence({ format: newBook.value.format, fileName: documentFile.value.name,
    content: extractedContent.value, pages: newBook.value.pages, tocItems: extractedTocItems.value,
    embeddedTitle: extractedEmbedded.value.title, embeddedAuthor: extractedEmbedded.value.author })
  let bookToSave = withDocumentType({
    ...newBook.value,
    fileSize: Number(documentFile.value.size) > 0 ? Number(documentFile.value.size) : null,
    intelligence: createIntelligenceSnapshot(evidence, typeChosenManually.value ? newBook.value.documentType : null),
    progress: reconcileStatusProgress(newBook.value.status, newBook.value.progress),
    cover: cachedCover || generateCoverPlaceholder(newBook.value.title || 'Book'),
    ...(fileCover.value ? { originalCover: fileCover.value } : {}),
    // Kept so a lost cover file (cleared data, restore) can be downloaded again.
    coverSource: isRemoteCoverUrl(coverPreview.value) ? coverPreview.value : (newBook.value.coverSource || ''),
  }, newBook.value.documentType, { automatic: !typeChosenManually.value })
  
  if (bookKind.value !== 'series' || !bookToSave.series || bookToSave.series.trim() === '') {
    bookToSave.series = null
    bookToSave.seriesInstallment = null
    bookToSave.seriesTotal = null
  }
  
  try {
    bookToSave = applySeriesChoice(bookToSave, bookKind.value)
    commitGenres(bookToSave)
    const savedBook = await addBook(bookToSave);
    try { await useDocumentIntelligenceStore().saveEvidence(savedBook.id, evidence) }
    catch (error) { console.warn('[DocumentIntelligence] Evidence cache failed', error) }
    if (savedBook.series && Number(savedBook.seriesTotal) > 0) {
      await propagateSeriesTotal({
        seriesName: savedBook.series,
        seriesTotal: savedBook.seriesTotal,
        books: books.value,
        updateBook,
      });
    }
    const pdfSourceForStorage = bookToSave.format === 'pdf'
      ? await getPdfSourceForStorage()
      : extractedSource.value

    if ((extractedContent.value || pdfSourceForStorage) && savedBook?.id) {
      try {
        await saveBookContent(savedBook.id, {
          content: extractedContent.value,
          pages: savedBook.pages || 0,
          tocTitles: extractedTocTitles.value,
          source: pdfSourceForStorage,
          tocItems: extractedTocItems.value,
          format: savedBook.format || newBook.value.format,
          pdfTocChecked: (savedBook.format || newBook.value.format) === 'pdf',
          pdfTextMapVersion: (savedBook.format || newBook.value.format) === 'pdf' ? 2 : undefined,
          pdfManifest: extractedPdfManifest.value,
        });
      } catch (storageErr) {
        console.error('IndexedDB write failed:', storageErr);
        if (bookToSave.format === 'pdf' && pdfSourceForStorage) {
          try {
            await saveBookContent(savedBook.id, {
              content: null,
              pages: savedBook.pages || newBook.value.pages || 0,
              tocTitles: [],
              source: pdfSourceForStorage,
              tocItems: extractedTocItems.value,
              format: savedBook.format || newBook.value.format,
              pdfTocChecked: (savedBook.format || newBook.value.format) === 'pdf',
            });
            addToast('Book added. PDF pages were saved, but extracted text was too large to keep.', 'warning');
            router.push('/books');
            return;
          } catch (fallbackErr) {
            console.error('IndexedDB PDF fallback write failed:', fallbackErr);
          }
        }
        addToast('Book added, but content could not be saved for in-app reading.', 'warning');
        router.push('/books');
        return;
      }
    }

    if (savedBook.format === 'pdf') void runDocumentIntelligence(savedBook.id, { searchEnabled: readPagesSettings().metadataAutoFill === true }).catch((error) => console.warn('[DocumentIntelligence] Analysis will retry', error));
    addToast('Book added to library successfully', 'success');
    router.push('/books');
  } catch (error) {
    console.error('Save error:', error);
    addToast('Failed to add book to library', 'error');
  } finally {
    isProcessing.value = false;
  }
}
</script>

<style scoped>
/* Primary and secondary genre share one column. */
.genre-fields .genre-secondary-label {
  margin-top: 0.75rem;
}
.add-book-page {
  padding: 0rem;
  max-width: 1200px;
  margin: 0 auto;
}

.page-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 2.5rem;
}

.page-header h1 {
  font-size: 1.5rem;
  font-weight: 400;
  color: var(--color-text-primary);
  margin: 0 0 0.5rem 0;
  letter-spacing: -0.02em;
}

.subtitle {
  font-size: 1rem;
  color: var(--color-text-muted);
  margin: 0;
}

.btn-cancel {
  padding: 0.75rem 1.5rem;
  background: var(--color-surface-card);
  border: 1px solid var(--color-border-card);
  border-radius: 10px;
  color: var(--color-text-primary);
  font-weight: 400;
  cursor: pointer;
  transition: background-color 0.2s, border-color 0.2s;
}

.btn-cancel:hover {
  background: var(--color-surface-hover);
}

.add-form {
  display: grid;
  grid-template-columns: 320px 1fr;
  gap: 3rem;
  background: transparent;
  padding: 2.5rem;
  border-radius: 20px;
  border: 0;
  box-shadow: none;
}

.media-column {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

.cover-container {
  width: 100%;
  aspect-ratio: 2 / 3;
  border-radius: 12px;
  background: var(--color-surface-card);
  border: 2px dashed var(--color-border-card);
  position: relative;
  overflow: hidden;
  cursor: pointer;
  transition: all 0.2s;
  display: flex;
  align-items: center;
  justify-content: center;
}

.cover-container:hover {
  border-color: var(--color-border-focus);
  background: var(--color-surface-tertiary);
}

.cover-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.5rem;
  color: var(--color-text-muted);
}

.cover-placeholder i {
  font-size: 2.5rem;
}

.cover-placeholder span {
  font-size: 0.95rem;
  font-weight: 400;
}

.cover-image {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.cover-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.55rem;
  background: var(--color-background-overlay-strong);
  color: #fff;
  opacity: 0;
  transition: opacity 0.2s, background-color 0.2s;
  /* The container owns the tap; the overlay is signage. */
  pointer-events: none;
}

/* Always on once there IS a cover. A phone never hovers, so the only way to
   advertise that the artwork is tappable is to say so on top of it — tuned
   dark enough to read against any cover, light enough to see the art through. */
.cover-overlay.active {
  opacity: 1;
  background: rgba(15, 23, 42, 0.45);
}

.cover-container:hover .cover-overlay.active {
  background: rgba(15, 23, 42, 0.62);
}

.cover-overlay i {
  display: grid;
  width: 3.4rem;
  height: 3.4rem;
  place-items: center;
  border: 2px solid rgba(255, 255, 255, 0.85);
  border-radius: 50%;
  font-size: 1.8rem;
}

.cover-overlay span {
  font-size: 0.85rem;
  font-weight: 700;
  letter-spacing: 0.02em;
  text-align: center;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.45);
}

.document-dropzone {
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 1.25rem;
  background: var(--color-surface-card);
  border: 1px solid var(--color-border-card);
  border-radius: 12px;
  cursor: pointer;
  transition: background-color 0.2s, border-color 0.2s;
}

.document-dropzone:hover {
  border-color: var(--color-border-focus);
  background: var(--color-surface-hover);
}

.document-dropzone.has-file {
  background: var(--color-status-success-soft);
  border-color: var(--color-status-success-strong);
}

.document-dropzone.is-processing {
  background: var(--color-status-warning-soft);
  border-color: var(--color-status-warning-border);
  pointer-events: none;
}

.dropzone-icon {
  width: 48px;
  height: 48px;
  border-radius: 12px;
  background: var(--color-surface-tertiary);
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: var(--shadow-control-subtle);
  font-size: 1.5rem;
  color: var(--color-text-muted);
  flex-shrink: 0;
}

.text-success {
  color: var(--color-status-success-strong);
}

.doc-info {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.doc-title {
  font-size: 0.95rem;
  font-weight: 400;
  color: var(--color-text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.doc-subtitle {
  font-size: 0.8rem;
  color: var(--color-text-muted);
}

.error-message {
  margin-top: 0.5rem;
  font-size: 0.8rem;
  color: var(--color-status-danger-bright);
  display: flex;
  align-items: center;
  gap: 0.25rem;
}

.details-column {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

.fetch-metadata-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 1.25rem;
  background: var(--color-surface-card);
  border: 1px solid var(--color-brand-primary);
  border-radius: 12px;
  margin-bottom: 0.5rem;
}

.fetch-info {
  display: flex;
  align-items: center;
  gap: 1rem;
}

.fetch-info i {
  font-size: 2rem;
  color: var(--color-brand-primary);
}

.web-review-label {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.goodreads-svg-inline {
  width: 18px;
  height: 18px;
}

.fetch-info .goodreads-svg {
  width: 40px;
  height: 40px;
}

.fetch-info strong {
  display: block;
  font-size: 1rem;
  color: var(--color-text-primary);
}

.fetch-info p {
  margin: 0;
  font-size: 0.85rem;
  color: var(--color-text-muted);
}

.btn-fetch {
  padding: 0.75rem 1.5rem;
  background: var(--color-brand-primary);
  color: var(--color-text-on-brand);
  border: none;
  border-radius: 8px;
  font-weight: 400;
  cursor: pointer;
  transition: all 0.2s;
  box-shadow: var(--shadow-brand-button);
}

.btn-fetch:hover:not(:disabled) {
}

.btn-fetch:disabled {
  opacity: 0.5;
  cursor: not-allowed;
  filter: grayscale(100%);
  box-shadow: none;
}

.form-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1.5rem;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.form-group label {
  font-size: 0.9rem;
  font-weight: 400;
  color: var(--color-text-primary);
  display: flex;
  align-items: center;
  gap: 0.25rem;
}

.radio-group {
  display: flex;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.form-group .radio-option {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.8rem 1rem;
  background: var(--color-surface-secondary);
  border: 1px solid var(--color-border-card);
  border-radius: 10px;
  color: var(--color-text-secondary);
  cursor: pointer;
  transition: all 0.2s;
}

.form-group .radio-option:hover,
.form-group .radio-option.active {
  border-color: var(--color-border-focus);
  background: var(--color-surface-tertiary);
  color: var(--color-text-primary);
}

.form-group .radio-option input {
  accent-color: var(--color-brand-primary);
}

.required {
  color: var(--color-status-danger-bright);
}

.form-input {
  width: 100%;
  padding: 0.85rem 1rem;
  background: var(--color-surface-secondary);
  border: 1px solid var(--color-border-card);
  border-radius: 10px;
  font-size: 0.95rem;
  color: var(--color-text-primary);
  transition: all 0.2s;
  font-family: inherit;
}

.form-input.textarea {
  resize: vertical;
  min-height: 100px;
}

.form-input::placeholder {
  color: var(--color-text-muted);
}

.form-input:focus {
  outline: none;
  background: var(--color-surface-tertiary);
  border-color: var(--color-border-focus);
}

.select-wrapper {
  position: relative;
}

.custom-select {
  appearance: none;
  cursor: pointer;
  padding-right: 2.5rem;
}

.select-icon {
  position: absolute;
  right: 1rem;
  top: 50%;
  transform: translateY(-50%);
  color: var(--color-text-muted);
  pointer-events: none;
}

.readonly-review {
  padding: 1rem;
  background: var(--color-surface-secondary);
  border: 1px solid var(--color-border-subtle);
  border-radius: 10px;
  font-size: 0.95rem;
  color: var(--color-text-secondary);
  line-height: 1.5;
}






.readonly-review :deep(.goodreads-rating),
.metadata-info :deep(.goodreads-rating) {
  flex-wrap: wrap;
  row-gap: 0.25rem;
}

.page-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 1.5rem;
  padding-top: 2rem;
  border-top: 1px solid var(--color-border-card);
}

.btn-primary {
  display: flex;
  min-height: 50px;
  justify-content: center;
  align-items: center;
  gap: 0.5rem;
  padding: 0.85rem 2rem;
  background: var(--gradient-brand-primary);
  border: none;
  border-radius: 999px;
  color: var(--color-text-on-brand);
  font-weight: 400;
  font-size: 1rem;
  cursor: pointer;
  box-shadow: var(--shadow-brand-button);
  transition: transform 0.12s ease, background-color 0.15s ease;
}

/* Same press feedback as Start Reading. */
.btn-primary:active:not(:disabled) {
  transform: scale(0.97);
}

.btn-primary:hover:not(:disabled) {
}

.btn-primary:disabled {
  opacity: 0.7;
  cursor: not-allowed;
  filter: grayscale(100%);
}

.spinner {
  display: inline-block;
  animation: spin 0.85s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

/* Metadata Modal Styles */
.metadata-modal-overlay {
  position: fixed;
  inset: 0;
  background: var(--color-background-overlay-soft);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 3000;
  padding: 1rem;
}

.metadata-modal-container {
  background: var(--color-surface-primary);
  width: 100%;
  max-width: 600px;
  max-height: calc(100dvh - 24px);
  border-radius: 16px;
  display: flex;
  flex-direction: column;
  box-shadow: var(--shadow-modal);
  overflow: hidden;
}

.metadata-modal-body {
  min-height: 0;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
}

.metadata-modal-header {
  padding: 1.5rem;
  border-bottom: 1px solid var(--color-border-subtle);
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.metadata-modal-header h2 {
  margin: 0;
  font-size: 1.25rem;
  color: var(--color-text-primary);
}

.close-button {
  background: transparent;
  border: none;
  font-size: 1.5rem;
  color: var(--color-text-muted);
  cursor: pointer;
  padding: 0.25rem;
  border-radius: 6px;
}

.close-button:hover {
  background: var(--color-surface-secondary);
  color: var(--color-text-primary);
}

.metadata-loading, .metadata-empty {
  padding: 1.5rem;
  color: var(--color-text-muted);
}

.metadata-progress-actions {
  position: sticky;
  bottom: 0;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 1rem 1.5rem 1.25rem;
  border-top: 1px solid var(--color-border-subtle);
  background: var(--color-surface-primary);
}

.metadata-progress-summary {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: 0.9rem;
}

.metadata-continue-button {
  min-width: 110px;
  justify-content: center;
}

.metadata-results {
  padding: 1.5rem;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.metadata-card {
  display: flex;
  gap: 1.5rem;
  padding: 1rem;
  border: 1px solid var(--color-border-subtle);
  border-radius: 12px;
  cursor: pointer;
  transition: all 0.2s;
  background: var(--color-surface-primary);
}

.metadata-card:hover {
  border-color: var(--color-brand-primary);
  background: var(--color-surface-active);
  transform: translateY(-2px);
}

/* Blurb chooser */
.blurb-modal-subtitle {
  margin: 0.35rem 0 0;
  color: var(--color-text-muted);
  font-size: 0.85rem;
  line-height: 1.4;
}

.blurb-options {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 1.25rem 1.5rem;
  overflow-y: auto;
}

.blurb-option {
  text-align: left;
  padding: 1rem;
  background: var(--color-surface-card);
  border: 1px solid var(--color-border-card);
  border-radius: 10px;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  font-family: inherit;
  transition: background-color 0.2s, border-color 0.2s;
}

.blurb-option:hover {
  background: var(--color-surface-hover);
  border-color: var(--color-brand-primary);
}

.blurb-option.active {
  border-color: var(--color-brand-primary);
  background: var(--color-surface-hover);
}

.blurb-option-source {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.75rem;
  font-weight: 500;
  color: var(--color-brand-primary);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.blurb-option-text {
  margin: 0;
  font-size: 0.9rem;
  color: var(--color-text-secondary);
  line-height: 1.55;
  white-space: pre-wrap;
}

.blurb-modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.75rem;
  padding: 1rem 1.5rem 1.25rem;
  border-top: 1px solid var(--color-border-card);
}

.metadata-cover {
  width: 70px;
  height: 105px;
  flex-shrink: 0;
  object-fit: cover;
  border-radius: 6px;
  box-shadow: var(--shadow-control-subtle);
}

.metadata-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 0.25rem;
}

.metadata-info h4 {
  overflow-wrap: anywhere;
}

.metadata-source-tags {
  flex-wrap: wrap;
}

.metadata-info h4 {
  margin: 0;
  font-size: 1.1rem;
  color: var(--color-text-primary);
  line-height: 1.3;
}

.metadata-author {
  margin: 0;
  font-size: 0.95rem;
  color: var(--color-text-muted);
}

.metadata-source-tags {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
  margin: 0.2rem 0 0.1rem;
}

.metadata-source-tag {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  max-width: 100%;
  padding: 0.25rem 0.45rem;
  border: 1px solid var(--color-border-subtle);
  border-radius: 999px;
  background: var(--color-surface-secondary);
  color: var(--color-text-muted);
  font-size: 0.72rem;
  line-height: 1.15;
  white-space: nowrap;
}

.metadata-source-tag.publisher {
  border-color: var(--color-brand-primary);
  background: var(--color-brand-primary-faint);
  color: var(--color-brand-primary);
  white-space: normal;
  overflow-wrap: anywhere;
}

.metadata-source-tag i {
  font-size: 0.78rem;
  flex-shrink: 0;
}

.metadata-year, .metadata-series, .metadata-review {
  margin: 0;
  font-size: 0.85rem;
  color: var(--color-text-muted);
}

.metadata-review {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.add-form {
  grid-template-columns: 1fr;
  padding: 1.5rem;
}

/* Grid/flex children default to min-width:auto, so wide non-wrapping cards
   would push the form past the viewport. Allow the tracks to shrink. */
.media-column,
.details-column {
  min-width: 0;
}

.media-column {
  flex-direction: row;
}

.cover-container {
  width: 150px;
  flex-shrink: 0;
}

.document-section {
  flex: 1;
  min-width: 0;
}

/* minmax(0, 1fr) stops the track from growing to the 10-star row's
   min-content width (which otherwise overflows the viewport). */
.form-row {
  grid-template-columns: minmax(0, 1fr);
}

.form-group {
  min-width: 0;
}




.fetch-metadata-card {
  flex-direction: column;
  align-items: stretch;
  gap: 1rem;
}

.fetch-info {
  min-width: 0;
}

.btn-fetch {
  width: 100%;
  justify-content: center;
}

.add-book-page {
  padding: 1rem;
}

.media-column {
  flex-direction: column;
}

.cover-container {
  width: 200px;
  margin: 0 auto;
}

.page-header {
  flex-direction: column;
  gap: 1rem;
}
.keep-cover-option {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  margin-bottom: 4px;
  border-radius: 8px;
  background: var(--color-surface-secondary);
  color: var(--color-text-secondary);
  font-size: 0.85rem;
  cursor: pointer;
}

.keep-cover-option input {
  accent-color: var(--color-brand-primary);
}


/* "Update with web metadata" as an inset grouped card (iOS style): the
   description in a row with a tinted icon tile, and the action as a full-width
   tappable row under a hairline, in the brand tint. */
.fetch-metadata-card {
  display: grid;
  flex-direction: unset;
  align-items: stretch;
  gap: 0;
  padding: 0;
  overflow: hidden;
  border: 0;
  border-radius: 14px;
  background: var(--color-settings-group, var(--color-surface-secondary));
}

.fetch-info {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  padding: 14px 16px;
}

.fetch-info i {
  display: grid;
  flex: none;
  width: 36px;
  height: 36px;
  place-items: center;
  border-radius: 9px;
  background: var(--color-brand-primary-faint);
  color: var(--color-brand-primary);
  font-size: 20px;
}

.fetch-info strong {
  display: block;
  color: var(--color-text-primary);
  font-size: 16px;
  font-weight: 400 !important;
}

.fetch-info p {
  margin: 2px 0 0;
  color: var(--color-text-muted);
  font-size: 13px;
  line-height: 1.35;
}

.btn-fetch {
  display: flex;
  width: 100%;
  min-height: 46px;
  align-items: center;
  justify-content: center;
  position: relative;
  padding: 0 16px;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: var(--color-brand-primary);
  box-shadow: none;
  font-size: 16px;
  font-weight: 400 !important;
}

.btn-fetch:hover:not(:disabled) {
  transform: none;
  box-shadow: none;
}

.btn-fetch:active:not(:disabled) {
  background: var(--color-surface-hover);
}

.btn-fetch:disabled {
  color: var(--color-text-muted);
  opacity: 1;
}

/* A floating hairline over the action, inset from both edges, instead of a
   full-width rule; the action itself has no shape of its own. */
.btn-fetch::before {
  position: absolute;
  top: 0;
  right: 16px;
  left: 16px;
  height: 1px;
  background: var(--color-border-subtle);
  content: "";
}
</style>
