<template>
  <div class="paged-reader" :class="{ dormant }">
    <div
      ref="viewportRef"
      class="paged-viewport"
      @touchstart.passive="onTouchStart"
      @touchmove.passive="onTouchMove"
      @touchend="onTouchEnd"
      @touchcancel="onTouchCancel"
      @click="onClick"
      @mouseup="emit('selection-settled')"
      @contextmenu.prevent
    >
      <div ref="contentRef" class="paged-content paged-text" :style="contentStyle"></div>
    </div>

    <div v-if="!sections.length" class="paged-empty">
      <i class="ri-book-open-line"></i>
      <p>No readable content found.</p>
      <p class="hint">Re-upload the book to enable in-app reading.</p>
    </div>
  </div>
</template>

<script setup>
// ReadEra-style paged EPUB renderer.
//
// Only ONE section (chapter file) lives in the DOM at a time, laid out into
// fixed-size horizontal pages with CSS multi-columns. Turning a page is a
// transform — no parsing, no layout, no scroll — so it is instant no matter
// how large the book is. Crossing into the next section mounts just that
// section. This replaces the progressive-mount scroll pipeline whose
// unmounted sections used to freeze the reader mid-scroll.

import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { wrapSectionHtml, collectChunkSpans, chunkTextIndex, chunkFragments, charRectInChunk } from "~/composables/useChunkSpans";

const props = defineProps({
  bookId: { type: [String, Number], default: "" },
  sections: { type: Array, default: () => [] },
  sanitizeHtml: { type: Function, required: true },
  readableChunks: { type: Array, default: () => [] },
  sectionCounts: { type: Array, default: () => [] },
  activeChunkIndex: { type: Number, default: -1 },
  highlightEnabled: { type: Boolean, default: true },
  // { width, height, gap } — shared with the parent's page-map measurer so
  // background page numbers agree with what is on screen.
  geometry: { type: Object, required: true },
  layoutHash: { type: String, default: "" },
  startSection: { type: Number, default: 0 },
  // >= 0 means "start on the page holding this chunk". Two callers: "Open in
  // book" from a highlight or note, and the reader's own saved reading position
  // (see useReadingPosition) — which is how switching out of scroll mode lands
  // on the sentence that was on screen rather than at the top of the chapter.
  startChunk: { type: Number, default: -1 },
  startPosition: { type: Object, default: null },
  // True while the Listen screen covers the page. A long chapter is one
  // multi-column strip (220+ pages wide); restyling any of it — the sentence
  // highlight, a page turn, a note mark — re-lays-out and repaints the whole
  // strip, ~600 ms a time on a phone. Following narration under the Listen
  // screen therefore starved it (words and orb at 2-3 fps). Dormant, the
  // surface is not rendered and does not follow; it catches up on waking.
  dormant: { type: Boolean, default: false },
});

const emit = defineEmits([
  "position-change", "long-press", "toggle-chrome", "selection-settled",
  "annotation-tap", "section-rendered", "figure-tap",
]);

const viewportRef = ref(null);
const contentRef = ref(null);

const section = ref(0);
const page = ref(0);
const sectionPages = ref(1);
const animate = ref(false);

let chunkEls = new Map();
// A sentence running across paragraphs is wrapped as several spans. chunkEls
// keeps the last one (what highlighting and visibility were built on); landing
// on a sentence needs where it STARTS.
let chunkFirstEls = new Map();
let renderToken = 0;

const stride = computed(() => props.geometry.width + props.geometry.gap);

const contentStyle = computed(() => ({
  columnWidth: `${props.geometry.width}px`,
  columnGap: `${props.geometry.gap}px`,
  transform: `translateX(-${page.value * stride.value}px)`,
  transition: animate.value ? "transform 0.22s ease-out" : "none",
}));

const posStorageKey = () => `bookish:paged-pos:${props.bookId}`;

// Fallback only. The book record's `readingChunk` is the source of truth (it is
// what scroll mode also writes); this local cache covers books saved before that
// existed, and books whose chunk map has not been built yet.
const restorePosition = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(posStorageKey()) || "null");
    if (!saved || typeof saved.section !== "number") return null;
    return {
      section: Math.max(0, Math.min(props.sections.length - 1, saved.section)),
      // A typography/viewport change shifts page boundaries; keep the section
      // and clamp the page instead of trusting a stale page index blindly.
      page: Math.max(0, Number(saved.page) || 0),
    };
  } catch {
    return null;
  }
};

const sectionStartChunk = (sectionIndex) => {
  const counts = props.sectionCounts || [];
  let offset = 0;
  for (let i = 0; i < sectionIndex && i < counts.length; i += 1) offset += counts[i] || 0;
  return offset;
};

const sectionForChunk = (chunkIndex) => {
  const counts = props.sectionCounts || [];
  const target = Math.max(0, Number(chunkIndex) || 0);
  let offset = 0;
  for (let i = 0; i < counts.length; i += 1) {
    const count = Math.max(0, Number(counts[i]) || 0);
    if (target < offset + count) return i;
    offset += count;
  }
  return Math.max(0, counts.length - 1);
};

const measureSectionPages = () => {
  const el = contentRef.value;
  if (!el) return 1;
  const width = el.scrollWidth;
  return Math.max(1, Math.round((width + props.geometry.gap) / stride.value));
};

const pageForChunkEl = (el) => {
  if (!el) return null;
  return Math.max(0, Math.min(sectionPages.value - 1, Math.floor((el.offsetLeft + 2) / stride.value)));
};

const trackingReady = ref(false);

let lastReportedChunk = -1;
const emitPosition = () => {
  if (!trackingReady.value) return;
  lastReportedChunk = firstChunkOnCurrentPage();
  emit("position-change", {
    section: section.value,
    pageInSection: page.value,
    sectionPages: sectionPages.value,
    chunk: lastReportedChunk,
    // The last sentence showing, so a chapter whose title is further down this
    // page counts as the one being read.
    lastChunk: lastChunkOnCurrentPage(),
  });
  // The parent journals this location before starting its database write.
  // The old section/page localStorage key is migration-only now.
};

// Mount one section's HTML, wrap its sentence chunks, measure its pages.
const renderSection = async (index, targetPage = 0) => {
  const el = contentRef.value;
  if (!el || !props.sections.length) return;
  const token = ++renderToken;
  const safeIndex = Math.max(0, Math.min(props.sections.length - 1, index));

  animate.value = false;
  const base = sectionStartChunk(safeIndex);
  const count = (props.sectionCounts || [])[safeIndex] || 0;
  const html = props.sanitizeHtml(props.sections[safeIndex]?.html || "");
  // Sentences are wrapped offscreen (cached per chapter) and the result set in
  // one assignment — wrapping inside the live page cost seconds per chapter.
  el.innerHTML = count > 0
    ? wrapSectionHtml(html, (props.readableChunks || []).slice(base, base + count), base)
    : html;
  chunkEls = new Map();
  chunkFirstEls = new Map();
  collectChunkSpans(el, (chunkIdx, span) => {
    chunkEls.set(chunkIdx, span);
    if (!chunkFirstEls.has(chunkIdx)) chunkFirstEls.set(chunkIdx, span);
  });

  await nextTick();
  await document.fonts?.ready;
  await Promise.allSettled([...el.querySelectorAll('img')].map(img => img.decode?.()));
  if (token !== renderToken) return;

  section.value = safeIndex;
  sectionPages.value = measureSectionPages();
  page.value = targetPage === "last"
    ? sectionPages.value - 1
    : Math.max(0, Math.min(sectionPages.value - 1, Number(targetPage) || 0));

  applyChunkHighlight();
  emitPosition();
  // This section's DOM is brand new, so any highlights or notes in it have to
  // be painted again — they live on chunk offsets, not on surviving nodes.
  emit("section-rendered");
};

const setPage = (target) => {
  _landed = true;
  cancelJump();
  const next = Math.max(0, Math.min(sectionPages.value - 1, target));
  if (next === page.value) return;
  animate.value = true;
  page.value = next;
  trackingReady.value = true;
  emitPosition();
};

const nextPage = () => {
  _landed = true;
  cancelJump();
  if (page.value < sectionPages.value - 1) {
    setPage(page.value + 1);
  } else if (section.value < props.sections.length - 1) {
    trackingReady.value = true;
    renderSection(section.value + 1, 0);
  }
};

const prevPage = () => {
  _landed = true;
  cancelJump();
  if (page.value > 0) {
    setPage(page.value - 1);
  } else if (section.value > 0) {
    trackingReady.value = true;
    renderSection(section.value - 1, "last");
  }
};

const goToSection = (index) => {
  // The parent re-announces the chapter while a restore jump is still landing;
  // a jump already heading into that chapter is the more precise target, so it
  // must not be cancelled back to the chapter's first page.
  if (navTarget && sectionForChunk(navTarget.chunk) === index) return;
  _landed = true;
  cancelJump();
  if (index === section.value) return;
  trackingReady.value = true;
  renderSection(index, 0);
};

// The place the reader was sent to, kept until the USER moves (page turn,
// swipe, chapter change). Layout keeps settling after a jump lands — the page
// geometry is measured a beat after mount, fonts and images arrive late — and a
// landing measured too early lands on page one of the chapter. Every re-layout
// therefore re-lands on this anchor instead of re-reading "the first chunk on
// the current page", which after an early landing IS the wrong page; reading it
// back used to make that wrong page permanent, and the next save overwrote the
// real position with it.
let navTarget = null;
let navToken = 0;
let verifyTimer = null;

const cancelJump = () => {
  navToken += 1;
  navTarget = null;
  if (verifyTimer) { clearTimeout(verifyTimer); verifyTimer = null; }
};

const relayoutTarget = () => navTarget ?? { chunk: firstChunkOnCurrentPage(), saved: null };

// The page that holds a chunk (or the exact saved character within it) in the
// layout as it is right now.
const pageForTarget = (chunkIdx, savedPosition) => {
  // A saved position refines the landing only when it describes THIS chunk.
  // The reader hands over the position it was opened with; after a switch from
  // scroll mode the target is wherever the reader scrolled to, and applying the
  // old page number (same chapter, same layout) put them back on the page they
  // had opened on.
  const saved = savedPosition && Number(savedPosition.chunk) === chunkIdx ? savedPosition : null;
  const first = chunkFirstEls.get(chunkIdx) || chunkEls.get(chunkIdx);
  let target = pageForChunkEl(first) ?? 0;
  if (saved?.charOffset > 0 && first) {
    // Counted across every fragment of the sentence. An unmeasurable point
    // (empty rect) keeps the sentence's own page rather than page one.
    const rect = charRectInChunk(first, saved.charOffset);
    if (rect) {
      const base = contentRef.value.getBoundingClientRect();
      const page = Math.floor((rect.left - base.left + 2) / stride.value);
      if (page >= target) target = page;
    }
  }
  if (saved?.section === section.value && saved?.layout === currentLayout()) {
    target = Number(saved.pageInSection) || 0;
  }
  return Math.max(0, Math.min(sectionPages.value - 1, target));
};

// Land on the page that holds a specific chunk: the saved reading position on
// open, "Open in book" from highlights and notes, Page Sync.
const goToChunk = async (chunkIdx, savedPosition = null) => {
  if (!Number.isFinite(chunkIdx) || chunkIdx < 0) return;
  const token = ++navToken;
  navTarget = { chunk: chunkIdx, saved: savedPosition };
  trackingReady.value = false;
  const targetSection = sectionForChunk(chunkIdx);
  // A re-layout can re-render the DOM under this jump while it awaits its own
  // render (knocking that render out); render again rather than give up, as
  // long as no newer jump has taken over.
  for (let attempt = 0; attempt < 3 && token === navToken
    && (targetSection !== section.value || !chunkEls.size); attempt += 1) {
    await renderSection(targetSection, 0);
  }
  // A newer jump or user navigation took over while this one was rendering;
  // landing now would put the reader back on a page it has already left.
  if (token !== navToken || section.value !== targetSection) return;
  // Land instantly, not with a page-turn animation: this is a jump to a
  // passage, and the transition from the freshly rendered page-0 to a deep page
  // could be caught mid-flight by the initial layout settling.
  animate.value = false;
  page.value = pageForTarget(chunkIdx, savedPosition);
  trackingReady.value = true;
  emitPosition();

  // Re-check once layout has had time to settle (fonts, images, the geometry
  // pass). Only while nothing else has moved the reader since.
  if (verifyTimer) clearTimeout(verifyTimer);
  verifyTimer = setTimeout(() => {
    verifyTimer = null;
    if (token !== navToken || section.value !== targetSection || !contentRef.value) return;
    sectionPages.value = measureSectionPages();
    const settled = pageForTarget(chunkIdx, savedPosition);
    if (settled !== page.value) {
      animate.value = false;
      page.value = settled;
      emitPosition();
    }
  }, 350);
};

const goToSectionPage = (targetSection, pageInSection) => {
  if (targetSection === section.value) setPage(pageInSection);
  else renderSection(targetSection, pageInSection);
};

const getPosition = () => ({
  section: section.value,
  pageInSection: page.value,
  sectionPages: sectionPages.value,
  firstChunkOfPage: firstChunkOnCurrentPage(),
  charOffset: firstVisibleCharacter(),
  layout: currentLayout(),
});
const currentLayout = () => `${props.layoutHash}|${props.geometry.width}|${props.geometry.height}|${props.geometry.gap}`;
const currentPageRect = () => {
  const content = contentRef.value?.getBoundingClientRect();
  const viewport = viewportRef.value?.getBoundingClientRect();
  if (!content || !viewport) return null;
  const left = content.left + page.value * stride.value;
  return { left, right: left + props.geometry.width, top: viewport.top, bottom: viewport.bottom, width: props.geometry.width };
};

const firstVisibleCharacter = () => {
  const el = chunkEls.get(firstChunkOnCurrentPage());
  const viewport = currentPageRect();
  if (!el || !viewport) return 0;
  const { map } = chunkTextIndex(el);
  const range = document.createRange();
  for (let i = 0; i < map.length; i++) {
    const point = map[i];
    if (point.synthetic) continue;
    range.setStart(point.node, point.offset);
    range.setEnd(point.node, point.offset + 1);
    const rect = range.getBoundingClientRect();
    if (rect.right > viewport.left + 1 && rect.left < viewport.right - 1 && rect.bottom > viewport.top && rect.top < viewport.bottom) return i;
  }
  return 0;
};

// The highest-numbered sentence with any part on the visible page.
const lastChunkOnCurrentPage = () => {
  const viewport = currentPageRect();
  if (!viewport?.width) return -1;
  // Walk forward from the page's first sentence until one starts past it:
  // only the sentences on this page are measured, not the whole chapter.
  let last = lastReportedChunk;
  for (let idx = Math.max(0, lastReportedChunk); chunkFirstEls.has(idx); idx += 1) {
    const rect = chunkFirstEls.get(idx).getBoundingClientRect();
    if (rect.left >= viewport.right - 1) break;
    last = idx;
  }
  return last;
};

// First chunk whose span starts on (or after) the visible page — where
// "play from here" should begin.
const firstChunkOnCurrentPage = () => {
  let best = -1;
  let fallback = -1;
  const viewport = currentPageRect();
  for (const [chunkIdx, el] of chunkEls) {
    // A sentence can continue onto the next CSS column. Its starting column
    // alone would skip that entire visible sentence on resume.
    if (viewport?.width && [...el.getClientRects()].some(rect => rect.right > viewport.left + 1
      && rect.left < viewport.right - 1 && rect.bottom > viewport.top && rect.top < viewport.bottom)) {
      if (best === -1 || chunkIdx < best) best = chunkIdx;
      continue;
    }
    const chunkPage = pageForChunkEl(el);
    if (chunkPage === page.value && (best === -1 || chunkIdx < best)) best = chunkIdx;
    if (chunkPage > page.value && (fallback === -1 || chunkIdx < fallback)) fallback = chunkIdx;
  }
  if (best !== -1) return best;
  if (fallback !== -1) return fallback;
  return sectionStartChunk(section.value);
};

// ── Narration highlight + follow ────────────────────────────────────────────

// A sentence crossing blocks is several spans; all of them are painted.
let highlightedEls = [];

const clearChunkHighlight = () => {
  for (const el of highlightedEls) el.classList.remove("tts-active");
  highlightedEls = [];
};

const applyChunkHighlight = () => {
  clearChunkHighlight();
  if (!props.highlightEnabled || props.activeChunkIndex < 0) return;
  const el = chunkEls.get(props.activeChunkIndex);
  if (!el) return;
  highlightedEls = chunkFragments(el);
  for (const fragment of highlightedEls) fragment.classList.add("tts-active");
};

const followNarration = async (chunkIdx) => {
  if (chunkIdx < 0) {
    clearChunkHighlight();
    return;
  }
  const targetSection = sectionForChunk(chunkIdx);
  if (targetSection !== section.value) {
    // Narration carried the reader to another chapter; that is now the place.
    cancelJump();
    await renderSection(targetSection, 0);
  }
  const el = chunkEls.get(chunkIdx);
  applyChunkHighlight();
  const chunkPage = pageForChunkEl(el);
  if (chunkPage !== null && chunkPage !== page.value) setPage(chunkPage);
};

watch(() => props.activeChunkIndex, (chunkIdx) => {
  if (props.dormant) return; // caught up when the surface wakes
  followNarration(chunkIdx);
});

// Back to Read: one jump to wherever narration got to meanwhile.
watch(() => props.dormant, (dormant) => {
  if (!dormant && props.activeChunkIndex >= 0) followNarration(props.activeChunkIndex);
});

// ── Gestures: tap zones, swipe, long-press "read from here" ────────────────

const LONG_PRESS_MS = 450;
const MOVE_TOLERANCE = 12;
const SWIPE_DISTANCE = 48;

let touchStart = null;
let longPressTimer = null;
let longPressFired = false;

const cancelLongPress = () => {
  if (longPressTimer) clearTimeout(longPressTimer);
  longPressTimer = null;
};

const chunkAtPoint = (x, y) => {
  const range = document.caretRangeFromPoint?.(x, y);
  let node = range?.startContainer ?? document.elementFromPoint(x, y);
  if (node?.nodeType === Node.TEXT_NODE) node = node.parentElement;
  const span = node?.closest?.("[data-tts-chunk]");
  const chunkIdx = Number(span?.dataset?.ttsChunk);
  return Number.isNaN(chunkIdx) ? -1 : chunkIdx;
};

const onTouchStart = (event) => {
  if (event.touches.length !== 1) return;
  const touch = event.touches[0];
  touchStart = { x: touch.clientX, y: touch.clientY, time: Date.now() };
  longPressFired = false;
  cancelLongPress();
  longPressTimer = setTimeout(() => {
    longPressTimer = null;
    const chunkIdx = chunkAtPoint(touch.clientX, touch.clientY);
    if (chunkIdx < 0) return;
    longPressFired = true;
    if (navigator.vibrate) navigator.vibrate(12);
    emit("long-press", { chunkIdx, x: touch.clientX, y: touch.clientY });
  }, LONG_PRESS_MS);
};

const onTouchMove = (event) => {
  if (!touchStart) return;
  const touch = event.touches[0];
  if (Math.hypot(touch.clientX - touchStart.x, touch.clientY - touchStart.y) > MOVE_TOLERANCE) {
    cancelLongPress();
  }
};

// A live selection means the finger was dragging a selection handle, not
// turning a page — let the parent offer its actions instead of paging away
// from the text just chosen.
const hasLiveSelection = () => {
  const selection = typeof window !== "undefined" ? window.getSelection?.() : null;
  return !!selection && !selection.isCollapsed;
};

const onTouchEnd = (event) => {
  cancelLongPress();
  if (hasLiveSelection()) {
    touchStart = null;
    emit("selection-settled");
    return;
  }
  if (!touchStart || longPressFired) {
    touchStart = null;
    return;
  }
  const touch = event.changedTouches?.[0];
  if (!touch) {
    touchStart = null;
    return;
  }
  const dx = touch.clientX - touchStart.x;
  const dy = touch.clientY - touchStart.y;
  const elapsed = Date.now() - touchStart.time;
  touchStart = null;

  if (elapsed < 600 && Math.abs(dx) >= SWIPE_DISTANCE && Math.abs(dy) < 80) {
    if (dx < 0) nextPage();
    else prevPage();
  }
};

const onTouchCancel = () => {
  cancelLongPress();
  touchStart = null;
};

// Tap zones (also serves mouse/dev): left third = back, right third =
// forward, and the middle toggles the reader chrome so the page can be read
// without the top bar and dock over it.
const onClick = (event) => {
  if (longPressFired) return;
  // A reflowed PDF figure opens full screen rather than turning the page — the
  // whole point of keeping the image is being able to look at it.
  const figure = event.target?.closest?.("img[data-pdf-figure]");
  if (figure) {
    emit("figure-tap", figure.getAttribute("src"));
    return;
  }
  // Tapping an existing highlight opens it rather than turning the page.
  if (event.target?.closest?.("mark[data-annotation-id]")) {
    emit("annotation-tap", event);
    return;
  }
  if (hasLiveSelection()) return;
  const rect = viewportRef.value?.getBoundingClientRect();
  if (!rect) return;
  const ratio = (event.clientX - rect.left) / rect.width;
  if (ratio >= 0.62) nextPage();
  else if (ratio <= 0.38) prevPage();
  else emit("toggle-chrome");
};

// ── Lifecycle ───────────────────────────────────────────────────────────────

// "Open in book" from a highlight or note lands on that chunk rather than the
// reader's last saved position.
//
// It is re-targeted on every re-render while pending — the sections arrive
// after mount and the page geometry is measured a beat later (the first render
// runs at the default width, so the page number is wrong until then). The flag
// clears once the geometry has been re-measured, after which typography changes
// and page turns are the user's, not ours.
// Read live rather than captured at setup: the saved reading position arrives
// with the book content, which can be after this component mounts. Capturing it
// once meant the first paged render fell back to the local cache even when the
// book record knew exactly which sentence to open on.
let _landed = false;
let _geometrySettled = false;
const openJumpPending = () => !_landed && props.startChunk >= 0;

const renderPendingOrSection = async (fallbackSection, fallbackPage) => {
  if (openJumpPending() && props.sections.length) {
    await goToChunk(props.startChunk, props.startPosition);
    // Once the geometry has settled, the landing page is final; stop overriding.
    if (_geometrySettled) _landed = true;
    return;
  }
  await renderSection(fallbackSection, fallbackPage);
};

// Re-lay-out the current place at the new geometry/typography. The target is
// read BEFORE re-rendering (afterwards the reader sits on page one), but if a
// jump starts while the re-render is awaited, that jump is newer and owns the
// position — landing the stale pre-render target is exactly what used to throw
// a just-restored reader back to the top of the chapter.
const relayout = async () => {
  const before = relayoutTarget();
  trackingReady.value = false;
  await renderSection(sectionForChunk(before.chunk), 0);
  // The re-render reset the page, so always land again — on the newest jump's
  // target if one started meanwhile (it stays set until the user moves).
  const target = navTarget ?? before;
  await goToChunk(target.chunk, target.saved);
};

watch(() => props.geometry, async () => {
  _geometrySettled = true;
  // Viewport or typography change: re-lay-out the current section and keep the
  // reader on the same page (clamped to the new count) — unless the open-jump
  // is still pending, in which case land it now at the real geometry.
  if (openJumpPending()) await renderPendingOrSection(section.value, page.value);
  else await relayout();
}, { deep: true });

watch(() => props.layoutHash, async () => {
  if (openJumpPending()) await renderPendingOrSection(section.value, page.value);
  else await relayout();
});

watch(() => props.sections, async (sections) => {
  const length = sections.length;
  if (!length) return;
  await renderPendingOrSection(Math.min(section.value, length - 1), page.value);
});

onMounted(async () => {
  if (openJumpPending() && props.sections.length) {
    await goToChunk(props.startChunk, props.startPosition);
    trackingReady.value = true;
    return;
  }
  if (openJumpPending()) return; // sections not ready; a watch will land it
  const restored = restorePosition();
  const startAt = restored?.section ?? props.startSection;
  await renderSection(startAt, restored?.page ?? 0);
  if (props.startChunk >= 0 && props.sections.length) {
    await goToChunk(props.startChunk, props.startPosition);
    trackingReady.value = true;
  }
});

// A saved position that arrives after mount (the book content loads
// asynchronously) still gets honoured, once.
watch(() => props.startChunk, async (chunk) => {
  if (_landed || chunk < 0 || !props.sections.length) return;
  // Our own report echoed back (the parent keeps the reading chunk in step
  // with this surface): the reader is already there.
  if (chunk === lastReportedChunk) return;
  await goToChunk(chunk, props.startPosition);
  if (_geometrySettled) _landed = true;
});

onUnmounted(() => {
  cancelLongPress();
  cancelJump();
  renderToken += 1;
});

// A jump the reader asks for (TOC, a view switch, Page Sync, a highlight) is a
// landing in its own right: the open-time start position must stop applying.
// Otherwise this surface's own position reports — the first sentence on the
// page, which often began on the page before — came back as a new start
// chunk, landed one page earlier, reported again, and walked the reader back
// page by page until it reached the position the book was opened at.
const jumpToChunk = (chunkIdx, savedPosition = null) => {
  _landed = true;
  return goToChunk(chunkIdx, savedPosition);
};

// The sentence's element, for the reader page to paint the spoken word in.
const chunkElement = (chunkIdx) => chunkFirstEls.get(chunkIdx) || null;

defineExpose({ nextPage, prevPage, goToSection, goToSectionPage, goToChunk: jumpToChunk, getPosition, chunkElement });
</script>

<style scoped>
.paged-reader {
  position: fixed;
  inset: 0;
  z-index: 1050;
  background: var(--mobile-reader-bg);
}

/* Not rendered at all while the Listen screen covers it (its fixed inset keeps
   its size, so nothing around it moves). See the `dormant` prop. */
.paged-reader.dormant {
  content-visibility: hidden;
}

.paged-empty {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  align-content: center;
  gap: 0.7rem;
  color: var(--mobile-reader-muted);
  text-align: center;
}

.paged-empty i {
  font-size: 2rem;
}

.paged-empty .hint {
  margin: 0;
  font-size: 0.82rem;
  opacity: 0.75;
}
</style>

<style>
/* Shared paged layout + typography — unscoped because the section HTML is
   injected via innerHTML (both here and in the parent's offscreen page-map
   measurer), so scoped attributes never reach it. Driven by the --mr-*
   display preferences set on the reader page root. */
/* Full-bleed by design: the top bar and chapter dock are fixed layers that
   float OVER the page, so a page is the whole screen minus the device insets.
   Reserving space for chrome that is hidden by default left a dead band above
   and below the text. The parent's offscreen page-map measurer reuses this same
   rule, so global page numbers agree with what is on screen by construction. */
.paged-viewport {
  position: absolute;
  top: calc(env(safe-area-inset-top) + 14px);
  right: var(--mr-margin, 20px);
  bottom: calc(env(safe-area-inset-bottom) + 14px);
  left: var(--mr-margin, 20px);
  overflow: hidden;
  touch-action: none;
}

.paged-content {
  position: relative;
  height: 100%;
  column-fill: auto;
  will-change: transform;
}

.paged-text {
  color: var(--mobile-reader-text);
  font-size: var(--mr-font-size, 17px);
  font-family: var(--mr-font-family, Georgia, "Times New Roman", serif);
  /* !important, reluctantly: assets/css/main.css applies a global
     `font-weight: 400 !important` to p/div/span/strong for the app chrome. Book
     text is the one place the reader must own its weight, or the Thickness
     control silently does nothing. */
  font-weight: var(--mr-font-weight, 400) !important;
  line-height: var(--mr-line-height, 1.62);
  letter-spacing: var(--mr-letter-spacing, 0.002em);
  text-align: var(--mr-text-align, justify);
  text-justify: inter-word;
  hyphens: auto;
  -webkit-hyphens: auto;
  overflow-wrap: anywhere;
  word-break: break-word;
  /* See ReaderMobile: native selection powers the highlight/note menu. */
  -webkit-user-select: text;
  user-select: text;
  -webkit-touch-callout: none;
}

/* EPUB publisher CSS is not loaded on mobile, but inline styles survive the
   sanitizer — neutralise the ones that push text outside the page (the classic
   "words run off the right edge" books). */
.paged-text :where(p, div, h1, h2, h3, h4, h5, h6, section, article) {
  max-width: 100% !important;
  margin-left: 0 !important;
  margin-right: 0 !important;
  width: auto !important;
}

.paged-text :where(span, a, em, strong, i, b) {
  white-space: normal !important;
}

/* The global weight reset names these tags directly, so the book's paragraphs
   have to be told to inherit the reader's chosen thickness. */
.paged-text :where(p, div, span, b, strong, em, i, li, blockquote) {
  font-weight: inherit !important;
}

.paged-text p {
  margin: 0 0 0.35rem;
  text-indent: 1.3em;
  orphans: 2;
  widows: 2;
}

.paged-text :where(p:first-child, h1 + p, h2 + p, h3 + p, h4 + p, hr + p, figure + p, blockquote + p, img + p) {
  text-indent: 0;
}

.paged-text :where(h1, h2, h3, h4) {
  margin: 1.2em 0 0.6em;
  color: var(--mobile-reader-text);
  font-weight: 600;
  line-height: 1.25;
  text-align: left;
  text-indent: 0;
  hyphens: none;
  break-after: avoid;
}

.paged-text h1 { font-size: 1.5em; }
.paged-text h2 { font-size: 1.3em; }
.paged-text h3 { font-size: 1.14em; }
.paged-text h4 { font-size: 1.04em; }

.paged-text blockquote {
  margin: 1em 0;
  padding: 0.2em 0 0.2em 1em;
  border-left: 3px solid var(--color-reader-highlight-border);
  color: var(--mobile-reader-muted);
  font-style: italic;
  text-indent: 0;
}

.paged-text :where(ul, ol) {
  margin: 0.6em 0;
  padding-left: 1.5em;
  text-align: left;
}

.paged-text li {
  margin: 0.25em 0;
  text-indent: 0;
}

.paged-text hr {
  margin: 1.4em auto;
  width: 40%;
  border: 0;
  border-top: 1px solid var(--color-reader-highlight-border, rgba(0, 0, 0, 0.12));
}

.paged-text a {
  color: var(--color-brand-primary);
  text-decoration: none;
}

/* Images can never exceed one page column. */
.paged-text :where(img, svg, image) {
  display: block;
  max-width: 100% !important;
  max-height: 62vh;
  width: auto !important;
  height: auto !important;
  margin: 0.9em auto;
  border-radius: 4px;
  break-inside: avoid;
}

.paged-text figure {
  margin: 1em 0;
  text-indent: 0;
  break-inside: avoid;
}

.paged-text figcaption {
  margin-top: 0.4em;
  color: var(--mobile-reader-muted);
  font-size: 0.85em;
  font-style: italic;
  text-align: center;
  text-indent: 0;
}

.paged-text table {
  max-width: 100% !important;
  margin: 1em 0;
  border-collapse: collapse;
  font-size: 0.9em;
}

.paged-text :where(td, th) {
  padding: 0.35em 0.55em;
  border: 1px solid var(--color-reader-highlight-border, rgba(0, 0, 0, 0.12));
  text-indent: 0;
}

/* Reflowed PDF figures: a picture of the region cropped out of the page, so it
   must never exceed one column, and it advertises that it opens full screen. */
.reflow-figure {
  margin: 0.9em 0;
  text-align: center;
  text-indent: 0;
  break-inside: avoid;
}

.reflow-figure img {
  max-width: 100% !important;
  max-height: 58vh;
  width: auto !important;
  height: auto !important;
  border-radius: 4px;
  cursor: zoom-in;
}

.paged-text .tts-active {
  border-radius: 3px;
  background: var(--color-reader-highlight);
  outline: 1px solid var(--color-reader-highlight-border);
}
</style>
