<template>
  <nav class="nav" :aria-label="ariaLabel">
    <div class="left" role="button" tabindex="0" aria-label="Go back" @click="goBack" @keydown.enter="goBack">
      <i class="ri-arrow-left-line"></i>
    </div>

    <div class="center">
      <h3 v-if="showTitle" :title="pageTitle">{{ compactPageTitle }}</h3>
    </div>

    <!-- Page-level actions belong opposite the back button, not crammed next to
         the title where they push it off centre. Falls back to an invisible
         mirror of the arrow so the title stays optically centred. -->
    <div class="right" :class="{ 'has-actions': !!$slots.actions }">
      <slot name="actions">
        <i class="ri-arrow-left-line" aria-hidden="true"></i>
      </slot>
    </div>
  </nav>
</template>

<script setup>
const props = defineProps({
  title: {
    type: String,
    default: '',
  },
  backTo: {
    type: String,
    default: '/settings',
  },
  ariaLabel: {
    type: String,
    default: 'Page navigation',
  },
  // Detail pages name the item in their own hero, so the bar carries only the
  // back button. An empty `title` cannot express this: it falls through to the
  // route-derived fallback, which on /book/<id> is the id itself.
  showTitle: {
    type: Boolean,
    default: true,
  },
})

const route = useRoute()
const router = useRouter()

const pageTitle = computed(() => {
  if (props.title) return props.title

  const titles = {
    '/settings': 'Settings',
    '/settings/preferences': 'Preferences',
    '/settings/preferences/bottom-navigation': 'Bottom navigation',
    '/settings/storage': 'Storage',
    '/settings/convert': 'Convert to EPUB',
    '/settings/about': 'About',
    '/settings/privacy': 'Privacy Policy',
  }

  if (titles[route.path]) return titles[route.path]

  const fallback = route.path.split('/').filter(Boolean).pop() || 'settings'
  return fallback.charAt(0).toUpperCase() + fallback.slice(1)
})

const formatLongTitle = (value) => {
  const normalized = String(value || '').replace(/\s+/g, ' ').trim()
  if (normalized.length <= 42) return normalized
  return `${normalized.slice(0, 39).trimEnd()}...`
}

const compactPageTitle = computed(() => formatLongTitle(pageTitle.value))

const goBack = () => {
  if (window.history.length > 1) {
    router.back()
    return
  }

  router.push(props.backTo)
}

</script>

<style scoped>
.nav {
  display: none;
}

@media (width <= 768px),
  (orientation: portrait) and (min-width: 769px) and (max-width: 1024px) {
  .nav {
    /* Detail pages run their blurred cover art up behind this bar, so it has to
       stack above that backdrop to stay readable. */
    position: relative;
    z-index: 2;
    display: grid;
    grid-template-columns: 44px minmax(0, 1fr) auto;
    align-items: center;
    padding: 4px var(--settings-gutter, 16px) 0;
    min-height: 66px;
    color: var(--color-text-primary);
    font-family: var(--mobile-font-family);
  }

  /* A round, filled back button, like the system settings pattern. */
  .left {
    display: grid;
    place-items: center;
    width: 38px;
    height: 38px;
    border-radius: 50%;
    background: var(--settings-back-surface, transparent);
    font-size: 21px;
    line-height: 1;
    cursor: pointer;
    transition: transform 0.12s ease, background-color 0.15s ease;
    -webkit-tap-highlight-color: transparent;
  }

  .left:active {
    transform: scale(0.94);
  }

  .left:focus-visible {
    outline: 2px solid var(--color-brand-primary);
    outline-offset: 4px;
  }

  .center {
    min-width: 0;
    text-align: center;
  }

  h3 {
    overflow: hidden;
    margin: 0;
    max-width: 100%;
    font-size: 18px;
    font-weight: 400;
    letter-spacing: -0.01em;
    line-height: 1.2;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .right {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
    min-width: 44px;
    height: 44px;
    opacity: 0;
    font-size: 20px;
    line-height: 1;
  }

  .right.has-actions {
    opacity: 1;
  }
}
</style>
