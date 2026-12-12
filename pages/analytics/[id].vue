<template>
  <div class="analytics-page">
    <MobileSettingsNav title="Analytics" :back-to="`/book/${bookId}`" aria-label="Book analytics navigation" />
    <main class="analytics-shell">
      <NuxtLink class="desktop-back" :to="`/book/${bookId}`"><i class="ri-arrow-left-line"></i> Book details</NuxtLink>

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

        <!-- Total time, Screen Time style: one big number, the read/listen
             split as a single bar, and the two parts underneath. -->
        <h2 class="group-title">Total Time</h2>
        <section class="card hero" aria-label="Total time">
          <template v-if="trackedSeconds">
            <p class="hero-number">{{ heroTime.value }}<span>{{ heroTime.unit }}</span></p>
            <p class="hero-caption">across {{ activeDays }} {{ activeDays === 1 ? 'day' : 'days' }}</p>
            <div class="split" role="img" :aria-label="`${readPercent}% read, ${100 - readPercent}% listened`">
              <span v-if="readSeconds" class="split-read" :style="{ flexGrow: readSeconds }"></span>
              <span v-if="listenedSeconds" class="split-listen" :style="{ flexGrow: listenedSeconds }"></span>
            </div>
            <div class="split-legend">
              <div>
                <span class="legend-label"><i class="dot read"></i>Read</span>
                <strong>{{ formatTime(readSeconds) }}</strong>
              </div>
              <div>
                <span class="legend-label"><i class="dot listen"></i>Listened</span>
                <strong>{{ formatTime(listenedSeconds) }}</strong>
              </div>
            </div>
          </template>
          <p v-else class="empty-metric">Time tracking begins the next time you read or listen to this book.</p>
        </section>

        <!-- Last 14 days with a dashed daily-average line. -->
        <template v-if="trackedSeconds">
          <h2 class="group-title">Last Two Weeks</h2>
          <section class="card" aria-label="Last two weeks">
            <div class="chart-head">
              <div>
                <p class="chart-kicker">Daily Average</p>
                <p class="chart-average">{{ formatTime(dailyAverage) }}</p>
              </div>
              <span class="chart-days">{{ recentActiveDays }} of 14 days</span>
            </div>
            <div class="chart" role="img" :aria-label="chartSummary">
              <span v-if="dailyAverage" class="avg-line" :style="{ bottom: `calc(22px + ${averageHeight * 1.2}px)` }" aria-hidden="true"><em>avg</em></span>
              <button
                v-for="(day, index) in recentDays"
                :key="day.key"
                type="button"
                class="chart-col"
                :class="{ selected: selectedDay === index, today: day.isToday, dim: selectedDay !== null && selectedDay !== index }"
                :aria-label="`${day.label}: ${formatTime(day.read)} read, ${formatTime(day.listened)} listened`"
                @click="selectedDay = selectedDay === index ? null : index"
              >
                <span class="bar-area">
                  <span class="bar-stack" :style="{ height: `${day.height}%` }">
                    <span v-if="day.listened" class="bar-listen" :style="{ flexGrow: day.listened }"></span>
                    <span v-if="day.read" class="bar-read" :style="{ flexGrow: day.read }"></span>
                  </span>
                </span>
                <span class="chart-tick">{{ day.tick }}</span>
              </button>
            </div>
            <p class="chart-readout">
              <template v-if="selectedDay !== null">
                <strong>{{ recentDays[selectedDay].label }}</strong> · {{ formatTime(recentDays[selectedDay].read) }} read, {{ formatTime(recentDays[selectedDay].listened) }} listened
              </template>
              <template v-else>Busiest: <strong>{{ busiestDay }}</strong></template>
            </p>
          </section>
        </template>

        <!-- The numbers as Health-style tiles: a tinted icon and label on
             top, the value big underneath, a short note under that. -->
        <h2 class="group-title">Pace</h2>
        <section class="tiles" aria-label="Reading numbers">
          <div v-for="tile in tiles" :key="tile.id" class="tile">
            <p class="tile-label" :style="{ color: tile.tint }"><i :class="tile.icon" aria-hidden="true"></i>{{ tile.label }}</p>
            <p class="tile-value">{{ tile.value }}</p>
            <p class="tile-note">{{ tile.note }}</p>
          </div>
        </section>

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
const selectedDay = ref(null)

const dayRows = computed(() => activity.value?.days || {})
const readSeconds = computed(() => Object.values(dayRows.value).reduce((sum, day) => sum + (Number(day.read) || 0), 0))
const listenedSeconds = computed(() => Object.values(dayRows.value).reduce((sum, day) => sum + (Number(day.listened) || 0), 0))
const trackedSeconds = computed(() => readSeconds.value + listenedSeconds.value)
const readPercent = computed(() => trackedSeconds.value ? Math.round(readSeconds.value / trackedSeconds.value * 100) : 0)
const activeDays = computed(() => Object.values(dayRows.value).filter(day => (Number(day.read) || 0) + (Number(day.listened) || 0) > 0).length)
const progress = computed(() => Math.max(0, Math.min(100, Math.round(Number(book.value?.progress) || 0))))
const completed = computed(() => Boolean(activity.value?.completedAt || book.value?.status === 'Read'))
// A book marked Read with no recorded finish date ends at its last activity —
// counting up to TODAY made "days to finish" grow forever after finishing.
const finishedAt = computed(() => activity.value?.completedAt || (completed.value ? activity.value?.lastAt : null))
const daysTaken = computed(() => calendarDaysBetween(activity.value?.firstAt, finishedAt.value || today.value))
const streak = computed(() => bookStreak(dayRows.value, today.value))
const bestBookStreak = computed(() => longestBookStreak(dayRows.value))
const sessions = computed(() => Number(activity.value?.sessions) || 0)
const chapterCount = computed(() => Number(activity.value?.chaptersAdvanced) || 0)
// The count shown under "Time per chapter": timed chapters, or a legacy count
// only when its estimate is believable.
const shownChapterCount = computed(() => {
  const timed = Number(activity.value?.timedChapters) || 0
  if (timed) return timed
  return chapterCount.value && readSeconds.value / chapterCount.value >= 60 ? chapterCount.value : 0
})

const shortDate = (value) => {
  if (!value) return ''
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: date.getFullYear() === today.value.getFullYear() ? undefined : 'numeric' }) : ''
}
const startedLabel = computed(() => shortDate(activity.value?.firstAt))
const completedLabel = computed(() => (finishedAt.value ? shortDate(finishedAt.value) : ''))

function formatTime(seconds) {
  const value = Number(seconds) || 0
  if (value <= 0) return '0 min'
  if (value < 60) return `${Math.round(value)} sec`
  const minutes = Math.round(value / 60)
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  return `${hours} hr${hours === 1 ? '' : 's'}${minutes % 60 ? ` ${minutes % 60} min` : ''}`
}
const heroTime = computed(() => {
  const minutes = Math.round(trackedSeconds.value / 60)
  if (minutes < 60) return { value: String(Math.max(1, minutes)), unit: minutes === 1 ? ' min' : ' mins' }
  const hours = minutes / 60
  return { value: hours >= 10 ? String(Math.round(hours)) : hours.toFixed(1).replace(/\.0$/, ''), unit: ' hrs' }
})

// Per-page speed comes from the time actually measured between page turns.
// Older records only have the page count, so they fall back to read time over
// pages — the old estimate, marked as such.
const pageSpeed = computed(() => {
  const timed = Number(activity.value?.timedPages) || 0
  const seconds = Number(activity.value?.pageSeconds) || 0
  if (timed >= 3 && seconds > 0) return formatTime(seconds / timed)
  const pages = Number(activity.value?.pagesAdvanced) || 0
  return pages && readSeconds.value ? `~${formatTime(readSeconds.value / pages)}` : '—'
})
const pageSampleNote = computed(() => {
  const timed = Number(activity.value?.timedPages) || 0
  if (timed >= 3) return `Across ${timed} timed page turns`
  return Number(activity.value?.pagesAdvanced) ? 'Estimate — keep turning pages' : 'Turn a few pages to measure'
})
// Chapters are timed by how long the reader stayed in each one. Older records
// only have a count — shown as an estimate, and only when it is plausible.
const chapterSpeed = computed(() => {
  const timed = Number(activity.value?.timedChapters) || 0
  const seconds = Number(activity.value?.chapterSeconds) || 0
  if (timed && seconds) return formatTime(seconds / timed)
  const legacy = chapterCount.value && readSeconds.value ? readSeconds.value / chapterCount.value : 0
  return legacy >= 60 ? `~${formatTime(legacy)}` : '—'
})
const averageSession = computed(() => sessions.value ? formatTime(trackedSeconds.value / sessions.value) : '—')

const recentDays = computed(() => {
  const rows = []
  const base = new Date(today.value.getFullYear(), today.value.getMonth(), today.value.getDate())
  for (let offset = 13; offset >= 0; offset -= 1) {
    const date = new Date(base)
    date.setDate(base.getDate() - offset)
    const row = dayRows.value[localDay(date)] || {}
    rows.push({
      key: localDay(date),
      read: Number(row.read) || 0,
      listened: Number(row.listened) || 0,
      isToday: offset === 0,
      tick: date.toLocaleDateString(undefined, { weekday: 'narrow' }),
      label: date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }),
    })
  }
  const peak = Math.max(1, ...rows.map(row => row.read + row.listened))
  return rows.map(row => ({ ...row, height: row.read + row.listened ? Math.max(6, Math.round((row.read + row.listened) / peak * 100)) : 0 }))
})
const chartPeak = computed(() => Math.max(1, ...recentDays.value.map(day => day.read + day.listened)))
// Screen Time draws the average over the whole window, empty days included.
const dailyAverage = computed(() => recentDays.value.reduce((sum, day) => sum + day.read + day.listened, 0) / 14)
const averageHeight = computed(() => Math.min(100, dailyAverage.value / chartPeak.value * 100))
const RING_LENGTH = 97.39
const ringOffset = computed(() => RING_LENGTH * (1 - (completed.value ? 100 : progress.value) / 100))
const tiles = computed(() => [
  { id: "page", icon: "ri-file-text-fill", tint: "#007aff", label: "Per Page", value: pageSpeed.value, note: pageSampleNote.value },
  { id: "chapter", icon: "ri-book-2-fill", tint: "#5856d6", label: "Per Chapter", value: chapterSpeed.value, note: shownChapterCount.value ? `${shownChapterCount.value} chapter${shownChapterCount.value === 1 ? "" : "s"} timed` : "Finish a chapter to measure" },
  { id: "session", icon: "ri-timer-fill", tint: "#34c759", label: "Avg Session", value: averageSession.value, note: sessions.value ? `${sessions.value} session${sessions.value === 1 ? "" : "s"}` : "Counted from now on" },
  { id: "days", icon: "ri-calendar-fill", tint: "#ff2d55", label: completed.value ? "Days to Finish" : "Days Reading", value: daysTaken.value ?? "—", note: startedLabel.value ? `Started ${startedLabel.value}` : "No start date yet" },
  { id: "streak", icon: "ri-fire-fill", tint: "#ff9500", label: "Streak", value: `${streak.value} ${streak.value === 1 ? "day" : "days"}`, note: bestBookStreak.value > streak.value ? `Best run: ${bestBookStreak.value} days` : "Days in a row" },
  { id: "active", icon: "ri-pulse-fill", tint: "#32ade6", label: "Active Days", value: String(activeDays.value), note: "Days with reading or listening" },
])
const recentActiveDays = computed(() => recentDays.value.filter(day => day.read + day.listened > 0).length)
const busiestDay = computed(() => {
  const best = [...recentDays.value].sort((a, b) => (b.read + b.listened) - (a.read + a.listened))[0]
  return best && best.read + best.listened ? `${best.label} (${formatTime(best.read + best.listened)})` : 'none yet'
})
const chartSummary = computed(() => `Reading and listening time for the last 14 days. ${recentActiveDays.value} active days. Busiest ${busiestDay.value}.`)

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
.analytics-page :is(h1, h2, p, span, strong, small, button, em) { font-weight: 400 !important; }
.analytics-shell { width: min(100%, 680px); margin: 0 auto; padding: 8px var(--mobile-page-padding-inline, 18px) calc(var(--mobile-bottom-nav-height, 72px) + 38px); }
.desktop-back { display: inline-flex; align-items: center; gap: 9px; margin: 0 0 24px; color: var(--color-text-secondary, #334155); font-size: .85rem; text-decoration: none; }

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

/* Hero */
.hero-number { margin: 0; font-size: clamp(2.6rem, 12vw, 3.3rem); line-height: 1; letter-spacing: -.03em; font-variant-numeric: tabular-nums; }
.hero-number span { margin-left: 4px; color: var(--color-text-muted); font-size: 1.1rem; letter-spacing: 0; }
.hero-caption { margin: 6px 0 16px; color: var(--color-text-muted); font-size: .9rem; }
.split { display: flex; gap: 2px; height: 10px; overflow: hidden; border-radius: 999px; background: color-mix(in srgb, var(--color-text-muted) 14%, transparent); }
.split span { flex-basis: 0; min-width: 4px; }
.split-read { background: var(--series-read); }
.split-listen { background: var(--series-listen); }
.split-legend { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 14px; }
.split-legend > div { display: grid; gap: 2px; }
.legend-label { display: inline-flex; align-items: center; gap: 6px; color: var(--color-text-muted); font-size: .82rem; }
.split-legend strong { font-size: 1.05rem; font-variant-numeric: tabular-nums; }
.dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; }
.dot.read { background: var(--series-read); }
.dot.listen { background: var(--series-listen); }

/* Chart */
.chart-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; margin-bottom: 14px; }
.chart-kicker { margin: 0; color: var(--color-text-muted); font-size: .8rem; }
.chart-average { margin: 2px 0 0; font-size: 1.5rem; letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
.chart-days { color: var(--color-text-muted); font-size: .8rem; }
.chart { position: relative; display: grid; grid-template-columns: repeat(14, minmax(0, 1fr)); gap: 4px; }
.avg-line { position: absolute; right: 0; left: 0; z-index: 1; border-top: 1.5px dashed color-mix(in srgb, #34c759 85%, transparent); pointer-events: none; }
.avg-line em { position: absolute; top: -9px; right: 0; padding: 0 4px; border-radius: 4px; background: var(--color-settings-group); color: #34c759; font-size: .62rem; font-style: normal; }
.chart-col { display: grid; grid-template-rows: 120px 22px; padding: 0; border: 0; background: none; cursor: pointer; transition: opacity .15s ease; -webkit-tap-highlight-color: transparent; }
.chart-col.dim { opacity: .4; }
.bar-area { position: relative; display: flex; align-items: flex-end; justify-content: center; border-bottom: 1px solid var(--color-border-subtle); }
.bar-stack { display: flex; flex-direction: column; gap: 1.5px; width: min(100%, 12px); overflow: hidden; border-radius: 4px 4px 0 0; }
.bar-stack span { flex-basis: 0; min-height: 3px; }
.bar-read { background: var(--series-read); }
.bar-listen { background: var(--series-listen); }
.chart-tick { padding-top: 5px; color: var(--color-text-muted); font-size: .68rem; text-align: center; }
.chart-col.today .chart-tick { color: var(--series-read); }
.chart-readout { min-height: 1.4em; margin: 10px 0 0; color: var(--color-text-muted); font-size: .82rem; }
.chart-readout strong { color: var(--color-text-primary); }

/* Tiles */
.tiles { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.tile { display: grid; align-content: start; gap: 2px; min-width: 0; padding: 14px; border-radius: var(--settings-radius, 16px); background: var(--color-settings-group); }
.tile-label { display: flex; align-items: center; gap: 6px; margin: 0 0 8px; font-size: .82rem; }
.tile-label i { font-size: 1rem; }
.tile-value { margin: 0; font-size: 1.45rem; line-height: 1.1; letter-spacing: -.02em; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.tile-note { margin: 2px 0 0; color: var(--color-text-muted); font-size: .74rem; line-height: 1.3; }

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
