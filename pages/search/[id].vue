<template>
  <main class="word-search-page">
    <WordSearchMobile />
  </main>
</template>

<script setup>
// Not nested under /book/[id], for the same reason as /highlights/[id].
import WordSearchMobile from '~/components/mobile/WordSearchMobile.vue'
</script>

<style scoped>
.word-search-page {
  width: 100%;
  min-width: 0;
}
</style>
