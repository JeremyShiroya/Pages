<template>
  <div class="accents-page">
    <MobileSettingsNav title="Advanced" back-to="/settings/theme" aria-label="Advanced theme navigation" />

    <main class="accents-body">
      <SegmentTabs :model-value="part.id" :options="ACCENT_PARTS" label="What to colour" @update:model-value="show" />

      <!-- The app's own components, not drawings of them, so what is shown here
           is what the colour does. Nothing in it can be tapped. -->
      <div class="preview" :class="part.id" role="img" :aria-label="`${part.label} in ${accentLabel(shown)}`">
        <div class="preview-inner" inert>
          <BookActionSheet v-if="part.id === 'modals'" open inline accent-option :book="sample" :cover-url="sample.cover" @cover-error="onCoverError($event, sample.title)" />
          <LibraryFilterSheet v-else-if="part.id === 'filter'" open inline active :document-types="DOCUMENT_TYPES" :formats="FORMATS" />
          <template v-else>
            <HomeContinueReadingCard :book="{ ...sample, progress: 62 }" />
            <div class="progress-rows">
              <div><span>Halfway</span><BookProgressDisplay :progress="50" /></div>
              <div><span>Finished</span><BookProgressDisplay :progress="100" /></div>
              <div><span>Narration</span><i class="scrubber" aria-hidden="true"></i></div>
            </div>
          </template>
        </div>
      </div>
      <p class="footnote">{{ NOTES[part.id] }}</p>

      <section :aria-label="`${part.label} colour`">
        <!-- First: the default, and the way back to the app's accent. -->
        <div class="card">
          <button type="button" class="match" role="radio" :aria-checked="follows" @click="choose('accent')">
            <span class="dot" :class="{ mono: settings.accentColor === 'mono' }" :style="{ background: swatchFor(settings.accentColor) }"></span>
            <span class="match-label">Match Accent</span>
            <span class="match-value">{{ accentLabel(settings.accentColor) }}</span>
            <i v-if="follows" class="ri-check-line" aria-hidden="true"></i>
          </button>
        </div>
        <div class="card swatches" role="radiogroup" :aria-label="`${part.label} colour`">
          <button
            v-for="accent in ACCENT_SWATCHES"
            :key="accent.id"
            type="button"
            role="radio"
            class="option"
            :class="{ active: settings[part.setting] === accent.id }"
            :aria-checked="settings[part.setting] === accent.id"
            :aria-label="accent.label"
            @click="choose(accent.id)"
          >
            <span class="swatch" :class="{ mono: accent.id === 'mono' }" :style="{ '--swatch': swatchFor(accent.id), '--swatch-ring': accent.ring || swatchFor(accent.id) }">
              <i v-if="settings[part.setting] === accent.id" class="ri-check-line" aria-hidden="true"></i>
            </span>
            <span class="name">{{ accent.label }}</span>
          </button>
        </div>
      </section>

      <button v-if="anyOwn" type="button" class="reset" @click="resetAll">Use App Accent for All</button>
    </main>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import MobileSettingsNav from '~/components/mobile/MobileSettingsNav.vue'
import BookActionSheet from '~/components/shared/BookActionSheet.vue'
import BookProgressDisplay from '~/components/shared/BookProgressDisplay.vue'
import HomeContinueReadingCard from '~/components/shared/HomeContinueReadingCard.vue'
import LibraryFilterSheet from '~/components/shared/LibraryFilterSheet.vue'
import SegmentTabs from '~/components/shared/analytics/SegmentTabs.vue'
import { useBooks } from '~/composables/useBooks'
import { onCoverError } from '~/composables/useCoverFallback'
import { usePagesSettings } from '~/composables/usePagesSettings'
import { ACCENT_PARTS, ACCENT_SWATCHES, accentLabel, isAccentId } from '~/utils/accentPalette'

const NOTES = {
  modals: 'Colours a book\'s options, cover, playlist, synopsis and conversion sheets.',
  progress: 'Colours progress on book cards, book pages, narration and downloads. A book with a colour of its own keeps it.',
  filter: 'Colours Filter & Sort on the Books page.',
}
const DOCUMENT_TYPES = [{ value: 'all', label: 'All files' }, { value: 'book', label: 'Books' }, { value: 'personal', label: 'Personal documents' }]
const FORMATS = [{ value: 'all', label: 'All formats' }, { value: 'epub', label: 'EPUB' }, { value: 'pdf', label: 'PDF' }]

const route = useRoute()
const router = useRouter()
const { settings, updateSettings } = usePagesSettings()
const { books, fetchAllData } = useBooks()
const isDark = computed(() => settings.value.readerTheme === 'dark')

const part = computed(() => ACCENT_PARTS.find((item) => item.id === route.query.part) || ACCENT_PARTS[0])
const show = (id) => router.replace({ query: { part: id } })

const follows = computed(() => !isAccentId(settings.value[part.value.setting]))
const shown = computed(() => (follows.value ? settings.value.accentColor : settings.value[part.value.setting]))
const swatchFor = (id) => {
  const accent = ACCENT_SWATCHES.find((item) => item.id === id) || ACCENT_SWATCHES[0]
  return isDark.value ? accent.dark : accent.light
}
const choose = (id) => updateSettings({ [part.value.setting]: id })

const anyOwn = computed(() => ACCENT_PARTS.some((item) => isAccentId(settings.value[item.setting])))
const resetAll = () => updateSettings(Object.fromEntries(ACCENT_PARTS.map((item) => [item.setting, 'accent'])))

// One of the reader's own books, or a made-up one in an empty library.
const sample = computed(() => {
  const own = (books.value || []).find((book) => book.cover) || books.value?.[0]
  return own ? { ...own } : { id: 'preview', title: 'Your Book', author: 'Its Author', cover: '', format: 'epub', progress: 62 }
})
onMounted(() => { void fetchAllData() })
</script>

<style scoped>
.accents-page { min-height: 100vh; background: var(--color-settings-background); color: var(--color-text-primary); font-family: var(--mobile-font-family); }
.accents-body { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; max-width: 600px; margin: 0 auto; padding: 14px var(--settings-gutter) calc(60px + env(safe-area-inset-bottom)); }

/* The sheets are taller than the space above the colours: their top shows, and
   the rest fades out. */
.preview { position: relative; max-height: 336px; overflow: hidden; border-radius: 20px; box-shadow: 0 0 0 1px var(--color-border-subtle); }
.preview:not(.progress)::after { position: absolute; right: 0; bottom: 0; left: 0; height: 44px; background: linear-gradient(transparent, var(--color-settings-background)); content: ""; pointer-events: none; }
.preview.progress { padding: 14px; background: var(--color-settings-group); }
.progress-rows { display: grid; gap: 14px; padding: 18px 4px 4px; }
.progress-rows > div { display: grid; grid-template-columns: 84px minmax(0, 1fr); align-items: center; gap: 10px; min-height: 20px; }
.progress-rows > div > span:first-child { color: var(--color-text-muted); font-size: 14px; }
.scrubber { position: relative; height: 5px; border-radius: 999px; background: linear-gradient(to right, var(--color-progress-fill) 38%, color-mix(in srgb, var(--color-text-muted) 30%, transparent) 38%); }
.scrubber::after { position: absolute; top: 50%; left: 38%; width: 14px; height: 14px; border-radius: 50%; background: var(--color-progress-fill); transform: translate(-50%, -50%); content: ""; }
.footnote { margin: -4px var(--settings-row-inset, 16px) 4px; color: var(--color-text-muted); font-size: var(--settings-caption-size, 13px); line-height: 1.4; }

.card { overflow: hidden; border-radius: var(--settings-radius, 14px); background: var(--color-settings-group); }
.card + .card { margin-top: 12px; }
.match { display: grid; width: 100%; grid-template-columns: 26px minmax(0, 1fr) auto 22px; align-items: center; gap: 12px; min-height: 52px; padding: 0 var(--settings-row-inset, 16px); border: 0; background: transparent; color: var(--color-text-primary); font: inherit; text-align: left; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.match:active { background: var(--color-surface-hover); }
.match > i { color: var(--color-brand-primary); font-size: 22px; }
.match-label { font-size: var(--settings-label-size); }
.match-value { color: var(--color-text-muted); font-size: var(--settings-label-size); }
.dot { width: 26px; height: 26px; border-radius: 50%; }

.swatches { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); row-gap: 12px; padding: 16px 10px 8px; }
.option { display: grid; justify-items: center; align-content: start; gap: 7px; padding: 0 0 6px; border: 0; background: none; color: var(--color-text-muted); font: inherit; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.swatch { display: grid; width: 40px; height: 40px; place-items: center; border-radius: 50%; background: var(--swatch); color: #fff; font-size: 22px; transition: box-shadow .16s ease, transform .16s ease; }
.option.active .swatch { box-shadow: 0 0 0 2.5px var(--color-settings-group), 0 0 0 4.5px var(--swatch-ring); }
.swatch.mono, .dot.mono { box-shadow: inset 0 0 0 1px rgba(128, 128, 128, .55); }
.option.active .swatch.mono { box-shadow: inset 0 0 0 1px rgba(128, 128, 128, .55), 0 0 0 2.5px var(--color-settings-group), 0 0 0 4.5px var(--swatch-ring); }
.option:active .swatch { transform: scale(.92); }
.name { font-size: 11.5px; line-height: 1.2; text-align: center; }
.option.active .name { color: var(--color-text-primary); }
.reset { min-height: 48px; border: 0; border-radius: var(--settings-radius, 14px); background: var(--color-settings-group); color: var(--color-brand-primary); font: inherit; font-size: var(--settings-label-size); cursor: pointer; }
@media (max-width: 340px) { .swatches { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
</style>
