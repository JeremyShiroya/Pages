// A book carried from one file to another (a PDF converted to EPUB) or from
// one Pages install to another (the record written into the EPUB).

// What a PDF's EPUB conversion inherits: every detail of the book, none of the
// file's own facts or its reading position (PDF pages don't map onto the EPUB).
const FILE_OWN_FIELDS = new Set([
  'id', 'createdAt', 'updatedAt', 'format', 'pages', 'progress', 'status',
  'deviceImport', 'deviceImportPath', 'sourceFileName', 'fileSize', 'fileCreatedAt',
  'documentType', 'documentTypeChosenByUser', 'documentTypeClassificationVersion', 'intelligence', 'reviewState',
  'cover', 'isHidden',
])
const FILE_OWN_PATTERN = /^(reading|last|pdf)[A-Z]|^lastRead/

export function carriedBookDetails(book) {
  const carried = {}
  for (const [key, value] of Object.entries(book || {})) {
    if (FILE_OWN_FIELDS.has(key) || FILE_OWN_PATTERN.test(key) || value === undefined) continue
    carried[key] = value
  }
  return carried
}

// Reading side: the Pages record an EPUB carries, cleaned so it can only add
// book details — never an id, a file path or a reading position.
export function pagesBookFromOpf(json) {
  try {
    const parsed = typeof json === 'string' ? JSON.parse(json) : json
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    return carriedBookDetails(parsed)
  } catch {
    return null
  }
}
