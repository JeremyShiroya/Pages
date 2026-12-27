<template>
  <div class="activity">
    <header class="activity-head">
      <h3>{{ title }}</h3>
      <p>{{ subtitle }}</p>
    </header>

    <div class="plot" role="group" :aria-label="summary">
      <div class="axis" aria-hidden="true">
        <span>{{ axisLabel(top) }}</span><span>{{ axisLabel(top / 2) }}</span><span>0</span>
      </div>
      <div class="columns" :style="{ gridTemplateColumns: `repeat(${rows.length}, minmax(0, 1fr))` }">
        <div class="gridlines" aria-hidden="true"><i></i><i></i><i></i></div>
        <button
          v-for="(row, index) in rows"
          :key="row.key"
          type="button"
          class="column"
          :class="{ current: row.isCurrent, chosen: chosen === index, dense: rows.length > 16 }"
          :aria-label="`${row.label}: ${formatDuration(row.value)}`"
          :aria-pressed="chosen === index"
          @click="chosen = chosen === index ? null : index"
        >
          <span class="column-plot">
            <span class="bar" :style="{ height: row.value ? `max(4px, ${(row.value / top) * 100}%)` : '0' }"></span>
          </span>
          <span class="column-tick">{{ row.showTick ? row.tick : '' }}</span>
        </button>
      </div>
    </div>

    <p class="activity-pill" aria-live="polite">
      <i class="ri-pulse-line" aria-hidden="true"></i>
      <span v-if="picked">{{ picked.label }}: {{ pickedText }}</span>
      <span v-else>{{ busiestLabel }}: {{ busiest ? `${busiest.label}, ${clockDuration(busiest.value)}` : 'None yet' }} • {{ clockDuration(average) }} {{ averageLabel }}</span>
    </p>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { axisLabel, clockDuration, formatDuration, timeAxisTop } from '~/utils/analyticsFormat'

const props = defineProps({
  title: { type: String, default: 'Reading Activity' },
  subtitle: { type: String, default: '' },
  // [{ key, tick, label, read, listened, isCurrent, future }]
  days: { type: Array, required: true },
  mode: { type: String, default: 'all' },
  busiestLabel: { type: String, default: 'Busiest Day' },
  averageLabel: { type: String, default: 'daily average' },
})

const chosen = ref(null)
watch(() => props.days, () => { chosen.value = null })

const valueOf = (day) => (props.mode === 'read' ? day.read : props.mode === 'listened' ? day.listened : day.read + day.listened)
const rows = computed(() => {
  const every = props.days.length > 16 ? 5 : 1
  const last = props.days.length - 1
  return props.days.map((day, index) => ({ ...day, value: valueOf(day), showTick: (last - index) % every === 0 }))
})
const peak = computed(() => Math.max(0, ...rows.value.map((row) => row.value)))
const top = computed(() => timeAxisTop(peak.value))
// Days that have not come yet do not pull the average down.
const elapsed = computed(() => rows.value.filter((row) => !row.future))
const average = computed(() => (elapsed.value.length ? elapsed.value.reduce((sum, row) => sum + row.value, 0) / elapsed.value.length : 0))
const busiest = computed(() => (peak.value ? rows.value.find((row) => row.value === peak.value) : null))
const picked = computed(() => (chosen.value === null ? null : rows.value[chosen.value]))
const pickedText = computed(() => {
  const row = picked.value
  if (!row.value) return 'nothing recorded'
  if (props.mode !== 'all') return clockDuration(row.value)
  return [row.read && `${clockDuration(row.read)} read`, row.listened && `${clockDuration(row.listened)} listened`].filter(Boolean).join(' • ')
})
const summary = computed(() => `${props.title}, ${props.subtitle}. ${busiest.value ? `Busiest: ${busiest.value.label}, ${formatDuration(busiest.value.value)}.` : 'Nothing recorded yet.'}`)
</script>

<style scoped>
.activity-head { margin-bottom: 18px; }
.activity-head h3 { margin: 0; font-size: 1.12rem; letter-spacing: -.01em; }
.activity-head p { margin: 1px 0 0; color: var(--color-text-muted); font-size: .84rem; }
.plot { --plot-height: 168px; display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 8px; }
.axis { display: flex; flex-direction: column; justify-content: space-between; height: var(--plot-height); margin: -.5em 0; padding-bottom: 0; box-sizing: content-box; color: var(--color-text-muted); font-size: .7rem; line-height: 1em; text-align: right; font-variant-numeric: tabular-nums; }
.axis { height: calc(var(--plot-height) + 1em); }
.columns { position: relative; display: grid; }
.gridlines { position: absolute; inset: 0 0 auto; display: flex; flex-direction: column; justify-content: space-between; height: var(--plot-height); pointer-events: none; }
.gridlines i { border-top: 1px solid var(--color-border-subtle); }
.column { position: relative; display: grid; grid-template-rows: var(--plot-height) 26px; min-width: 0; padding: 0; border: 0; background: none; color: var(--color-text-muted); cursor: pointer; -webkit-tap-highlight-color: transparent; }
.column-plot { position: relative; display: flex; align-items: flex-end; justify-content: center; border-left: 1px dashed color-mix(in srgb, var(--color-text-muted) 22%, transparent); }
.dense .column-plot { border-left-color: transparent; }
.column:last-child .column-plot { border-right: 1px dashed color-mix(in srgb, var(--color-text-muted) 22%, transparent); }
.current .column-plot, .chosen .column-plot { background: linear-gradient(to top, color-mix(in srgb, var(--series-read) 13%, transparent), transparent); }
.bar { display: block; box-sizing: border-box; width: min(72%, 20px); border-radius: 5px 5px 0 0; background: linear-gradient(to top, color-mix(in srgb, var(--color-text-muted) 28%, var(--color-settings-group)), color-mix(in srgb, var(--color-text-muted) 62%, var(--color-settings-group))); transition: height .35s cubic-bezier(.22, 1, .36, 1); }
.dense .bar { border-radius: 3px 3px 0 0; }
.current .bar { border: 2px solid var(--series-read); border-bottom: 0; background: color-mix(in srgb, var(--series-read) 22%, var(--color-settings-group)); }
.chosen .bar { background: var(--series-read); }
.column-tick { padding-top: 8px; overflow: visible; font-size: .7rem; line-height: 1.2; text-align: center; white-space: nowrap; }
.current .column-tick, .chosen .column-tick { color: var(--color-text-primary); }
.activity-pill { display: flex; align-items: center; justify-content: center; gap: 7px; margin: 12px 0 0; padding: 9px 14px; border-radius: 999px; background: color-mix(in srgb, var(--color-text-muted) 11%, transparent); color: var(--color-text-secondary, var(--color-text-muted)); font-size: .8rem; line-height: 1.3; }
.activity-pill i { flex: none; color: var(--series-read); font-size: 1rem; }
</style>
