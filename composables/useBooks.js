import { computed } from "vue";
import { useState } from "#app";
import { useBookStorage } from '~/composables/useBookStorage';
import { coverAssetName, isEmbeddedRasterCover, isLocalAssetCover, isRemoteCoverUrl, useCoverImageCache } from '~/composables/useCoverImageCache';
import { useDeviceAssets } from '~/composables/useDeviceAssets';
import { isNativeCapacitorPlatform } from '~/composables/useNativePlatform';
import { useToast } from '~/composables/useToast';
import { coverPlaceholder } from '~/composables/useCoverFallback';
import { withOriginalCover } from '~/composables/useOriginalCover';
import { getBookRating } from '~/composables/useBookRating';
import { useLibraryStore } from '~/composables/useLibraryStore';
import { documentTypeOf } from '~/composables/useDocumentReview';
import { documentAnalysisDue, runDocumentIntelligence, setDocumentIntelligenceListener } from '~/composables/useDocumentIntelligence';
import { wakeBackgroundScheduler as wakeAutoMetadata } from '~/composables/useBackgroundScheduler';
import { useApiEndpoint } from '~/composables/useApiEndpoint';
import { bookGenres as genresOfBook } from '~/utils/genreIntelligence';
import { readPagesSettings, usePagesSettings } from '~/composables/usePagesSettings';
import { appendSeriesRepairAudit, validateAutomaticSeriesMutation } from '~/composables/seriesMutationGuard';
import { AUTHOR_DETAILS_VERSION, newestAuthorRecordFirst } from '~/utils/authorIntelligence';

const coverCacheInFlight = new Set();
let authorIntelligenceRefresh = null;

// Reading status and progress are two views of the same fact, and the cards
// read progress while the filters read status. Editing one without the other
// left books that filtered as "Unread" but still rendered a 100% badge, so
// every write path routes the pair through here.
export const reconcileStatusProgress = (status, progress) => {
  const clamped = Math.max(0, Math.min(100, Number(progress) || 0));

  if (status === 'Read') return 100;
  if (status === 'Unread') return 0;
  // "Reading" is by definition unfinished: a full 100 would render the
  // complete badge on a book the user just said they're still reading.
  return Math.min(99, clamped);
};

export const normalizeLibrarySeriesName = (value) => String(value || '')
  .normalize('NFKD')
  .replace(/\p{Mark}/gu, '')
  // Letters in any script: a Latin-only pattern turned Cyrillic, Greek or CJK
  // series names into "" and those books never appeared under Series.
  .replace(/[^\p{Letter}\p{Number}]+/gu, ' ')
  .replace(/\s+/g, ' ')
  .trim()
  .toLowerCase();

export const canonicalLibrarySeriesName = (value) => String(value || '')
  .replace(/\s+/g, ' ')
  .trim();

// Words in an author credit that never identify a person.
const AUTHOR_FILLER = new Set(['and', 'the', 'with', 'von', 'van', 'der', 'den', 'del', 'de', 'la', 'le', 'jr', 'sr', 'ed', 'eds', 'editor']);

// Letters NFKD does not decompose. Without this "Jo Nesbø" (token "nesbø")
// and "Jo Nesbo" ("nesbo") shared no token, and one Harry Hole series split
// into two cards.
const LETTER_FOLDS = { ø: 'o', æ: 'ae', œ: 'oe', ß: 'ss', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i', ŀ: 'l' };
const foldLetters = (value) => String(value || '').toLowerCase().replace(/[øæœßłđðþıŀ]/g, (ch) => LETTER_FOLDS[ch]);

const authorTokens = (value) => new Set(
  normalizeLibrarySeriesName(foldLetters(value))
    .split(' ')
    .filter((token) => token.length >= 3 && !AUTHOR_FILLER.has(token)),
);

// One edit apart, for names long enough that a single slip is a spelling
// variant rather than another person ("Nesbø"/"Nesbo", "Larsson"/"Larson").
const withinOneEdit = (a, b) => {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
};

const sharesAuthorToken = (tokens, clusterTokens) => [...tokens].some((token) => (
  clusterTokens.has(token) || [...clusterTokens].some((other) => withinOneEdit(token, other))
));

// Books that share a series name but no author name at all are two different
// series ("Legacy" by one writer, "Legacy" by another). Co-written and
// continued series stay together because they share a name: "Clive Cussler"
// and "Clive Cussler, Graham Brown" overlap on "cussler". Books with no author
// join the largest cluster.
const splitByAuthor = (books) => {
  const clusters = [];
  const anonymous = [];
  for (const book of books) {
    const tokens = authorTokens(book?.author);
    if (!tokens.size) { anonymous.push(book); continue; }
    const joined = clusters.filter((cluster) => sharesAuthorToken(tokens, cluster.tokens));
    if (!joined.length) {
      clusters.push({ tokens, books: [book] });
      continue;
    }
    const [target, ...rest] = joined;
    for (const token of tokens) target.tokens.add(token);
    target.books.push(book);
    for (const other of rest) {
      for (const token of other.tokens) target.tokens.add(token);
      target.books.push(...other.books);
      clusters.splice(clusters.indexOf(other), 1);
    }
  }
  if (!clusters.length) return [anonymous];
  clusters.sort((a, b) => b.books.length - a.books.length);
  clusters[0].books.push(...anonymous);
  // Keep library order inside each cluster.
  const order = new Map(books.map((book, index) => [book, index]));
  return clusters.map((cluster) => cluster.books.sort((a, b) => order.get(a) - order.get(b)));
};

export const groupBooksBySeries = (sourceBooks = []) => {
  const byName = new Map();

  for (const book of sourceBooks) {
    const displayName = canonicalLibrarySeriesName(book?.series);
    const key = normalizeLibrarySeriesName(displayName);
    if (!key) continue;
    if (!byName.has(key)) byName.set(key, { displayName, books: [] });
    byName.get(key).books.push(book);
  }

  const groups = [];
  for (const { displayName, books } of byName.values()) {
    const clusters = splitByAuthor(books);
    clusters.forEach((cluster, index) => {
      const author = cluster.find((book) => book?.author)?.author || books[0]?.author;
      // The largest cluster keeps the plain id, so existing links still open
      // it. Another author's same-named series gets its own id. Both keep the
      // real series name: books are never renamed by grouping.
      const group = {
        id: index === 0
          ? encodeURIComponent(displayName)
          : `${encodeURIComponent(displayName)}~${encodeURIComponent(normalizeLibrarySeriesName(author))}`,
        name: displayName,
        author,
        // Same name, different author: suggestions are stored per series NAME,
        // so they cannot be told apart and are switched off for these groups.
        sharedName: clusters.length > 1,
        seriesTotal: null,
        books: [],
      };
      for (const book of cluster) {
        const seriesTotal = Number(book?.seriesTotal || 0);
        if (Number.isFinite(seriesTotal) && seriesTotal > Number(group.seriesTotal || 0)) {
          group.seriesTotal = seriesTotal;
        }
        group.books.push({ ...book, series: displayName });
      }
      groups.push(group);
    });
  }

  return groups;
};

export const useBooks = () => {
  const { apiUrl } = useApiEndpoint()
  const { settings: bookishSettings } = usePagesSettings()
  const books = useState('library:books', () => []);
  const collections = useState('library:collections', () => []);
  const loading = useState('library:loading', () => false);
  const initialized = useState('library:initialized', () => false);
  const error = useState('library:error', () => null);

  setDocumentIntelligenceListener((updated) => {
    const index = books.value.findIndex((book) => book.id === updated.id)
    if (index >= 0 && (!books.value[index].updatedAt || books.value[index].updatedAt <= updated.updatedAt)) books.value[index] = updated
    if (documentTypeOf(updated) === 'book') wakeAutoMetadata()
  })
  const analyzeLibraryDocuments = async () => {
    for (const book of [...books.value].filter((item) => documentAnalysisDue(item))) {
      try { await runDocumentIntelligence(book.id, { searchEnabled: bookishSettings.value.metadataAutoFill === true }) }
      catch (error) { console.warn('[DocumentIntelligence] Analysis will retry', book.id, error) }
    }
  }

  const authors = computed(() => {
    const authorMap = new Map();
    for (const book of books.value) {
      const name = book.author;
      if (!name) continue;
      if (!authorMap.has(name)) {
        authorMap.set(name, { id: encodeURIComponent(name), name, image: null, bio: null, bookCount: 0 });
      }
      const entry = authorMap.get(name);
      entry.bookCount++;
      if (!entry.records) entry.records = [];
      entry.records.push(book);
    }
    return [...authorMap.values()]
      .map((entry) => {
        const records = [...entry.records].sort(newestAuthorRecordFirst);
        const imageRecord = records.find(book => book.authorImage);
        const bioRecord = records.find(book => book.authorBio);
        const { records: _records, ...author } = entry;
        return {
          ...author,
          image: imageRecord?.authorImage || null,
          bio: bioRecord?.authorBio || null,
          detailsVersion: Math.max(0, ...records.map(book => Number(book.authorDetailsVersion) || 0)),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  });

  const genres = computed(() => {
    const seen = new Set();
    const result = [];
    for (const book of books.value) {
      const bookGenres = book.genres?.length ? book.genres : genresOfBook(book);
      for (const name of bookGenres) {
        if (name && !seen.has(name)) {
          seen.add(name);
          result.push({ id: name, name });
        }
      }
    }
    return result.sort((a, b) => a.name.localeCompare(b.name));
  });

  // Downloads every remote cover to on-device storage and rewrites each book's
  // cover to the local file, so covers render instantly and survive going
  // offline. Also self-heals covers that point at a device file which is no
  // longer there: it re-downloads from the saved remote source when we still
  // have it, or clears the cover to a placeholder so a metadata refetch can
  // supply a fresh one. Runs opportunistically after each library load, and can
  // be driven manually from Settings → Storage (with progress + a summary).
  const cacheRemoteLibraryCovers = async ({ onProgress, shouldStop } = {}) => {
    if (!import.meta.client) return { total: 0, cached: 0, failed: 0, repaired: 0 };
    const { cacheCoverImage, storeEmbeddedCover } = useCoverImageCache();
    const { exists } = useDeviceAssets();
    const native = isNativeCapacitorPlatform();

    // Resolve the remote URL we should download for a book: a live remote cover,
    // or the saved source of one that's already (or was) cached on device.
    const remoteSourceFor = (book) => {
      if (isRemoteCoverUrl(book.cover)) return book.cover;
      if (isRemoteCoverUrl(book.coverSource)) return book.coverSource;
      return null;
    };

    const targets = books.value.filter(book =>
      book?.id && !coverCacheInFlight.has(book.id)
      && (remoteSourceFor(book) || isLocalAssetCover(book.cover) || (native && isEmbeddedRasterCover(book.cover)))
    );
    const total = targets.length;
    let cached = 0;
    let failed = 0;
    let repaired = 0;

    for (let i = 0; i < targets.length; i += 1) {
      if (shouldStop?.()) break;
      const book = targets[i];
      onProgress?.({ current: i + 1, total, title: book.title });
      coverCacheInFlight.add(book.id);
      try {
        // A cover that already renders offline is authoritative — coverSource
        // is only a recovery pointer for a lost file, never an override. It can
        // lag behind the cover (picking a new cover via web search updates the
        // cover first), and re-caching it here is what used to revert a freshly
        // chosen cover on the next app open.
        if (isEmbeddedRasterCover(book.cover)) {
          // On the phone it moves to a file (same picture, no longer inline).
          if (native) {
            const stored = await storeEmbeddedCover(book.cover);
            if (stored && stored !== book.cover) {
              await patchBookCover(book.id, { cover: stored });
              cached += 1;
            }
          }
          continue;
        }
        if (isLocalAssetCover(book.cover)) {
          const name = coverAssetName(book.cover);
          if (name && await exists('covers', name)) continue;
          if (!remoteSourceFor(book)) {
            // The file is gone (cleared data, a restore from a backup that
            // only kept its path). A cover built into the book comes back
            // from the book file when it is still on the phone.
            const { recoverDeviceEpubCover } = await import('~/composables/useDeviceLibrarySync');
            const recovered = await recoverDeviceEpubCover(book);
            const stored = recovered ? await storeEmbeddedCover(recovered) : null;
            if (stored && stored !== recovered) {
              await patchBookCover(book.id, { cover: stored });
              repaired += 1;
              continue;
            }
            // Nothing to recover from: blank it to a clean placeholder so it
            // stops 404-ing and a metadata fetch can refill it.
            await patchBookCover(book.id, { cover: coverPlaceholder(book.title), coverSource: '' });
            repaired += 1;
            continue;
          }
        }

        const source = remoteSourceFor(book);
        if (!source) { failed += 1; continue; }

        const cachedCover = await cacheCoverImage(source);
        if (!cachedCover || cachedCover === book.cover || cachedCover === source) {
          // Unchanged means the download never landed (dead link, blocked, or
          // offline). Remember the source so a later run can retry / heal it.
          if (book.coverSource !== source) await patchBookCover(book.id, { coverSource: source });
          failed += 1;
          continue;
        }
        await patchBookCover(book.id, { cover: cachedCover, coverSource: source });
        cached += 1;
      } catch (err) {
        console.warn('Failed to cache remote cover:', err);
        failed += 1;
      } finally {
        coverCacheInFlight.delete(book.id);
      }
    }
    return { total, cached, failed, repaired };
  };

  // Apply a cover patch to the in-memory list and persist it.
  const patchBookCover = async (id, patch) => {
    const index = books.value.findIndex(item => item.id === id);
    if (index === -1) return;
    books.value[index] = { ...books.value[index], ...patch };
    await updateBook(books.value[index]);
  };

  const fetchAllData = async (force = false) => {
    if (initialized.value && !force) {
      return;
    }
    loading.value = true;
    error.value = null;
    try {
      const store = useLibraryStore();
      const [booksData, collectionsData] = await Promise.all([
        store.getBooks(),
        store.getCollections(),
      ]);
      // "Hide content" (Settings → Preferences) previews the app as though
      // the library were empty: nothing enters the in-memory library, while
      // IndexedDB keeps everything for when the toggle turns back off.
      const { hideContent } = readPagesSettings();
      // Hidden books stay in IndexedDB but never enter the in-memory library,
      // so they disappear from every page. Restore lives in Settings → Storage.
      books.value = hideContent ? [] : booksData
        .filter((book) => !book.isHidden)
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      collections.value = hideContent ? [] : collectionsData;
      if (!hideContent) cacheRemoteLibraryCovers();
      if (!hideContent && import.meta.client) void analyzeLibraryDocuments();
    } catch (fetchError) {
      console.error('Failed to load library:', fetchError);
      error.value = 'Pages could not load your library.';
    } finally {
      initialized.value = true;
      loading.value = false;
    }
  };

  const fetchBookById = (id) => {
    return books.value.find(b => String(b.id) === String(id)) ?? null;
  };

  if (!initialized.value && import.meta.client) {
    fetchAllData();
  }

  const recentlyAddedBooks = computed(() =>
    [...books.value].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 10)
  );

  // "Currently reading" ordering: most recent READING ACTIVITY first.
  //
  // `lastReadAt` is stamped by the reader on every position change, so this
  // follows silent reading — scrolling or swiping — and not just narration.
  // updatedAt is deliberately NOT a fallback for ordering: editing a book or
  // fetching its metadata touches updatedAt and would bump an untouched book to
  // the top, which is the bug this ordering exists to avoid.
  //
  // A book counts as in progress once it has been opened at all: `lastReadAt`
  // alone qualifies it, because a reader still on the first page has 0% progress
  // and is unmistakably the book they are currently reading. Status only breaks
  // ties between books last read at the same moment.
  const recentlyReadBooks = computed(() => {
    const readingActivity = (book) => new Date(book.lastReadAt || 0).getTime();
    return books.value
      .filter(b => b.status === 'Reading' || b.progress > 0 || b.lastReadAt)
      .sort((a, b) => {
        const activity = readingActivity(b) - readingActivity(a);
        if (activity !== 0) return activity;
        const aReading = a.status === 'Reading' ? 1 : 0;
        const bReading = b.status === 'Reading' ? 1 : 0;
        return bReading - aReading;
      });
  });

  const favourites = computed(() => books.value.filter(b => b.isFavourite));

  const recentAuthors = computed(() => authors.value.slice(0, 4));

  const seriesList = computed(() => groupBooksBySeries(books.value));


  // Every single add/remove confirms with a toast. Bulk actions pass
  // { announce: false } and report the whole batch once themselves.
  const toggleFavourite = async (bookId, { announce = true } = {}) => {
    const book = books.value.find(b => b.id === bookId);
    if (!book) return;
    const makeFavourite = !book.isFavourite;
    await updateBook({ ...book, isFavourite: makeFavourite });
    if (announce) {
      useToast().addToast(makeFavourite ? 'Added to Favourites' : 'Removed from Favourites', 'success');
    }
  };

  // Hide a book from the whole app without deleting it or its content.
  const hideBook = async (bookId) => {
    const book = books.value.find(b => b.id === bookId);
    if (!book) return;
    await updateBook({ ...book, isHidden: true });
    books.value = books.value.filter(b => b.id !== bookId);
  };

  // Clear the hidden flag on every hidden book and reload the library.
  const restoreHiddenBooks = async () => {
    const store = useLibraryStore();
    const allBooks = await store.getBooks();
    const hidden = allBooks.filter(b => b.isHidden);
    for (const book of hidden) {
      await store.updateBook({ ...book, isHidden: false });
    }
    if (hidden.length) await fetchAllData(true);
    return hidden.length;
  };

  const countHiddenBooks = async () => {
    const store = useLibraryStore();
    const allBooks = await store.getBooks();
    return allBooks.filter(b => b.isHidden).length;
  };

  // Hidden books never enter `books.value`, so the Hidden Books screen reads
  // them straight from storage rather than filtering the in-memory library.
  const listHiddenBooks = async () => {
    const store = useLibraryStore();
    const allBooks = await store.getBooks();
    return allBooks
      .filter(b => b.isHidden)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  };

  // Restore one book. Reloads the library so it reappears everywhere at once.
  const restoreHiddenBook = async (bookId) => {
    const store = useLibraryStore();
    const allBooks = await store.getBooks();
    const book = allBooks.find(b => String(b.id) === String(bookId));
    if (!book) return false;
    await store.updateBook({ ...book, isHidden: false });
    await fetchAllData(true);
    return true;
  };

  const fetchAndStoreAuthorDetails = async (authorName, { force = false } = {}) => {
    if (!authorName || !import.meta.client) return false
    try {
      if (!force) {
        // Skip if details are already present for this author
        const existing = books.value.find(b => (
          b.author === authorName
          && b.authorBio
          && b.authorDetailsVersion === AUTHOR_DETAILS_VERSION
        ))
        if (existing) return true
      }
      const knownBooks = books.value
        .filter(book => book.author === authorName && book.title)
        .slice(0, 5)
        .map(book => book.title)
      const params = new URLSearchParams({
        name: authorName,
        books: JSON.stringify(knownBooks),
      })
      const details = await $fetch(apiUrl(`/api/authors/bio?${params.toString()}`))
      const hasAnything = details && (
        details.bio || details.birthDate || details.nationality ||
        details.validatedBooksCount !== null || details.validatedSeriesCount !== null ||
        details.notableWorks?.length || details.spouseName || details.aiRejected
      )
      if (!hasAnything) return false
      const store = useLibraryStore()
      await store.updateAuthorDetails(authorName, details)
      // Refresh in-memory state for this author's books
      const updated = await store.getBooks()
      const updatedMap = new Map(updated.map(b => [b.id, b]))
      books.value = books.value.map(b => updatedMap.get(b.id) || b)
      return true
    } catch (err) {
      console.warn('[useBooks] Fetch author details failed:', err)
      return false
    }
  }

  // Author facts have their own identity-aware enrichment pipeline. Refreshing
  // here keeps the tablet Authors page correct even for libraries created with
  // an older author-details schema, without blocking the page from rendering.
  const refreshAuthorIntelligence = async () => {
    if (!import.meta.client) return { refreshed: 0, failed: 0 }
    if (authorIntelligenceRefresh) return authorIntelligenceRefresh

    const staleNames = authors.value
      .filter(author => author.detailsVersion !== AUTHOR_DETAILS_VERSION || !author.bio)
      .map(author => author.name)

    authorIntelligenceRefresh = (async () => {
      let refreshed = 0
      let failed = 0
      const queue = [...staleNames]
      const worker = async () => {
        while (queue.length) {
          const name = queue.shift()
          if (await fetchAndStoreAuthorDetails(name, { force: true })) refreshed += 1
          else failed += 1
        }
      }
      await Promise.all(Array.from({ length: Math.min(2, queue.length) }, worker))
      return { refreshed, failed }
    })().finally(() => {
      authorIntelligenceRefresh = null
    })

    return authorIntelligenceRefresh
  }

  // On the phone a cover picture is stored as a file, never inline in the
  // record (see storeEmbeddedCover). Web keeps data: URLs in IndexedDB.
  const withFileCover = async (record) => {
    if (!record || !isNativeCapacitorPlatform()) return record;
    const { storeEmbeddedCover } = useCoverImageCache();
    let next = record;
    // The cover and the remembered original (Restore Original) both move to
    // files; the same picture lands on the same file, so this costs nothing.
    for (const field of ["cover", "originalCover"]) {
      if (!isEmbeddedRasterCover(next[field])) continue;
      const stored = await storeEmbeddedCover(next[field]);
      if (stored !== next[field]) next = { ...next, [field]: stored };
    }
    return next;
  };

  const addBook = async (incoming) => {
    try {
      const store = useLibraryStore();
      const book = await withFileCover(incoming);
      const bookToSave = {
        ...book,
        series: book?.series ? canonicalLibrarySeriesName(book.series) : book?.series,
      };
      const savedBook = await store.addBook(bookToSave);
      books.value.unshift(savedBook);
      if (documentTypeOf(savedBook) === 'book') wakeAutoMetadata()
      // Fire-and-forget: fetch author bio/details if not already stored
      if (savedBook.author && documentTypeOf(savedBook) === 'book') fetchAndStoreAuthorDetails(savedBook.author)
      return savedBook;
    } catch (err) {
      console.error('Failed to add book:', err);
      throw err;
    }
  };

  const addDeviceBook = async (incoming) => {
    const store = useLibraryStore();
    const book = await withFileCover(withOriginalCover(incoming));
    const normalized = {
      ...book,
      series: book?.series ? canonicalLibrarySeriesName(book.series) : book?.series,
    };
    const result = await store.addDeviceBookIfAbsent(normalized);
    if (result.created && !result.book.isHidden && !readPagesSettings().hideContent) {
      books.value.unshift(result.book);
      if (documentTypeOf(result.book) === 'book') wakeAutoMetadata()
      if (result.book.author && documentTypeOf(result.book) === 'book') fetchAndStoreAuthorDetails(result.book.author);
    }
    return result;
  };

  // The narrator keeps its own copy of the book it is reading (ttsBook), so an
  // edit made while it plays left the playing bar and lock screen showing the
  // old title, author and cover. Carry the edited details over; the narration
  // itself (content, position) is untouched.
  const syncNowPlaying = (saved) => {
    const nowPlaying = useState('tts:book', () => null);
    if (!saved || !nowPlaying.value || String(nowPlaying.value.id) !== String(saved.id)) return;
    const { content: _content, ...details } = saved;
    nowPlaying.value = { ...nowPlaying.value, ...details };
  };

  const updateBook = async (incoming, options = {}) => {
    const updatedBook = await withFileCover(incoming);
    if (options.automaticMetadata || options.automaticSeriesRepair) {
      const result = await useLibraryStore().updateBook(updatedBook, { automaticMetadata: true })
      const latestIndex = books.value.findIndex((book) => book.id === result.id)
      if (latestIndex >= 0 && books.value[latestIndex].updatedAt <= result.updatedAt) books.value[latestIndex] = result
      syncNowPlaying(result)
      return result
    }
    const index = books.value.findIndex(b => b.id === updatedBook.id);
    const normalizedUpdatedBook = {
      ...updatedBook,
      series: updatedBook?.series ? canonicalLibrarySeriesName(updatedBook.series) : updatedBook?.series,
    };
    let previousBook = null;
    if (index !== -1) {
      previousBook = { ...books.value[index] };
      const candidateBook = { ...books.value[index], ...normalizedUpdatedBook };
      if (options.automaticSeriesRepair) {
        const validation = validateAutomaticSeriesMutation(previousBook, candidateBook, {
          allowMetadata: options.allowMetadata === true,
        });
        if (!validation.valid) {
          throw new Error(validation.reason);
        }
      }
      books.value[index] = candidateBook;
    }
    try {
      const store = useLibraryStore();
      // Always write the full merged record so the store has a complete snapshot.
      const result = await store.updateBook(index !== -1 ? books.value[index] : normalizedUpdatedBook, {
        automaticMetadata: options.automaticMetadata === true || options.automaticSeriesRepair === true,
      });
      if (index !== -1) books.value[index] = result;
      syncNowPlaying(result);
      if (options.automaticSeriesRepair) {
        appendSeriesRepairAudit({
          bookId: normalizedUpdatedBook.id,
          before: previousBook,
          after: result,
          source: options.source || 'automatic',
        });
      }
      return result;
    } catch (err) {
      console.error('Failed to update book:', err);
      // Roll back the optimistic update and surface the failure so callers
      // don't report success on a write that never persisted.
      if (index !== -1 && previousBook) books.value[index] = previousBook;
      throw err;
    }
  };

  // Permanently removes a book: its library record, its extracted content and
  // PDF source, its cached cover file, and — for books auto-imported from device
  // storage — the original document on the phone. This is destructive and
  // irreversible; callers must confirm with the user first (DeleteConfirmModal
  // spells out exactly what will be removed). Use `hideBook` to merely hide one.
  const deleteBook = async (bookId, { skipDeviceFile = false } = {}) => {
    const book = books.value.find(b => b.id === bookId) || null;
    if (!skipDeviceFile && import.meta.client && book?.deviceImport && book.deviceImportPath && isNativeCapacitorPlatform()) {
      try {
        const { deleteDeviceImport } = await import('~/composables/useDeviceLibrarySync');
        await deleteDeviceImport(book);
      } catch (err) {
        useToast().addToast('Android could not delete the book file. The book is still in your library.', 'error', 6000);
        console.error('Failed to delete device book file:', err);
        throw err;
      }
    }

    try {
      const store = useLibraryStore();
      await store.deleteBook(bookId);
      books.value = books.value.filter(b => b.id !== bookId);
    } catch (err) {
      console.error('Failed to delete book:', err);
      throw err;
    }

    // The record is gone; cached content and covers can be cleaned separately.
    if (import.meta.client) {
      try {
        await useBookStorage().deleteBookContent(bookId);
      } catch (err) {
        console.warn('Could not remove cached book content:', err);
      }
    }
    if (import.meta.client && book) {
      try {
        const name = coverAssetName(book.cover);
        // Another book may share the file (a PDF's EPUB conversion keeps its cover).
        const shared = books.value.some(b => b.cover === book.cover || b.originalCover === book.cover);
        if (name && isLocalAssetCover(book.cover) && !shared) {
          await useDeviceAssets().remove('covers', name);
        }
      } catch (err) {
        console.warn('Could not remove cached cover:', err);
      }

    }
  };

  const createPlaylist = async (playlist) => {
    try {
      const store = useLibraryStore();
      const savedPlaylist = await store.addCollection(playlist);
      collections.value.unshift(savedPlaylist);
      return savedPlaylist;
    } catch (err) {
      console.error('Failed to create playlist:', err);
      throw err;
    }
  };

  const updatePlaylist = async (updatedPlaylist) => {
    const index = collections.value.findIndex(item => String(item.id) === String(updatedPlaylist.id));
    if (index === -1) throw new Error(`Playlist ${updatedPlaylist.id} not found`);

    const previousPlaylist = { ...collections.value[index] };
    const playlistToSave = {
      ...previousPlaylist,
      name: String(updatedPlaylist.name || '').trim(),
    };
    if (!playlistToSave.name) throw new Error('Playlist name is required');
    collections.value[index] = playlistToSave;
    try {
      const store = useLibraryStore();
      const savedPlaylist = await store.updateCollection(playlistToSave);
      collections.value[index] = savedPlaylist;
      return savedPlaylist;
    } catch (err) {
      collections.value[index] = previousPlaylist;
      console.error('Failed to update playlist:', err);
      throw err;
    }
  };

  const deletePlaylist = async (playlistId) => {
    const previousCollections = [...collections.value];
    collections.value = collections.value.filter(item => String(item.id) !== String(playlistId));
    try {
      const store = useLibraryStore();
      await store.deleteCollection(playlistId);
    } catch (err) {
      collections.value = previousCollections;
      console.error('Failed to delete playlist:', err);
      throw err;
    }
  };

  const addBookToPlaylist = async (playlistId, bookId) => {
    try {
      const store = useLibraryStore();
      const storedPlaylist = collections.value.find(item => String(item.id) === String(playlistId));
      await store.addBookToCollection(storedPlaylist?.id ?? playlistId, bookId);
      await fetchAllData(true);
    } catch (err) {
      console.error('Failed to add book to playlist:', err);
      throw err;
    }
  };

  const removeBookFromPlaylist = async (playlistId, bookId) => {
    try {
      const store = useLibraryStore();
      const storedPlaylist = collections.value.find(item => String(item.id) === String(playlistId));
      await store.removeBookFromCollection(storedPlaylist?.id ?? playlistId, bookId);
      await fetchAllData(true);
    } catch (err) {
      console.error('Failed to remove book from playlist:', err);
      throw err;
    }
  };

  // A book belongs to a playlist if any collection lists its id. Used to fill
  // the playlist icon on library cards, the way isFavourite fills the heart.
  const bookInAnyPlaylist = (bookId) => (
    collections.value.some(playlist => (playlist.bookIds || []).some(id => String(id) === String(bookId)))
  );

  const popularBooks = computed(() =>
    [...books.value]
      .sort((a, b) => {
        const diff = (getBookRating(b, bookishSettings.value.ratingSource, bookishSettings.value.personalRatingScale)?.rating || 0)
          - (getBookRating(a, bookishSettings.value.ratingSource, bookishSettings.value.personalRatingScale)?.rating || 0);
        if (diff !== 0) return diff;
        return new Date(b.createdAt) - new Date(a.createdAt);
      })
      .slice(0, 4)
  );

  return {
    books,
    authors,
    collections,
    genres,
    loading,
    initialized,
    error,
    recentAuthors,
    recentlyAddedBooks,
    recentlyReadBooks,
    favourites,
    popularBooks,
    seriesList,
    genresList: genres,
    allAuthors: authors,
    toggleFavourite,
    hideBook,
    restoreHiddenBooks,
    countHiddenBooks,
    listHiddenBooks,
    restoreHiddenBook,
    addBook,
    addDeviceBook,
    updateBook,
    deleteBook,
    createPlaylist,
    updatePlaylist,
    deletePlaylist,
    addBookToPlaylist,
    removeBookFromPlaylist,
    bookInAnyPlaylist,
    fetchAllData,
    fetchBookById,
    cacheRemoteLibraryCovers,
    fetchAndStoreAuthorDetails,
    refreshAuthorIntelligence,
  };
};
