// "Restore Original" in the cover sheet: the cover the book came with.
//
// Books imported from now on remember it as `originalCover` (the cover read
// from the file at import, stored the same way as any cover). Older books, and
// any whose remembered file is gone, fall back to reading the cover built into
// a device-imported EPUB that is still on the phone.
import { coverAssetName, isEmbeddedRasterCover, isLocalAssetCover, useCoverImageCache } from '~/composables/useCoverImageCache'
import { useDeviceAssets } from '~/composables/useDeviceAssets'

const isRealCover = (value) => typeof value === 'string' && !!value && !value.startsWith('data:image/svg')

// Whether the sheet should offer it at all. Cheap: no file reads.
export function canRestoreOriginalCover(book, currentCover) {
  if (!book) return false
  if (isRealCover(book.originalCover)) return book.originalCover !== currentCover
  return !!book.deviceImportPath && String(book.format || '').toLowerCase() === 'epub'
}

// The original cover as something a book's `cover` can hold, or null.
export async function resolveOriginalCover(book) {
  if (!book) return null
  const remembered = book.originalCover
  if (isRealCover(remembered)) {
    if (!isLocalAssetCover(remembered)) return remembered
    const name = coverAssetName(remembered)
    try {
      if (name && await useDeviceAssets().exists('covers', name)) return remembered
    } catch { /* fall through to the book file */ }
  }
  const { recoverDeviceEpubCover } = await import('~/composables/useDeviceLibrarySync')
  const recovered = await recoverDeviceEpubCover(book)
  if (!recovered) return null
  return isEmbeddedRasterCover(recovered)
    ? await useCoverImageCache().storeEmbeddedCover(recovered)
    : recovered
}

// The cover a newly imported book starts with is its original, when it is a
// real picture (not the generated title placeholder).
export function withOriginalCover(record) {
  if (!record || record.originalCover !== undefined) return record
  return isRealCover(record.cover) ? { ...record, originalCover: record.cover } : record
}
