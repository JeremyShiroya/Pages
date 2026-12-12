<template>
  <div class="ws-page">
    <MobileSettingsNav title="Search in Book" :back-to="backTo" aria-label="Word search navigation" />

    <div class="ws-body">
      <div class="ws-search-row">
        <label class="ws-search-bar">
          <i class="ri-search-line" aria-hidden="true"></i>
          <input
            ref="inputRef"
            :value="query"
            type="search"
            placeholder="Find a word or phrase"
            aria-label="Find a word or phrase in this book"
            autocomplete="off"
            autocorrect="off"
            spellcheck="false"
            enterkeyhint="search"
            @input="onInput($event.target.value)"
          />
          <button v-if="query" type="button" class="ws-clear" aria-label="Clear search" @click="onInput('')">
            <i class="ri-close-circle-fill" aria-hidden="true"></i>
          </button>
        </label>
      </div>

      <div class="ws-options" role="group" aria-label="Search options">
        <button
          type="button"
          class="ws-chip"
          :class="{ active: wholeWord }"
          :aria-pressed="wholeWord"
          @click="wholeWord = !wholeWord"
        >
          <i class="ri-text" aria-hidden="true"></i>
          Whole words
        </button>
        <span v-if="book" class="ws-book">{{ book.title }}</span>
      </div>

      <p v-if="loading" class="ws-status">Opening the book…</p>
      <p v-else-if="loadError" class="ws-status">{{ loadError }}</p>
      <p v-else-if="trimmed.length > 0 && trimmed.length < 2" class="ws-status">Type at least two letters.</p>
      <template v-else-if="trimmed.length >= 2">
        <p class="ws-count" aria-live="polite">
          <template v-if="found.total">
            {{ found.total.toLocaleString() }} {{ found.total === 1 ? 'match' : 'matches' }}
            <span v-if="found.truncated"> · showing the first {{ found.results.length }}</span>
          </template>
          <template v-else>No matches for “{{ trimmed }}”</template>
        </p>

        <section v-for="group in grouped" :key="group.key" class="ws-group">
          <h2 class="ws-group-title">{{ group.label }}</h2>
          <ul class="ws-list">
            <li v-for="(item, index) in group.items" :key="`${item.chunk}:${index}`">
              <button type="button" class="ws-result" @click="openResult(item)">
                <span class="ws-snippet">{{ item.before }}<mark>{{ item.match }}</mark>{{ item.after }}</span>
                <i class="ri-arrow-right-s-line" aria-hidden="true"></i>
              </button>
            </li>
          </ul>
        </section>
      </template>
      <EmptyState
        v-else
        title="Search this book"
        description="Find every place a word, name or phrase appears, then jump straight to it."
        icon="ri-search-line"
      />
    </div>
  </div>
</template>

<script setup>
// Word search inside one book: every match with its sentence around it,
// grouped by chapter; tapping one opens the reader on that sentence (or, for a
// PDF, on that page).
import { computed, nextTick, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import EmptyState from '~/components/shared/EmptyState.vue'
import { useBookStorage } from '~/composables/useBookStorage'
import { useBooks } from '~/composables/useBooks'
import { buildReadableChunks } from '~/composables/useTTS'
import { searchChunks, sectionOfChunk } from '~/utils/wordSearch'
import MobileSettingsNav from './MobileSettingsNav.vue'

const route = useRoute()
const router = useRouter()
const { books } = useBooks()

const bookId = computed(() => String(route.params.id || ''))
const book = computed(() => books.value.find((item) => String(item.id) === bookId.value))
// Opened from the reader's settings: results go back into that reader.
const fromReader = route.query?.from === 'reader'
const backTo = computed(() => (fromReader ? `/reader/${bookId.value}?mode=read` : `/book/${bookId.value}`))

const inputRef = ref(null)
const query = ref(String(route.query?.q || ''))
const debounced = ref(query.value)
const wholeWord = ref(false)
const loading = ref(true)
const loadError = ref('')
const isPdf = ref(false)
const chunks = ref([])
const sectionCounts = ref([])

let timer = null
const onInput = (value) => {
  query.value = value
  clearTimeout(timer)
  timer = setTimeout(() => { debounced.value = value }, 220)
}

const trimmed = computed(() => debounced.value.trim())
const found = computed(() => searchChunks(chunks.value, trimmed.value, { wholeWord: wholeWord.value }))

const chapterLabel = (item) => {
  if (isPdf.value) return item.page ? `Page ${item.page}` : 'In this book'
  const section = sectionOfChunk(sectionCounts.value, item.chunk)
  const title = section >= 0 ? book.value?.tocTitles?.[section] : null
  if (title) return title
  return section >= 0 ? `Chapter ${section + 1}` : 'In this book'
}

const grouped = computed(() => {
  const groups = []
  for (const item of found.value.results) {
    const label = chapterLabel(item)
    const last = groups[groups.length - 1]
    if (last && last.label === label) last.items.push(item)
    else groups.push({ key: `${label}:${item.chunk}`, label, items: [item] })
  }
  return groups
})

const openResult = (item) => {
  const target = isPdf.value && item.page
    ? `/reader/${bookId.value}?mode=read&page=${item.page}`
    : `/reader/${bookId.value}?mode=read&chunk=${item.chunk}`
  if (fromReader) router.replace(target)
  else router.push(target)
}

onMounted(async () => {
  try {
    const stored = await useBookStorage().getBookContent(bookId.value)
    const format = String(book.value?.format || '').toLowerCase()
    if (format === 'pdf' && stored?.pdfManifest?.chunks?.length) {
      isPdf.value = true
      chunks.value = stored.pdfManifest.chunks.map((chunk) => ({ text: chunk.text || '', page: Number(chunk.page) || null }))
    } else if (stored?.content) {
      const built = buildReadableChunks(stored.content)
      chunks.value = built.chunks
      sectionCounts.value = built.sectionCounts
    } else {
      loadError.value = 'This book has no searchable text yet. Open it once in the reader, then try again.'
    }
  } catch (error) {
    console.warn('[WordSearch] Could not load the book text', error)
    loadError.value = 'The book text could not be opened.'
  } finally {
    loading.value = false
    nextTick(() => inputRef.value?.focus())
  }
})
</script>

<style scoped>
.ws-page {
  width: 100%;
}

.ws-body {
  padding: 0 var(--mobile-page-padding-inline)
    calc(var(--mobile-bottom-nav-height, 72px) + env(safe-area-inset-bottom));
}

.ws-search-row {
  padding-bottom: 10px;
}

/* The same filled field as the Books page search. */
.ws-search-bar {
  display: flex;
  height: 42px;
  align-items: center;
  gap: 10px;
  padding: 0 12px;
  border-radius: var(--mobile-control-radius, 12px);
  background: var(--color-settings-group);
  color: var(--color-text-muted);
}

.ws-search-bar > i {
  flex: 0 0 auto;
  font-size: 20px;
}

.ws-search-bar input {
  width: 100%;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--color-text-primary);
  font: inherit;
  font-size: var(--mobile-subtext-size);
}

.ws-search-bar input::placeholder {
  color: var(--color-text-muted);
}

.ws-search-bar input::-webkit-search-cancel-button,
.ws-search-bar input::-webkit-search-decoration {
  -webkit-appearance: none;
  appearance: none;
}

.ws-clear {
  display: inline-flex;
  width: 28px;
  height: 28px;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--color-text-muted);
  font-size: 18px;
}

.ws-options {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  margin-bottom: 14px;
}

.ws-chip {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px;
  border: 0;
  border-radius: 999px;
  background: var(--color-settings-group);
  color: var(--color-text-primary);
  font: inherit;
  font-size: 0.85rem;
}

.ws-chip.active {
  background: var(--color-brand-primary);
  color: var(--color-text-on-brand, #fff);
}

.ws-book {
  overflow: hidden;
  color: var(--color-text-muted);
  font-size: 0.85rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ws-status,
.ws-count {
  margin: 0 0 12px;
  color: var(--color-text-muted);
  font-size: var(--mobile-subtext-size, 0.85rem);
}

.ws-group {
  margin-bottom: 18px;
}

/* Grouped inset list, as in Settings: a small caption over a rounded group. */
.ws-group-title {
  overflow: hidden;
  margin: 0 0 6px 16px;
  color: var(--color-text-muted);
  font-size: 0.78rem;
  font-weight: 400;
  letter-spacing: 0.02em;
  text-overflow: ellipsis;
  text-transform: uppercase;
  white-space: nowrap;
}

.ws-list {
  overflow: hidden;
  margin: 0;
  padding: 0;
  border-radius: var(--mobile-card-radius, 16px);
  background: var(--color-settings-group);
  list-style: none;
}

.ws-list li + li .ws-result {
  border-top: 1px solid var(--color-border-subtle);
}

.ws-result {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 8px;
  padding: 12px 10px 12px 16px;
  border: 0;
  background: transparent;
  color: var(--color-text-primary);
  font: inherit;
  text-align: left;
  -webkit-tap-highlight-color: transparent;
}

.ws-list li + li {
  margin-left: 0;
}

.ws-result:active {
  background: var(--color-surface-active, rgba(0, 0, 0, 0.06));
}

.ws-snippet {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 0.92rem;
  line-height: 1.45;
}

.ws-snippet mark {
  padding: 0 1px;
  border-radius: 3px;
  background: color-mix(in srgb, var(--color-brand-primary) 26%, transparent);
  color: inherit;
}

.ws-result > i {
  flex: none;
  color: var(--color-text-muted);
  font-size: 20px;
}
</style>
