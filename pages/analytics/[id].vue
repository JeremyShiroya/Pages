<template>
  <div class="analytics-page">
    <MobileSettingsNav title="Analytics" :back-to="`/book/${bookId}`" aria-label="Book analytics navigation">
      <template v-if="book" #actions>
        <button type="button" class="share-button" aria-label="Share your reading" aria-haspopup="dialog" @click="shareOpen = true">
          <i class="ri-share-2-line" aria-hidden="true"></i>
        </button>
      </template>
    </MobileSettingsNav>
    <ShareCardSheet v-if="book" :open="shareOpen" :book="book" :cards="shareCards" @close="shareOpen = false" />
    <main class="analytics-shell">
      <NuxtLink class="desktop-back" :to="`/book/${bookId}`"><i class="ri-arrow-left-line"></i> Book details</NuxtLink>
      <button v-if="book" type="button" class="desktop-back desktop-share" aria-haspopup="dialog" @click="shareOpen = true"><i class="ri-share-2-line" aria-hidden="true"></i> Share your reading</button>

      <div v-if="!book && !loading" class="empty-book">Book not found.</div>
      <template v-else-if="book">
        <!-- The book, centred, with how far through it is as a ring
             (Apple Fitness / Health style). -->
        <header class="masthead">
          <div class="mast-cover-wrap">
            <img class="mast-cover" :src="book.cover || ''" :alt="book.title" @error="(event) => { event.target.style.visibility = 'hidden' }" />
          </div>
          <h1>{{ book.title }}</h1>
          <p v-if="book.author" class="byline">{{ book.author }}</p>
          <div class="progress-pill" :class="{ done: completed }">
            <svg class="ring" viewBox="0 0 36 36" aria-hidden="true">
              <circle class="ring-track" cx="18" cy="18" r="15.5" />
              <circle class="ring-fill" cx="18" cy="18" r="15.5" :style="{ strokeDashoffset: ringOffset }" />
            </svg>
            <span>{{ completed ? `Finished${completedLabel ? ` ${completedLabel}` : ''}` : `${progress}% through` }}</span>
          </div>
        </header>

        <template v-if="trackedSeconds">
          <SegmentTabs v-model="view" class="view-tabs" :options="VIEWS" label="Activity shown" />

          <section class="card hero" aria-label="Total time">
            <ActivityRings :read="readSeconds" :listened="listenedSeconds" :mode="view" />
          </section>

          <section class="card" aria-label="Reading activity">
            <ActivityChart :title="chartTitle" subtitle="Last 14 days" :days="recentDays" :mode="view" />
          </section>
        </template>
        <section v-else class="card" aria-label="Total time">
          <p class="empty-metric">Time tracking begins the next time you read or listen to this book.</p>
        </section>

        <section v-if="view !== 'listened'" class="card" aria-label="Pace">
          <h3 class="card-title">Pace</h3>
          <PaceGauge :seconds-per-page="secondsPerPage" :page="pagePace" :chapter="chapterPace" />
        </section>

        <div class="insights">
          <InsightCard
            title="Reading Sessions"
            :lead="sessions ? `${averageSession} average` : 'Counted from now on'"
            :note="`${sessions} session${sessions === 1 ? '' : 's'}`"
          >
            <template #art>
              <span class="session-ring"><i class="ri-timer-line"></i></span>
            </template>
          </InsightCard>

          <InsightCard title="Timeline" :lead="timelineLead" :note="startedLabel ? `Started ${startedLabel}` : 'No start date yet'">
            <template #art>
              <span class="track">
                <i v-for="dot in timelineDots" :key="dot.key" :class="{ active: dot.active, now: dot.now }"></i>
              </span>
            </template>
            <template #details>
              <dl class="facts">
                <div v-for="fact in timelineFacts" :key="fact.label"><dt>{{ fact.label }}</dt><dd>{{ fact.value }}</dd></div>
              </dl>
            </template>
          </InsightCard>

          <InsightCard
            title="Consistency"
            :lead="`Active Days: ${activeDays}`"
            :note="`Streak: ${dayCount(streak)}, best ${dayCount(bestBookStreak)}`"
          >
            <template #art><TrendWave :values="waveValues" /></template>
            <template #details><DayGrid :days="dayRows" :today="today" /></template>
          </InsightCard>
        </div>

        <!-- Where the reader engaged most, as an inset grouped list. -->
        <h2 class="group-title">Your Marks</h2>
        <section class="card list" aria-label="Your marks">
          <div class="list-row">
            <span class="list-icon hl"><i class="ri-mark-pen-fill"></i></span>
            <span class="list-label">Highlights</span>
            <strong>{{ highlightCount }}</strong>
          </div>
          <div class="list-row">
            <span class="list-icon note"><i class="ri-sticky-note-fill"></i></span>
            <span class="list-label">Notes</span>
            <strong>{{ noteCount }}</strong>
          </div>
          <div v-if="topHighlight" class="list-row tall">
            <span class="list-icon hl"><i class="ri-trophy-fill"></i></span>
            <span class="list-label">Most highlighted<small>{{ topHighlight.title }} · {{ topHighlight.count }}</small></span>
          </div>
          <div v-if="topNote" class="list-row tall">
            <span class="list-icon note"><i class="ri-quill-pen-fill"></i></span>
            <span class="list-label">Most notes<small>{{ topNote.title }} · {{ topNote.count }}</small></span>
          </div>
        </section>
        <blockquote v-if="topHighlight?.quote" class="quote">“{{ topHighlight.quote }}”</blockquote>
        <p v-if="!topHighlight && !topNote" class="footnote">Highlights and notes you make while reading will show up here.</p>

        <p class="footnote">Activity from before analytics existed is unavailable. Reading time counts while the reader is open; listening time counts while narration plays. Page time leaves out pages left open for more than ten minutes.</p>
      </template>
    </main>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import MobileSettingsNav from '~/components/mobile/MobileSettingsNav.vue'
import ActivityChart from '~/components/shared/analytics/ActivityChart.vue'
import ActivityRings from '~/components/shared/analytics/ActivityRings.vue'
import DayGrid from '~/components/shared/analytics/DayGrid.vue'
import InsightCard from '~/components/shared/analytics/InsightCard.vue'
import PaceGauge from '~/components/shared/analytics/PaceGauge.vue'
import SegmentTabs from '~/components/shared/analytics/SegmentTabs.vue'
import TrendWave from '~/components/shared/analytics/TrendWave.vue'
import ShareCardSheet from '~/components/shared/ShareCardSheet.vue'
import { readingShareCards } from '~/utils/readingShareCards'
import { clockDuration, formatDuration } from '~/utils/analyticsFormat'
import { useBooks } from '~/composables/useBooks'
import { loadAnnotations, useAnnotations } from '~/composables/useAnnotations'
import { bookStreak, calendarDaysBetween, localDay, longestBookStreak, readBookAnalytics } from '~/composables/useBookAnalytics'

const route = useRoute()
const bookId = computed(() => String(route.params.id || ''))
const { books, initialized, fetchAllData } = useBooks()
const { annotations } = useAnnotations()
const book = computed(() => books.value.find(item => String(item.id) === bookId.value))
const loading = ref(true)
const activity = ref(null)
const today = ref(new Date())
const view = ref('all')

const dayRows = computed(() => activity.value?.days || {})
const readSeconds = computed(() => Object.values(dayRows.value).reduce((sum, day) => sum + (Number(day.read) || 0), 0))
const listenedSeconds = computed(() => Object.values(dayRows.value).reduce((sum, day) => sum + (Number(day.listened) || 0), 0))
const trackedSeconds = computed(() => readSeconds.value + listenedSeconds.value)
const activeDays = computed(() => Object.values(dayRows.value).filter(day => (Number(day.read) || 0) + (Number(day.listened) || 0) > 0).length)
const progress = computed(() => Math.max(0, Math.min(100, Math.round(Number(book.value?.progress) || 0))))
const completed = computed(() => Boolean(activity.value?.completedAt || book.value?.status === 'Read'))
// A book marked Read with no recorded finish date ends at its last activity —
// counting up to TODAY made "days to finish" grow forever after finishing.
const finishedAt = computed(() => activity.value?.completedAt || (completed.value ? activity.value?.lastAt : null))
const daysTaken = computed(() => calendarDaysBetween(activity.value?.firstAt, finishedAt.value || today.value))
const streak = computed(() => bookStreak(dayRows.value, today.value))
const bestBookStreak = computed(() => longestBookStreak(dayRows.value))
const shareOpen = ref(false)
const shareCards = computed(() => readingShareCards({
  book: book.value,
  activity: activity.value,
  completed: completed.value,
  finishedAt: finishedAt.value,
  today: today.value,
}))
const sessions = computed(() => Number(activity.value?.sessions) || 0)

const shortDate = (value) => {
  if (!value) return ''
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: date.getFullYear() === today.value.getFullYear() ? undefined : 'numeric' }) : ''
}
const startedLabel = computed(() => shortDate(activity.value?.firstAt))
const completedLabel = computed(() => (finishedAt.value ? shortDate(finishedAt.value) : ''))


// Per-page speed comes from the time actually measured between page turns.
// Older records only have the page count, so they fall back to read time over
// pages — the old estimate, marked as such.
const timedPages = computed(() => Number(activity.value?.timedPages) || 0)
const pageIsTimed = computed(() => timedPages.value >= 3 && Number(activity.value?.pageSeconds) > 0)
const secondsPerPage = computed(() => {
  if (pageIsTimed.value) return Number(activity.value.pageSeconds) / timedPages.value
  const pages = Number(activity.value?.pagesAdvanced) || 0
  return pages && readSeconds.value ? readSeconds.value / pages : 0
})
const pagePace = computed(() => {
  if (!secondsPerPage.value) return { value: '—', note: 'Turn a few pages to measure' }
  return pageIsTimed.value
    ? { value: clockDuration(secondsPerPage.value), note: `across ${timedPages.value} pages` }
    : { value: `~${clockDuration(secondsPerPage.value)}`, note: 'Estimate, keep turning pages' }
})
// Chapters are timed by how long the reader stayed in each one. Older records
// only have a count — shown as an estimate, and only when it is plausible.
const chapterPace = computed(() => {
  const chapters = (count) => `${count} chapter${count === 1 ? '' : 's'}`
  const timed = Number(activity.value?.timedChapters) || 0
  const seconds = Number(activity.value?.chapterSeconds) || 0
  if (timed && seconds) return { value: formatDuration(seconds / timed), note: chapters(timed) }
  const count = Number(activity.value?.chaptersAdvanced) || 0
  const legacy = count && readSeconds.value ? readSeconds.value / count : 0
  return legacy >= 60
    ? { value: `~${formatDuration(legacy)}`, note: chapters(count) }
    : { value: '—', note: 'Finish a chapter to measure' }
})
const averageSession = computed(() => (sessions.value ? formatDuration(trackedSeconds.value / sessions.value) : '—'))
const dayCount = (count) => `${count} ${count === 1 ? 'day' : 'days'}`

const VIEWS = [
  { id: 'all', label: 'Overview' },
  { id: 'read', label: 'Reading' },
  { id: 'listened', label: 'Audio' },
]
const chartTitle = computed(() => (view.value === 'listened' ? 'Listening Activity' : 'Reading Activity'))

const secondsOn = (key) => (Number(dayRows.value[key]?.read) || 0) + (Number(dayRows.value[key]?.listened) || 0)
const midnight = (value) => { const date = new Date(value); return new Date(date.getFullYear(), date.getMonth(), date.getDate()) }

const timelineLead = computed(() => {
  if (!daysTaken.value) return 'Not started'
  return `${daysTaken.value} ${daysTaken.value === 1 ? 'Day' : 'Days'} ${completed.value ? 'to Finish' : 'Reading'}`
})
// The stretch from the first day to the last (or today), in at most nine
// stops. A filled stop had activity; the ringed one is where the reader is.
const timelineDots = computed(() => {
  const span = Math.min(3660, daysTaken.value || 1)
  const stops = Math.min(9, Math.max(3, span))
  const start = midnight(activity.value?.firstAt || today.value)
  return Array.from({ length: stops }, (_, index) => {
    const from = Math.floor((index * span) / stops)
    const to = Math.max(from + 1, Math.floor(((index + 1) * span) / stops))
    let active = false
    for (let day = from; day < to && !active && index < span; day += 1) {
      const date = new Date(start)
      date.setDate(start.getDate() + day)
      active = secondsOn(localDay(date)) > 0
    }
    return { key: index, active, now: index === Math.min(stops, span) - 1 }
  })
})
const timelineFacts = computed(() => {
  const facts = [
    { label: 'Started', value: startedLabel.value || 'No start date yet' },
    { label: 'Last opened', value: shortDate(activity.value?.lastAt) || 'Not yet' },
  ]
  if (completed.value) {
    facts.push({ label: 'Finished', value: completedLabel.value || 'Date not recorded' })
  } else if (progress.value >= 5 && daysTaken.value) {
    // Assumes the rest goes at the pace so far, days off included.
    const daysLeft = Math.max(1, Math.round((daysTaken.value * (100 - progress.value)) / progress.value))
    const date = new Date(today.value)
    date.setDate(date.getDate() + daysLeft)
    facts.push({ label: 'At this pace, done around', value: daysLeft > 730 ? 'More than 2 years' : shortDate(date) })
  }
  facts.push({ label: 'Days with activity', value: `${activeDays.value} of ${daysTaken.value || 0}` })
  return facts
})
const waveValues = computed(() => Array.from({ length: 28 }, (_, index) => {
  const date = midnight(today.value)
  date.setDate(date.getDate() - 27 + index)
  return secondsOn(localDay(date))
}))

const recentDays = computed(() => Array.from({ length: 14 }, (_, index) => {
  const date = midnight(today.value)
  date.setDate(date.getDate() - 13 + index)
  const row = dayRows.value[localDay(date)] || {}
  return {
    key: localDay(date),
    read: Number(row.read) || 0,
    listened: Number(row.listened) || 0,
    isCurrent: index === 13,
    tick: date.toLocaleDateString(undefined, { weekday: 'narrow' }),
    label: date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }),
  }
}))
const RING_LENGTH = 97.39
const ringOffset = computed(() => RING_LENGTH * (1 - (completed.value ? 100 : progress.value) / 100))

function chapterIndex(chunk) {
  const counts = book.value?.sectionCounts || []
  let offset = 0
  for (let index = 0; index < counts.length; index += 1) {
    offset += Math.max(0, Number(counts[index]) || 0)
    if (chunk < offset) return index
  }
  return -1
}
function topChapter(items) {
  const groups = new Map()
  for (const item of items) {
    const index = chapterIndex(Number(item.startChunk) || 0)
    if (index < 0) continue
    const group = groups.get(index) || []
    group.push(item)
    groups.set(index, group)
  }
  const winner = [...groups].sort((a, b) => b[1].length - a[1].length || a[0] - b[0])[0]
  if (!winner) return null
  const longest = [...winner[1]].map(item => String(item.text || '').trim()).filter(Boolean)
    .sort((a, b) => b.length - a.length)[0] || ''
  const quote = longest.length > 180 ? `${longest.slice(0, 177).trimEnd()}…` : longest
  return { title: book.value?.tocTitles?.[winner[0]] || `Chapter ${winner[0] + 1}`, count: winner[1].length, quote }
}
const bookAnnotations = computed(() => annotations.value.filter(item => String(item.bookId) === bookId.value))
const highlightCount = computed(() => bookAnnotations.value.filter(item => !item.note).length)
const noteCount = computed(() => bookAnnotations.value.filter(item => item.note).length)
const topHighlight = computed(() => topChapter(bookAnnotations.value.filter(item => !item.note)))
const topNote = computed(() => topChapter(bookAnnotations.value.filter(item => item.note)))

onMounted(async () => {
  activity.value = readBookAnalytics(bookId.value)
  today.value = new Date()
  try {
    if (!initialized.value) await fetchAllData()
    await loadAnnotations(bookId.value)
  } finally {
    loading.value = false
  }
})
</script>

<style scoped>
/* Apple Health / Screen Time: grey grouped background, white rounded cards
   without borders, small uppercase captions over each group, system font at
   regular weight, colour only on icons and data. */
.analytics-page {
  --series-read: var(--color-brand-primary);
  --series-listen: #ff9f0a;
  min-height: 100dvh;
  background: var(--color-background-app, #fff);
  color: var(--color-text-primary, #24232a);
  font-family: var(--mobile-font-family, inherit);
}
:global(:root[data-theme="dark"] .analytics-page) { --series-listen: #ff9f0a; }
.analytics-page :is(h1, h2, h3, p, span, strong, small, button, em) { font-weight: 400 !important; }
.analytics-shell { width: min(100%, 680px); margin: 0 auto; padding: 8px var(--mobile-page-padding-inline, 18px) calc(var(--mobile-bottom-nav-height, 72px) + 38px); }
.desktop-back { display: inline-flex; align-items: center; gap: 9px; margin: 0 0 24px; color: var(--color-text-secondary, #334155); font-size: .85rem; text-decoration: none; }
.desktop-share { float: right; padding: 0; border: 0; background: none; font-family: inherit; cursor: pointer; }
.share-button { display: grid; width: 38px; height: 38px; place-items: center; padding: 0; border: 0; border-radius: 50%; background: var(--settings-back-surface, transparent); color: inherit; font-size: 21px; line-height: 1; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.share-button:active { transform: scale(.94); }
.share-button:focus-visible { outline: 2px solid var(--color-brand-primary); outline-offset: 2px; }

/* Masthead */
.masthead { display: grid; justify-items: center; gap: 4px; margin: 6px 0 26px; text-align: center; }
.mast-cover-wrap { margin-bottom: 12px; }
.mast-cover { display: block; width: 104px; aspect-ratio: 2 / 3; border-radius: 8px; object-fit: cover; background: var(--color-settings-group); }
.masthead h1 { max-width: 30ch; margin: 0; font-size: 1.45rem; line-height: 1.2; letter-spacing: -.01em; overflow-wrap: anywhere; }
.byline { margin: 0; color: var(--color-text-muted); font-size: .95rem; }
.progress-pill { display: inline-flex; align-items: center; gap: 8px; margin-top: 10px; padding: 6px 14px 6px 8px; border-radius: 999px; background: var(--color-settings-group); color: var(--color-text-primary); font-size: .88rem; }
.ring { width: 22px; height: 22px; transform: rotate(-90deg); }
.ring circle { fill: none; stroke-width: 4; }
.ring-track { stroke: color-mix(in srgb, var(--series-read) 18%, transparent); }
.ring-fill { stroke: var(--series-read); stroke-dasharray: 97.39; stroke-linecap: round; transition: stroke-dashoffset .6s ease; }
.progress-pill.done .ring-fill { stroke: #34c759; }
.progress-pill.done .ring-track { stroke: color-mix(in srgb, #34c759 18%, transparent); }

/* Groups */
.group-title { margin: 22px 0 8px 16px; color: var(--color-text-muted); font-size: .8rem; letter-spacing: .02em; text-transform: uppercase; }
.card { padding: 16px; border-radius: var(--settings-radius, 16px); background: var(--color-settings-group); }

.card + .card, .insights { margin-top: 12px; }
.card-title { margin: 0 0 12px; font-size: 1.12rem; letter-spacing: -.01em; }
.view-tabs { margin-bottom: 12px; }
.hero { padding: 26px 16px 22px; }
.insights { display: grid; gap: 12px; }

/* Sessions: a ring around a stopwatch. */
.session-ring { display: grid; width: 56px; height: 56px; place-items: center; box-sizing: border-box; border: 6px solid #34c759; border-radius: 50%; color: #34c759; font-size: 1.3rem; }
/* Timeline: stops from the first day to the last. */
.track { position: relative; display: flex; align-items: center; gap: 7px; }
.track::before { position: absolute; right: 4px; left: 4px; height: 2px; background: color-mix(in srgb, var(--color-text-muted) 26%, transparent); content: ''; }
.track i { position: relative; width: 9px; height: 9px; border-radius: 50%; background: color-mix(in srgb, var(--color-text-muted) 38%, var(--color-settings-group)); }
.track i.active { background: color-mix(in srgb, var(--series-read) 55%, var(--color-settings-group)); }
.track i.now { width: 13px; height: 13px; background: var(--series-read); box-shadow: 0 0 0 3px color-mix(in srgb, var(--series-read) 24%, var(--color-settings-group)); }
.facts { display: grid; margin: 0; }
.facts > div { display: flex; justify-content: space-between; gap: 14px; padding: 10px 0; border-top: 1px solid var(--color-border-subtle); font-size: .9rem; }
.facts > div:last-child { padding-bottom: 0; }
.facts dt { color: var(--color-text-muted); }
.facts dd { margin: 0; text-align: right; }

/* Marks list */
.list { padding: 0 var(--settings-row-inset, 16px); }
.list-row { display: grid; grid-template-columns: 30px 1fr auto; gap: 12px; align-items: center; min-height: 50px; padding: 9px 0; }
.list-row + .list-row { border-top: 1px solid var(--color-border-subtle); }
.list-icon { display: grid; width: 30px; height: 30px; place-items: center; border-radius: 8px; color: #fff; font-size: .95rem; }
.list-icon.hl { background: #ffcc00; }
.list-icon.note { background: #ff9500; }
.list-label { display: grid; gap: 1px; min-width: 0; font-size: 1rem; }
.list-label small { overflow: hidden; color: var(--color-text-muted); font-size: .8rem; text-overflow: ellipsis; white-space: nowrap; }
.list-row strong { color: var(--color-text-muted); font-size: 1rem; font-variant-numeric: tabular-nums; }
.quote { margin: 12px 16px 0; color: var(--color-text-secondary); font-size: .92rem; font-style: italic; line-height: 1.5; }

.empty-metric { margin: 0; color: var(--color-text-muted); font-size: .9rem; line-height: 1.45; }
.footnote { margin: 12px 16px 0; color: var(--color-text-muted); font-size: .76rem; line-height: 1.5; }
.empty-book { padding: 28px; border-radius: 16px; background: var(--color-settings-group); color: var(--color-text-muted, #7a7882); }
@media (max-width: 1024px) and (orientation: portrait), (max-width: 768px) { .desktop-back { display: none; } }
</style>
