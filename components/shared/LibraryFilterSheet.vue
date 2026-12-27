<template>
  <Teleport to="body" :disabled="inline">
    <Transition name="lfs" appear>
      <div v-if="open" class="lfs-layer" :class="{ inline }" data-accent-part="filter">
        <button v-if="!inline" type="button" class="lfs-backdrop" aria-label="Close filters" @click="$emit('close')"></button>

        <section
          ref="sheetRef"
          class="lfs-sheet"
          role="dialog"
          aria-modal="true"
          aria-labelledby="lfs-title"
          :style="dragOffset ? { transform: `translateY(${dragOffset}px)`, transition: 'none' } : undefined"
          @touchstart.passive="onTouchStart"
          @touchmove.passive="onTouchMove"
          @touchend="onTouchEnd"
          @touchcancel="onTouchEnd"
        >
          <span class="lfs-grabber" aria-hidden="true"></span>

          <!-- iOS sheet header: Reset on the left, the title, Done on the right. -->
          <header class="lfs-head">
            <button type="button" class="lfs-text-button" :disabled="!active" @click="$emit('reset')">Reset</button>
            <h2 id="lfs-title">Filter &amp; Sort</h2>
            <button type="button" class="lfs-text-button strong" @click="$emit('close')">Done</button>
          </header>

          <div class="lfs-body">
            <!-- Grouped, inset lists with a checkmark on the chosen row. -->
            <section v-for="group in groups" :key="group.id" class="lfs-section" :aria-labelledby="`lfs-${group.id}`">
              <h3 :id="`lfs-${group.id}`" class="lfs-section-title">{{ group.title }}</h3>
              <div class="lfs-group" role="radiogroup" :aria-labelledby="`lfs-${group.id}`">
                <button
                  v-for="option in group.options"
                  :key="option.key"
                  type="button"
                  class="lfs-row"
                  role="radio"
                  :aria-checked="option.selected"
                  @click="option.choose()"
                >
                  <i :class="option.icon" class="lfs-row-icon" aria-hidden="true"></i>
                  <span class="lfs-row-label">{{ option.label }}</span>
                  <i v-if="option.selected" class="ri-check-line lfs-check" aria-hidden="true"></i>
                </button>
              </div>
            </section>
          </div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
// The Books page's Filter & Sort sheet: the same bottom sheet as a book's
// options (grabber, pull down to dismiss), laid out like an iOS settings sheet
// — grouped inset lists, one checkmark per group. Reading status is not here:
// it sits on the page itself as All / Unread / Reading / Read.
import { computed, onBeforeUnmount, ref, watch } from 'vue'

const props = defineProps({
  open: { type: Boolean, default: false },
  documentType: { type: String, default: 'all' },
  documentTypes: { type: Array, default: () => [] },
  format: { type: String, default: 'all' },
  formats: { type: Array, default: () => [] },
  sortBy: { type: String, default: 'name' },
  sortDirection: { type: String, default: 'asc' },
  active: { type: Boolean, default: false },
  // Drawn in place, as the preview on Theme → Advanced.
  inline: { type: Boolean, default: false },
})
const emit = defineEmits(['close', 'reset', 'document-type', 'format', 'sort'])

const DOCUMENT_ICONS = { all: 'ri-stack-line', book: 'ri-book-2-line', personal: 'ri-file-user-line', unclassified: 'ri-question-line' }
const FORMAT_ICONS = { all: 'ri-stack-line', epub: 'ri-book-open-line', pdf: 'ri-file-pdf-2-line' }

const SORTS = [
  { key: 'name-asc', field: 'name', direction: 'asc', label: 'Title A – Z', icon: 'ri-sort-alphabet-asc' },
  { key: 'name-desc', field: 'name', direction: 'desc', label: 'Title Z – A', icon: 'ri-sort-alphabet-desc' },
  { key: 'added-desc', field: 'added', direction: 'desc', label: 'Newest added', icon: 'ri-time-line' },
  { key: 'added-asc', field: 'added', direction: 'asc', label: 'Oldest added', icon: 'ri-history-line' },
]

const groups = computed(() => [
  {
    id: 'sort',
    title: 'Sort by',
    options: SORTS.map((sort) => ({
      key: sort.key,
      label: sort.label,
      icon: sort.icon,
      selected: props.sortBy === sort.field && props.sortDirection === sort.direction,
      choose: () => emit('sort', sort.field, sort.direction),
    })),
  },
  {
    id: 'type',
    title: 'File type',
    options: props.documentTypes.map((type) => ({
      key: type.value,
      label: type.label,
      icon: DOCUMENT_ICONS[type.value] || 'ri-file-line',
      selected: props.documentType === type.value,
      choose: () => emit('document-type', type.value),
    })),
  },
  // Nothing to choose between once the app handles one format.
  ...(props.formats.length > 1 ? [{
    id: 'format',
    title: 'Format',
    options: props.formats.map((format) => ({
      key: format.value,
      label: format.label,
      icon: FORMAT_ICONS[format.value] || 'ri-file-line',
      selected: props.format === format.value,
      choose: () => emit('format', format.value),
    })),
  }] : []),
])

// Pull the sheet down to dismiss it.
const sheetRef = ref(null)
const dragOffset = ref(0)
let startY = null
const onTouchStart = (event) => {
  // Only from the top of the sheet's scroll, so scrolling the list still works.
  const body = sheetRef.value?.querySelector('.lfs-body')
  startY = body && body.scrollTop > 0 && body.contains(event.target) ? null : event.touches[0].clientY
}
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
watch(() => props.open, (open) => {
  if (open && !props.inline) document.addEventListener('keydown', onKey)
  else document.removeEventListener('keydown', onKey)
}, { immediate: true })
onBeforeUnmount(() => document.removeEventListener('keydown', onKey))
</script>

<style scoped>
.lfs-layer,
.lfs-layer :is(h2, h3, button, span) {
  font-weight: 400 !important;
}

.lfs-layer {
  --lfs-bg: #f2f2f7;
  --lfs-group: #ffffff;
  --lfs-text: #000;
  --lfs-muted: #8a8a8e;
  --lfs-line: rgba(60, 60, 67, 0.16);
  --lfs-press: rgba(60, 60, 67, 0.1);
  position: fixed;
  inset: 0;
  z-index: 2600;
  display: flex;
  align-items: flex-end;
  font-family: var(--mobile-font-family);
}

:global(html[data-theme="dark"] .lfs-layer) {
  --lfs-bg: #1c1c1e;
  --lfs-group: #2c2c2e;
  --lfs-text: #fff;
  --lfs-muted: #98989f;
  --lfs-line: rgba(84, 84, 88, 0.55);
  --lfs-press: rgba(255, 255, 255, 0.08);
}

.lfs-layer.inline { position: static; z-index: auto; }
.inline .lfs-sheet { max-height: none; }

.lfs-backdrop {
  position: absolute;
  inset: 0;
  border: 0;
  background: rgba(0, 0, 0, 0.32);
}

.lfs-sheet {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  max-height: 86vh;
  padding-bottom: env(safe-area-inset-bottom);
  border-radius: 20px 20px 0 0;
  background: var(--lfs-bg);
  color: var(--lfs-text);
  transition: transform 0.2s ease;
}

.lfs-grabber {
  display: block;
  flex: 0 0 auto;
  width: 36px;
  height: 5px;
  margin: 6px auto 0;
  border-radius: 999px;
  background: color-mix(in srgb, var(--lfs-muted) 55%, transparent);
}

.lfs-head {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  padding: 10px 16px 6px;
}

.lfs-head h2 {
  margin: 0;
  font-size: 1.05rem;
}

.lfs-text-button {
  justify-self: start;
  padding: 8px 4px;
  border: 0;
  background: transparent;
  color: var(--color-brand-primary);
  font: inherit;
  font-size: 1.02rem;
}

.lfs-text-button.strong {
  justify-self: end;
}

.lfs-text-button:disabled {
  color: var(--lfs-muted);
  opacity: 0.6;
}

.lfs-body {
  overflow-y: auto;
  padding: 6px 16px 20px;
  overscroll-behavior: contain;
}

.lfs-section + .lfs-section {
  margin-top: 22px;
}

.lfs-section-title {
  margin: 0 0 7px 16px;
  color: var(--lfs-muted);
  font-size: 0.8rem;
  letter-spacing: 0.02em;
  text-transform: uppercase;
}

.lfs-group {
  overflow: hidden;
  border-radius: 12px;
  background: var(--lfs-group);
}

.lfs-row {
  position: relative;
  display: flex;
  align-items: center;
  gap: 14px;
  width: 100%;
  min-height: 48px;
  padding: 0 16px;
  border: 0;
  background: transparent;
  color: var(--lfs-text);
  font: inherit;
  font-size: 1.02rem;
  text-align: left;
}

/* Hairline between rows, inset past the icon like iOS. */
.lfs-row + .lfs-row::before {
  position: absolute;
  top: 0;
  right: 0;
  left: 52px;
  height: 1px;
  background: var(--lfs-line);
  content: "";
}

.lfs-row:active {
  background: var(--lfs-press);
}

.lfs-row-icon {
  width: 22px;
  color: var(--lfs-muted);
  font-size: 1.2rem;
  text-align: center;
}

.lfs-row-label {
  flex: 1;
  min-width: 0;
}

.lfs-check {
  color: var(--color-brand-primary);
  font-size: 1.3rem;
}

.lfs-enter-active,
.lfs-leave-active {
  transition: opacity 0.2s ease;
}

.lfs-enter-active .lfs-sheet,
.lfs-leave-active .lfs-sheet {
  transition: transform 0.26s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.lfs-enter-from,
.lfs-leave-to {
  opacity: 0;
}

.lfs-enter-from .lfs-sheet,
.lfs-leave-to .lfs-sheet {
  transform: translateY(100%);
}
</style>
