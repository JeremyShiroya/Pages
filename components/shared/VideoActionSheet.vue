<template>
  <Teleport to="body">
    <Transition name="vas" appear>
      <div v-if="video" class="vas-layer" data-accent-part="modals">
        <button type="button" class="vas-backdrop" aria-label="Close video options" @click="$emit('close')"></button>
        <section class="vas-sheet" role="dialog" aria-modal="true" :aria-label="`Options for ${video.title}`">
          <span class="vas-grabber" aria-hidden="true"></span>
          <header class="vas-head">
            <img class="vas-thumb" :src="video.thumbnail" alt="" referrerpolicy="no-referrer" @error="(e) => { const f = `https://i.ytimg.com/vi/${video.id}/mqdefault.jpg`; if (e.target.src !== f) e.target.src = f }" />
            <div class="vas-head-copy">
              <p class="vas-title">{{ video.title }}</p>
              <p class="vas-subtitle">{{ subtitle }}</p>
            </div>
          </header>
          <div class="vas-group" role="group" aria-label="Share">
            <button type="button" class="vas-item" @click="$emit('share', video)">
              <i class="ri-share-forward-line" aria-hidden="true"></i>
              <span>Share</span>
            </button>
          </div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
// The book page's video "more" menu: the same bottom sheet as the book's own
// options, with a single action.
import { computed } from 'vue'

const props = defineProps({
  video: { type: Object, default: null },
})
defineEmits(['close', 'share'])

const formatViews = (views) => {
  const n = Number(views) || 0
  if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, '')}M views`
  if (n >= 1e3) return `${Math.round(n / 1e3)}K views`
  return n ? `${n} views` : ''
}
const subtitle = computed(() => [props.video?.channel, formatViews(props.video?.views)].filter(Boolean).join(' · '))
</script>

<style scoped>
.vas-layer,
.vas-layer :is(button, span, p) {
  font-weight: 400 !important;
}

.vas-layer {
  --vas-bg: #f2f2f7;
  --vas-text: #000;
  --vas-muted: #8a8a8e;
  --vas-line: rgba(60, 60, 67, 0.16);
  --vas-press: rgba(60, 60, 67, 0.1);
  position: fixed;
  inset: 0;
  z-index: 2600;
  display: flex;
  align-items: flex-end;
  font-family: var(--mobile-font-family);
}

:global(html[data-theme="dark"] .vas-layer) {
  --vas-bg: #1c1c1e;
  --vas-text: #fff;
  --vas-muted: #98989f;
  --vas-line: rgba(84, 84, 88, 0.55);
  --vas-press: rgba(255, 255, 255, 0.08);
}

.vas-backdrop {
  position: absolute;
  inset: 0;
  border: 0;
  background: rgba(0, 0, 0, 0.32);
}

.vas-sheet {
  position: relative;
  width: 100%;
  padding: 0 0 calc(18px + env(safe-area-inset-bottom));
  border-radius: 20px 20px 0 0;
  background: var(--vas-bg);
  color: var(--vas-text);
}

.vas-grabber {
  display: block;
  width: 36px;
  height: 5px;
  margin: 6px auto 0;
  border-radius: 999px;
  background: color-mix(in srgb, var(--vas-muted) 55%, transparent);
}

.vas-head {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 18px 12px;
  border-bottom: 1px solid var(--vas-line);
}

.vas-thumb {
  flex: 0 0 auto;
  width: 96px;
  height: 54px;
  border-radius: 8px;
  object-fit: cover;
  background: var(--vas-press);
}

.vas-head-copy {
  min-width: 0;
}

.vas-title {
  display: -webkit-box;
  margin: 0;
  overflow: hidden;
  font-size: 1rem;
  line-height: 1.3;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.vas-subtitle {
  margin: 3px 0 0;
  overflow: hidden;
  color: var(--vas-muted);
  font-size: 0.88rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vas-group {
  padding: 6px 0;
}

.vas-item {
  display: flex;
  align-items: center;
  gap: 14px;
  width: 100%;
  min-height: 52px;
  padding: 0 20px;
  border: 0;
  background: transparent;
  color: var(--vas-text);
  font: inherit;
  font-size: 1.05rem;
  text-align: left;
}

.vas-item:active {
  background: var(--vas-press);
}

.vas-item i {
  width: 22px;
  color: var(--color-brand-primary);
  font-size: 1.3rem;
  text-align: center;
}

.vas-enter-active,
.vas-leave-active {
  transition: opacity 0.2s ease;
}

.vas-enter-active .vas-sheet,
.vas-leave-active .vas-sheet {
  transition: transform 0.24s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.vas-enter-from,
.vas-leave-to {
  opacity: 0;
}

.vas-enter-from .vas-sheet,
.vas-leave-to .vas-sheet {
  transform: translateY(100%);
}
</style>
