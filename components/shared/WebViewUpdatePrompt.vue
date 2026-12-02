<template>
  <Teleport to="body">
    <div v-if="visible" class="wvu-layer" role="presentation" @click.self="dismiss">
      <section class="wvu-sheet" role="dialog" aria-modal="true" aria-labelledby="wvu-title">
        <h2 id="wvu-title" class="wvu-title">Update Android System WebView</h2>
        <p class="wvu-text">
          Pages is drawn by Android System WebView, and the one on this phone is out of date
          (version {{ major }}). Some colours and layouts can't show properly until it's updated.
          It's free on Google Play and takes a minute.
        </p>
        <div class="wvu-actions">
          <button type="button" class="wvu-btn solid" @click="update">Update on Google Play</button>
          <button type="button" class="wvu-btn ghost" @click="dismiss">Not now</button>
        </div>
      </section>
    </div>
  </Teleport>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { isNativeCapacitorPlatform } from '~/composables/useNativePlatform'
import { WEBVIEW_PLAY_STORE_URL, chromiumMajor, webviewIsOutdated } from '~/utils/webviewVersion'

// Shown on the phone app only, when its WebView is too old to render Pages as
// designed (see utils/webviewVersion.js). "Not now" waits a week. Styles here
// avoid the very features an old WebView lacks, so the prompt itself renders.
const SNOOZE_KEY = 'bookish:webview-update-snoozed'
const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000

const visible = ref(false)
const major = ref(null)

onMounted(() => {
  if (!isNativeCapacitorPlatform()) return
  const ua = globalThis.navigator?.userAgent || ''
  if (!webviewIsOutdated(ua)) return
  let snoozedAt = 0
  try { snoozedAt = Number(localStorage.getItem(SNOOZE_KEY)) || 0 } catch {}
  if (Date.now() - snoozedAt < SNOOZE_MS) return
  major.value = chromiumMajor(ua)
  setTimeout(() => { visible.value = true }, 1500)
})

function dismiss() {
  visible.value = false
  try { localStorage.setItem(SNOOZE_KEY, String(Date.now())) } catch {}
}

function update() {
  visible.value = false
  // Android hands play.google.com links to the Play Store app.
  window.location.href = WEBVIEW_PLAY_STORE_URL
}
</script>

<style scoped>
.wvu-layer {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 3000;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  background: rgba(10, 6, 18, 0.45);
}
.wvu-sheet {
  width: 100%;
  max-width: 520px;
  padding: 26px 22px calc(22px + env(safe-area-inset-bottom));
  border-radius: 28px 28px 0 0;
  background: #ffffff;
  background: var(--color-surface-primary, #ffffff);
  color: #111111;
  color: var(--color-text-primary, #111111);
  text-align: center;
}
.wvu-title { margin: 0 0 10px; font-size: 20px; font-weight: 600; line-height: 1.25; }
.wvu-text { margin: 0; font-size: 15px; line-height: 1.5; opacity: 0.75; }
.wvu-actions { display: flex; flex-direction: column; margin-top: 22px; }
.wvu-btn {
  min-height: 52px;
  margin-top: 8px;
  border: 0;
  border-radius: 999px;
  font: inherit;
  font-size: 16px;
  font-weight: 500;
}
.wvu-btn.solid { background: #8a2be2; background: var(--color-brand-primary, #8a2be2); color: #ffffff; }
.wvu-btn.ghost { background: transparent; color: inherit; }
</style>
