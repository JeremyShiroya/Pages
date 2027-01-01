<template>
  <div class="theme-page">
    <MobileSettingsNav title="Theme" back-to="/settings" aria-label="Theme navigation" />

    <main class="theme-body">
      <!-- Appearance: three outlined cards, the chosen one inked in. -->
      <section aria-labelledby="theme-mode-title">
        <h2 id="theme-mode-title" class="theme-section-title">Appearance</h2>
        <div class="mode-cards" role="radiogroup" aria-labelledby="theme-mode-title">
          <button
            v-for="mode in modes"
            :key="mode.id"
            type="button"
            role="radio"
            class="mode-card"
            :class="{ active: settings.themeMode === mode.id }"
            :aria-checked="settings.themeMode === mode.id"
            @click="updateSettings({ themeMode: mode.id })"
          >
            <i :class="mode.icon" aria-hidden="true"></i>
            <span>{{ mode.label }}</span>
          </button>
        </div>
        <p class="theme-footnote">System follows your phone's light and dark setting.</p>
      </section>

      <!-- Accent: tints every control, icon and highlight that was purple. -->
      <section aria-labelledby="theme-accent-title">
        <h2 id="theme-accent-title" class="theme-section-title">Accent Colour</h2>
        <div class="accent-card">
          <div class="accent-grid" role="radiogroup" aria-labelledby="theme-accent-title">
            <button
              v-for="accent in accents"
              :key="accent.id"
              type="button"
              role="radio"
              class="accent-option"
              :class="{ active: settings.accentColor === accent.id }"
              :aria-checked="settings.accentColor === accent.id"
              :aria-label="accent.label"
              @click="chooseAccent(accent.id)"
            >
              <span class="accent-swatch" :class="{ mono: accent.id === 'mono' }" :style="{ '--swatch': isDark ? accent.dark : accent.light, '--swatch-ring': accent.ring || (isDark ? accent.dark : accent.light) }">
                <i v-if="settings.accentColor === accent.id" class="ri-check-line" aria-hidden="true"></i>
              </span>
              <span class="accent-name">{{ accent.label }}</span>
            </button>
          </div>
        </div>
        <p class="theme-footnote">Buttons, icons, progress and highlights take this colour.</p>
      </section>

      <!-- Advanced: parts that can wear a colour of their own. -->
      <section aria-labelledby="theme-advanced-title">
        <h2 id="theme-advanced-title" class="theme-section-title">Advanced</h2>
        <div class="advanced-card">
          <NuxtLink v-for="part in ACCENT_PARTS" :key="part.id" class="advanced-row" :to="{ path: '/settings/accents', query: { part: part.id } }">
            <span class="advanced-dot" :class="{ mono: partAccent(part) === 'mono' }" :style="{ background: swatchFor(partAccent(part)) }"></span>
            <span class="advanced-label">{{ part.label }}</span>
            <span class="advanced-value">{{ followsApp(part) ? 'Match Accent' : accentLabel(partAccent(part)) }}</span>
            <i class="ri-arrow-right-s-line" aria-hidden="true"></i>
          </NuxtLink>
        </div>
        <p class="theme-footnote">Give these a colour of their own, with a preview of each.</p>
      </section>
    </main>

  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import MobileSettingsNav from '~/components/mobile/MobileSettingsNav.vue'
import { usePagesSettings } from '~/composables/usePagesSettings'
import { ACCENT_PARTS, ACCENT_SWATCHES, accentLabel, isAccentId } from '~/utils/accentPalette'

const { settings, updateSettings } = usePagesSettings()
const isDark = computed(() => settings.value.readerTheme === 'dark')

const modes = [
  { id: 'system', label: 'System', icon: 'ri-contrast-line' },
  { id: 'light', label: 'Light', icon: 'ri-sun-line' },
  { id: 'dark', label: 'Dark', icon: 'ri-moon-line' },
]

// Swatches show each accent as it will look in the current theme (the dark
// theme uses brighter shades).
const accents = ACCENT_SWATCHES

const followsApp = (part) => !isAccentId(settings.value[part.setting])
const partAccent = (part) => (followsApp(part) ? settings.value.accentColor : settings.value[part.setting])
const chooseAccent = (id) => updateSettings({ accentColor: id })
const swatchFor = (id) => {
  const accent = accents.find((item) => item.id === id) || accents[0]
  return isDark.value ? accent.dark : accent.light
}

</script>

<style scoped>
.theme-page {
  min-height: 100vh;
  background: var(--color-settings-background);
  color: var(--color-text-primary);
  font-family: var(--mobile-font-family);
}

.theme-body {
  display: grid;
  gap: var(--settings-section-gap, 30px);
  max-width: 600px;
  margin: 0 auto;
  padding: 18px var(--settings-gutter) calc(60px + env(safe-area-inset-bottom));
}

.theme-section-title {
  margin: 0 0 var(--settings-header-gap, 8px) var(--settings-row-inset, 16px);
  color: var(--color-text-muted);
  font-size: var(--settings-header-size);
  font-weight: 400;
  letter-spacing: 0.02em;
  text-transform: uppercase;
}

.theme-footnote {
  margin: 10px var(--settings-row-inset, 16px) 0;
  color: var(--color-text-muted);
  font-size: var(--settings-caption-size, 13px);
  line-height: 1.4;
}

/* ── Appearance cards ── */
.mode-cards {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.mode-card {
  display: grid;
  align-content: space-between;
  justify-items: start;
  gap: 18px;
  min-height: 96px;
  padding: 14px 14px 13px;
  border: 1.5px solid color-mix(in srgb, var(--color-text-primary) 14%, transparent);
  border-radius: 16px;
  background: var(--color-settings-group);
  color: color-mix(in srgb, var(--color-text-primary) 34%, transparent);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.16s ease, color 0.16s ease;
  -webkit-tap-highlight-color: transparent;
}

.mode-card i {
  font-size: 24px;
  line-height: 1;
}

.mode-card span {
  font-size: 16px;
}

.mode-card.active {
  border-color: var(--color-text-primary);
  border-width: 2px;
  padding: 13.5px 13.5px 12.5px;
  color: var(--color-text-primary);
}

.mode-card.active span {
  font-weight: 600 !important;
}

.mode-card:active {
  transform: scale(0.98);
}

/* ── Accent swatches ── */
.accent-card {
  padding: 16px 10px 8px;
  border-radius: var(--settings-radius, 14px);
  background: var(--color-settings-group);
}

.accent-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  row-gap: 12px;
}

.accent-option {
  display: grid;
  justify-items: center;
  gap: 7px;
  padding: 0 0 6px;
  border: 0;
  background: none;
  color: var(--color-text-muted);
  font: inherit;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.accent-swatch {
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

/* The chosen swatch: a gap, then a ring in its own colour. */
.accent-option.active .accent-swatch {
  box-shadow: 0 0 0 2.5px var(--color-settings-group), 0 0 0 4.5px var(--swatch-ring);
}

/* Black & White: outlined, so both halves show on light and dark cards. */
.accent-swatch.mono { box-shadow: inset 0 0 0 1px rgba(128, 128, 128, 0.55); }
.accent-option.active .accent-swatch.mono { box-shadow: inset 0 0 0 1px rgba(128, 128, 128, 0.55), 0 0 0 2.5px var(--color-settings-group), 0 0 0 4.5px var(--swatch-ring); }

.accent-option:active .accent-swatch {
  transform: scale(0.92);
}

.accent-name {
  font-size: 11.5px;
  line-height: 1.2;
  text-align: center;
}

.accent-option.active .accent-name {
  color: var(--color-text-primary);
}

/* ── Advanced ── */
.advanced-card { overflow: hidden; border-radius: var(--settings-radius, 14px); background: var(--color-settings-group); }
.advanced-row { position: relative; display: grid; grid-template-columns: 26px minmax(0, 1fr) auto 20px; align-items: center; gap: 12px; min-height: 54px; padding: 0 12px 0 var(--settings-row-inset, 16px); color: var(--color-text-primary); text-decoration: none; }
.advanced-row + .advanced-row::before { position: absolute; top: 0; right: 0; left: calc(var(--settings-row-inset, 16px) + 38px); height: 1px; background: var(--color-border-subtle); content: ""; }
.advanced-row:active { background: var(--color-surface-hover); }
.advanced-dot { width: 26px; height: 26px; border-radius: 50%; }
.advanced-dot.mono { box-shadow: inset 0 0 0 1px rgba(128, 128, 128, 0.55); }
.advanced-label { font-size: var(--settings-label-size); }
.advanced-value, .advanced-row > i { color: var(--color-text-muted); font-size: var(--settings-label-size); }

@media (max-width: 340px) {
  .accent-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}
</style>
