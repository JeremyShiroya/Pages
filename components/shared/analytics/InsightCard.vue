<template>
  <!-- A title with an optional chevron, a big line, a small line, and a picture
       on the right. With a `details` slot the whole card opens and closes. -->
  <section class="insight" :class="{ open }">
    <component
      :is="$slots.details ? 'button' : 'div'"
      class="insight-main"
      :type="$slots.details ? 'button' : undefined"
      :aria-expanded="$slots.details ? open : undefined"
      @click="$slots.details && (open = !open)"
    >
      <span class="insight-copy">
        <span class="insight-title">{{ title }}<i v-if="$slots.details" class="ri-arrow-right-s-line" aria-hidden="true"></i></span>
        <span class="insight-lead">{{ lead }}</span>
        <span v-if="note" class="insight-note">{{ note }}</span>
      </span>
      <span class="insight-art" aria-hidden="true"><slot name="art" /></span>
    </component>
    <div v-if="open" class="insight-details"><slot name="details" /></div>
  </section>
</template>

<script setup>
import { ref } from 'vue'

defineProps({
  title: { type: String, required: true },
  lead: { type: String, required: true },
  note: { type: String, default: '' },
})
const open = ref(false)
</script>

<style scoped>
.insight { border-radius: var(--settings-radius, 16px); background: var(--color-settings-group); }
.insight-main { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 16px; width: 100%; padding: 17px 18px; border: 0; background: none; color: inherit; font: inherit; text-align: left; -webkit-tap-highlight-color: transparent; }
button.insight-main { cursor: pointer; }
.insight-copy { display: grid; gap: 2px; min-width: 0; }
.insight-title { display: flex; align-items: center; gap: 3px; margin-bottom: 4px; font-size: 1.05rem; }
.insight-title i { color: var(--color-text-muted); font-size: 1.15rem; transition: transform .2s ease; }
.open .insight-title i { transform: rotate(90deg); }
.insight-lead { font-size: .95rem; font-variant-numeric: tabular-nums; }
.insight-note { color: var(--color-text-muted); font-size: .84rem; }
.insight-art { display: flex; align-items: center; justify-content: flex-end; }
.insight-details { padding: 0 18px 18px; }
</style>
