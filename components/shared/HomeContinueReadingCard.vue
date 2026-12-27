<template>
  <button class="continue-card" type="button" @click="$emit('open', book)">
    <span class="continue-card-bg-container">
      <img
        v-if="book.cover"
        class="continue-bg"
        :src="book.cover"
        alt=""
        aria-hidden="true"
        @error="onCoverError($event, book.title)"
      />
      <span v-else class="continue-bg continue-bg-fallback"></span>
      <span class="continue-overlay"></span>
    </span>
    <span class="continue-cover-wrap">
      <img
        v-if="book.cover"
        class="continue-cover"
        :src="book.cover"
        :alt="book.title"
        @error="onCoverError($event, book.title)"
      />
      <span v-else class="continue-cover fallback-cover">{{ bookInitial }}</span>
    </span>
    <span class="continue-info">
      <span class="continue-title">{{ book.title }}</span>
      <span class="continue-author">
        {{ book.author || 'Unknown author' }}<span v-if="book.publishYear"> &bull; {{ book.publishYear }}</span>
      </span>
      <span class="continue-series" :class="{ standalone: !book.series }">{{ seriesDisplayLabel(book) }}</span>
      <span class="continue-meta"><BookProgressDisplay :progress="book.progress" compact /></span>
    </span>
    <span
      class="continue-play"
      :class="{ playing: isPlaying }"
      :title="isPlaying ? 'Pause' : 'Listen'"
      role="button"
      tabindex="0"
      :aria-label="isPlaying ? 'Pause' : 'Listen'"
      @click.stop="$emit('play', book)"
      @keydown.enter.stop="$emit('play', book)"
    >
      <i :class="isPlaying ? 'ri-pause-fill' : 'ri-play-fill'"></i>
    </span>
  </button>
</template>

<script setup>
import { seriesDisplayLabel } from '~/utils/bookSeriesState'
import { computed } from "vue";
import { onCoverError } from "~/composables/useCoverFallback";
import BookProgressDisplay from "./BookProgressDisplay.vue";

const props = defineProps({
  book: {
    type: Object,
    required: true,
  },
  isPlaying: {
    type: Boolean,
    default: false,
  },
});

defineEmits(["open", "play"]);

const bookInitial = computed(() => props.book.title?.trim()?.charAt(0)?.toUpperCase() || "?");
</script>

<style scoped>
.continue-card {
  position: relative;
  display: flex;
  align-items: center;
  width: 100%;
  min-width: 0;
  height: 130px;
  margin-top: 0;
  padding: 0;
  overflow: hidden;
  border: 0;
  border-radius: var(--mobile-card-radius);
  background: transparent;
  /* Text sits on the cover image: always white, whatever the accent. */
  color: #fff;
  text-align: left;
  cursor: pointer;
  box-shadow: none;
  z-index: 1;
}

.continue-card-bg-container {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  border-radius: var(--mobile-card-radius);
  z-index: -1;
}

/* Blurred cover-image background — the SAME technique as SeriesCollageCard's
   `.card-bg` (the reference implementation): an <img> covering the card, blurred
   and scaled, under `--gradient-image-card-overlay`. This card used to blur a
   hardcoded grey/mauve gradient instead of the actual cover, so it could never
   match the series card. */
.continue-bg,
.continue-overlay {
  position: absolute;
}

.continue-bg {
  display: block;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  filter: blur(25px) saturate(150%);
  transform: scale(1.35);
}

.continue-bg-fallback {
  background: linear-gradient(100deg, #5b5965 0%, #7e475f 54%, #8a8990 100%);
}

.continue-overlay {
  inset: 0;
  background: var(--gradient-image-card-overlay);
}

.continue-cover-wrap {
  position: absolute;
  top: 10px;
  left: 16px;
  z-index: 1;
  width: 72px;
  height: 110px;
  overflow: hidden;
  border-radius: 8px;
  box-shadow: none;
}

.continue-cover {
  display: flex;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.fallback-cover {
  align-items: center;
  justify-content: center;
  background: var(--color-brand-primary);
  color: var(--color-text-on-brand);
  font-size: 1.4rem;
}

.continue-info {
  --color-book-complete: var(--color-book-progress);
  position: relative;
  z-index: 1;
  display: flex;
  flex: 1;
  flex-direction: column;
  justify-content: center;
  min-width: 0;
  margin-left: 108px;
  padding-right: 88px;
}

.continue-title,
.continue-author,
.continue-series,
.continue-meta {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.continue-title {
  display: -webkit-box;
  margin: 0 0 0.25rem;
  overflow: hidden;
  color: #fff;
  font-size: var(--mobile-body-size);
  line-height: 1.3;
  text-shadow: var(--shadow-text-on-image);
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  white-space: normal;
}

.continue-author,
.continue-series {
  color: var(--color-text-on-image-secondary);
  font-size: var(--mobile-subtext-size);
  line-height: 1.2;
}

.continue-series {
  margin-top: 0.15rem;
  font-size: var(--mobile-caption-size);
}

.continue-series.standalone {
  opacity: 0.8;
}

.continue-meta {
  margin-top: 0.45rem;
  color: var(--color-text-on-image-secondary);
  font-size: var(--mobile-subtext-size);
  font-weight: 400;
}
.continue-play {
  position: absolute;
  top: 50%;
  right: 16px;
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  width: var(--mobile-touch-target);
  height: var(--mobile-touch-target);
  padding: 0;
  /* No ring: a visible frosted disc carries the button on the cover wash. */
  border: 0;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.24);
  -webkit-backdrop-filter: blur(10px);
  backdrop-filter: blur(10px);
  color: #fff;
  font-size: 20px;
  transform: translateY(-50%);
  transition: all 0.3s ease;
}

.continue-card:hover .continue-play {
  background: rgba(255, 255, 255, 0.32);
  transform: translateY(-50%) scale(1.05);
}

.continue-play.playing {
  background: var(--color-play-fill);
  color: var(--color-play-ink);
}

.continue-play:active {
  transform: translateY(-50%) scale(0.92);
}

@media (max-width: 360px) {
  .continue-card {
    height: 124px;
  }

  .continue-cover-wrap {
    top: 10px;
    left: 13px;
    width: 68px;
    height: 104px;
  }

  .continue-info {
    margin-left: 94px;
    padding-right: 80px;
  }

  .continue-title {
    font-size: 1rem;
  }
}
</style>
