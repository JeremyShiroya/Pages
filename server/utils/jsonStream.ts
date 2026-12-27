// Reads JSON objects written back to back into a byte stream. A chunk can hold
// several of them, or end in the middle of one (or of a character).
export function createJsonObjectReader() {
  const decoder = new TextDecoder()
  let pending = ''
  let depth = 0
  let inString = false
  let escaped = false
  let start = -1
  let at = 0

  return (chunk: Uint8Array | string): any[] => {
    pending += typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true })
    const found: any[] = []
    for (; at < pending.length; at += 1) {
      const char = pending[at]
      if (inString) {
        if (escaped) escaped = false
        else if (char === '\\') escaped = true
        else if (char === '"') inString = false
      } else if (char === '"') {
        inString = depth > 0
      } else if (char === '{') {
        if (depth === 0) start = at
        depth += 1
      } else if (char === '}' && depth > 0) {
        depth -= 1
        if (depth === 0) {
          try { found.push(JSON.parse(pending.slice(start, at + 1))) } catch { /* not JSON after all */ }
          start = -1
        }
      }
    }
    // Keep only an object still being received.
    pending = start >= 0 ? pending.slice(start) : ''
    at = pending.length
    if (start >= 0) start = 0
    return found
  }
}
