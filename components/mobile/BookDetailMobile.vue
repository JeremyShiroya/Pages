<template>
  <!-- As on the series page: the status bar stays transparent so the hero's
       soft cover bleed runs up under it, and its icons follow the theme. -->
  <div
    class="book-detail-page"
    :class="{ 'own-accent': !!detailAccent, 'paint-pending': paintPending }"
    :style="accentVars"
    data-system-bar-color="transparent"
    :data-system-bar-icons="isDark ? 'light' : 'dark'"
  >
    <!-- No title: the hero below names the book. -->
    <MobileSettingsNav :show-title="false" :back-to="backTo" aria-label="Book navigation" class="detail-nav">
      <template v-if="book && !isSuggestion" #actions>
        <div class="detail-more-wrap">
          <button
            type="button"
            class="detail-more-button"
            aria-label="Book options"
            aria-haspopup="dialog"
            :aria-expanded="detailMenuOpen"
            @click="detailMenuOpen = true"
          >
            <i class="ri-more-fill"></i>
          </button>
        </div>
        <!-- The options open as a bottom action sheet rather than a dropdown. -->
        <BookActionSheet
          :open="detailMenuOpen"
          :book="book"
          :cover-url="coverUrl"
          :in-playlist="playlistCount > 0"
          accent-option
          @close="detailMenuOpen = false"
          @action="runDetailAction"
          @cover-error="handleCoverError"
        />
        <VideoActionSheet :video="videoSheet" @close="videoSheet = null" @share="shareVideo" />
      </template>
    </MobileSettingsNav>

    <AdaptiveModeIntroModal :open="showAdaptiveIntro" :cover-url="coverUrl" :paint="introPaint" />

    <div v-if="loading && !book" class="state-panel">
      <i class="ri-loader-4-line spinner"></i>
    </div>

    <div v-else-if="!book" class="state-panel">
      <i class="ri-book-2-line"></i>
      <p>Book not found</p>
    </div>

    <section v-else class="detail-shell">
      <!-- The series page's hero: a soft blurred bleed of the cover behind the
           top of the page (and the status bar), fading into the page colour,
           with the cover itself on top — no border. -->
      <header class="detail-hero">
        <div class="hero-backdrop" aria-hidden="true">
          <img :src="coverUrl" alt="" />
        </div>

        <div class="hero-cover" :class="{ unavailable: isSuggestion }">
          <img :src="coverUrl" :alt="book.title" @error="handleCoverError" />
        </div>

        <div class="hero-copy">
          <p v-if="seriesEyebrow" class="hero-eyebrow">{{ seriesEyebrow }}</p>
          <h1 class="hero-title">{{ book.title }}</h1>
          <!-- Author, year and rating on one line; when that line would
               not fit, the author keeps the first line and the rest drop to a
               second, so no separator ever starts a line. -->
          <p ref="metaRef" class="hero-meta" :class="{ stacked: metaStacked }">
            <span class="meta-author">{{ book.author || "Unknown author" }}</span>
            <span v-if="metaDetails.length" class="meta-details">
              <span v-for="detail in metaDetails" :key="detail.key" class="meta-item">
                <i v-if="detail.key === 'rating'" class="ri-star-fill" aria-hidden="true"></i>{{ detail.text }}
              </span>
            </span>
          </p>
          <div v-if="isSuggestion" class="not-owned-chip">
            <i class="ri-file-unknow-line" aria-hidden="true"></i>
            <span>Not in your library</span>
          </div>
        </div>
      </header>

      <div v-if="isSuggestion" class="detail-actions suggestion-actions">
        <button type="button" class="read-btn" @click="router.push(suggestionPath(suggestionSeries, suggestionInstallment, '/edit'))">
          <i class="ri-edit-2-line"></i>
          Edit Details
        </button>
      </div>

      <div v-else class="detail-actions">
        <button type="button" class="read-btn" :style="readButtonStyle" @click="openReader">
          <i class="ri-book-open-line"></i>
          <span class="read-label">{{ readLabel }}</span>
          <!-- Adaptive Mode, on a started book: the same label again in the button's
               full colour, cut off at how far the book has been read. -->
          <span v-if="readFill" class="read-fill" :style="readFill" aria-hidden="true">
            <i class="ri-book-open-line"></i>
            <span class="read-label">{{ readLabel }}</span>
          </span>
        </button>
        <!-- "Continue Reading · 18%" needs the room, so Listen shrinks to a
             round icon button while a book is in progress. -->
        <button
          type="button"
          class="listen-btn"
          :class="{ 'icon-only': compactListen, tinted: adaptive }"
          :style="listenButtonStyle"
          :aria-label="listenLabel"
          @click="handleListen"
        >
          <i :class="isListening ? 'ri-pause-fill' : 'ri-headphone-line'"></i>
          <span v-if="!compactListen">{{ listenLabel }}</span>
        </button>
      </div>

      <div v-if="!minimalActions && !isSuggestion" class="quick-actions">
        <button
          type="button"
          class="icon-action"
          :class="{ active: book.isFavourite }"
          title="Favourite"
          @click="toggleFavourite(book.id)"
        >
          <i :class="[book.isFavourite ? 'ri-heart-fill favourite-heart-icon' : 'ri-heart-line']"></i>
        </button>
        <button
          type="button"
          class="icon-action"
          :class="{ 'in-playlist': playlistCount > 0 }"
          :title="playlistCount > 0
            ? `In ${playlistCount} playlist${playlistCount === 1 ? '' : 's'}`
            : 'Add to playlist'"
          @click="showPlaylistModal = true"
        >
          <i :class="playlistCount > 0 ? 'ri-play-list-2-fill' : 'ri-play-list-2-line'"></i>
        </button>
        <button type="button" class="icon-action" title="Edit" @click="router.push(bookEditLocation(book.id, route.fullPath))">
          <i class="ri-edit-line"></i>
        </button>
        <button type="button" class="icon-action" title="View Analytics" aria-label="View Analytics" @click="router.push(`/analytics/${book.id}`)">
          <i class="ri-bar-chart-line"></i>
        </button>
        <button type="button" class="icon-action" title="Hide" @click="handleHide">
          <i class="ri-eye-off-line"></i>
        </button>
        <button type="button" class="icon-action" title="Share" @click="handleShare">
          <i class="ri-share-line"></i>
        </button>
        <button type="button" class="icon-action danger" title="Delete" @click="showDeleteModal = true">
          <i class="ri-delete-bin-line"></i>
        </button>
      </div>

      <!-- Highlights and notes open from the book's More sheet
           (BookActionSheet), which shows them only when the book has some. -->

      <!-- Three lines, then MORE opens the whole synopsis in a modal. -->
      <section class="synopsis-section" aria-label="Synopsis">
        <div v-if="book.blurb" class="synopsis-wrap">
          <p
            ref="synopsisRef"
            class="synopsis-text"
            :class="{ tappable: synopsisOverflows }"
            @click="synopsisOverflows && (showSynopsis = true)"
          >{{ book.blurb }}</p>
          <button v-if="synopsisOverflows" type="button" class="synopsis-more" @click="showSynopsis = true">MORE</button>
        </div>
        <p v-else-if="suggestionLoading" class="synopsis-text synopsis-loading"><i class="ri-loader-4-line spinner"></i> Looking up the synopsis…</p>
        <p v-else class="synopsis-text synopsis-empty">No description available for this book.</p>
      </section>

      <!-- Chapters: a swipeable row that opens on the chapter being read, with
           a ring in each card's corner: filling on the current chapter, a solid
           disc with a check on finished ones. -->
      <section v-if="chapterCards.length" class="detail-section" aria-labelledby="chapters-title">
        <header class="section-head">
          <h2 id="chapters-title">Chapters</h2>
          <span class="section-count">{{ chapterCards.length }}</span>
        </header>
        <div ref="chapterRailRef" class="rail chapter-rail">
          <button
            v-for="chapter in chapterCards"
            :key="chapter.key"
            type="button"
            class="chapter-card"
            :class="{ current: chapter.current, read: chapter.read }"
            :data-here="chapter.here ? 'true' : undefined"
            :aria-label="chapter.ariaLabel"
            @click="openChapter(chapter)"
          >
            <span class="chapter-layer">
              <span class="chapter-kicker">{{ chapter.kicker }}</span>
              <span class="chapter-name">{{ chapter.name }}</span>
              <span class="chapter-meta">{{ chapter.meta }}</span>
            </span>
            <!-- Corner ring: fills as the chapter is read, then a solid disc
                 with a check once it is finished. -->
            <span v-if="chapter.read" class="chapter-ring done" aria-hidden="true">
              <svg viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7" /></svg>
            </span>
            <svg v-else-if="chapter.current && chapter.fill" class="chapter-ring" viewBox="0 0 26 26" aria-hidden="true">
              <circle class="ring-track" cx="13" cy="13" r="10.5" />
              <circle class="ring-value" cx="13" cy="13" r="10.5" pathLength="100" :stroke-dasharray="`${chapter.fill} 100`" />
            </svg>
          </button>
        </div>
      </section>

      <!-- In a series: the other books in it, including installments the
           library is missing. Standalone: other books by the same author.
           Books not in the library are dimmed and say so, as on the series
           page. -->
      <section v-if="relatedItems.length" class="detail-section" aria-labelledby="related-title">
        <header class="section-head">
          <button v-if="relatedLink" type="button" class="section-link" @click="router.push(relatedLink)">
            <h2 id="related-title">{{ relatedTitle }}</h2>
            <i class="ri-arrow-right-s-line" aria-hidden="true"></i>
          </button>
          <h2 v-else id="related-title">{{ relatedTitle }}</h2>
        </header>
        <div class="rail related-rail">
          <component
            :is="item.to || item.missing ? 'button' : 'div'"
            v-for="item in relatedItems"
            :key="item.key"
            :type="item.to || item.missing ? 'button' : undefined"
            class="related-card"
            :class="{ unavailable: !item.owned }"
            :aria-label="item.owned ? item.title : `${item.title}, not in your library`"
            @click="openRelated(item)"
          >
            <span class="related-cover">
              <img v-if="item.cover" :src="item.cover" alt="" loading="lazy" @error="(event) => relatedCoverError(event, item)" />
              <span v-else class="related-placeholder">
                <span>{{ item.title }}</span>
              </span>
            </span>
            <span class="related-title">{{ item.title }}</span>
            <span class="related-caption">{{ item.owned ? item.caption : 'Not in your library' }}</span>
          </component>
        </div>
      </section>

      <!-- Videos about this book on YouTube: essays, breakdowns, reviews,
           recaps (composables/useBookVideos). Tapping one opens YouTube; the
           more button offers Share. Hidden when nothing relevant is found. -->
      <section v-if="bookVideos.length" class="detail-section" aria-labelledby="videos-title">
        <header class="section-head">
          <h2 id="videos-title">Videos</h2>
        </header>
        <div class="rail video-rail">
          <article v-for="video in bookVideos" :key="video.id" class="video-card">
            <button type="button" class="video-open" :aria-label="`Watch ${video.title} on YouTube`" @click="openVideo(video)">
              <img class="video-thumb" :src="video.thumbnail" alt="" loading="lazy" referrerpolicy="no-referrer" @error="videoThumbError($event, video)" />
              <span class="video-shade" aria-hidden="true"></span>
              <span class="video-copy">
                <span class="video-title">{{ video.title }}</span>
                <span class="video-meta">
                  <i class="ri-play-fill" aria-hidden="true"></i>
                  <span>{{ video.durationText }}</span>
                </span>
              </span>
            </button>
            <button type="button" class="video-more" :aria-label="`More options for ${video.title}`" @click="videoSheet = video">
              <i class="ri-more-2-fill" aria-hidden="true"></i>
            </button>
          </article>
        </div>
      </section>

      <section class="detail-section information" aria-labelledby="info-title">
        <header class="section-head">
          <h2 id="info-title">Information</h2>
        </header>
        <dl class="info-list">
          <template v-for="row in infoRows" :key="row.label">
            <dt>{{ row.label }}</dt>
            <dd>{{ row.value }}</dd>
          </template>
          <template v-if="hasRating">
            <dt>Rating</dt>
            <dd>
              <BookRatingDisplay :book="book" compact show-source class="detail-rating" />
            </dd>
          </template>
        </dl>
      </section>
    </section>

    <AddToPlaylistModal
      v-if="showPlaylistModal && book"
      :book="book"
      @close="showPlaylistModal = false"
    />

    <ConvertToEpubConfirm
      v-if="showConvertPrompt && book"
      :book="book"
      @close="showConvertPrompt = false"
      @confirm="startConversion"
    />

    <DeleteConfirmModal
      v-if="showDeleteModal && book"
      :book="book"
      @close="showDeleteModal = false"
      @confirm="handleDelete"
    />

    <SynopsisModal
      v-if="showSynopsis && book"
      :title="book.title"
      :text="book.blurb"
      @close="showSynopsis = false"
    />

    <ShareCardSheet
      v-if="book && !isSuggestion"
      :open="showShareCard"
      :book="book"
      :cards="BOOK_CARDS"
      @close="showShareCard = false"
    />

    <BookAccentSheet
      v-if="book && !isSuggestion"
      :open="showAccentSheet"
      v-model:book-only="accentBookOnly"
      :value="detailAccent"
      :app-accent="settings.accentColor"
      :dark="isDark"
      @close="showAccentSheet = false"
      @select="setPageAccent"
    />
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { loadAnnotations } from "~/composables/useAnnotations";
import { useBooks } from "~/composables/useBooks";
import { primaryGenre, secondaryGenres } from "~/utils/genreIntelligence";
import { formatBookSize } from "~/utils/fileSize";
import { useBookStorage } from "~/composables/useBookStorage";
import { usePagesSettings } from "~/composables/usePagesSettings";
import { useToast } from "~/composables/useToast";
import { useShareBook } from "~/composables/useShareBook";
import { prewarmReaderContent } from "~/composables/useReaderPrewarm";
import { bookEditLocation } from "~/composables/useBookEditNavigation";
import { useTTS } from "~/composables/useTTS";
import { getBookRating } from "~/composables/useBookRating";
import { chapterPosition, chaptersForStoredContent } from "~/composables/useBookChapters";
import { accentScopeVars, isAccentId } from "~/utils/accentPalette";
import { useCoverButton } from "~/composables/useCoverButton";
import { normalizeWorkTitle, useAuthorWorks } from "~/composables/useAuthorWorks";
import AddToPlaylistModal from "~/components/shared/AddToPlaylistModal.vue";
import DeleteConfirmModal from "~/components/shared/DeleteConfirmModal.vue";
import ConvertToEpubConfirm from "~/components/shared/ConvertToEpubConfirm.vue";
import BookRatingDisplay from "~/components/shared/BookRatingDisplay.vue";
import SynopsisModal from "~/components/shared/SynopsisModal.vue";
import BookAccentSheet from "~/components/shared/BookAccentSheet.vue";
import ShareCardSheet from "~/components/shared/ShareCardSheet.vue";
import { BOOK_CARDS } from "~/utils/shareCards";
import MobileSettingsNav from "./MobileSettingsNav.vue";
import AdaptiveModeIntroModal from "./AdaptiveModeIntroModal.vue";
import BookActionSheet from "~/components/shared/BookActionSheet.vue";
import VideoActionSheet from "~/components/shared/VideoActionSheet.vue";
import { useBookVideos } from "~/composables/useBookVideos";
import { isNativeCapacitorPlatform } from "~/composables/useNativePlatform";
import {
  fetchSeriesInstallments,
  fetchSuggestionDetails,
  isAuthorGroup,
  missingSeriesInstallments,
  normalizeSeriesKey,
  suggestionCover,
  suggestionNeedsFullDetails,
  suggestionPath,
  useSeriesSuggestion,
  useSeriesSuggestions,
} from "~/composables/useSeriesSuggestions";

// Suggestion mode: the page shows a series installment the library does NOT
// own — the same layout as a library book, minus everything that needs a file
// (listen, read, progress, chapters), with "Edit Details" in their place.
const props = defineProps({
  suggestionSeries: { type: String, default: "" },
  suggestionInstallment: { type: [String, Number], default: "" },
});

const route = useRoute();
const router = useRouter();
const { books, seriesList, collections, loading, toggleFavourite, hideBook, deleteBook, updateBook } = useBooks();
const { play: playTTS, ttsBook, ttsStatus } = useTTS();
const { addToast } = useToast();

const { shareBook } = useShareBook();
const { settings, updateSettings } = usePagesSettings();

const showPlaylistModal = ref(false);
const showDeleteModal = ref(false);
const showConvertPrompt = ref(false);
// Confirmed in the prompt: straight to the conversion, already running.
const startConversion = () => {
  showConvertPrompt.value = false;
  router.push({ path: '/settings/convert', query: { book: book.value.id } });
};
const showSynopsis = ref(false);
const showAccentSheet = ref(false);
const showShareCard = ref(false);
const detailMenuOpen = ref(false);
const minimalActions = computed(() => settings.value.bookActionDisplay === 'minimal');

const handleHide = async () => {
  if (!book.value) return;
  const title = book.value.title;
  await hideBook(book.value.id);
  addToast(`"${title}" is now hidden from your library.`, 'info');
  router.push('/books');
};

const handleDelete = async () => {
  if (!book.value) return;
  const title = book.value.title;
  showDeleteModal.value = false;
  await deleteBook(book.value.id);
  addToast(`"${title}" was deleted.`, 'success');
  router.push('/books');
};

const handleShare = async () => {
  const result = await shareBook(book.value);
  if (!result.ok && !result.cancelled) addToast(result.reason, 'error');
};

const runDetailAction = async (action) => {
  detailMenuOpen.value = false;
  if (action === 'favourite') return toggleFavourite(book.value.id);
  if (action === 'playlist') {
    showPlaylistModal.value = true;
    return;
  }
  if (action === 'edit') return router.push(bookEditLocation(book.value.id, route.fullPath));
  if (action === 'analytics') return router.push(`/analytics/${book.value.id}`);
  if (action === 'search') return router.push(`/search/${encodeURIComponent(book.value.id)}`);
  if (action === 'convert') {
    showConvertPrompt.value = true;
    return;
  }
  if (action === 'accent') {
    accentBookOnly.value = true;
    showAccentSheet.value = true;
    return;
  }
  if (action === 'hide') return handleHide();
  if (action === 'share') return handleShare();
  if (action === 'share-card') {
    showShareCard.value = true;
    return;
  }
  if (action === 'delete') showDeleteModal.value = true;
};

const isSuggestion = computed(() => Boolean(props.suggestionSeries));
const { entry: suggestionEntry, book: suggestionBook } = useSeriesSuggestion(
  computed(() => props.suggestionSeries),
  computed(() => props.suggestionInstallment),
);
const suggestionLoading = ref(false);
const backTo = computed(() => (
  isSuggestion.value && !isAuthorGroup(props.suggestionSeries) ? `/serie/${encodeURIComponent(props.suggestionSeries)}` : "/books"
));

const book = computed(() => (
  isSuggestion.value
    ? suggestionBook.value
    : books.value.find((b) => String(b.id) === String(route.params.id))
));

// ── Videos ───────────────────────────────────────────────────────────────
// YouTube essays, breakdowns and reviews of this book (missing books too).
const { videos: bookVideos } = useBookVideos(computed(() => (
  book.value?.title ? { title: book.value.title, author: book.value.author || "" } : null
)));
const videoSheet = ref(null);

// Older or low-resolution videos have no HD frame: fall back to the 16:9 one
// every video has (never hqdefault, which is letterboxed).
const videoThumbError = (event, video) => {
  const fallback = `https://i.ytimg.com/vi/${video.id}/mqdefault.jpg`;
  if (event.target.src !== fallback) event.target.src = fallback;
};

// In the app, leaving for youtube.com is handed to Android, which opens the
// YouTube app (or the browser); on the web it opens a new tab.
const openVideo = (video) => {
  if (!video?.url) return;
  if (isNativeCapacitorPlatform()) window.location.href = video.url;
  else window.open(video.url, "_blank", "noopener");
};

const shareVideo = async (video) => {
  videoSheet.value = null;
  if (!video?.url) return;
  const text = [video.title, video.url].join("\n");
  try {
    if (isNativeCapacitorPlatform()) {
      const { Capacitor } = await import("@capacitor/core");
      const plugin = Capacitor.Plugins?.ApkInstaller;
      if (plugin?.shareText) {
        await plugin.shareText({ text, subject: video.title, title: "Share video" });
        return;
      }
    }
    if (navigator.share) {
      await navigator.share({ title: video.title, url: video.url });
      return;
    }
    await navigator.clipboard?.writeText(video.url);
    addToast("Video link copied.", "success");
  } catch (error) {
    if (error?.name !== "AbortError") addToast("The video could not be shared.", "error");
  }
};

// ── The book pages' accent ───────────────────────────────────────────────
// A book page follows the APP's accent, unless that book was given a colour
// of its own (book.detailAccent) in "Change Accent Colour". Those stay put
// when the app's accent changes; every other book moves with it.
//
// Root cause of 1.4.0's "every book stuck in Pastel Blue": books also read
// Settings `bookDetailAccent`, the one-colour-for-every-book-page choice of
// 1.3.15–1.3.19. Once picked, it pinned every page and outlived any change
// of the app's accent. It is no longer read; "This Book Only" off now writes
// the colour to each book instead (and Match Accent clears them all).
const isDark = computed(() => settings.value.readerTheme === 'dark');
const accentBookOnly = ref(true);
// Adaptive Mode takes the colours from the cover, so there a book's own accent
// counts only if it was picked while Adaptive Mode was on (accentOverCover).
// One from before is kept, and is back when Adaptive Mode is turned off.
const adaptive = computed(() => settings.value.adaptiveMode !== false);
const detailAccent = computed(() => {
  const own = book.value?.detailAccent;
  if (!isAccentId(own)) return null;
  return adaptive.value && !book.value.accentOverCover ? null : own;
});
const accentVars = computed(() => {
  if (!detailAccent.value) {
    const paint = buttonPaint.value;
    return paint ? { '--detail-progress-fill': paint.ring, '--detail-progress-ink': paint.ringInk } : {};
  }
  const vars = accentScopeVars(detailAccent.value, isDark.value);
  // Same rule as the stylesheet: a white chapter fill vanishes on the light
  // page, so light Black & White fills in ink instead.
  if (detailAccent.value === 'mono' && !isDark.value) {
    vars['--detail-progress-fill'] = '#1c1c1e';
    vars['--color-progress-ink'] = '#ffffff';
  }
  return vars;
});
// Preferences > Adaptive Mode: Read, Listen and the chapter rings take their
// colours from the cover, and Read fills up to how far the book has been read.
// A book given an accent of its own wears that instead.
const { paint: coverPaint, pending: paintPending } = useCoverButton(
  computed(() => (adaptive.value && !detailAccent.value ? book.value : null)),
  isDark,
);
// The one-time introduction shows this book's colours whichever way it is set.
const showAdaptiveIntro = computed(() => !!book.value && !isSuggestion.value && !settings.value.adaptiveIntroSeen);
const { paint: introPaint } = useCoverButton(computed(() => (showAdaptiveIntro.value ? book.value : null)), isDark);
const buttonPaint = computed(() => (adaptive.value && !detailAccent.value ? coverPaint.value : null));
const showReadFill = computed(() => adaptive.value && compactListen.value && progress.value >= 1);
const readButtonStyle = computed(() => {
  const paint = buttonPaint.value;
  if (showReadFill.value) {
    return paint
      ? { background: paint.track, color: paint.trackInk }
      : { background: 'color-mix(in srgb, var(--color-brand-primary) 22%, var(--color-background-app))', color: 'var(--color-text-primary)' };
  }
  return paint ? { background: paint.background, color: paint.ink } : {};
});
const readFill = computed(() => {
  if (!showReadFill.value) return null;
  const paint = buttonPaint.value;
  return {
    clipPath: `inset(0 ${100 - progress.value}% 0 0)`,
    ...(paint ? { background: paint.background, color: paint.ink } : {}),
  };
});
const listenButtonStyle = computed(() => {
  const paint = buttonPaint.value;
  return paint ? { background: paint.listen, color: paint.listenInk } : {};
});
const setPageAccent = async (id) => {
  // null = Match Accent: the book follows the app again.
  const next = isAccentId(id) ? id : null;
  const overCover = !!next && adaptive.value;
  const current = book.value;
  if (!current) return;
  const targets = accentBookOnly.value ? [current] : [current, ...books.value.filter((item) => item.id !== current.id)];
  try {
    for (const target of targets) {
      if ((target.detailAccent || null) === next && !!target.accentOverCover === overCover) continue;
      await updateBook({ ...target, detailAccent: next, accentOverCover: overCover });
    }
  } catch (error) {
    console.warn('[BookDetail] Could not save the accent:', error);
  }
};


// The playlist button fills the way the heart does, so the page says whether the
// book is filed anywhere without having to open the sheet to find out.
const playlistCount = computed(() => {
  const id = String(route.params.id);
  return collections.value.filter(
    (playlist) => (playlist.bookIds || []).some((bookId) => String(bookId) === id),
  ).length;
});
const progress = computed(() => Math.max(0, Math.min(100, Math.round(Number(book.value?.progress) || 0))));
const isListening = computed(() => ttsBook.value?.id === book.value?.id && ttsStatus.value === "playing");
const listenLabel = computed(() => (isListening.value ? "Pause" : "Listen"));
// Finished: marked Read (the reader sets that past 95%) or at 100%.
const isFinished = computed(() => book.value?.status === 'Read' || progress.value >= 100);
// Started: any saved place past the very beginning. The rounded percentage
// alone said "Start Reading" for the whole first 1% of a long book.
const hasStarted = computed(() => {
  const item = book.value;
  if (!item) return false;
  return Number(item.progress) > 0
    || Number(item.readingChunk) > 0
    || Number(item.readingPdfPage) > 1
    || item.status === 'Reading';
});
const readLabel = computed(() => {
  if (isFinished.value) return 'Read Again';
  if (!hasStarted.value) return 'Start Reading';
  return progress.value >= 1 ? `Continue Reading · ${progress.value}%` : 'Continue Reading';
});
const compactListen = computed(() => readLabel.value.startsWith('Continue'));

// ── Hero text ────────────────────────────────────────────────────────────
const seriesEyebrow = computed(() => {
  const { series, seriesInstallment } = book.value || {};
  if (!series) return '';
  return seriesInstallment ? `${series} · Book ${seriesInstallment}` : series;
});

const rating = computed(() => (
  book.value ? getBookRating(book.value, settings.value.ratingSource, settings.value.personalRatingScale) : null
));
const hasRating = computed(() => Boolean(rating.value));
const ratingText = computed(() => {
  if (!rating.value) return '';
  const score = rating.value.rating;
  return settings.value.ratingSource === 'personal'
    ? (Number.isInteger(score) ? String(score) : score.toFixed(1))
    : score.toFixed(2);
});

// Genre lives under Information; the line under the title is author, year
// and rating.
const metaDetails = computed(() => [
  book.value?.publishYear && { key: 'year', text: String(book.value.publishYear) },
  ratingText.value && { key: 'rating', text: ratingText.value },
].filter(Boolean));

const metaRef = ref(null);
const metaStacked = ref(false);
let metaObserver = null;
const measureMeta = async () => {
  metaStacked.value = false;
  await nextTick();
  const el = metaRef.value;
  if (el) metaStacked.value = el.scrollWidth > el.clientWidth + 1;
};
watch(() => [book.value?.author, metaDetails.value.map((detail) => detail.text).join('|')], measureMeta);
watch(metaRef, (el, previous) => {
  if (previous) metaObserver?.unobserve(previous);
  if (!el || typeof ResizeObserver === 'undefined') return;
  if (!metaObserver) {
    let lastWidth = 0;
    metaObserver = new ResizeObserver(([entry]) => {
      const width = Math.round(entry.contentRect.width);
      if (width === lastWidth) return;
      lastWidth = width;
      measureMeta();
    });
  }
  metaObserver.observe(el);
});

// ── Synopsis ─────────────────────────────────────────────────────────────
const synopsisRef = ref(null);
const synopsisOverflows = ref(false);
const measureSynopsis = async () => {
  await nextTick();
  const el = synopsisRef.value;
  synopsisOverflows.value = Boolean(el && el.scrollHeight > el.clientHeight + 2);
};
watch(() => book.value?.blurb, measureSynopsis);
watch(synopsisRef, measureSynopsis);

// ── Chapters ─────────────────────────────────────────────────────────────
const chapters = ref([]);
const chapterRailRef = ref(null);
let chaptersFor = null;

const loadChapters = async (bookId) => {
  chapters.value = [];
  chaptersFor = bookId;
  if (!bookId || isSuggestion.value) return;
  const entry = prewarmReaderContent(bookId);
  const stored = entry?.content ?? await entry?.promise;
  if (!stored || chaptersFor !== bookId) return;
  // Off the first paint: splitting a novel into sentences takes a moment.
  await new Promise((resolve) => setTimeout(resolve, 0));
  if (chaptersFor !== bookId) return;
  chapters.value = chaptersForStoredContent(bookId, stored, book.value);
};

const position = computed(() => chapterPosition(chapters.value, book.value));

// Chapters before the current one are read: filled all the way.
const chapterCards = computed(() => chapters.value.map((chapter, index) => {
  // Read: every chapter of a finished book, chapters before the current one,
  // and the current one once its last sentence is reached (a finished book
  // sits on its final chapter with the ring full — that is a check).
  const atIndex = position.value?.index === index;
  const read = isFinished.value
    || (Boolean(position.value) && index < position.value.index)
    || (atIndex && position.value.fraction >= 0.999);
  const current = atIndex && !read;
  const fill = read ? 100 : current ? Math.max(0, Math.min(100, Math.round(position.value.fraction * 100))) : 0;
  const pages = `${chapter.pages} page${chapter.pages === 1 ? '' : 's'}`;
  const meta = read ? `${pages} · Read` : current && fill > 0 ? `${pages} · ${fill}%` : pages;
  return {
    key: `${index}-${chapter.title}`,
    kicker: chapter.kicker || `${index + 1} of ${chapters.value.length}`,
    name: chapter.name,
    meta,
    current,
    read,
    // Where the saved place is, read or not: the row opens here.
    here: atIndex,
    fill,
    startChunk: chapter.startChunk,
    ariaLabel: `${chapter.title}, ${meta}${current ? ', current chapter' : ''}`,
  };
}));

// Open the row on the chapter being read, once per book.
let railPlacedFor = null;
watch(chapterCards, async (cards) => {
  if (!cards.length || railPlacedFor === chaptersFor) return;
  railPlacedFor = chaptersFor;
  await nextTick();
  const rail = chapterRailRef.value;
  const current = rail?.querySelector('[data-here="true"]');
  if (rail && current) {
    const inset = parseFloat(getComputedStyle(rail).scrollPaddingInlineStart) || 0;
    rail.scrollLeft = Math.max(0, current.offsetLeft - inset);
  }
});

const openChapter = (chapter) => {
  if (!book.value) return;
  // The current chapter continues where the reader left off; any other chapter
  // opens at its first sentence.
  if (chapter.here || !Number.isFinite(chapter.startChunk)) return openReader();
  prewarmReaderContent(book.value.id);
  router.push(`/reader/${book.value.id}?mode=read&chunk=${chapter.startChunk}`);
};

// ── Related: the series, or the author's other books ─────────────────────
// Any script: a Latin-only pattern reduced non-Latin author names to "" and
// hid their "More by" row.
const normalize = (value) => String(value || '').toLowerCase().replace(/[^\p{Letter}\p{Number}]+/gu, ' ').trim();
// A suggestion from an author's row (group "author:<name>") is a standalone
// book: it has no series of its own.
const seriesName = computed(() => (
  isSuggestion.value ? (isAuthorGroup(props.suggestionSeries) ? '' : props.suggestionSeries) : book.value?.series
) || '');
const { installments: installmentMeta } = useSeriesSuggestions(seriesName);

const libraryBooks = computed(() => books.value.filter((item) => !item.isHidden));
// The library's series group this book belongs to. Another author's series
// with the same name is a different group, so its books are not listed here.
const ownSeriesGroup = computed(() => (
  isSuggestion.value || !book.value?.id
    ? null
    : (seriesList.value || []).find((group) => group.books.some((item) => String(item.id) === String(book.value.id))) || null
));
const seriesBooks = computed(() => {
  if (!seriesName.value) return [];
  if (ownSeriesGroup.value) {
    const ids = new Set(ownSeriesGroup.value.books.map((item) => String(item.id)));
    return libraryBooks.value.filter((item) => ids.has(String(item.id)));
  }
  const key = normalizeSeriesKey(seriesName.value);
  return libraryBooks.value.filter((item) => normalizeSeriesKey(item.series) === key);
});

const seriesTotal = computed(() => {
  const totals = seriesBooks.value
    .map((item) => Number(item.seriesTotal))
    .filter((total) => Number.isSafeInteger(total) && total > 0);
  return totals.length ? Math.max(...totals) : null;
});

const missingInstallments = computed(() => {
  if (settings.value.seriesSuggestions !== true || !seriesTotal.value) return [];
  // Suggestions are stored per series name, which two authors share here.
  if (ownSeriesGroup.value?.sharedName) return [];
  return missingSeriesInstallments({
    books: seriesBooks.value,
    total: seriesTotal.value,
    installments: installmentMeta.value || {},
  });
});

// Same lookup as the series page: details already on the device are used as
// they are; only installments with nothing stored are looked up.
// Keyed on the numbers themselves: the computed hands back a new array every
// time the stored details change, and reacting to that identity re-ran this
// lookup forever (the lookup itself refreshes those details).
const missingInstallmentsKey = computed(() => `${seriesName.value}|${missingInstallments.value.join(',')}`);
watch(missingInstallmentsKey, async () => {
  const missing = missingInstallments.value;
  if (!import.meta.client || !missing.length || !seriesName.value) return;
  try {
    await fetchSeriesInstallments(seriesName.value, seriesBooks.value, missing, { preferStored: true });
  } catch (error) {
    console.warn('[book detail] Failed to load missing series books:', error);
  }
}, { immediate: true });

const currentInstallment = computed(() => Number(isSuggestion.value ? props.suggestionInstallment : book.value?.seriesInstallment));

const seriesItems = computed(() => {
  const items = seriesBooks.value
    .filter((item) => String(item.id) !== String(book.value?.id))
    .map((item) => ({
      key: `book-${item.id}`,
      owned: true,
      order: Number(item.seriesInstallment),
      title: item.title,
      cover: item.cover || item.coverRemote || '',
      coverRemote: item.coverRemote || '',
      caption: item.seriesInstallment ? `Book ${item.seriesInstallment}` : (item.publishYear ? String(item.publishYear) : ''),
      to: `/book/${item.id}`,
    }));

  for (const installment of missingInstallments.value) {
    if (installment === currentInstallment.value) continue;
    const meta = installmentMeta.value[installment];
    items.push({
      key: `missing-${installment}`,
      owned: false,
      missing: true,
      order: installment,
      title: meta?.title || `Book ${installment}`,
      cover: suggestionCover(meta) || '',
      coverRemote: meta?.cover || '',
      caption: `Book ${installment}`,
      to: meta?.title ? suggestionPath(seriesName.value, installment) : null,
    });
  }

  return items.sort((a, b) => (
    (Number.isFinite(a.order) ? a.order : Infinity) - (Number.isFinite(b.order) ? b.order : Infinity)
  ));
});

// A standalone book: the author's other books — the ones in the library
// first, then the rest of their bibliography (Open Library), dimmed and marked
// as not in the library.
const authorName = computed(() => (!seriesName.value ? String(book.value?.author || '').trim() : ''));
const { works: authorWorks } = useAuthorWorks(authorName);

const authorItems = computed(() => {
  const author = normalize(book.value?.author);
  if (!author) return [];
  const own = libraryBooks.value.filter((item) => normalize(item.author) === author);
  // The book on this page (owned or not) is never listed again.
  const ownedTitles = new Set([...own.map((item) => normalizeWorkTitle(item.title)), normalizeWorkTitle(book.value?.title)]);
  const items = own
    .filter((item) => String(item.id) !== String(book.value?.id))
    .sort((a, b) => (Number(b.publishYear) || 0) - (Number(a.publishYear) || 0))
    .map((item) => ({
      key: `book-${item.id}`,
      owned: true,
      title: item.title,
      cover: item.cover || item.coverRemote || '',
      coverRemote: item.coverRemote || '',
      caption: item.publishYear ? String(item.publishYear) : (item.series || ''),
      to: `/book/${item.id}`,
    }));

  for (const work of authorWorks.value) {
    if (ownedTitles.has(work.key)) continue;
    ownedTitles.add(work.key);
    items.push({
      key: `work-${work.slug}`,
      owned: false,
      missing: true,
      title: work.title,
      cover: work.cover,
      coverRemote: work.coverRemote,
      caption: work.year ? String(work.year) : '',
      to: work.to,
    });
  }

  // Offline with nothing stored yet: the notable works from the author details.
  if (!authorWorks.value.length) {
    const notable = own.map((item) => item.authorNotableWorks).find((works) => Array.isArray(works) && works.length) || [];
    for (const work of notable) {
      const title = String(work || '').trim();
      const key = normalizeWorkTitle(title);
      if (!title || ownedTitles.has(key)) continue;
      ownedTitles.add(key);
      items.push({ key: `work-${key}`, owned: false, title, cover: '', caption: '' });
    }
  }
  return items.slice(0, 6);
});

const relatedItems = computed(() => (seriesName.value ? seriesItems.value : authorItems.value));
const relatedTitle = computed(() => (seriesName.value ? seriesName.value : `More by ${book.value?.author || 'this author'}`));
const relatedLink = computed(() => {
  // The series links to its page; the author's books are only a title.
  if (!seriesName.value) return '';
  return `/serie/${ownSeriesGroup.value?.id || encodeURIComponent(seriesName.value)}`;
});

const openRelated = (item) => {
  if (item.to) return router.push(item.to);
  if (item.missing) addToast('Details for this book have not been found yet.', 'info');
};

const relatedCoverError = (event, item) => {
  if (item.coverRemote && event.target.dataset.triedRemote !== '1' && event.target.src !== item.coverRemote) {
    event.target.dataset.triedRemote = '1';
    event.target.src = item.coverRemote;
    return;
  }
  event.target.src = generateCoverPlaceholder(item.title);
};

// ── Information ──────────────────────────────────────────────────────────
// A PDF says what kind of file it is (set on its Edit page).
const fileType = computed(() => {
  const item = book.value;
  if (isSuggestion.value || item?.format !== 'pdf') return '';
  if (item.documentType === 'personal') return 'Personal document';
  if (item.documentType === 'unclassified') return 'Undecided';
  return 'Book';
});

// The original file's size. New imports record it on the book; older books
// read it from the stored EPUB/PDF once per open.
const storedFileSize = ref(null);
watch(
  () => (isSuggestion.value ? null : book.value?.id),
  async (id) => {
    storedFileSize.value = null;
    if (!id || Number(book.value?.fileSize) > 0) return;
    try {
      const bytes = await useBookStorage().getSourceSize(id);
      if (book.value?.id === id) storedFileSize.value = bytes;
    } catch {}
  },
  { immediate: true },
);
const fileSizeLabel = computed(() => formatBookSize(Number(book.value?.fileSize) || storedFileSize.value));

const infoRows = computed(() => {
  const item = book.value;
  if (!item) return [];
  const pages = Number(item.pages) || 0;
  return [
    { label: 'Author', value: item.author },
    { label: 'Series', value: seriesEyebrow.value },
    { label: 'Published', value: item.publishYear ? String(item.publishYear) : '' },
    // One primary genre, then the secondary ones on their own line.
    { label: 'Genre', value: primaryGenre(item) },
    { label: 'Secondary genres', value: secondaryGenres(item).join(', ') },
    { label: 'Publisher', value: item.publisher },
    { label: 'Pages', value: pages > 0 ? String(pages) : '' },
    { label: 'Format', value: item.format ? String(item.format).toUpperCase() : '' },
    { label: 'File type', value: fileType.value },
    { label: 'Size', value: isSuggestion.value ? '' : fileSizeLabel.value },
  ].filter((row) => row.value);
});

onMounted(() => {
  // Details are fetched once and kept on the device; a later open paints them
  // straight from storage with no request.
  if (isSuggestion.value && suggestionNeedsFullDetails(suggestionEntry.value)) {
    suggestionLoading.value = true;
    fetchSuggestionDetails(props.suggestionSeries, props.suggestionInstallment)
      .catch(() => {})
      .finally(() => { suggestionLoading.value = false; });
  }
  if (!isSuggestion.value && route.params.id) loadAnnotations(route.params.id);
  measureMeta();
  measureSynopsis();
});

onBeforeUnmount(() => {
  metaObserver?.disconnect();
  chaptersFor = null;
});

const generateCoverPlaceholder = (title) => {
  const colors = ["#8A2BE2", "#6A0DAD", "#2f7d62", "#b45309"];
  const safeTitle = String(title || "Book");
  const hash = [...safeTitle].reduce((total, c) => total + c.charCodeAt(0), 0);
  const color = colors[hash % colors.length];
  const initial = safeTitle.trim()[0]?.toUpperCase() || "?";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="280"><rect width="200" height="280" fill="${color}"/><text x="100" y="145" font-family="serif" font-size="96" fill="rgba(255,255,255,.48)" text-anchor="middle" dominant-baseline="middle">${initial}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
};

const coverUrl = computed(() => book.value?.cover || generateCoverPlaceholder(book.value?.title ?? ""));
const handleCoverError = (event) => {
  const remote = book.value?.coverRemote;
  if (remote && event.target.dataset.triedRemote !== "1") {
    event.target.dataset.triedRemote = "1";
    event.target.src = remote;
    return;
  }
  event.target.src = generateCoverPlaceholder(book.value?.title ?? "");
};

// "Read" opens the reader in read mode.
const openReader = () => {
  if (!book.value) return;
  prewarmReaderContent(book.value.id);
  router.push(`/reader/${book.value.id}?mode=read`);
};

// "Listen" starts narration (if not already) and opens the reader in listen
// mode, so the player is right there instead of only the mini bar.
const handleListen = () => {
  if (!book.value) return;
  const alreadyNarrating = ttsBook.value?.id === book.value.id && ttsStatus.value !== "idle";
  if (!alreadyNarrating) playTTS(book.value);
  prewarmReaderContent(book.value.id);
  router.push(`/reader/${book.value.id}?mode=listen`);
};

watch(
  () => book.value?.id,
  (bookId) => {
    if (bookId && !isSuggestion.value) loadChapters(bookId);
  },
  { immediate: true },
);
</script>

<style scoped>
.book-detail-page {
  --detail-card: rgba(118, 118, 128, 0.12);
  --detail-line: color-mix(in srgb, var(--color-text-primary) 12%, transparent);
  --detail-progress-ink: var(--color-progress-ink, var(--color-text-on-brand));
  --detail-progress-fill: var(--color-book-progress, var(--color-brand-primary));
  width: 100%;
  max-width: 100vw;
  overflow-x: hidden;
  min-height: 100dvh;
  /* The page starts under the status bar (the layout's top inset becomes
     padding here). overflow-x clips at this box, so without it the hero's
     bleed was cut off at the bar and the bar showed the plain page colour. */
  margin-top: calc(-1 * env(safe-area-inset-top));
  padding-top: env(safe-area-inset-top);
  background: var(--color-background-app);
  color: var(--color-text-primary);
  font-family: var(--mobile-font-family);
}

:global(html[data-theme="dark"] .book-detail-page) {
  --detail-card: rgba(118, 118, 128, 0.2);
}

/* Black & White: progress is white, so the text on it is black. */
/* (Only when the page has no accent of its own: these used to outrank it,
   so on a Black & White app every other accent coloured just the Read button.) */
:global(html[data-accent="mono"] .book-detail-page:not(.own-accent)) {
  --color-progress-ink: #000000;
}

/* …but white vanishes on the light page, so there the fill is ink. */
:global(html:not([data-theme="dark"])[data-accent="mono"] .book-detail-page:not(.own-accent)) {
  --detail-progress-fill: #1c1c1e;
  --color-progress-ink: #ffffff;
}

/* One weight on this page, the app's regular 400, titles included. */
.book-detail-page,
.book-detail-page :deep(*) {
  font-weight: 400 !important;
}

.detail-shell {
  max-width: 100%;
  min-width: 0;
  padding: 0 var(--mobile-page-padding-inline) calc(var(--mobile-bottom-nav-height, 72px) + env(safe-area-inset-bottom));
}

.state-panel {
  display: flex;
  min-height: 45vh;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1rem;
  color: var(--color-text-muted);
  font-size: 1rem;
}

.state-panel i {
  color: var(--color-text-subtle);
  font-size: 2.5rem;
}

.spinner {
  animation: spin 0.85s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

/* ── Nav: back and More as round buttons, above the hero's bleed ─────── */
.detail-nav {
  position: relative;
  z-index: 2;
}

.detail-nav :deep(.left),
.detail-more-button {
  display: grid;
  width: 40px;
  height: 40px;
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: color-mix(in srgb, var(--color-text-primary) 9%, transparent);
  color: var(--color-text-primary);
  font-size: 21px;
  line-height: 1;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.detail-more-wrap {
  position: relative;
}

.detail-more-button:active,
.detail-nav :deep(.left:active) {
  transform: scale(0.94);
}

/* ── Hero ─────────────────────────────────────────────────────────────── */
/* As on the series page: the hero is pulled up behind the nav and the status
   bar, so the soft cover bleed fades through both with no seam. */
.detail-hero {
  --detail-nav-height: 70px;
  position: relative;
  display: grid;
  justify-items: center;
  gap: 1.1rem;
  overflow: hidden;
  margin: calc(0px - var(--detail-nav-height) - env(safe-area-inset-top)) calc(-1 * var(--mobile-page-padding-inline)) 0;
  padding: calc(var(--detail-nav-height) + env(safe-area-inset-top) + 0.6rem) var(--mobile-page-padding-inline) 0.2rem;
  text-align: center;
}

/* Blurred cover behind, fading into the page (white or black). */
.hero-backdrop {
  position: absolute;
  inset: 0;
  z-index: 0;
}

.hero-backdrop img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  filter: blur(28px) saturate(1.25);
  transform: scale(1.35);
  opacity: 0.55;
}

.hero-backdrop::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(
    180deg,
    rgba(0, 0, 0, 0) 0%,
    color-mix(in srgb, var(--color-background-app) 55%, transparent) 62%,
    var(--color-background-app) 100%
  );
}

/* The cover itself: no border, just a soft shadow. */
.hero-cover {
  position: relative;
  z-index: 1;
  width: clamp(132px, 40vw, 172px);
  aspect-ratio: 2 / 3;
  overflow: hidden;
  border-radius: 8px;
  background: var(--color-surface-muted);
  box-shadow: 0 18px 34px rgba(15, 23, 42, 0.32);
}

/* Not in the library: faded, like a missing book on the series page. */
.hero-cover.unavailable {
  opacity: 0.55;
}

.hero-cover img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.hero-copy {
  position: relative;
  z-index: 1;
  display: flex;
  width: 100%;
  min-width: 0;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}

.hero-eyebrow {
  max-width: 100%;
  margin: 0;
  overflow: hidden;
  color: var(--color-text-secondary);
  font-size: 12.5px;
  letter-spacing: 0.08em;
  line-height: 1.3;
  text-overflow: ellipsis;
  text-transform: uppercase;
  white-space: nowrap;
}

.hero-title {
  margin: 0;
  color: var(--color-text-primary);
  font-size: clamp(1.7rem, 7.4vw, 2.3rem);
  font-weight: 400 !important;
  letter-spacing: -0.01em;
  line-height: 1.1;
  overflow-wrap: anywhere;
  text-wrap: balance;
}

.hero-meta {
  display: flex;
  max-width: 100%;
  justify-content: center;
  margin: 2px 0 0;
  overflow: hidden;
  color: var(--color-text-secondary);
  font-size: 15.5px;
  line-height: 1.35;
  white-space: nowrap;
}

.meta-author {
  min-width: 0;
  color: var(--color-text-primary);
}

.meta-details {
  display: inline-flex;
  flex: none;
}

.meta-details::before,
.meta-item + .meta-item::before {
  content: "·";
  margin: 0 0.42em;
  color: var(--color-text-muted);
}

.meta-item i {
  margin-right: 0.22em;
  font-size: 0.92em;
  vertical-align: -0.04em;
}

.hero-meta.stacked {
  flex-direction: column;
  align-items: center;
  gap: 2px;
  white-space: normal;
}

.hero-meta.stacked .meta-author {
  overflow-wrap: anywhere;
}

.hero-meta.stacked .meta-details::before {
  content: none;
}

.not-owned-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
  padding: 5px 10px;
  border: 1px dashed color-mix(in srgb, var(--color-text-muted) 55%, transparent);
  border-radius: 999px;
  color: var(--color-text-secondary);
  font-size: 0.76rem;
  letter-spacing: 0.01em;
}

.not-owned-chip i {
  color: var(--color-brand-primary);
  font-size: 0.9rem;
}

/* ── Actions ──────────────────────────────────────────────────────────── */
.detail-actions {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 10px;
  margin-top: 18px;
}

.suggestion-actions {
  grid-template-columns: 1fr;
}

.read-btn,
.listen-btn {
  display: inline-flex;
  min-width: 0;
  min-height: 50px;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding: 0 1.15rem;
  border: 0;
  border-radius: 999px;
  cursor: pointer;
  font: inherit;
  font-size: 1.02rem;
  -webkit-tap-highlight-color: transparent;
  transition: transform 0.12s ease;
}

/* The cover's colours are a moment away: nothing is shown in the app's accent
   first, only to change. */
.paint-pending .detail-actions,
.paint-pending .chapter-ring {
  opacity: 0;
}

.read-btn:active,
.listen-btn:active {
  transform: scale(0.97);
}

.read-btn {
  background: var(--color-brand-primary);
  color: var(--color-text-on-brand);
}

/* Lies exactly over the button, so both copies of the label line up. */
.read-btn {
  position: relative;
  overflow: hidden;
}

.read-fill {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: inherit;
  padding: inherit;
  background: var(--color-brand-primary);
  color: var(--color-text-on-brand);
}

.read-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.read-btn i,
.listen-btn i {
  font-size: 1.2rem;
}

/* No outline: a neutral grey glass fill that reads on both themes. */
.listen-btn {
  background: rgba(118, 118, 128, 0.18);
  color: var(--color-text-primary);
}

.listen-btn.icon-only {
  width: 50px;
  padding: 0;
}

:global(html[data-theme="dark"] .book-detail-page .listen-btn) {
  background: rgba(118, 118, 128, 0.32);
}

/* Adaptive Mode on a book without cover colours: a soft tint of its accent. */
:global(html .book-detail-page .listen-btn.tinted) {
  background: color-mix(in srgb, var(--color-brand-primary) 22%, var(--color-background-app));
}

.quick-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.5rem;
  margin-top: 14px;
}

.icon-action {
  display: inline-grid;
  width: 40px;
  height: 40px;
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: var(--detail-card);
  color: var(--color-text-secondary);
  cursor: pointer;
  font-size: 1.08rem;
  transition: color 0.15s;
}

/* The favourite heart is red; every other "on" state is the brand colour, which
   is the colour the same playlist marker uses on the library cards. Sharing one
   `.active` rule turned the playlist button red. */
.icon-action.active {
  color: #ef4444;
}

.icon-action.in-playlist,
.icon-action.in-playlist i {
  color: var(--color-brand-primary);
}

.icon-action.danger {
  color: var(--color-status-danger, #ef4444);
}

/* ── Synopsis ─────────────────────────────────────────────────────────── */
.synopsis-section {
  margin-top: 18px;
  padding-bottom: 18px;
  border-bottom: 1px solid var(--detail-line);
}

.synopsis-wrap {
  position: relative;
}

.synopsis-text {
  margin: 0;
  color: var(--color-text-primary);
  font-size: 16.5px;
  line-height: 1.45;
  overflow-wrap: anywhere;
  word-break: break-word;
}

.synopsis-wrap .synopsis-text {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  white-space: pre-line;
}

.synopsis-text.tappable {
  cursor: pointer;
}

/* MORE sits at the end of the third line over a short fade, the way the
   clamped text would end in an ellipsis. */
.synopsis-more {
  position: absolute;
  right: 0;
  bottom: 0;
  padding: 0 0 0 2.6em;
  border: 0;
  background: linear-gradient(90deg, transparent, var(--color-background-app) 2.2em);
  color: var(--color-text-primary);
  cursor: pointer;
  font: inherit;
  font-size: 14px;
  letter-spacing: 0.04em;
  line-height: calc(16.5px * 1.45);
}

.synopsis-more::before {
  content: "… ";
  color: var(--color-text-primary);
  letter-spacing: 0;
}

.synopsis-loading,
.synopsis-empty {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--color-text-muted);
}

/* ── Sections ─────────────────────────────────────────────────────────── */
.detail-section {
  padding: 18px 0;
  border-bottom: 1px solid var(--detail-line);
}

.detail-section.information {
  border-bottom: 0;
}

.section-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 12px;
}

.section-head h2 {
  margin: 0;
  overflow: hidden;
  color: var(--color-text-primary);
  font-size: 1.35rem;
  font-weight: 400 !important;
  letter-spacing: -0.01em;
  line-height: 1.2;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.section-count {
  color: var(--color-text-muted);
  font-size: 0.95rem;
}

.section-link {
  display: inline-flex;
  min-width: 0;
  max-width: 100%;
  align-items: center;
  gap: 2px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--color-text-primary);
  cursor: pointer;
  font: inherit;
  text-align: left;
}

.section-link i {
  flex: none;
  color: var(--color-text-muted);
  font-size: 1.45rem;
}

/* A swipeable row that runs to the screen edge and snaps card by card. */
.rail {
  display: flex;
  gap: 12px;
  margin: 0 calc(-1 * var(--mobile-page-padding-inline));
  padding: 0 var(--mobile-page-padding-inline) 2px;
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scroll-padding-inline: var(--mobile-page-padding-inline);
  scroll-snap-type: x mandatory;
  scrollbar-width: none;
  -webkit-overflow-scrolling: touch;
}

.rail::-webkit-scrollbar {
  display: none;
}

/* ── Videos ───────────────────────────────────────────────────────────── */
/* Image cards: the frame fills the card, a soft shade at the foot carries the
   title and the length, and the more button sits at the bottom right. */
.video-card {
  position: relative;
  flex: 0 0 min(80vw, 330px);
  aspect-ratio: 7 / 5;
  overflow: hidden;
  border-radius: 18px;
  background: #1c1c1e;
  scroll-snap-align: start;
}

.video-open {
  position: absolute;
  inset: 0;
  display: block;
  padding: 0;
  border: 0;
  background: transparent;
  color: #fff;
  text-align: left;
  cursor: pointer;
}

.video-thumb {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.video-shade {
  position: absolute;
  inset: 30% 0 0;
  background: linear-gradient(to bottom, rgba(0, 0, 0, 0), rgba(0, 0, 0, 0.55) 45%, rgba(0, 0, 0, 0.85));
}

.video-copy {
  position: absolute;
  right: 52px;
  bottom: 14px;
  left: 16px;
  display: grid;
  gap: 6px;
}

.video-title {
  display: -webkit-box;
  overflow: hidden;
  font-size: 1.12rem;
  line-height: 1.25;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  text-shadow: 0 1px 6px rgba(0, 0, 0, 0.35);
}

.video-meta {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: rgba(255, 255, 255, 0.78);
  font-size: 0.95rem;
}

.video-meta i {
  font-size: 1.05rem;
}

.video-more {
  position: absolute;
  right: 6px;
  bottom: 8px;
  display: grid;
  width: 40px;
  height: 40px;
  padding: 0;
  place-items: center;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: #fff;
  font-size: 1.35rem;
}

.video-more:active {
  background: rgba(255, 255, 255, 0.16);
}

/* ── Chapter cards ────────────────────────────────────────────────────── */
.chapter-card {
  position: relative;
  flex: 0 0 min(68vw, 300px);
  min-height: 92px;
  overflow: hidden;
  padding: 0;
  border: 0;
  border-radius: 16px;
  background: var(--detail-card);
  color: var(--color-text-primary);
  cursor: pointer;
  font: inherit;
  text-align: left;
  scroll-snap-align: start;
  -webkit-tap-highlight-color: transparent;
}

.chapter-card:active {
  transform: scale(0.985);
}

.chapter-layer {
  display: flex;
  height: 100%;
  flex-direction: column;
  gap: 3px;
  padding: 13px 15px 14px;
}

/* Corner ring: progress for the chapter being read, a solid disc with a
   check for a finished one. The title keeps clear of it. */
.chapter-ring {
  position: absolute;
  top: 12px;
  right: 12px;
  width: 26px;
  height: 26px;
}

.chapter-ring circle {
  fill: none;
  stroke-width: 3;
}

.ring-track {
  stroke: color-mix(in srgb, var(--color-text-primary) 16%, transparent);
}

.ring-value {
  stroke: var(--detail-progress-fill);
  stroke-linecap: round;
  transform: rotate(-90deg);
  transform-origin: 50% 50%;
}

.chapter-ring.done {
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: var(--detail-progress-fill);
}

.chapter-ring.done svg {
  width: 15px;
  height: 15px;
  fill: none;
  stroke: var(--detail-progress-ink);
  stroke-width: 1.9;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.chapter-card .chapter-name {
  padding-right: 30px;
}

.chapter-kicker {
  color: var(--color-text-muted);
  font-size: 12.5px;
  letter-spacing: 0.06em;
  line-height: 1.3;
  text-transform: uppercase;
}

.chapter-name {
  display: -webkit-box;
  overflow: hidden;
  font-size: 17px;
  line-height: 1.25;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow-wrap: anywhere;
}

.chapter-meta {
  margin-top: auto;
  padding-top: 2px;
  color: var(--color-text-muted);
  font-size: 14px;
  line-height: 1.3;
}


/* ── Related ──────────────────────────────────────────────────────────── */
.related-card {
  display: flex;
  flex: 0 0 calc((100vw - 2 * var(--mobile-page-padding-inline) - 24px) / 3);
  max-width: 150px;
  min-width: 0;
  flex-direction: column;
  gap: 3px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--color-text-primary);
  font: inherit;
  text-align: left;
  scroll-snap-align: start;
  -webkit-tap-highlight-color: transparent;
}

button.related-card {
  cursor: pointer;
}

.related-cover {
  position: relative;
  display: block;
  width: 100%;
  aspect-ratio: 2 / 3;
  margin-bottom: 5px;
  overflow: hidden;
  border-radius: 8px;
  background: var(--detail-card);
}

.related-cover img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.related-placeholder {
  display: flex;
  height: 100%;
  align-items: center;
  justify-content: center;
  padding: 10px;
  border: 1.5px dashed color-mix(in srgb, var(--color-text-muted) 55%, transparent);
  border-radius: 8px;
  color: var(--color-text-secondary);
  font-size: 13px;
  line-height: 1.25;
  text-align: center;
  overflow-wrap: anywhere;
}

.related-title {
  overflow: hidden;
  font-size: 13.5px;
  line-height: 1.25;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.related-caption {
  overflow: hidden;
  color: var(--color-text-muted);
  font-size: 12px;
  line-height: 1.25;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Not in the library: dimmed, as on the series page. */
.related-card.unavailable .related-cover,
.related-card.unavailable .related-title {
  opacity: 0.55;
}

/* ── Information ──────────────────────────────────────────────────────── */
.info-list {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  column-gap: 18px;
  row-gap: 8px;
  margin: 0;
  font-size: 16px;
  line-height: 1.35;
}

.info-list dt {
  color: var(--color-text-muted);
}

.info-list dd {
  min-width: 0;
  margin: 0;
  color: var(--color-text-primary);
  overflow-wrap: anywhere;
}

.detail-rating {
  max-width: 100%;
  min-width: 0;
}

.detail-rating :deep(.goodreads-count) {
  white-space: normal;
  overflow-wrap: anywhere;
}
</style>
