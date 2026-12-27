<template>
  <!-- Reading pace as a speedometer: the faster the pages turn, the further
       right the needle. The dial is logarithmic, from four minutes a page to
       fifteen seconds, so ordinary paces sit around the middle. -->
  <div class="pace">
    <div class="gauge" role="img" :aria-label="summary">
      <svg viewBox="0 0 240 138" aria-hidden="true">
        <path class="track" :d="ARC" pathLength="100" />
        <path v-if="fraction !== null" class="fill" :d="ARC" pathLength="100" :stroke-dasharray="`${Math.max(.5, fraction * 100)} 100`" />
        <line
          v-for="tick in ticks"
          :key="tick.angle"
          class="tick"
          :class="{ major: tick.major }"
          x1="120"
          :y1="tick.major ? 45 : 48"
          x2="120"
          y2="53"
          :transform="`rotate(${tick.angle} 120 122)`"
        />
        <g class="needle" :class="{ idle: fraction === null }" :style="{ transform: `rotate(${needleAngle}deg)` }">
          <path d="M116.6 122 L119 50 Q120 47 121 50 L123.4 122 Z" />
        </g>
        <circle class="hub" cx="120" cy="122" r="8" />
        <circle class="hub-dot" cx="120" cy="122" r="3" />
      </svg>
      <div class="gauge-ends" aria-hidden="true"><span>Unhurried</span><span>Quick</span></div>
    </div>

    <dl class="pace-values">
      <div>
        <dt><strong>{{ page.value }}</strong><span> / page</span></dt>
        <dd>{{ page.note }}</dd>
      </div>
      <div>
        <dt><strong>{{ chapter.value }}</strong><span> / chapter</span></dt>
        <dd>{{ chapter.note }}</dd>
      </div>
    </dl>
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  // Seconds per page, or 0 when there is nothing measured yet.
  secondsPerPage: { type: Number, default: 0 },
  page: { type: Object, required: true },
  chapter: { type: Object, required: true },
})

const ARC = 'M 22 122 A 98 98 0 0 1 218 122'
const SLOWEST = 240
const FASTEST = 15

const fraction = computed(() => {
  const seconds = props.secondsPerPage
  if (!seconds) return null
  const at = (Math.log(SLOWEST) - Math.log(seconds)) / (Math.log(SLOWEST) - Math.log(FASTEST))
  return Math.min(1, Math.max(0, at))
})
const needleAngle = computed(() => -90 + (fraction.value ?? 0) * 180)
const ticks = Array.from({ length: 21 }, (_, index) => ({ angle: -81 + index * 8.1, major: index % 5 === 0 }))
const summary = computed(() => `Pace: ${props.page.value} a page, ${props.chapter.value} a chapter`)
</script>

<style scoped>
.pace { display: grid; gap: 18px; }
.gauge { width: min(100%, 330px); margin: 0 auto; }
svg { display: block; width: 100%; overflow: visible; }
.track, .fill { fill: none; stroke-width: 26; stroke-linecap: butt; }
.track { stroke: color-mix(in srgb, var(--series-read) 14%, transparent); }
.fill { stroke: var(--series-read); transition: stroke-dasharray .6s cubic-bezier(.22, 1, .36, 1); }
.tick { stroke: color-mix(in srgb, var(--color-text-muted) 55%, transparent); stroke-width: 1.2; stroke-linecap: round; }
.tick.major { stroke: var(--color-text-secondary, var(--color-text-muted)); stroke-width: 1.8; }
.needle { transform-origin: 120px 122px; transition: transform .6s cubic-bezier(.22, 1, .36, 1); }
.needle path, .hub { fill: var(--color-text-primary); }
.needle.idle { opacity: .3; }
.hub-dot { fill: var(--color-settings-group); }
.gauge-ends { display: flex; justify-content: space-between; margin-top: 6px; color: var(--color-text-muted); font-size: .72rem; }
.pace-values { display: grid; margin: 0; }
.pace-values > div { display: flex; align-items: baseline; justify-content: space-between; gap: 14px; padding: 13px 0; }
.pace-values > div + div { border-top: 1px solid var(--color-border-subtle); }
.pace-values > div:last-child { padding-bottom: 0; }
dt { min-width: 0; }
dt strong { font-size: 1.35rem; letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
dt span { color: var(--color-text-muted); font-size: .9rem; }
dd { margin: 0; color: var(--color-text-muted); font-size: .82rem; text-align: right; }
</style>
