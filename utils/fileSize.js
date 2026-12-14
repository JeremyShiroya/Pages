// A book's file size the way people say it: "700 KB", "2 MB", "2.4 MB".
export function formatBookSize(bytes) {
  const value = Number(bytes)
  if (!Number.isFinite(value) || value <= 0) return ''
  const KB = 1024
  const MB = KB * 1024
  const GB = MB * 1024
  const trim = (n) => String(Number(n.toFixed(n < 10 ? 1 : 0)))
  if (value < KB) return `${Math.round(value)} B`
  if (value < MB) return `${Math.max(1, Math.round(value / KB))} KB`
  if (value < GB) return `${trim(value / MB)} MB`
  return `${trim(value / GB)} GB`
}
