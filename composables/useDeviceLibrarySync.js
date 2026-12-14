import { registerPlugin } from '@capacitor/core'
import { Filesystem } from '@capacitor/filesystem'
import { isNativeCapacitorPlatform } from '~/composables/useNativePlatform'
import { enabledExtensionPattern, usePagesSettings, readPagesSettings } from '~/composables/usePagesSettings'
import { useBooks } from '~/composables/useBooks'
import { useBookStorage } from '~/composables/useBookStorage'
import { useLibraryStore } from '~/composables/useLibraryStore'
import { useDevicePermissionPrompt } from '~/composables/useDevicePermissionPrompt'
import { useToast } from '~/composables/useToast'
import { collectDocumentEvidence, createIntelligenceSnapshot } from '~/composables/documentIntelligence'
import { useDocumentIntelligenceStore } from '~/composables/useDocumentIntelligenceStore'
import { metadataEligible as canApplyCatalogMetadata, metadataCandidateMatches } from '~/composables/metadataPolicy'
import { runDocumentIntelligence } from '~/composables/useDocumentIntelligence'
import { sourceDocumentIdentity } from '~/composables/sourceBookIdentity'
import { genreNeedsUpgrade, trustedResultGenre, GENRE_MIND_VERSION } from '~/utils/genreIntelligence'

// ReadERA-style device library sync for the native app.
//
// On every app open Pages scans the phone's storage for PDF / EPUB
// documents (via the DeviceBooks native plugin, which handles the
// All-files-access permission on Android 11+), imports anything new into the
// library, and then backfills missing book details from the web in the
// background — announcing each phase with a toast.

export const PAGES_DEVICE_IMPORTS_KEY = 'bookish:device-imports'
export const PAGES_DEVICE_SYNC_ASKED_KEY = 'bookish:device-sync-asked'
export const PAGES_SCAN_FOLDERS_KEY = 'bookish:scan-folders'

// Default: the whole shared storage. Users can narrow this from
// Settings → Storage → Scanned folders.
export const DEFAULT_SCAN_FOLDERS = Object.freeze(['/storage/emulated/0'])

const DeviceBooks = registerPlugin('DeviceBooks')

let _syncInFlight = false
let _queuedSync = null

const resolveStorage = () => (typeof localStorage === 'undefined' ? null : localStorage)

export function readImportRegistry(storage = resolveStorage()) {
  if (!storage) return {}
  try {
    const parsed = JSON.parse(storage.getItem(PAGES_DEVICE_IMPORTS_KEY) || '{}')
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

export function writeImportRegistry(registry, storage = resolveStorage()) {
  if (!storage) return
  try {
    storage.setItem(PAGES_DEVICE_IMPORTS_KEY, JSON.stringify(registry))
  } catch {
    // Quota errors just mean the same files get re-checked next open.
  }
}

export function normalizeScanFolder(value) {
  const cleaned = String(value || '').trim().replace(/\/+$/, '')
  if (!cleaned) return ''
  if (cleaned.startsWith('/')) return cleaned
  // Accept bare folder names like "Download" relative to shared storage.
  return `/storage/emulated/0/${cleaned.replace(/^\/+/, '')}`
}

export function readScanFolders(storage = resolveStorage()) {
  if (!storage) return [...DEFAULT_SCAN_FOLDERS]
  try {
    const parsed = JSON.parse(storage.getItem(PAGES_SCAN_FOLDERS_KEY) || 'null')
    if (!Array.isArray(parsed)) return [...DEFAULT_SCAN_FOLDERS]
    const folders = parsed.map(normalizeScanFolder).filter(Boolean)
    return folders.length ? folders : []
  } catch {
    return [...DEFAULT_SCAN_FOLDERS]
  }
}

export function writeScanFolders(folders, storage = resolveStorage()) {
  const normalized = [...new Set((folders || []).map(normalizeScanFolder).filter(Boolean))]
  try {
    storage?.setItem(PAGES_SCAN_FOLDERS_KEY, JSON.stringify(normalized))
  } catch {}
  return normalized
}

// Permanently remove a device-imported document. Only tombstone the registry
// after Android confirms deletion (or confirms the file was already missing).
// A failed native deletion must leave the library entry intact.
export async function deleteDeviceImport(book) {
  const path = book?.deviceImportPath
  if (!path || !import.meta.client || !isNativeCapacitorPlatform()) return false

  const result = await DeviceBooks.deleteFile({ path })
  if (!result?.deleted && !result?.missing) {
    throw new Error(`Android did not delete the file: ${path}`)
  }

  // KEEP the registry entry and tombstone it. Clearing it would make the next
  // scan treat a cached file as brand new.
  try {
    const registry = readImportRegistry()
    registry[path] = { ...(registry[path] || {}), bookId: null, deletedByUser: true }
    writeImportRegistry(registry)
  } catch {
    // Quota failure only means the file gets re-checked on the next scan.
  }

  return true
}

// Where a converted EPUB is written in shared storage: beside its PDF when the
// PDF came from the device, otherwise in the Books folder. Either way it must
// sit inside a scanned folder, or this install would re-find nothing and other
// installs would never see it.
export function convertedEpubPath(fileName, { sourcePath = '', folders = readScanFolders() } = {}) {
  const sourceDir = String(sourcePath || '').replace(/\/[^/]*$/, '')
  const candidates = [sourceDir, '/storage/emulated/0/Books', ...folders]
    .filter((dir) => dir && dir.startsWith('/storage/emulated/0'))
  const dir = candidates.find((candidate) => !folders.length || fileInScanFolders(`${candidate}/${fileName}`, folders))
    || '/storage/emulated/0/Books'
  return `${dir.replace(/\/+$/, '')}/${fileName}`
}

// Writes a converted EPUB out of the app as a real device file and records it
// in the import registry under `bookId`, exactly as a scan would have, so the
// next scan neither re-imports nor drops it. Resolves null when shared storage
// is not available (web, or file access not granted).
export async function exportConvertedEpub(bytes, fileName, { sourcePath = '', deviceAssets } = {}) {
  if (!import.meta.client || !isNativeCapacitorPlatform() || !deviceAssets) return null
  try {
    const { granted } = await DeviceBooks.check()
    if (!granted) return null
  } catch { return null }
  const temp = await deviceAssets.saveArrayBuffer('shared-books', fileName, bytes)
  if (!temp?.uri) return null
  try {
    return await DeviceBooks.exportFile({ from: temp.uri, to: convertedEpubPath(fileName, { sourcePath }) })
  } finally {
    try { await deviceAssets.remove('shared-books', fileName) } catch {}
  }
}

export function registerDeviceImport(file, bookId) {
  if (!file?.path) return
  const registry = readImportRegistry()
  registry[file.path] = { size: file.size, modified: file.modified, bookId }
  writeImportRegistry(registry)
}

export function fileInScanFolders(path, folders) {
  const target = String(path || '')
  return (folders || []).some((folder) => (
    target === folder || target.startsWith(`${folder}/`)
  ))
}

export function missingImportedBooks(books, missingPaths, folders) {
  const missing = new Set(missingPaths || [])
  return (books || []).filter((book) => (
    book?.deviceImport === true
    && String(book.deviceImportPath || '').startsWith('/storage/emulated/0/')
    && fileInScanFolders(book.deviceImportPath, folders)
    && missing.has(book.deviceImportPath)
  ))
}

// Reading a file into the WebView goes through a base64 bridge, which costs
// several times the file size in native heap at peak. 150MB was far too
// generous: an 80MB book alone needed more than Android's 256MB heap cap and
// took the whole app down. The native side now refuses what it genuinely
// cannot afford (it measures real free heap), and this is the coarse filter in
// front of it — sized so ordinary books always pass and only outliers are left
// for manual import.
export const MAX_DEVICE_IMPORT_BYTES = 60 * 1024 * 1024

// The native layer rejects a read it cannot afford with this code; it means
// "never retry", not "try again later".
export const TOO_LARGE_CODE = 'FILE_TOO_LARGE'

export function isTooLargeError(error) {
  return error?.code === TOO_LARGE_CODE
    || /too large|out of memory|not enough memory/i.test(String(error?.message || ''))
}

// A device file needs importing when it was never imported, or when the file
// on disk changed since (size or modification time differ).
//
// `enabledFormats` is the app-level format choice (Settings → Preferences, and
// the first-boot chooser), NOT a display filter. This is the chokepoint that
// makes "remove PDFs" mean the app genuinely stops seeing them: a disabled
// extension is never scanned, so dropping a PDF onto the device later does not
// bring it back.
export function selectNewDeviceFiles(files, registry, enabledFormats = ['epub', 'pdf']) {
  const extensionTest = enabledExtensionPattern(enabledFormats)

  return (Array.isArray(files) ? files : []).filter((file) => {
    if (!file?.path || !extensionTest.test(file.path)) return false
    if (Number(file.size) > MAX_DEVICE_IMPORT_BYTES) return false
    // Already imported through the "Open with" flow (keyed by name + size —
    // those imports have no on-disk path); re-importing it here would
    // duplicate the book.
    const name = file.path.split('/').pop()
    if (registry[`openwith:${name}:${file.size}`]?.bookId) return false
    const known = registry[file.path]
    if (!known) return true
    // The user deleted this book. Never resurrect it, even if the file survived
    // (deletion can fail) or its timestamp changed.
    if (known.deletedByUser) return false
    // Already proven too big for this device's heap — retrying it every scan
    // just walks the app back up to the memory ceiling.
    if (known.tooLarge && Number(known.size) === Number(file.size)) return false
    return Number(known.size) !== Number(file.size) || Number(known.modified) !== Number(file.modified)
  })
}

export function cleanTitleFromFileName(name) {
  return String(name || '')
    .replace(/\.[^/.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// Fields the background pass may fill — only ever writes over empty values.
export function mergeMetadataIntoBook(book, meta) {
  if (!canApplyCatalogMetadata(book)) return null
  if (!meta || !metadataCandidateMatches(book, meta)) return null
  const updated = { ...book }
  let changed = false
  const provenance = Array.isArray(updated.provenance) ? [...updated.provenance] : []

  const isLocked = (field) => {
    if (updated.userDefined === true) return true
    if (updated.userDefined && typeof updated.userDefined === 'object' && updated.userDefined[field] === true) return true
    return false
  }

  const fillText = (field) => {
    if (isLocked(field)) return
    const current = String(updated[field] ?? '').trim()
    const next = String(meta[field] ?? '').trim()
    if (!current && next) {
      updated[field] = next
      changed = true
      const source = meta.primarySource || meta.source || 'provider'
      provenance.push(`Filled ${field} from ${source}`)
    }
  }

  for (const field of ['author', 'blurb', 'series', 'publisher']) fillText(field)

  // Genre: only a value the genre mind produced (or cleaned) is stored, and it
  // may replace a genre written before the mind existed, never a user's own.
  if (!isLocked('genre')) {
    const next = trustedResultGenre(meta)
    const current = String(updated.genre ?? '').trim()
    if (next && (!current || genreNeedsUpgrade(updated)) && next !== current) {
      updated.genre = next
      changed = true
      provenance.push(`${current ? 'Reclassified' : 'Filled'} genre from ${meta.primarySource || meta.source || 'provider'}`)
    }
    if (next && Number(updated.genreVersion) !== GENRE_MIND_VERSION) {
      updated.genreVersion = GENRE_MIND_VERSION
      changed = true
    }
  }

  if (!isLocked('publishYear') && !updated.publishYear && meta.publishYear) {
    updated.publishYear = meta.publishYear
    changed = true
    provenance.push(`Filled publishYear from ${meta.primarySource || meta.source || 'provider'}`)
  }
  if (!isLocked('seriesInstallment') && !updated.seriesInstallment && updated.series && meta.seriesInstallment) {
    updated.seriesInstallment = meta.seriesInstallment
    changed = true
    provenance.push(`Filled seriesInstallment from ${meta.primarySource || meta.source || 'provider'}`)
  }
  if (!isLocked('seriesTotal') && !updated.seriesTotal && updated.series && Number(meta.seriesTotal) > 0) {
    updated.seriesTotal = meta.seriesTotal
    changed = true
    provenance.push(`Filled seriesTotal from ${meta.primarySource || meta.source || 'provider'}`)
  }
  if (!isLocked('webReview') && !updated.webReview && meta.webReview) {
    updated.webReview = meta.webReview
    changed = true
    provenance.push(`Filled webReview from ${meta.primarySource || meta.source || 'provider'}`)
  }

  const hasRealCover = typeof updated.cover === 'string'
    && updated.cover
    && !updated.cover.startsWith('data:image/svg+xml')
  if (!isLocked('cover') && !hasRealCover && meta.cover) {
    updated.cover = meta.cover
    changed = true
    provenance.push(`Filled cover from ${meta.primarySource || meta.source || 'provider'}`)
  }

  if (changed) {
    updated.provenance = [...new Set(provenance)]
  }

  return changed ? updated : null
}

function generateCoverPlaceholder(title) {
  const colors = ['#8A2BE2', '#6A0DAD', '#2f7d62', '#b45309']
  const safeTitle = String(title || 'Book')
  const hash = [...safeTitle].reduce((total, c) => total + c.charCodeAt(0), 0)
  const color = colors[hash % colors.length]
  const initial = safeTitle.trim()[0]?.toUpperCase() || '?'
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="280"><rect width="200" height="280" fill="${color}"/><text x="100" y="145" font-family="serif" font-size="96" fill="rgba(255,255,255,.48)" text-anchor="middle" dominant-baseline="middle">${initial}</text></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

export function base64ToFile(base64, name, extension) {
  // Tolerate a data: URI prefix or stray whitespace from either reader path.
  const clean = String(base64 || '').replace(/^data:[^,]*,/, '').replace(/\s/g, '')
  const binary = atob(clean)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  const type = extension === 'pdf' ? 'application/pdf' : 'application/epub+zip'
  return new File([bytes], name, { type })
}

// Used by the setup flow after a restore: asks for file access BEFORE the app
// restarts, so the first scan can reconnect the restored books straight away.
// Touches no settings (a restore has just rewritten them in storage).
export async function requestDeviceBooksAccess() {
  try {
    const { granted } = await DeviceBooks.check()
    if (granted) return true
    try { resolveStorage()?.setItem(PAGES_DEVICE_SYNC_ASKED_KEY, '1') } catch {}
    await DeviceBooks.request()
    return (await DeviceBooks.check()).granted === true
  } catch (error) {
    console.warn('[DeviceSync] Permission request failed:', error)
    return false
  }
}

// Ask once per app open via the styled in-app modal; the actual grant happens
// on the system settings screen, so we re-check when the app regains focus.
async function ensureStoragePermission(addToast) {
  const { granted } = await DeviceBooks.check()
  if (granted) return true

  const storage = resolveStorage()
  try { storage?.setItem(PAGES_DEVICE_SYNC_ASKED_KEY, '1') } catch {}

  try {
    await DeviceBooks.request()
  } catch (error) {
    console.warn('[DeviceSync] Native permission request failed:', error)
  }

  const recheck = await DeviceBooks.check()
  if (!recheck.granted) {
    addToast('Device book scan skipped — file access permission was not granted.', 'info')
    return false
  }
  return true
}

// Prefer the native plugin's reader (same permission that listed the file);
// fall back to Capacitor Filesystem only if that fails.
async function readDeviceFileBase64(path) {
  try {
    const { data } = await DeviceBooks.readFile({ path })
    if (data) return data
  } catch (error) {
    console.warn('[DeviceSync] Native readFile failed, trying Filesystem:', error)
  }
  const { data } = await Filesystem.readFile({ path })
  return data
}

// Shared import pipeline: extracts a PDF / EPUB File object, adds the book and
// persists its content. Used by the startup device scan (which passes the
// on-disk path) and by the system "Open with" flow (which has no path — the
// document may come from Drive, mail, a browser download, etc.).
export async function importDocumentFile(documentFile, extension, { addBook, addDeviceBook, updateBook, deleteBook, saveBookContent, deviceImportPath = null, deviceCreatedAt = null, existingBook = null }) {
  let extracted = {}
  let source = null
  if (extension === 'epub') {
    const { extractEpub } = await import('~/composables/useEpubExtractor.js')
    extracted = await extractEpub(documentFile)
    source = extracted.source ?? await documentFile.arrayBuffer()
  } else {
    const { extractPdf } = await import('~/composables/usePdfExtractor.js')
    extracted = await extractPdf(documentFile)
    source = extracted.source ?? await documentFile.arrayBuffer()
  }

  const evidence = collectDocumentEvidence({ format: extension, fileName: documentFile.name,
    path: deviceImportPath, content: extracted.content, pages: extracted.pages,
    embeddedTitle: extracted.embeddedTitle || extracted.title,
    embeddedAuthor: extracted.embeddedAuthor || extracted.author, tocItems: extracted.tocItems })
  const snapshot = createIntelligenceSnapshot(evidence)
  const sourceIdentity = sourceDocumentIdentity(documentFile.name, evidence)
  const title = extension === 'epub' ? extracted.title || cleanTitleFromFileName(documentFile.name)
    : sourceIdentity.title || cleanTitleFromFileName(documentFile.name)
  const details = {
    title,
    author: extension === 'epub' ? extracted.author || '' : snapshot.kind === 'book' ? sourceIdentity.author : '',
    format: extension,
    pages: extracted.pages || 0,
    progress: 0,
    status: 'Unread',
    isFavourite: false,
    cover: extracted.cover || generateCoverPlaceholder(title),
    blurb: '',
    genre: '',
    series: null,
    seriesInstallment: null,
    seriesTotal: null,
    deviceImport: !!deviceImportPath,
    deviceImportPath,
    sourceFileName: documentFile.name,
    fileSize: Number(documentFile.size) > 0 ? Number(documentFile.size) : null,
    fileCreatedAt: Number(deviceCreatedAt) > 0 ? new Date(Number(deviceCreatedAt)).toISOString() : null,
    documentType: snapshot.kind,
    intelligence: snapshot,
    documentTypeClassificationVersion: 4,
    documentTypeChosenByUser: false,
    reviewState: snapshot.review === 'conflict' ? 'new' : null,
    // An EPUB Pages converted brings its library details along.
    ...(extension === 'epub' && extracted.pagesBook ? { ...extracted.pagesBook, documentType: 'book', reviewState: null } : {}),
  }
  const inserted = existingBook
    ? { book: existingBook, created: false }
    : deviceImportPath && addDeviceBook
      ? await addDeviceBook(details)
      : { book: await addBook(details), created: true }
  const savedBook = inserted.book

  try {
    if (savedBook?.id && (extracted.content || source)) {
      await saveBookContent(savedBook.id, {
        content: extracted.content ?? null,
        pages: extracted.pages || savedBook.pages || 0,
        tocTitles: extracted.tocTitles ?? [],
        source,
        tocItems: extracted.tocItems ?? [],
        format: extension,
        pdfTocChecked: extension === 'pdf',
        pdfTextMapVersion: extension === 'pdf' ? 2 : undefined,
        pdfManifest: extracted.pdfManifest ?? null,
      })
    }
    if (existingBook && updateBook) {
      await updateBook({
        ...existingBook,
        pages: extracted.pages || existingBook.pages || 0,
        deviceImport: true,
        deviceImportPath,
        fileCreatedAt: details.fileCreatedAt || existingBook.fileCreatedAt || null,
        sourceFileName: existingBook.sourceFileName || documentFile.name,
      })
    }
    if (savedBook?.id) {
      try { await useDocumentIntelligenceStore().saveEvidence(savedBook.id, evidence) }
      catch (error) { console.warn('[DocumentIntelligence] Could not cache evidence', error) }
      if (extension === 'pdf') void runDocumentIntelligence(savedBook.id, { searchEnabled: readPagesSettings().metadataAutoFill === true })
        .catch((error) => console.warn('[DocumentIntelligence] Import analysis will retry', error))
    }
  } catch (error) {
    // A failed content write must not leave a newly created, unreadable book.
    if (inserted.created && deleteBook) {
      try { await deleteBook(savedBook.id, { skipDeviceFile: true }) } catch {}
    }
    throw error
  }

  return savedBook
}

async function importDeviceFile(file, { addBook, addDeviceBook, updateBook, deleteBook, saveBookContent, existingBook }) {
  const extension = file.name.split('.').pop().toLowerCase()
  const data = await readDeviceFileBase64(file.path)
  const documentFile = base64ToFile(data, file.name, extension)
  return importDocumentFile(documentFile, extension, {
    addBook,
    addDeviceBook,
    updateBook,
    deleteBook,
    saveBookContent,
    deviceImportPath: file.path,
    deviceCreatedAt: file.created,
    existingBook,
  })
}

async function backfillBookMetadata(importedBooks, { updateBook, addToast }) {
  const targets = importedBooks.filter((book) => book && canApplyCatalogMetadata(book))
  if (!targets.length) return

  addToast(`Fetching book details for ${targets.length} imported book${targets.length === 1 ? '' : 's'} in the background…`, 'info')

  const { fetchBookMetadataResults } = await import('~/composables/useBookMetadataSearch')
  const { bestMetadataResultForBook, markMetadataCheck } = await import('~/composables/useMetadataBackfill')
  let updatedCount = 0

  for (const book of targets) {
    try {
      // light: background pass over freshly imported books — see backfill.
      const results = await fetchBookMetadataResults(book.title, book.author || undefined, undefined, { light: true })
      const match = bestMetadataResultForBook(book, results)
      const updated = mergeMetadataIntoBook(book, match)
      if (updated || match) {
        await updateBook(markMetadataCheck(updated || book, { lookedUp: !!match }), { automaticMetadata: true })
      }
      if (updated) {
        updatedCount += 1
      }
    } catch (error) {
      console.warn('[DeviceSync] Metadata backfill failed for', book.title, error)
    }
  }

  addToast(
    updatedCount
      ? `Book details updated for ${updatedCount} of ${targets.length} imported book${targets.length === 1 ? '' : 's'}.`
      : 'Background metadata fetch finished — no extra details were found.',
    'success',
  )
}

// `silent: true` is the repeating background rescan: no toasts, and never any
// permission prompting — if access isn't already granted it just waits for the
// next foreground scan. `announce: false` also quiets permission-capable scans.
export async function syncDeviceLibrary({ silent = false, announce = !silent, backfillImported = true } = {}) {
  if (!import.meta.client || !isNativeCapacitorPlatform()) return
  if (_syncInFlight) {
    return new Promise((resolve) => {
      if (!_queuedSync) _queuedSync = { silent, announce, backfillImported, resolve: [] }
      _queuedSync.silent = _queuedSync.silent && silent
      _queuedSync.announce = _queuedSync.announce || announce
      _queuedSync.backfillImported = _queuedSync.backfillImported && backfillImported
      _queuedSync.resolve.push(resolve)
    })
  }
  _syncInFlight = true

  const { addToast: realToast } = useToast()
  const sessionToast = silent ? () => {} : realToast
  const addToast = announce ? sessionToast : () => {}
  const { books, addBook, addDeviceBook, updateBook, deleteBook, fetchAllData, initialized } = useBooks()
  const { saveBookContent, getBookContent } = useBookStorage()
  const { ask } = useDevicePermissionPrompt()
  const { settings } = usePagesSettings()

  // The first-boot chooser decides which extensions may be imported at all.
  // Scanning before it is answered would import books the user is about to say
  // they don't want, so the scan waits — the chooser kicks it off on confirm.
  if (settings.value.formatChoiceMade !== true) {
    _syncInFlight = false
    return
  }

  try {
    if (silent) {
      const { granted } = await DeviceBooks.check()
      if (!granted) return
    } else if (!(await ensureStoragePermission(addToast))) {
      return
    }

    const scanFolders = readScanFolders()
    if (!scanFolders.length) {
      addToast('Device scan is off — no folders are selected in Settings → Storage.', 'info')
      return
    }

    addToast('Scanning your device for new books…', 'info')

    const { files } = await DeviceBooks.scan()
    const inFolders = (files || []).filter((file) => fileInScanFolders(file.path, scanFolders))
    if (!initialized.value) await fetchAllData()

    // The discovery scan is capped, so absence from its results does not prove
    // a file is gone. Ask Android about each known internal-storage path before
    // removing stale entries from this app's separate library database.
    const knownPaths = [...new Set(books.value
      .filter((book) => book?.deviceImport && String(book.deviceImportPath || '').startsWith('/storage/emulated/0/')
        && fileInScanFolders(book.deviceImportPath, scanFolders))
      .map((book) => book.deviceImportPath))]
    const missingPaths = []
    for (let index = 0; index < knownPaths.length; index += 100) {
      const result = await DeviceBooks.checkFiles({ paths: knownPaths.slice(index, index + 100) })
      missingPaths.push(...(result?.missingPaths || []))
    }
    const staleBooks = missingImportedBooks(books.value, missingPaths, scanFolders)
    if (staleBooks.length) {
      const registry = readImportRegistry()
      for (const book of staleBooks) {
        await deleteBook(book.id, { skipDeviceFile: true })
        delete registry[book.deviceImportPath]
      }
      writeImportRegistry(registry)
      addToast(`Removed ${staleBooks.length} book${staleBooks.length === 1 ? '' : 's'} whose device file is gone.`, 'info')
    }

    const registry = readImportRegistry()
    const libraryStore = useLibraryStore()
    let allStoredBooks = await libraryStore.getBooks()
    const byPath = new Map()
    for (const book of allStoredBooks) {
      if (!book.deviceImportPath) continue
      const group = byPath.get(book.deviceImportPath) || []
      group.push(book)
      byPath.set(book.deviceImportPath, group)
    }
    let duplicatesRemoved = 0
    for (const [path, group] of byPath) {
      if (group.length < 2) continue
      const contentById = {}
      for (const book of group) {
        try {
          const stored = await getBookContent(book.id)
          contentById[book.id] = !!(stored?.source || stored?.content)
        } catch { contentById[book.id] = false }
      }
      const keeper = chooseDeviceImportKeeper(group, contentById)
      const removedIds = await libraryStore.mergeDuplicateDeviceBooks(path, keeper.id)
      if (!removedIds.length) continue
      duplicatesRemoved += removedIds.length
      for (const id of removedIds) {
        try { await useBookStorage().deleteBookContent(id) } catch (error) {
          console.warn('[DeviceSync] Could not remove duplicate cached content:', error)
        }
      }
      for (const entry of Object.values(registry)) {
        if (removedIds.includes(entry?.bookId)) entry.bookId = keeper.id
      }
      const scannedFile = inFolders.find((file) => file.path === path)
      registry[path] = {
        ...(registry[path] || {}),
        ...(scannedFile ? { size: scannedFile.size, modified: scannedFile.modified } : {}),
        bookId: keeper.id,
      }
    }
    if (duplicatesRemoved) {
      writeImportRegistry(registry)
      await fetchAllData(true)
      allStoredBooks = await libraryStore.getBooks()
      addToast(`Consolidated ${duplicatesRemoved} duplicate device book${duplicatesRemoved === 1 ? '' : 's'}.`, 'info')
    }
    const existingByPath = new Map(allStoredBooks
      .filter((book) => book?.deviceImportPath)
      .map((book) => [book.deviceImportPath, book]))
    // A scan also refreshes filesystem creation dates for files already in
    // the library; otherwise only newly imported files would show the date.
    for (const file of inFolders) {
      const existing = existingByPath.get(file.path)
      if (!existing || !Number(file.created)) continue
      const fileCreatedAt = new Date(Number(file.created)).toISOString()
      if (existing.fileCreatedAt === fileCreatedAt) continue
      const updated = { ...existing, fileCreatedAt, sourceFileName: existing.sourceFileName || file.name }
      await updateBook(updated)
      existingByPath.set(file.path, updated)
    }
    // A crash or an older release may have left a registry entry pointing at
    // a record that no longer exists. Keep explicit user deletions tombstoned.
    for (const [path, entry] of Object.entries(registry)) {
      if (entry?.bookId && !entry.deletedByUser && !existingByPath.has(path)) delete registry[path]
    }
    const newFiles = selectNewDeviceFiles(inFolders, registry, settings.value.enabledFormats)
    if (!newFiles.length) {
      addToast('Device scan complete — no new books found.', 'success')
      return
    }

    addToast(`Found ${newFiles.length} book${newFiles.length === 1 ? '' : 's'} on your device — importing…`, 'info')

    const importedBooks = []
    let skippedTooLarge = 0
    for (const file of newFiles) {
      if (!enabledExtensionPattern(settings.value.enabledFormats).test(file.path)) continue
      try {
        const existingBook = existingByPath.get(file.path) || null
        const previous = registry[file.path]
        if (existingBook && !previous) {
          const stored = await getBookContent(existingBook.id)
          if (stored && (stored.content || stored.source)) {
            registry[file.path] = { size: file.size, modified: file.modified, bookId: existingBook.id }
            writeImportRegistry(registry)
            continue
          }
        }
        const saved = await importDeviceFile(file, { addBook, addDeviceBook, updateBook, deleteBook, saveBookContent, existingBook })
        if (saved && !existingBook && !allStoredBooks.some((book) => book.id === saved.id)) importedBooks.push(saved)
        if (saved) existingByPath.set(file.path, saved)
        registry[file.path] = { size: file.size, modified: file.modified, bookId: saved?.id ?? null }
      } catch (error) {
        console.warn('[DeviceSync] Could not import', file.path, error)
        // A file the device hasn't the memory to decode is not a transient
        // failure — record it as too large so every later scan skips it
        // instead of pushing the app to the edge of its heap again.
        const tooLarge = isTooLargeError(error)
        if (tooLarge) skippedTooLarge += 1
        registry[file.path] = {
          size: file.size,
          modified: file.modified,
          failed: true,
          ...(tooLarge ? { tooLarge: true } : {}),
        }
      }
      writeImportRegistry(registry)
      // Yield between books. Importing hundreds back-to-back holds each one's
      // base64 string, Blob and extracted content live across a single
      // uninterrupted run of the event loop, so nothing is ever collected and
      // the heap climbs until something dies. A macrotask gap lets the
      // previous book's memory go and keeps the UI responsive mid-scan.
      await new Promise((resolve) => setTimeout(resolve, 50))
    }

    if (skippedTooLarge) {
      addToast(
        `${skippedTooLarge} book${skippedTooLarge === 1 ? ' was' : 's were'} too large for this device to import.`,
        'info',
      )
    }

    if (!importedBooks.length) {
      addToast('Device books could not be imported — the files may be corrupt.', 'error')
      return
    }

    addToast(`Imported ${importedBooks.length} book${importedBooks.length === 1 ? '' : 's'} from your device.`, 'success')

    // Network metadata can take minutes; it must never block the next scan.
    if (backfillImported) {
      void backfillBookMetadata(importedBooks, { updateBook, addToast }).catch((error) => {
        console.warn('[DeviceSync] Metadata backfill failed:', error)
      })
    }
  } catch (error) {
    console.warn('[DeviceSync] Device library sync failed:', error)
  } finally {
    _syncInFlight = false
    if (_queuedSync) {
      const queued = _queuedSync
      _queuedSync = null
      void syncDeviceLibrary({ silent: queued.silent, announce: queued.announce, backfillImported: queued.backfillImported })
        .then((result) => queued.resolve.forEach((resolve) => resolve(result)))
    }
  }
}

export function chooseDeviceImportKeeper(books, contentById = {}) {
  return [...books].sort((a, b) => {
    const content = Number(!!contentById[b.id]) - Number(!!contentById[a.id])
    if (content) return content
    const progress = (Number(b.progress) || 0) - (Number(a.progress) || 0)
    if (progress) return progress
    return String(a.createdAt || '').localeCompare(String(b.createdAt || ''))
  })[0] || null
}

// Older or interrupted imports can have a library record but no stored PDF
// source. Restore the original pages from the file already on the phone.
export async function repairDevicePdfSource(book) {
  if (!book?.deviceImportPath || String(book.format).toLowerCase() !== 'pdf'
    || !isNativeCapacitorPlatform()) return false
  const data = await readDeviceFileBase64(book.deviceImportPath)
  const file = base64ToFile(data, book.deviceImportPath.split('/').pop(), 'pdf')
  await useBookStorage().savePdfSource(book.id, await file.arrayBuffer())
  return true
}

// The cover built into a device-imported EPUB, read from the file still on the
// phone. Returns a data: URL or null.
export async function recoverDeviceEpubCover(book) {
  if (!book?.deviceImportPath || String(book.format).toLowerCase() !== 'epub'
    || !isNativeCapacitorPlatform()) return null
  try {
    const data = await readDeviceFileBase64(book.deviceImportPath)
    const file = base64ToFile(data, book.deviceImportPath.split('/').pop(), 'epub')
    const { extractEpubCover } = await import('~/composables/useEpubExtractor.js')
    return await extractEpubCover(file)
  } catch {
    return null
  }
}

// Recover a device-imported EPUB whose library record survived but whose
// extracted reading HTML was lost or could not be rendered.
export async function repairDeviceEpubContent(book) {
  if (!book?.deviceImportPath || String(book.format).toLowerCase() !== 'epub'
    || !isNativeCapacitorPlatform()) return null
  const data = await readDeviceFileBase64(book.deviceImportPath)
  const file = base64ToFile(data, book.deviceImportPath.split('/').pop(), 'epub')
  const { extractEpub } = await import('~/composables/useEpubExtractor.js')
  return extractEpub(file)
}
