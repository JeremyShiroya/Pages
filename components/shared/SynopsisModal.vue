<template>
  <!-- The full synopsis in the same alert card as Delete Book: a left-aligned
       title, the text (scrolling when it is long), one plain Done button. -->
  <div class="synopsis-overlay" role="presentation" @click="close">
    <section
      class="synopsis-sheet"
      role="dialog"
      aria-modal="true"
      aria-labelledby="synopsis-title"
      @click.stop
    >
      <div class="synopsis-body">
        <h2 id="synopsis-title">Synopsis</h2>
        <p class="synopsis-book">{{ title }}</p>
        <div class="synopsis-scroll">
          <p v-for="(paragraph, index) in paragraphs" :key="index" class="synopsis-text">{{ paragraph }}</p>
        </div>
      </div>

      <div class="synopsis-actions">
        <button ref="doneRef" type="button" class="synopsis-done" @click="close">Done</button>
      </div>
    </section>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

const props = defineProps({
  title: { type: String, default: '' },
  text: { type: String, default: '' },
})
const emit = defineEmits(['close'])

const doneRef = ref(null)
const paragraphs = computed(() => String(props.text || '')
  .split(/\n\s*\n|\r\n\s*\r\n/)
  .map((part) => part.trim())
  .filter(Boolean))

const close = () => emit('close')
const onKey = (event) => { if (event.key === 'Escape') close() }
onMounted(() => {
  document.addEventListener('keydown', onKey)
  doneRef.value?.focus({ preventScroll: true })
})
onBeforeUnmount(() => document.removeEventListener('keydown', onKey))
</script>

<style scoped>
.synopsis-overlay {
  --sy-bg: #f2f2f7;
  --sy-text: #000000;
  --sy-muted: #6c6c70;
  --sy-press: rgba(0, 0, 0, 0.06);
  position: fixed;
  inset: 0;
  z-index: 3000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(0, 0, 0, 0.45);
  font-family: var(--mobile-font-family);
  animation: sy-fade 0.18s ease both;
}

:global(html[data-theme="dark"] .synopsis-overlay) {
  --sy-bg: #2c2c2e;
  --sy-text: #ffffff;
  --sy-muted: #98989f;
  --sy-press: rgba(255, 255, 255, 0.08);
}

.synopsis-sheet {
  display: flex;
  width: 100%;
  max-width: 400px;
  max-height: min(78vh, 640px);
  flex-direction: column;
  overflow: hidden;
  padding: 26px 24px 14px;
  border-radius: 28px;
  background: var(--sy-bg);
  color: var(--sy-text);
  box-shadow: 0 18px 50px rgba(0, 0, 0, 0.2);
  animation: sy-pop 0.24s cubic-bezier(0.2, 1.2, 0.4, 1) both;
}

.synopsis-body {
  display: flex;
  min-height: 0;
  flex-direction: column;
  text-align: left;
}

.synopsis-body h2 {
  margin: 0;
  color: var(--sy-text);
  font-size: 20px;
  font-weight: 400 !important;
  line-height: 1.25;
}

.synopsis-book {
  margin: 4px 0 14px;
  color: var(--sy-muted);
  font-size: 14px;
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.synopsis-scroll {
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.synopsis-text {
  margin: 0;
  color: var(--sy-text);
  font-size: 16px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.synopsis-text + .synopsis-text {
  margin-top: 0.8em;
}

.synopsis-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 18px;
}

.synopsis-done {
  min-height: 44px;
  padding: 0 16px;
  border: 0;
  border-radius: 12px;
  background: transparent;
  color: var(--sy-text);
  font: inherit;
  font-size: 17px;
  font-weight: 400 !important;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.synopsis-done:active {
  background: var(--sy-press);
}

@keyframes sy-fade { from { opacity: 0; } }
@keyframes sy-pop { from { opacity: 0; transform: scale(1.06); } }

@media (prefers-reduced-motion: reduce) {
  .synopsis-overlay,
  .synopsis-sheet { animation: none; }
}
</style>
