<template>
  <div
    :ref="setReaderPage"
    class="reader-mobile-page"
    :class="[pageTheme, {
      sepia: prefs.background === 'sepia',
      paper: prefs.background === 'paper',
      night: prefs.background === 'night',
      'listen-blur': readerMode === 'listen' && listenBlurEnabled,
      'listen-orb-mode': readerMode === 'listen' && listenOrbMode,
    }]"
    :style="readerStyleVars"
    :data-system-bar-icons="pageSyncOpen ? 'light' : (pageSyncWorking || pageSyncError ? 'dark' : readerMode === 'listen' && listenBlurEnabled ? 'light' : (pageTheme === 'dark' ? 'light' : 'dark'))"
    :data-system-bar-color="pageSyncOpen || (readerMode === 'listen' && (listenBlurEnabled || listenOrbBackdrop)) ? 'transparent' : undefined"
    :data-system-bar-dim="dimOpacity ? String(dimOpacity) : undefined"
  >
    <header v-show="!chromeHidden" class="reader-mobile-topbar">
      <button
        type="button"
        class="reader-nav-btn"
        aria-label="Back"
        @click="$emit('back')"
      >
        <i class="ri-arrow-left-s-line"></i>
      </button>

      <div class="reader-mode-toggle" role="tablist" aria-label="Reader mode">
        <button
          type="button"
          role="tab"
          :aria-selected="readerMode === 'listen'"
          :class="{ active: readerMode === 'listen' }"
          @click="setReaderMode('listen')"
        >
          Listen
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="readerMode === 'read'"
          :class="{ active: readerMode === 'read' }"
          @click="setReaderMode('read')"
        >
          Read
        </button>
      </div>

      <div v-if="readerMode !== 'listen'" class="reader-top-actions">
        <button
          type="button"
          class="reader-nav-btn"
          aria-label="Choose narrator"
          :aria-expanded="narratorOpen"
          @click="openNarrator"
        >
          <i class="ri-speak-line"></i>
        </button>
        <button
          type="button"
          class="reader-nav-btn"
          aria-label="Reading settings"
          :aria-expanded="displayOpen"
          @click="displayOpen = true"
        >
          <i class="ri-more-2-fill"></i>
        </button>
      </div>
      <div v-else class="reader-top-actions">
        <button type="button" class="reader-nav-btn" aria-label="Listen settings" @click="openListenSettings">
          <i class="ri-more-2-fill"></i>
        </button>
      </div>
    </header>

    <div
      v-if="readerMode === 'listen'"
      class="reader-listen-view"
      :class="{ 'bg-blur': listenBlurEnabled, 'orb-mode': listenOrbMode, 'text-hidden': !listenTextVisible }"
    >
      <template v-if="book">
        <!-- Orb mode: a very light, unblurred wash of the narrator's orb in
             place of the book's cover backdrop. -->
        <div
          v-if="listenOrbMode && listenOrbBackground !== 'flat'"
          ref="listenOrbBgEl"
          class="listen-orb-bg"
          :class="[`is-${listenOrbBackground}`, `orb-${listenOrb.name}`]"
          :style="{ '--bleed-scale': orbBleedScale }"
          aria-hidden="true"
        >
          <video
            :key="`bg-${listenOrb.name}`"
            :src="listenOrb.video"
            :poster="listenOrb.poster"
            preload="auto"
            loop
            muted
            playsinline
            disablepictureinpicture
            @loadeddata="enforceOrbVideo"
            @canplay="enforceOrbVideo"
            @playing="enforceOrbVideo"
            @pause="enforceOrbVideo"
          ></video>
        </div>
        <div v-else-if="listenBlurEnabled" class="listen-bg" aria-hidden="true">
          <img :src="book.cover" alt="" @error="onCoverError($event, book.title)" />
          <div class="listen-bg-overlay"></div>
        </div>
        <!-- The narrator's orb; --voice (0–1, set per frame) follows their
             words and pauses. -->
        <div
          v-if="listenOrbMode"
          ref="listenOrbEl"
          class="listen-orb"
          :class="[`orb-${listenOrb.name}`, { speaking: orbNarrating, 'no-halo': !listenOrbHalo }]"
          :style="{ '--orb-poster': `url('${listenOrb.poster}')` }"
          role="img"
          :aria-label="activeNarratorName ? `${activeNarratorName}, narrator` : 'Narrator'"
        >
          <span v-if="listenOrbHalo" class="listen-orb-halo" aria-hidden="true"></span>
          <span v-if="listenOrbRing" class="listen-orb-ring" aria-hidden="true"></span>
          <span class="listen-orb-core">
            <video
              :key="listenOrb.name"
              :src="listenOrb.video"
              :poster="listenOrb.poster"
              preload="auto"
              loop
              muted
              playsinline
              disablepictureinpicture
              @loadeddata="enforceOrbVideo"
              @canplay="enforceOrbVideo"
              @playing="enforceOrbVideo"
              @pause="enforceOrbVideo"
            ></video>
          </span>
        </div>
        <div v-else class="listen-cover">
          <img
            :src="book.cover"
            :alt="`${book.title} cover`"
            @error="onCoverError($event, book.title)"
          />
        </div>
        <h2 class="listen-title">{{ book.title }}</h2>
        <p class="listen-byline">{{ listenByline }}</p>
        <div class="listen-summary">
          <span>{{ listenSummaryText }}</span>
          <button type="button" class="listen-summary-toggle" :aria-label="listenSummaryMode === 'remaining' ? 'Show listened time' : 'Show time left'" @click="listenSummaryMode = listenSummaryMode === 'remaining' ? 'listened' : 'remaining'">
            <i class="ri-expand-vertical-s-line"></i>
          </button>
        </div>

        <div class="listen-text">
          <Transition name="listen-sentence">
            <p
              v-if="listenSentenceWords.length"
              :key="listenSentenceKey"
              class="listen-text-inner listen-chunk active"
              aria-live="polite"
            >
              <!-- A real space between words (not a margin): without one the
                   line could only break inside a word ("hea / d"). -->
              <template v-for="word in listenSentenceWords" :key="`${listenDisplayChunkIndex}-${word.index}`">
                <span
                  class="listen-generated-word"
                  :class="word.state"
                  :aria-current="word.state === 'current' ? 'true' : undefined"
                >{{ word.text }}</span>{{ " " }}
              </template>
            </p>
          </Transition>
          <p v-if="!listenSentenceWords.length" class="listen-text-empty">
            No readable text on this {{ isPdfBook ? "page" : "chapter" }}.
          </p>
        </div>

        <button v-if="pageSyncSupported" type="button" class="listen-page-sync" @click="openPageSync">
          <i class="ri-file-search-line" aria-hidden="true"></i>
          Page Sync
        </button>

        <div class="listen-progress">
          <span>{{ listenBarElapsed }}</span>
          <input
            type="range"
            min="0"
            max="100"
            :value="listenBarProgress"
            :style="{ '--fill': `${listenBarProgress}%` }"
            :aria-label="`${listenBarScopeLabel} audio progress`"
            @input="seekListenBar(Number($event.target.value))"
          />
          <span>{{ listenOrbMode ? `−${listenBarRemaining}` : listenBarTotal }}</span>
        </div>

        <div class="listen-controls">
          <button
            type="button"
            class="listen-aux"
            aria-label="Playback speed"
            @click="cycleSpeed"
          >
            {{ speedLabel }}
          </button>
          <button type="button" class="listen-skip" :aria-label="`Back ${listenBackSeconds} seconds`" @click="skipSeconds(-listenBackSeconds)">
            <!-- A circular arrow with the interval inside it (both players). -->
            <svg class="listen-skip-icon" viewBox="0 0 32 32" aria-hidden="true">
              <path d="M16 5 A12 12 0 1 1 5.6 11" />
              <path d="M19.4 1.9 L16 5 L19.4 8.1" />
              <text x="16" y="20.6">{{ listenBackSeconds }}</text>
            </svg>
          </button>
          <button
            type="button"
            class="listen-play"
            aria-label="Play or pause"
            @click="toggleListenPlay"
          >
            <i :class="isPlaying ? 'ri-pause-fill' : 'ri-play-fill'"></i>
          </button>
          <button type="button" class="listen-skip" :aria-label="`Forward ${listenForwardSeconds} seconds`" @click="skipSeconds(listenForwardSeconds)">
            <svg class="listen-skip-icon" viewBox="0 0 32 32" aria-hidden="true">
              <path d="M16 5 A12 12 0 1 0 26.4 11" />
              <path d="M12.6 1.9 L16 5 L12.6 8.1" />
              <text x="16" y="20.6">{{ listenForwardSeconds }}</text>
            </svg>

          </button>
          <button
            type="button"
            class="listen-aux"
            aria-label="Choose narrator"
            @click="openNarrator"
          >
            <i class="ri-speak-line"></i>
          </button>
        </div>

        <div class="listen-page-nav">
          <button
            type="button"
            class="listen-page-step prev"
            :disabled="!listenPrevLabel"
            @click="stepListenPage(-1)"
          >
            <i class="ri-arrow-left-s-line"></i>
            {{ listenPrevLabel }}
          </button>
          <span class="listen-page-current">{{ listenCurrentLabel }}</span>
          <button
            type="button"
            class="listen-page-step next"
            :disabled="!listenNextLabel"
            @click="stepListenPage(1)"
          >
            {{ listenNextLabel }}
            <i class="ri-arrow-right-s-line"></i>
          </button>
        </div>
      </template>
    </div>

    <!-- One-time introduction to the Narrator Orb, the first time Listen opens. -->
    <ListenOrbIntroModal
      :open="readerMode === 'listen' && !!book && !appSettings.listenOrbIntroSeen"
      :orb-poster="listenOrb.poster"
      :cover-url="book?.cover || ''"
    />

    <Teleport to="body">
      <div v-if="pageSyncOpen" class="page-sync-overlay" role="dialog" aria-modal="true" aria-label="Page Sync camera">
        <video ref="pageSyncVideo" autoplay playsinline muted class="page-sync-video"></video>
        <div class="page-sync-shade" aria-hidden="true"><div ref="pageSyncFrame" class="page-sync-frame"></div></div>
        <div class="page-sync-top">
          <button type="button" aria-label="Close Page Sync" @click="closePageSync"><i class="ri-close-line"></i></button>
          <strong>Page Sync</strong>
        </div>
        <div class="page-sync-bottom">
          <p>Fit one printed page inside the purple frame</p>
          <button type="button" class="page-sync-shutter" aria-label="Capture page" :disabled="!pageSyncReady" @click="capturePageSync"></button>
          <button type="button" class="page-sync-upload" @click="pageSyncFile?.click()">Choose a photo</button>
        </div>
        <input ref="pageSyncFile" class="page-sync-file" type="file" accept="image/*" capture="environment" @change="onPageSyncFile" />
      </div>
      <div v-if="pageSyncWorking" class="page-sync-overlay page-sync-working" role="dialog" aria-modal="true" aria-label="Finding your page">
        <section class="page-sync-status">
          <i class="ri-file-search-line"></i>
          <h2>Finding your page</h2>
          <ol>
            <li v-for="(phase, index) in pageSyncPhases" :key="phase" :class="{ active: index === pageSyncPhase, done: index < pageSyncPhase }">
              <i :class="index < pageSyncPhase ? 'ri-check-line' : index === pageSyncPhase ? 'ri-loader-4-line page-sync-spin' : 'ri-circle-line'"></i>
              {{ phase }}
            </li>
          </ol>
        </section>
      </div>
      <div v-if="pageSyncError" class="page-sync-overlay page-sync-working" role="alertdialog" aria-modal="true" aria-label="Page Sync could not find the page">
        <section class="page-sync-status">
          <i class="ri-file-search-line"></i>
          <h2>Page not found</h2>
          <p>{{ pageSyncError }}</p>
          <button type="button" @click="pageSyncError = ''; openPageSync()">Try again</button>
          <button type="button" class="page-sync-dismiss" @click="pageSyncError = ''">Cancel</button>
        </section>
      </div>
    </Teleport>

    <main
      class="reader-mobile-content"
      :class="{
        'is-pdf-reader': isPdfRenderable,
      }"
    >
      <div v-if="loading || contentLoading" class="reader-state">
        <SkeletonLoader v-if="showLoadingSkeleton" variant="reader" />
      </div>

      <div v-else-if="!book" class="reader-state reader-error">
        <i class="ri-error-warning-line"></i>
        <h2>Book not found</h2>
      </div>

      <!-- First visit to Reflow: the PDF is being rebuilt as an EPUB. -->
      <div
        v-else-if="pdfFiguresLoading && !isPdfRenderable && !fullSections.length"
        class="reader-state reflow-preparing"
        role="status"
        aria-live="polite"
      >
        <div class="reflow-preparing-inner">
          <i class="ri-text-wrap"></i>
          <h2>Preparing Reflow</h2>
          <p>Rebuilding this PDF as a book that fits your screen. This only happens once.</p>
          <div class="reflow-progress" aria-hidden="true">
            <span :style="{ width: `${pdfFiguresProgress}%` }"></span>
          </div>
          <p class="hint">{{ pdfFiguresProgress }}%</p>
        </div>
      </div>

      <template v-else>
        <div
          v-if="isPdfRenderable"
          class="reader-mobile-pdf"
          @touchstart.passive="onPdfTouchStart"
          @touchmove.passive="onPdfTouchMove"
          @touchend="onPdfTouchEnd"
          @touchcancel="cancelPdfLongPress"
          @mouseup="onSelectionSettled"
          @click="onScrollTap"
          @contextmenu.prevent
        >
          <PdfViewer
            :ref="setPdfViewer"
            :src="pdfSource"
            :zoom="mobilePdfZoom"
            :width-inset="0"
            :manifest="pdfManifest"
            :active-chunk-id="activeTtsChunkIndex"
            :active-word="activeWordRange"
            @page-change="$emit('page-change', $event)"
            @loaded="$emit('pdf-loaded', $event)"
          />

          <!-- Long-press anywhere on a page to start narrating from it. A PDF
               page has no sentence to select the way EPUB text does, so the page
               itself is the unit the gesture targets. -->
          <Transition name="read-here">
            <div
              v-if="pdfReadHere.visible"
              class="read-here-menu"
              @touchstart.stop
              @touchend.stop
              @touchmove.stop
              :style="{ left: `${pdfReadHere.x}px`, top: `${pdfReadHere.y}px` }"
            >
              <button type="button" @click.stop="readFromPressedPage">
                <i class="ri-play-circle-line"></i>
                Read from page {{ pdfReadHere.page }}
              </button>
            </div>
          </Transition>
        </div>

        <div v-else-if="isPdfBook" class="reader-state reader-error">
          <i class="ri-file-pdf-2-line"></i>
          <p>
            This PDF was imported before original-page rendering was available.
          </p>
          <p class="hint">
            Re-upload the PDF once so Pages can display the document exactly
            as it is.
          </p>
        </div>

        <ReaderPagedEpub
          v-else-if="usePagedReader"
          ref="pagedRef"
          :book-id="book.id"
          :sections="fullSections"
          :sanitize-html="sanitizeHtml"
          :readable-chunks="readableChunks"
          :section-counts="sectionCounts"
          :active-chunk-index="activeTtsChunkIndex"
          :dormant="readerMode === 'listen'"
          :highlight-enabled="true"
          :geometry="pageGeometry"
          :layout-hash="layoutHash"
          :start-section="currentChapterIdx"
          :start-chunk="openToChunk"
          :start-position="readerRefs.resumeLocation?.value"
          @position-change="onPagedPosition"
          @long-press="onPagedLongPress"
          @toggle-chrome="toggleChrome"
          @selection-settled="onSelectionSettled"
          @annotation-tap="onAnnotationTap"
          @section-rendered="repaintAnnotations"
          @figure-tap="openFigureViewer"
        />

        <div
          v-else
          class="reader-mobile-chapters"
          :ref="setChaptersContainer"
          @touchend="onSelectionSettled"
          @mouseup="onSelectionSettled"
          @click="onScrollTap"
          @contextmenu.prevent
        >
          <section v-if="hasCover" id="ch-cover" class="reader-mobile-cover">
            <img :src="book.cover" :alt="`${book.title} cover`" @error="onCoverError($event, book.title)" />
            <h2>{{ book.title }}</h2>
            <p v-if="book.author">by {{ book.author }}</p>
          </section>

          <section
            v-for="(chapter, index) in chapterList"
            :key="index"
            :id="`ch-${index}`"
            class="reader-mobile-section"
          >
            <article
              v-if="chapter.html !== null && chapter.html !== undefined"
              class="reader-mobile-text epub-content"
              v-html="sanitizeHtml(chapter.html)"
            />
            <div
              v-else
              class="reader-section-placeholder"
              :data-section-placeholder="index"
              :style="{ height: `${placeholderHeight(index, chapter)}px` }"
            ></div>
          </section>

          <div
            v-if="!chapterList.length && !contentLoading"
            class="reader-state"
          >
            <i class="ri-book-open-line"></i>
            <p>No readable content found.</p>
            <p class="hint">Re-upload the book to enable in-app reading.</p>
          </div>
        </div>
      </template>
    </main>

    <!-- Resuming after turning to a different page: ask rather than guess. -->
    <div v-if="resumeChoice.visible" class="resume-overlay" role="presentation" @click="closeResumeChoice">
      <section
        class="resume-sheet"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="resume-title"
        @click.stop
      >
        <span class="sheet-grabber" aria-hidden="true"></span>
        <h2 id="resume-title">You've moved to a different page</h2>
        <p>Where would you like the narration to continue from?</p>
        <div class="resume-actions">
          <button type="button" class="resume-primary" @click="playFromShownPage">
            <i class="ri-play-circle-line"></i>
            Read from this page
          </button>
          <button type="button" class="resume-secondary" @click="resumeWhereLeftOff">
            <i class="ri-history-line"></i>
            Continue where I left off
          </button>
        </div>
      </section>
    </div>

    <ReaderSelectionMenu
      v-if="selectionMenu.visible"
      :x="selectionMenu.x"
      :y="selectionMenu.y"
      :active-color="selectionMenu.color"
      :can-remove="!!selectionMenu.existingId"
      :has-note="selectionMenu.hasNote"
      :start-on-colors="selectionMenu.startOnColors"
      @read="selectionRead"
      @copy="selectionCopy"
      @highlight="selectionHighlight"
      @dictionary="selectionDictionary"
      @note="openNoteEditor()"
      @remove="selectionRemove"
    />

    <ReaderNoteEditor
      v-if="noteEditor.visible"
      :quote="noteEditor.quote"
      :initial="noteEditor.initial"
      :existing="!!noteEditor.id"
      @close="closeNoteEditor"
      @save="saveNote"
      @delete="deleteNote"
    />

    <div v-show="readerMode === 'read' && !chromeHidden" class="reader-chapter-dock">
      <div class="chapter-pill">
        <button
          type="button"
          class="chapter-pill-step step-prev"
          aria-label="Previous page"
          @click="dockStep(-1)"
        >
          <i class="ri-arrow-left-s-line"></i>
        </button>
        <button
          type="button"
          class="chapter-pill-title"
          aria-label="Table of contents"
          @click="tocModalOpen = true"
        >
          {{ dockLabel }}
        </button>
        <button
          type="button"
          class="chapter-pill-step step-next"
          aria-label="Next page"
          @click="dockStep(1)"
        >
          <i class="ri-arrow-right-s-line"></i>
        </button>
      </div>
    </div>

    <button
      v-show="readerMode === 'read' && !chromeHidden"
      type="button"
      class="chapter-play"
      aria-label="Play chapter"
      @click="playFromHere"
    >
      <i :class="isPlaying ? 'ri-pause-fill' : 'ri-play-fill'"></i>
    </button>





    <!-- Brightness: a dimming layer over the whole reader, never touchable. -->
    <div
      v-if="dimOpacity"
      class="reader-dim-layer"
      aria-hidden="true"
      :style="{ opacity: dimOpacity }"
    ></div>

    <!-- Display settings: a sheet over the page, so every change shows on the
         book itself. Drag it up for the fine-tuning controls. -->
    <ReaderDisplaySheet
      :open="displayOpen"
      :theme="pageTheme"
      :is-pdf-document="isPdfDocument"
      :pdf-reflow-available="pdfReflowAvailable"
      @close="displayOpen = false"
      @search="openWordSearch"
    />

    <!-- Narrator picker (opened from the Listen controls or the top bar) -->
    <Teleport to="body">
      <div v-if="narratorOpen" class="reader-media-layer" :class="{ 'tablet-narrator-layer': tabletMode }">
        <button
          class="reader-media-backdrop"
          type="button"
          aria-label="Close narrator picker"
          @click="narratorOpen = false"
        ></button>
        <section
          class="reader-media-sheet reader-narrator-sheet"
          :class="readerTheme"
          :style="tabletMode ? narratorMenuStyle : undefined"
          role="dialog"
          aria-modal="true"
          aria-label="Choose narrator"
        >
          <div class="sheet-grabber"></div>
          <header class="narrator-head">
            <div class="narrator-head-copy">
              <h2>Narrator</h2>
              <p>{{ activeNarratorName ? `Reading as ${activeNarratorName}` : 'Choose who reads to you' }}</p>
            </div>
            <button type="button" class="narrator-close" aria-label="Close narrator picker" @click="narratorOpen = false">
              <i class="ri-close-line" aria-hidden="true"></i>
            </button>
          </header>

          <!-- One dropped fetch flips narration to the phone's own voices for
               the rest of the session, with no way back. This is the way back. -->
          <!-- An inline notice, as iOS shows a lost connection: what happened on
               the left, a plain blue action on the right. -->
          <div v-if="useOfflineVoice" class="retry-online-voices" role="status">
            <span class="retry-icon" aria-hidden="true"><i class="ri-wifi-off-line"></i></span>
            <span class="retry-copy">
              <strong>Online voices unavailable</strong>
              <small>Reading with voices on this phone.</small>
            </span>
            <button
              type="button"
              class="retry-action"
              :disabled="retryingOnlineVoices"
              :aria-label="retryingOnlineVoices ? 'Checking Edge voices…' : 'Try Edge voices again'"
              @click="retryNaturalVoices"
            >
              <i v-if="retryingOnlineVoices" class="ri-loader-4-line spin" aria-hidden="true"></i>
              <span v-else>Try Again</span>
            </button>
          </div>

          <div class="voice-list" role="listbox" aria-label="Narrator voices">
            <section v-for="group in narratorGroups" :key="group.id" class="voice-group" :aria-label="group.label || 'Narrators'">
              <p v-if="group.label" class="voice-group-title">{{ group.label }}</p>
              <div v-for="voice in group.voices" :key="voice.id" class="voice-row" :class="{ active: voice.id === activeVoiceId }">
                <button
                  type="button"
                  class="voice-option"
                  :class="{ active: voice.id === activeVoiceId, 'needs-download': needsDownload(voice.id) }"
                  role="option"
                  :aria-selected="voice.id === activeVoiceId"
                  @click="chooseNarrator(voice.id)"
                >
                  <span class="voice-avatar" :class="voicePortrait(voice.id) ? 'has-portrait' : `tone-${voiceTone(voice.id)}`" aria-hidden="true">
                    <img v-if="voicePortrait(voice.id)" :src="voicePortrait(voice.id)" alt="" loading="lazy" decoding="async" />
                    <template v-else>{{ voiceParts(voice.name).first.charAt(0) }}</template>
                    <img v-if="voiceFlag(voice)" class="voice-flag" :src="`/images/Flags/thumbs/${voiceFlag(voice)}.webp`" alt="" />
                  </span>
                  <span class="voice-text">
                    <span class="voice-label">
                      {{ voiceParts(voice.name).first }}
                      <i v-if="featuredNarrators.has(voice.id)" class="ri-verified-badge-fill voice-verified" aria-label="Recommended narrator"></i>
                    </span>
                    <span class="voice-meta">
                      <span v-if="voiceFlag(voice)" class="sr-only">{{ FLAG_NAMES[voiceFlag(voice)] }} · </span>{{ voiceMeta(voice) }}
                    </span>
                  </span>
                  <i v-if="voice.id === activeVoiceId" class="ri-check-line voice-check" aria-hidden="true"></i>
                </button>
                <!-- On-device narrators are not bundled with the app: each is a
                     one-time download, started here. -->
                <button
                  v-if="needsDownload(voice.id)"
                  type="button"
                  class="voice-download"
                  :disabled="!!localVoiceDownloading && localVoiceDownloading !== voice.id"
                  :aria-label="localVoiceDownloading === voice.id ? `Downloading ${voice.name}` : `Download ${voice.name} (${voiceDownloadSize(voice.id)} MB)`"
                  @click="startVoiceDownload(voice.id)"
                >
                  <template v-if="localVoiceDownloading === voice.id">
                    <i class="ri-loader-4-line spin" aria-hidden="true"></i>
                    <span>{{ voiceDownloadPercent(voice.id) }}</span>
                  </template>
                  <template v-else>
                    <i class="ri-download-2-line" aria-hidden="true"></i>
                    <span>{{ voiceDownloadSize(voice.id) }} MB</span>
                  </template>
                </button>
              </div>
            </section>
          </div>
        </section>
      </div>
    </Teleport>

    <!-- Table of contents: tap the chapter pill to jump anywhere in the book. -->
    <Teleport to="body">
      <div v-if="tocModalOpen" class="reader-media-layer">
        <button
          class="reader-media-backdrop"
          type="button"
          aria-label="Close contents"
          @click="tocModalOpen = false"
        ></button>
        <section
          class="reader-media-sheet reader-toc-sheet"
          :class="readerTheme"
          role="dialog"
          aria-modal="true"
          aria-label="Table of contents"
        >
          <div class="sheet-grabber"></div>
          <h2>Contents</h2>

          <div v-if="tocItems.length" class="toc-list" role="listbox" aria-label="Chapters">
            <button
              v-for="(item, i) in tocItems"
              :key="`${item.type || 'chapter'}-${item.page ?? item.index}-${i}`"
              type="button"
              class="toc-item"
              :class="{ active: isTocItemActive(item) }"
              role="option"
              :aria-selected="isTocItemActive(item)"
              @click="chooseTocItem(item)"
            >
              <span class="toc-item-title">{{ item.title }}</span>
              <i v-if="isTocItemActive(item)" class="ri-check-line"></i>
            </button>
          </div>
          <p v-else class="toc-empty">This book has no table of contents.</p>
        </section>
      </div>
    </Teleport>

    <!-- Offscreen page-map measurer: lays out one section at a time with the
         exact reader geometry so global page numbers match the visible pages. -->
    <div v-if="!isPdfBook" class="page-map-measurer" aria-hidden="true">
      <div ref="measureHostRef" class="paged-viewport">
        <div ref="measureContentRef" class="paged-content paged-text" :style="measureStyle"></div>
      </div>
      <!-- Single-column measurer for the SCROLL reader: gives each section its
           real rendered height so placeholders reserve exact space and a fast
           fling can't reveal an un-sized gap. -->
      <div
        ref="heightMeasureRef"
        class="scroll-height-measurer reader-mobile-text epub-content"
        :style="heightMeasureStyle"
      ></div>
    </div>

    <ReaderFigureViewer
      v-if="figureViewer.open"
      :figures="allFigureSources"
      :start-index="figureViewer.index"
      @close="closeFigureViewer"
    />
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { registerPlugin } from "@capacitor/core";
import {
  isLocalTtsVoice,
  LOCAL_TTS_VOICES,
  localSpeechStatus,
  localVoiceDownloading,
  localVoicesInstalled,
  refreshLocalVoices,
  downloadLocalVoice,
} from '~/composables/tts/localTtsDriver';
import { findPageSyncMatch } from "~/composables/usePageSyncMatch";
import { onCoverError } from "~/composables/useCoverFallback";
import { useNarratorActivity } from "~/composables/useNarratorActivity";
import ListenOrbIntroModal from "~/components/mobile/ListenOrbIntroModal.vue";
import { narratorOrb } from "~/utils/narratorOrbs";
import { offeredDeviceVoices } from "~/composables/tts/nativeSpeech";
import { shouldAskWhereToResume } from "~/composables/useResumePrompt";
import { firstChunkForPage, pageForChunk } from "~/composables/usePdfManifest";
import PdfViewer from "~/components/shared/PdfViewer.vue";
import SkeletonLoader from "~/components/shared/SkeletonLoader.vue";
import { formatDuration, useTTS } from "~/composables/useTTS";
import { estimatedListenTimeline, scopedListenProgress } from "~/composables/useListenProgress";
import { isNativeCapacitorPlatform } from "~/composables/useNativePlatform";
import { usePagesSettings } from "~/composables/usePagesSettings";
import { wrapSectionHtml, collectChunkSpans } from "~/composables/useChunkSpans";
import {
  readerFontStack,
  readerPrefsLayoutHash,
  useMobileReaderPrefs,
} from "~/composables/useMobileReaderPrefs";
import {
  firstChunkOnPage,
  globalPageFor,
  locateGlobalPage,
  pageMapCacheKey,
  readPageMapCache,
  totalPagesInMap,
  writePageMapCache,
} from "~/composables/useEpubPageMap";
import { useToast } from "~/composables/useToast";
import {
  anchorFromSelection,
  clearAnnotationMarks,
  deleteAnnotation,
  loadAnnotations,
  paintAnnotations,
  saveAnnotation,
  useAnnotations,
} from "~/composables/useAnnotations";
import ReaderFigureViewer from "./ReaderFigureViewer.vue";
import ReaderPagedEpub from "./ReaderPagedEpub.vue";
import ReaderDisplaySheet from "./ReaderDisplaySheet.vue";
import ReaderNoteEditor from "./ReaderNoteEditor.vue";
import ReaderSelectionMenu from "./ReaderSelectionMenu.vue";

const props = defineProps({
  tabletMode: { type: Boolean, default: false },
  readerRefs: { type: Object, required: true },
  readerTheme: { type: String, default: "light" },
  book: { type: Object, default: null },
  loading: { type: Boolean, default: false },
  contentLoading: { type: Boolean, default: false },
  isPdfRenderable: { type: Boolean, default: false },
  isPdfBook: { type: Boolean, default: false },
  pdfSource: { type: null, default: null },
  zoomLevel: { type: Number, default: 1 },
  narrationCompatible: { type: Boolean, default: true },
  pdfManifest: { type: Object, default: null },
  activeTtsChunkIndex: { type: Number, default: -1 },
  activeWordRange: { type: Object, default: null },
  hasCover: { type: Boolean, default: false },
  chapterList: { type: Array, default: () => [] },
  currentChapterIdx: { type: Number, default: 0 },
  currentPdfPage: { type: Number, default: 1 },
  totalPages: { type: Number, default: 0 },
  tocPosition: { type: Object, default: null },
  currentChapterTitle: { type: String, default: "" },
  sanitizeHtml: { type: Function, required: true },
  resolveChunkAtPoint: { type: Function, default: null },
  prewarmChunk: { type: Function, default: null },
  prebufferNarration: { type: Function, default: null },
  // Flat readable-chunk texts (TTS playback order) + per-section counts, so the
  // Listen view can show the sentences of the page/chapter being narrated.
  readableChunks: { type: Array, default: () => [] },
  sectionCounts: { type: Array, default: () => [] },
  // Complete section list ({ title, html }) for the paged renderer and the
  // page-map measurer — unlike chapterList, never windowed to placeholders.
  fullSections: { type: Array, default: () => [] },
  // Table-of-contents entries for the jump modal. EPUB: { title, index }.
  // PDF: { title, page, type: 'pdf' }.
  tocItems: { type: Array, default: () => [] },
  // >= 0 when "Open in book" was used from a highlight or note: land on that
  // chunk instead of the reader's last saved position.
  openToChunk: { type: Number, default: -1 },
  // The PDF has a text layer, so Reflow can be offered. False for scans.
  pdfReflowAvailable: { type: Boolean, default: false },
  // Figures are cropped out of the rendered pages the first time Reflow is
  // opened, which takes a moment on a long document — so it is narrated.
  pdfFiguresLoading: { type: Boolean, default: false },
  pdfFiguresProgress: { type: Number, default: 0 },
});

const emit = defineEmits([
  "back",
  "open-toc",
  "page-change",
  "pdf-loaded",
  "read-current-position",
  "read-from-chunk",
  "previous-chapter",
  "next-chapter",
  "mount-section",
  "position-change",
  "go-to-section",
  "jump-to-toc",
  "page-sync",
  "mode-change",
]);

const route = useRoute();

const {
  ttsBook,
  ttsStatus,
  ttsChunkIdx,
  ttsChapterBoundaries,
  ttsSpeed,
  ttsVoices,
  ttsVoiceId,
  ttsNativeVoices,
  ttsNativeVoiceIdx,
  ttsUsingDeviceVoice,
  ttsPlayingChunkIdx,
  ttsPlayingChunkText,
  ttsWordIdx,
  ttsBoundaries,
  ttsPlaybackClock,
  togglePlay,
  skipSeconds,
  seekToProgress,
  seekToChunk,
  setSpeed,
  setVoice,
  loadDeviceVoices,
  retryOnlineVoices,
  setNativeVoice,
} = useTTS();

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2];



const voicePickerOpen = ref(false);
const narratorOpen = ref(false);
const narratorMenuStyle = ref({});
// Opened from the Listen controls or the reading page's top bar; on tablets
// the menu hangs from whichever button was pressed.
const openNarrator = (event) => {
  const button = event?.currentTarget;
  if (props.tabletMode && button) {
    const rect = button.getBoundingClientRect();
    const height = Math.min(460, window.innerHeight - 24);
    const openAbove = window.innerHeight - rect.bottom < height && rect.top > window.innerHeight - rect.bottom;
    narratorMenuStyle.value = {
      position: 'fixed',
      top: `${openAbove ? Math.max(12, rect.top - height - 8) : Math.min(window.innerHeight - height - 12, rect.bottom + 8)}px`,
      left: `${Math.max(12, Math.min(window.innerWidth - 332, rect.right - 320))}px`,
    };
  }
  narratorOpen.value = true;
};
const listenTextVisible = ref(true);
const retryingOnlineVoices = ref(false);
const tocModalOpen = ref(false);

// ── Table of contents ───────────────────────────────────────────────────────
// The active entry is the last chapter/page at or before the reading position.
const activeTocChapter = computed(() => {
  let active = -1;
  for (const item of props.tocItems) {
    if (item.type === "pdf") continue;
    if (Number(item.index) <= props.currentChapterIdx) active = Number(item.index);
    else break;
  }
  return active;
});

const isTocItemActive = (item) => {
  if (item.type === "pdf") return props.currentPdfPage === item.page;
  // The reader marks the entry being read (chapters can start mid-section).
  if (typeof item.active === "boolean") return item.active;
  return Number(item.index) === activeTocChapter.value;
};

const chooseTocItem = (item) => {
  tocModalOpen.value = false;
  emit("jump-to-toc", item);
};
const isOffline = ref(false);

// ── Display preferences + paged reading (ReadEra-style) ─────────────────────

const { prefs } = useMobileReaderPrefs();
const usePagedReader = computed(() => !props.isPdfBook && prefs.value.readingMode === "page");

// `isPdfBook` means "render as a fixed page" — a reflowed PDF is false there,
// because it reads through the EPUB surfaces. The PDF-view control needs the
// FILE's format instead, so it stays on screen once Reflow is chosen.
const isPdfDocument = computed(() => String(props.book?.format || "").toLowerCase() === "pdf");
const layoutHash = computed(() => `${readerPrefsLayoutHash(prefs.value)}|${prefs.value.pdfViewMode}|${props.sectionCounts.join(",")}`);

// The page colour a reader picked wins over the app theme: Night is dark even
// in a light app, Paper and Sepia are light even in a dark one.
const pageTheme = computed(() => {
  if (prefs.value.background === "night") return "dark";
  if (prefs.value.background === "paper" || prefs.value.background === "sepia") return "light";
  return props.readerTheme;
});

// Brightness below 100% is a black layer over the reader. The same opacity is
// handed to the system-bar sync so the status and navigation bars dim with it.
const dimOpacity = computed(() => (
  readerMode.value === "read" && prefs.value.brightness < 100
    ? Math.round(((100 - prefs.value.brightness) / 100) * 0.8 * 1000) / 1000
    : 0
));

// On a wide landscape tablet or laptop window the page margin alone would let a
// line run 200 characters across the screen. The margin grows instead, so a line
// never passes ~38 font-sizes (about 70-75 characters); on a phone the reader's
// own margin is always the larger value and nothing changes.
const READER_MAX_MEASURE_EMS = 38;
const readerStyleVars = computed(() => ({
  "--mr-margin": `max(${prefs.value.pageMargin}px, calc((100vw - ${prefs.value.fontSize * READER_MAX_MEASURE_EMS}px) / 2))`,
  "--mr-letter-spacing": `${(2 + prefs.value.letterSpacing) / 1000}em`,
  "--mr-font-size": `${prefs.value.fontSize}px`,
  "--mr-font-family": readerFontStack(prefs.value.fontFamily),
  "--mr-font-weight": String(prefs.value.fontWeight),
  "--mr-line-height": String(prefs.value.lineSpacing),
  "--mr-text-align": prefs.value.textAlign,
}));

const pagedRef = ref(null);
const pagedPos = ref({ section: 0, pageInSection: 0, sectionPages: 1 });

watch(pagedRef, (el) => {
  if (props.readerRefs?.pagedRef) {
    props.readerRefs.pagedRef.value = el;
  }
}, { immediate: true });

const goToChunk = (chunkIdx) => pagedRef.value?.goToChunk?.(chunkIdx);
defineExpose({ pagedRef, goToChunk });

const onPagedPosition = (pos) => {
  pagedPos.value = pos;
  hideSelectionMenu();
  emit("position-change", pos);
};

// The paged reader still reports its own long-press, but the browser now owns
// selection there too — this only pre-warms the audio for the sentence under
// the finger so "Read from here" is instant if the user picks it.
const onPagedLongPress = ({ chunkIdx }) => {
  props.prewarmChunk?.(chunkIdx);
};

// TOC / parent navigation lands here as a currentChapterIdx change.
watch(() => props.currentChapterIdx, (idx) => {
  if (!usePagedReader.value || !Number.isFinite(idx)) return;
  if (idx !== pagedPos.value.section) pagedRef.value?.goToSection(idx);
});

// ── Page geometry (shared by the visible pages and the offscreen measurer) ──

const measureHostRef = ref(null);
const measureContentRef = ref(null);
const heightMeasureRef = ref(null);

// The scroll reader lays text out at the full content width (no columns), so the
// height measurer matches that width and the reader's typography.
const heightMeasureStyle = computed(() => ({
  width: `${pageGeometry.value.width}px`,
}));
const pageGeometry = ref({ width: 320, height: 480, gap: 40 });

const measureStyle = computed(() => ({
  columnWidth: `${pageGeometry.value.width}px`,
  columnGap: `${pageGeometry.value.gap}px`,
}));

// Margins change the text width, so the page geometry (and with it the page
// map, keyed on layoutHash) has to be measured again.
// The font size counts too: on wide screens it sets the line-length cap.
watch(() => [prefs.value.pageMargin, prefs.value.fontSize], () => nextTick(() => updatePageGeometry()));

const updatePageGeometry = () => {
  const host = measureHostRef.value;
  if (!host) return;
  const width = Math.max(120, Math.floor(host.clientWidth));
  const height = Math.max(160, Math.floor(host.clientHeight));
  if (width !== pageGeometry.value.width || height !== pageGeometry.value.height) {
    pageGeometry.value = { width, height, gap: 40 };
  }
};

// ── Whole-book page map ─────────────────────────────────────────────────────
//
// Measured offscreen, one section per idle slice, with the exact reader
// geometry — so "Page 214" is a real page, not an estimate. Cached per
// book + viewport + typography; reopening a book is instant.

const pageMap = ref(null);
let _pageMapToken = 0;

// How often the in-progress page map is published to the template. See the
// publish site in buildPageMap for why this isn't every section.
const PAGE_MAP_PUBLISH_EVERY = 8;

// One slice of the measurer lays out an entire chapter twice and then forces
// layout to read it back — hundreds of milliseconds of blocking main thread on
// a long book. requestIdleCallback's `timeout` makes the browser run it even
// when the thread is busy, and "busy" is precisely when the reader is being
// scrolled, long-pressed or tapped. So measuring stands down while the reader
// is under the finger, and for a beat afterwards.
//
// This is what made the reader feel like it was hanging: nothing was stuck, the
// measurer was simply taking the thread back every half second.
const INTERACTION_QUIET_MS = 700;
let _lastInteractionAt = 0;

const noteInteraction = () => {
  _lastInteractionAt = Date.now();
};

const _idleSlice = () => new Promise((resolve) => {
  const run = () => {
    const quietFor = Date.now() - _lastInteractionAt;
    if (quietFor < INTERACTION_QUIET_MS) {
      setTimeout(run, INTERACTION_QUIET_MS - quietFor);
      return;
    }
    resolve();
  };
  if (typeof requestIdleCallback === "function") {
    requestIdleCallback(run, { timeout: 1200 });
  } else {
    setTimeout(run, 40);
  }
});

const buildPageMap = async () => {
  const token = ++_pageMapToken;
  pageMap.value = null;
  if (props.isPdfBook || !import.meta.client) return;
  const sections = props.fullSections || [];
  if (!sections.length || !props.book?.id) return;
  const { width, height, gap } = pageGeometry.value;
  if (width < 140 || height < 200) return;

  const key = pageMapCacheKey(props.book.id, {
    width,
    height,
    layoutHash: layoutHash.value,
    sectionCount: sections.length,
  });
  const cached = readPageMapCache(key);
  if (cached) {
    pageMap.value = cached;
    return;
  }

  const el = measureContentRef.value;
  const heightEl = heightMeasureRef.value;
  if (!el) return;

  const counts = [];
  const heights = new Array(sections.length).fill(0);
  const chunkPages = new Array((props.readableChunks || []).length).fill(null);
  const stride = width + gap;
  let base = 0;

  for (let index = 0; index < sections.length; index += 1) {
    await _idleSlice();
    if (token !== _pageMapToken) return;

    const html = props.sanitizeHtml(sections[index]?.html || "");
    const chunkBase = sectionStartChunkLocal(index);
    const count = (props.sectionCounts || [])[index] || 0;
    // Same offscreen wrapping the readers use (and share through its cache).
    el.innerHTML = count > 0
      ? wrapSectionHtml(html, (props.readableChunks || []).slice(chunkBase, chunkBase + count), chunkBase)
      : html;
    const spans = new Map();
    collectChunkSpans(el, (chunkIdx, span) => spans.set(chunkIdx, span));

    const pagesInSection = Math.max(1, Math.round((el.scrollWidth + gap) / stride));
    for (const [chunkIdx, span] of spans) {
      chunkPages[chunkIdx] = base + Math.max(
        0,
        Math.min(pagesInSection - 1, Math.floor((span.offsetLeft + 2) / stride)),
      );
    }
    counts.push(pagesInSection);
    base += pagesInSection;

    // Real single-column height for the scroll reader's placeholder.
    if (heightEl) {
      heightEl.innerHTML = html;
      heights[index] = Math.max(120, Math.round(heightEl.offsetHeight));
    }

    // Publish progress so page numbers (and reserved heights) appear as soon as
    // the reading position has been measured, not only when the book is done.
    //
    // In batches, though: placeholderHeight() reads pageMap from the template,
    // so every publish re-renders the entire section list. Publishing after
    // each of a long book's sections made measuring the page map quadratic, and
    // it competes for the same idle slices as section mounting.
    if (index % PAGE_MAP_PUBLISH_EVERY === 0) {
      pageMap.value = { counts: counts.slice(), chunkPages, heights: heights.slice() };
    }
  }

  el.innerHTML = "";
  if (heightEl) heightEl.innerHTML = "";
  pageMap.value = { counts, chunkPages, heights };
  writePageMapCache(key, pageMap.value);
};

watch(
  () => [
    props.book?.id,
    props.fullSections,
    layoutHash.value,
    pageGeometry.value.width,
    pageGeometry.value.height,
  ],
  () => { buildPageMap(); },
);

const pageMapTotal = computed(() => {
  const counts = pageMap.value?.counts;
  if (!counts || counts.length < (props.fullSections || []).length) return null;
  return totalPagesInMap(counts);
});

// Scroll-mode placeholder height: the section's REAL measured height once the
// measurer has reached it, falling back to the parent's text-length estimate.
// Exact heights keep the scroll position stable (no jump on mount) and let the
// eager mounter target the right sections during a fast fling.
const placeholderHeight = (index, chapter) => {
  const measured = pageMap.value?.heights?.[index];
  if (Number.isFinite(measured) && measured > 0) return measured;
  return chapter?.estHeight || 600;
};

const pagedGlobalPage = computed(() => {
  if (!usePagedReader.value) return null;
  const counts = pageMap.value?.counts;
  if (!counts) return null;
  return globalPageFor(counts, pagedPos.value.section, pagedPos.value.pageInSection);
});

// ── Chapter dock ────────────────────────────────────────────────────────────

const dockStep = (delta) => {
  if (usePagedReader.value) {
    if (delta < 0) pagedRef.value?.prevPage();
    else pagedRef.value?.nextPage();
    return;
  }
  emit(delta < 0 ? "previous-chapter" : "next-chapter");
};

// Keyboard page turns for paged reading on a tablet keyboard or laptop. Scroll
// mode keeps the browser's own arrow and space scrolling, and typing in a note,
// search or other field is never intercepted.
const PAGE_FORWARD_KEYS = new Set(["ArrowRight", "PageDown", " "]);
const PAGE_BACK_KEYS = new Set(["ArrowLeft", "PageUp"]);
const onPageKeydown = (event) => {
  if (!usePagedReader.value || readerMode.value !== "read") return;
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
  const target = event.target;
  if (target?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(target?.tagName)) return;
  const back = PAGE_BACK_KEYS.has(event.key) || (event.key === " " && event.shiftKey);
  if (!back && !PAGE_FORWARD_KEYS.has(event.key)) return;
  event.preventDefault();
  if (back) pagedRef.value?.prevPage();
  else pagedRef.value?.nextPage();
};
onMounted(() => window.addEventListener("keydown", onPageKeydown));
onUnmounted(() => window.removeEventListener("keydown", onPageKeydown));

const dockLabel = computed(() => {
  if (!usePagedReader.value) return chapterLabel.value;
  const globalPage = pagedGlobalPage.value;
  if (globalPage !== null) {
    const total = pageMapTotal.value;
    return total ? `Page ${globalPage + 1} / ${total}` : `Page ${globalPage + 1}`;
  }
  return `Page ${pagedPos.value.pageInSection + 1} / ${pagedPos.value.sectionPages}`;
});

// On the native app, an offline device can't reach Edge cloud voices — narration
// falls back to the phone's built-in voices. When offline the picker therefore
// lists the REAL device narrators (from the OS TTS engine), not Edge models the
// device can't reach.
//
// navigator.onLine alone was not enough: an Android WebView reports `true` for
// any network interface, so a phone on Wi-Fi with no working internet kept
// being offered Edge voices it could never load. ttsUsingDeviceVoice is the
// ground truth — the engine sets it when narration actually comes out of the
// phone's own TTS engine.
const OFFLINE_VOICE = { id: "__offline_device__", name: "Phone voice (online when available)" };
const useOfflineVoice = computed(() => (
  isNativeCapacitorPlatform() && !isLocalTtsVoice(ttsVoiceId.value) && (isOffline.value || ttsUsingDeviceVoice.value)
));

// Device voices as picker options: id "native:<index>" into ttsNativeVoices.
// Restricted to the three English locales the reader offers, and listing every
// variant each ships rather than one per name — see offeredDeviceVoices.
const deviceVoiceOptions = computed(() => [
  { id: "native:-1", name: OFFLINE_VOICE.name },
  ...offeredDeviceVoices(ttsNativeVoices.value).map((voice) => ({
    id: `native:${voice.index}`,
    name: voice.name,
  })),
]);

const displayVoices = computed(() => (useOfflineVoice.value ? [...ttsVoices.value.filter(v => isLocalTtsVoice(v.id)), ...deviceVoiceOptions.value] : ttsVoices.value));
// Only the two on-device narrators are starred.
// Opening a book usually takes well under a third of a second. A skeleton
// flashed for that long reads as flicker; show the plain page until loading is
// genuinely slow.
const showLoadingSkeleton = ref(false);
let skeletonTimer = null;
watch(
  () => props.loading || props.contentLoading,
  (busy) => {
    clearTimeout(skeletonTimer);
    showLoadingSkeleton.value = false;
    if (busy) skeletonTimer = setTimeout(() => { showLoadingSkeleton.value = true; }, 350);
  },
  { immediate: true },
);
onUnmounted(() => clearTimeout(skeletonTimer));

const featuredNarrators = new Set(['pocket:charles', 'kokoro:af_nicole']);

// Narrator picker: the narrators in one untitled list, on-device ones first
// (each row already says whether it works offline). The phone's own voices,
// which only appear as the offline fallback, keep a labelled group of their own.
const narratorGroups = computed(() => {
  const local = [], online = [], device = [];
  for (const voice of displayVoices.value) {
    if (isLocalTtsVoice(voice.id)) local.push(voice);
    else if (String(voice.id).startsWith("native:")) device.push(voice);
    else online.push(voice);
  }
  return [
    { id: "narrators", label: "", voices: [...local, ...online] },
    { id: "device", label: "Phone Voices", voices: device },
  ].filter((group) => group.voices.length);
});
// "Liam (Canada)" → { first: "Liam", region: "Canada" }.
const voiceParts = (name) => {
  const match = /^(.*?)\s*\(([^)]+)\)\s*$/.exec(String(name || ""));
  return match ? { first: match[1], region: match[2] } : { first: String(name || "Voice"), region: "" };
};
const voiceTone = (id) => {
  let hash = 0;
  for (const char of String(id)) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash % 5;
};
// Portraits and nationality flags for the named narrators (public/images,
// shrunk to thumbs/ for the 44px avatar). Phone voices keep a lettered avatar.
const NARRATOR_PORTRAITS = Object.freeze({
  "en-CA-LiamNeural": "liam", "en-US-EmmaNeural": "emma", "en-US-AvaNeural": "ava",
  "en-US-BrianNeural": "brain", "en-US-AndrewNeural": "andrew", "en-GB-HollieNeural": "hollie",
  "en-GB-OliverNeural": "oliver", "en-AU-NatashaNeural": "natasha",
  "pocket:charles": "charles", "kokoro:af_nicole": "nicole",
});
const NARRATOR_FLAGS = Object.freeze({ US: "us", UK: "uk", Canada: "ca", AU: "au" });
const FLAG_NAMES = Object.freeze({ us: "United States", uk: "United Kingdom", ca: "Canada", au: "Australia" });
// Each online narrator's character, word for word from the VoicePersonalities
// tags in Microsoft's Edge read-aloud voice list (the same service that speaks
// them). The on-device narrators (Charles: Kyutai Pocket TTS, from the VCTK
// corpus; Nicole: Kokoro) have no published description; theirs were chosen
// by the app's author.
const NARRATOR_PERSONALITIES = Object.freeze({
  "pocket:charles": ["Deep", "Mature"],
  "kokoro:af_nicole": ["Calm", "Soothing"],
  "en-CA-LiamNeural": ["Friendly", "Positive"],
  "en-US-EmmaNeural": ["Cheerful", "Clear", "Conversational"],
  "en-US-AvaNeural": ["Expressive", "Caring", "Pleasant", "Friendly"],
  "en-US-BrianNeural": ["Approachable", "Casual", "Sincere"],
  "en-US-AndrewNeural": ["Warm", "Confident", "Authentic", "Honest"],
  "en-GB-HollieNeural": ["Friendly", "Positive"],
  "en-GB-OliverNeural": ["Friendly", "Positive"],
  "en-AU-NatashaNeural": ["Friendly", "Positive"],
});
const voicePortrait = (id) => (NARRATOR_PORTRAITS[id] ? `/images/Narrators/thumbs/${NARRATOR_PORTRAITS[id]}.webp` : "");
const voiceFlag = (voice) => NARRATOR_FLAGS[voiceParts(voice.name).region] || "";
const voiceMeta = (voice) => {
  if (isLocalTtsVoice(voice.id) && localVoiceDownloading.value === voice.id) return "Downloading…";
  if (String(voice.id).startsWith("native:")) return voice.id === "native:-1" ? "Automatic · best match on this phone" : "Built into your phone";
  return (NARRATOR_PERSONALITIES[voice.id] || []).join(" · ");
};
const activeNarratorName = computed(() => {
  const voice = displayVoices.value.find((item) => item.id === activeVoiceId.value);
  return voice ? voiceParts(voice.name).first : "";
});

// A local narrator needs its one-time download until the device confirms it is
// installed. Before the first answer arrives the button stays hidden rather
// than flashing a download prompt for a voice that is already there.
const needsDownload = (voiceId) => (
  isLocalTtsVoice(voiceId) && localVoicesInstalled.value?.[voiceId] === false
);
const voiceDownloadSize = (voiceId) => LOCAL_TTS_VOICES.find((voice) => voice.id === voiceId)?.downloadMB ?? '';
const voiceDownloadPercent = (voiceId) => {
  const status = localSpeechStatus.value;
  if (status?.voice !== voiceId) return '…';
  if (status.phase === 'installing') return 'Installing';
  return `${Math.max(0, Math.min(100, Number(status.percent) || 0))}%`;
};

// Downloads, then (if the user picked this narrator to listen with) switches
// to it once it is ready.
let selectAfterDownload = null;
const startVoiceDownload = async (voiceId) => {
  const voice = LOCAL_TTS_VOICES.find((item) => item.id === voiceId);
  try {
    await downloadLocalVoice(voiceId);
    addToast(`${voice?.name || "Voice"} downloaded. It now works offline.`, "success");
    if (selectAfterDownload === voiceId) applyVoiceChoice(voiceId);
  } catch (error) {
    addToast(`${voice?.name || "Voice"} could not be downloaded. Check your connection and free storage, then try again.`, "error");
  } finally {
    if (selectAfterDownload === voiceId) selectAfterDownload = null;
  }
};

watch(narratorOpen, (open) => { if (open) void refreshLocalVoices(); });

onMounted(() => { void refreshLocalVoices(); });
const activeVoiceId = computed(() =>
  useOfflineVoice.value ? `native:${ttsNativeVoiceIdx.value}` : ttsVoiceId.value,
);
let lastScrollY = 0;
const isPlaying = computed(
  () => props.narrationCompatible && ttsBook.value?.id === props.book?.id && ttsStatus.value === "playing",
);

// The orb follows the SOUND: this book's narration playing, whatever reading
// surface or format the narration was started from. isPlaying also requires
// the chunks to be compatible with the open view (a PDF narrated as reflow
// and opened in original view is not) — that left the orb still and its pulse
// pinned to zero while the narrator was plainly reading. Ids compare as
// strings: a restored session can carry the other type.
const orbNarrating = computed(() => (
  ttsStatus.value === "playing"
  && ttsBook.value?.id !== undefined && props.book?.id !== undefined
  && String(ttsBook.value.id) === String(props.book.id)
));

// 1.0 means "the page fills the screen width". It used to be hardcoded, and the
// viewer additionally trimmed a fixed 32px on top of this container's padding,
// so a PDF page rendered at roughly 86% of the screen and looked zoomed out.
const mobilePdfZoom = computed(() => prefs.value.pdfZoom || 1);

const chapterLabel = computed(() => {
  if (props.isPdfRenderable) {
    const total = props.totalPages || props.book?.pages || 1;
    return `Page ${props.currentPdfPage} / ${total}`;
  }
  if (props.tocPosition?.title) return props.tocPosition.title;
  if (props.currentChapterTitle) return props.currentChapterTitle;
  return `Chapter ${props.currentChapterIdx + 1}`;
});

// Route a picker choice to the right setter: a "native:N" id selects a device
// voice; anything else is an Edge voice.
const applyVoiceChoice = (voiceId) => {
  if (typeof voiceId === "string" && voiceId.startsWith("native:")) {
    setNativeVoice(Number(voiceId.slice(7)));
  } else {
    setVoice(voiceId);
  }
};

const speedLabel = computed(() => `${ttsSpeed.value}x`);

const setReaderPage = (el) => {
  props.readerRefs.readerPageRef.value = el;
};

const setChaptersContainer = (el) => {
  props.readerRefs.chaptersContainerRef.value = el;
};

const setPdfViewer = (el) => {
  props.readerRefs.pdfViewerRef.value = el;
};

// The chunk the visible page starts at, whichever reading mode is in use.
// Which measured page a flat chunk index falls on, or null while the page map
// is still being built.
const pageForChunkLocal = (chunk) => {
  if (props.isPdfRenderable) return pageForChunk(props.pdfManifest, chunk);
  const pages = pageMap.value?.chunkPages;
  if (!pages || !Number.isFinite(chunk) || chunk < 0) return null;
  const page = pages[chunk];
  return Number.isFinite(page) ? page : null;
};

const chunkAtVisiblePage = () => {
  // Original View: the reader's unit of position is the PDF page, so the
  // sentence to start from is that page's first chunk. Without this branch a
  // PDF fell through to the EPUB scroll probe, which knows nothing about pages.
  if (props.isPdfRenderable) {
    const page = props.readerRefs.pdfViewerRef.value?.getVisiblePage?.() || props.currentPdfPage;
    const chunk = firstChunkForPage(props.pdfManifest, page);
    return Number.isFinite(chunk?.id) ? chunk.id : null;
  }
  if (usePagedReader.value) {
    const chunk = pagedRef.value?.getPosition()?.firstChunkOfPage;
    return Number.isFinite(chunk) && chunk >= 0 ? chunk : null;
  }
  // Scroll mode: probe where the viewport actually is. The chapter's first
  // chunk is not it, and using it meant "read from this page" always rewound to
  // the top of the chapter. This runs on a press of play, not per frame, so a
  // DOM probe is affordable here.
  sampleScrollChunk();
  if (scrollChunkIdx.value >= 0) return scrollChunkIdx.value;
  const section = Number(props.currentChapterIdx);
  if (!Number.isFinite(section)) return null;
  return sectionStartChunkLocal(section);
};

// ── Original View: long-press a page to read from it ────────────────────────
//
// EPUB text can be long-pressed to pick a sentence; a rendered PDF page is a
// canvas with nothing selectable on it, so the gesture targets the PAGE and
// narration starts at its first sentence.
const PDF_LONG_PRESS_MS = 450;
const PDF_MOVE_TOLERANCE = 12;

const pdfReadHere = ref({ visible: false, page: 0, x: 0, y: 0 });

let pdfTouchStart = null;
let pdfLongPressTimer = null;
let pdfLongPressFired = false;

const hidePdfReadHere = () => {
  pdfReadHere.value = { visible: false, page: 0, x: 0, y: 0 };
};

const cancelPdfLongPress = () => {
  if (pdfLongPressTimer) clearTimeout(pdfLongPressTimer);
  pdfLongPressTimer = null;
  pdfTouchStart = null;
};

const pdfPageAtPoint = (x, y) => {
  const wrap = document.elementFromPoint(x, y)?.closest?.(".pdf-page-wrap");
  const page = Number(wrap?.dataset?.page);
  return Number.isFinite(page) && page > 0 ? page : null;
};

const onPdfTouchStart = (event) => {
  if (event.touches.length !== 1) return;
  hidePdfReadHere();
  const touch = event.touches[0];
  pdfTouchStart = { x: touch.clientX, y: touch.clientY };
  pdfLongPressFired = false;
  if (pdfLongPressTimer) clearTimeout(pdfLongPressTimer);

  pdfLongPressTimer = setTimeout(() => {
    pdfLongPressTimer = null;
    const page = pdfPageAtPoint(touch.clientX, touch.clientY);
    if (!page) return;
    pdfLongPressFired = true;
    if (navigator.vibrate) navigator.vibrate(12);
    // Keep the bubble on screen when the press is near an edge.
    pdfReadHere.value = {
      visible: true,
      page,
      x: Math.min(Math.max(12, touch.clientX - 90), window.innerWidth - 200),
      y: Math.max(70, touch.clientY - 62),
    };
  }, PDF_LONG_PRESS_MS);
};

const onPdfTouchMove = (event) => {
  if (!pdfTouchStart) return;
  const touch = event.touches[0];
  if (Math.hypot(touch.clientX - pdfTouchStart.x, touch.clientY - pdfTouchStart.y) > PDF_MOVE_TOLERANCE) {
    cancelPdfLongPress();
  }
};

const onPdfTouchEnd = () => {
  cancelPdfLongPress();
  onSelectionSettled();
};

// ── Reflowed PDF figures ────────────────────────────────────────────────────
//
// Every figure in the book, in reading order, so the viewer can swipe between
// them rather than only showing the one that was tapped.
const figureViewer = ref({ open: false, index: 0 });

const allFigureSources = computed(() => {
  const sources = [];
  for (const section of props.fullSections || []) {
    for (const match of String(section?.html || '').matchAll(/<img[^>]+data-pdf-figure[^>]*>/g)) {
      const src = /src="([^"]+)"/.exec(match[0])?.[1];
      if (src) sources.push(src);
    }
  }
  return sources;
});

const openFigureViewer = (src) => {
  const index = allFigureSources.value.indexOf(src);
  figureViewer.value = { open: true, index: index === -1 ? 0 : index };
};

const closeFigureViewer = () => {
  figureViewer.value = { open: false, index: 0 };
};

const readFromPressedPage = () => {
  const page = pdfReadHere.value.page;
  if (!(page > 0)) return;
  hidePdfReadHere();
  const chunk = firstChunkForPage(props.pdfManifest, page);
  if (Number.isFinite(chunk?.id)) emit("read-from-chunk", chunk.id);
  else emit("read-current-position");
};

// Paused, then turned to a different page, then pressed play: continuing from
// where the voice stopped and starting from the page in front of you are both
// reasonable, and guessing wrong is annoying either way — so ask.
const resumeChoice = ref({ visible: false, chunk: -1 });

const closeResumeChoice = () => {
  resumeChoice.value = { visible: false, chunk: -1 };
};

const resumeWhereLeftOff = () => {
  closeResumeChoice();
  togglePlay();
};

const playFromShownPage = () => {
  const chunk = resumeChoice.value.chunk;
  closeResumeChoice();
  if (Number.isFinite(chunk) && chunk >= 0) emit("read-from-chunk", chunk);
  else emit("read-current-position");
};

const playFromHere = () => {
  // Already loaded into the narrator — including when paused. Resuming must pick
  // up mid-sentence, so never fall through to the "read from this page" path,
  // which would rewind to the first chunk of the visible page.
  if (isThisBookNarrating.value) {
    const paused = ttsStatus.value === "paused";
    const pageChunk = chunkAtVisiblePage();
    const playingSection = ttsPlayingChunkIdx.value >= 0
      ? sectionForChunkLocal(ttsPlayingChunkIdx.value)
      : null;
    const shownSection = Number.isFinite(pageChunk) && pageChunk !== null
      ? sectionForChunkLocal(pageChunk)
      : null;

    const movedAway = shouldAskWhereToResume({
      paused,
      shownChunk: pageChunk,
      shownPage: pageForChunkLocal(pageChunk),
      playingPage: pageForChunkLocal(ttsPlayingChunkIdx.value),
      shownSection,
      playingSection,
    });

    if (movedAway) {
      resumeChoice.value = { visible: true, chunk: pageChunk };
      return;
    }
    togglePlay();
    return;
  }
  const chunk = chunkAtVisiblePage();
  if (chunk !== null) {
    emit("read-from-chunk", chunk);
    return;
  }
  emit("read-current-position");
};


// ── Listen mode ─────────────────────────────────────────────────────────────
//
// The Listen view is a fixed layer over the reading content (which stays
// mounted underneath, so scroll position, section observers, and narration
// auto-follow keep working). It shows the audiobook-style player plus the
// text of the current page, sliding upward as narration advances.

const READER_MODE_KEY = "bookish:reader-mode";

const { settings: appSettings } = usePagesSettings();
const router = useRouter();
// Search in Book, from Reading Settings: results come back into this reader.
const openWordSearch = () => {
  if (!props.book?.id) return;
  router.push(`/search/${encodeURIComponent(props.book.id)}?from=reader`);
};
// Display settings open as a sheet over the reader (not a separate page), so
// the effect of each change is visible on the page behind it.
const displayOpen = ref(false);

const openListenSettings = () => router.push(`/listen-settings/${encodeURIComponent(String(props.book.id))}`);
const listenSummaryMode = ref("listened");
const listenBackSeconds = computed(() => appSettings.value.listenBackSeconds);
const listenForwardSeconds = computed(() => appSettings.value.listenForwardSeconds);
const { addToast } = useToast();
const { annotations } = useAnnotations();

// Repaint after any change, and whenever the reader re-renders — the paged
// reader rebuilds its DOM on every page turn, so marks must be reapplied.
const bookAnnotations = computed(() => (
  annotations.value.filter((a) => String(a.bookId) === String(props.book?.id))
));

// Called on every page turn and every section mount, so the common case — a
// book with no highlights at all — must not cost a tick and a DOM sweep.
let _paintedAnything = false;

// Where the book's text currently lives.
//
// `.paged-content` alone is NOT enough: the offscreen page-map measurer carries
// that class too and is always in the DOM, so a bare selector matched the
// measurer and painted every highlight into a hidden div. The live paged reader
// is the one inside `.paged-reader`.
const annotationRoot = () => (
  document.querySelector(".paged-reader .paged-content")
  || props.readerRefs?.chaptersContainerRef?.value
  || document.querySelector(".reader-mobile-chapters")
);

const repaintAnnotations = async () => {
  // Under the Listen screen nobody sees the marks, and re-marking a long
  // chapter re-lays-out all of it; they are painted on the way back to Read.
  if (readerMode.value === "listen") return;
  if (!bookAnnotations.value.length && !_paintedAnything) return;
  await nextTick();
  const root = annotationRoot();
  if (!root) return;
  paintAnnotations(root, bookAnnotations.value);
  _paintedAnything = bookAnnotations.value.length > 0;
};
// Preferences → Listen Screen: the narrator's orb (default) or the book cover.
// The blurred-cover backdrop belongs to the cover visual only.
const listenOrbMode = computed(() => appSettings.value.listenVisual !== "cover");
const listenBlurEnabled = computed(() => !listenOrbMode.value && appSettings.value.listenCoverBlur !== false);
const listenOrb = computed(() => narratorOrb(ttsVoiceId.value));
const listenOrbBgEl = ref(null);
// Full Bleed blurs a SMALL copy of the video and lets the compositor enlarge
// it to fill the screen. Blurring the full-screen video (36 px, every video
// frame) was heavy GPU work — fine beside an online voice, but Charles and
// Nicole synthesize on the same GPU, and the two starved each other.
const BLEED_SOURCE_PX = 64;
const orbBleedScale = ref(20);
const measureBleed = () => {
  if (typeof window === "undefined") return;
  orbBleedScale.value = Math.ceil((Math.max(window.innerWidth, window.innerHeight) * 1.5) / BLEED_SOURCE_PX);
};
onMounted(() => { measureBleed(); window.addEventListener("resize", measureBleed); });
onUnmounted(() => window.removeEventListener("resize", measureBleed));
// Orb backdrop strength: 'flat' (none), 'soft' (light wash), 'blur' (strong bleed).
const listenOrbBackground = computed(() => appSettings.value.listenOrbBackground || "blur");
// Soft/full bleed run edge to edge, so the status and navigation bars go
// transparent and the wash shows through them (like the blurred cover).
const listenOrbBackdrop = computed(() => listenOrbMode.value && listenOrbBackground.value !== "flat");
// Ring and glow around the orb, each switchable in Preferences → Listen Screen.
const listenOrbRing = computed(() => appSettings.value.listenOrbRing === true);
const listenOrbHalo = computed(() => appSettings.value.listenOrbHalo === true);
const listenOrbEl = ref(null);

const readerMode = ref("listen");

// The orb videos play exactly while the narrator is audibly reading, and are
// paused (frozen on their current frame) otherwise: paused, stopped, or not
// started yet. They have no autoplay attribute — playback is owned here alone.
//
// One rule, enforced from every direction, because every single trigger missed
// a case on some phone: a status watcher never fires when the Listen screen
// opens on narration that is ALREADY playing or paused (from the book page or
// the notification), autoplay restarted a video that had just been paused, and
// a WebView can pause or resume a muted video on its own (backgrounding, battery
// saver). So the rule is applied on state changes, when a video loads, whenever
// a video reports play/pause (undoing anything that disagrees), when the page
// becomes visible, and on a light heartbeat while Listen is open.
const orbVideos = () => [listenOrbEl.value, listenOrbBgEl.value]
  .flatMap((el) => (el ? [...el.querySelectorAll("video")] : []));
const orbShouldMove = () => {
  if (readerMode.value !== "listen" || !orbNarrating.value) return false;
  // Between sentences there may be no audio yet (null clock): keep moving.
  // Only an audio element that says it is paused stops the orb.
  const clock = ttsPlaybackClock?.();
  return !(clock && clock.paused);
};
const applyOrbVideo = (video, move) => {
  if (!video) return;
  if (move) {
    if (video.paused) video.play()?.catch?.(() => {});
  } else if (!video.paused) {
    video.pause();
  }
};
const syncOrbVideos = () => {
  const move = orbShouldMove();
  for (const video of orbVideos()) applyOrbVideo(video, move);
};
// A video's own events: correct it on the spot if it disagrees with the rule.
const enforceOrbVideo = (event) => applyOrbVideo(event?.target, orbShouldMove());
watch(
  () => [ttsStatus.value, ttsBook.value?.id, listenOrb.value.name, readerMode.value, listenOrbMode.value, listenOrbBackground.value],
  () => nextTick(syncOrbVideos),
  { immediate: true },
);
let orbHeartbeat = null;
const onOrbVisibility = () => { if (document.visibilityState === "visible") syncOrbVideos(); };
watch(() => readerMode.value === "listen" && listenOrbMode.value, (active) => {
  if (typeof window === "undefined") return;
  clearInterval(orbHeartbeat);
  orbHeartbeat = active ? setInterval(syncOrbVideos, 600) : null;
}, { immediate: true });
onMounted(() => document.addEventListener("visibilitychange", onOrbVisibility));
onUnmounted(() => {
  clearInterval(orbHeartbeat);
  document.removeEventListener("visibilitychange", onOrbVisibility);
});

// Listen screen + an on-device narrator: begin synthesizing ahead now, so the
// play button resumes audio that already exists.
let prebufferTimer = null;
watch(
  () => [readerMode.value, ttsVoiceId.value, ttsStatus.value, localVoicesInstalled.value?.[ttsVoiceId.value]],
  ([mode, voice, status, installed]) => {
    clearTimeout(prebufferTimer);
    if (mode !== "listen" || !isLocalTtsVoice(voice) || status !== "idle" || installed !== true) return;
    prebufferTimer = setTimeout(() => props.prebufferNarration?.(), 400);
  },
);
onUnmounted(() => clearTimeout(prebufferTimer));

// Read mode is a full-page book: the top bar and chapter dock hide so nothing
// sits over the text, and a tap in the middle of the page brings them back.
// Entering Read mode always starts hidden; leaving it restores the chrome so
// Listen mode is never left without controls.
const chromeHidden = ref(false);

// Once summoned, the chrome steps back out of the way on its own — a reader
// who tapped to check the page number should not have to tap again to get the
// page back. Any further interaction restarts the countdown.
const CHROME_AUTOHIDE_MS = 4000;
let _chromeHideTimer = null;

const cancelChromeAutoHide = () => {
  if (_chromeHideTimer) clearTimeout(_chromeHideTimer);
  _chromeHideTimer = null;
};

const scheduleChromeAutoHide = () => {
  cancelChromeAutoHide();
  if (readerMode.value !== "read" || chromeHidden.value) return;
  _chromeHideTimer = setTimeout(() => {
    _chromeHideTimer = null;
    // Never yank it away mid-task: a sheet or a selection means the reader is
    // still using it.
    if (readerMode.value !== "read") return;
    if (selectionMenu.value.visible || noteEditor.value.visible) return;
    if (tocModalOpen.value || narratorOpen.value || displayOpen.value) return;
    if (resumeChoice.value.visible) return;
    chromeHidden.value = true;
  }, CHROME_AUTOHIDE_MS);
};

const toggleChrome = () => {
  if (readerMode.value !== "read") return;
  chromeHidden.value = !chromeHidden.value;
  scheduleChromeAutoHide();
};

// Scroll mode has no page-turn zones, so any tap that is not a text selection
// or a link toggles the chrome.
const onScrollTap = (event) => {
  if (readerMode.value !== "read") return;
  // The click that follows a long-press is not a tap: it must neither toggle the
  // chrome nor dismiss the bubble the press just opened.
  if (pdfLongPressFired) {
    pdfLongPressFired = false;
    return;
  }
  // Any other tap puts the bubble away.
  if (pdfReadHere.value.visible) {
    hidePdfReadHere();
    return;
  }
  // Reflowed PDF figures open full screen instead of toggling the chrome.
  const figure = event.target?.closest?.("img[data-pdf-figure]");
  if (figure) {
    openFigureViewer(figure.getAttribute("src"));
    return;
  }
  // A tap on an existing highlight opens it instead of toggling the chrome.
  if (onAnnotationTap(event)) return;
  if (selectionMenu.value.visible) return;
  const selection = typeof window !== "undefined" ? window.getSelection?.() : null;
  if (selection && !selection.isCollapsed) return;
  if (event.target?.closest?.("a,button,input,textarea")) return;
  toggleChrome();
};

// Where the reader is in SCROLL mode, as a chunk index.
//
// Sampled when Listen opens rather than tracked on every scroll: it is a DOM
// probe, and only the Listen view ever reads it — paying for it per frame would
// tax the one mode that has to stay smooth.
const scrollChunkIdx = ref(-1);

const sampleScrollChunk = () => {
  if (usePagedReader.value || props.isPdfBook || typeof document === "undefined") {
    scrollChunkIdx.value = -1;
    return;
  }
  const x = Math.floor(window.innerWidth / 2);
  // A few rows down the page: the very top edge often lands on padding or a
  // chapter rule rather than on a sentence.
  for (const y of [90, 170, 260, 360]) {
    const span = document.elementFromPoint(x, y)?.closest?.("[data-tts-chunk]");
    const idx = Number(span?.dataset?.ttsChunk);
    if (Number.isFinite(idx)) {
      scrollChunkIdx.value = idx;
      return;
    }
  }
  scrollChunkIdx.value = -1;
};

const setReaderMode = (mode) => {
  // Sample before switching, while the reading page is still the one on screen.
  if (mode === "listen") sampleScrollChunk();
  readerMode.value = mode;
  chromeHidden.value = mode === "read";
  cancelChromeAutoHide();
  try {
    localStorage.setItem(READER_MODE_KEY, mode);
  } catch {}
};

const isThisBookNarrating = computed(
  () => props.narrationCompatible && ttsBook.value?.id === props.book?.id && ttsStatus.value !== "idle",
);

const listenByline = computed(() => {
  const author = props.book?.author || "";
  const year = props.book?.publishYear ? String(props.book.publishYear) : "";
  return [author, year].filter(Boolean).join(" · ");
});

// Which section (ch-N) / PDF page a flat chunk index falls in.
const sectionForChunkLocal = (chunkIndex) => {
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

const sectionStartChunkLocal = (sectionIndex) => {
  const counts = props.sectionCounts || [];
  let offset = 0;
  for (let i = 0; i < sectionIndex && i < counts.length; i += 1) offset += counts[i] || 0;
  return offset;
};

// While narrating, the playing chunk — not the scroll position — decides which
// page/chapter the Listen view shows, so the text always matches the voice.
//
// When NOT narrating, the paged reader's own position wins over
// props.currentChapterIdx. The parent only learns the section through a
// position-change event, so on switching Read → Listen it could still hold the
// previous (often first) section for a tick: the Listen view rendered chapter
// one and then visibly jumped to the right place.
const listenSectionIdx = computed(() => {
  if (!props.isPdfBook && isThisBookNarrating.value && ttsPlayingChunkIdx.value >= 0) {
    return sectionForChunkLocal(ttsPlayingChunkIdx.value);
  }
  if (!props.isPdfBook && usePagedReader.value && Number.isFinite(pagedPos.value?.section)) {
    return pagedPos.value.section;
  }
  return props.currentChapterIdx;
});

const listenPdfPage = computed(() => {
  if (props.isPdfBook && isThisBookNarrating.value && ttsPlayingChunkIdx.value >= 0) {
    return pageForChunk(props.pdfManifest, ttsPlayingChunkIdx.value) || props.currentPdfPage;
  }
  return props.currentPdfPage;
});

// The Listen stepper always shows REAL pages: PDF pages come from the
// manifest; EPUB pages come from the measured page map (chunk → page), so the
// number matches the printed page the voice is on — never a chapter index.
const listenEpubGlobalPage = computed(() => {
  const map = pageMap.value;
  if (!map) return null;
  if (isThisBookNarrating.value && ttsPlayingChunkIdx.value >= 0) {
    const page = map.chunkPages?.[ttsPlayingChunkIdx.value];
    return Number.isFinite(page) ? page : null;
  }
  if (usePagedReader.value) return pagedGlobalPage.value;
  // Scroll mode: the sentence nearest the top of the viewport is where the
  // reader actually is; the section's first chunk is not.
  const chunk = scrollChunkIdx.value >= 0
    ? scrollChunkIdx.value
    : sectionStartChunkLocal(listenSectionIdx.value);
  const page = map.chunkPages?.[chunk];
  if (Number.isFinite(page)) return page;
  return globalPageFor(map.counts, listenSectionIdx.value, 0);
});

const listenPageNumber = computed(() => {
  if (props.isPdfBook) return listenPdfPage.value;
  const page = listenEpubGlobalPage.value;
  return page === null ? null : page + 1;
});

const listenPageTotal = computed(() => {
  if (props.isPdfBook) return props.totalPages || props.book?.pages || 1;
  return pageMapTotal.value;
});

const listenCurrentLabel = computed(() => (
  listenPageNumber.value === null ? "Page —" : `Page ${listenPageNumber.value}`
));
const listenPrevLabel = computed(() => (
  listenPageNumber.value !== null && listenPageNumber.value > 1
    ? `Page ${listenPageNumber.value - 1}`
    : ""
));
const listenNextLabel = computed(() => {
  const current = listenPageNumber.value;
  if (current === null) return "";
  const total = listenPageTotal.value;
  if (total !== null && current >= total) return "";
  return `Page ${current + 1}`;
});

// Which chunks belong to the EPUB page on screen.
//
// The stepper above already shows a real page number, so the text under it has
// to be that page — not the chapter it happens to sit in. Reading the whole
// section from its first sentence is what made Listen open on chapter one no
// matter where the reader actually was.
//
// pageMap.chunkPages maps chunk -> global page and only ever increases, so the
// page's slice is found by binary search rather than a walk over a book's worth
// of chunks on every recompute.
const firstChunkAtOrAfterPage = (chunkPages, page) => {
  let lo = 0;
  let hi = chunkPages.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (chunkPages[mid] < page) lo = mid + 1;
    else hi = mid;
  }
  return lo;
};

const listenEpubPageRange = computed(() => {
  const chunkPages = pageMap.value?.chunkPages;
  const page = listenEpubGlobalPage.value;
  if (!chunkPages?.length || page === null) return null;
  const start = firstChunkAtOrAfterPage(chunkPages, page);
  if (start >= chunkPages.length || chunkPages[start] !== page) return null;
  const end = firstChunkAtOrAfterPage(chunkPages, page + 1);
  return { start, count: Math.max(1, end - start) };
});

// First flat chunk index of the page on screen. Falls back to the chapter start
// only while the page map is still being measured.
const listenStartChunk = computed(() => {
  if (props.isPdfBook) {
    return firstChunkForPage(props.pdfManifest, listenPdfPage.value)?.id ?? 0;
  }
  return listenEpubPageRange.value?.start ?? sectionStartChunkLocal(listenSectionIdx.value);
});

const activeListenChunk = computed(() => (
  isThisBookNarrating.value ? ttsPlayingChunkIdx.value : -1
));

const listenDisplayChunkIndex = computed(() => (
  activeListenChunk.value >= 0 ? activeListenChunk.value : listenStartChunk.value
));

const LISTEN_WORD_WINDOW_SIZE = 8;
// While narrating, show the text the engine is ACTUALLY speaking. The word
// boundaries' charIndex is measured against that exact string, and the
// reader's own chunk at the same index is not guaranteed to be identical
// (sections are chunked separately) — reading it instead is what made the
// words on screen drift from the voice.
const listenSourceText = computed(() => (activeListenChunk.value >= 0 && ttsPlayingChunkText.value
  ? ttsPlayingChunkText.value
  : ((props.readableChunks || [])[listenDisplayChunkIndex.value] || '')));

// Orb motion + an estimated word position for narrators with no word timings.
const { estimatedWordIndex: listenEstimatedWord } = useNarratorActivity({
  clock: () => ttsPlaybackClock?.() ?? null,
  playing: computed(() => readerMode.value === "listen" && orbNarrating.value),
  text: computed(() => (orbNarrating.value ? ttsPlayingChunkText.value : "")),
  boundaries: ttsBoundaries,
  speed: ttsSpeed,
  target: listenOrbEl,
});

const listenWordStarts = computed(() => [...String(listenSourceText.value).matchAll(/\S+/g)].map((match) => match.index || 0));
const wordIndexForChar = (charIndex) => {
  const starts = listenWordStarts.value;
  let wordIndex = 0;
  while (wordIndex + 1 < starts.length && starts[wordIndex + 1] <= charIndex) wordIndex += 1;
  return wordIndex;
};
const listenSpokenWordIndex = computed(() => {
  if (activeListenChunk.value < 0) return -1;
  const boundaries = ttsBoundaries.value || [];
  const boundaryIndex = Number(ttsWordIdx.value);
  if (boundaryIndex >= 0 && boundaries.length) {
    // A boundary whose word could not be located in the text has charIndex -1;
    // the last located one before it is the best anchor (never the raw
    // boundary number, which counts differently from the words on screen).
    for (let i = Math.min(boundaryIndex, boundaries.length - 1); i >= 0; i -= 1) {
      const charIndex = Number(boundaries[i]?.charIndex);
      if (Number.isFinite(charIndex) && charIndex >= 0) return wordIndexForChar(charIndex);
    }
    return Math.min(boundaryIndex, Math.max(0, listenWordStarts.value.length - 1));
  }
  // On-device narrators report no word timings: follow the clock estimate.
  return listenEstimatedWord.value;
});

const listenCurrentChunk = computed(() => isThisBookNarrating.value
  ? Math.max(0, Number(ttsChunkIdx.value) || 0)
  : Math.max(0, Number(listenStartChunk.value) || 0));
const listenCurrentChunkFraction = computed(() => {
  if (!isThisBookNarrating.value || ttsWordIdx.value < 0) return 0;
  const words = String(props.readableChunks[listenCurrentChunk.value] || "").trim().split(/\s+/).filter(Boolean).length;
  return words ? Math.min(1, (listenSpokenWordIndex.value + 1) / words) : 0;
});
const listenTimeline = computed(() => estimatedListenTimeline(props.readableChunks, ttsSpeed.value));
const listenChapterRange = computed(() => {
  const total = props.readableChunks.length;
  if (!total) return null;
  const current = listenCurrentChunk.value;
  if (props.isPdfBook) {
    const chunks = props.pdfManifest?.chunks || [];
    const starts = [...new Set((props.tocItems || [])
      .filter((item) => item.type === "pdf" && Number.isFinite(Number(item.page)))
      .map((item) => chunks.find((chunk) => chunk.page >= Number(item.page))?.id)
      .filter((index) => Number.isFinite(index)))].sort((a, b) => a - b);
    if (!starts.length) return null;
    const at = Math.max(0, starts.findLastIndex((start) => start <= current));
    return { start: starts[at], end: (starts[at + 1] ?? total) - 1 };
  }
  if (isThisBookNarrating.value) {
    const boundary = (ttsChapterBoundaries.value || []).find(
      (item) => current >= item.chunkStart && current <= item.chunkEnd,
    );
    if (boundary) return { start: boundary.chunkStart, end: boundary.chunkEnd };
  }
  let start = 0;
  for (const count of props.sectionCounts || []) {
    const end = start + Math.max(0, Number(count) || 0) - 1;
    if (current <= end) return { start, end };
    start = end + 1;
  }
  return null;
});
const scopeRange = (scope) => scope === "chapter" && listenChapterRange.value
  ? listenChapterRange.value
  : { start: 0, end: Math.max(0, props.readableChunks.length - 1) };
const listenBarStats = computed(() => {
  const range = scopeRange(appSettings.value.listenBarScope);
  return scopedListenProgress(listenTimeline.value, listenCurrentChunk.value, range.start, range.end, listenCurrentChunkFraction.value);
});
const listenSummaryStats = computed(() => {
  const range = scopeRange(appSettings.value.listenSummaryScope);
  return scopedListenProgress(listenTimeline.value, listenCurrentChunk.value, range.start, range.end, listenCurrentChunkFraction.value);
});
const listenBarProgress = computed(() => listenBarStats.value.percent);
const listenBarElapsed = computed(() => formatDuration(listenBarStats.value.elapsed));
const listenBarTotal = computed(() => formatDuration(listenBarStats.value.total));
// The orb player counts down on the right, as audiobook players do.
const listenBarRemaining = computed(() => formatDuration(Math.max(0, listenBarStats.value.total - listenBarStats.value.elapsed)));
const listenBarScopeLabel = computed(() => appSettings.value.listenBarScope === "chapter" && listenChapterRange.value ? "Chapter" : "Book");
const formatListenTime = (seconds) => {
  const minutes = Math.max(0, Math.round(seconds / 60));
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (!hours) return `${minutes} ${minutes === 1 ? "min" : "mins"}`;
  return `${hours} ${hours === 1 ? "hour" : "hours"}${remainder ? ` ${remainder} ${remainder === 1 ? "min" : "mins"}` : ""}`;
};
const listenSummaryText = computed(() => {
  const { total, elapsed, percent } = listenSummaryStats.value;
  if (!total) return "Time estimate unavailable";
  return listenSummaryMode.value === "remaining"
    ? `${formatListenTime(total - elapsed)} left at ${ttsSpeed.value}x (${100 - percent}%)`
    : `Listened to ${formatListenTime(elapsed)} (${percent}%)`;
});
const seekListenBar = (percent) => {
  if (appSettings.value.listenBarScope !== "chapter" || !listenChapterRange.value) {
    seekToProgress(percent);
    return;
  }
  const { start, end } = listenChapterRange.value;
  seekToChunk(Math.min(end, start + Math.floor((percent / 100) * (end - start + 1))));
};
const listenWordWindowStart = computed(() => {
  const spokenIndex = listenSpokenWordIndex.value;
  return Math.floor(Math.max(0, spokenIndex) / LISTEN_WORD_WINDOW_SIZE) * LISTEN_WORD_WINDOW_SIZE;
});
const listenSentenceKey = computed(() => `${listenDisplayChunkIndex.value}:${listenWordWindowStart.value}`);

// The player shows only the current sentence. The word being spoken is bright
// (white over imagery and in dark themes), words already read stay readable,
// and words not read yet are dull; the moving window keeps long sentences
// readable without ever filling more than two lines.
const listenSentenceWords = computed(() => {
  const text = listenSourceText.value;
  const words = String(text).match(/\S+/g) || [];
  if (!words.length) return [];

  const spokenIndex = listenSpokenWordIndex.value;
  const start = Math.min(words.length - 1, listenWordWindowStart.value);
  return words.slice(start, start + LISTEN_WORD_WINDOW_SIZE).map((word, offset) => {
    const index = start + offset;
    return {
      text: word,
      index,
      state: spokenIndex < 0 || index > spokenIndex ? "unread" : index === spokenIndex ? "current" : "read",
    };
  });
});

const toggleListenPlay = () => {
  if (isThisBookNarrating.value) {
    togglePlay();
    return;
  }
  if (usePagedReader.value) {
    const chunk = pagedRef.value?.getPosition()?.firstChunkOfPage;
    if (Number.isFinite(chunk) && chunk >= 0) {
      emit("read-from-chunk", chunk);
      return;
    }
  }
  emit("read-from-chunk", Math.max(0, listenStartChunk.value));
};

// Prev/next page: while narrating, jump the narration to the adjacent page
// (the view follows the voice); otherwise move the reading position by one
// real page.
const stepListenPage = (delta) => {
  if (props.isPdfBook) {
    if (isThisBookNarrating.value) {
      const target = firstChunkForPage(props.pdfManifest, listenPdfPage.value + delta)?.id;
      if (target !== null && target !== undefined) seekToChunk(target);
      return;
    }
    emit(delta < 0 ? "previous-chapter" : "next-chapter");
    return;
  }

  const map = pageMap.value;
  const current = listenEpubGlobalPage.value;
  if (!map || current === null) return;
  const target = current + delta;
  if (target < 0) return;

  if (isThisBookNarrating.value) {
    const chunk = firstChunkOnPage(map.chunkPages, target);
    if (chunk >= 0) seekToChunk(chunk);
    return;
  }

  if (usePagedReader.value) {
    const location = locateGlobalPage(map.counts, target);
    pagedRef.value?.goToSectionPage(location.section, location.pageInSection);
    return;
  }

  // Scroll mode: move the reading position to the section holding that page.
  const chunk = firstChunkOnPage(map.chunkPages, target);
  if (chunk >= 0) emit("go-to-section", sectionForChunkLocal(chunk));
};

const pageSyncPlugin = registerPlugin("PageSync");
// Page Sync needs text recognition: the native plugin, or the browser's
// TextDetector (behind a flag in most desktop browsers). Without either, the
// button would open the camera only to fail after the photo.
const pageSyncSupported = isNativeCapacitorPlatform()
  || (typeof window !== "undefined" && typeof window.TextDetector === "function");
const pageSyncPhases = ["Reading the photo", "Searching this book", "Moving to your page"];
const pageSyncOpen = ref(false);
const pageSyncWorking = ref(false);
const pageSyncError = ref("");
const pageSyncPhase = ref(0);
const pageSyncReady = ref(false);
const pageSyncVideo = ref(null);
const pageSyncFrame = ref(null);
const pageSyncFile = ref(null);
let pageSyncStream = null;

const stopPageSyncCamera = () => {
  pageSyncStream?.getTracks().forEach((track) => track.stop());
  pageSyncStream = null;
  pageSyncReady.value = false;
};
const closePageSync = () => {
  pageSyncOpen.value = false;
  stopPageSyncCamera();
};
const openPageSync = async () => {
  pageSyncError.value = "";
  pageSyncOpen.value = true;
  await nextTick();
  try {
    pageSyncStream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
    });
    if (!pageSyncOpen.value) return stopPageSyncCamera();
    pageSyncVideo.value.srcObject = pageSyncStream;
    await pageSyncVideo.value.play();
    pageSyncReady.value = true;
  } catch {
    // The native photo picker remains available when a browser cannot stream
    // the camera or the user prefers to use a photo already taken.
    stopPageSyncCamera();
  }
};

const pageSyncPages = () => {
  const groups = new Map();
  if (props.isPdfBook) {
    for (const item of props.pdfManifest?.chunks || []) {
      const page = Number(item.page);
      if (!Number.isFinite(page)) continue;
      if (!groups.has(page)) groups.set(page, { page, chunk: item.id, text: "" });
      groups.get(page).text += ` ${item.text || ""}`;
    }
  } else {
    for (let chunk = 0; chunk < props.readableChunks.length; chunk += 1) {
      const zeroPage = pageMap.value?.chunkPages?.[chunk];
      if (!Number.isFinite(zeroPage)) continue;
      const page = zeroPage + 1;
      if (!groups.has(page)) groups.set(page, { page, chunk, text: "" });
      groups.get(page).text += ` ${props.readableChunks[chunk] || ""}`;
    }
  }
  return [...groups.values()];
};

const recognizePageSyncImage = async (dataUrl) => {
  if (isNativeCapacitorPlatform()) {
    const result = await pageSyncPlugin.recognize({ image: dataUrl.split(",")[1] });
    return result.text || "";
  }
  if (typeof window.TextDetector === "function") {
    const blob = await (await fetch(dataUrl)).blob();
    const bitmap = await createImageBitmap(blob);
    try {
      const blocks = await new window.TextDetector().detect(bitmap);
      return blocks.map((block) => block.rawValue).join(" ");
    } finally {
      bitmap.close();
    }
  }
  throw new Error("Page Sync text recognition is available in the Android app on this device.");
};

const processPageSyncImage = async (dataUrl) => {
  closePageSync();
  pageSyncPhase.value = 0;
  pageSyncWorking.value = true;
  try {
    const phasePause = () => new Promise((resolve) => setTimeout(resolve, 450));
    const text = await recognizePageSyncImage(dataUrl);
    if (!text.trim()) throw new Error("No text was visible. Try a brighter, sharper photo of one page.");
    await phasePause();
    pageSyncPhase.value = 1;
    // EPUB pagination can still be measuring when Listen first opens.
    for (let attempt = 0; !props.isPdfBook && !pageMap.value && attempt < 40; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    const match = findPageSyncMatch(text, pageSyncPages());
    if (!match) throw new Error("The photo did not match a page confidently. Keep the page flat and include several lines of text.");
    await phasePause();
    pageSyncPhase.value = 2;
    if (isThisBookNarrating.value && Number.isFinite(match.chunk)) seekToChunk(match.chunk);
    emit("page-sync", { page: match.page, chunk: match.chunk });
    await phasePause();
  } catch (error) {
    pageSyncError.value = error?.message || "Could not scan this page. Please try again.";
  } finally {
    pageSyncWorking.value = false;
  }
};

const capturePageSync = () => {
  const video = pageSyncVideo.value;
  const frame = pageSyncFrame.value?.getBoundingClientRect();
  const shown = video?.getBoundingClientRect();
  if (!video?.videoWidth || !frame || !shown) return;
  const scale = Math.max(shown.width / video.videoWidth, shown.height / video.videoHeight);
  const visibleWidth = shown.width / scale;
  const visibleHeight = shown.height / scale;
  const left = (video.videoWidth - visibleWidth) / 2 + (frame.left - shown.left) / scale;
  const top = (video.videoHeight - visibleHeight) / 2 + (frame.top - shown.top) / scale;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(frame.width / scale);
  canvas.height = Math.round(frame.height / scale);
  canvas.getContext("2d").drawImage(video, left, top, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
  processPageSyncImage(canvas.toDataURL("image/jpeg", 0.88));
};

const onPageSyncFile = async (event) => {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file) return;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    processPageSyncImage(canvas.toDataURL("image/jpeg", 0.88));
  } catch {
    closePageSync();
    pageSyncError.value = "The photo could not be opened. Try taking another one.";
  }
};

// Narrator picker opened from the Listen controls (mirrors the media sheet's
// voice list, so it uses the same offline-aware voice state and setter).
const chooseNarrator = (voiceId) => {
  // Picking a narrator that is not downloaded yet starts its download and
  // switches to it when it is ready; narration carries on meanwhile.
  if (needsDownload(voiceId)) {
    selectAfterDownload = voiceId;
    if (localVoiceDownloading.value !== voiceId) void startVoiceDownload(voiceId);
    return;
  }
  applyVoiceChoice(voiceId);
  narratorOpen.value = false;
};

watch(readerMode, (mode, previous) => {
  if (mode === "listen" && previous) sampleScrollChunk();
  // The page pauses its hidden reading-surface work (narration scrolling and
  // per-word highlighting) while the Listen screen covers it.
  emit("mode-change", mode);
  if (mode === "read" && previous === "listen") repaintAnnotations();
}, { immediate: true });

// Ask the engine to go back to the cloud narrators. It reports whether it
// actually managed it, so a still-dead connection says so instead of silently
// falling back a second time.
const retryNaturalVoices = async () => {
  if (retryingOnlineVoices.value) return;
  retryingOnlineVoices.value = true;
  try {
    const restored = await retryOnlineVoices();
    if (restored) {
      addToast("Edge voice restored.", "success");
      narratorOpen.value = false;
    } else {
      addToast("Edge voices are unavailable. Phone narration will continue.", "error");
    }
  } finally {
    retryingOnlineVoices.value = false;
  }
};

const cycleSpeed = () => {
  const current = SPEED_OPTIONS.indexOf(Number(ttsSpeed.value));
  const next = SPEED_OPTIONS[(current + 1) % SPEED_OPTIONS.length];
  setSpeed(next);
};



// Make sure the device-voice list is loaded whenever a narrator picker opens
// offline, and as soon as the device goes offline while the reader is open.
watch([narratorOpen, voicePickerOpen], ([narrator, picker]) => {
  if ((narrator || picker) && useOfflineVoice.value) loadDeviceVoices();
});

watch(useOfflineVoice, (offline) => {
  if (offline) loadDeviceVoices();
});

// ── Long-press "Read from here" ────────────────────────────────────────────

// Selection is the browser's own: long-pressing a word gives real selection
// handles for free, and dragging them extends the range. A custom long-press
// used to pre-empt that with a one-item "Read from here" bubble, which meant
// no handles and no way to act on more than a sentence. Now the app only
// watches for a settled selection and offers actions on it.

const selectionMenu = ref({
  visible: false, x: 0, y: 0, chunkIdx: -1,
  text: "", anchor: null, existingId: "", color: "", hasNote: false, startOnColors: false,
});
const noteEditor = ref({ visible: false, quote: "", initial: "", id: "", anchor: null });

const hideSelectionMenu = () => {
  selectionMenu.value = { ...selectionMenu.value, visible: false, startOnColors: false };
};

const cancelLongPress = () => {
  // Kept as a no-op hook: scroll and unmount handlers call it, and the browser
  // now owns the press itself.
  hideSelectionMenu();
};

// Where to float the menu: above the selection when there is room, below it
// otherwise, so it never covers the words being acted on.
const menuPointForRange = (rect) => {
  const above = rect.top - 66;
  return {
    x: rect.left + rect.width / 2,
    y: above > 80 ? above : Math.min(rect.bottom + 12, window.innerHeight - 120),
  };
};

const openSelectionMenu = ({ anchor, rect, existing = null, startOnColors = false }) => {
  const point = menuPointForRange(rect);
  selectionMenu.value = {
    visible: true,
    x: point.x,
    y: point.y,
    chunkIdx: anchor?.startChunk ?? -1,
    text: anchor?.text || existing?.text || "",
    anchor: anchor || existing || null,
    existingId: existing?.id || "",
    color: existing?.color || "",
    hasNote: !!existing?.note,
    startOnColors,
  };
  // Warm the audio while the menu is open so "Read from here" starts instantly.
  if (anchor?.startChunk >= 0) props.prewarmChunk?.(anchor.startChunk);
};

// A settled selection inside the book text opens the menu. Fired from pointer
// release rather than `selectionchange`, which fires continuously while the
// handles are being dragged.
const onSelectionSettled = () => {
  if (readerMode.value !== "read" || noteEditor.value.visible) return;
  const selection = window.getSelection?.();
  if (!selection || selection.isCollapsed) {
    if (!noteEditor.value.visible) hideSelectionMenu();
    return;
  }
  const anchor = anchorFromSelection(selection);
  if (!anchor) return;
  const rect = selection.getRangeAt(0).getBoundingClientRect();
  if (!rect || (!rect.width && !rect.height)) return;
  openSelectionMenu({ anchor, rect });
};

// Backup trigger for the menu.
//
// Pointer release alone was not enough: once Android's WebView enters selection
// mode on a long press it can swallow the touchend that ended it, so the menu
// sometimes never appeared at all. `selectionchange` fires continuously while
// the handles are dragged, so a short quiet period is what "settled" means here.
const SELECTION_SETTLE_MS = 180;
let _selectionSettleTimer = null;

const onSelectionChange = () => {
  if (readerMode.value !== "read" || noteEditor.value.visible) return;
  if (_selectionSettleTimer) clearTimeout(_selectionSettleTimer);
  _selectionSettleTimer = setTimeout(() => {
    _selectionSettleTimer = null;
    onSelectionSettled();
  }, SELECTION_SETTLE_MS);
};

// Tapping an existing highlight reopens it — the likely intent is recolouring
// or removing, so the menu opens straight on the colour row.
const onAnnotationTap = (event) => {
  const mark = event.target?.closest?.("mark[data-annotation-id]");
  if (!mark) return false;
  const existing = annotations.value.find((item) => item.id === mark.dataset.annotationId);
  if (!existing) return false;
  event.stopPropagation();
  if (existing.note) {
    openNoteEditor(existing);
    return true;
  }
  openSelectionMenu({ anchor: null, rect: mark.getBoundingClientRect(), existing, startOnColors: true });
  return true;
};

// ── Selection actions ───────────────────────────────────────────────────────

const clearNativeSelection = () => {
  try { window.getSelection?.()?.removeAllRanges(); } catch {}
};

const selectionRead = () => {
  const chunk = selectionMenu.value.chunkIdx;
  hideSelectionMenu();
  clearNativeSelection();
  if (chunk >= 0) emit("read-from-chunk", chunk);
};

const selectionCopy = async () => {
  const text = selectionMenu.value.text;
  hideSelectionMenu();
  try {
    await navigator.clipboard.writeText(text);
    addToast("Copied.", "success");
  } catch {
    addToast("Could not copy that text.", "error");
  }
  clearNativeSelection();
};

const selectionDictionary = () => {
  const term = selectionMenu.value.text.trim();
  hideSelectionMenu();
  clearNativeSelection();
  if (!term) return;
  // "define" biases Google straight to its dictionary card for single words
  // while still returning sensible results for a phrase.
  const url = `https://www.google.com/search?q=${encodeURIComponent(`define ${term}`)}`;
  window.open(url, "_blank", "noopener");
};

const persistAnnotation = async (patch) => {
  const base = selectionMenu.value.anchor;
  if (!base) return null;
  return saveAnnotation({
    id: selectionMenu.value.existingId || undefined,
    bookId: props.book?.id,
    startChunk: base.startChunk,
    startOffset: base.startOffset,
    endChunk: base.endChunk,
    endOffset: base.endOffset,
    text: base.text,
    ...patch,
  });
};

const selectionHighlight = async (colorId) => {
  const existingNote = selectionMenu.value.hasNote
    ? annotations.value.find((a) => a.id === selectionMenu.value.existingId)?.note
    : undefined;
  await persistAnnotation({ color: colorId, ...(existingNote ? { note: existingNote } : {}) });
  hideSelectionMenu();
  clearNativeSelection();
  await repaintAnnotations();
};

const selectionRemove = async () => {
  const id = selectionMenu.value.existingId;
  hideSelectionMenu();
  clearNativeSelection();
  if (id) await deleteAnnotation(id);
  await repaintAnnotations();
};

const openNoteEditor = (existing = null) => {
  // The anchor is already captured, and leaving the native selection up puts
  // Android's own text toolbar over the sheet the keyboard is about to reveal.
  clearNativeSelection();
  noteEditor.value = {
    visible: true,
    quote: existing?.text || selectionMenu.value.text,
    initial: existing?.note || "",
    id: existing?.id || selectionMenu.value.existingId || "",
    anchor: existing || selectionMenu.value.anchor,
  };
  hideSelectionMenu();
};

const closeNoteEditor = () => {
  noteEditor.value = { visible: false, quote: "", initial: "", id: "", anchor: null };
  clearNativeSelection();
};

const saveNote = async (text) => {
  const anchor = noteEditor.value.anchor;
  if (anchor) {
    await saveAnnotation({
      id: noteEditor.value.id || undefined,
      bookId: props.book?.id,
      startChunk: anchor.startChunk,
      startOffset: anchor.startOffset,
      endChunk: anchor.endChunk,
      endOffset: anchor.endOffset,
      text: anchor.text,
      color: anchor.color || "yellow",
      note: text,
    });
  }
  closeNoteEditor();
  await repaintAnnotations();
  addToast("Note saved.", "success");
};

const deleteNote = async () => {
  const id = noteEditor.value.id;
  closeNoteEditor();
  if (id) await deleteAnnotation(id);
  await repaintAnnotations();
  addToast("Note deleted.", "info");
};

// ── Progressive section mounting ───────────────────────────────────────────
//
// Sections arrive as placeholders (html === null) until the page mounts them.
// When a placeholder gets near the viewport, ask the page to mount it now so
// fast scrolling never outruns the idle-time mounting.

let _placeholderObserver = null;

const observePlaceholders = async () => {
  if (typeof IntersectionObserver === "undefined") return;
  await nextTick();
  _placeholderObserver?.disconnect();
  const placeholders = document.querySelectorAll("[data-section-placeholder]");
  if (!placeholders.length) return;

  // Mount a few screens ahead — enough that a section is ready before it
  // scrolls into view, small enough that the callback never hands the page a
  // dozen sections to parse in one tick. A very wide margin meant opening a
  // long book fired mount-section for ~13 screens of content at once, and the
  // resulting innerHTML parse + relayout was the freeze on open.
  _placeholderObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const index = Number(entry.target.dataset.sectionPlaceholder);
      if (!Number.isNaN(index)) emit("mount-section", index);
      _placeholderObserver?.unobserve(entry.target);
    }
  }, { rootMargin: `${MOUNT_LOOKAHEAD_PX}px 0px` });

  placeholders.forEach((el) => _placeholderObserver.observe(el));
};

// Safety net for the brief window before the page has mounted the whole book.
//
// The page now fills every section in within a few hundred milliseconds, so by
// the time a scroll gets going there is usually nothing left to do here. What
// remains near the viewport is mounted immediately and uncapped: capping it
// per-frame only recreated the drip that let scrolling outrun mounting.
const MOUNT_LOOKAHEAD_PX = 2400;

const mountNearbyPlaceholders = () => {
  const container = props.readerRefs?.chaptersContainerRef?.value;
  const placeholders = (container ?? document).querySelectorAll("[data-section-placeholder]");
  if (!placeholders.length) return;

  const behind = window.innerHeight;
  for (const el of placeholders) {
    const rect = el.getBoundingClientRect();
    if (rect.bottom < -behind || rect.top > MOUNT_LOOKAHEAD_PX) continue;
    const index = Number(el.dataset.sectionPlaceholder);
    if (!Number.isNaN(index)) emit("mount-section", index);
  }
};

// Watch only the chapter COUNT, not the array identity. mobileChapterList
// returns a fresh array on every section mount, so watching the array itself
// re-ran the observer setup dozens of times during load — thrashing the
// IntersectionObserver so some sections never mounted. The count changes only
// when a new book loads.
watch(
  () => props.chapterList.length,
  () => { observePlaceholders(); },
);

// ── Scroll-linked dock / bottom nav swap ───────────────────────────────────
//
// Direction changes reset the opposite travel counter, so tiny scroll jitter
// can't flip the dock state back and forth mid-animation.

let _mountScrollRaf = null;

const onScroll = () => {
  const nextY = window.scrollY || 0;
  const delta = nextY - lastScrollY;
  lastScrollY = Math.max(0, nextY);

  // A fling keeps scrolling long after the finger is gone, and that is exactly
  // when a measuring slice is most visible as a stutter.
  noteInteraction();

  if (selectionMenu.value.visible) hideSelectionMenu();
  cancelLongPress();

  // Throttled fallback mount so fast scrolling never reveals a blank page.
  if (_mountScrollRaf === null) {
    _mountScrollRaf = requestAnimationFrame(() => {
      _mountScrollRaf = null;
      mountNearbyPlaceholders();
    });
  }
};

const updateOnlineStatus = () => {
  isOffline.value = typeof navigator !== "undefined" && navigator.onLine === false;
};

onMounted(async () => {
  // An explicit ?mode= (from the Read/Listen buttons or the mini player) wins;
  // otherwise fall back to the last mode the reader was left in.
  const queryMode = route.query?.mode;
  if (queryMode === "read" || queryMode === "listen") {
    setReaderMode(queryMode);
  } else {
    try {
      const storedMode = localStorage.getItem(READER_MODE_KEY);
      if (storedMode === "read" || storedMode === "listen") readerMode.value = storedMode;
    } catch {}
  }
  lastScrollY = window.scrollY || 0;
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("touchstart", noteInteraction, { passive: true });
  window.addEventListener("touchmove", noteInteraction, { passive: true });
  document.addEventListener("selectionchange", onSelectionChange);
  window.addEventListener("resize", updatePageGeometry);
  updateOnlineStatus();
  window.addEventListener("online", updateOnlineStatus);
  window.addEventListener("offline", updateOnlineStatus);
  observePlaceholders();
  await nextTick();
  updatePageGeometry();
  buildPageMap();

});

// The page fetches the book AFTER this component mounts, so the id is not
// available in onMounted — load the annotations when it arrives instead.
watch(() => props.book?.id, (id) => {
  if (id) loadAnnotations(id);
}, { immediate: true });

// Repainting needs BOTH sides to be ready: the annotations, and the DOM they
// are painted into. Either can arrive first — a small book is fully rendered
// before the store finishes loading, a large one the other way round — so this
// watches both rather than chaining the paint onto the load. Chaining it meant
// a book whose sections were already mounted never got a second chance, and
// nothing was ever painted.
watch(
  [
    bookAnnotations,
    () => props.chapterList.length,
    usePagedReader,
    // In scroll mode the sentences are wrapped in chunk spans over idle slices
    // AFTER the section HTML lands. Painting on "content rendered" alone found
    // no spans to anchor to and silently did nothing.
    () => props.readerRefs?.chunkMapVersion?.value,
  ],
  () => { repaintAnnotations(); },
  { immediate: true },
);

onUnmounted(() => {
  stopPageSyncCamera();
  window.removeEventListener("scroll", onScroll);
  window.removeEventListener("touchstart", noteInteraction);
  window.removeEventListener("touchmove", noteInteraction);
  document.removeEventListener("selectionchange", onSelectionChange);
  if (_selectionSettleTimer) clearTimeout(_selectionSettleTimer);
  window.removeEventListener("resize", updatePageGeometry);
  window.removeEventListener("online", updateOnlineStatus);
  window.removeEventListener("offline", updateOnlineStatus);
  cancelLongPress();
  cancelChromeAutoHide();
  _pageMapToken += 1;
  _placeholderObserver?.disconnect();
  if (_mountScrollRaf !== null) cancelAnimationFrame(_mountScrollRaf);
  // Leave the DOM as we found it: marks wrap the book's own text nodes.
  const root = annotationRoot();
  if (root) clearAnnotationMarks(root);
});
</script>

<style scoped>
.reader-mobile-page {
  --mobile-reader-bg: var(--color-reader-light-background);
  --mobile-reader-text: var(--color-reader-light-text);
  --mobile-reader-muted: var(--color-reader-light-muted);
  /* Raised surfaces (pill, play button) follow the reader theme. */
  --mobile-reader-surface: var(--color-reader-light-page);
  --dock-swap-duration: 0.32s;
  --dock-swap-ease: cubic-bezier(0.33, 1, 0.68, 1);
  /* Read mode never renders the app's tab bar — in scroll mode or page mode
     alike — so the chapter dock always sits at the screen edge. */
  --bottom-nav-space: env(safe-area-inset-bottom);
  min-height: 100vh;
  background: var(--mobile-reader-bg);
  color: var(--mobile-reader-text);
  font-family: var(--mobile-font-family);
}

.reader-mobile-page.dark {
  --mobile-reader-bg: var(--color-reader-dark-background);
  --mobile-reader-text: var(--color-reader-dark-text);
  --mobile-reader-muted: var(--color-reader-dark-muted);
  --mobile-reader-surface: var(--color-reader-dark-page);
}

/* "Book brown" — warm paper background, chosen from Display settings.
   Declared after .dark so it wins in either theme. */
.reader-mobile-page.sepia {
  --mobile-reader-bg: #ecdfc8;
  --mobile-reader-text: #43331f;
  --mobile-reader-muted: #8a7454;
  --mobile-reader-surface: #f6ecd9;
}

/* The app's tab bar renders inside the reader page, so it follows the reader's
   paper colour — "Book brown", dark, or light — exactly like the top bar does.
   Left on --color-background-app it was the one strip of app chrome that stayed
   grey while the rest of the page turned brown. */
.reader-mobile-page :deep(.mobile-bottom-nav) {
  --nav-surface-color: var(--mobile-reader-bg);
}

.reader-mobile-page :deep(.mobile-bottom-nav.material-current) {
  background: color-mix(in srgb, var(--mobile-reader-bg) var(--nav-opacity), transparent);
  box-shadow: 0 -2px 10px color-mix(in srgb, var(--mobile-reader-text) 8%, transparent);
}

/* Brand purple fought the warm page the same way the mode toggle did, so the
   tabs tint with the reader's own text colour instead. */
.reader-mobile-page :deep(.mobile-nav-item) {
  color: color-mix(in srgb, var(--mobile-reader-text) 55%, transparent);
}

.reader-mobile-page :deep(.mobile-nav-item.active) {
  color: var(--mobile-reader-text);
}

.reader-mobile-topbar {
  position: fixed;
  top: 0;
  right: 0;
  left: 0;
  z-index: 1150;
  display: grid;
  /* Symmetric side columns keep the Listen/Read toggle exactly centred even
     though the right side holds two icons and the left only one. */
  grid-template-columns: 88px minmax(0, 1fr) 88px;
  align-items: center;
  min-height: 52px;
  padding: env(safe-area-inset-top) 8px 0;
  background: var(--mobile-reader-bg);
}

/* Read mode: a quiet, paper-toned control. A saturated purple pill fought the
   book page it sits above, so the track is a soft tint of the reader's own text
   colour and the active pill is the raised reader surface. */
.reader-mode-toggle {
  display: inline-flex;
  justify-self: center;
  padding: 3px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--mobile-reader-text) 9%, transparent);
}

.reader-mode-toggle button {
  min-width: 74px;
  padding: 6px 16px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: color-mix(in srgb, var(--mobile-reader-text) 60%, transparent);
  cursor: pointer;
  font-size: 13px;
  font-weight: 600;
  transition: background-color 0.18s ease, color 0.18s ease;
}

.reader-mode-toggle button.active {
  background: var(--mobile-reader-surface);
  color: var(--mobile-reader-text);
  box-shadow: 0 1px 4px rgba(15, 23, 42, 0.14);
}

/* On dark paper the raised surface (#27262d) is barely a shade off the page
   (#18171c), so the selected mode read as no selection at all — and a dark drop
   shadow adds nothing on a dark background. Lift the pill with the reader's own
   text colour instead. */
.reader-mobile-page.dark .reader-mode-toggle button.active {
  background: color-mix(in srgb, var(--mobile-reader-text) 26%, var(--mobile-reader-bg));
  color: #fff;
  box-shadow: none;
}

.reader-top-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
}

.reader-nav-btn {
  display: inline-grid;
  width: 38px;
  height: 38px;
  place-items: center;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--mobile-reader-text);
  cursor: pointer;
  font-size: 21px;
}

/* The book owns the whole screen. The top bar and chapter dock are fixed
   layers that float OVER the text when summoned, so reserving space for them
   here would leave a dead band above and below the page whenever the chrome is
   hidden — which is its default state in Read mode. The bottom padding is the
   one exception: it is scroll runway, not a gap, so the last lines of the book
   can still be scrolled clear of the dock. */
.reader-mobile-content {
  padding: calc(env(safe-area-inset-top) + 10px) var(--mr-margin, 20px)
    calc(env(safe-area-inset-bottom) + 96px);
}

/* Brightness dimmer: above the page and its chrome, below the sheets. */
.reader-dim-layer {
  position: fixed;
  inset: 0;
  z-index: 3200;
  background: #000;
  pointer-events: none;
  transition: opacity 0.12s linear;
}

/* Paper: a soft warm white. Night: a deep blue-black that stays dark even in
   the light app theme. Declared after .dark so a pinned colour wins. */
.reader-mobile-page.paper {
  --mobile-reader-bg: #f7f2e8;
  --mobile-reader-text: #2b2620;
  --mobile-reader-muted: #8b8172;
  --mobile-reader-surface: #fffaf0;
}

.reader-mobile-page.night {
  --mobile-reader-bg: #14161c;
  --mobile-reader-text: #d9d6cf;
  --mobile-reader-muted: #8c8a86;
  --mobile-reader-surface: #1d2028;
}

/* ── Listen mode ──────────────────────────────────────────────────────────
   Fixed layer above the reading content (below the topbar controls). The
   content stays mounted underneath so narration auto-follow and the section
   observers keep the page indicator in sync. */
.reader-listen-view {
  position: fixed;
  inset: 0;
  z-index: 1100;
  display: flex;
  flex-direction: column;
  align-items: center;
  overflow: hidden;
  padding: calc(66px + env(safe-area-inset-top)) 18px calc(8px + env(safe-area-inset-bottom));
  background: var(--mobile-reader-bg);
  color: var(--mobile-reader-text);
  /* The panel is a player, not a scroll surface — don't pan the page behind. */
  touch-action: none;
}

.listen-cover img {
  display: block;
  width: auto;
  height: auto;
  max-width: min(64vw, 242px);
  max-height: 41vh;
  border-radius: 8px;
  box-shadow: var(--shadow-cover);
}

/* ── Narrator orb ─────────────────────────────────────────────────────────
   The orb video is cropped to a circle (slightly oversized so its square
   edges never show). --voice is 0 at rest and rises toward 1 on each spoken
   word, falling back in pauses: the core swells, a ring pushes out and a
   soft glow of the orb's own colours breathes around it. */
.listen-orb {
  --voice: 0;
  --orb-size: min(56vw, 214px, 32vh);
  position: relative;
  display: grid;
  width: var(--orb-size);
  height: var(--orb-size);
  flex: 0 0 auto;
  place-items: center;
  margin-top: 4px;
}

.listen-orb > span {
  grid-area: 1 / 1;
  border-radius: 50%;
}

.listen-orb-core {
  position: relative;
  z-index: 2;
  display: block;
  width: 100%;
  height: 100%;
  overflow: hidden;
  transform: scale(calc(0.96 + var(--voice) * 0.07));
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.16);
  will-change: transform;
}

.listen-orb-core video {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transform: scale(1.04);
  pointer-events: none;
}

/* Glow: the orb's poster frame, faded at the edge by a radial mask. */
.listen-orb-halo {
  z-index: 0;
  width: 100%;
  height: 100%;
  background: var(--orb-poster) center / cover no-repeat;
  -webkit-mask-image: radial-gradient(circle, #000 38%, transparent 70%);
  mask-image: radial-gradient(circle, #000 38%, transparent 70%);
  opacity: calc(0.18 + var(--voice) * 0.5);
  transform: scale(calc(1.18 + var(--voice) * 0.32));
  will-change: transform, opacity;
}

.listen-orb-ring {
  z-index: 1;
  width: 100%;
  height: 100%;
  border: 1px solid color-mix(in srgb, var(--listen-word-ink, #fff) 45%, transparent);
  opacity: calc(var(--voice) * 0.55);
  transform: scale(calc(1 + var(--voice) * 0.1));
  will-change: transform, opacity;
}

/* The orb is shorter than a cover, so on its own the player would ride up the
   screen. Auto margins centre the orb in the free space and keep the title,
   text and controls sitting at the bottom, where they are with a cover. */
.reader-listen-view.orb-mode .listen-orb {
  margin-block: auto;
}

/* Halo off: no glow and no drop shadow — just the orb. */
.listen-orb.no-halo .listen-orb-core {
  box-shadow: none;
}

/* Paused / not narrating: the orb rests, its pulse at zero. */
.listen-orb:not(.speaking) {
  --voice: 0 !important;
}

/* Paused: the orb videos simply stop on their current frame (see
   syncOrbVideos); no colour change. */

/* Orb-mode backdrop: the orb's colours as a very light wash (no blur), fading
   into the page like the cover behind the series detail hero. */
.listen-orb-bg {
  position: absolute;
  inset: 0;
  z-index: 0;
  overflow: hidden;
  pointer-events: none;
}

.listen-orb-bg video {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  opacity: 0.2;
  transform: scale(1.25);
}

.reader-mobile-page.dark .listen-orb-bg video,
.reader-mobile-page.night .listen-orb-bg video {
  opacity: 0.26;
}

.listen-orb-bg::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--mobile-reader-bg) 10%, transparent) 0%,
    color-mix(in srgb, var(--mobile-reader-bg) 55%, transparent) 58%,
    var(--mobile-reader-bg) 100%
  );
}

/* Strong bleed: the orb's colours fill much more of the screen, blurred. A
   64 px copy is blurred and scaled up by the compositor (see orbBleedScale):
   the same soft wash for a tiny fraction of the per-frame GPU work. */
.listen-orb-bg.is-blur video {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 64px;
  height: 64px;
  opacity: 0.6;
  filter: blur(2.5px) saturate(1.35);
  transform: translate(-50%, -50%) scale(var(--bleed-scale, 20));
}

.reader-mobile-page.dark .listen-orb-bg.is-blur video,
.reader-mobile-page.night .listen-orb-bg.is-blur video {
  opacity: 0.55;
}

.listen-orb-bg.is-blur::after {
  background: linear-gradient(
    180deg,
    transparent 0%,
    color-mix(in srgb, var(--mobile-reader-bg) 25%, transparent) 60%,
    color-mix(in srgb, var(--mobile-reader-bg) 70%, transparent) 100%
  );
}

.reader-listen-view > .listen-orb-bg {
  position: absolute;
  z-index: 0;
}

/* Let the wash run up behind the top bar. */
.reader-mobile-page.listen-orb-mode .reader-mobile-topbar {
  background: transparent;
}


.listen-title {
  margin: 16px 0 2px;
  font-size: 17px;
  font-weight: 500;
  line-height: 1.25;
  text-align: center;
}

.listen-byline {
  margin: 0 0 7px;
  color: var(--mobile-reader-muted);
  font-size: 12.5px;
  text-align: center;
}

.listen-summary {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 9px;
  min-height: 30px;
  margin-bottom: 12px;
  color: var(--mobile-reader-muted);
  font-size: 12px;
  font-weight: 500;
  text-align: center;
}
.listen-summary-toggle {
  position: relative;
  display: inline-grid;
  width: 28px;
  height: 28px;
  flex: 0 0 auto;
  place-items: center;
  padding: 0;
  border: 1px solid rgba(255, 255, 255, .18);
  border-radius: 50%;
  background: rgba(255, 255, 255, .18);
  color: var(--mobile-reader-text);
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
}
.listen-summary-toggle i { position: absolute; top: 50%; left: 50%; display: block; line-height: 1; transform: translate(-50%, -50%); }

.listen-progress {
  display: grid;
  grid-template-columns: 48px minmax(0, 1fr) 48px;
  gap: 6px;
  align-items: center;
  width: 100%;
  color: var(--mobile-reader-muted);
  font-size: 11px;
}

.listen-progress span:last-child {
  text-align: right;
}

.listen-progress input {
  width: 100%;
  height: 5px;
  appearance: none;
  -webkit-appearance: none;
  border-radius: 999px;
  background: linear-gradient(
    to right,
    var(--color-progress-fill) var(--fill, 0%),
    color-mix(in srgb, var(--mobile-reader-muted) 30%, transparent) var(--fill, 0%)
  );
  touch-action: pan-x;
}

.listen-progress input::-webkit-slider-thumb {
  appearance: none;
  -webkit-appearance: none;
  width: 14px;
  height: 14px;
  border: 0;
  border-radius: 50%;
  background: var(--color-progress-fill);
}

.listen-controls {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  gap: 8px;
  margin: 10px 0 5px;
}

.listen-controls button {
  display: grid;
  width: 44px;
  height: 44px;
  place-items: center;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--mobile-reader-text);
  cursor: pointer;
  font-size: 24px;
}

.listen-controls .listen-skip {
  display: grid;
  place-items: center;
}

.listen-controls .listen-play {
  font-size: 38px;
}

/* Speed + narrator: secondary controls on the outer edges. */
.listen-controls .listen-aux {
  width: 40px;
  height: 40px;
  color: var(--mobile-reader-muted);
  font-size: 20px;
}

.listen-controls .listen-aux:first-child {
  font-size: 15px;
  font-weight: 600;
}

.listen-page-nav {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  gap: 8px;
  align-items: center;
  width: 100%;
  margin: 2px 0 0;
}

.listen-page-step {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  min-height: 40px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--mobile-reader-muted);
  cursor: pointer;
  font-size: 12px;
  font-weight: 400;
}

.listen-page-step:disabled {
  opacity: 0;
  pointer-events: none;
}

.listen-page-step.prev {
  justify-self: start;
}

.listen-page-step.next {
  justify-self: end;
}

.listen-page-step i {
  font-size: 16px;
}

.listen-page-current {
  font-size: 12px;
  font-weight: 400;
}

.listen-text-toggle {
  display: grid;
  width: 42px;
  height: 30px;
  flex: 0 0 auto;
  place-items: center;
  margin: -12px 0 6px;
  padding: 0;
  border: 1px solid color-mix(in srgb, var(--mobile-reader-muted) 42%, transparent);
  border-radius: 999px;
  background: color-mix(in srgb, var(--mobile-reader-surface) 78%, var(--mobile-reader-text) 22%);
  color: var(--mobile-reader-text);
  cursor: pointer;
  font-size: 21px;
}

.reader-listen-view.text-hidden {
  justify-content: center;
  padding-bottom: calc(38px + env(safe-area-inset-bottom));
}

.reader-listen-view.text-hidden .listen-page-nav {
  margin-bottom: 14px;
}

.reader-listen-view.text-hidden .listen-text-toggle {
  margin-bottom: 0;
}

.listen-text {
  display: grid;
  flex: 0 0 auto;
  width: calc(100% - 12px);
  min-height: 68px;
  box-sizing: border-box;
  align-items: center;
  padding-inline: 6px;
}

.listen-page-sync {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  align-self: flex-start;
  gap: 7px;
  min-height: 32px;
  margin: 0 0 12px 6px;
  padding: 0 12px;
  border: 1px solid color-mix(in srgb, var(--mobile-reader-text) 16%, transparent);
  border-radius: 999px;
  background: color-mix(in srgb, var(--mobile-reader-surface) 70%, transparent);
  color: var(--mobile-reader-text);
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
}
.listen-page-sync i { font-size: 15px; }
.reader-listen-view.bg-blur .listen-page-sync {
  border-color: rgba(255, 255, 255, .16);
  background: rgba(255, 255, 255, .24);
  color: #fff;
  box-shadow: 0 2px 8px rgba(0, 0, 0, .22);
  backdrop-filter: blur(14px) saturate(140%);
  -webkit-backdrop-filter: blur(14px) saturate(140%);
}
.reader-listen-view.bg-blur .listen-summary { color: rgba(255, 255, 255, .84); text-shadow: 0 1px 4px rgba(0, 0, 0, .5); }
.reader-listen-view.bg-blur .listen-summary-toggle { color: #fff; backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); }

/* ── Orb player ──────────────────────────────────────────────────────────
   Orb mode only; the cover player keeps its own look. One ink — the page's
   text colour (near-black on light paper, white in dark/night) — with quiet
   tints of it for secondary text and fills, so everything reads on whatever
   colour the orb washes the page with. */
.reader-mobile-page.listen-orb-mode {
  --orb-ink: var(--mobile-reader-text);
  --orb-muted: color-mix(in srgb, var(--orb-ink) 54%, transparent);
  --orb-fill: color-mix(in srgb, var(--orb-ink) 8%, transparent);
  --orb-track: color-mix(in srgb, var(--orb-ink) 16%, transparent);
  --orb-on-ink: var(--mobile-reader-bg);
}
.reader-mobile-page.listen-orb-mode.dark,
.reader-mobile-page.listen-orb-mode.night {
  --orb-ink: #fff;
  --orb-fill: rgba(255, 255, 255, 0.14);
  --orb-track: rgba(255, 255, 255, 0.22);
  --orb-on-ink: #111;
}

/* Listen / Read: an iOS segmented control in the same ink. */
.reader-mobile-page.listen-orb-mode .reader-mode-toggle {
  background: var(--orb-fill);
}
.reader-mobile-page.listen-orb-mode .reader-mode-toggle button {
  color: var(--orb-muted);
  font-weight: 500;
}
.reader-mobile-page.listen-orb-mode .reader-mode-toggle button.active {
  background: #fff;
  color: #111;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
}
.reader-mobile-page.listen-orb-mode.dark .reader-mode-toggle button.active,
.reader-mobile-page.listen-orb-mode.night .reader-mode-toggle button.active {
  background: rgba(255, 255, 255, 0.24);
  color: #fff;
  box-shadow: none;
}
.reader-mobile-page.listen-orb-mode .reader-nav-btn {
  color: var(--orb-ink);
}

.reader-listen-view.orb-mode {
  color: var(--orb-ink);
}
.reader-listen-view.orb-mode .listen-title {
  margin-top: 18px;
  color: var(--orb-ink);
  font-size: 21px;
  font-weight: 400;
}
.reader-listen-view.orb-mode .listen-byline {
  margin-bottom: 10px;
  color: var(--orb-muted);
  font-size: 14px;
}
.reader-listen-view.orb-mode .listen-summary {
  gap: 6px;
  margin-bottom: 18px;
  color: var(--orb-muted);
  font-size: 13.5px;
  font-weight: 400;
}
/* Just the arrow, in line with the text: no disc behind it. */
.reader-listen-view.orb-mode .listen-summary-toggle {
  width: 24px;
  height: 24px;
  border: 0;
  background: none;
  color: var(--orb-muted);
  font-size: 19px;
}

.reader-listen-view.orb-mode .listen-page-sync {
  gap: 8px;
  min-height: 40px;
  margin: 2px 0 16px 6px;
  padding: 0 18px 0 15px;
  border: 0;
  background: var(--orb-fill);
  color: var(--orb-ink);
  font-size: 14px;
  font-weight: 400;
  box-shadow: none;
}
.reader-listen-view.orb-mode .listen-page-sync i { font-size: 18px; }

/* Scrubber: ink fill with a solid ink dot, on a faint track. */
.reader-listen-view.orb-mode .listen-progress {
  grid-template-columns: 54px minmax(0, 1fr) 62px;
  gap: 8px;
  color: var(--orb-muted);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.reader-listen-view.orb-mode .listen-progress input {
  height: 4px;
  background: linear-gradient(to right, var(--orb-ink) var(--fill, 0%), var(--orb-track) var(--fill, 0%));
}
.reader-listen-view.orb-mode .listen-progress input::-webkit-slider-thumb {
  width: 16px;
  height: 16px;
  background: var(--orb-ink);
}

.reader-listen-view.orb-mode .listen-controls {
  margin: 16px 0 10px;
}
.reader-listen-view.orb-mode .listen-controls button {
  color: var(--orb-ink);
}
/* Speed, skips and narrator: one design in both players, in the page's ink
   (the orb and cover players differ only in scrubber, play button and page
   steps). */
.reader-listen-view .listen-controls .listen-aux {
  width: 44px;
  height: 44px;
  color: var(--listen-control-ink, var(--mobile-reader-text));
  font-size: 23px;
}
.reader-listen-view .listen-controls .listen-aux:first-child {
  font-size: 19px;
  font-weight: 400;
}
.reader-listen-view .listen-controls .listen-skip {
  width: 48px;
  height: 48px;
  color: var(--listen-control-ink, var(--mobile-reader-text));
}
.reader-listen-view.bg-blur {
  --listen-control-ink: #fff;
}
.reader-listen-view.orb-mode {
  --listen-control-ink: var(--orb-ink);
}
.listen-skip-icon {
  width: 32px;
  height: 32px;
  overflow: visible;
}
.listen-skip-icon path {
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.listen-skip-icon text {
  fill: currentColor;
  font-family: inherit;
  font-size: 10px;
  font-weight: 600;
  text-anchor: middle;
}
/* The big round play/pause: solid ink with the page colour inside it. */
.reader-listen-view.orb-mode .listen-controls .listen-play {
  width: 64px;
  height: 64px;
  background: var(--orb-ink);
  color: var(--orb-on-ink);
  font-size: 32px;
}

.reader-listen-view.orb-mode .listen-page-nav {
  color: var(--orb-muted);
}
.reader-listen-view.orb-mode .listen-page-step {
  color: var(--orb-muted);
  font-size: 14px;
}
.reader-listen-view.orb-mode .listen-page-current {
  color: var(--orb-ink);
  font-size: 14px;
  font-weight: 600 !important;
}

.page-sync-overlay {
  position: fixed;
  inset: 0;
  z-index: 3000;
  overflow: hidden;
  background: #080511;
  color: white;
  font-family: inherit;
}
.page-sync-video { width: 100%; height: 100%; object-fit: cover; }
.page-sync-shade { position: absolute; inset: 0; display: grid; place-items: center; background: rgba(5, 3, 13, .32); pointer-events: none; }
.page-sync-frame { width: min(84vw, 470px); height: min(62vh, 660px); border: 3px solid var(--color-brand-primary); border-radius: 14px; box-shadow: 0 0 0 999px rgba(5, 3, 13, .38), 0 0 24px color-mix(in srgb, var(--color-brand-primary) 55%, transparent); }
.page-sync-top { position: absolute; top: calc(16px + env(safe-area-inset-top)); left: 18px; right: 18px; display: flex; align-items: center; gap: 16px; font-size: 17px; }
.page-sync-top button { border: 0; background: #22172f; color: white; width: 42px; height: 42px; border-radius: 50%; font-size: 24px; }
.page-sync-bottom { position: absolute; bottom: calc(22px + env(safe-area-inset-bottom)); left: 0; right: 0; display: flex; flex-direction: column; align-items: center; gap: 14px; }
.page-sync-bottom p { margin: 0; font-size: 14px; text-align: center; text-shadow: 0 1px 5px black; }
.page-sync-shutter { width: 74px; height: 74px; border: 6px solid white; border-radius: 50%; background: var(--color-brand-primary); box-shadow: inset 0 0 0 4px var(--color-brand-primary); }
.page-sync-shutter:disabled { opacity: .45; }
.page-sync-upload { border: 0; background: none; color: white; text-decoration: underline; font: inherit; font-size: 13px; }
.page-sync-file { display: none; }
.page-sync-working { display: grid; place-items: center; padding: 24px; background: #f8f8fa; color: #29252e; }
.page-sync-status { width: min(100%, 380px); padding: 30px 26px; border: 1px solid #e7e5ea; border-radius: 22px; background: #fff; box-shadow: 0 10px 35px rgba(35, 25, 45, .07); text-align: center; }
.page-sync-status > i { font-size: 38px; color: #61586b; }
.page-sync-status h2 { margin: 12px 0 20px; font-size: 21px; }
.page-sync-status p { line-height: 1.5; }
.page-sync-status ol { list-style: none; padding: 0; margin: 0; text-align: left; }
.page-sync-status li { display: flex; align-items: center; gap: 12px; padding: 10px 0; color: #a29ca9; }
.page-sync-status li.active, .page-sync-status li.done { color: #29252e; }
.page-sync-status li i { font-size: 20px; color: #70667b; }
.page-sync-spin { display: inline-block; animation: page-sync-spin 1s linear infinite; }
@keyframes page-sync-spin { to { transform: rotate(360deg); } }
.page-sync-status button { min-height: 42px; margin: 7px; padding: 0 18px; border: 0; border-radius: 999px; background: #302b35; color: white; font: inherit; }
.page-sync-status button.page-sync-dismiss { background: transparent; color: #514a59; }

/* Sentence ink follows the page: the reader's own text colour on light paper
   (white was invisible there once the blurred cover was off), pure white over
   the blurred cover and in the dark themes. */
.reader-listen-view {
  --listen-word-ink: var(--mobile-reader-text);
}
.reader-listen-view.bg-blur,
.reader-mobile-page.dark .reader-listen-view,
.reader-mobile-page.night .reader-listen-view {
  --listen-word-ink: #fff;
}
.reader-mobile-page.sepia .reader-listen-view:not(.bg-blur),
.reader-mobile-page.paper .reader-listen-view:not(.bg-blur) {
  --listen-word-ink: var(--mobile-reader-text);
}

.listen-text-inner {
  grid-area: 1 / 1;
  display: block;
  width: 100%;
  max-width: 100%;
  margin: 0;
  color: var(--listen-word-ink);
  font-size: 16px;
  font-weight: 800;
  line-height: 1.42;
  text-align: left;
  text-shadow: none;
  white-space: normal;
  overflow-wrap: break-word;
  word-break: normal;
  -webkit-user-select: none;
  user-select: none;
}

.listen-generated-word {
  display: inline;
  background: none;
  color: var(--listen-word-ink);
  -webkit-text-fill-color: currentColor;
  font-weight: 800 !important;
  filter: none;
  transition: opacity 0.22s ease;
}

/* Not read yet: dull. */
.listen-generated-word.unread {
  opacity: 0.32;
}

/* Already read: settled, still easy to re-read. */
.listen-generated-word.read {
  opacity: 0.68;
}

/* Being spoken now: full strength. */
.listen-generated-word.current {
  opacity: 1;
  transition-duration: 0.08s;
}

/* A short crossfade between word windows. No blur filter: a filtered layer is
   re-rasterised every frame, and on a busy phone it lingered (or arrived late)
   over text that had already changed. */
.listen-sentence-enter-active,
.listen-sentence-leave-active {
  transition: opacity 0.18s ease-out;
}

.listen-sentence-enter-from,
.listen-sentence-leave-to {
  opacity: 0;
}

.listen-text-empty {
  margin: 1.5rem 0 0;
  color: var(--mobile-reader-muted);
  font-size: 14px;
  text-align: center;
}

/* Blurred cover background — the exact blurred cover-image technique the
   series cards use (SeriesCollageCard `.card-bg`): same blur, saturation,
   scale and `--gradient-image-card-overlay`, with the same white-on-image
   text treatment. Toggled in Preferences → "Blurred cover in Listen mode". */
.listen-bg {
  position: absolute;
  inset: 0;
  z-index: 0;
  overflow: hidden;
  pointer-events: none;
}

.listen-bg img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  filter: blur(25px) saturate(150%);
  transform: scale(1.35);
}

.listen-bg-overlay {
  position: absolute;
  inset: 0;
  z-index: 1;
  background: var(--gradient-image-card-overlay);
}

.reader-listen-view > :not(.listen-bg):not(.listen-orb-bg) {
  position: relative;
  z-index: 1;
}

/* On a blur background the player sits over imagery — go white with a shadow,
   exactly like the cards' `.bg-blur` text. */
.reader-listen-view.bg-blur .listen-title {
  color: #fff;
  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.55);
}

.reader-listen-view.bg-blur .listen-byline,
.reader-listen-view.bg-blur .listen-progress,
.reader-listen-view.bg-blur .listen-page-step,
.reader-listen-view.bg-blur .listen-text-empty {
  color: rgba(255, 255, 255, 0.82);
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.5);
}

.reader-listen-view.bg-blur .listen-page-current,
.reader-listen-view.bg-blur .listen-controls button,
.reader-listen-view.bg-blur .listen-text-toggle {
  color: #fff;
  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.55);
}

.reader-listen-view.bg-blur .listen-progress input {
  background: linear-gradient(
    to right,
    #fff var(--fill, 0%),
    rgba(255, 255, 255, 0.3) var(--fill, 0%)
  );
}

.reader-listen-view.bg-blur .listen-progress input::-webkit-slider-thumb {
  background: #fff;
}

/* The narrated sentence stays legible over the image. */
.reader-listen-view.bg-blur .listen-chunk.active {
  color: #fff;
}

/* Let the blurred cover continue behind Listen's navigation controls. */
.reader-mobile-page.listen-blur .reader-mobile-topbar {
  background: transparent;
}
.reader-mobile-page.listen-blur .reader-nav-btn {
  color: #fff;
  text-shadow: 0 2px 8px rgba(0, 0, 0, .55);
}
.reader-mobile-page.listen-blur .reader-mode-toggle {
  border: 1px solid rgba(255, 255, 255, .16);
  background: rgba(255, 255, 255, .1);
  backdrop-filter: blur(14px) saturate(140%);
  -webkit-backdrop-filter: blur(14px) saturate(140%);
}
.reader-mobile-page.listen-blur .reader-mode-toggle button {
  color: rgba(255, 255, 255, .72);
  text-shadow: 0 1px 3px rgba(0, 0, 0, .45);
}
.reader-mobile-page.listen-blur .reader-mode-toggle button.active {
  background: rgba(255, 255, 255, .24);
  color: #fff;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, .35), 0 2px 8px rgba(0, 0, 0, .22);
}

.reader-listen-view.bg-blur .listen-text-inner,
.reader-listen-view.bg-blur .listen-chunk.active,
.reader-listen-view.bg-blur .listen-generated-word {
  text-shadow: none;
}

.reader-mobile-page.listen-blur .listen-text-toggle {
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.1);
  color: #fff;
  box-shadow: none;
  backdrop-filter: blur(14px) saturate(140%);
  -webkit-backdrop-filter: blur(14px) saturate(140%);
}

/* The sentence being narrated is highlighted just like in Read mode. */
.listen-chunk.active {
  color: var(--mobile-reader-text);
}

@media (max-height: 700px) {
  .listen-cover img {
    max-width: min(51vw, 190px);
    max-height: 35vh;
  }

  .listen-title { margin-top: 10px; }
  .listen-byline { margin-bottom: 4px; }
  .listen-summary { margin-bottom: 6px; }
  .listen-text {
    flex-basis: 58px;
  }

  .listen-text-inner { font-size: 15px; }
}


/* Offscreen page-map measurer: participates in layout (visibility, not
   display, keeps real geometry) but is invisible and untouchable. */
.page-map-measurer {
  position: fixed;
  inset: 0;
  z-index: -1;
  visibility: hidden;
  pointer-events: none;
}

/* Offscreen single-column height measurer for the scroll reader. Free-flowing
   height (no fixed inset) so offsetHeight equals the section's real rendered
   height at the reader's content width. */
.scroll-height-measurer {
  position: fixed;
  top: 0;
  left: 0;
  z-index: -1;
  visibility: hidden;
  pointer-events: none;
}

/* A fixed-layout page has its own margins already; adding the reader's on top
   just shrinks the text. The page runs edge to edge and the chrome floats over
   it, exactly as it does for EPUBs. */
.reader-mobile-content.is-pdf-reader {
  padding: calc(env(safe-area-inset-top) + 10px) 0
    calc(env(safe-area-inset-bottom) + 96px);
}

.reader-mobile-pdf {
  width: 100%;
}

.reader-mobile-pdf :deep(.pdf-viewer) {
  max-width: 100%;
  gap: 2rem;
  overflow-x: hidden;
  padding: 0 0 2rem;
}

.reader-mobile-chapters {
  display: grid;
  /* One column exactly the reader's width. An auto column is sized from its
     items' content, and anything wide (a long URL, a fixed-width table or
     image) widened the whole text column with it. */
  grid-template-columns: minmax(0, 1fr);
  gap: 0;
  /* The chapter dock is a fixed, opaque layer over the text, so the end of the
     book needs room to clear it — otherwise the last lines can only ever be
     scrolled to underneath the pill. Matches the dock's own height + inset. */
  padding-bottom: calc(64px + var(--bottom-nav-space));
}

/* Chapters off screen are skipped by the browser (content-visibility: auto):
 * mounting a whole novel used to lay every chapter out at once — measured at
 * ~1.6 s of blocked main thread on a desktop CPU when switching from page to
 * scroll mode, several times that on a phone — and that was the freeze.
 * A skipped chapter keeps its last real height (`auto`), or an estimate
 * until it has been seen once, so the scrollbar and scroll anchoring stay put.
 *
 * An earlier attempt at this broke percentage-sized EPUB content: images set
 * to `width: 100%` blew up and text ran off the right edge. That came from
 * the chapters' AUTO grid column sizing itself from contained content; the
 * column is now minmax(0, 1fr) (above), exactly the reader's width, so the
 * percentages resolve against the real column.
 */
.reader-mobile-section {
  min-width: 0;
  min-height: auto;
  content-visibility: auto;
  contain-intrinsic-size: auto 1600px;
}

/* Clear separation between chapters, like turning to a fresh page. */
.reader-mobile-section + .reader-mobile-section {
  margin-top: 1.6rem;
  padding-top: 1.6rem;
  border-top: 1px solid var(--color-reader-highlight-border, rgba(0, 0, 0, 0.08));
}

/* Unmounted chapters hold estimated space until the page mounts their HTML. */
.reader-section-placeholder {
  width: 100%;
}

/* ReadEra-style body typography: comfortable measure, generous leading,
   justified text with hyphenation, and clean spacing for every element. */
.reader-mobile-text {
  color: var(--mobile-reader-text);
  font-size: var(--mr-font-size, 17px);
  font-family: var(--mr-font-family, inherit);
  /* !important, reluctantly — see ReaderPagedEpub: main.css forces
     `font-weight: 400 !important` on p/div/span app-wide. */
  font-weight: var(--mr-font-weight, 400) !important;
  line-height: var(--mr-line-height, 1.62);
  letter-spacing: var(--mr-letter-spacing, 0.002em);
  text-align: var(--mr-text-align, justify);
  text-justify: inter-word;
  hyphens: auto;
  -webkit-hyphens: auto;
  overflow-wrap: anywhere;
  word-break: break-word;
  /* Selection is deliberately ENABLED: long-pressing a word gives the
     browser's own selection handles, which is what lets a reader extend the
     range before choosing highlight, note, copy or dictionary. */
  -webkit-user-select: text;
  user-select: text;
  -webkit-touch-callout: none;
}

/* Publisher inline styles survive sanitising — never let them push text past
   the page edge (oversized margins/widths are the classic broken-EPUB case). */
.reader-mobile-text :deep(p),
.reader-mobile-text :deep(div),
.reader-mobile-text :deep(h1),
.reader-mobile-text :deep(h2),
.reader-mobile-text :deep(h3),
.reader-mobile-text :deep(h4),
.reader-mobile-text :deep(h5),
.reader-mobile-text :deep(h6),
.reader-mobile-text :deep(section),
.reader-mobile-text :deep(article) {
  max-width: 100% !important;
  margin-left: 0 !important;
  margin-right: 0 !important;
  width: auto !important;
}

.reader-mobile-text :deep(span),
.reader-mobile-text :deep(a),
.reader-mobile-text :deep(em),
.reader-mobile-text :deep(strong) {
  white-space: normal !important;
}

/* The global weight reset names these tags directly — inherit the reader's
   chosen thickness instead. */
.reader-mobile-text :deep(p),
.reader-mobile-text :deep(div),
.reader-mobile-text :deep(span),
.reader-mobile-text :deep(b),
.reader-mobile-text :deep(strong),
.reader-mobile-text :deep(em),
.reader-mobile-text :deep(i),
.reader-mobile-text :deep(li),
.reader-mobile-text :deep(blockquote) {
  font-weight: inherit !important;
}

.reader-mobile-text :deep(p) {
  margin: 0 0 0.35rem;
  /* First-line indent, no big gaps — the classic book paragraph rhythm. */
  text-indent: 1.3em;
  orphans: 2;
  widows: 2;
}

/* No indent for the first paragraph of a chapter, or paragraphs that follow a
   heading, image, or break — matches how print books open a section. */
.reader-mobile-text :deep(p:first-child),
.reader-mobile-text :deep(h1 + p),
.reader-mobile-text :deep(h2 + p),
.reader-mobile-text :deep(h3 + p),
.reader-mobile-text :deep(h4 + p),
.reader-mobile-text :deep(hr + p),
.reader-mobile-text :deep(figure + p),
.reader-mobile-text :deep(blockquote + p),
.reader-mobile-text :deep(img + p) {
  text-indent: 0;
}

.reader-mobile-text :deep(h1),
.reader-mobile-text :deep(h2),
.reader-mobile-text :deep(h3),
.reader-mobile-text :deep(h4) {
  margin: 1.6em 0 0.7em;
  color: var(--mobile-reader-text);
  font-weight: 600;
  line-height: 1.25;
  text-align: left;
  text-indent: 0;
  hyphens: none;
}

.reader-mobile-text :deep(h1) { font-size: 1.55em; }
.reader-mobile-text :deep(h2) { font-size: 1.32em; }
.reader-mobile-text :deep(h3) { font-size: 1.15em; }
.reader-mobile-text :deep(h4) { font-size: 1.04em; }

.reader-mobile-text :deep(blockquote) {
  margin: 1em 0;
  padding: 0.2em 0 0.2em 1em;
  border-left: 3px solid var(--color-reader-highlight-border);
  color: var(--mobile-reader-muted);
  font-style: italic;
  text-indent: 0;
}

.reader-mobile-text :deep(ul),
.reader-mobile-text :deep(ol) {
  margin: 0.6em 0;
  padding-left: 1.5em;
  text-align: left;
}

.reader-mobile-text :deep(li) {
  margin: 0.25em 0;
  text-indent: 0;
}

.reader-mobile-text :deep(hr) {
  margin: 1.4em auto;
  width: 40%;
  border: 0;
  border-top: 1px solid var(--color-reader-highlight-border, rgba(0, 0, 0, 0.12));
}

.reader-mobile-text :deep(a) {
  color: var(--color-brand-primary);
  text-decoration: none;
}

.reader-mobile-text :deep(.tts-active) {
  border-radius: 3px;
  background: var(--color-reader-highlight);
  outline: 1px solid var(--color-reader-highlight-border);
}

/* Images: never overflow, always centered, with breathing room and captions. */
.reader-mobile-text :deep(img),
.reader-mobile-text :deep(svg),
.reader-mobile-text :deep(image) {
  display: block;
  max-width: 100%;
  height: auto;
  margin: 1.1em auto;
  border-radius: 4px;
}

.reader-mobile-text :deep(figure) {
  margin: 1.2em 0;
  text-indent: 0;
}

.reader-mobile-text :deep(figcaption) {
  margin-top: 0.4em;
  color: var(--mobile-reader-muted);
  font-size: 0.85em;
  font-style: italic;
  text-align: center;
  text-indent: 0;
}

.reader-mobile-text :deep(table) {
  max-width: 100%;
  margin: 1em 0;
  border-collapse: collapse;
  font-size: 0.9em;
}

.reader-mobile-text :deep(td),
.reader-mobile-text :deep(th) {
  padding: 0.35em 0.55em;
  border: 1px solid var(--color-reader-highlight-border, rgba(0, 0, 0, 0.12));
  text-indent: 0;
}

.reader-mobile-cover {
  display: grid;
  justify-items: center;
  gap: 0.75rem;
  min-height: 70vh;
  padding-top: 2rem;
  text-align: center;
}

.reader-mobile-cover img {
  width: min(58vw, 220px);
  border-radius: 6px;
  box-shadow: var(--shadow-cover);
}

.reader-mobile-cover h2,
.reader-mobile-cover p {
  margin: 0;
}

.reader-state {
  display: grid;
  min-height: 55vh;
  place-items: center;
  gap: 0.7rem;
  color: var(--mobile-reader-muted);
  text-align: center;
}

.reader-state i {
  font-size: 2rem;
}

.reflow-preparing-inner {
  display: grid;
  justify-items: center;
  gap: 0.6rem;
  max-width: 300px;
}

.reflow-preparing h2 {
  margin: 0;
  font-size: 1.1rem;
  color: var(--mobile-reader-text);
}

.reflow-preparing p {
  margin: 0;
  font-size: 0.9rem;
  line-height: 1.45;
}

.reflow-progress {
  width: 220px;
  height: 4px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--color-reader-highlight-border, rgba(0, 0, 0, 0.12));
}

.reflow-progress span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--color-progress-fill);
  transition: width 0.3s ease;
}

.hint {
  margin: 0;
  font-size: 0.82rem;
  opacity: 0.75;
}

.read-here-menu {
  position: fixed;
  z-index: 1250;
  border-radius: 12px;
  background: var(--mobile-reader-text);
  box-shadow: 0 10px 30px rgba(15, 23, 42, 0.32);
}

.read-here-menu button {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 16px;
  border: 0;
  background: transparent;
  color: var(--mobile-reader-bg);
  cursor: pointer;
  font-size: 14px;
  font-weight: 600;
}

.read-here-menu i {
  font-size: 18px;
}

.read-here-enter-active,
.read-here-leave-active {
  transition: opacity 0.16s ease, transform 0.16s ease;
}

.read-here-enter-from,
.read-here-leave-to {
  opacity: 0;
  transform: translateY(6px) scale(0.96);
}

/*
 * Chapter dock / bottom nav swap.
 *
 * Both layers animate with transform only (no `bottom`/layout transitions) on
 * the same duration and curve, so the dock glides down into the exact space
 * the nav vacates — no gap and no compositor jank on mobile.
 */
/* Anchored at the screen edge, not at the safe-area inset: sitting ON the inset
   left the strip beneath the dock unpainted, and in scroll mode the book text
   ran through that gap under the pill. The inset moves into the padding instead,
   so the dock's background reaches the bottom of the viewport while the pill
   keeps the exact height it had. */
.reader-chapter-dock {
  position: fixed;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 1160;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: center;
  padding: 10px 82px calc(12px + var(--bottom-nav-space)) 20px;
  background: var(--mobile-reader-bg);
  box-shadow: 0 -8px 18px rgba(15, 23, 42, 0.04);
  transition:
    transform var(--dock-swap-duration) var(--dock-swap-ease),
    padding var(--dock-swap-duration) var(--dock-swap-ease);
  will-change: transform;
}

/* ── Immersive reading ──────────────────────────────────────────────────────
   Read mode starts with only the book on screen; a tap in the middle brings the
   chrome back. Hiding is `v-show` alone: a class on the page root drove a style
   recalculation of the entire book subtree on every toggle, which on a long
   book was a visible stall. The chrome is fixed and opaque, so showing it never
   moves a word of text. */
/* Offline notice in the narrator sheet: an inset row with an orange icon, a
   short explanation, and a plain blue "Try Again". */
.retry-online-voices {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
  padding: 12px 14px;
  border-radius: 14px;
  background: var(--sheet-list-bg);
  text-align: left;
}

.retry-icon {
  display: grid;
  flex: none;
  width: 32px;
  height: 32px;
  place-items: center;
  border-radius: 50%;
  background: color-mix(in srgb, #ff9500 18%, transparent);
  color: #ff9500;
  font-size: 17px;
}

.retry-copy {
  display: grid;
  flex: 1;
  min-width: 0;
  gap: 1px;
}

.retry-copy strong {
  color: var(--sheet-strong);
  font-size: 15px;
  font-weight: 500 !important;
}

.retry-copy small {
  color: var(--sheet-control-text);
  font-size: 13px;
}

.retry-action {
  flex: none;
  min-width: 72px;
  min-height: 32px;
  padding: 0 4px;
  border: 0;
  background: transparent;
  color: #007aff;
  font: inherit;
  font-size: 15px;
  font-weight: 500 !important;
  cursor: pointer;
}

.reader-media-sheet.dark .retry-action { color: #0a84ff; }

.retry-action:disabled {
  opacity: 0.6;
  cursor: default;
}

.retry-online-voices .spin {
  display: inline-block;
  animation: reader-spin 0.9s linear infinite;
}

@keyframes reader-spin {
  to { transform: rotate(360deg); }
}

/* ── Highlights and notes ──────────────────────────────────────────────────
   Painted as <mark> around the book's own text. `color: inherit` matters: a
   mark's default black would fight the dark and Book-brown reader themes. */
/* Deliberately NOT `mix-blend-mode`. Multiply reads beautifully, but a blend
   mode forces its whole stacking context off the compositor's fast path, so
   every scroll tick and every page turn repainted the entire book column on the
   CPU — one highlight was enough to make the reader stutter. A translucent tint
   over the paper reaches the same legibility for free. */
:deep(.annotation-mark) {
  border-radius: 3px;
  background-color: transparent;
  color: inherit;
  box-shadow: inset 0 0 0 100px color-mix(in srgb, var(--annotation-tint, #ffd54f) 42%, transparent);
}

/* On a dark page the same tint needs to be lighter, not darker, to stay legible. */
.reader-mobile-page.dark :deep(.annotation-mark) {
  box-shadow: inset 0 0 0 100px color-mix(in srgb, var(--annotation-tint, #ffd54f) 30%, transparent);
}

/* A noted passage carries a small marker so it is findable without tapping
   every highlight to see which one has writing behind it. Same superscript dot
   as before — an inline part of the text flow — only moved to the START of the
   passage (::before with margin-right) instead of the end. */
:deep(.annotation-mark[data-has-note="true"])::before {
  content: "";
  display: inline-block;
  width: 6px;
  height: 6px;
  margin-right: 3px;
  border-radius: 50%;
  background: var(--color-brand-primary);
  vertical-align: super;
}

/* ── Resume-position sheet ─────────────────────────────────────────────── */
.resume-overlay {
  position: fixed;
  inset: 0;
  z-index: 3400;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  background: rgba(0, 0, 0, 0.5);
}

.resume-sheet {
  width: 100%;
  max-width: 520px;
  padding: 0.75rem 1.25rem calc(1.25rem + env(safe-area-inset-bottom));
  border-radius: 20px 20px 0 0;
  background: var(--mobile-reader-surface);
  color: var(--mobile-reader-text);
}

.resume-sheet h2 {
  margin: 0.5rem 0 0.35rem;
  font-size: 1.05rem;
  font-weight: 600;
}

.resume-sheet p {
  margin: 0 0 1rem;
  color: var(--mobile-reader-muted);
  font-size: 0.9rem;
  line-height: 1.45;
}

.resume-actions {
  display: grid;
  gap: 0.6rem;
}

.resume-primary,
.resume-secondary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding: 0.85rem;
  border: 0;
  border-radius: 12px;
  cursor: pointer;
  font: inherit;
  font-weight: 600;
}

.resume-primary {
  background: var(--color-brand-primary);
  color: var(--color-text-on-brand);
}

.resume-secondary {
  border: 1px solid color-mix(in srgb, var(--mobile-reader-text) 20%, transparent);
  background: transparent;
  color: var(--mobile-reader-text);
}

.chapter-pill {
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr) 44px;
  height: 42px;
  border-radius: 10px;
  overflow: hidden;
  background: var(--mobile-reader-surface);
  box-shadow: 0 1px 5px rgba(15, 23, 42, 0.08);
  transition:
    background-color var(--dock-swap-duration) var(--dock-swap-ease),
    box-shadow var(--dock-swap-duration) var(--dock-swap-ease),
    grid-template-columns var(--dock-swap-duration) var(--dock-swap-ease);
}

.chapter-pill-step,
.chapter-pill-title {
  min-width: 0;
  border: 0;
  background: transparent;
  color: var(--mobile-reader-text);
  cursor: pointer;
}

.chapter-pill-step {
  display: grid;
  overflow: hidden;
  padding: 0;
  place-items: center;
  font-size: 22px;
  opacity: 1;
  transition: opacity 0.2s ease;
}

.chapter-pill-title {
  overflow: hidden;
  padding: 0 12px;
  font-size: 13px;
  font-weight: 650;
  text-align: center;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: font-size var(--dock-swap-duration) var(--dock-swap-ease);
}

.chapter-play {
  position: fixed;
  right: 20px;
  bottom: calc(var(--bottom-nav-space) + 10px);
  z-index: 1170;
  display: grid;
  width: 42px;
  height: 42px;
  place-items: center;
  border: 0;
  border-radius: 50%;
  /* Solid ink with the page colour inside: black with a white glyph on light
     pages, white with a dark glyph on dark ones. */
  background: var(--mobile-reader-text);
  color: var(--mobile-reader-bg);
  cursor: pointer;
  font-size: 20px;
  box-shadow: 0 1px 5px rgba(15, 23, 42, 0.12);
}

/* On light pages the dock was white on near-white: give it a visible fill. */
.reader-mobile-page:not(.dark):not(.night) .chapter-pill {
  background: color-mix(in srgb, var(--mobile-reader-text) 10%, var(--mobile-reader-bg));
  box-shadow: none;
}

.reader-media-layer {
  position: fixed;
  inset: 0;
  z-index: 2200;
  display: flex;
  align-items: flex-end;
  justify-content: center;
}

.reader-media-backdrop {
  position: absolute;
  inset: 0;
  border: 0;
  background: rgba(15, 23, 42, 0.12);
}

/* The sheet is teleported to <body>, so it can't inherit the reader page's
   theme variables — it carries the theme class and defines its own. */
.reader-media-sheet {
  --sheet-bg: #f5f5fb;
  --sheet-text: #1f2230;
  --sheet-strong: #02030a;
  --sheet-control: #e1e2ef;
  --sheet-control-active: #d3d5e8;
  --sheet-control-text: #4b4f63;
  --sheet-list-bg: #ececf5;
  --sheet-option-active-bg: #ffffff;
  --sheet-grabber: #0d0d13;
  position: relative;
  width: 100%;
  min-height: 288px;
  padding: 10px 16px calc(22px + env(safe-area-inset-bottom));
  border-radius: 16px 16px 0 0;
  background: var(--sheet-bg);
  color: var(--sheet-text);
  box-shadow: 0 -12px 34px rgba(15, 23, 42, 0.16);
  text-align: center;
}

.reader-media-sheet.dark {
  --sheet-bg: var(--color-reader-dark-toolbar);
  --sheet-text: var(--color-reader-dark-text);
  --sheet-strong: var(--color-reader-dark-text);
  --sheet-control: var(--color-reader-dark-button-hover);
  --sheet-control-active: var(--color-reader-dark-border);
  --sheet-control-text: var(--color-reader-dark-muted);
  --sheet-list-bg: var(--color-reader-dark-background);
  --sheet-option-active-bg: var(--color-reader-dark-page);
  --sheet-grabber: var(--color-reader-dark-muted);
  box-shadow: 0 -12px 34px rgba(0, 0, 0, 0.45);
}

.sheet-grabber {
  width: 32px;
  height: 4px;
  margin: 0 auto 16px;
  border-radius: 999px;
  background: var(--sheet-grabber);
}

.reader-media-sheet h2 {
  margin: 0 0 28px;
  font-size: 18px;
  font-weight: 500 !important;
}

/* Narrator picker (opened from the Listen controls) is a compact voice list. */
.reader-narrator-sheet {
  min-height: 0;
  max-width: 560px;
  padding-inline: 14px;
}

.narrator-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin: 0 4px 14px; text-align: left; }
.narrator-head-copy { min-width: 0; }
.reader-narrator-sheet .narrator-head h2 { margin: 0; color: var(--sheet-strong); font-size: 20px; }
.narrator-head p { margin: 3px 0 0; color: var(--sheet-control-text); font-size: 13px; }
.narrator-close {
  display: grid;
  flex: none;
  width: 34px;
  height: 34px;
  place-items: center;
  border: 0;
  border-radius: 50%;
  background: var(--sheet-control);
  color: var(--sheet-text);
  font-size: 18px;
  cursor: pointer;
}

.reader-narrator-sheet .voice-list {
  max-height: min(62vh, 520px);
}
.reader-narrator-sheet .retry-online-voices { margin-bottom: 14px; }

.tablet-narrator-layer .reader-media-backdrop { background: transparent; }
.tablet-narrator-layer .reader-narrator-sheet {
  width: 320px;
  min-height: 0;
  max-height: 460px;
  overflow-y: auto;
  padding: 16px;
  border: 1px solid var(--color-border-card);
  border-radius: 14px;
  box-shadow: 0 16px 40px rgba(0, 0, 0, .28);
  text-align: left;
}
.tablet-narrator-layer .sheet-grabber { display: none; }
.tablet-narrator-layer .reader-narrator-sheet .narrator-head h2 { font-size: 16px; }
.tablet-narrator-layer .narrator-close { display: none; }
.tablet-narrator-layer .reader-narrator-sheet .voice-list { max-height: none; }

/* Table-of-contents sheet — a scrollable chapter list. */
.reader-toc-sheet {
  min-height: 0;
  text-align: left;
}

.reader-toc-sheet h2 {
  margin: 0 0 12px;
  text-align: center;
}

.toc-list {
  display: grid;
  gap: 2px;
  max-height: 60vh;
  margin: 0 auto;
  padding: 4px;
  overflow-y: auto;
  overflow-x: hidden;
  width: 100%;
  border-radius: 10px;
  background: var(--sheet-list-bg);
}

.toc-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 44px;
  padding: 8px 12px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--sheet-text);
  cursor: pointer;
  font-size: 14px;
  text-align: left;
}

.toc-item.active {
  background: var(--sheet-option-active-bg);
  color: var(--color-brand-primary);
  font-weight: 600;
}

.toc-item-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.toc-item i {
  flex: 0 0 auto;
  font-size: 16px;
}

.toc-empty {
  margin: 1rem 0;
  color: var(--sheet-control-text);
  font-size: 14px;
  text-align: center;
}

.narrator-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 30px;
  margin-bottom: 14px;
  padding: 0 12px;
  border: 0;
  border-radius: 7px;
  background: var(--sheet-control);
  color: var(--sheet-control-text);
  cursor: pointer;
  font-size: 13px;
  transition: background-color 0.15s ease;
}

.narrator-btn.open {
  background: var(--sheet-control-active);
}

.voice-list {
  display: grid;
  gap: 14px;
  max-height: 210px;
  margin: 0 auto 4px;
  overflow-y: auto;
  overscroll-behavior: contain;
  width: 100%;
  text-align: left;
}

.voice-group { display: grid; gap: 2px; padding: 6px; border-radius: 16px; background: var(--sheet-list-bg); }
.voice-group-title {
  margin: 4px 10px 6px;
  color: var(--sheet-control-text);
  font-size: 11px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.voice-row { display: flex; align-items: center; gap: 6px; padding-right: 6px; border-radius: 12px; transition: background 0.15s ease; }
.voice-row.active { background: var(--sheet-option-active-bg); box-shadow: 0 1px 3px rgba(15, 23, 42, 0.08); }

.voice-option {
  display: flex;
  flex: 1;
  min-width: 0;
  align-items: center;
  gap: 12px;
  min-height: 58px;
  padding: 8px 10px;
  border: 0;
  border-radius: 12px;
  background: transparent;
  color: var(--sheet-text);
  cursor: pointer;
  font: inherit;
  text-align: left;
  -webkit-tap-highlight-color: transparent;
}
.voice-option:active { transform: scale(0.99); }
.voice-option.needs-download .voice-avatar { filter: grayscale(0.6); opacity: 0.75; }

.voice-avatar {
  position: relative;
  display: grid;
  flex: none;
  width: 44px;
  height: 44px;
  place-items: center;
  border-radius: 50%;
  color: #fff;
  font-size: 17px;
}
.voice-avatar.has-portrait { background: var(--sheet-control); }
.voice-avatar > img:not(.voice-flag) {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  object-fit: cover;
}
/* Nationality: a small flag disc tucked into the avatar's bottom-right. */
.voice-flag {
  position: absolute;
  right: -2px;
  bottom: -2px;
  width: 17px;
  height: 17px;
  border: 2px solid var(--sheet-list-bg);
  border-radius: 50%;
  object-fit: cover;
  background: var(--sheet-list-bg);
}
.voice-row.active .voice-flag { border-color: var(--sheet-option-active-bg); }
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
.voice-avatar.tone-0 { background: linear-gradient(135deg, #7c6cf2, #5546d6); }
.voice-avatar.tone-1 { background: linear-gradient(135deg, #f08a5d, #d9603b); }
.voice-avatar.tone-2 { background: linear-gradient(135deg, #3fb68b, #23926b); }
.voice-avatar.tone-3 { background: linear-gradient(135deg, #4d9de0, #2f78bf); }
.voice-avatar.tone-4 { background: linear-gradient(135deg, #d36fa8, #b04c86); }

.voice-text { display: grid; flex: 1; min-width: 0; gap: 2px; }
.voice-label { display: flex; align-items: center; gap: 8px; color: var(--sheet-strong); font-size: 15px; }
.voice-label { gap: 5px; }
.voice-verified { color: #1d9bf0; font-size: 16px; line-height: 1; }
.voice-meta { overflow: hidden; color: var(--sheet-control-text); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }

/* The chosen narrator: a plain check, no filled circle. */
.voice-check { flex: none; color: var(--sheet-strong); font-size: 21px; }

/* Download: a quiet outlined pill that sits with the sheet instead of a
   brand-coloured button competing with the voices. */
.voice-download {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: none;
  min-height: 32px;
  padding: 0 12px 0 10px;
  border: 1px solid color-mix(in srgb, var(--sheet-text) 18%, transparent);
  border-radius: 999px;
  background: var(--sheet-option-active-bg);
  color: var(--sheet-strong);
  font: inherit;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease;
}
.voice-download:active { background: var(--sheet-control); }
.voice-download:disabled { opacity: 0.45; cursor: default; }
.voice-download i { font-size: 15px; color: var(--sheet-control-text); }

.media-buttons {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 30px;
  margin-bottom: 24px;
}

.media-buttons button {
  display: grid;
  width: 40px;
  height: 40px;
  place-items: center;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--sheet-strong);
  cursor: pointer;
  font-size: 24px;
}

.media-buttons .media-play {
  font-size: 36px;
}

.media-progress-row {
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr) 42px;
  gap: 12px;
  align-items: center;
  color: var(--sheet-text);
  font-size: 13px;
}

/* Same track + thumb as the Listen player's scrubber, so the two progress bars
   in the reader read as one control. */
.media-progress-row input {
  width: 100%;
  height: 5px;
  appearance: none;
  -webkit-appearance: none;
  border-radius: 999px;
  background: linear-gradient(
    to right,
    var(--color-progress-fill) var(--fill, 0%),
    color-mix(in srgb, var(--sheet-control-text) 30%, transparent) var(--fill, 0%)
  );
  touch-action: pan-x;
}

.media-progress-row input::-webkit-slider-thumb {
  appearance: none;
  -webkit-appearance: none;
  width: 14px;
  height: 14px;
  border: 0;
  border-radius: 50%;
  background: var(--color-progress-fill);
}

.speed-btn {
  display: inline-flex;
  align-items: center;
  min-height: 32px;
  margin-top: 8px;
  padding: 0 12px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--sheet-text);
  cursor: pointer;
  font-size: 15px;
  font-weight: 500 !important;
}

.speed-btn:active {
  background: var(--sheet-control);
}
</style>
