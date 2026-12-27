<template>
  <div class="reader-analytics">
    <MobileSettingsNav title="Your Analytics" back-to="/profile" aria-label="Analytics navigation" />
    <main class="shell">
      <NuxtLink class="wide-back" to="/profile"><i class="ri-arrow-left-line"></i> Profile</NuxtLink>

      <SegmentTabs :model-value="range" :options="READER_RANGES" label="Time range" @update:model-value="setRange" />

      <div v-if="range !== 'all'" class="period">
        <button type="button" aria-label="Earlier" @click="offset += 1"><i class="ri-arrow-left-s-line"></i></button>
        <span aria-live="polite">{{ stats.label }}</span>
        <button type="button" aria-label="Later" :disabled="offset === 0" @click="offset -= 1"><i class="ri-arrow-right-s-line"></i></button>
      </div>

      <section class="summary" aria-label="Your reading summary">
        <p>{{ stats.summary }}</p>
        <p v-if="change" class="change" :class="change.direction"><i :class="change.icon" aria-hidden="true"></i>{{ change.text }}</p>
      </section>

      <section class="card rings-section" aria-label="Total time">
        <ActivityRings :read="stats.read" :listened="stats.listened" />
      </section>

      <section class="tiles" aria-label="Highlights">
        <div v-for="tile in tiles" :key="tile.label" class="tile">
          <strong>{{ tile.value }}</strong>
          <span>{{ tile.label }}</span>
        </div>
      </section>

      <section class="card" aria-label="Reading activity">
        <ActivityChart
          :subtitle="range === 'all' ? 'Last 12 months' : stats.label"
          :days="stats.chart"
          :busiest-label="byMonth ? 'Busiest Month' : 'Busiest Day'"
          :average-label="byMonth ? 'monthly average' : 'daily average'"
        />
      </section>

      <section v-if="stats.finished.length" class="card" aria-label="Finished books">
        <h2>Finished <small>{{ stats.finished.length }}</small></h2>
        <div class="covers">
          <NuxtLink v-for="book in stats.finished.slice(0, 30)" :key="book.id" :to="`/analytics/${book.id}`" :aria-label="book.title">
            <img v-if="book.cover" :src="book.cover" alt="" loading="lazy" />
            <span v-else class="no-cover">{{ book.title }}</span>
          </NuxtLink>
        </div>
      </section>

      <section v-if="stats.genres.length" class="card" aria-label="Top genres">
        <h2>Top Genres</h2>
        <RankedBars :rows="bars(stats.genres)" />
      </section>

      <section v-if="stats.authors.length" class="card" aria-label="Top authors">
        <h2>Top Authors</h2>
        <RankedBars :rows="bars(stats.authors)" />
      </section>

      <section v-if="stats.books.length" class="card" aria-label="Most time spent">
        <h2>Most Time With</h2>
        <NuxtLink v-for="item in stats.books.slice(0, 5)" :key="item.book.id" class="book-row" :to="`/analytics/${item.book.id}`">
          <img v-if="item.book.cover" :src="item.book.cover" alt="" loading="lazy" />
          <span v-else class="no-cover"></span>
          <span class="book-copy">
            <span class="book-title">{{ item.book.title }}</span>
            <small>{{ item.book.author }}</small>
          </span>
          <span class="book-time">{{ clockDuration(item.seconds) }}</span>
          <i class="ri-arrow-right-s-line" aria-hidden="true"></i>
        </NuxtLink>
      </section>

      <section class="card" aria-label="Consistency">
        <h2>Consistency</h2>
        <DayGrid :days="stats.days" :today="today" />
      </section>

      <p class="footnote">Worked out on this device from the time the reader is open and narration plays. Reading from before Pages kept track isn't included.</p>
    </main>
    <MobileBottomNav />
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import MobileSettingsNav from '~/components/mobile/MobileSettingsNav.vue'
import MobileBottomNav from '~/components/mobile/MobileBottomNav.vue'
import ActivityChart from '~/components/shared/analytics/ActivityChart.vue'
import ActivityRings from '~/components/shared/analytics/ActivityRings.vue'
import DayGrid from '~/components/shared/analytics/DayGrid.vue'
import RankedBars from '~/components/shared/analytics/RankedBars.vue'
import SegmentTabs from '~/components/shared/analytics/SegmentTabs.vue'
import { readAllBookAnalytics } from '~/composables/useBookAnalytics'
import { useBooks } from '~/composables/useBooks'
import { clockDuration } from '~/utils/analyticsFormat'
import { buildReaderAnalytics, READER_RANGES } from '~/utils/readerAnalytics'

const { books, initialized, fetchAllData } = useBooks()
const range = ref('week')
const offset = ref(0)
const today = ref(new Date())
const records = ref({})

const setRange = (value) => {
  range.value = value
  offset.value = 0
}
const byMonth = computed(() => range.value === 'year' || range.value === 'all')
const stats = computed(() => buildReaderAnalytics({
  books: books.value,
  records: records.value,
  range: range.value,
  offset: offset.value,
  today: today.value,
}))

const change = computed(() => {
  const before = stats.value.previousSeconds
  if (!before || !stats.value.seconds) return null
  const percent = Math.round((stats.value.seconds / before - 1) * 100)
  const than = `than the ${range.value} before${offset.value === 0 ? ' at this point' : ''}`
  if (!percent) return { direction: 'level', icon: 'ri-equal-line', text: `Level with the ${range.value} before` }
  const size = Math.abs(percent) > 999 ? `${Math.round(stats.value.seconds / before)}×` : `${Math.abs(percent)}%`
  return percent > 0
    ? { direction: 'up', icon: 'ri-arrow-up-line', text: `${size} more ${than}` }
    : { direction: 'down', icon: 'ri-arrow-down-line', text: `${size} less ${than}` }
})

const plural = (count, word) => `${count.toLocaleString()} ${word}${count === 1 ? '' : 's'}`
const tiles = computed(() => [
  { value: stats.value.finished.length.toLocaleString(), label: 'Books finished' },
  { value: stats.value.activeDays.toLocaleString(), label: 'Active days' },
  { value: plural(stats.value.streak, 'day'), label: 'Reading streak' },
  { value: plural(stats.value.bestStreak, 'day'), label: 'Best streak' },
  ...(range.value === 'all' ? [
    { value: stats.value.pagesTurned.toLocaleString(), label: 'Pages turned' },
    { value: stats.value.sessions.toLocaleString(), label: 'Sessions' },
  ] : []),
])

const bars = (rows) => rows.map((row) => ({
  key: row.name,
  label: row.name,
  note: plural(row.books, 'book'),
  value: row.seconds,
  text: clockDuration(row.seconds),
}))

onMounted(async () => {
  today.value = new Date()
  records.value = readAllBookAnalytics()
  if (!initialized.value) await fetchAllData()
})
</script>

<style scoped>
.reader-analytics {
  --series-read: var(--color-brand-primary);
  --series-listen: #ff9f0a;
  min-height: 100dvh;
  background: var(--color-background-app);
  color: var(--color-text-primary);
  font-family: var(--mobile-font-family, inherit);
}
.shell { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; width: min(100%, 680px); margin: 0 auto; padding: 8px var(--mobile-page-padding-inline, 18px) calc(var(--mobile-bottom-nav-height, 72px) + 38px); }
.wide-back { display: inline-flex; align-items: center; gap: 9px; margin-bottom: 12px; color: var(--color-text-secondary); font-size: .85rem; text-decoration: none; }

.period { display: flex; align-items: center; justify-content: space-between; }
.period span { font-size: 1rem; }
.period button { display: grid; width: 44px; height: 40px; place-items: center; border: 0; background: none; color: var(--color-text-primary); font-size: 1.4rem; cursor: pointer; }
.period button:disabled { opacity: .25; cursor: default; }

.summary { padding: 8px 4px 10px; }
.summary p { margin: 0; font-size: 1.22rem; line-height: 1.42; letter-spacing: -.01em; text-wrap: pretty; }
.summary .change { display: flex; align-items: center; gap: 5px; margin-top: 9px; color: var(--color-text-muted); font-size: .88rem; letter-spacing: 0; }
.change.up i { color: #16a34a; }
.change.down i { color: #dc2626; }

.card { min-width: 0; padding: 18px; border-radius: var(--settings-radius, 16px); background: var(--color-settings-group); }
.rings-section { padding: 26px 16px 22px; }
.card h2 { display: flex; align-items: baseline; gap: 7px; margin: 0 0 14px; font-size: 1.12rem; letter-spacing: -.01em; }
.card h2 small { color: var(--color-text-muted); font-size: .9rem; }

.tiles { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.tile { display: grid; gap: 2px; padding: 15px 18px; border-radius: var(--settings-radius, 16px); background: var(--color-settings-group); }
.tile strong { font-size: 1.4rem; letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
.tile span { color: var(--color-text-muted); font-size: .82rem; }

.covers { display: flex; gap: 10px; margin: 0 -18px; padding: 0 18px; overflow-x: auto; }
.covers a { flex: 0 0 72px; color: inherit; text-decoration: none; }
.covers img, .covers .no-cover { display: block; width: 72px; height: 108px; border-radius: 6px; object-fit: cover; }
.no-cover { padding: 6px; overflow: hidden; box-sizing: border-box; background: color-mix(in srgb, var(--color-text-muted) 18%, transparent); font-size: .66rem; }

.book-row { display: grid; grid-template-columns: 38px minmax(0, 1fr) auto auto; align-items: center; gap: 12px; padding: 9px 0; color: inherit; text-decoration: none; }
.book-row + .book-row { border-top: 1px solid var(--color-border-subtle); }
.book-row:last-child { padding-bottom: 0; }
.book-row img, .book-row .no-cover { display: block; width: 38px; height: 56px; padding: 0; border-radius: 4px; object-fit: cover; }
.book-copy { display: grid; gap: 1px; min-width: 0; }
.book-title, .book-copy small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.book-copy small { color: var(--color-text-muted); font-size: .8rem; }
.book-time { color: var(--color-text-secondary); font-size: .9rem; font-variant-numeric: tabular-nums; }
.book-row i { color: var(--color-text-muted); }

.footnote { margin: 4px 16px 0; color: var(--color-text-muted); font-size: .76rem; line-height: 1.5; }
@media (max-width: 1024px) and (orientation: portrait), (max-width: 768px) { .wide-back { display: none; } }
</style>
