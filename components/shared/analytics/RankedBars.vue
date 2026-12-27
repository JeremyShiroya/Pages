<template>
  <ol class="ranked">
    <li v-for="row in rows" :key="row.key">
      <component :is="selectable ? 'button' : 'div'" class="ranked-row" :type="selectable ? 'button' : undefined" @click="selectable && $emit('select', row)">
        <span class="ranked-label">{{ row.label }}<small v-if="row.note">{{ row.note }}</small></span>
        <span class="ranked-value">{{ row.text }}</span>
        <span class="ranked-track" aria-hidden="true"><i :style="{ width: `${peak ? Math.max(1.5, (row.value / peak) * 100) : 0}%`, background: row.color }"></i></span>
      </component>
    </li>
  </ol>
</template>

<script setup>
import { computed } from 'vue'

// [{ key, label, note, value, text, color }] in the order to show them.
const props = defineProps({
  rows: { type: Array, required: true },
  selectable: { type: Boolean, default: false },
})
defineEmits(['select'])
const peak = computed(() => Math.max(0, ...props.rows.map((row) => row.value)))
</script>

<style scoped>
.ranked { display: grid; gap: 14px; margin: 0; padding: 0; list-style: none; }
.ranked-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 6px 12px; width: 100%; padding: 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; }
button.ranked-row { cursor: pointer; }
.ranked-label { display: flex; align-items: baseline; gap: 8px; min-width: 0; overflow: hidden; font-size: .94rem; text-overflow: ellipsis; white-space: nowrap; }
.ranked-label small { color: var(--color-text-muted); font-size: .78rem; }
.ranked-value { color: var(--color-text-secondary); font-size: .88rem; font-variant-numeric: tabular-nums; }
.ranked-track { grid-column: 1 / -1; height: 8px; overflow: hidden; border-radius: 999px; background: color-mix(in srgb, var(--color-text-muted) 13%, transparent); }
.ranked-track i { display: block; height: 100%; border-radius: 999px; background: var(--series-read, var(--color-brand-primary)); }
</style>
