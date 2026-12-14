<template>
  <main class="settings-detail-page">
    <ConvertToEpubMobile />
  </main>
</template>

<script setup>
import ConvertToEpubMobile from '~/components/mobile/ConvertToEpubMobile.vue'
</script>

<style scoped>
.settings-detail-page {
  width: 100%;
  min-height: 100vh;
  min-width: 0;
  background: var(--color-settings-background);
}
</style>
