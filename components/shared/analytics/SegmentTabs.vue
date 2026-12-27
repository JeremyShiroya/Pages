<template>
  <div class="segments" role="tablist" :aria-label="label" :style="{ '--count': options.length, '--at': Math.max(0, options.findIndex((option) => option.id === modelValue)) }">
    <span class="segment-thumb" aria-hidden="true"></span>
    <button
      v-for="option in options"
      :key="option.id"
      type="button"
      role="tab"
      :aria-selected="modelValue === option.id"
      :class="{ active: modelValue === option.id }"
      @click="$emit('update:modelValue', option.id)"
    >{{ option.label }}</button>
  </div>
</template>

<script setup>
defineProps({
  options: { type: Array, required: true },
  modelValue: { type: String, required: true },
  label: { type: String, default: 'View' },
})
defineEmits(['update:modelValue'])
</script>

<style scoped>
.segments { position: relative; display: grid; grid-template-columns: repeat(var(--count), minmax(0, 1fr)); padding: 3px; border-radius: 12px; background: var(--color-settings-group); }
.segment-thumb { position: absolute; top: 3px; bottom: 3px; left: 3px; width: calc((100% - 6px) / var(--count)); border-radius: 9px; background: var(--color-background-app); box-shadow: 0 1px 4px rgba(0, 0, 0, .14); transform: translateX(calc(var(--at) * 100%)); transition: transform .25s cubic-bezier(.22, 1, .36, 1); }
:global(:root[data-theme="dark"] .segment-thumb) { background: #48484c; }
button { position: relative; min-height: 34px; padding: 0 4px; border: 0; background: none; color: var(--color-text-muted); font: inherit; font-size: .88rem; cursor: pointer; -webkit-tap-highlight-color: transparent; }
button.active { color: var(--color-text-primary); }
</style>
