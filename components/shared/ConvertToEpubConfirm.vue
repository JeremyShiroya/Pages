<template>
  <!-- Same alert card as Delete Book: title, message, then text buttons at the
       bottom right. Confirming goes straight to the conversion. -->
  <div class="cte-overlay" data-accent-part="modals" role="presentation" @click="emit('close')">
    <section
      class="cte-sheet"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="cte-title"
      aria-describedby="cte-description"
      @click.stop
    >
      <h2 id="cte-title">Convert to EPUB?</h2>
      <div id="cte-description" class="cte-description">
        <p>
          “{{ book.title || 'This PDF' }}” becomes an EPUB that reflows to your screen, with its
          headings, pictures, tables, notes and links. It keeps its cover and every detail in your
          library, and is saved as an .epub file on this phone.
        </p>
        <p v-if="deletesPdf">
          The PDF is then deleted{{ ownsDeviceFile ? ', from your library and from this phone' : ' from your library' }}.
          You can turn this off in Settings → Convert to EPUB.
        </p>
        <p v-else>The PDF stays in your library as well.</p>
        <p class="cte-note">It takes about a minute. Stay on the conversion screen until it finishes.</p>
      </div>

      <div class="cte-actions">
        <button type="button" class="cte-cancel" @click="emit('close')">Cancel</button>
        <button type="button" class="cte-confirm" @click="emit('confirm')">Convert</button>
      </div>
    </section>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { readConvertDeletesPdf } from '~/utils/convertToEpub'

const props = defineProps({
  book: { type: Object, required: true },
})
const emit = defineEmits(['close', 'confirm'])

const deletesPdf = readConvertDeletesPdf()
const ownsDeviceFile = computed(() => Boolean(props.book.deviceImport && props.book.deviceImportPath))
</script>

<style scoped>
.cte-overlay {
  --cte-bg: #f2f2f7;
  --cte-text: #000000;
  --cte-muted: #6e6e73;
  --cte-press: rgba(0, 0, 0, 0.06);
  position: fixed;
  inset: 0;
  z-index: 3000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(0, 0, 0, 0.45);
  font-family: var(--mobile-font-family);
  animation: cte-fade 0.18s ease both;
}

:global(html[data-theme="dark"] .cte-overlay) {
  --cte-bg: #2c2c2e;
  --cte-text: #ffffff;
  --cte-muted: #98989f;
  --cte-press: rgba(255, 255, 255, 0.08);
}

.cte-sheet {
  width: 100%;
  max-width: 400px;
  overflow: hidden;
  padding: 26px 24px 14px;
  border-radius: 28px;
  background: var(--cte-bg);
  color: var(--cte-text);
  box-shadow: 0 18px 50px rgba(0, 0, 0, 0.2);
  animation: cte-pop 0.24s cubic-bezier(0.2, 1.2, 0.4, 1) both;
}

.cte-sheet h2 {
  margin: 0 0 14px;
  font-size: 20px;
  font-weight: 400 !important;
  line-height: 1.25;
}

.cte-description {
  display: grid;
  gap: 10px;
}

.cte-description p {
  margin: 0;
  font-size: 16px;
  line-height: 1.45;
}

.cte-description .cte-note {
  color: var(--cte-muted);
  font-size: 14.5px;
}

.cte-actions {
  display: flex;
  justify-content: flex-end;
  gap: 4px;
  margin-top: 22px;
}

.cte-cancel,
.cte-confirm {
  min-height: 44px;
  padding: 0 16px;
  border: 0;
  border-radius: 12px;
  background: transparent;
  font: inherit;
  font-size: 17px;
  font-weight: 400 !important;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.cte-cancel { color: var(--cte-text); }
.cte-confirm { color: var(--color-brand-primary); }

.cte-cancel:active,
.cte-confirm:active { background: var(--cte-press); }

@keyframes cte-fade { from { opacity: 0; } }
@keyframes cte-pop { from { opacity: 0; transform: scale(1.06); } }
</style>
