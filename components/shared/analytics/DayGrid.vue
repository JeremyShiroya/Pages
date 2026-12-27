<template>
  <!-- One square per day, a week per column, darker for more time. -->
  <div class="day-grid-wrap">
    <div class="day-grid" role="img" :aria-label="label">
      <span v-for="cell in cells" :key="cell.key" :class="{ outside: cell.outside, today: cell.isToday }" :title="cell.title" :style="{ '--level': `${cell.level}%` }"></span>
    </div>
    <p class="day-grid-key" aria-hidden="true">{{ weeks }} weeks<span>Less <i style="--level:0%"></i><i style="--level:35%"></i><i style="--level:65%"></i><i style="--level:100%"></i> More</span></p>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { localDay } from '~/composables/useBookAnalytics'
import { formatDuration } from '~/utils/analyticsFormat'

const props = defineProps({
  // { 'YYYY-MM-DD': { read, listened } }
  days: { type: Object, required: true },
  today: { type: Date, required: true },
  weeks: { type: Number, default: 16 },
})

const total = (row) => (Number(row?.read) || 0) + (Number(row?.listened) || 0)
const cells = computed(() => {
  const end = new Date(props.today.getFullYear(), props.today.getMonth(), props.today.getDate())
  const start = new Date(end)
  start.setDate(end.getDate() - end.getDay() - (props.weeks - 1) * 7)
  const rows = Array.from({ length: props.weeks * 7 }, (_, index) => {
    const date = new Date(start)
    date.setDate(start.getDate() + index)
    const key = localDay(date)
    return { key, date, seconds: total(props.days[key]), outside: date > end, isToday: key === localDay(end) }
  })
  const peak = Math.max(1, ...rows.map((row) => row.seconds))
  return rows.map((row) => ({
    ...row,
    level: row.seconds ? Math.round(25 + (row.seconds / peak) * 75) : 0,
    title: `${row.date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}: ${formatDuration(row.seconds)}`,
  }))
})
const label = computed(() => `${cells.value.filter((cell) => cell.seconds && !cell.outside).length} active days in the last ${props.weeks} weeks`)
</script>

<style scoped>
.day-grid { display: grid; grid-template-rows: repeat(7, 1fr); grid-auto-columns: minmax(0, 1fr); grid-auto-flow: column; gap: 3px; }
.day-grid span, .day-grid-key i { aspect-ratio: 1; border-radius: 3px; background: color-mix(in srgb, #14b8a6 var(--level), color-mix(in srgb, var(--color-text-muted) 15%, transparent)); }
.day-grid .outside { visibility: hidden; }
.day-grid .today { box-shadow: 0 0 0 1.5px var(--color-text-primary); }
.day-grid-key { display: flex; justify-content: space-between; margin: 10px 0 0; color: var(--color-text-muted); font-size: .74rem; }
.day-grid-key span { display: inline-flex; align-items: center; gap: 3px; }
.day-grid-key i { width: 10px; }
</style>
