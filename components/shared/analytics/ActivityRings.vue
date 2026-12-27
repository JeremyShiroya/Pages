<template>
  <!-- Total time as two concentric rings: read outside, listened inside. Each
       arc is that part's share of the total, starting at twelve o'clock. -->
  <div class="rings-card">
    <div class="rings" role="img" :aria-label="summary">
      <svg viewBox="0 0 220 220" aria-hidden="true">
        <g v-for="ring in rings" :key="ring.id" :class="[`ring-${ring.id}`, { quiet: mode !== 'all' && mode !== ring.id }]">
          <circle class="track" cx="110" cy="110" :r="ring.radius" />
          <circle
            v-if="ring.share > 0"
            class="arc"
            cx="110"
            cy="110"
            :r="ring.radius"
            pathLength="100"
            :stroke-dasharray="ring.share >= 1 ? undefined : `${ring.length} 100`"
            :stroke-linecap="ring.share >= 1 ? 'butt' : 'round'"
          />
        </g>
      </svg>
      <div class="rings-centre">
        <strong>{{ clockDuration(centre) }}</strong>
        <span>{{ centreLabel }}</span>
      </div>
    </div>

    <div class="rings-legend">
      <div v-for="item in legend" :key="item.id" class="legend-item" :class="[`ring-${item.id}`, { quiet: mode !== 'all' && mode !== item.id }]">
        <span class="legend-ring" aria-hidden="true">
          <svg viewBox="0 0 48 48">
            <circle class="track" cx="24" cy="24" r="20" />
            <circle v-if="item.share > 0" class="arc" cx="24" cy="24" r="20" pathLength="100" :stroke-dasharray="item.share >= 1 ? undefined : `${Math.max(4, item.share * 100)} 100`" />
          </svg>
          <i :class="item.icon"></i>
        </span>
        <span class="legend-copy">
          <small>{{ item.label }}</small>
          <strong>{{ formatDuration(item.seconds) }}</strong>
        </span>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { clockDuration, formatDuration } from '~/utils/analyticsFormat'

const props = defineProps({
  read: { type: Number, default: 0 },
  listened: { type: Number, default: 0 },
  // 'all' shows both; 'read' or 'listened' brings one forward.
  mode: { type: String, default: 'all' },
})

const total = computed(() => props.read + props.listened)
const share = (seconds) => (total.value ? seconds / total.value : 0)
// Rounded caps stick out past the arc's end, so a short share still shows as a
// dot and a nearly full ring keeps a visible gap.
const arcLength = (value) => (value >= 1 ? 100 : Math.min(94, Math.max(0.6, value * 100)))

const rings = computed(() => [
  { id: 'read', radius: 92, share: share(props.read) },
  { id: 'listened', radius: 64, share: share(props.listened) },
].map((ring) => ({ ...ring, length: arcLength(ring.share) })))

const legend = computed(() => [
  { id: 'read', label: 'Read', icon: 'ri-book-open-fill', seconds: props.read, share: share(props.read) },
  { id: 'listened', label: 'Listened', icon: 'ri-headphone-fill', seconds: props.listened, share: share(props.listened) },
])

const centre = computed(() => (props.mode === 'read' ? props.read : props.mode === 'listened' ? props.listened : total.value))
const centreLabel = computed(() => (props.mode === 'read' ? 'Reading Time' : props.mode === 'listened' ? 'Audio Time' : 'Total Time'))
const summary = computed(() => `${formatDuration(total.value)} in total: ${formatDuration(props.read)} read, ${formatDuration(props.listened)} listened`)
</script>

<style scoped>
.rings-card { display: grid; justify-items: center; gap: 24px; }
.rings { position: relative; width: min(100%, 252px); }
svg { display: block; width: 100%; transform: rotate(-90deg); }
circle { fill: none; }
.ring-read { --ring: var(--series-read); }
.ring-listened { --ring: var(--series-listen); }
.track { stroke: color-mix(in srgb, var(--ring) 14%, transparent); }
.arc { stroke: var(--ring); transition: stroke-dasharray .45s cubic-bezier(.22, 1, .36, 1); }
.rings circle { stroke-width: 23; }
.quiet { opacity: .28; }
.rings g, .legend-item { transition: opacity .2s ease; }
.rings-centre { position: absolute; inset: 0; display: grid; place-content: center; gap: 1px; text-align: center; }
.rings-centre strong { font-size: 1.32rem; line-height: 1.15; letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
.rings-centre span { color: var(--color-text-muted); font-size: .74rem; }

.rings-legend { display: grid; grid-template-columns: repeat(2, minmax(0, auto)); justify-content: space-evenly; gap: 16px; width: 100%; }
.legend-item { display: flex; align-items: center; gap: 11px; min-width: 0; }
.legend-ring { position: relative; flex: 0 0 46px; width: 46px; height: 46px; }
.legend-ring circle { stroke-width: 5; stroke-linecap: round; }
.legend-ring i { position: absolute; inset: 0; display: grid; place-items: center; color: var(--ring); font-size: 1.08rem; }
.legend-copy { display: grid; gap: 1px; min-width: 0; }
.legend-copy small { color: var(--color-text-muted); font-size: .8rem; }
.legend-copy strong { font-size: 1.02rem; font-variant-numeric: tabular-nums; }
</style>
