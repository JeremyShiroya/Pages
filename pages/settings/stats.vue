<template>
  <main class="stats-page">
    <MobileSettingsNav title="App stats" back-to="/settings" aria-label="Settings navigation" />

    <div class="stats-body">
      <div v-if="loading && !stats" class="stats-state">
        <i class="ri-loader-4-line spinner" aria-hidden="true"></i>
        <span>Loading app stats…</span>
      </div>

      <div v-else-if="error && !stats" class="stats-state">
        <i :class="navigatorOffline ? 'ri-wifi-off-line' : 'ri-lock-line'" aria-hidden="true"></i>
        <span>{{ error }}</span>
        <button type="button" class="stats-retry" @click="load">Try again</button>
      </div>

      <template v-else-if="stats">
        <!-- The headline: devices that opened Pages in the last 30 days. -->
        <section class="stats-hero" aria-label="Active devices, last 30 days">
          <span class="hero-number">{{ format(windows.last_30_days?.devices) }}</span>
          <span class="hero-label">active devices in the last 30 days</span>
        </section>

        <section v-for="group in groups" :key="group.id" :aria-labelledby="`stats-${group.id}`">
          <h2 :id="`stats-${group.id}`" class="stats-title">{{ group.title }}</h2>
          <div class="stats-card">
            <div v-for="row in group.rows" :key="row.label" class="stats-row">
              <span class="stats-label">{{ row.label }}</span>
              <span class="stats-value">{{ format(row.value) }}</span>
            </div>
          </div>
        </section>

        <p class="stats-note">
          A device is an install of Pages that was opened on a given day, signed in or not. Users are people signed in
          with Google. Counting started {{ trackingSince }}, so earlier days are not included. Builds running on a
          computer for development are not counted.
        </p>
        <p class="stats-updated">
          Updated {{ updatedAt }}
          <button type="button" class="stats-refresh" :disabled="loading" @click="load">
            <i :class="loading ? 'ri-loader-4-line spinner' : 'ri-refresh-line'" aria-hidden="true"></i>
            Refresh
          </button>
        </p>
      </template>
    </div>
  </main>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import MobileSettingsNav from '~/components/mobile/MobileSettingsNav.vue'
import { usePagesSettings } from '~/composables/usePagesSettings'
import { fetchAppStats, recordAppActivity } from '~/composables/useAppActivity'

const { settings } = usePagesSettings()
const router = useRouter()
const stats = ref(null)
const loading = ref(false)
const error = ref('')
const navigatorOffline = ref(false)

const windows = computed(() => stats.value?.windows || {})
const monthName = computed(() => new Date().toLocaleDateString(undefined, { month: 'long' }))

const groups = computed(() => [
  {
    id: 'devices',
    title: 'Active devices',
    rows: [
      { label: 'Last 30 days', value: windows.value.last_30_days?.devices },
      { label: 'Last 2 weeks', value: windows.value.last_14_days?.devices },
      { label: 'Last week', value: windows.value.last_7_days?.devices },
      { label: 'Last 3 days', value: windows.value.last_3_days?.devices },
      { label: `This month (${monthName.value})`, value: windows.value.this_month?.devices },
      { label: 'All time', value: stats.value?.devices_all_time },
    ],
  },
  {
    id: 'users',
    title: 'Active users (signed in)',
    rows: [
      { label: 'Last 30 days', value: windows.value.last_30_days?.users },
      { label: 'Last 2 weeks', value: windows.value.last_14_days?.users },
      { label: 'Last week', value: windows.value.last_7_days?.users },
      { label: 'Last 3 days', value: windows.value.last_3_days?.users },
      { label: `This month (${monthName.value})`, value: windows.value.this_month?.users },
      { label: 'Accounts created', value: stats.value?.accounts },
    ],
  },
])

const format = (value) => (Number.isFinite(Number(value)) ? Number(value).toLocaleString() : '—')
const trackingSince = computed(() => {
  const since = stats.value?.tracking_since
  return since
    ? new Date(`${since}T00:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
    : 'today'
})
const updatedAt = computed(() => (
  stats.value?.generated_at
    ? new Date(stats.value.generated_at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
    : ''
))

const load = async () => {
  loading.value = true
  error.value = ''
  try {
    // This device's own check-in first, so the numbers include it.
    await recordAppActivity({ appVersion: String(useRuntimeConfig().public.appVersion || '') })
    stats.value = await fetchAppStats()
  } catch (err) {
    navigatorOffline.value = navigator.onLine === false
    error.value = navigatorOffline.value
      ? 'You are offline. Connect to the internet to load app stats.'
      : (err?.message || 'Could not load app stats.')
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  if (!settings.value.developerMode) {
    router.replace('/settings')
    return
  }
  load()
})
</script>

<style scoped>
.stats-page {
  width: 100%;
  min-width: 0;
  min-height: 100vh;
  background: var(--color-settings-background);
  color: var(--color-text-primary);
  font-family: var(--mobile-font-family);
}

.stats-body {
  display: grid;
  gap: var(--settings-section-gap, 28px);
  max-width: 600px;
  margin: 0 auto;
  padding: 14px var(--settings-gutter, 16px) calc(var(--mobile-bottom-nav-height, 72px) + env(safe-area-inset-bottom));
}

.stats-hero {
  display: grid;
  justify-items: center;
  gap: 4px;
  padding: 26px 16px 22px;
  border-radius: var(--settings-radius, 14px);
  background: var(--color-settings-group);
  text-align: center;
}

.hero-number {
  font-size: 3rem;
  line-height: 1;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
}

.hero-label {
  color: var(--color-text-muted);
  font-size: var(--settings-caption-size, 13px);
}

.stats-title {
  margin: 0 0 var(--settings-header-gap, 8px) var(--settings-row-inset, 16px);
  color: var(--color-text-muted);
  font-size: var(--settings-header-size, 13px);
  font-weight: 400;
  letter-spacing: 0.02em;
  text-transform: uppercase;
}

.stats-card {
  overflow: hidden;
  border-radius: var(--settings-radius, 14px);
  background: var(--color-settings-group);
}

.stats-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 50px;
  padding: 0 var(--settings-row-inset, 16px);
}

.stats-row + .stats-row {
  border-top: 1px solid var(--mobile-divider-color, rgba(128, 128, 128, 0.2));
}

.stats-label {
  font-size: var(--settings-label-size, 16px);
}

.stats-value {
  color: var(--color-text-secondary);
  font-size: var(--settings-label-size, 16px);
  font-variant-numeric: tabular-nums;
}

.stats-note,
.stats-updated {
  margin: 0 var(--settings-row-inset, 16px);
  color: var(--color-text-muted);
  font-size: var(--settings-caption-size, 13px);
  line-height: 1.45;
}

.stats-updated {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: -16px;
}

.stats-refresh,
.stats-retry {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  border: 0;
  border-radius: 999px;
  background: var(--color-settings-group);
  color: var(--color-text-primary);
  cursor: pointer;
  font: inherit;
  font-size: 14px;
}

.stats-state {
  display: grid;
  justify-items: center;
  gap: 12px;
  padding: 60px 16px;
  color: var(--color-text-muted);
  text-align: center;
}

.stats-state > i {
  font-size: 2rem;
}

.spinner {
  animation: stats-spin 0.85s linear infinite;
}

@keyframes stats-spin {
  to { transform: rotate(360deg); }
}
</style>
