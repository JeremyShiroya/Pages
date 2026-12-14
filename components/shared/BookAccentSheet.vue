<template>
  <Teleport to="body">
    <Transition name="bac" appear>
      <div v-if="open" class="bac-layer">
        <button type="button" class="bac-backdrop" aria-label="Close accent colour" @click="close"></button>

        <section
          ref="sheetRef"
          class="bac-sheet"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bac-title"
          :style="dragOffset ? { transform: `translateY(${dragOffset}px)`, transition: 'none' } : undefined"
          @touchstart.passive="onTouchStart"
          @touchmove.passive="onTouchMove"
          @touchend="onTouchEnd"
          @touchcancel="onTouchEnd"
        >
          <span class="bac-grabber" aria-hidden="true"></span>

          <header class="bac-head">
            <p id="bac-title" class="bac-title">Accent Colour</p>
            <p class="bac-subtitle">{{ bookOnly ? 'For this book only. Other books follow the app\'s accent.' : 'For every book in your library. Match Accent sets them all back to the app\'s accent.' }}</p>
          </header>

          <div class="bac-card bac-scope">
            <div class="bac-switch-row">
              <span class="bac-label">This Book Only</span>
              <button
                type="button"
                class="bac-toggle"
                role="switch"
                aria-label="This book only"
                :aria-checked="bookOnly"
                :class="{ on: bookOnly }"
                @click="emit('update:bookOnly', !bookOnly)"
              >
                <span class="bac-knob"></span>
              </button>
            </div>
          </div>

          <!-- Match Accent first: the default, and the way back after
               picking a colour of its own (the Highlight and Bottom navigation
               pages work the same way). -->
          <div class="bac-card">
            <button
              type="button"
              class="bac-match"
              role="radio"
              :aria-checked="followsApp"
              @click="choose(null)"
            >
              <span class="bac-match-dot" :class="{ mono: appAccent === 'mono' }" :style="{ background: swatchFor(appAccent) }"></span>
              <span class="bac-label">Match Accent</span>
              <span class="bac-value">{{ accentLabel(appAccent) }}</span>
              <i v-if="followsApp" class="ri-check-line bac-check" aria-hidden="true"></i>
            </button>
          </div>

          <div class="bac-card bac-swatches">
            <div class="bac-grid" role="radiogroup" aria-labelledby="bac-title">
              <button
                v-for="accent in ACCENT_SWATCHES"
                :key="accent.id"
                type="button"
                role="radio"
                class="bac-option"
                :class="{ active: value === accent.id }"
                :aria-checked="value === accent.id"
                :aria-label="accent.label"
                @click="choose(accent.id)"
              >
                <span
                  class="bac-swatch"
                  :class="{ mono: accent.id === 'mono' }"
                  :style="{ '--swatch': swatchFor(accent.id), '--swatch-ring': accent.ring || swatchFor(accent.id) }"
                >
                  <i v-if="value === accent.id" class="ri-check-line" aria-hidden="true"></i>
                </span>
                <span class="bac-name">{{ accent.label }}</span>
              </button>
            </div>
          </div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
// A book page's own accent: for this book (bookOnly) or written to every
// book. `value` is the accent id shown, or null when it follows the app's.
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { ACCENT_SWATCHES, accentLabel } from '~/utils/accentPalette'

const props = defineProps({
  open: { type: Boolean, default: false },
  value: { type: String, default: null },
  appAccent: { type: String, default: 'purple' },
  dark: { type: Boolean, default: false },
  bookOnly: { type: Boolean, default: true },
})
const emit = defineEmits(['close', 'select', 'update:bookOnly'])

const sheetRef = ref(null)
const followsApp = computed(() => !props.value)

const swatchFor = (id) => {
  const accent = ACCENT_SWATCHES.find((item) => item.id === id) || ACCENT_SWATCHES[0]
  return props.dark ? accent.dark : accent.light
}

const close = () => emit('close')
// The page recolours live behind the sheet, so it stays open to compare.
const choose = (id) => emit('select', id)

const dragOffset = ref(0)
let startY = null
const onTouchStart = (event) => { startY = event.touches[0].clientY }
const onTouchMove = (event) => {
  if (startY === null) return
  dragOffset.value = Math.max(0, event.touches[0].clientY - startY)
}
const onTouchEnd = () => {
  const height = sheetRef.value?.offsetHeight || 400
  if (dragOffset.value > Math.min(140, height * 0.3)) close()
  dragOffset.value = 0
  startY = null
}

const onKey = (event) => { if (event.key === 'Escape') close() }
watch(() => props.open, (open) => {
  if (open) document.addEventListener('keydown', onKey)
  else document.removeEventListener('keydown', onKey)
}, { immediate: true })
onBeforeUnmount(() => document.removeEventListener('keydown', onKey))
</script>

<style scoped>
.bac-layer,
.bac-layer :is(button, span, p) {
  font-weight: 400 !important;
}

.bac-layer {
  --bac-bg: #f2f2f7;
  --bac-card: #ffffff;
  --bac-ring-gap: #ffffff;
  --bac-text: #000;
  --bac-muted: #8a8a8e;
  --bac-press: rgba(60, 60, 67, 0.1);
  position: fixed;
  inset: 0;
  z-index: 2600;
  display: flex;
  align-items: flex-end;
  font-family: var(--mobile-font-family);
}

:global(html[data-theme="dark"] .bac-layer) {
  --bac-bg: #1c1c1e;
  --bac-card: rgba(255, 255, 255, 0.07);
  --bac-ring-gap: #2a2a2c;
  --bac-text: #fff;
  --bac-muted: #98989f;
  --bac-press: rgba(255, 255, 255, 0.08);
}

.bac-backdrop {
  position: absolute;
  inset: 0;
  border: 0;
  background: rgba(0, 0, 0, 0.32);
}

.bac-sheet {
  position: relative;
  width: 100%;
  max-height: 88vh;
  overflow-y: auto;
  padding: 0 16px calc(22px + env(safe-area-inset-bottom));
  border-radius: 20px 20px 0 0;
  background: var(--bac-bg);
  color: var(--bac-text);
  transition: transform 0.2s ease;
  overscroll-behavior: contain;
}

.bac-grabber {
  display: block;
  width: 36px;
  height: 5px;
  margin: 6px auto 0;
  border-radius: 999px;
  background: color-mix(in srgb, var(--bac-muted) 55%, transparent);
}

.bac-head {
  padding: 18px 3px 16px;
}

.bac-title {
  margin: 0;
  font-size: 20px;
  line-height: 1.25;
}

.bac-subtitle {
  margin: 4px 0 0;
  color: var(--bac-muted);
  font-size: 14px;
  line-height: 1.35;
}

.bac-card {
  overflow: hidden;
  border-radius: 14px;
  background: var(--bac-card);
}

.bac-card + .bac-card {
  margin-top: 12px;
}

.bac-switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 52px;
  padding: 0 16px;
}

.bac-toggle {
  position: relative;
  flex: none;
  width: var(--settings-switch-width, 51px);
  height: var(--settings-switch-height, 31px);
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: color-mix(in srgb, var(--bac-muted) 35%, transparent);
  cursor: pointer;
  transition: background 0.2s ease;
}

.bac-toggle.on { background: var(--color-switch-on); }

.bac-knob {
  position: absolute;
  top: 2px;
  left: 2px;
  width: var(--settings-switch-knob, 27px);
  height: var(--settings-switch-knob, 27px);
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 2px 5px rgba(15, 23, 42, 0.25);
  transition: transform 0.2s ease;
}

.bac-toggle.on .bac-knob {
  background: var(--color-switch-knob-on);
  transform: translateX(calc(var(--settings-switch-width, 51px) - var(--settings-switch-knob, 27px) - 4px));
}

.bac-match {
  display: grid;
  width: 100%;
  grid-template-columns: 26px minmax(0, 1fr) auto 22px;
  align-items: center;
  gap: 12px;
  min-height: 52px;
  padding: 0 16px;
  border: 0;
  background: transparent;
  color: var(--bac-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.bac-match:active { background: var(--bac-press); }
.bac-match-dot { width: 26px; height: 26px; border-radius: 50%; }
.bac-label { font-size: 17px; }
.bac-value { color: var(--bac-muted); font-size: 15px; }
.bac-check { color: var(--bac-text); font-size: 22px; }

.bac-swatches { padding: 16px 10px 8px; }
.bac-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); row-gap: 12px; }

.bac-option {
  display: grid;
  justify-items: center;
  gap: 7px;
  padding: 0 0 6px;
  border: 0;
  background: none;
  color: var(--bac-muted);
  font: inherit;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.bac-swatch {
  display: grid;
  width: 40px;
  height: 40px;
  place-items: center;
  border-radius: 50%;
  background: var(--swatch);
  color: #fff;
  font-size: 22px;
  transition: box-shadow 0.16s ease, transform 0.16s ease;
}

.bac-option.active .bac-swatch { box-shadow: 0 0 0 2.5px var(--bac-ring-gap), 0 0 0 4.5px var(--swatch-ring); }
.bac-swatch.mono, .bac-match-dot.mono { box-shadow: inset 0 0 0 1px rgba(128, 128, 128, 0.55); }
.bac-option.active .bac-swatch.mono { box-shadow: inset 0 0 0 1px rgba(128, 128, 128, 0.55), 0 0 0 2.5px var(--bac-ring-gap), 0 0 0 4.5px var(--swatch-ring); }
.bac-option:active .bac-swatch { transform: scale(0.92); }
.bac-name { font-size: 11.5px; line-height: 1.2; text-align: center; }
.bac-option.active .bac-name { color: var(--bac-text); }

.bac-enter-active,
.bac-leave-active { transition: opacity 0.22s ease; }
.bac-enter-active .bac-sheet,
.bac-leave-active .bac-sheet { transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1); }
.bac-enter-from,
.bac-leave-to { opacity: 0; }
.bac-enter-from .bac-sheet,
.bac-leave-to .bac-sheet { transform: translateY(100%); }

@media (max-width: 340px) { .bac-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
</style>
