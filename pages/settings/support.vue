<template>
  <MobileSettingsNav title="Support the Project" back-to="/settings" aria-label="Settings navigation" />
  <main v-if="supportEnabled" class="support-page">
    <header class="support-hero">
      <i class="ri-heart-3-fill" aria-hidden="true"></i>
      <h1>Support Pages</h1>
      <p class="hero-sub">
        Pages is free and always will be. If it has a place in your reading life, a gift of any size
        helps keep it growing.
      </p>
    </header>

    <section v-if="config.paystackUrl">
      <h2 class="group-title">Card or M-Pesa</h2>
      <div class="group list">
        <button type="button" class="list-row link" @click="openPaystack">
          <span class="row-main">
            <i class="ri-bank-card-line" aria-hidden="true"></i>
            <span class="row-text">
              <span>Give with card or M-Pesa</span>
              <span class="row-note">Secure checkout by Paystack</span>
            </span>
          </span>
          <i class="ri-external-link-line chevron" aria-hidden="true"></i>
        </button>
      </div>
    </section>

    <section v-if="config.mpesaNumber">
      <h2 class="group-title">Send directly by M-Pesa</h2>
      <div class="group list">
        <div class="list-row">
          <span class="row-main">
            <i class="ri-smartphone-line" aria-hidden="true"></i>
            <span class="row-text">
              <span class="mpesa-number">{{ config.mpesaNumber }}</span>
              <span v-if="config.mpesaName" class="row-note">{{ config.mpesaName }}</span>
            </span>
          </span>
          <button type="button" class="copy-btn" @click="copyNumber">
            <i :class="copied ? 'ri-check-line' : 'ri-file-copy-line'" aria-hidden="true"></i>
            {{ copied ? 'Copied' : 'Copy' }}
          </button>
        </div>
      </div>
      <p class="group-foot">M-Pesa → Send Money, enter the number, then check the name before you confirm.</p>
    </section>

    <section v-if="!available">
      <div class="group prose">
        <p>Ways to give are on their way. Thank you for thinking of it.</p>
      </div>
    </section>

    <p class="closing">Thank you for reading with Pages.</p>
  </main>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import MobileSettingsNav from '~/components/mobile/MobileSettingsNav.vue'
import { isNativeCapacitorPlatform } from '~/composables/useNativePlatform'
import { useToast } from '~/composables/useToast'
import { useSupportAvailability } from '~/composables/useSupportAvailability'
import { SUPPORT_CONFIG, supportOptionsAvailable } from '~/utils/supportConfig'

const config = SUPPORT_CONFIG
const available = computed(() => supportOptionsAvailable(config))
const { addToast } = useToast()
const router = useRouter()
const { supportEnabled, refreshSupportAvailability } = useSupportAvailability()

// Only reachable once Paystack has approved the business (support.json).
onMounted(async () => {
  const enabled = await refreshSupportAvailability({ force: !supportEnabled.value })
  if (!enabled) router.replace('/settings')
})
const copied = ref(false)
let copiedTimer = null

// In the app the link is handed to Android (browser); on the web, a new tab.
const openPaystack = () => {
  if (!config.paystackUrl) return
  if (isNativeCapacitorPlatform()) window.location.href = config.paystackUrl
  else window.open(config.paystackUrl, '_blank', 'noopener')
}

const copyNumber = async () => {
  try {
    await navigator.clipboard.writeText(config.mpesaNumber.replace(/\s+/g, ''))
    copied.value = true
    clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => { copied.value = false }, 2000)
  } catch {
    addToast('The number could not be copied.', 'error')
  }
}
</script>

<style scoped>
.support-page {
  display: grid;
  align-content: start;
  gap: var(--settings-section-gap);
  width: 100%;
  max-width: 560px;
  min-height: calc(100vh - 70px);
  margin: 0 auto;
  padding: 8px var(--settings-gutter) 40px;
  color: var(--color-text-primary);
  background: var(--color-settings-background);
}

.support-hero { display: grid; justify-items: center; gap: 6px; padding-top: 12px; text-align: center; }
.support-hero > i { color: #ff375f; font-size: 44px; line-height: 1; margin-bottom: 6px; }
.support-hero h1 { margin: 0; font-size: 28px; font-weight: 400 !important; letter-spacing: -0.02em; }
.hero-sub { max-width: 380px; margin: 0; color: var(--color-text-muted); font-size: 15px; line-height: 1.5; }

.group-title {
  margin: 0 0 var(--settings-header-gap) var(--settings-row-inset);
  color: var(--color-text-muted);
  font-size: var(--settings-header-size);
  letter-spacing: 0.02em;
  text-transform: uppercase;
}
.group { border-radius: var(--settings-radius); background: var(--color-settings-group); }
.group-foot { margin: 8px var(--settings-row-inset) 0; color: var(--color-text-muted); font-size: 13px; line-height: 1.45; }

.list { padding: 0 var(--settings-row-inset); }
.list-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  min-height: 60px;
  padding: 12px 0;
  border: 0;
  color: var(--color-text-primary);
  background: none;
  font: inherit;
  font-size: var(--settings-label-size);
  text-align: left;
}
.list-row.link { cursor: pointer; }
.row-main { display: flex; align-items: center; gap: 14px; min-width: 0; }
/* Apple system blue, whatever the app accent. */
.row-main > i { color: #007aff; font-size: 22px; }
:global([data-theme="dark"] .support-page .row-main > i) { color: #0a84ff; }
.row-text { display: grid; gap: 2px; min-width: 0; }
.row-note { color: var(--color-text-muted); font-size: 13px; }
.mpesa-number { font-variant-numeric: tabular-nums; letter-spacing: 0.02em; }
.chevron { color: var(--color-text-muted); font-size: 18px; }

.copy-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: none;
  padding: 7px 14px;
  border: 0;
  border-radius: 999px;
  color: var(--color-text-primary);
  background: var(--color-border-subtle);
  font: inherit;
  font-size: 14px;
  cursor: pointer;
}

.prose { padding: 16px var(--settings-row-inset); }
.prose p { margin: 0; color: var(--color-text-secondary); font-size: 16px; line-height: 1.55; }

.closing { margin: 0; color: var(--color-text-muted); font-size: 13px; text-align: center; }
</style>
