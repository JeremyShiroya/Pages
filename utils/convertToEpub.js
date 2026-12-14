// "Delete PDF After Converting" (Settings → Convert to EPUB). On by default:
// the EPUB replaces the PDF. Read by the Convert page and by the prompt the
// book's More sheet shows before sending a PDF there.
export const CONVERT_DELETE_PDF_KEY = 'bookish:convert-delete-pdf'

export function readConvertDeletesPdf(storage = globalThis.localStorage) {
  try { return storage?.getItem(CONVERT_DELETE_PDF_KEY) !== '0' } catch { return true }
}

export function writeConvertDeletesPdf(value, storage = globalThis.localStorage) {
  try { storage?.setItem(CONVERT_DELETE_PDF_KEY, value ? '1' : '0') } catch {}
}
