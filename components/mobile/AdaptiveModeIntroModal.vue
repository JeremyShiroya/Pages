<template>
  <Teleport to="body">
    <Transition name="ami" appear>
      <div v-if="open" class="ami-layer" @click.self="finish">
        <!-- One-time introduction to Adaptive Mode (shown the first time a book's
             page opens after the update), the twin of ListenOrbIntroModal. The
             choice applies straight away; Continue just closes it. -->
        <section class="ami-card" role="dialog" aria-modal="true" aria-labelledby="ami-title" aria-describedby="ami-body">
          <h2 id="ami-title">Meet Adaptive Mode</h2>
          <p id="ami-body" class="ami-body">
            A book's page can now take its colours from the cover, and its Read button fills up as you get through the book.
          </p>

          <div class="ami-options" role="radiogroup" aria-label="Book pages use">
            <button
              type="button"
              role="radio"
              class="ami-option"
              :class="{ active: choice === 'adaptive' }"
              :aria-checked="choice === 'adaptive'"
              @click="choose('adaptive')"
            >
              <span class="ami-art">
                <span class="ami-badge">New</span>
                <img v-if="coverUrl" class="ami-cover" :src="coverUrl" alt="" />
                <span v-else class="ami-cover ami-cover-blank"><i class="ri-book-2-line"></i></span>
                <span class="ami-buttons">
                  <span class="ami-read" :style="paint ? { background: paint.track } : {}"><i :style="paint ? { background: paint.background } : {}"></i></span>
                  <span class="ami-listen" :style="paint ? { background: paint.listen } : {}"></span>
                </span>
              </span>
              <span class="ami-label">Adaptive Mode</span>
              <i class="ami-check" :class="choice === 'adaptive' ? 'ri-checkbox-circle-fill' : 'ri-checkbox-blank-circle-line'" aria-hidden="true"></i>
            </button>

            <button
              type="button"
              role="radio"
              class="ami-option"
              :class="{ active: choice === 'accent' }"
              :aria-checked="choice === 'accent'"
              @click="choose('accent')"
            >
              <span class="ami-art">
                <img v-if="coverUrl" class="ami-cover" :src="coverUrl" alt="" />
                <span v-else class="ami-cover ami-cover-blank"><i class="ri-book-2-line"></i></span>
                <span class="ami-buttons">
                  <span class="ami-read plain"></span>
                  <span class="ami-listen"></span>
                </span>
              </span>
              <span class="ami-label">App Accent</span>
              <i class="ami-check" :class="choice === 'accent' ? 'ri-checkbox-circle-fill' : 'ri-checkbox-blank-circle-line'" aria-hidden="true"></i>
            </button>
          </div>

          <p class="ami-hint">
            You can change this any time: go to Settings → Preferences → Adaptive Mode.
          </p>

          <button type="button" class="ami-continue" @click="finish">Continue</button>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { computed } from 'vue'
import { usePagesSettings } from '~/composables/usePagesSettings'

defineProps({
  open: { type: Boolean, default: false },
  coverUrl: { type: String, default: '' },
  // The colours chosen from this book's cover; the app's accent stands in
  // until they are known.
  paint: { type: Object, default: null },
})

const { settings, updateSettings } = usePagesSettings()
const choice = computed(() => (settings.value.adaptiveMode === false ? 'accent' : 'adaptive'))
const choose = (mode) => updateSettings({ adaptiveMode: mode === 'adaptive' })
const finish = () => updateSettings({ adaptiveIntroSeen: true })
</script>

<style scoped>
.ami-layer {
  --ami-bg: #f2f2f7;
  --ami-card: #ffffff;
  --ami-text: #000000;
  --ami-muted: #6c6c70;
  --ami-line: rgba(60, 60, 67, 0.16);
  position: fixed;
  inset: 0;
  z-index: 3200;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(0, 0, 0, 0.45);
  font-family: var(--mobile-font-family);
}

:global(html[data-theme="dark"] .ami-layer) {
  --ami-bg: #2c2c2e;
  --ami-card: #3a3a3c;
  --ami-text: #ffffff;
  --ami-muted: #a1a1a6;
  --ami-line: rgba(84, 84, 88, 0.6);
}

.ami-card {
  width: 100%;
  max-width: 400px;
  padding: 26px 22px 18px;
  border-radius: 28px;
  background: var(--ami-bg);
  color: var(--ami-text);
  box-shadow: 0 18px 50px rgba(0, 0, 0, 0.22);
}

.ami-card h2 {
  margin: 0 0 10px;
  font-size: 21px;
  font-weight: 400 !important;
  text-align: center;
}

.ami-body {
  margin: 0 4px 18px;
  font-size: 15px;
  line-height: 1.45;
  text-align: center;
}

.ami-options {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.ami-option {
  display: grid;
  justify-items: center;
  gap: 8px;
  padding: 10px 10px 12px;
  border: 2px solid transparent;
  border-radius: 18px;
  background: var(--ami-card);
  color: var(--ami-text);
  font: inherit;
  cursor: pointer;
  transition: border-color 0.18s ease;
  -webkit-tap-highlight-color: transparent;
}

.ami-option.active {
  border-color: var(--color-brand-primary);
}

/* Each option is a tiny book page. */
.ami-art {
  position: relative;
  display: grid;
  width: 100%;
  aspect-ratio: 3 / 4;
  align-content: center;
  justify-items: center;
  gap: 12px;
  overflow: hidden;
  border-radius: 12px;
  background: color-mix(in srgb, var(--ami-text) 6%, transparent);
}

.ami-cover {
  width: 46%;
  margin-top: 16px;
  aspect-ratio: 2 / 3;
  border-radius: 6px;
  object-fit: cover;
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.2);
}

.ami-cover-blank {
  display: grid;
  place-items: center;
  background: color-mix(in srgb, var(--ami-text) 12%, transparent);
  color: var(--ami-muted);
  font-size: 26px;
}

/* The page's two buttons: Read, filled as far as the book is read, and Listen. */
.ami-buttons {
  display: grid;
  width: 84%;
  grid-template-columns: minmax(0, 1fr) 24px;
  gap: 6px;
}

.ami-read,
.ami-listen {
  height: 24px;
  overflow: hidden;
  border-radius: 999px;
}

.ami-read {
  position: relative;
  background: color-mix(in srgb, var(--color-brand-primary) 22%, var(--ami-card));
}

.ami-read i {
  position: absolute;
  inset: 0 38% 0 0;
  background: var(--color-brand-primary);
}

.ami-read.plain { background: var(--color-brand-primary); }

.ami-listen { background: color-mix(in srgb, var(--ami-text) 14%, transparent); }

.ami-badge {
  position: absolute;
  top: 8px;
  left: 8px;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--color-brand-primary);
  color: var(--color-text-on-brand);
  font-size: 11px;
  font-weight: 600 !important;
  letter-spacing: 0.02em;
}

.ami-label {
  font-size: 15px;
}

.ami-check {
  color: var(--ami-muted);
  font-size: 22px;
  line-height: 1;
}

.ami-option.active .ami-check {
  color: var(--color-brand-primary);
}

.ami-hint {
  margin: 16px 4px 18px;
  color: var(--ami-muted);
  font-size: 13.5px;
  line-height: 1.45;
  text-align: center;
}

.ami-hint i {
  color: var(--ami-text);
  vertical-align: -2px;
}

.ami-continue {
  width: 100%;
  min-height: 50px;
  border: 0;
  border-radius: 14px;
  background: var(--color-brand-primary);
  color: var(--color-text-on-brand);
  font: inherit;
  font-size: 17px;
  cursor: pointer;
}

.ami-continue:active {
  background: var(--color-brand-primary-hover);
}

.ami-enter-active,
.ami-leave-active {
  transition: opacity 0.2s ease;
}

.ami-enter-active .ami-card {
  transition: transform 0.26s cubic-bezier(0.2, 1.2, 0.4, 1), opacity 0.26s ease;
}

.ami-enter-from,
.ami-leave-to {
  opacity: 0;
}

.ami-enter-from .ami-card {
  opacity: 0;
  transform: scale(1.06);
}

</style>
