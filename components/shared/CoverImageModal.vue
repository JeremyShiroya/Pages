<template>
  <!-- Choice: an action sheet in the style of the book "more" sheet. Groups
       follow what an action does: get a new cover (most used first — a web
       search needs nothing from the user, then a file, then the camera), go
       back to the book's own cover, and last, apart and red, take it away. -->
  <Teleport to="body">
    <Transition name="cas" appear>
      <div v-if="visible && mode === 'choice'" class="cas-layer" data-accent-part="modals">
        <button type="button" class="cas-backdrop" aria-label="Close cover options" @click="$emit('close')"></button>
        <section
          ref="sheetRef"
          class="cas-sheet"
          role="dialog"
          aria-modal="true"
          aria-label="Change book cover"
          :style="dragOffset ? { transform: `translateY(${dragOffset}px)`, transition: 'none' } : undefined"
          @touchstart.passive="onTouchStart"
          @touchmove.passive="onTouchMove"
          @touchend="onTouchEnd"
          @touchcancel="onTouchEnd"
        >
          <span class="cas-grabber" aria-hidden="true"></span>
          <header class="cas-head">
            <img v-if="coverUrl" class="cas-cover" :src="coverUrl" alt="" />
            <span v-else class="cas-cover cas-cover-empty" aria-hidden="true"><i class="ri-book-2-line"></i></span>
            <div class="cas-head-copy">
              <p class="cas-title">Change Book Cover</p>
              <p class="cas-subtitle">{{ bookTitle || 'Choose how to update the cover' }}</p>
            </div>
          </header>

          <div v-for="group in groups" :key="group.id" class="cas-group" role="group" :aria-label="group.label">
            <button
              v-for="item in group.items"
              :key="item.action"
              type="button"
              class="cas-item"
              :class="{ destructive: item.destructive }"
              @click="choose(item.action)"
            >
              <i :class="item.icon" aria-hidden="true"></i>
              <span class="cas-item-copy">
                <span class="cas-item-label">{{ item.label }}</span>
                <span class="cas-item-hint">{{ item.hint }}</span>
              </span>
            </button>
          </div>
        </section>
      </div>
    </Transition>
  </Teleport>

  <!-- The camera opens through the system file chooser (capture), so no
       camera plugin is needed; the photo comes back like an upload. -->
  <input
    ref="cameraInput"
    class="cas-camera-input"
    type="file"
    accept="image/*"
    capture="environment"
    tabindex="-1"
    aria-hidden="true"
    @change="onPhoto"
  />

  <div v-if="visible && mode === 'picker'" class="cover-modal-overlay" data-accent-part="modals" @click="$emit('close')">
    <div class="cover-modal search-dialog-glass" @click.stop>
      <div class="cover-modal-header">
        <div>
          <h3>{{ searchInProgress && !visibleImages.length ? 'Searching for book covers' : 'Select Book Cover' }}</h3>
          <p v-if="searchInProgress && visibleImages.length">Found {{ visibleImages.length }} so far, still searching...</p>
          <p v-else-if="searchInProgress">{{ checkingImages ? 'Checking cover images...' : 'Searching the web for covers...' }}</p>
          <p v-else-if="visibleImages.length">Found {{ visibleImages.length }} cover options</p>
          <p v-else>No usable cover options found</p>
        </div>
        <button class="cover-modal-close" type="button" @click="$emit('close')">
          <i class="ri-close-line"></i>
        </button>
      </div>

      <div class="cover-modal-body">
        <div v-if="searchInProgress && !visibleImages.length" class="cover-picker-loading">
          <MultiStepLoader
            :loading="searchInProgress"
            :loading-states="coverLoadingStates"
            :duration="1300"
            :loop="false"
            eyebrow="Cover search in progress"
            detail="Checking catalog editions against the book title and author."
          />
        </div>

        <div v-else-if="visibleImages.length" class="cover-picker-grid">
          <button
            v-for="image in visibleImages"
            :key="image.url"
            class="cover-picker-item"
            type="button"
            :title="image.label"
            @click="$emit('select', image.url)"
          >
            <img :src="image.url" alt="Book cover option" loading="lazy" @error="markImageFailed(image.url)" />
            <span v-if="image.label" class="cover-picker-source" :title="image.label">
              <i class="ri-global-line"></i>
              {{ image.label }}
            </span>
            <span class="cover-picker-check">
              <i class="ri-check-line"></i>
            </span>
          </button>
        </div>

        <div v-else class="cover-empty" aria-live="polite">
          {{ checkingImages ? 'Checking cover images...' : 'No matching, usable covers found.' }}
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import MultiStepLoader from './MultiStepLoader.vue'

const props = defineProps({
  visible: { type: Boolean, default: false },
  mode: { type: String, default: 'choice' },
  loading: { type: Boolean, default: false },
  // Accepts either ["url", ...] (legacy) or [{ url, source, label }, ...] (current).
  images: { type: Array, default: () => [] },
  // The cover shown now and the book's title, for the sheet header.
  coverUrl: { type: String, default: '' },
  bookTitle: { type: String, default: '' },
  // Offered only when they would do something: a cover to remove, and an
  // original (the book file's own cover) that differs from the one shown.
  canRemove: { type: Boolean, default: false },
  canRestore: { type: Boolean, default: false },
})

const emit = defineEmits(['close', 'upload', 'search', 'select', 'photo', 'remove', 'restore'])

const groups = computed(() => [
  {
    id: 'new',
    label: 'New cover',
    items: [
      { action: 'search', icon: 'ri-global-line', label: 'Search Web', hint: 'Find covers using the book details' },
      { action: 'upload', icon: 'ri-image-add-line', label: 'Upload Cover', hint: 'Choose an image from this device' },
      { action: 'camera', icon: 'ri-camera-line', label: 'Take Photo', hint: 'Photograph a printed cover' },
    ],
  },
  ...(props.canRestore ? [{
    id: 'restore',
    label: 'Original',
    items: [{ action: 'restore', icon: 'ri-history-line', label: 'Restore Original', hint: 'Use the cover from the book file' }],
  }] : []),
  ...(props.canRemove ? [{
    id: 'remove',
    label: 'Remove',
    items: [{ action: 'remove', icon: 'ri-delete-bin-line', label: 'Remove Cover', hint: 'Show a plain title cover instead', destructive: true }],
  }] : []),
])

const sheetRef = ref(null)
const cameraInput = ref(null)

const choose = (action) => {
  if (action === 'camera') {
    // The sheet stays up until the photo comes back, then the page closes it.
    if (cameraInput.value) cameraInput.value.value = ''
    cameraInput.value?.click()
    return
  }
  emit(action)
}

const onPhoto = (event) => {
  if (event.target.files?.[0]) emit('photo', event)
}

// Pull the sheet down to dismiss it.
const dragOffset = ref(0)
let startY = null
const onTouchStart = (event) => { startY = event.touches[0].clientY }
const onTouchMove = (event) => {
  if (startY === null) return
  dragOffset.value = Math.max(0, event.touches[0].clientY - startY)
}
const onTouchEnd = () => {
  const height = sheetRef.value?.offsetHeight || 400
  if (dragOffset.value > Math.min(140, height * 0.3)) emit('close')
  dragOffset.value = 0
  startY = null
}

const onKey = (event) => { if (event.key === 'Escape') emit('close') }
watch(() => props.visible, (open) => {
  if (!import.meta.client) return
  if (open) {
    document.addEventListener('keydown', onKey)
    nextTick(() => sheetRef.value?.querySelector('.cas-item')?.focus({ preventScroll: true }))
  } else {
    document.removeEventListener('keydown', onKey)
  }
}, { immediate: true })
onBeforeUnmount(() => { if (import.meta.client) document.removeEventListener('keydown', onKey) })

const failedImages = ref(new Set())
const readyImages = ref(new Set())
const checkingImages = ref(false)
const searchInProgress = computed(() => props.loading || checkingImages.value)
let searchGeneration = 0

const coverLoadingStates = [
  { text: 'Searching book catalogs for matching editions' },
  { text: 'Checking Goodreads, Google Books, Open Library, and Kobo' },
  { text: 'Checking Apple Books and Hardcover' },
  { text: 'Removing unrelated and unavailable images' },
]

const normalizedImages = computed(() => props.images.map((image) => (
  typeof image === 'string'
    ? { url: image, source: 'unknown', label: '' }
    : image
)))

const visibleImages = computed(() => normalizedImages.value.filter((image) => readyImages.value.has(image.url) && !failedImages.value.has(image.url)))

const looksBlank = (image) => {
  if (image.naturalWidth < 90 || image.naturalHeight < 90) return true
  // A few providers return a successful image response containing only a
  // white/gray "image not available" tile. Canvas access is optional because
  // some catalog CDNs do not allow cross-origin pixel reads.
  try {
    const canvas = document.createElement('canvas')
    canvas.width = 24
    canvas.height = 36
    const context = canvas.getContext('2d', { willReadFrequently: true })
    context.drawImage(image, 0, 0, 24, 36)
    const pixels = context.getImageData(0, 0, 24, 36).data
    let pale = 0; let vivid = 0; let dark = 0
    for (let i = 0; i < pixels.length; i += 4) {
      const r = pixels[i]; const g = pixels[i + 1]; const b = pixels[i + 2]
      if (r > 170 && g > 170 && b > 170 && Math.max(r, g, b) - Math.min(r, g, b) < 18) pale++
      if (Math.max(r, g, b) - Math.min(r, g, b) > 35) vivid++
      if (Math.min(r, g, b) < 105) dark++
    }
    return pale > 24 * 36 * 0.88 && vivid < 8 && dark < 8
  } catch {
    return false
  }
}

const checkImage = (item, generation) => new Promise((resolve) => {
  const image = new Image()
  let settled = false
  const finish = (valid) => {
    if (settled) return
    settled = true
    clearTimeout(timeout)
    if (generation === searchGeneration) {
      if (valid) readyImages.value = new Set([...readyImages.value, item.url])
      else markImageFailed(item.url)
    }
    resolve()
  }
  const timeout = setTimeout(() => finish(false), 8000)
  image.onload = () => finish(!looksBlank(image))
  image.onerror = () => finish(false)
  image.src = item.url
})

// The list grows while the search runs, so each image is checked once, when
// it first appears. An empty list (or closing the picker) starts over.
let checkedUrls = new Set()
let pendingChecks = 0
watch(() => [props.images, props.visible, props.mode], () => {
  if (!import.meta.client || !props.visible || props.mode !== 'picker' || !props.images.length) {
    searchGeneration += 1
    checkedUrls = new Set()
    pendingChecks = 0
    failedImages.value = new Set()
    readyImages.value = new Set()
    checkingImages.value = false
    return
  }
  const generation = searchGeneration
  for (const item of normalizedImages.value) {
    if (checkedUrls.has(item.url)) continue
    checkedUrls.add(item.url)
    pendingChecks += 1
    checkingImages.value = true
    checkImage(item, generation).then(() => {
      if (generation !== searchGeneration) return
      pendingChecks -= 1
      if (!pendingChecks) checkingImages.value = false
    })
  }
}, { immediate: true, flush: 'sync' })

const markImageFailed = (url) => {
  const next = new Set(failedImages.value)
  next.add(url)
  failedImages.value = next
}
</script>

<style scoped>
.cover-modal-overlay {
  position: fixed;
  inset: 0;
  background: var(--color-background-overlay);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 3200;
  padding: 1rem;
}

.cover-modal {
  width: min(100%, 760px);
  max-height: 82vh;
  overflow: hidden;
  background: var(--color-surface-primary);
  border-radius: 16px;
  box-shadow: var(--shadow-modal);
  display: flex;
  flex-direction: column;
}

.cover-modal-header {
  flex: 0 0 auto;
  padding: 1.5rem;
  border-bottom: 1px solid var(--color-border-subtle);
  display: flex;
  justify-content: space-between;
  gap: 1rem;
}

/* Bounded scroll region so long cover result lists can scroll. */
.cover-modal-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
}

.cover-modal-header h3 {
  margin: 0;
  color: var(--color-text-primary);
  font-size: 1.2rem;
  font-weight: 400;
}

.cover-modal-header p {
  margin: 0.35rem 0 0;
  color: var(--color-text-muted);
  font-size: 0.9rem;
}

.cover-modal-close {
  width: 36px;
  height: 36px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
  font-size: 1.35rem;
}

.cover-modal-close:hover {
  background: var(--color-surface-secondary);
  color: var(--color-text-primary);
}

.cover-picker-loading,
.cover-empty {
  padding: 1.5rem;
}

.cover-empty {
  color: var(--color-text-muted);
}

.cover-picker-grid {
  padding: 1.5rem;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
  gap: 1rem;
}

.cover-picker-item {
  position: relative;
  border: 1px solid var(--color-border-subtle);
  border-radius: 10px;
  padding: 0;
  background: var(--color-surface-secondary);
  aspect-ratio: 2 / 3;
  overflow: hidden;
  cursor: pointer;
}

.cover-picker-item img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.cover-picker-check {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  background: var(--color-background-overlay-soft);
  color: #fff;
  opacity: 0;
  transition: opacity 0.2s;
  font-size: 1.5rem;
}

.cover-picker-item:hover .cover-picker-check {
  opacity: 1;
}

.cover-picker-source {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.35rem 0.55rem;
  background: linear-gradient(to top, rgba(0, 0, 0, 0.85), rgba(0, 0, 0, 0.45) 70%, transparent);
  color: #fff;
  font-size: 0.7rem;
  font-weight: 500;
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  pointer-events: none;
}

.cover-picker-source i {
  font-size: 0.8rem;
  flex-shrink: 0;
  opacity: 0.85;
}

/* ---- Choice sheet: the same look as BookActionSheet ---- */
.cas-camera-input {
  position: fixed;
  left: -100px;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}

.cas-layer,
.cas-layer :is(button, span, p) {
  font-weight: 400 !important;
}

.cas-layer {
  --cas-bg: #f2f2f7;
  --cas-text: #000;
  --cas-muted: #8a8a8e;
  --cas-line: rgba(60, 60, 67, 0.16);
  --cas-press: rgba(60, 60, 67, 0.1);
  --cas-tint: var(--color-brand-primary);
  --cas-destructive: #ff3b30;
  position: fixed;
  inset: 0;
  z-index: 3200;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  font-family: var(--mobile-font-family, inherit);
}

:global(html[data-theme="dark"] .cas-layer) {
  --cas-bg: #1c1c1e;
  --cas-text: #fff;
  --cas-muted: #98989f;
  --cas-line: rgba(84, 84, 88, 0.55);
  --cas-press: rgba(255, 255, 255, 0.08);
  --cas-destructive: #ff453a;
}

.cas-backdrop {
  position: absolute;
  inset: 0;
  border: 0;
  background: rgba(0, 0, 0, 0.32);
}

.cas-sheet {
  position: relative;
  width: 100%;
  max-height: 88vh;
  overflow-y: auto;
  padding: 0 0 calc(18px + env(safe-area-inset-bottom));
  border-radius: 20px 20px 0 0;
  background: var(--cas-bg);
  color: var(--cas-text);
  transition: transform 0.2s ease;
  overscroll-behavior: contain;
}

.cas-grabber {
  display: block;
  width: 36px;
  height: 5px;
  margin: 6px auto 0;
  border-radius: 999px;
  background: color-mix(in srgb, var(--cas-muted) 55%, transparent);
}

.cas-head {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 20px 19px 18px;
}

.cas-cover {
  flex: none;
  width: 44px;
  height: 66px;
  border-radius: 6px;
  object-fit: cover;
  background: var(--cas-press);
}

.cas-cover-empty {
  display: grid;
  place-items: center;
  color: var(--cas-muted);
  font-size: 20px;
}

.cas-head-copy {
  min-width: 0;
}

.cas-title {
  margin: 0;
  font-size: 17px;
  line-height: 1.25;
}

.cas-subtitle {
  overflow: hidden;
  margin: 3px 0 0;
  color: var(--cas-muted);
  font-size: 14px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cas-group {
  display: grid;
  padding: 7px 0;
  border-top: 1px solid var(--cas-line);
}

.cas-item {
  display: flex;
  align-items: center;
  gap: 15px;
  min-height: 54px;
  padding: 6px 19px;
  border: 0;
  background: transparent;
  color: var(--cas-text);
  cursor: pointer;
  font: inherit;
  text-align: left;
  -webkit-tap-highlight-color: transparent;
}

.cas-item:active {
  background: var(--cas-press);
}

.cas-item:focus-visible {
  outline: 2px solid var(--cas-tint);
  outline-offset: -2px;
}

.cas-item i {
  width: 22px;
  color: var(--cas-tint);
  font-size: 22px;
  line-height: 1;
  text-align: center;
}

.cas-item-copy {
  display: grid;
  gap: 1px;
  min-width: 0;
}

.cas-item-label {
  font-size: 17px;
}

.cas-item-hint {
  color: var(--cas-muted);
  font-size: 13px;
}

.cas-item.destructive .cas-item-label,
.cas-item.destructive i {
  color: var(--cas-destructive);
}

/* Wide screens: the same sheet, as a centred card. */
@media (min-width: 768px) {
  .cas-layer {
    align-items: center;
    padding: 1rem;
  }

  .cas-sheet {
    width: min(100%, 420px);
    border-radius: 20px;
    padding-bottom: 12px;
  }

  .cas-grabber {
    display: none;
  }
}

.cas-enter-active,
.cas-leave-active {
  transition: opacity 0.22s ease;
}

.cas-enter-active .cas-sheet,
.cas-leave-active .cas-sheet {
  transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1);
}

.cas-enter-from,
.cas-leave-to {
  opacity: 0;
}

.cas-enter-from .cas-sheet,
.cas-leave-to .cas-sheet {
  transform: translateY(100%);
}
</style>
