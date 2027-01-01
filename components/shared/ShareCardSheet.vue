<template>
  <Teleport to="body">
    <Transition name="scs" appear>
      <div v-if="open" class="scs-layer" data-accent-part="modals">
        <button type="button" class="scs-backdrop" aria-label="Close share card" @click="close"></button>

        <section
          ref="sheetRef"
          class="scs-sheet"
          role="dialog"
          aria-modal="true"
          aria-labelledby="scs-title"
          tabindex="-1"
          :style="dragOffset ? { transform: `translateY(${dragOffset}px)`, transition: 'none' } : undefined"
          @touchstart.passive="onTouchStart"
          @touchmove.passive="onTouchMove"
          @touchend="onTouchEnd"
          @touchcancel="onTouchEnd"
        >
          <span class="scs-grabber" aria-hidden="true"></span>
          <p id="scs-title" class="scs-title">{{ cards.length > 1 ? current?.label : 'Share as Card' }}</p>

          <!-- Each preview is the card itself, drawn smaller than the export. -->
          <div ref="railRef" class="scs-rail" :class="{ single: cards.length === 1, compact: cards.length > 1 || noteOption }" @scroll.passive="onScroll">
            <div v-for="card in cards" :key="card.id" class="scs-slide">
              <canvas :ref="(el) => setCanvas(card.id, el)" class="scs-card" role="img" :aria-label="`${card.label} card for ${book.title}`"></canvas>
            </div>
          </div>

          <div v-if="cards.length > 1" class="scs-dots">
            <button
              v-for="(card, index) in cards"
              :key="card.id"
              type="button"
              class="scs-dot"
              :class="{ active: index === currentIndex }"
              :aria-label="`Show ${card.label}`"
              :aria-current="index === currentIndex"
              @click="goTo(index)"
            ></button>
          </div>

          <!-- Book and quote cards: two plain backgrounds and a gradient. -->
          <div v-if="design.styles" class="scs-swatches" role="radiogroup" aria-label="Background">
            <button
              v-for="option in CARD_STYLES"
              :key="option.id"
              type="button"
              class="scs-swatch"
              role="radio"
              :aria-checked="style === option.id"
              :aria-label="option.label"
              :style="{ '--swatch': assets ? styleBackground(option.id, assets.colors) : 'transparent' }"
              @click="style = option.id"
            ></button>
          </div>

          <!-- Reading cards: any background and text colour. -->
          <div v-else-if="cards.length > 1" class="scs-colors">
            <template v-if="design.colors && assets">
              <div class="scs-tabs" role="tablist" aria-label="Colour to change">
                <button
                  v-for="(label, part) in COLOR_PARTS"
                  :key="part"
                  type="button"
                  role="tab"
                  :aria-selected="colorPart === part"
                  @click="colorPart = part"
                >{{ label }}</button>
              </div>
              <div class="scs-swatches scrolling" role="radiogroup" :aria-label="COLOR_PARTS[colorPart]">
                <label class="scs-swatch picker" :class="{ checked: !choices.includes(shownColors[colorPart]) }">
                  <i class="ri-palette-line" aria-hidden="true"></i>
                  <input type="color" :value="shownColors[colorPart]" :aria-label="`Choose any ${COLOR_PARTS[colorPart].toLowerCase()} colour`" @input="setColor($event.target.value)">
                </label>
                <button
                  v-for="color in choices"
                  :key="color"
                  type="button"
                  class="scs-swatch"
                  role="radio"
                  :aria-checked="shownColors[colorPart] === color"
                  :aria-label="color"
                  :style="{ '--swatch': color }"
                  @click="setColor(color)"
                ></button>
              </div>
            </template>
          </div>

          <div v-if="noteOption" class="scs-switch-row">
            <span id="scs-note-label">Include My Note</span>
            <button
              type="button"
              class="scs-toggle"
              role="switch"
              aria-labelledby="scs-note-label"
              :aria-checked="includeNote"
              :class="{ on: includeNote }"
              @click="includeNote = !includeNote"
            >
              <span class="scs-knob"></span>
            </button>
          </div>

          <p v-if="hint" class="scs-reason">{{ hint }}</p>

          <!-- Straight into the apps on this phone, then Android's full list. -->
          <div class="scs-apps">
            <button
              v-for="app in apps"
              :key="app.id"
              type="button"
              class="scs-app"
              :disabled="!canExport"
              @click="run(app)"
            >
              <span class="scs-app-icon" :class="{ plain: !app.icon, story: app.id === 'instagram-stories' }">
                <i v-if="busy === app.id" class="ri-loader-4-line scs-spin" aria-hidden="true"></i>
                <img v-else-if="app.icon" :src="app.icon" alt="">
                <i v-else-if="app.glyph" :class="app.glyph" aria-hidden="true"></i>
                <span v-else aria-hidden="true">{{ app.label.charAt(0) }}</span>
              </span>
              <span class="scs-app-label">{{ app.label }}</span>
            </button>
          </div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
// Story-sized image cards for a book: preview, swipe between designs, pick the
// colours, then send one straight to an app or save it. `cards` holds { id, label, data, unavailable }: `data` is what
// the design in utils/shareCards.js needs, and `unavailable` says why a card
// can be looked at but not shared yet.
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useShareCard } from '~/composables/useShareCard'
import { useToast } from '~/composables/useToast'
import { CARD_STYLES, colorChoices, contrast, defaultCardColors, readableOn, SHARE_CARDS, styleBackground } from '~/utils/shareCards'

const props = defineProps({
  open: { type: Boolean, default: false },
  book: { type: Object, required: true },
  cards: { type: Array, required: true },
  initial: { type: String, default: '' },
})
const emit = defineEmits(['close'])

const COLOR_PARTS = { background: 'Background', text: 'Text' }

const { loadCardAssets, drawCard, listTargets, shareCard, shareCardTo, saveCard } = useShareCard()
const { addToast } = useToast()

const sheetRef = ref(null)
const railRef = ref(null)
const assets = shallowRef(null)
const currentIndex = ref(0)
const busy = ref('')
const includeNote = ref(true)
const style = ref('solid')
const colorPart = ref('background')
const customColors = ref({}) // card id → { background, text }, once changed
const targets = shallowRef([])

const current = computed(() => props.cards[currentIndex.value] || props.cards[0])
const noteOption = computed(() => Boolean(current.value?.data?.note))
const canExport = computed(() => Boolean(assets.value) && !busy.value && !current.value?.unavailable)
const design = computed(() => SHARE_CARDS[current.value?.id] || {})
const dataFor = (card) => ({
  ...card.data,
  note: includeNote.value ? card.data.note : '',
  style: style.value,
  custom: customColors.value[card.id],
})
const apps = computed(() => [
  { id: 'save', label: 'Save', glyph: 'ri-download-line' },
  ...targets.value,
  { id: 'more', label: targets.value.length ? 'More' : 'Share', glyph: targets.value.length ? 'ri-more-fill' : 'ri-share-line' },
])

const choices = computed(() => colorChoices(assets.value.colors))
const shownColors = computed(() => customColors.value[current.value.id] || defaultCardColors(current.value.id, assets.value.colors))
const setColor = (color) => {
  const next = { ...shownColors.value, [colorPart.value]: color }
  // A new background keeps the text readable; a chosen text colour is kept.
  if (colorPart.value === 'background' && contrast(color, next.text) < 3) next.text = readableOn(color)
  customColors.value = { ...customColors.value, [current.value.id]: next }
}
const hint = computed(() => {
  if (current.value?.unavailable) return current.value.unavailable
  if (!design.value.colors || !assets.value) return ''
  return contrast(shownColors.value.background, shownColors.value.text) < 2 ? 'These two colours are hard to read together.' : ''
})

const canvases = new Map()
const setCanvas = (id, el) => { if (el) canvases.set(id, el); else canvases.delete(id) }
const draw = () => {
  if (!assets.value) return
  for (const card of props.cards) {
    const canvas = canvases.get(card.id)
    if (canvas) drawCard(canvas, card.id, props.book, dataFor(card), assets.value)
  }
}

const goTo = (index, behavior = 'smooth') => {
  railRef.value?.children[index]?.scrollIntoView({ behavior, inline: 'center', block: 'nearest' })
}
const onScroll = () => {
  const rail = railRef.value
  if (!rail) return
  const middle = rail.scrollLeft + rail.clientWidth / 2
  const distance = (slide) => Math.abs(slide.offsetLeft - rail.offsetLeft + slide.offsetWidth / 2 - middle)
  const slides = [...rail.children]
  currentIndex.value = slides.reduce((best, slide, index) => (distance(slide) < distance(slides[best]) ? index : best), 0)
}

const run = async (app) => {
  if (!canExport.value) return
  busy.value = app.id
  try {
    const card = current.value
    const details = [card.id, props.book, dataFor(card), assets.value]
    const result = app.id === 'save' ? await saveCard(...details)
      : app.id === 'more' ? await shareCard(...details)
        : await shareCardTo(app, ...details)
    if (!result.ok) {
      if (!result.cancelled) addToast(result.reason, 'error')
    } else if (app.id === 'save' || result.saved) {
      addToast('Card saved.', 'success')
    }
  } finally {
    busy.value = ''
  }
}

const close = () => emit('close')
const onKey = (event) => { if (event.key === 'Escape') close() }

let opening = 0
watch(() => props.open, async (open) => {
  const token = ++opening
  document.removeEventListener('keydown', onKey)
  if (!open) return
  document.addEventListener('keydown', onKey)
  assets.value = null
  includeNote.value = true
  style.value = 'solid'
  colorPart.value = 'background'
  customColors.value = {}
  listTargets().then((found) => { if (token === opening) targets.value = found })
  currentIndex.value = Math.max(0, props.cards.findIndex((card) => card.id === props.initial))
  await nextTick()
  sheetRef.value?.focus({ preventScroll: true })
  goTo(currentIndex.value, 'instant')
  const loaded = await loadCardAssets(props.book)
  // Closed, or opened again for another book, while the cover was loading.
  if (token !== opening) return
  assets.value = loaded
  draw()
}, { immediate: true })
watch([includeNote, style, customColors, () => props.cards], () => nextTick(draw))

// Pull down to dismiss, unless the finger is swiping between cards.
const dragOffset = ref(0)
let start = null
const onTouchStart = (event) => { start = { x: event.touches[0].clientX, y: event.touches[0].clientY } }
const onTouchMove = (event) => {
  if (!start) return
  const dx = Math.abs(event.touches[0].clientX - start.x)
  const dy = event.touches[0].clientY - start.y
  if (!dragOffset.value && dx > 8 && dx > dy) { start = null; return }
  dragOffset.value = sheetRef.value?.scrollTop > 0 ? 0 : Math.max(0, dy)
}
const onTouchEnd = () => {
  if (dragOffset.value > 120) close()
  dragOffset.value = 0
  start = null
}

onBeforeUnmount(() => {
  opening += 1
  document.removeEventListener('keydown', onKey)
})
</script>

<style scoped>
.scs-layer,
.scs-layer :is(button, span, p) {
  font-weight: 400 !important;
}

.scs-layer {
  --scs-bg: #f2f2f7;
  --scs-fill: #ffffff;
  --scs-text: #000;
  --scs-muted: #6d6d72;
  --scs-off: rgba(120, 120, 128, 0.32);
  position: fixed;
  inset: 0;
  z-index: 2600;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  font-family: var(--mobile-font-family);
}

:global(html[data-theme="dark"] .scs-layer) {
  --scs-bg: #1c1c1e;
  --scs-fill: rgba(255, 255, 255, 0.09);
  --scs-text: #fff;
  --scs-muted: #98989f;
}

.scs-backdrop {
  position: absolute;
  inset: 0;
  border: 0;
  background: rgba(0, 0, 0, 0.42);
}

.scs-sheet {
  position: relative;
  width: 100%;
  max-width: 560px;
  max-height: 94dvh;
  overflow-y: auto;
  padding: 0 0 calc(18px + env(safe-area-inset-bottom));
  border-radius: 20px 20px 0 0;
  outline: none;
  background: var(--scs-bg);
  color: var(--scs-text);
  transition: transform 0.2s ease;
  overscroll-behavior: contain;
}

.scs-grabber {
  display: block;
  width: 36px;
  height: 5px;
  margin: 6px auto 0;
  border-radius: 999px;
  background: color-mix(in srgb, var(--scs-muted) 55%, transparent);
}

.scs-title {
  margin: 14px 0 12px;
  font-size: 17px;
  text-align: center;
}

.scs-rail {
  /* What is left of a tall sheet once the title, options and apps are in. */
  --card-height: clamp(280px, calc(94dvh - 262px - env(safe-area-inset-bottom)), 600px);
  --card-width: calc(var(--card-height) * 9 / 16);
  display: flex;
  gap: 16px;
  overflow-x: auto;
  padding: 0 calc(50% - var(--card-width) / 2);
  scroll-snap-type: x mandatory;
  scrollbar-width: none;
}

.scs-rail::-webkit-scrollbar { display: none; }
.scs-rail.single { overflow-x: hidden; }
.scs-rail.compact { --card-height: clamp(280px, calc(94dvh - 352px - env(safe-area-inset-bottom)), 560px); }

.scs-slide {
  flex: none;
  width: var(--card-width);
  scroll-snap-align: center;
}

.scs-card {
  display: block;
  width: var(--card-width);
  height: var(--card-height);
  border-radius: 18px;
  background: var(--scs-fill);
}

.scs-dots {
  display: flex;
  justify-content: center;
}

.scs-dot {
  display: grid;
  width: 28px;
  height: 32px;
  place-items: center;
  padding: 0;
  border: 0;
  background: transparent;
}

.scs-dot::before {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--scs-off);
  content: '';
}

.scs-dot.active::before { background: var(--scs-text); }

.scs-switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 50px;
  margin: 14px 16px 0;
  padding: 0 16px;
  border-radius: 16px;
  background: var(--scs-fill);
  font-size: 17px;
}

.scs-toggle {
  position: relative;
  width: 51px;
  height: 31px;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: var(--scs-off);
  transition: background 0.2s ease;
}

.scs-toggle.on { background: var(--color-brand-primary); }

.scs-knob {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 27px;
  height: 27px;
  border-radius: 50%;
  background: #fff;
  transition: transform 0.2s ease;
}

.scs-toggle.on .scs-knob { transform: translateX(20px); }

.scs-reason {
  margin: 8px 24px 0;
  color: var(--scs-muted);
  font-size: 14px;
  text-align: center;
}

.scs-swatches {
  display: flex;
  justify-content: center;
  gap: 14px;
  padding: 16px 16px 0;
}

.scs-swatches.scrolling {
  justify-content: flex-start;
  overflow-x: auto;
  padding: 12px 20px 8px;
  scrollbar-width: none;
}

.scs-swatches::-webkit-scrollbar,
.scs-apps::-webkit-scrollbar { display: none; }

.scs-swatch {
  position: relative;
  display: grid;
  flex: none;
  width: 34px;
  height: 34px;
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: var(--swatch, var(--scs-fill));
  box-shadow: inset 0 0 0 1px var(--scs-off);
  color: var(--scs-text);
  font-size: 18px;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.scs-swatch[aria-checked="true"],
.scs-swatch.checked { outline: 2px solid var(--scs-text); outline-offset: 3px; }

.scs-swatch input {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  cursor: pointer;
}

/* Keeps its height on a card without colours, so the sheet does not jump. */
.scs-colors { min-height: 86px; }

.scs-tabs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  width: 220px;
  margin: 0 auto;
  padding: 2px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--scs-off) 45%, transparent);
}

.scs-tabs button {
  min-height: 32px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--scs-text);
  font: inherit;
  font-size: 15px;
  cursor: pointer;
}

.scs-tabs button[aria-selected="true"] { background: var(--scs-fill); }

.scs-apps {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  margin-top: 14px;
  padding: 4px 14px 0;
  scrollbar-width: none;
}

/* A short list sits in the middle; a long one scrolls from the start. */
.scs-app:first-child { margin-left: auto; }
.scs-app:last-child { margin-right: auto; }

.scs-app {
  display: grid;
  flex: none;
  justify-items: center;
  gap: 7px;
  width: 72px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--scs-text);
  font: inherit;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.scs-app-icon {
  display: grid;
  width: 54px;
  height: 54px;
  place-items: center;
  border-radius: 50%;
  font-size: 23px;
}

.scs-app-icon.plain { background: var(--scs-fill); }
.scs-app-icon img { width: 50px; height: 50px; border-radius: 50%; object-fit: cover; }
.scs-app-icon.story { box-shadow: 0 0 0 2px var(--color-brand-primary); }
.scs-app-icon.story img { width: 46px; height: 46px; }
.scs-app:active .scs-app-icon { transform: scale(0.94); }

.scs-app-label {
  overflow: hidden;
  max-width: 100%;
  font-size: 13px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.scs-app:disabled { opacity: 0.45; cursor: default; }
.scs-app:focus-visible,
.scs-tabs button:focus-visible,
.scs-dot:focus-visible,
.scs-toggle:focus-visible { outline: 2px solid var(--color-brand-primary); outline-offset: 2px; }

.scs-spin { animation: scs-spin 0.9s linear infinite; }
@keyframes scs-spin { to { transform: rotate(360deg); } }

.scs-enter-active,
.scs-leave-active { transition: opacity 0.22s ease; }
.scs-enter-active .scs-sheet,
.scs-leave-active .scs-sheet { transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1); }
.scs-enter-from,
.scs-leave-to { opacity: 0; }
.scs-enter-from .scs-sheet,
.scs-leave-to .scs-sheet { transform: translateY(100%); }
</style>
