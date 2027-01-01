<template>
  <!-- Minimal (Preferences → Books → Grid style): a plain row with the cover,
       the title, the author and a more button that opens the book's usual
       options sheet. -->
  <article
    v-if="variant === 'minimal'"
    class="minimal-book-row"
    :class="{ selectable, selected, unavailable }"
    :aria-label="unavailable ? `${book.title}, not in your library` : undefined"
    @click="onCardClick"
  >
    <span class="minimal-cover">
      <img :src="coverUrl" alt="" loading="lazy" @error="handleCoverError" />
      <i v-if="selectable" class="minimal-check" :class="selected ? 'ri-checkbox-circle-fill' : 'ri-checkbox-blank-circle-line'" aria-hidden="true"></i>
    </span>
    <span class="minimal-text">
      <span class="minimal-title">{{ book.title }}</span>
      <span class="minimal-author">{{ book.author || 'Unknown author' }}</span>
    </span>
    <button
      v-if="!selectable && !unavailable && !restoreOnly"
      type="button"
      class="minimal-more"
      :aria-label="`Options for ${book.title}`"
      @click.stop="openSheet"
    >
      <i class="ri-more-2-fill" aria-hidden="true"></i>
    </button>
    <BookActionSheet
      v-if="sheetMounted"
      :open="sheetOpen"
      :book="book"
      :cover-url="coverUrl"
      :in-playlist="inPlaylist"
      :shareable="shareable"
      @close="sheetOpen = false"
      @action="runMenuAction"
      @cover-error="handleCoverError"
    />
    <ShareCardSheet v-if="shareCardMounted" :open="shareCardOpen" :book="book" :cards="BOOK_CARDS" @close="shareCardOpen = false" />
    <Teleport v-if="convertPrompt" to="body">
      <ConvertToEpubConfirm :book="book" @close="convertPrompt = false" @confirm="startConversion" />
    </Teleport>
  </article>
  <article
    v-else
    ref="cardElement"
    class="library-book-card"
    :class="{ 'no-backdrop': cardBackground === 'blank', selectable, selected, unavailable, 'tablet-card': isTablet, 'compact-actions': effectiveCollapseActions && !restoreOnly }"
    :aria-label="unavailable ? `${book.title}, not in your library` : undefined"
    @click="onCardClick"
  >

    <template v-if="cardBackground !== 'blank'">
      <div class="card-background" :style="{ backgroundImage: `url(${coverUrl})` }"></div>
      <div class="card-overlay"></div>
    </template>

    <div v-if="showActionMenu" class="card-more-wrap">
      <button
        ref="moreButtonElement"
        type="button"
        class="card-more-button"
        aria-label="Book options"
        :aria-expanded="menuOpen"
        @click.stop="toggleMenu"
      >
        <i class="ri-more-2-fill"></i>
      </button>
    </div>
    <Teleport to="body">
      <div
        v-if="menuOpen"
        ref="menuElement"
        class="card-more-menu"
        role="menu"
        :style="menuStyle"
        @pointerdown.stop
        @click.stop
      >
        <button type="button" role="menuitem" @click="runMenuAction('favourite')">
          <i :class="book.isFavourite ? 'ri-heart-fill favourite-heart-icon' : 'ri-heart-line'"></i>
          <span>{{ book.isFavourite ? 'Remove favourite' : 'Favourite' }}</span>
        </button>
        <button type="button" role="menuitem" @click="runMenuAction('playlist')">
          <i :class="inPlaylist ? 'ri-play-list-2-fill' : 'ri-play-list-2-line'"></i>
          <span>Add to playlist</span>
        </button>
        <button type="button" role="menuitem" @click="runMenuAction('edit')">
          <i class="ri-edit-line"></i><span>Edit book</span>
        </button>
        <button type="button" role="menuitem" @click="runMenuAction('analytics')">
          <i class="ri-bar-chart-line"></i><span>View Analytics</span>
        </button>
        <button type="button" role="menuitem" @click="runMenuAction('search')">
          <i class="ri-search-line"></i><span>Search in book</span>
        </button>
        <button type="button" role="menuitem" @click="runMenuAction('hide')">
          <i class="ri-eye-off-line"></i><span>Hide book</span>
        </button>
        <button v-if="shareable" type="button" role="menuitem" @click="runMenuAction('share')">
          <i class="ri-share-line"></i><span>Share book</span>
        </button>
        <button type="button" class="danger" role="menuitem" @click="runMenuAction('delete')">
          <i class="ri-delete-bin-line"></i><span>Delete book</span>
        </button>
      </div>
    </Teleport>
    <BookActionSheet
      v-if="sheetMounted"
      :open="sheetOpen"
      :book="book"
      :cover-url="coverUrl"
      :in-playlist="inPlaylist"
      :shareable="shareable"
      @close="sheetOpen = false"
      @action="runMenuAction"
      @cover-error="handleCoverError"
    />
    <ShareCardSheet v-if="shareCardMounted" :open="shareCardOpen" :book="book" :cards="BOOK_CARDS" @close="shareCardOpen = false" />
    <Teleport v-if="convertPrompt" to="body">
      <ConvertToEpubConfirm :book="book" @close="convertPrompt = false" @confirm="startConversion" />
    </Teleport>

    <div class="card-cover">
      <img :src="coverUrl" :alt="book.title" @error="handleCoverError" />
      <div v-if="!unavailable" class="cover-actions">
        <button
          type="button"
          class="play-button"
          :class="{ active: active }"
          title="Read aloud"
          @click.stop="emit('play', book)"
        >
          <i :class="active ? 'ri-pause-fill' : 'ri-play-fill'"></i>
        </button>
      </div>
    </div>

    <div class="card-info">
      <h3 :title="book.title">{{ truncateWords(book.title, 7) }}</h3>
      <p class="card-author">
        {{ book.author || 'Unknown author' }}
        <span v-if="book.publishYear">&bull; {{ book.publishYear }}</span>
      </p>
      <p class="card-series" :class="{ standalone: !book.series }">
        {{ seriesDisplayLabel(book) }}
      </p>

      <div v-if="cardGenre" class="card-genre" :title="`Genre: ${cardGenre}`">
        <i class="ri-price-tag-3-line"></i>
        <span>{{ cardGenre }}</span>
      </div>

      <p v-if="unavailable" class="card-unavailable">Not in your library</p>
      <div v-else class="card-progress" title="Reading progress">
        <BookProgressDisplay :progress="book.progress" compact />
      </div>

      <div v-if="!unavailable && settings.ratingSource !== 'none'" class="goodreads-row">
        <BookRatingDisplay :book="book" compact show-empty />
      </div>

      <!-- Restore-only: the Hidden Books screen has exactly one thing to do
           with a book, and favourite/playlist/edit/delete would all act on
           something the user cannot currently see. -->
      <div v-if="restoreOnly" class="card-actions">
        <button type="button" class="action-button restore" title="Restore book" @click.stop="emit('restore', book)">
          <i class="ri-eye-line"></i>
          <span class="restore-label">Restore</span>
        </button>
      </div>

      <div v-else-if="!effectiveCollapseActions && !unavailable" class="card-actions">
        <button
          type="button"
          class="action-button"
          :class="{ active: book.isFavourite }"
          title="Favourite"
          @click.stop="emit('favourite', book)"
        >
          <i :class="book.isFavourite ? 'ri-heart-fill favourite-heart-icon' : 'ri-heart-line'"></i>
        </button>
        <button
          type="button"
          class="action-button"
          :class="{ 'in-playlist': inPlaylist }"
          title="Add to playlist"
          @click.stop="emit('playlist', book)"
        >
          <i :class="inPlaylist ? 'ri-play-list-2-fill' : 'ri-play-list-2-line'"></i>
        </button>
        <button type="button" class="action-button" title="Edit book" @click.stop="emit('edit', book)">
          <i class="ri-edit-line"></i>
        </button>
        <button type="button" class="action-button" title="Hide book" @click.stop="emit('hide', book)">
          <i class="ri-eye-off-line"></i>
        </button>
        <button v-if="shareable" type="button" class="action-button" title="Share book" @click.stop="emit('share', book)">
          <i class="ri-share-line"></i>
        </button>
        <button type="button" class="action-button delete" title="Delete book" @click.stop="emit('delete', book)">
          <i class="ri-delete-bin-line"></i>
        </button>
      </div>
    </div>
  </article>
</template>

<script>
import { computed as sharedComputed } from 'vue'

// Shared by every card. Generated placeholder covers read seven theme colours
// through getComputedStyle; cached per title and theme they are built once
// instead of on every mount.
const placeholderCache = new Map()
// One set of playlist book ids for the whole library, instead of each card
// scanning every playlist for itself.
let playlistIdSet = null
const sharedPlaylistIds = (collections) => {
  playlistIdSet ||= sharedComputed(() => new Set(
    (collections.value || []).flatMap((playlist) => (playlist.bookIds || []).map(String)),
  ))
  return playlistIdSet.value
}
</script>

<script setup>
import { seriesDisplayLabel } from '~/utils/bookSeriesState'
import { primaryGenre } from '~/utils/genreIntelligence'
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import BookProgressDisplay from './BookProgressDisplay.vue'
import BookRatingDisplay from './BookRatingDisplay.vue'
import BookActionSheet from './BookActionSheet.vue'
import ConvertToEpubConfirm from './ConvertToEpubConfirm.vue'
import ShareCardSheet from './ShareCardSheet.vue'
import { BOOK_CARDS } from '~/utils/shareCards'
import { usePagesSettings } from '~/composables/usePagesSettings'
import { useDeviceArchitecture } from '~/composables/useDeviceArchitecture'
import { useRouter } from 'vue-router'

const props = defineProps({
  book: {
    type: Object,
    required: true,
  },
  active: {
    type: Boolean,
    default: false,
  },
  // 'blur' shows the blurred cover backdrop (default); 'blank' hides it.
  cardBackground: {
    type: String,
    default: 'blur',
  },
  // Multi-select, driven by the page that owns the grid.
  selectable: {
    type: Boolean,
    default: false,
  },
  selected: {
    type: Boolean,
    default: false,
  },
  // Hidden Books view: swap the whole action row for a single Restore.
  restoreOnly: {
    type: Boolean,
    default: false,
  },
  // Books list view can collapse the five secondary actions into a More menu.
  collapseActions: {
    type: Boolean,
    default: false,
  },
  shareable: {
    type: Boolean,
    default: false,
  },
  unavailable: {
    type: Boolean,
    default: false,
  },
  // 'card' (default) or 'minimal': a cover + title + author row.
  variant: {
    type: String,
    default: 'card',
  },
})

const emit = defineEmits([
  'open', 'play', 'favourite', 'playlist', 'edit', 'hide', 'share', 'delete', 'restore', 'toggle-select',
])
const router = useRouter()
const { settings } = usePagesSettings()
const { isTablet } = useDeviceArchitecture()
const effectiveCollapseActions = computed(() => props.collapseActions || isTablet.value)
// The card tag names one genre: the primary. Secondary genres live on the
// book's own page.
const cardGenre = computed(() => primaryGenre(props.book))

// While selecting, a tap anywhere on the card picks it rather than opening it.
const onCardClick = () => {
  // A suggested installment the library does not own still opens — its own
  // detail page — but never joins a selection.
  if (props.unavailable) {
    if (!props.selectable) emit('open', props.book)
    return
  }
  if (props.selectable) emit('toggle-select', props.book)
  else emit('open', props.book)
}

// Whether this book sits in any playlist, so the playlist icon can fill the
// way the favourite heart does. Reactive on the shared collections list, so
// adding/removing in the sheet updates every card at once.
const libraryCollections = useState('library:collections', () => [])
const inPlaylist = computed(() => sharedPlaylistIds(libraryCollections).has(String(props.book.id)))
const cardElement = ref(null)
const moreButtonElement = ref(null)
const menuElement = ref(null)
const menuOpen = ref(false)
const menuStyle = ref({})
const showActionMenu = computed(() => effectiveCollapseActions.value && !props.restoreOnly && !props.selectable && !props.unavailable)

// Phones open the same Apple-style action sheet as the book detail page;
// tablets keep the anchored dropdown below.
const sheetOpen = ref(false)
// Mounted on first use only, so a long list doesn't carry a sheet per card.
const sheetMounted = ref(false)

const openSheet = () => {
  sheetMounted.value = true
  sheetOpen.value = true
}

const toggleMenu = async () => {
  if (!isTablet.value) {
    sheetMounted.value = true
    sheetOpen.value = true
    return
  }
  if (menuOpen.value) {
    menuOpen.value = false
    return
  }
  const rect = moreButtonElement.value?.getBoundingClientRect()
  if (!rect) return
  menuOpen.value = true
  await nextTick()
  const menuHeight = menuElement.value?.offsetHeight || 250
  const safeBottom = 88
  const belowTop = rect.bottom + 7
  const availableBelow = window.innerHeight - safeBottom - belowTop
  const availableAbove = rect.top - 12
  const top = availableBelow >= menuHeight || availableBelow >= availableAbove
    ? Math.min(belowTop, window.innerHeight - safeBottom - menuHeight)
    : Math.max(12, rect.top - menuHeight - 7)
  menuStyle.value = {
    top: `${Math.max(12, top)}px`,
    right: `${Math.max(12, window.innerWidth - rect.right)}px`,
  }
}

const convertPrompt = ref(false)
// Mounted on first use, so a long library does not carry a sheet per book.
const shareCardMounted = ref(false)
const shareCardOpen = ref(false)
const startConversion = () => {
  convertPrompt.value = false
  router.push({ path: '/settings/convert', query: { book: props.book.id } })
}

const runMenuAction = (action) => {
  menuOpen.value = false
  if (action === 'convert') { convertPrompt.value = true; return }
  if (action === 'share-card') { shareCardMounted.value = true; shareCardOpen.value = true; return }
  if (action === 'analytics') return router.push(`/analytics/${props.book.id}`)
  if (action === 'search') return router.push(`/search/${encodeURIComponent(props.book.id)}`)
  emit(action, props.book)
}

const closeMenuOutside = (event) => {
  if (
    menuOpen.value
    && !cardElement.value?.contains(event.target)
    && !menuElement.value?.contains(event.target)
  ) menuOpen.value = false
}

const closeMenu = () => { menuOpen.value = false }

watch(showActionMenu, (visible) => {
  if (!visible) menuOpen.value = false
})

// The dismiss listeners exist only while this card's menu is open. Attached on
// mount, a 300-book library carried ~900 global listeners — including a
// capture-phase scroll handler per card that ran on every scroll frame — and
// paid to add and remove them all on each page switch.
const menuListeners = (attach) => {
  const method = attach ? 'addEventListener' : 'removeEventListener'
  document[method]('pointerdown', closeMenuOutside)
  window[method]('scroll', closeMenu, true)
  window[method]('resize', closeMenu)
}
watch(menuOpen, (open) => menuListeners(open))
onUnmounted(() => { if (menuOpen.value) menuListeners(false) })
const generateCoverPlaceholder = (title) => {
  const safeTitle = String(title || 'Book')
  const root = document.documentElement.dataset
  const cacheKey = `${root.theme}|${root.appBackground}|${root.darkAppBackground}|${safeTitle}`
  const cached = placeholderCache.get(cacheKey)
  if (cached) return cached
  const url = buildCoverPlaceholder(safeTitle)
  if (placeholderCache.size > 2000) placeholderCache.clear()
  placeholderCache.set(cacheKey, url)
  return url
}

const buildCoverPlaceholder = (safeTitle) => {
  const colors = getThemeCssVars([
    { name: '--color-book-cover-placeholder-one', fallback: '#8A2BE2' },
    { name: '--color-book-cover-placeholder-two', fallback: '#6A0DAD' },
    { name: '--color-book-cover-placeholder-three', fallback: '#9370DB' },
    { name: '--color-book-cover-placeholder-four', fallback: '#BA55D3' },
    { name: '--color-book-cover-placeholder-five', fallback: '#DDA0DD' },
  ])
  const hash = [...safeTitle].reduce((total, character) => total + character.charCodeAt(0), 0)
  const color = colors[hash % colors.length]
  const initial = safeTitle.trim()[0]?.toUpperCase() || '?'
  const softText = getThemeCssVar('--color-book-cover-placeholder-text-soft', 'rgba(255,255,255,0.25)')
  const strongText = getThemeCssVar('--color-book-cover-placeholder-text-strong', 'rgba(255,255,255,0.65)')
  const displayTitle = safeTitle.length > 18 ? `${safeTitle.substring(0, 18)}...` : safeTitle
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="280"><rect width="200" height="280" fill="${color}"/><text x="100" y="130" font-family="serif" font-size="100" fill="${softText}" text-anchor="middle" dominant-baseline="middle">${initial}</text><text x="100" y="230" font-family="sans-serif" font-size="11" fill="${strongText}" text-anchor="middle">${displayTitle}</text></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

const coverUrl = computed(() => props.book.cover || generateCoverPlaceholder(props.book.title))
const handleCoverError = (event) => {
  // An on-device copy that has gone missing falls back to its remote source
  // once before the generated placeholder.
  const remote = props.book.coverRemote
  if (remote && event.target.dataset.triedRemote !== '1' && event.target.src !== remote) {
    event.target.dataset.triedRemote = '1'
    event.target.src = remote
    return
  }
  event.target.src = generateCoverPlaceholder(props.book.title)
}

const truncateWords = (value, limit) => {
  const words = String(value || '').trim().split(/\s+/).filter(Boolean)
  return words.length > limit ? `${words.slice(0, limit).join(' ')}...` : words.join(' ')
}

</script>

<style scoped>
/* ── Minimal row ─────────────────────────────────────────────────────── */
.minimal-book-row {
  position: relative;
  display: flex;
  align-items: center;
  gap: 16px;
  min-height: 112px;
  padding: 10px 0;
  color: var(--color-text-primary);
  cursor: pointer;
}

/* Hairline under each row, starting at the text like an iOS list. */
.minimal-book-row::after {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 76px;
  height: 1px;
  background: color-mix(in srgb, var(--color-text-primary) 10%, transparent);
  content: "";
}

.minimal-cover {
  position: relative;
  flex: 0 0 60px;
  width: 60px;
  aspect-ratio: 2 / 3;
  overflow: hidden;
  border-radius: 8px;
  background: var(--color-settings-group);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.12);
}

.minimal-cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.minimal-check {
  position: absolute;
  right: 4px;
  bottom: 4px;
  color: #fff;
  font-size: 20px;
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.45);
}

.minimal-book-row.selected .minimal-check {
  color: var(--color-brand-primary);
  text-shadow: none;
}

.minimal-text {
  display: grid;
  flex: 1 1 auto;
  gap: 3px;
  min-width: 0;
}

.minimal-title,
.minimal-author {
  overflow: hidden;
  font-weight: 400 !important;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.minimal-title {
  color: var(--color-text-primary);
  font-size: 1.12rem;
  line-height: 1.25;
}

.minimal-author {
  color: var(--color-text-muted);
  font-size: 0.98rem;
}

.minimal-more {
  display: grid;
  flex: 0 0 auto;
  width: 40px;
  height: 40px;
  margin-right: -8px;
  padding: 0;
  place-items: center;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--color-text-primary);
  font-size: 1.3rem;
}

.minimal-more:active {
  background: color-mix(in srgb, var(--color-text-primary) 8%, transparent);
}

.minimal-book-row.unavailable .minimal-cover {
  opacity: 0.55;
}

.library-book-card {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: flex-start;
  gap: 1.25rem;
  width: 100%;
  min-height: 276px;
  height: 100%;
  overflow: hidden;
  padding: 1.25rem;
  border: 1px solid var(--color-border-on-image);
  border-radius: 16px;
  color: #fff;
  cursor: pointer;
  transition: transform 0.3s ease, border-color 0.3s ease, box-shadow 0.3s ease;
}

.library-book-card:hover {
  z-index: 2;
  transform: translateY(-4px);
  border-color: var(--color-border-on-image-strong);
  box-shadow: var(--shadow-card-hover);
}

/* Blank background: a plain solid card. Remap the on-image text colours to the
   normal text colours so everything stays readable without the dark backdrop. */
/* Selection mode. A picked book is marked by a thick purple ring — in GRID
   view it hugs the cover art (the card has no border of its own there), and in
   LIST view it rings the whole card. The per-card action row is removed either
   way so it cannot compete with the bulk actions in the toolbar. */
.library-book-card.selectable .card-actions,
.library-book-card.selectable .cover-actions {
  display: none !important;
}

/* Grid: the ring is on the cover. */
.library-book-card.selected .card-cover {
  outline: 3px solid var(--color-brand-primary);
  outline-offset: 2px;
}

/* List: a full card, so the ring goes round the whole thing and the cover
   keeps its plain edge. An outline (drawn inside via a negative offset) rather
   than border-color, so the media-query border shorthand can't out-specify it. */
.library-book-card.mobile-list-book-card.selected {
  outline: 3px solid var(--color-brand-primary);
  outline-offset: -3px;
}

.library-book-card.mobile-list-book-card.selected .card-cover {
  outline: none;
}

.library-book-card.no-backdrop {
  --color-text-on-image-primary: var(--color-text-primary);
  --color-text-on-image-secondary: var(--color-text-secondary);
  --color-text-on-image-muted: var(--color-text-muted);
  --color-border-on-image: var(--color-border-card);
  --color-border-on-image-strong: var(--color-brand-primary);
  --color-surface-on-image: var(--color-surface-secondary);
  --color-surface-on-image-soft: var(--color-surface-secondary);
  background: var(--color-surface-primary);
  border-color: var(--color-border-card);
  color: var(--color-text-primary);
}

.card-background,
.card-overlay {
  position: absolute;
  inset: 0;
  z-index: -2;
}

.card-background {
  inset: -20px;
  background-position: center;
  background-size: cover;
  filter: blur(25px) saturate(150%);
  transform: scale(1.2);
}

.card-overlay {
  z-index: -1;
  background: var(--gradient-image-card-overlay);
}

.card-cover {
  position: relative;
  width: 110px;
  height: 165px;
  flex: 0 0 auto;
  overflow: hidden;
  border-radius: 8px;
  box-shadow: var(--shadow-cover);
}

.card-cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.4s ease;
}

.library-book-card:hover .card-cover img {
  transform: scale(1.05);
}

.cover-actions {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  opacity: 0;
  background: var(--gradient-cover-action-overlay);
  transition: opacity 0.2s ease;
}

.library-book-card:hover .cover-actions {
  opacity: 1;
}

.play-button {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border: 1px solid var(--color-border-on-image-strong);
  border-radius: 50%;
  background: var(--color-surface-on-image-hover);
  color: #fff;
  cursor: pointer;
  font-size: 1.25rem;
}

.play-button.active,
.play-button:hover {
  background: var(--color-brand-primary);
  border-color: var(--color-brand-primary);
}

.card-info {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  height: 100%;
  padding: 0.15rem 0;
}

.card-info h3 {
  display: -webkit-box;
  overflow: hidden;
  margin: 0 0 0.25rem;
  color: var(--color-text-on-image-primary);
  font-size: 1.15rem;
  font-weight: 500;
  line-height: 1.22;
  text-shadow: var(--shadow-text-on-image);
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.card-author,
.card-series {
  overflow: hidden;
  margin: 0 0 0.25rem;
  color: var(--color-text-on-image-secondary);
  font-size: 0.85rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.card-series {
  font-size: 0.8rem;
}

.card-series.standalone {
  opacity: 0.8;
}

.card-genre {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  width: fit-content;
  max-width: 100%;
  margin-bottom: 0.45rem;
  padding: 0.15rem 0.5rem;
  border-radius: 4px;
  background: var(--color-border-on-image);
  color: var(--color-text-on-image-muted);
  font-size: 0.7rem;
}

.card-progress {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  width: 100%;
  margin-bottom: 0.45rem;
  color: var(--color-text-on-image-secondary);
  font-size: 0.78rem;
}

.progress-track {
  flex: 1;
  height: 7px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--color-border-on-image);
  box-shadow: inset 0 0 0 1px var(--color-border-on-image);
}

.progress-fill {
  height: 100%;
  min-width: 2px;
  border-radius: inherit;
  background: var(--gradient-library-progress);
}

.library-book-card:not(.no-backdrop) .card-progress {
  --color-book-complete: var(--color-book-progress);
}

.card-progress :deep(.complete-icon) {
  font-size: 1rem;
}

.library-book-card.tablet-card.compact-actions {
  min-height: 0;
  height: auto;
}
.library-book-card.tablet-card.compact-actions .card-info {
  height: auto;
}

.library-book-card.unavailable {
  opacity: 0.55;
  cursor: pointer;
}

.library-book-card.unavailable:hover {
  transform: none;
  border-color: var(--color-border-on-image);
  box-shadow: var(--shadow-card);
}

.card-unavailable {
  margin: 0.35rem 0 0;
  color: var(--color-text-on-image-secondary);
  font-size: var(--mobile-caption-size);
}

.card-progress :deep(.complete-text) {
  color: var(--color-text-on-image-primary);
  font-weight: 600;
}

.goodreads-row {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  min-width: 0;
  margin: 0.35rem 0 0.45rem;
}

.goodreads-row :deep(.goodreads-rating) {
  color: var(--color-text-on-image-secondary);
  flex-wrap: wrap;
}

.goodreads-row :deep(.goodreads-score) {
  color: var(--color-text-on-image-primary);
}

.goodreads-row :deep(.goodreads-count) {
  color: var(--color-text-on-image-secondary);
}

.personal-rating {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--color-text-on-image-secondary);
  font-size: 0.78rem;
}

.personal-rating i {
  color: var(--color-status-star);
}

.rating-label {
  color: var(--color-text-on-image-muted);
  font-weight: 500;
}

.card-actions {
  display: flex;
  gap: 0.5rem;
  margin-top: auto;
  padding-top: 0.75rem;
  border-top: 1px solid var(--color-border-on-image);
}

.card-more-wrap {
  position: absolute;
  z-index: 6;
  top: 12px;
  right: 12px;
}

.card-more-button {
  display: grid;
  width: 40px;
  height: 40px;
  place-items: center;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--color-text-primary);
  cursor: pointer;
  font-size: 20px;
  line-height: 1;
}

.goodreads-row :deep(.empty-text) {
  color: var(--color-text-on-image-primary);
}

.library-book-card:not(.no-backdrop) .card-more-button {
  color: #fff;
}

.card-more-menu {
  position: fixed;
  z-index: 1000;
  top: calc(100% + 7px);
  right: 0;
  display: grid;
  min-width: 210px;
  padding: 6px;
  border: 1px solid var(--color-border-card);
  border-radius: 12px;
  background-color: var(--color-surface-primary, #ffffff);
  box-shadow: var(--shadow-card-hover, 0 12px 28px rgba(15, 23, 42, 0.18));
  color: var(--color-text-primary);
}

.card-more-menu button {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.65rem 0.7rem;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: inherit;
  cursor: pointer;
  font: inherit;
  font-size: 0.9rem;
  text-align: left;
  white-space: nowrap;
}

.card-more-menu button:active {
  background: var(--color-surface-secondary);
}

.card-more-menu button.danger {
  color: var(--color-status-danger);
}

.action-button {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border: 1px solid var(--color-border-on-image);
  border-radius: 8px;
  background: var(--color-border-on-image);
  color: var(--color-text-on-image-secondary);
  cursor: pointer;
}

.action-button:hover {
  border-color: var(--color-border-on-image-strong);
  background: var(--color-surface-on-image-hover);
  color: var(--color-text-on-image-primary);
}

.action-button.active,
.action-button.active i {
  color: var(--color-status-danger-bright);
}

/* Filled when the book is in any playlist — brand purple, so it reads as
   membership rather than borrowing the favourite heart's red. */
.action-button.in-playlist,
.action-button.in-playlist i {
  color: var(--color-brand-primary);
}

/* Restore is the only action on a hidden book, so it is labelled and spans
   the row rather than sitting as one anonymous icon among five. */
/* Restore is the one action on a hidden book, so it is labelled — but it is
   still an action button and wears the same neutral treatment as the ones on
   the Books page. It only has to drop the icon-button `display: grid`, which
   stacked the icon on top of the word instead of setting them side by side. */
.action-button.restore {
  display: inline-flex;
  align-items: center;
  width: auto;
  gap: 0.4rem;
  padding: 0 0.9rem;
}

.restore-label {
  font-size: 0.82rem;
  font-weight: 600;
}

.action-button.delete:hover {
  border-color: var(--color-status-danger-border);
  background: var(--color-status-danger-soft);
  color: var(--color-status-danger);
}

@media (max-width: 560px) {
  .library-book-card {
    gap: 0.9rem;
    padding: 1rem;
  }

  .card-cover {
    width: 90px;
    height: 135px;
  }
}

@media (max-width: 768px),
  (orientation: portrait) and (min-width: 769px) and (max-width: 1024px) {
  .library-book-card {
    display: block;
    min-height: 0;
    height: auto;
    padding: 0;
    border: 0;
    border-radius: 0;
    overflow: visible;
    background: transparent;
    box-shadow: none;
    color: var(--color-text-primary);
  }

  .library-book-card:hover {
    transform: none;
    border-color: transparent;
    box-shadow: none;
  }

  .card-background,
  .card-overlay,
  .cover-actions,
  .card-series,
  .card-genre,
  .card-progress,
  .goodreads-row,
  .personal-rating,
  .card-actions {
    display: none;
  }

  .card-cover {
    width: 100%;
    height: auto;
    aspect-ratio: 2 / 3;
    align-self: start;
    border-radius: 8px;
    box-shadow: 0 4px 10px rgba(15, 23, 42, 0.12);
  }

  .library-book-card:hover .card-cover img {
    transform: none;
  }

  .card-info {
    display: block;
    height: auto;
    min-width: 0;
    padding: 8px 0 0;
  }

  .card-info h3 {
    display: -webkit-box;
    margin: 0 0 0.13rem;
    overflow: hidden;
    color: var(--color-text-primary);
    font-size: var(--mobile-caption-size);
    font-weight: 400;
    line-height: 1.2;
    text-shadow: none;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 1;
  }

  .card-author {
    margin: 0;
    color: var(--color-text-muted);
    font-size: var(--mobile-tiny-size);
    line-height: 1.2;
    text-shadow: none;
  }

  /* On the phone the card has no cover backdrop behind its text, so the
     "on image" colour (near-white) vanished on a light page. */
  .card-unavailable {
    margin: 2px 0 0;
    color: var(--color-text-muted);
    font-size: var(--mobile-tiny-size);
    line-height: 1.2;
    text-shadow: none;
  }

  .library-book-card.mobile-list-book-card {
    display: flex;
    min-height: 232px;
    height: 100%;
    gap: 14px;
    overflow: hidden;
    padding: 16px;
    border: 1px solid var(--color-border-on-image);
    border-radius: var(--mobile-card-radius);
    color: #fff;
    box-shadow: var(--shadow-card);
  }

  .library-book-card.mobile-list-book-card.compact-actions {
    min-height: 192px;
  }

  .library-book-card.mobile-list-book-card:hover {
    border-color: var(--color-border-on-image-strong);
    box-shadow: var(--shadow-card-hover);
  }

  .library-book-card.mobile-list-book-card .card-background,
  .library-book-card.mobile-list-book-card .card-overlay,
  .library-book-card.mobile-list-book-card .card-series,
  .library-book-card.mobile-list-book-card .card-genre,
  .library-book-card.mobile-list-book-card .card-progress,
  .library-book-card.mobile-list-book-card .goodreads-row,
  .library-book-card.mobile-list-book-card .personal-rating,
  .library-book-card.mobile-list-book-card .card-actions {
    display: flex;
  }

  .library-book-card.mobile-list-book-card .card-background,
  .library-book-card.mobile-list-book-card .card-overlay {
    display: block;
  }

  .library-book-card.mobile-list-book-card .cover-actions {
    display: grid;
  }

  .library-book-card.mobile-list-book-card .card-cover {
    width: 110px;
    height: 160px;
    aspect-ratio: auto;
    border-radius: 8px;
    box-shadow: var(--shadow-cover);
  }

  .library-book-card.mobile-list-book-card .card-info {
    display: flex;
    min-width: 0;
    height: 100%;
    flex: 1;
    flex-direction: column;
    padding: 0.05rem 0;
  }

  .library-book-card.mobile-list-book-card .card-info h3 {
    margin: 0 0 0.25rem;
    color: var(--color-text-on-image-primary);
    font-size: var(--mobile-body-size);
    font-weight: 500;
    line-height: 1.18;
    text-shadow: var(--shadow-text-on-image);
    -webkit-line-clamp: 2;
  }

  .library-book-card.mobile-list-book-card .card-author,
  .library-book-card.mobile-list-book-card .card-series {
    color: var(--color-text-on-image-secondary);
    font-size: var(--mobile-subtext-size);
  }

  .library-book-card.mobile-list-book-card .card-genre {
    display: inline-flex;
    font-size: var(--mobile-caption-size);
  }

  .library-book-card.mobile-list-book-card .card-progress,
  .library-book-card.mobile-list-book-card .goodreads-row,
  .library-book-card.mobile-list-book-card .personal-rating {
    font-size: var(--mobile-caption-size);
  }

  .library-book-card.mobile-list-book-card .card-actions {
    gap: 0.36rem;
    padding-top: 0.55rem;
  }

  .library-book-card.mobile-list-book-card .action-button {
    width: var(--mobile-touch-target);
    height: var(--mobile-touch-target);
    border-radius: var(--mobile-control-radius);
  }

  /* Restore carries a word, so it cannot be squared off to the icon-button
     touch target the way the others are — the label overflowed the box. */
  .library-book-card.mobile-list-book-card .action-button.restore {
    width: auto;
    padding: 0 0.9rem;
  }
}
</style>
