import { toRaw } from 'vue'
import { assetWebSrc, assetsAvailable, useDeviceAssets } from '~/composables/useDeviceAssets'

const DB_NAME = 'bookish-storage'
const STORE_NAME = 'book-content'
const PDF_SOURCE_STORE_NAME = 'book-pdf-source'
const DB_VERSION = 2

// Marker kept in IndexedDB when a book's PDF bytes live on the device
// filesystem instead of in IndexedDB (native app).
const DEVICE_FILE_MARKER = { __deviceFile: 'pdf' }
const pdfFileName = (bookId) => `${bookId}.pdf`
// A PDF's Reflow is a real EPUB converted from it (utils/pdfToEpub.js), kept
// beside the PDF so the conversion runs once. The version is in the name: a
// better converter makes old copies simply unused.
const reflowEpubName = (bookId, version) => `${bookId}.reflow-v${version}.epub`
const reflowEpubKey = (bookId) => `${bookId}::reflow-epub`
// Highest converter version whose reflow copies may exist on disk (cleanup).
const REFLOW_EPUB_VERSIONS = 4

// Convert whatever the caller passed as a PDF source into an ArrayBuffer,
// without pulling in pdf.js.
async function sourceToArrayBuffer(source) {
  if (!source) return null
  const raw = toRaw(source)
  if (raw instanceof ArrayBuffer) return raw.slice(0)
  if (ArrayBuffer.isView(raw)) return raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)
  if (typeof Blob !== 'undefined' && raw instanceof Blob) return raw.arrayBuffer()
  if (typeof raw === 'string' && !/^(https?:|capacitor:|file:|blob:)/i.test(raw)) {
    const base64 = raw.includes(',') ? raw.split(',')[1] : raw
    const binary = atob(base64)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
    return bytes.buffer
  }
  return null
}

function cloneForStorage(value) {
  if (value === null || value === undefined) return value
  const raw = toRaw(value)
  if (raw instanceof ArrayBuffer) return raw.slice(0)
  if (ArrayBuffer.isView(raw)) {
    return raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)
  }
  if (typeof Blob !== 'undefined' && raw instanceof Blob) return raw
  return JSON.parse(JSON.stringify(raw))
}

function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = (e) => {
      const db = e.target.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME)
      }
      if (!db.objectStoreNames.contains(PDF_SOURCE_STORE_NAME)) {
        db.createObjectStore(PDF_SOURCE_STORE_NAME)
      }
    }
    request.onsuccess = (e) => resolve(e.target.result)
    request.onerror = (e) => reject(e.target.error)
  })
}

function normalizeSourceForStorage(source) {
  return cloneForStorage(source)
}

function emptyStorageSummary(error = null) {
  return {
    available: !error,
    contentCount: 0,
    sourceCount: 0,
    totalBytes: 0,
    error,
  }
}

function estimateStoredBytes(value, seen = new WeakSet()) {
  if (value === null || value === undefined) return 0
  if (typeof value === 'string') return value.length * 2
  if (typeof value === 'number') return 8
  if (typeof value === 'boolean') return 4
  if (value instanceof ArrayBuffer) return value.byteLength
  if (ArrayBuffer.isView(value)) return value.byteLength
  if (typeof Blob !== 'undefined' && value instanceof Blob) return value.size
  if (typeof value !== 'object') return 0
  if (seen.has(value)) return 0

  seen.add(value)

  if (Array.isArray(value)) {
    return value.reduce((sum, item) => sum + estimateStoredBytes(item, seen), 0)
  }

  return Object.entries(value).reduce((sum, [key, item]) => {
    return sum + key.length * 2 + estimateStoredBytes(item, seen)
  }, 0)
}

function summarizeStore(db, storeName) {
  if (!db.objectStoreNames.contains(storeName)) {
    return Promise.resolve({ count: 0, bytes: 0 })
  }

  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly')
    const store = tx.objectStore(storeName)
    const cursorRequest = store.openCursor()
    let count = 0
    let bytes = 0

    cursorRequest.onsuccess = (event) => {
      const cursor = event.target.result
      if (!cursor) return
      count += 1
      bytes += estimateStoredBytes(cursor.value)
      cursor.continue()
    }

    tx.oncomplete = () => resolve({ count, bytes })
    tx.onerror = (event) => reject(event.target.error)
    tx.onabort = (event) => reject(event.target.error ?? new DOMException('Transaction aborted'))
  })
}

export const useBookStorage = () => {
  const deviceAssets = useDeviceAssets()

  const putPdfSourceRecord = async (bookId, value) => {
    const db = await openDB()
    return new Promise((resolve, reject) => {
      const tx = db.transaction(PDF_SOURCE_STORE_NAME, 'readwrite')
      const store = tx.objectStore(PDF_SOURCE_STORE_NAME)
      if (value === null) store.delete(bookId)
      else store.put(value, bookId)
      tx.oncomplete = () => resolve()
      tx.onerror = (e) => reject(e.target.error)
      tx.onabort = (e) => reject(e.target.error ?? new DOMException('Transaction aborted'))
    })
  }

  const savePdfSource = async (bookId, source) => {
    if (source === undefined) return

    // Native: keep the (large) PDF bytes on the filesystem, not in IndexedDB.
    // IndexedDB only holds a small marker so we know where to look.
    if (assetsAvailable()) {
      if (source === null) {
        await deviceAssets.remove('pdfs', pdfFileName(bookId))
        await putPdfSourceRecord(bookId, null)
        return
      }
      const buffer = await sourceToArrayBuffer(source)
      if (buffer) {
        const saved = await deviceAssets.saveArrayBuffer('pdfs', pdfFileName(bookId), buffer)
        if (saved) {
          await putPdfSourceRecord(bookId, { ...DEVICE_FILE_MARKER })
          return
        }
      }
      // Fell through (couldn't write file) — fall back to IndexedDB below.
    }

    await putPdfSourceRecord(bookId, source === null ? null : normalizeSourceForStorage(source))
  }

  const saveBookContent = async (bookId, {
    content,
    pages,
    tocTitles,
    source,
    tocItems,
    format,
    pdfTocChecked,
    pdfTextMapVersion,
    pdfManifest,
  }) => {
    if (source !== undefined) {
      await savePdfSource(bookId, source)
    }

    const db = await openDB()
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      const record = { content: cloneForStorage(content ?? null), pages: cloneForStorage(pages ?? 0) }
      if (tocTitles !== undefined) record.tocTitles = cloneForStorage(tocTitles ?? null)
      if (tocItems !== undefined) record.tocItems = cloneForStorage(tocItems ?? null)
      if (format !== undefined) record.format = cloneForStorage(format ?? null)
      if (pdfTocChecked !== undefined) record.pdfTocChecked = !!pdfTocChecked
      if (pdfTextMapVersion !== undefined) record.pdfTextMapVersion = Number(pdfTextMapVersion) || 0
      if (pdfManifest !== undefined) record.pdfManifest = cloneForStorage(pdfManifest ?? null)
      tx.objectStore(STORE_NAME).put(record, bookId)
      tx.oncomplete = () => resolve()
      tx.onerror = (e) => reject(e.target.error)
      tx.onabort = (e) => reject(e.target.error ?? new DOMException('Transaction aborted'))
    })
  }

  const getBookContent = async (bookId) => {
    const db = await openDB()
    const content = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const req = tx.objectStore(STORE_NAME).get(bookId)
      req.onsuccess = (e) => resolve(e.target.result ?? null)
      req.onerror = (e) => reject(e.target.error)
    })

    const source = await new Promise((resolve, reject) => {
      if (!db.objectStoreNames.contains(PDF_SOURCE_STORE_NAME)) {
        resolve(null)
        return
      }

      const tx = db.transaction(PDF_SOURCE_STORE_NAME, 'readonly')
      const req = tx.objectStore(PDF_SOURCE_STORE_NAME).get(bookId)
      req.onsuccess = (e) => resolve(e.target.result ?? null)
      req.onerror = (e) => reject(e.target.error)
    })

    let resolvedSource = source ?? content?.source ?? null

    // Native: resolve the PDF source to a streamable device-file URL.
    if (assetsAvailable()) {
      const name = pdfFileName(bookId)
      const isMarker = resolvedSource && typeof resolvedSource === 'object' && resolvedSource.__deviceFile
      if (isMarker || await deviceAssets.exists('pdfs', name)) {
        // Marker (or file already present) → hand pdf.js the on-disk URL.
        const uri = await deviceAssets.getUri('pdfs', name)
        resolvedSource = uri ? assetWebSrc(uri) : null
      } else if (resolvedSource && resolvedSource !== null) {
        // Legacy PDF still living in IndexedDB — migrate it to the filesystem
        // once, then serve it from disk from now on.
        const buffer = await sourceToArrayBuffer(resolvedSource)
        if (buffer) {
          const saved = await deviceAssets.saveArrayBuffer('pdfs', name, buffer)
          if (saved?.webSrc) {
            await putPdfSourceRecord(bookId, { ...DEVICE_FILE_MARKER })
            resolvedSource = saved.webSrc
          }
        }
      }
    }

    if (!content && (resolvedSource === null || resolvedSource === undefined)) return null

    const result = { ...(content ?? { content: null, pages: 0 }) }
    if (resolvedSource !== null && resolvedSource !== undefined) result.source = resolvedSource
    return result
  }

  // Classification only needs extracted text. Avoid resolving or migrating
  // large PDF source files while checking older library records.
  const getBookText = async (bookId) => {
    const db = await openDB()
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const req = tx.objectStore(STORE_NAME).get(bookId)
      req.onsuccess = (e) => resolve(e.target.result?.content || '')
      req.onerror = (e) => reject(e.target.error)
    })
  }

  // ── Reflow EPUB (a converted copy of a PDF) ────────────────────────────────
  const saveReflowEpub = async (bookId, version, bytes) => {
    if (assetsAvailable()) {
      const saved = await deviceAssets.saveArrayBuffer('pdfs', reflowEpubName(bookId, version), bytes)
      if (saved) return
    }
    await putPdfSourceRecord(reflowEpubKey(bookId), { version, bytes: cloneForStorage(bytes) })
  }

  const getReflowEpub = async (bookId, version) => {
    if (assetsAvailable()) {
      const name = reflowEpubName(bookId, version)
      if (await deviceAssets.exists('pdfs', name)) {
        // Streamed from disk: base64 through the bridge would double a 35 MB book.
        const uri = await deviceAssets.getUri('pdfs', name)
        try {
          const response = await fetch(assetWebSrc(uri))
          if (response.ok) return await response.arrayBuffer()
        } catch {}
        return await deviceAssets.readArrayBuffer('pdfs', name)
      }
    }
    const db = await openDB()
    const record = await new Promise((resolve, reject) => {
      const tx = db.transaction(PDF_SOURCE_STORE_NAME, 'readonly')
      const req = tx.objectStore(PDF_SOURCE_STORE_NAME).get(reflowEpubKey(bookId))
      req.onsuccess = (e) => resolve(e.target.result ?? null)
      req.onerror = (e) => reject(e.target.error)
    })
    return record?.version === version ? record.bytes : null
  }

  const deleteBookContent = async (bookId) => {
    // Remove the on-device PDF file (and its Reflow copies) too (native).
    if (assetsAvailable()) {
      await deviceAssets.remove('pdfs', pdfFileName(bookId))
      for (let version = 1; version <= REFLOW_EPUB_VERSIONS; version += 1) {
        await deviceAssets.remove('pdfs', reflowEpubName(bookId, version))
      }
    }
    try { await putPdfSourceRecord(reflowEpubKey(bookId), null) } catch {}
    const db = await openDB()
    return new Promise((resolve, reject) => {
      const stores = db.objectStoreNames.contains(PDF_SOURCE_STORE_NAME)
        ? [STORE_NAME, PDF_SOURCE_STORE_NAME]
        : [STORE_NAME]
      const tx = db.transaction(stores, 'readwrite')
      tx.objectStore(STORE_NAME).delete(bookId)
      if (stores.includes(PDF_SOURCE_STORE_NAME)) {
        tx.objectStore(PDF_SOURCE_STORE_NAME).delete(bookId)
      }
      tx.oncomplete = () => resolve()
      tx.onerror = (e) => reject(e.target.error)
      tx.onabort = (e) => reject(e.target.error ?? new DOMException('Transaction aborted'))
    })
  }

  // Size of the book's original file (the EPUB or PDF it was imported from),
  // for books saved before the size was recorded on the book itself.
  const getSourceSize = async (bookId) => {
    if (assetsAvailable()) {
      const onDisk = await deviceAssets.size('pdfs', pdfFileName(bookId))
      if (onDisk) return onDisk
    }
    const db = await openDB()
    if (!db.objectStoreNames.contains(PDF_SOURCE_STORE_NAME)) return null
    const record = await new Promise((resolve, reject) => {
      const tx = db.transaction(PDF_SOURCE_STORE_NAME, 'readonly')
      const req = tx.objectStore(PDF_SOURCE_STORE_NAME).get(bookId)
      req.onsuccess = (e) => resolve(e.target.result ?? null)
      req.onerror = (e) => reject(e.target.error)
    })
    if (!record || record.__deviceFile) return null
    if (record instanceof ArrayBuffer) return record.byteLength || null
    if (ArrayBuffer.isView(record)) return record.byteLength || null
    if (typeof Blob !== 'undefined' && record instanceof Blob) return record.size || null
    if (typeof record === 'string' && !/^(https?:|capacitor:|file:|blob:)/i.test(record)) {
      const base64 = record.includes(',') ? record.split(',')[1] : record
      return Math.floor(base64.replace(/=+$/, '').length * 3 / 4) || null
    }
    return null
  }

  const hasBookContent = async (bookId) => {
    const stored = await getBookContent(bookId)
    return stored !== null
  }

  const getStorageSummary = async () => {
    if (typeof indexedDB === 'undefined') {
      return emptyStorageSummary('IndexedDB is not available.')
    }

    try {
      const db = await openDB()
      const [content, source] = await Promise.all([
        summarizeStore(db, STORE_NAME),
        summarizeStore(db, PDF_SOURCE_STORE_NAME),
      ])

      return {
        available: true,
        contentCount: content.count,
        sourceCount: source.count,
        totalBytes: content.bytes + source.bytes,
        error: null,
      }
    } catch (error) {
      return emptyStorageSummary(error?.message || 'Could not inspect local storage.')
    }
  }

  return {
    saveReflowEpub,
    getReflowEpub,
    saveBookContent,
    getBookContent,
    getBookText,
    deleteBookContent,
    hasBookContent,
    getSourceSize,
    savePdfSource,
    getStorageSummary,
  }
}
