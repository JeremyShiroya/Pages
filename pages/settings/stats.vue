<template>
  <main class="stats-page">
    <MobileSettingsNav title="App stats" back-to="/settings" aria-label="Settings navigation" />

    <div class="stats-body">
      <!-- Whose devices: everyone else first, since the owner's own testing
           hides how people really use the app. -->
      <SegmentTabs v-model="who" :options="AUDIENCES" label="Whose devices" />
      <SegmentTabs v-model="scope" :options="SCOPES" label="Period" />

      <div v-if="scope === 'month'" class="period">
        <button type="button" aria-label="Earlier month" @click="moveMonth(-1)"><i class="ri-arrow-left-s-line"></i></button>
        <span>{{ monthLabel }}</span>
        <button type="button" aria-label="Later month" :disabled="isThisMonth" @click="moveMonth(1)"><i class="ri-arrow-right-s-line"></i></button>
      </div>

      <div v-if="error && !period" class="stats-state">
        <i :class="offline ? 'ri-wifi-off-line' : 'ri-lock-line'" aria-hidden="true"></i>
        <span>{{ error }}</span>
        <button type="button" class="pill" @click="load">Try again</button>
      </div>
      <div v-else-if="!period" class="stats-state">
        <i class="ri-loader-4-line spinner" aria-hidden="true"></i>
        <span>Loading app stats…</span>
      </div>

      <template v-else>
        <!-- Every day of the month: fuller squares had more, and the arrow is
             the change from the day before. -->
        <section v-if="scope === 'month'" class="card" aria-label="Calendar">
          <div class="chips" role="group" aria-label="What the calendar shows">
            <button v-for="item in CALENDAR_MEASURES" :key="item.id" type="button" :class="{ active: measure === item.id }" :aria-pressed="measure === item.id" @click="measure = item.id">{{ item.label }}</button>
          </div>
          <div class="calendar">
            <span v-for="(name, index) in weekdayNames" :key="index" class="weekday">{{ name }}</span>
            <template v-for="cell in cells" :key="cell.key">
              <span v-if="cell.blank"></span>
              <button
                v-else
                type="button"
                class="cell"
                :class="{ today: cell.isToday, chosen: chosenDay === cell.key, strong: cell.level > 45, bad: measure === 'crashes' }"
                :style="{ '--level': `${cell.level}%` }"
                :disabled="cell.future"
                :aria-pressed="chosenDay === cell.key"
                :aria-label="`${dayLabel(cell.key)}: ${measureText(cell.value)}${cell.change ? `, ${cell.change > 0 ? 'up' : 'down'} ${measureText(Math.abs(cell.change))}` : ''}`"
                @click="chooseDay(cell.key)"
              >
                <small>{{ cell.day }}</small>
                <strong>{{ cell.future ? '' : measureText(cell.value, true) }}</strong>
                <em v-if="cell.change" :class="changeTone(cell.change)"><i :class="cell.change > 0 ? 'ri-arrow-up-s-fill' : 'ri-arrow-down-s-fill'"></i>{{ measureText(Math.abs(cell.change), true) }}</em>
              </button>
            </template>
          </div>
        </section>

        <div class="focus-row" aria-live="polite">
          <h2>{{ focusLabel }}</h2>
          <button v-if="chosenDay" type="button" class="pill" @click="chooseDay(chosenDay)">Whole month</button>
          <i v-if="loading" class="ri-loader-4-line spinner" aria-label="Loading"></i>
        </div>
        <p v-if="error" class="notice">{{ error }}</p>

        <section class="tiles" aria-label="Totals">
          <div v-for="tile in tiles" :key="tile.label" class="tile">
            <span>{{ tile.label }}</span>
            <strong>{{ tile.value }}</strong>
            <em v-if="tile.change" :class="tile.tone"><i :class="ARROWS[tile.change.direction]"></i>{{ tile.change.text }}</em>
            <small v-else-if="tile.note">{{ tile.note }}</small>
          </div>
        </section>
        <p v-if="scope === 'month'" class="caption">Arrows compare with {{ chosenDay ? 'the day before' : 'the same number of days before' }}.</p>

        <p v-if="!detailed" class="notice">{{ who === 'others' ? 'None of these devices has a version of Pages that reports screens, taps and crashes yet. They appear here as people update to 1.4.3 or later.' : 'Screens, taps and crashes appear here once devices are on a version of Pages that reports them.' }}</p>

        <section v-if="shown.pages.length" class="card" aria-label="Screens">
          <h3>Screens</h3>
          <div class="chips" role="group" aria-label="Sort screens">
            <button v-for="item in PAGE_SORTS" :key="item.id" type="button" :class="{ active: sort === item.id }" :aria-pressed="sort === item.id" @click="sort = item.id">{{ item.label }}</button>
          </div>
          <RankedBars v-if="pageRows.length" selectable :rows="pageRows" @select="(row) => openPage = openPage === row.key ? '' : row.key" />
          <p v-else class="empty">{{ sort === 'crashes' ? 'No screen crashed.' : 'Nothing measured yet.' }}</p>
          <button v-if="rankedPages.length > PAGE_LIMIT" type="button" class="pill more" @click="allPages = !allPages">{{ allPages ? 'Show fewer' : `Show all ${rankedPages.length} screens` }}</button>
        </section>

        <!-- One screen in full. -->
        <section v-if="pageDetail" class="card" :aria-label="pageDetail.name">
          <h3>{{ pageDetail.name }}<small>{{ pageDetail.page }}</small></h3>
          <dl class="facts">
            <div v-for="fact in pageFacts" :key="fact.label"><dt>{{ fact.label }}</dt><dd>{{ fact.value }}</dd></div>
          </dl>
          <template v-if="pageActions.length">
            <h4>What people tap here</h4>
            <RankedBars :rows="pageActions" />
          </template>
        </section>

        <section v-if="shown.pages.length || shown.crashes.length" class="card" aria-label="Crashes and errors">
          <h3>Crashes and errors<small v-if="shown.totals.crashes">{{ count(shown.totals.crashes) }} on {{ plural(shown.totals.crashed_devices, 'device') }}</small></h3>
          <p v-if="!shown.crashes.length" class="empty"><i class="ri-shield-check-line"></i> Nothing went wrong.</p>
          <details v-for="crash in shown.crashes" :key="`${crash.kind}${crash.page}${crash.message}`" class="crash">
            <summary>
              <span class="crash-kind">{{ CRASH_KINDS[crash.kind] || crash.kind }}<b>{{ count(crash.count) }}×</b></span>
              <span class="crash-message">{{ crash.message || 'No message' }}</span>
              <small>{{ pageName(crash.page) }} · {{ plural(crash.devices, 'device') }} · {{ when(crash.last_at) }}</small>
            </summary>
            <p v-if="crash.versions?.length">Versions: {{ crash.versions.join(', ') }}</p>
            <p v-if="crash.models?.length">Phones: {{ crash.models.join(', ') }}</p>
            <pre v-if="crash.stack">{{ crash.stack }}</pre>
          </details>
        </section>

        <section v-if="topActions.length" class="card" aria-label="Most used controls">
          <h3>Most used controls</h3>
          <RankedBars :rows="topActions" />
        </section>

        <section v-if="hours.length" class="card" aria-label="Time of day">
          <h3>Time of day<small>Busiest at {{ busiestHour }}</small></h3>
          <div class="hours" role="img" :aria-label="`Busiest at ${busiestHour}`">
            <span v-for="hour in hours" :key="hour.hour" :title="`${hour.label}: ${clockDuration(hour.seconds)}`"><i :style="{ height: `${hour.height}%` }"></i></span>
          </div>
          <div class="hours-axis" aria-hidden="true"><span>12am</span><span>6am</span><span>12pm</span><span>6pm</span><span>11pm</span></div>
        </section>

        <section v-for="group in installs" :key="group.title" class="card" :aria-label="group.title">
          <h3>{{ group.title }}</h3>
          <RankedBars :rows="group.rows" />
        </section>

        <section v-if="devices.length" class="card" aria-label="Devices">
          <h3>Devices<small>{{ count(ownCount) }} of {{ count(devices.length) }} yours</small></h3>
          <p class="devices-hint">Turn on the ones you use. Phones you signed in on are already on; a test build counts as a device of its own.</p>
          <ul class="devices">
            <li v-for="device in shownDevices" :key="device.device_id">
              <label :for="`device-${device.device_id}`">
                {{ device.name }} <span class="code">{{ device.code }}</span>
                <b v-if="device.here">This device</b><b v-else-if="device.maybeMine">Same model as yours</b>
                <small>{{ [device.os, device.version].filter(Boolean).join(' · ') }}{{ device.os || device.version ? ' · ' : '' }}{{ plural(device.days, 'day') }}, last {{ shortDay(device.last_day) }}</small>
              </label>
              <input :id="`device-${device.device_id}`" type="checkbox" class="device-switch" role="switch" :checked="device.mine" :disabled="saving === device.device_id" @change="markDevice(device, $event)" />
            </li>
          </ul>
          <button v-if="devices.length > DEVICE_LIMIT" type="button" class="pill more" @click="allDevices = !allDevices">{{ allDevices ? 'Show fewer' : `Show all ${devices.length} devices` }}</button>
        </section>
        <p v-if="deviceError" class="notice">{{ deviceError }}</p>

        <section class="card" aria-label="All time">
          <h3>All time</h3>
          <dl class="facts">
            <div><dt>Devices</dt><dd>{{ count(shown.all_time.devices) }}</dd></div>
            <div><dt>Signed-in users</dt><dd>{{ count(shown.all_time.users) }}</dd></div>
            <div><dt>Accounts created</dt><dd>{{ count(shown.all_time.accounts) }}</dd></div>
          </dl>
        </section>

        <p class="caption">
          A device is an install that was opened that day, signed in or not. Users are people signed in with Google. Days are
          counted in UTC and start on {{ since(shown.tracking_since) }}<template v-if="shown.detail_since">; screens, taps and
          crashes start on {{ since(shown.detail_since) }}</template>. Development builds are not counted, and people who turned
          sharing off count only as a device.
        </p>
        <button type="button" class="pill refresh" :disabled="loading" @click="load"><i class="ri-refresh-line" aria-hidden="true"></i>Refresh</button>
      </template>
    </div>
  </main>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import MobileSettingsNav from '~/components/mobile/MobileSettingsNav.vue'
import RankedBars from '~/components/shared/analytics/RankedBars.vue'
import SegmentTabs from '~/components/shared/analytics/SegmentTabs.vue'
import { fetchAppDevices, fetchAppInsights, recordAppActivity, resolveDeviceId, setOwnDevice, utcDay } from '~/composables/useAppActivity'
import { usePagesSettings } from '~/composables/usePagesSettings'
import { flushUsage } from '~/composables/useUsageTracker'
import { clockDuration } from '~/utils/analyticsFormat'
import { actionLabel, CALENDAR_MEASURES, calendarCells, changeFrom, CRASH_KINDS, deviceRows, monthSpan, PAGE_SORTS, pageName, rankPages } from '~/utils/appInsights'

const SCOPES = [{ id: 'month', label: 'By month' }, { id: 'all', label: 'Last 12 months' }]
const AUDIENCES = [{ id: 'others', label: 'Everyone else' }, { id: 'mine', label: 'My devices' }, { id: 'all', label: 'All' }]
const DEVICE_LIMIT = 8
const ARROWS = { up: 'ri-arrow-up-line', down: 'ri-arrow-down-line', level: 'ri-equal-line' }
const PAGE_LIMIT = 8

const { settings } = usePagesSettings()
const router = useRouter()
const appVersion = String(useRuntimeConfig().public.appVersion || '')

const today = ref(utcDay())
const scope = ref('month')
const who = ref('others')
const year = ref(Number(today.value.slice(0, 4)))
const month = ref(Number(today.value.slice(5, 7)) - 1)
const measure = ref('devices')
const chosenDay = ref('')
const sort = ref('opens')
const allPages = ref(false)
const openPage = ref('')

const period = ref(null) // the month, or all of it
const dayDetail = ref(null)
const loading = ref(false)
const error = ref('')
const offline = ref(false)
const shown = computed(() => (chosenDay.value && dayDetail.value) || period.value)
const detailed = computed(() => Boolean(shown.value?.detail_since))

const monthDate = computed(() => new Date(year.value, month.value, 1))
const monthLabel = computed(() => monthDate.value.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }))
const isThisMonth = computed(() => today.value.startsWith(`${year.value}-${String(month.value + 1).padStart(2, '0')}`))
const weekdayNames = Array.from({ length: 7 }, (_, index) => new Date(2026, 0, 4 + index).toLocaleDateString(undefined, { weekday: 'narrow' }))
const cells = computed(() => calendarCells({ year: year.value, month: month.value, daily: period.value?.daily, measure: measure.value, today: today.value }))

const count = (value) => (Number(value) || 0).toLocaleString()
const plural = (value, word) => `${count(value)} ${word}${Number(value) === 1 ? '' : 's'}`
const localDate = (key) => new Date(`${key}T12:00:00`)
const dayLabel = (key) => localDate(key).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })
const since = (key) => (key ? localDate(key).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) : 'today')
const when = (at) => new Date(at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
const measureText = (value, short = false) => {
  if (measure.value === 'seconds') return short ? shortTime(value) : clockDuration(value)
  if (short) return Number(value) > 999 ? `${(value / 1000).toFixed(1)}k` : String(value)
  const words = { devices: 'device', sessions: 'visit', crashes: 'crash' }
  return measure.value === 'crashes' ? `${count(value)} crash${value === 1 ? '' : 'es'}` : plural(value, words[measure.value])
}
// Calendar squares are narrow: "45m", "2.5h".
const shortTime = (seconds) => {
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return seconds && !minutes ? '<1m' : `${minutes}m`
  return `${(minutes / 60).toFixed(minutes < 600 ? 1 : 0).replace(/\.0$/, '')}h`
}
// More crashes is the one rise that is bad news.
const changeTone = (value, lessIsBetter = measure.value === 'crashes') => ((value > 0) === !lessIsBetter ? 'good' : 'poor')

// ── Which devices are the owner's ──
const deviceList = ref([])
const deviceError = ref('')
const thisDevice = ref('')
const allDevices = ref(false)
const saving = ref('')
const devices = computed(() => deviceRows(deviceList.value, thisDevice.value))
const shownDevices = computed(() => devices.value.slice(0, allDevices.value ? undefined : DEVICE_LIMIT))
const ownCount = computed(() => devices.value.filter((device) => device.mine).length)
const shortDay = (key) => localDate(key).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
const loadDevices = async () => {
  try {
    deviceList.value = await fetchAppDevices() || []
    deviceError.value = ''
  } catch (err) {
    // The totals above say why when nothing at all can be loaded.
    if (period.value) deviceError.value = err?.message || 'Could not load the device list.'
  }
}
const markDevice = async (device, event) => {
  const mine = event.target.checked
  saving.value = device.device_id
  try {
    await setOwnDevice(device.device_id, mine)
    deviceList.value = deviceList.value.map((item) => (item.device_id === device.device_id ? { ...item, mine } : item))
    deviceError.value = ''
    if (who.value !== 'all') refreshAll()
  } catch (err) {
    event.target.checked = !mine
    deviceError.value = navigator.onLine === false ? 'You are offline, so that was not saved.' : (err?.message || 'That was not saved. Try again.')
  } finally {
    saving.value = ''
  }
}

const focusLabel = computed(() => (chosenDay.value ? dayLabel(chosenDay.value) : scope.value === 'month' ? monthLabel.value : 'Last 12 months'))

const tiles = computed(() => {
  const now = shown.value.totals
  const before = shown.value.previous
  const visits = Number(now.sessions) || 0
  const make = (label, key, value, { note = '', lessIsBetter = false } = {}) => {
    const change = scope.value === 'all' ? null : changeFrom(now[key], before[key])
    const tone = !change || change.direction === 'level' ? 'even' : (change.direction === 'up') === !lessIsBetter ? 'good' : 'poor'
    return { label, value, change, tone, note }
  }
  return [
    make('Active devices', 'devices', count(now.devices)),
    make('New devices', 'new_devices', count(now.new_devices)),
    make('Signed-in users', 'users', count(now.users)),
    { label: 'Came back', value: count(now.returning_devices), note: chosenDay.value ? 'also here the day before' : 'also here the period before' },
    make('Visits', 'sessions', count(visits)),
    make('Time in app', 'seconds', clockDuration(now.seconds)),
    { label: 'Per visit', value: visits ? clockDuration(now.seconds / visits) : '—', note: 'average length' },
    make('Crashes', 'crashes', count(now.crashes), { lessIsBetter: true }),
  ]
})

const rankedPages = computed(() => rankPages(shown.value.pages, sort.value))
const PAGE_VALUES = {
  opens: (row) => [row.opens, plural(row.opens, 'open')],
  fewest: (row) => [row.opens, plural(row.opens, 'open')],
  seconds: (row) => [row.seconds, clockDuration(row.seconds)],
  average: (row) => [row.average, clockDuration(row.average)],
  crashes: (row) => [row.crashes, count(row.crashes)],
  load_ms: (row) => [row.load_ms, `${(row.load_ms / 1000).toFixed(2)}s`],
}
const pageRows = computed(() => rankedPages.value.slice(0, allPages.value ? undefined : PAGE_LIMIT).map((row) => {
  const [value, text] = PAGE_VALUES[sort.value](row)
  return { key: row.page, label: row.name, note: row.crashes && sort.value !== 'crashes' ? `${count(row.crashes)} crashed` : '', value, text }
}))
const pageDetail = computed(() => rankedPages.value.find((row) => row.page === openPage.value))
const pageFacts = computed(() => {
  const row = pageDetail.value
  const change = scope.value === 'all' ? null : changeFrom(row.opens, row.opens_before)
  return [
    { label: 'Opened', value: `${plural(row.opens, 'time')}${change ? ` (${change.text})` : ''}` },
    { label: 'Used on', value: `${plural(row.devices, 'device')} of ${count(shown.value.totals.devices)}` },
    { label: 'Time spent', value: clockDuration(row.seconds) },
    { label: 'Average visit', value: clockDuration(row.average) },
    { label: 'Left the app from here', value: plural(row.exits, 'time') },
    { label: 'Time to open', value: row.load_ms ? `${(row.load_ms / 1000).toFixed(2)}s` : '—' },
    { label: 'Crashes and errors', value: count(row.crashes) },
  ]
})
const actionRow = (item, note) => ({ key: `${item.page}|${item.action}`, label: actionLabel(item.action), note, value: Number(item.count), text: count(item.count) })
const pageActions = computed(() => shown.value.actions.filter((item) => item.page === openPage.value).slice(0, 12).map((item) => actionRow(item, '')))
const topActions = computed(() => shown.value.actions.slice(0, 10).map((item) => actionRow(item, pageName(item.page))))

const hourLabel = (hour) => new Date(2026, 0, 1, hour).toLocaleTimeString(undefined, { hour: 'numeric' })
const hours = computed(() => {
  const values = (shown.value.hours || []).map(Number)
  const peak = Math.max(0, ...values)
  if (!peak) return []
  return values.map((seconds, hour) => ({ hour, seconds, label: hourLabel(hour), height: seconds ? Math.max(3, (seconds / peak) * 100) : 0 }))
})
const busiestHour = computed(() => [...hours.value].sort((a, b) => b.seconds - a.seconds)[0]?.label || '')

const installs = computed(() => [
  { title: 'App versions', rows: shown.value.versions },
  { title: 'Systems', rows: shown.value.platforms },
  { title: 'Phones', rows: shown.value.models },
].filter((group) => group.rows?.length).map((group) => ({
  title: group.title,
  rows: group.rows.slice(0, 8).map((row) => ({ key: row.name, label: row.name, value: Number(row.devices), text: plural(row.devices, 'device') })),
})))

let run = 0
const request = async (from, to, apply) => {
  const mine = ++run
  loading.value = true
  error.value = ''
  try {
    const data = await fetchAppInsights(from, to, who.value)
    if (mine === run) apply(data)
  } catch (err) {
    if (mine !== run) return
    offline.value = navigator.onLine === false
    error.value = offline.value ? 'You are offline. Connect to the internet to load app stats.' : (err?.message || 'Could not load app stats.')
  } finally {
    if (mine === run) loading.value = false
  }
}
const loadPeriod = () => {
  const span = scope.value === 'month' ? monthSpan(year.value, month.value) : { from: utcDay(new Date(Date.now() - 364 * 86400000)), to: today.value }
  // This month compares its days so far with as many days before it.
  const to = span.to > today.value ? today.value : span.to
  return request(span.from, to, (data) => { period.value = data })
}
// The month (its calendar) and, when a day is open, that day.
const loadDay = () => request(chosenDay.value, chosenDay.value, (data) => { dayDetail.value = data })
const refreshAll = async () => {
  today.value = utcDay()
  await loadPeriod()
  if (chosenDay.value && period.value) await loadDay()
}
const load = async () => {
  await refreshAll()
  await loadDevices()
}
const chooseDay = (key) => {
  chosenDay.value = chosenDay.value === key ? '' : key
  dayDetail.value = null
  if (chosenDay.value) loadDay()
  else { run += 1; loading.value = false; error.value = '' }
}
const moveMonth = (by) => {
  const date = new Date(year.value, month.value + by, 1)
  year.value = date.getFullYear()
  month.value = date.getMonth()
}
watch(who, () => {
  openPage.value = ''
  dayDetail.value = null
  period.value = null
  refreshAll()
})
watch([scope, year, month], () => {
  chosenDay.value = ''
  dayDetail.value = null
  period.value = null
  loadPeriod()
})

onMounted(async () => {
  if (!settings.value.developerMode) {
    router.replace('/settings')
    return
  }
  resolveDeviceId().then(({ id }) => { thisDevice.value = id || '' }).catch(() => {})
  // This device's own numbers first, so the totals include them.
  await recordAppActivity({ appVersion })
  if (settings.value.shareUsage !== false) await flushUsage({ appVersion })
  load()
})
</script>

<style scoped>
.stats-page { --series-read: var(--color-brand-primary); width: 100%; min-width: 0; min-height: 100vh; background: var(--color-settings-background); color: var(--color-text-primary); font-family: var(--mobile-font-family); }
.stats-body { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; max-width: 640px; margin: 0 auto; padding: 14px var(--settings-gutter, 16px) calc(var(--mobile-bottom-nav-height, 72px) + env(safe-area-inset-bottom)); }
.period, .focus-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.period button { display: grid; width: 44px; height: 40px; place-items: center; border: 0; background: none; color: inherit; font-size: 1.4rem; cursor: pointer; }
.period button:disabled { opacity: .25; cursor: default; }
.focus-row { min-height: 38px; margin-top: 8px; padding: 0 4px; }
.focus-row h2 { margin: 0; font-size: 1.2rem; letter-spacing: -.01em; }

.card { min-width: 0; padding: 16px; border-radius: var(--settings-radius, 14px); background: var(--color-settings-group); }
.card h3 { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin: 0 0 14px; font-size: 1.08rem; }
.card h3 small { min-width: 0; color: var(--color-text-muted); font-size: .8rem; text-align: right; overflow-wrap: anywhere; }
.card h4 { margin: 18px 0 12px; color: var(--color-text-muted); font-size: .86rem; }

.chips { display: flex; gap: 6px; margin: 0 -16px 14px; padding: 0 16px; overflow-x: auto; }
.chips button { flex: none; min-height: 32px; padding: 0 13px; border: 0; border-radius: 999px; background: color-mix(in srgb, var(--color-text-muted) 13%, transparent); color: var(--color-text-secondary); font: inherit; font-size: .84rem; cursor: pointer; }
.chips button.active { background: var(--color-text-primary); color: var(--color-background-app); }

.calendar { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px; }
.weekday { padding-bottom: 2px; color: var(--color-text-muted); font-size: .72rem; text-align: center; }
.cell { --fill: var(--color-brand-primary); display: grid; grid-template-rows: auto auto 1fr; justify-items: center; min-width: 0; min-height: 62px; padding: 5px 1px 4px; border: 0; border-radius: 9px; background: color-mix(in srgb, var(--fill) var(--level), color-mix(in srgb, var(--color-text-muted) 9%, transparent)); color: var(--color-text-primary); font: inherit; cursor: pointer; }
.cell.bad { --fill: #dc2626; }
.cell.strong { color: var(--color-text-on-brand); }
.cell.bad.strong { color: #fff; }
.cell small { font-size: .66rem; opacity: .72; }
.cell strong { font-size: .95rem; line-height: 1.25; font-variant-numeric: tabular-nums; }
.cell em { display: inline-flex; align-items: center; align-self: end; padding: 0 4px 0 1px; border-radius: 6px; background: var(--color-background-app); font-size: .62rem; font-style: normal; line-height: 1.5; }
.cell:disabled { opacity: .35; cursor: default; }
.cell.today { box-shadow: inset 0 0 0 1.5px var(--color-text-muted); }
.cell.chosen { box-shadow: 0 0 0 2px var(--color-settings-group), 0 0 0 4px var(--color-text-primary); }
.good { color: #15803d; }
.poor { color: #dc2626; }
.even { color: var(--color-text-muted); }
:global(:root[data-theme="dark"] .stats-page .good) { color: #4ade80; }
:global(:root[data-theme="dark"] .stats-page .poor) { color: #f87171; }

.tiles { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.tile { display: grid; align-content: start; gap: 2px; padding: 13px 15px; border-radius: var(--settings-radius, 14px); background: var(--color-settings-group); }
.tile span { color: var(--color-text-muted); font-size: .82rem; }
.tile strong { font-size: 1.5rem; letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
.tile em { display: inline-flex; align-items: center; gap: 3px; font-size: .8rem; font-style: normal; }
.tile small { color: var(--color-text-muted); font-size: .76rem; }

.facts { display: grid; margin: 0; }
.facts > div { display: flex; justify-content: space-between; gap: 14px; padding: 10px 0; font-size: .92rem; }
.facts > div + div { border-top: 1px solid var(--color-border-subtle); }
.facts > div:last-child { padding-bottom: 0; }
.facts dt { color: var(--color-text-muted); }
.facts dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; }

.devices-hint { margin: -6px 0 6px; color: var(--color-text-muted); font-size: .84rem; line-height: 1.4; }
.devices { margin: 0; padding: 0; list-style: none; }
.devices li { display: flex; align-items: center; gap: 12px; padding: 10px 0; }
.devices li + li { border-top: 1px solid var(--color-border-subtle); }
.devices li:last-child { padding-bottom: 0; }
.devices label { flex: 1; min-width: 0; font-size: .94rem; overflow-wrap: anywhere; cursor: pointer; }
.devices .code { color: var(--color-text-muted); font-size: .76rem; letter-spacing: .04em; }
.devices b { display: inline-block; margin-left: 4px; padding: 1px 7px; border-radius: 999px; background: color-mix(in srgb, var(--color-text-muted) 14%, transparent); color: var(--color-text-secondary); font-size: .72rem; }
.devices small { display: block; margin-top: 2px; color: var(--color-text-muted); font-size: .78rem; }
.device-switch { position: relative; flex: none; width: var(--settings-switch-width, 51px); height: var(--settings-switch-height, 31px); margin: 0; appearance: none; -webkit-appearance: none; border-radius: 999px; background: color-mix(in srgb, var(--color-text-muted) 35%, transparent); cursor: pointer; transition: background .2s ease; }
.device-switch::after { position: absolute; top: 2px; left: 2px; width: var(--settings-switch-knob, 27px); height: var(--settings-switch-knob, 27px); border-radius: 50%; background: #fff; box-shadow: 0 2px 5px rgba(15, 23, 42, .25); transition: transform .2s ease; content: ""; }
.device-switch:checked { background: var(--color-switch-on); }
.device-switch:checked::after { background: var(--color-switch-knob-on); transform: translateX(calc(var(--settings-switch-width, 51px) - var(--settings-switch-knob, 27px) - 4px)); }
.device-switch:disabled { opacity: .5; }

.crash + .crash { border-top: 1px solid var(--color-border-subtle); }
.crash summary { display: grid; gap: 3px; padding: 11px 0; list-style: none; cursor: pointer; }
.crash summary::-webkit-details-marker { display: none; }
.crash:last-child summary { padding-bottom: 0; }
.crash-kind { display: flex; justify-content: space-between; color: #dc2626; font-size: .82rem; }
:global(:root[data-theme="dark"] .stats-page .crash-kind) { color: #f87171; }
.crash-message { font-size: .92rem; overflow-wrap: anywhere; }
.crash small, .crash p { color: var(--color-text-muted); font-size: .8rem; }
.crash p { margin: 6px 0; }
.crash pre { max-height: 240px; margin: 8px 0 12px; padding: 12px; overflow: auto; border-radius: 10px; background: color-mix(in srgb, var(--color-text-muted) 10%, transparent); font-size: .7rem; white-space: pre-wrap; overflow-wrap: anywhere; }

.hours { display: grid; grid-template-columns: repeat(24, minmax(0, 1fr)); gap: 2px; height: 96px; border-bottom: 1px solid var(--color-border-subtle); }
.hours span { display: flex; align-items: flex-end; }
.hours i { width: 100%; border-radius: 3px 3px 0 0; background: var(--color-brand-primary); }
.hours-axis { display: flex; justify-content: space-between; margin-top: 6px; color: var(--color-text-muted); font-size: .7rem; }

.pill { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 36px; padding: 0 15px; border: 0; border-radius: 999px; background: color-mix(in srgb, var(--color-text-muted) 13%, transparent); color: var(--color-text-primary); font: inherit; font-size: .86rem; cursor: pointer; }
.more { width: 100%; margin-top: 16px; }
.refresh { justify-self: center; }
.caption, .notice { margin: 0 6px; color: var(--color-text-muted); font-size: .8rem; line-height: 1.5; }
.empty { display: flex; align-items: center; gap: 6px; margin: 0; color: var(--color-text-muted); font-size: .9rem; }
.stats-state { display: grid; justify-items: center; gap: 12px; padding: 60px 16px; color: var(--color-text-muted); text-align: center; }
.stats-state > i { font-size: 2rem; }
.spinner { animation: stats-spin .85s linear infinite; }
@keyframes stats-spin { to { transform: rotate(360deg); } }
</style>
