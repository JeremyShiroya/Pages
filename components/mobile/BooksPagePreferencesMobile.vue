<template>
  <main class="books-page-settings">
    <MobileSettingsNav title="Books Page" back-to="/settings/preferences" aria-label="Books page settings" />

    <div class="settings-scroll">
      <p class="intro">How the Books page looks in list view. Grid view is not affected.</p>

      <section class="setting-card" aria-labelledby="list-style-title">
        <div class="section-heading">
          <h2 id="list-style-title">List Style</h2>
          <p>Standard shows each book as a card with its details and progress. Minimal shows one row per book with its cover, title and author.</p>
        </div>
        <div class="choice-grid" role="radiogroup" aria-labelledby="list-style-title">
          <button
            v-for="choice in listChoices"
            :key="choice.value"
            type="button"
            role="radio"
            class="visual-choice"
            :class="{ selected: listStyle === choice.value }"
            :aria-checked="listStyle === choice.value"
            @click="set('libraryListStyle', choice.value)"
          >
            <!-- Drawn previews of each style. -->
            <span v-if="choice.value === 'standard'" class="choice-art art-standard" aria-hidden="true">
              <i v-for="n in 2" :key="n"><b></b><span><em></em><small></small><small></small><s></s></span></i>
            </span>
            <span v-else class="choice-art art-minimal" aria-hidden="true">
              <i v-for="n in 3" :key="n"><b></b><span><em></em><small></small></span><u></u></i>
            </span>
            <span class="choice-label">
              {{ choice.label }}
              <i v-if="listStyle === choice.value" class="ri-check-line"></i>
            </span>
          </button>
        </div>
      </section>
    </div>
  </main>
</template>

<script setup>
import { computed } from 'vue'
import { usePagesSettings } from '~/composables/usePagesSettings'
import MobileSettingsNav from './MobileSettingsNav.vue'

const { settings, updateSettings } = usePagesSettings()
const set = (key, value) => updateSettings({ [key]: value })
const listStyle = computed(() => settings.value.libraryListStyle || 'standard')
const listChoices = [
  { value: 'standard', label: 'Standard' },
  { value: 'minimal', label: 'Minimal' },
]
</script>

<style scoped>
.books-page-settings { min-height: 100vh; background: var(--color-settings-background); color: var(--color-text-primary); font-family: var(--mobile-font-family); }
.settings-scroll { display: grid; gap: 24px; width: min(760px, 100%); margin: 0 auto; padding: 8px var(--settings-gutter) calc(var(--mobile-bottom-nav-height) + env(safe-area-inset-bottom) + 28px); }
.intro { margin: 0 var(--settings-row-inset) 2px; color: var(--color-text-secondary); font-size: 14px; line-height: 1.5; }
.setting-card { display: grid; gap: 16px; padding: var(--settings-row-pad-y) var(--settings-row-inset); border-radius: var(--settings-radius); background: var(--color-settings-group); }
.section-heading h2 { margin: 0; font-size: var(--settings-label-size); font-weight: 400; }
.section-heading p { margin: 4px 0 0; color: var(--color-text-muted); font-size: var(--settings-caption-size); line-height: 1.4; }
.choice-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.visual-choice { display: grid; min-width: 0; gap: 7px; padding: 6px; border: 1px solid var(--color-border-card); border-radius: 17px; background: var(--color-surface-card); color: var(--color-text-primary); font: inherit; cursor: pointer; text-align: left; }
.visual-choice.selected { border-color: var(--color-brand-primary); box-shadow: 0 0 0 1px var(--color-brand-primary); }
.choice-art { position: relative; display: block; height: 118px; overflow: hidden; border-radius: 11px; background: var(--color-background-app); }
.choice-label { display: flex; align-items: center; justify-content: space-between; gap: 2px; min-height: 26px; padding: 0 3px; font-size: 12px; line-height: 1.2; }
.choice-label i { color: var(--color-brand-primary); font-size: 16px; }

/* Standard: cards with a cover, details and a progress bar. */
.art-standard { display: grid; align-content: start; gap: 7px; padding: 8px; }
.art-standard > i { display: grid; grid-template-columns: 30px 1fr; gap: 8px; padding: 6px; border: 1px solid var(--color-border-card); border-radius: 8px; }
.art-standard b { display: block; width: 30px; height: 40px; border-radius: 3px; background: var(--color-brand-primary-muted); }
.art-standard span { display: grid; align-content: center; gap: 4px; }
.art-standard em { display: block; width: 70%; height: 4px; border-radius: 9px; background: var(--color-text-secondary); opacity: 0.55; }
.art-standard small { display: block; width: 50%; height: 3px; border-radius: 9px; background: var(--color-border-card); }
.art-standard s { display: block; width: 85%; height: 3px; border-radius: 9px; background: var(--color-brand-primary); text-decoration: none; }

/* Minimal: rows of cover, two text lines, a more mark, and a hairline. */
.art-minimal { display: grid; align-content: start; gap: 0; padding: 4px 10px; }
.art-minimal > i { display: grid; grid-template-columns: 18px 1fr 4px; align-items: center; gap: 8px; height: 36px; border-bottom: 1px solid var(--color-border-card); }
.art-minimal > i:last-child { border-bottom: 0; }
.art-minimal b { display: block; width: 18px; height: 27px; border-radius: 3px; background: var(--color-brand-primary-muted); }
.art-minimal span { display: grid; gap: 4px; }
.art-minimal em { display: block; width: 70%; height: 4px; border-radius: 9px; background: var(--color-text-secondary); opacity: 0.55; }
.art-minimal small { display: block; width: 45%; height: 3px; border-radius: 9px; background: var(--color-border-card); }
.art-minimal u { display: block; width: 3px; height: 11px; border-radius: 2px; background: radial-gradient(circle, var(--color-text-secondary) 1.2px, transparent 1.4px) 0 0 / 3px 4px repeat-y; text-decoration: none; }
</style>
