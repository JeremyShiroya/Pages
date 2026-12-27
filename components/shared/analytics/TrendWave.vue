<template>
  <svg class="wave" viewBox="0 0 130 52" preserveAspectRatio="none">
    <path class="wave-area" :d="`${line} L130 52 L0 52 Z`" />
    <path class="wave-line" :d="line" vector-effect="non-scaling-stroke" />
  </svg>
</template>

<script setup>
import { computed } from 'vue'

// Values in time order; drawn as a smooth line over the last few weeks.
const props = defineProps({ values: { type: Array, required: true } })

const line = computed(() => {
  // A three-point average keeps single busy days from reading as spikes.
  const smooth = props.values.map((_, index, all) => {
    const near = all.slice(Math.max(0, index - 1), index + 2)
    return near.reduce((sum, value) => sum + value, 0) / near.length
  })
  const peak = Math.max(1, ...smooth)
  const step = 130 / Math.max(1, smooth.length - 1)
  const points = smooth.map((value, index) => [index * step, 48 - (value / peak) * 42])
  if (points.length < 2) return 'M0 48 L130 48'
  return points.slice(1).reduce((path, [x, y], index) => {
    const [px, py] = points[index]
    const mid = ((px + x) / 2).toFixed(1)
    return `${path} C${mid} ${py.toFixed(1)} ${mid} ${y.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`
  }, `M${points[0][0].toFixed(1)} ${points[0][1].toFixed(1)}`)
})
</script>

<style scoped>
.wave { display: block; width: 130px; height: 52px; overflow: visible; }
.wave-line { fill: none; stroke: #14b8a6; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.wave-area { fill: #14b8a6; opacity: .16; }
</style>
