// PDF → EPUB.
//
// A PDF is a set of painted pages; an EPUB is a structured book. This rebuilds
// the book from what the page painting still tells us:
//
//   - REAL FONT NAMES (pdf.js resolves "ABCDEF+LiberationSerif-Italic"), which
//     is what separates emphasis, bold, code and math from body text;
//   - GEOMETRY — baselines, left/right edges and vertical gaps — which is what
//     separates paragraphs, block quotes, list items and definition terms;
//   - DRAWN SHAPES — tinted boxes are sidebars, small filled dots are bullets;
//   - EMBEDDED IMAGES at their native pixel size (not crops of a render), so a
//     figure in the EPUB is the very image the PDF was printed from;
//   - LINK ANNOTATIONS — external URLs become links, internal destinations
//     become cross-references and footnote markers;
//   - THE OUTLINE (bookmarks), which gives chapter boundaries and the heading
//     hierarchy outright when the document has one.
//
// The output vocabulary is HTMLBook — O'Reilly's open spec for books in HTML —
// so a PDF printed from an HTMLBook EPUB (calibre, O'Reilly) converts back to
// markup identical in rendering to the original: the same sections, the same
// heading levels, the same <aside>/<figure>/<blockquote>/<dl> structure and the
// same nav fragments, which is what makes the app split it into the same
// reading sections. Everything else gets the same well-formed structure.
//
// Three layers, so the logic is testable without pdf.js or a DOM:
//   readPdfForEpub   async — pdf.js document → plain page records (+ images)
//   structureBook    pure  — page records → sections of blocks
//   renderEpubFiles  pure  — sections → XHTML / OPF / nav / NCX strings
// packageEpub (JSZip) zips it. usePdfToEpub.js wires the browser pieces.

import { hasLigatureGaps, repairLigatures, repairLigaturesInHtml } from './ligatureRepair.js'

export const PDF_EPUB_VERSION = 2

// ─────────────────────────────────────────────────────────────────────────────
// Small helpers
// ─────────────────────────────────────────────────────────────────────────────

const round = (value, places = 1) => {
  const f = 10 ** places
  return Math.round(value * f) / f
}

const median = (values) => {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]
}

const percentile = (values, p) => {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * p)))]
}

// The value carrying the most weight — the body size is the size most CHARACTERS
// are set in, not the size most lines are set in.
function weightedMode(entries) {
  const counts = new Map()
  for (const [value, weight] of entries) counts.set(value, (counts.get(value) || 0) + weight)
  let best = 0
  let bestWeight = -1
  for (const [value, weight] of counts) {
    if (weight > bestWeight) { best = value; bestWeight = weight }
  }
  return best
}

// The smallest value (rounded to `step`) that at least `share` of the values
// sit at, counting neighbours one step either side — or null.
function smallestCommon(values, share, step) {
  if (!values.length) return null
  const counts = new Map()
  for (const value of values) {
    const key = Math.round(value / step) * step
    counts.set(key, (counts.get(key) || 0) + 1)
  }
  const keys = [...counts.keys()].sort((a, b) => a - b)
  const need = Math.max(2, values.length * share)
  for (const key of keys) {
    const near = counts.get(key) + (counts.get(key - step) || 0) + (counts.get(key + step) || 0)
    if (near >= need) {
      // The best-populated of the key and its upper neighbour (a cluster's
      // edge is a stray value off its centre).
      return (counts.get(key + step) || 0) > counts.get(key) ? key + step : key
    }
  }
  return null
}

export const escapeXml = (value) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')

// Characters XML 1.0 forbids would make the whole chapter unparsable.
const cleanText = (value) => String(value ?? '')
  // eslint-disable-next-line no-control-regex
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, '')
  .replace(/­/g, '')

const normalizeKey = (value) => String(value || '')
  .normalize('NFKC')
  .toLowerCase()
  .replace(/[’‘`]/g, "'")
  .replace(/[“”]/g, '"')
  .replace(/[‐-―]/g, '-')
  .replace(/[^\p{L}\p{N}]+/gu, ' ')
  .trim()

export function slugify(value, fallback = 'id') {
  const slug = normalizeKey(value).replace(/\s+/g, '_').slice(0, 40)
  return /^[a-z_]/.test(slug) ? slug : `${fallback}_${slug || '0'}`
}

const LETTERS = /\p{L}/u
const isAllCaps = (text) => {
  const letters = String(text).match(/\p{L}/gu) || []
  return letters.length >= 4 && !/\p{Ll}/u.test(text) && /\p{Lu}/u.test(text)
}

const SMALL_WORDS = new Set('a an and as at but by for from in into nor of on onto or over per the to via vs with'.split(' '))

// Headings set in capitals by a stylesheet (text-transform: uppercase) were
// written in title case; the printed capitals are styling, not the text.
export function titleCase(text) {
  let first = true
  return String(text).toLowerCase().replace(/[\p{L}\p{N}][\p{L}\p{N}'’]*/gu, (word) => {
    const keepSmall = !first && SMALL_WORDS.has(word)
    first = false
    return keepSmall ? word : word[0].toUpperCase() + word.slice(1)
  })
}

// ─────────────────────────────────────────────────────────────────────────────
// Fonts
// ─────────────────────────────────────────────────────────────────────────────

export function classifyFont(rawName = '') {
  const name = String(rawName || '').replace(/^[A-Z]{6}\+/, '')
  const family = name.replace(/[-,_ ]?(bold|italic|oblique|regular|roman|medium|light|black|heavy|semibold|demibold|book|it|bd|bi)+$/gi, '') || name
  return {
    name,
    family,
    bold: /bold|black|heavy|semibold|demi/i.test(name),
    italic: /italic|oblique|[-,]it$/i.test(name),
    mono: /mono|courier|consol|menlo|inconsolata|code/i.test(name),
    math: /mathjax|^cm(mi|sy|ex)\d|stix.*math|cambria.?math|latinmodern.?math/i.test(name),
    sans: /sans(?!.*serif)|arial|helvetica|verdana|tahoma|segoe|roboto|gothic|grotesk|futura|gill/i.test(name),
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Reading a page (pdf.js)
// ─────────────────────────────────────────────────────────────────────────────

const mul = (a, b) => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
]

const applyPoint = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]

// A box in PDF user space, mapped through `m` (CTM) and then the page's
// viewport transform, as { left, top, right, bottom } with y growing DOWN.
function boxThrough(view, m, x0, y0, x1, y1) {
  const points = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]
    .map(([x, y]) => applyPoint(m, x, y))
    .map(([x, y]) => applyPoint(view, x, y))
  const xs = points.map((p) => p[0])
  const ys = points.map((p) => p[1])
  return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) }
}

const IDENTITY = [1, 0, 0, 1, 0, 0]

// Walk the operator list keeping the transform and fill colour, collecting
// image placements and filled/stroked shapes.
export function scanOperators(operatorList, OPS, view) {
  const images = []
  const shapes = []
  let ctm = IDENTITY
  let fill = '#000000'
  let stroke = '#000000'
  const stack = []

  const imageOps = new Set([OPS.paintImageXObject, OPS.paintImageXObjectRepeat, OPS.paintInlineImageXObject].filter((v) => v !== undefined))
  const fillOps = new Set([OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke])
  const strokeOps = new Set([OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke])

  const fnArray = operatorList.fnArray
  const argsArray = operatorList.argsArray
  for (let i = 0; i < fnArray.length; i += 1) {
    const fn = fnArray[i]
    const args = argsArray[i]
    if (fn === OPS.save) stack.push([ctm, fill, stroke])
    else if (fn === OPS.restore) [ctm, fill, stroke] = stack.pop() || [IDENTITY, '#000000', '#000000']
    else if (fn === OPS.transform) ctm = mul(ctm, args)
    else if (fn === OPS.paintFormXObjectBegin) {
      stack.push([ctm, fill, stroke])
      if (Array.isArray(args?.[0]) || ArrayBuffer.isView(args?.[0])) ctm = mul(ctm, Array.from(args[0]))
    } else if (fn === OPS.paintFormXObjectEnd) [ctm, fill, stroke] = stack.pop() || [IDENTITY, '#000000', '#000000']
    else if (fn === OPS.setFillRGBColor) fill = typeof args?.[0] === 'string' ? args[0] : fill
    else if (fn === OPS.setStrokeRGBColor) stroke = typeof args?.[0] === 'string' ? args[0] : stroke
    else if (fn === OPS.setFillGray) fill = grayHex(args?.[0])
    else if (fn === OPS.setStrokeGray) stroke = grayHex(args?.[0])
    else if (imageOps.has(fn)) {
      const id = fn === OPS.paintInlineImageXObject ? null : args?.[0]
      const box = boxThrough(view, ctm, 0, 0, 1, 1)
      images.push({ id, inline: fn === OPS.paintInlineImageXObject ? args?.[0] : null, pixelWidth: Number(args?.[1]) || 0, pixelHeight: Number(args?.[2]) || 0, ...box })
    } else if (fn === OPS.constructPath) {
      // pdf.js 5: [drawOp, [pathData], minMax]; older: [ops[], coords[], minMax]
      const drawOp = typeof args?.[0] === 'number' ? args[0] : null
      const minMax = args?.[2]
      if (!minMax || minMax.length < 4) continue
      const [x0, y0, x1, y1] = Array.from(minMax)
      if (![x0, y0, x1, y1].every(Number.isFinite)) continue
      const box = boxThrough(view, ctm, x0, y0, x1, y1)
      const filled = drawOp === null ? false : fillOps.has(drawOp)
      const stroked = drawOp === null ? false : strokeOps.has(drawOp)
      if (!filled && !stroked) continue
      shapes.push({ ...box, filled, stroked, fill: filled ? fill : null, stroke: stroked ? stroke : null })
    } else if (fn === OPS.rectangle) {
      // Older builds emit bare rectangles followed by a paint op.
      const [x, y, w, h] = args || []
      const box = boxThrough(view, ctm, x, y, x + w, y + h)
      const next = fnArray[i + 1]
      if (fillOps.has(next) || strokeOps.has(next)) {
        shapes.push({ ...box, filled: fillOps.has(next), stroked: strokeOps.has(next), fill: fillOps.has(next) ? fill : null, stroke: strokeOps.has(next) ? stroke : null })
      }
    }
  }
  return { images, shapes }
}

function grayHex(value) {
  const n = Math.round(Math.max(0, Math.min(1, Number(value) || 0)) * 255)
  const h = n.toString(16).padStart(2, '0')
  return `#${h}${h}${h}`
}

const isWhite = (hex) => /^#?(f[a-f0-9]){3}$/i.test(String(hex || '').replace(/^#/, '#')) && parseInt(String(hex).slice(1, 3), 16) > 0xfa

// ─────────────────────────────────────────────────────────────────────────────
// 2. Lines
// ─────────────────────────────────────────────────────────────────────────────

// Runs sharing a baseline are one line. A raised run (a footnote marker, a
// superscript) sits within ~0.6 of the smaller font size of the line it
// belongs to, which is what pulls it into that line rather than a line above.
export function buildLines(runs) {
  const sorted = runs
    .filter((run) => run.str.length)
    .sort((a, b) => (a.y - b.y) || (a.x - b.x))
  const lines = []
  for (const run of sorted) {
    let target = null
    for (let k = lines.length - 1; k >= Math.max(0, lines.length - 3); k -= 1) {
      const line = lines[k]
      const tolerance = Math.max(2, 0.62 * Math.min(line.maxSize, run.size || line.maxSize))
      if (Math.abs(line.anchorY - run.y) <= tolerance) { target = line; break }
    }
    if (!target) {
      target = { runs: [], anchorY: run.y, maxSize: run.size }
      lines.push(target)
    }
    target.runs.push(run)
    if (run.size > target.maxSize && run.str.trim()) {
      target.maxSize = run.size
      target.anchorY = run.y
    }
  }
  const finished = lines.map(finishLine).filter((line) => line.text.trim().length > 0)
  // A note marker raised higher than the tolerance above ("Court.⁷") came out
  // as a line of its own: it belongs to the line it sits just above the
  // baseline of, at that line's end or within it.
  const hosts = new Set()
  const out = []
  for (const line of finished) {
    const marker = line.text.length <= 6 && line.runs.length <= 3
      && finished.find((host) => host !== line && host.text.length > 6
        && host.size * 0.85 >= line.size
        && host.base - line.base > 0 && host.base - line.base <= host.size * 0.75
        && line.left >= host.left - 1 && line.left <= host.right + host.size * 1.5)
    if (marker) {
      marker.runs.push(...line.runs)
      hosts.add(marker)
      continue
    }
    out.push(line)
  }
  return out.map((line) => (hosts.has(line) ? finishLine({ runs: line.runs }) : line))
}

function finishLine(raw) {
  const runs = [...raw.runs].sort((a, b) => a.x - b.x)
  const visible = runs.filter((run) => run.str.trim())
  // Baseline and size: where most characters sit.
  const base = weightedMode(visible.map((run) => [round(run.y, 0), run.str.trim().length]))
  const size = weightedMode(visible.map((run) => [round(run.size, 1), run.str.trim().length]))
  for (const run of runs) {
    run.sup = run.str.trim().length > 0 && base - run.y > Math.max(1.2, 0.22 * run.size) && run.size <= size + 0.1
  }
  const body = visible.filter((run) => !run.sup)
  const ref = body.length ? body : visible
  const left = Math.min(...visible.map((run) => run.x))
  const right = Math.max(...visible.map((run) => run.x + run.w))
  const chars = (pred) => ref.filter(pred).reduce((sum, run) => sum + run.str.trim().length, 0)
  const total = chars(() => true) || 1
  const fontKey = weightedMode(ref.map((run) => [run.font.family, run.str.trim().length]))
  return {
    runs,
    base,
    size,
    left,
    right,
    top: base - size * 0.8,
    bottom: base + size * 0.25,
    centre: (left + right) / 2,
    text: joinRunText(runs),
    fontKey,
    bold: chars((run) => run.font.bold) / total > 0.9,
    italic: chars((run) => run.font.italic) / total > 0.9,
    sans: chars((run) => run.font.sans) / total > 0.9,
    mono: chars((run) => run.font.mono) / total > 0.9,
    math: chars((run) => run.font.math) / total > 0.6,
  }
}

// Producers that position each word emit no space characters, so a gap wider
// than a fraction of the font size is a space.
export function needsSpaceBetween(prev, run) {
  if (!prev) return false
  if (/\s$/.test(prev.str) || /^\s/.test(run.str)) return false
  const gap = run.x - (prev.x + prev.w)
  return gap > Math.max(0.8, Math.min(prev.size, run.size) * 0.15)
}

function joinRunText(runs) {
  let text = ''
  let prev = null
  for (const run of runs) {
    if (needsSpaceBetween(prev, run)) text += ' '
    text += run.str
    prev = run
  }
  return cleanText(text).replace(/\s+/g, ' ').trim()
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. Reading the whole document
// ─────────────────────────────────────────────────────────────────────────────

async function resolveDestination(pdf, dest, refCache) {
  try {
    let explicit = dest
    if (typeof dest === 'string') explicit = await pdf.getDestination(dest)
    if (!Array.isArray(explicit) || !explicit.length) return null
    const ref = explicit[0]
    let pageIndex
    if (typeof ref === 'number') pageIndex = ref
    else {
      const key = ref && typeof ref === 'object' ? `${ref.num}:${ref.gen}` : String(ref)
      if (!refCache.has(key)) refCache.set(key, await pdf.getPageIndex(ref))
      pageIndex = refCache.get(key)
    }
    const kind = explicit[1]?.name
    const x = kind === 'XYZ' ? Number(explicit[2]) : null
    const y = kind === 'XYZ' ? Number(explicit[3]) : (kind === 'FitH' || kind === 'FitBH') ? Number(explicit[2]) : null
    return { page: pageIndex + 1, x: Number.isFinite(x) ? x : null, userY: Number.isFinite(y) ? y : null }
  } catch {
    return null
  }
}

async function readOutline(pdf, refCache) {
  let outline = []
  try { outline = (await pdf.getOutline()) || [] } catch { outline = [] }
  const walk = async (items, depth) => {
    const out = []
    for (const item of items || []) {
      const target = item.dest ? await resolveDestination(pdf, item.dest, refCache) : null
      out.push({
        title: cleanText(item.title || '').replace(/\s+/g, ' ').trim(),
        depth,
        page: target?.page || null,
        userY: target?.userY ?? null,
        children: await walk(item.items, depth + 1),
      })
    }
    return out
  }
  return walk(outline, 0)
}

function getObject(objs, id) {
  return new Promise((resolve) => {
    try {
      if (objs.has?.(id)) { resolve(objs.get(id)); return }
      let done = false
      const timer = setTimeout(() => { if (!done) { done = true; resolve(null) } }, 4000)
      objs.get(id, (value) => { if (!done) { done = true; clearTimeout(timer); resolve(value) } })
    } catch {
      resolve(null)
    }
  })
}

// Too thin or too small to be content: rules, ornaments, the decorative band a
// stylesheet paints under a title page.
const isDecorativeImage = (box) => {
  const w = box.right - box.left
  const h = box.bottom - box.top
  if (w < 16 || h < 16) return true
  const aspect = Math.max(w / h, h / w)
  return aspect > 9 && Math.min(w, h) < 24
}

/**
 * Read every page into plain records.
 *
 * @param {object} pdf  an open pdf.js document
 * @param {object} options
 *   OPS            pdf.js OPS table
 *   encodeImage    async (imageObject) => { bytes, mime, width, height } | null
 *   renderRegion   async (page, box) => { bytes, mime, width, height } | null   (equations)
 *   onProgress     (done, total) => void
 *   signal         AbortSignal
 */
export async function readPdfForEpub(pdf, { OPS, encodeImage, renderRegion, onProgress, signal } = {}) {
  const refCache = new Map()
  const outline = await readOutline(pdf, refCache)
  let info = {}
  try { info = (await pdf.getMetadata())?.info || {} } catch {}

  const images = new Map() // key → { bytes, mime, width, height }
  const imageKeyByObj = new Map()
  const pages = []
  let imageCounter = 0

  for (let number = 1; number <= pdf.numPages; number += 1) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
    const page = await pdf.getPage(number)
    const viewport = page.getViewport({ scale: 1 })
    const view = Array.from(viewport.transform)
    const operatorList = await page.getOperatorList()
    const content = await page.getTextContent()
    let annotations = []
    try { annotations = await page.getAnnotations() } catch {}

    // Runs, with real font names (resolved into commonObjs by getOperatorList).
    const fontCache = new Map()
    const runs = []
    for (const item of content.items) {
      if (typeof item.str !== 'string' || !item.str.length) continue
      if (!fontCache.has(item.fontName)) {
        let name = ''
        try { name = page.commonObjs.has(item.fontName) ? page.commonObjs.get(item.fontName)?.name || '' : '' } catch {}
        fontCache.set(item.fontName, classifyFont(name || content.styles?.[item.fontName]?.fontFamily || ''))
      }
      const t = item.transform
      const [x, y] = applyPoint(view, t[4], t[5])
      const size = Math.hypot(t[2], t[3]) || Math.abs(t[3]) || 0
      if (size < 1) continue
      // Rotated or vertical text is labels on a drawing, not prose.
      if (Math.abs(t[1]) > Math.abs(t[0]) * 0.2) continue
      runs.push({ x, y, w: Number(item.width) || 0, size: round(size, 2), str: cleanText(item.str), font: fontCache.get(item.fontName) })
    }

    const { images: placements, shapes } = scanOperators(operatorList, OPS, view)

    // Display equations: lines set entirely in a math font are typeset
    // formulas. Their glyph soup cannot become text, so the region becomes a
    // picture of itself (the way a fixed-layout formula renders anyway).
    const lines = buildLines(runs)
    const equations = []
    const mathLines = lines.filter((line) => line.math)
    if (mathLines.length) {
      const groups = []
      for (const line of mathLines.sort((a, b) => a.top - b.top)) {
        const group = groups.at(-1)
        if (group && line.top - group.bottom < line.size * 1.2) {
          group.lines.push(line)
          group.bottom = Math.max(group.bottom, line.bottom)
        } else groups.push({ lines: [line], top: line.top, bottom: line.bottom })
      }
      for (const group of groups) {
        const left = Math.min(...group.lines.map((line) => line.left)) - 4
        const right = Math.max(...group.lines.map((line) => line.right)) + 4
        const top = Math.min(...group.lines.map((line) => line.top)) - 4
        const bottom = Math.max(...group.lines.map((line) => line.bottom)) + 4
        let picture = null
        if (renderRegion) {
          try { picture = await renderRegion(page, { left, top, right, bottom }) } catch {}
        }
        const key = `eq${String(++imageCounter).padStart(3, '0')}`
        if (picture) images.set(key, picture)
        equations.push({ key: picture ? key : null, left, top, right, bottom, text: group.lines.map((line) => line.text).join(' ') })
        for (const line of group.lines) line.consumed = true
      }
    }

    // Embedded images, at native resolution.
    const pageImages = []
    for (const placement of placements) {
      if (isDecorativeImage(placement)) continue
      let key = placement.id ? imageKeyByObj.get(placement.id) : null
      if (!key && encodeImage) {
        let object = placement.inline
        if (!object && placement.id) {
          const objs = String(placement.id).startsWith('g_') ? page.commonObjs : page.objs
          object = await getObject(objs, placement.id)
        }
        let encoded = null
        if (object) {
          try { encoded = await encodeImage(object) } catch {}
        }
        if (encoded) {
          key = `img${String(++imageCounter).padStart(3, '0')}`
          images.set(key, encoded)
          if (placement.id) imageKeyByObj.set(placement.id, key)
        }
      }
      pageImages.push({ key: key || null, left: placement.left, top: placement.top, right: placement.right, bottom: placement.bottom, pixelWidth: placement.pixelWidth, pixelHeight: placement.pixelHeight })
    }

    // Links.
    const links = []
    for (const annotation of annotations) {
      if (annotation.subtype !== 'Link' || !Array.isArray(annotation.rect)) continue
      const [x0, y0, x1, y1] = annotation.rect
      const box = boxThrough(view, IDENTITY, x0, y0, x1, y1)
      if (annotation.url || annotation.unsafeUrl) {
        links.push({ ...box, url: annotation.url || annotation.unsafeUrl })
      } else if (annotation.dest) {
        const target = await resolveDestination(pdf, annotation.dest, refCache)
        if (target) links.push({ ...box, dest: target })
      }
    }

    pages.push({
      number,
      width: viewport.width,
      height: viewport.height,
      view,
      lines: lines.filter((line) => !line.consumed),
      images: pageImages,
      equations,
      shapes,
      links,
    })

    try { page.cleanup() } catch {}
    onProgress?.(number, pdf.numPages)
    // Let the UI breathe between pages.
    await new Promise((resolve) => setTimeout(resolve, 0))
  }

  return {
    pages,
    outline,
    images,
    meta: {
      title: cleanText(info.Title || '').trim(),
      author: cleanText(info.Author || '').trim(),
      language: cleanText(info.Language || '').trim(),
    },
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. Document statistics
// ─────────────────────────────────────────────────────────────────────────────

function documentStats(pages) {
  const all = pages.flatMap((page) => page.lines)
  const bodySize = weightedMode(all.map((line) => [round(line.size, 1), line.text.length])) || 12
  const bodyLines = all.filter((line) => Math.abs(line.size - bodySize) < 0.6)
  const bodyFont = weightedMode(bodyLines.map((line) => [line.fontKey, line.text.length]))

  // Leading per size: the commonest baseline gap between consecutive lines of
  // that size on one page.
  const gapsBySize = new Map()
  for (const page of pages) {
    const sorted = [...page.lines].sort((a, b) => a.base - b.base)
    for (let i = 1; i < sorted.length; i += 1) {
      const a = sorted[i - 1]
      const b = sorted[i]
      if (Math.abs(a.size - b.size) > 0.3) continue
      const gap = b.base - a.base
      if (gap < a.size * 0.9 || gap > a.size * 2.2) continue
      const key = round(a.size, 1)
      if (!gapsBySize.has(key)) gapsBySize.set(key, [])
      gapsBySize.get(key).push(round(gap, 0))
    }
  }
  // The leading is the SMALLEST common gap: in a book of short paragraphs with
  // space between them, the gap between paragraphs can outnumber the gap
  // between a paragraph's own lines.
  const leadBySize = new Map()
  for (const [size, gaps] of gapsBySize) {
    leadBySize.set(size, smallestCommon(gaps, 0.15, 1) ?? weightedMode(gaps.map((gap) => [gap, 1])))
  }
  const lead = (size) => {
    const key = round(size, 1)
    if (leadBySize.has(key)) return leadBySize.get(key)
    return size * 1.25
  }

  return { bodySize, bodyFont, lead }
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. Furniture: running heads and page numbers
// ─────────────────────────────────────────────────────────────────────────────

function stripFurniture(pages) {
  const counts = new Map()
  for (const page of pages) {
    const band = page.height * 0.1
    for (const line of page.lines) {
      if (line.top > band && line.bottom < page.height - band) continue
      const key = `${normalizeKey(line.text.replace(/\d+/g, '#'))}@${Math.round(line.base / 4)}`
      counts.set(key, (counts.get(key) || 0) + 1)
    }
  }
  const threshold = Math.max(3, Math.ceil(pages.length * 0.25))
  for (const page of pages) {
    const band = page.height * 0.1
    page.lines = page.lines.filter((line) => {
      if (line.top > band && line.bottom < page.height - band) return true
      // Bare folios: digits or roman numerals — but a bold capital letter is an
      // index letter heading ("V"), not page v.
      const bare = line.text.trim()
      if (bare.length <= 4 && (/^\d+$/.test(bare) || /^[ivxlcdm]+$/.test(bare) || (/^[IVXLCDM]+$/.test(bare) && !line.bold))) return false
      const key = `${normalizeKey(line.text.replace(/\d+/g, '#'))}@${Math.round(line.base / 4)}`
      return (counts.get(key) || 0) < threshold
    })
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 6. Page items in reading order
// ─────────────────────────────────────────────────────────────────────────────

function boxesForPage(page) {
  const area = page.width * page.height
  return page.shapes.filter((shape) => {
    const w = shape.right - shape.left
    const h = shape.bottom - shape.top
    if (w < 120 || h < 26) return false
    if (w * h > area * 0.85) return false
    if (shape.filled && !isWhite(shape.fill)) return true
    return shape.stroked && !shape.filled
  }).map((shape) => ({ ...shape, pageHeight: page.height }))
}

const centreInside = (item, box, pad = 1) => {
  const cx = (item.left + item.right) / 2
  const cy = (item.top + item.bottom) / 2
  return cx >= box.left - pad && cx <= box.right + pad && cy >= box.top - pad && cy <= box.bottom + pad
}

// Tables: three or more thin rules stacked down the page that are all cut at
// the same column edges (a rule per cell). Bands between rules are rows; the
// edges are the columns.
export function detectTables(page) {
  const rules = page.shapes.filter((shape) => shape.filled && (shape.bottom - shape.top) <= 1.6 && (shape.right - shape.left) >= 20)
  const groups = []
  for (const rule of [...rules].sort((a, b) => a.top - b.top)) {
    const y = (rule.top + rule.bottom) / 2
    let group = groups.find((g) => Math.abs(g.y - y) <= 1.5)
    if (!group) { group = { y, segments: [] }; groups.push(group) }
    group.segments.push(rule)
  }
  groups.sort((a, b) => a.y - b.y)
  const edgesOf = (group) => {
    const edges = []
    for (const s of group.segments) {
      for (const x of [s.left, s.right]) if (!edges.some((e) => Math.abs(e - x) < 2.5)) edges.push(x)
    }
    return edges.sort((a, b) => a - b)
  }
  const sameEdges = (a, b) => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) < 2.5)
  const tables = []
  let run = []
  const flush = () => {
    if (run.length >= 3 && run[0].edges.length >= 3) {
      tables.push({
        left: run[0].edges[0],
        right: run[0].edges.at(-1),
        top: run[0].y,
        bottom: run.at(-1).y,
        columns: run[0].edges,
        rows: run.slice(1).map((group, i) => ({ top: run[i].y, bottom: group.y })),
      })
    }
    run = []
  }
  for (const group of groups) {
    group.edges = edgesOf(group)
    const last = run.at(-1)
    if (last && sameEdges(last.edges, group.edges) && group.y - last.y < 160) run.push(group)
    else { flush(); run = [group] }
  }
  flush()
  return tables
}

function pageItems(page) {
  const tables = detectTables(page)
  const inTable = (shape) => tables.some((table) => shape.left >= table.left - 3 && shape.right <= table.right + 3 && shape.top >= table.top - 3 && shape.bottom <= table.bottom + 3)
  const boxes = boxesForPage(page).filter((box) => !inTable(box))
  const bullets = page.shapes.filter((shape) => shape.filled && (shape.right - shape.left) < 9 && (shape.bottom - shape.top) < 9 && (shape.right - shape.left) > 1.5)

  const items = [
    ...page.lines.map((line) => { line.pageNumber = page.number; return { kind: 'line', page: page.number, line, top: line.top, bottom: line.bottom, left: line.left, right: line.right } }),
    ...page.images.map((image) => ({ kind: 'image', page: page.number, image, top: image.top, bottom: image.bottom, left: image.left, right: image.right })),
    ...page.equations.map((equation) => ({ kind: 'equation', page: page.number, equation, top: equation.top, bottom: equation.bottom, left: equation.left, right: equation.right })),
  ]

  // Lines inside a table become its cells; the table is one item.
  for (const table of tables) {
    const inside = items.filter((item) => item.kind === 'line'
      && item.line.centre >= table.left - 2 && item.line.centre <= table.right + 2
      && item.line.base > table.top - 1 && item.line.base < table.bottom + 1)
    if (!inside.length) continue
    for (const item of inside) items.splice(items.indexOf(item), 1)
    const rows = table.rows.map((band) => {
      const cells = table.columns.slice(0, -1).map(() => [])
      for (const item of inside) {
        const line = item.line
        if (line.base <= band.top || line.base > band.bottom) continue
        table.columns.slice(0, -1).forEach((edge, c) => {
          const next = table.columns[c + 1]
          const runs = line.runs.filter((run) => run.x >= edge - 2 && run.x < next - 2)
          if (runs.some((run) => run.str.trim())) cells[c].push({ ...line, runs, left: Math.min(...runs.map((run) => run.x)) })
        })
      }
      return cells
    }).filter((cells) => cells.some((cell) => cell.length))
    items.push({ kind: 'table', page: page.number, table: { ...table, rows }, top: table.top, bottom: table.bottom, left: table.left, right: table.right })
  }

  // The OUTERMOST tinted box an item sits in is its sidebar.
  for (const item of items) {
    let best = null
    for (const [index, box] of boxes.entries()) {
      if (!centreInside(item, box)) continue
      const area = (box.right - box.left) * (box.bottom - box.top)
      if (!best || area > best.area) best = { index, area, box }
    }
    if (best) {
      item.box = `${page.number}:${best.index}`
      item.boxRect = best.box
    }
  }

  // Bullets: a small filled dot just left of a line, on that line.
  for (const item of items) {
    if (item.kind !== 'line') continue
    const line = item.line
    const dot = bullets.find((shape) => {
      const cy = (shape.top + shape.bottom) / 2
      return shape.right <= line.left + 0.5 && line.left - shape.right < line.size * 2.4
        && cy >= line.base - line.size * 0.8 && cy <= line.base + line.size * 0.1
    })
    if (dot) line.bullet = { x: dot.left }
    // Text bullets.
    const first = line.runs.find((run) => run.str.trim())
    if (!line.bullet && first && /^[•●◦▪▫■□‣⁃∙·]\s*$/.test(first.str.trim())) {
      line.bullet = { x: first.x, textRun: first }
    } else if (!line.bullet && first && /^[•●◦▪■‣∙]\s+/.test(first.str)) {
      line.bullet = { x: first.x, prefix: true }
    }
  }

  items.sort((a, b) => (a.top - b.top) || (a.left - b.left))
  return items
}

// ─────────────────────────────────────────────────────────────────────────────
// 7. Sections
// ─────────────────────────────────────────────────────────────────────────────

const lastContentBottom = (page) => {
  const bottoms = [...page.lines.map((line) => line.bottom), ...page.images.map((image) => image.bottom), ...page.equations.map((eq) => eq.bottom)]
  return bottoms.length ? Math.max(...bottoms) : 0
}

const isCoverPage = (page) => (
  page.images.some((image) => (image.right - image.left) * (image.bottom - image.top) > page.width * page.height * 0.6)
  && page.lines.length <= 2
)

function sectionText(blocks) {
  let text = ''
  for (const block of blocks || []) {
    for (const line of block.lines || []) text += `${line.text} `
    if (block.blocks) text += sectionText(block.blocks)
    if (block.caption) for (const line of block.caption) text += `${line.text} `
    if (block.items) for (const item of block.items) for (const line of item.lines || []) text += `${line.text} `
  }
  return text
}

function sectionType(title) {
  const t = normalizeKey(title)
  if (/^(preface|foreword|introduction|prologue)\b/.test(t)) return 'preface'
  if (/^index$/.test(t)) return 'index'
  if (/^(appendix|glossary|bibliography|references|notes)\b/.test(t)) return 'appendix'
  if (/^(about the author|about the authors|colophon)\b/.test(t)) return 'colophon'
  if (/^(acknowledg|dedication|praise)/.test(t)) return 'dedication'
  if (/^(contents|table of contents)$/.test(t)) return 'toc'
  return 'chapter'
}

// Where each section begins. A top-level outline entry always starts one.
// Outside the outline's chapters (front matter, and back-matter entries with
// no sub-entries), a page that starts with a heading after a page that ended
// well short of its foot starts one too — a printed spine file always begins
// on a fresh page, and that short page is where the previous one ended.
function sectionStarts(pages, outline) {
  const starts = new Map() // page number → { title, entry }
  const startPage = (entry) => entry.headingPage || entry.page
  const top = outline.filter((entry) => entry.page).map((entry) => ({ ...entry, page: startPage(entry), source: entry }))
  for (const entry of top) {
    if (!starts.has(entry.page)) starts.set(entry.page, { title: entry.title, entry: entry.source })
  }
  const firstOutlinePage = top.length ? Math.min(...top.map((entry) => entry.page)) : Infinity
  const leafRanges = top.filter((entry) => !entry.children?.length).map((entry) => {
    const next = top.find((other) => other.page > entry.page)
    return [entry.page, next ? next.page - 1 : pages.length]
  })
  const splittable = (number) => number < firstOutlinePage || !top.length || leafRanges.some(([a, b]) => number > a && number <= b)

  for (let i = 0; i < pages.length; i += 1) {
    const page = pages[i]
    if (starts.has(page.number)) continue
    if (i === 0) { starts.set(page.number, { title: null }); continue }
    if (!splittable(page.number)) continue
    const previous = pages[i - 1]
    if (isCoverPage(previous) || isCoverPage(page)) { starts.set(page.number, { title: null }); continue }
    const endedShort = lastContentBottom(previous) < previous.height * 0.7
    if (endedShort && (top.length === 0 ? false : true)) starts.set(page.number, { title: null })
  }
  return starts
}

// ─────────────────────────────────────────────────────────────────────────────
// 8. Blocks
// ─────────────────────────────────────────────────────────────────────────────

const FIGURE_LABEL = /^((?:Figure|Fig\.|Table|Example|Chart|Plate|Exhibit|Diagram|Map)\s+[A-Z0-9][\w.-]*[.:]?)\s+/

function makeContext(lines, fallback) {
  const body = lines.filter((line) => Math.abs(line.size - fallback.bodySize) < 0.6 && !line.bullet)
  const source = body.length >= (fallback.minLines || 3) ? body : (fallback.minLines ? [] : lines)
  if (!source.length) return { ...fallback }
  // The margin is the LEFTMOST edge a good share of lines start at: on a page
  // of short dialogue, more lines can start at the paragraph indent.
  let left = smallestCommon(source.map((line) => line.left), 0.15, 1)
    ?? weightedMode(source.map((line) => [round(line.left, 0), line.text.length]))
  // Ragged-right text: the margin is where the LONGEST lines stop.
  let right = percentile(source.map((line) => line.right), 0.98)
  // A page that is mostly indented text (a page of quotes) still has its
  // margin where the document's is, when any line on it starts there.
  if (fallback.left && left > fallback.left + 1.5 && lines.some((line) => Math.abs(line.left - fallback.left) < 1.5)) {
    left = fallback.left
    // …and so its right margin is the document's too.
    if (fallback.right) right = Math.max(right, fallback.right)
  }
  // Justified text: most lines end exactly at the margin, so a line that
  // doesn't is a paragraph's last.
  const atRight = source.filter((line) => Math.abs(line.right - right) < 1.5).length
  const justified = source.length >= 8 ? atRight >= source.length * 0.45 : !!fallback.justified
  // Right edges at least three lines end at: the margin, and the right side of
  // any block indented on both sides.
  const edgeCounts = new Map()
  for (const line of source) {
    const key = Math.round(line.right)
    edgeCounts.set(key, (edgeCounts.get(key) || 0) + 1)
  }
  const rightEdges = [...edgeCounts].filter(([key, count]) => count + (edgeCounts.get(key - 1) || 0) + (edgeCounts.get(key + 1) || 0) >= Math.max(3, source.length * 0.1)).map(([key]) => key)
  // This page's own leading: a page can be set looser than the rest (a
  // stretched page, a looser chapter).
  const sorted = [...source].sort((a, b) => a.base - b.base)
  const gaps = []
  for (let i = 1; i < sorted.length; i += 1) {
    const gap = sorted[i].base - sorted[i - 1].base
    if (gap >= sorted[i].size * 0.9 && gap <= sorted[i].size * 2.2) gaps.push(gap)
  }
  const lead = source.length >= 8 ? smallestCommon(gaps, 0.3, 1) : null
  return { ...fallback, left, right, justified, rightEdges: rightEdges.length ? rightEdges : [right], lead }
}

// The book's first-line paragraph indent (0 for block paragraphs): the one
// small offset from the margin that a good share of body lines start at.
// Novels indent every paragraph's first line; a book of block paragraphs has
// only the odd quote indented.
function paragraphIndent(pages, pageContext, stats) {
  const counts = new Map()
  // Per indent: how often the line after it (when there is one, same page)
  // goes back to the margin — what a first-line indent does, and the lines of
  // a block indented on both sides don't.
  const followed = new Map()
  let body = 0
  for (const page of pages) {
    const ctx = pageContext.get(page.number)
    const sorted = page.lines.filter((line) => Math.abs(line.size - stats.bodySize) < 0.6 && !line.bullet).sort((a, b) => a.base - b.base)
    for (const [i, line] of sorted.entries()) {
      body += 1
      const offset = line.left - ctx.left
      if (offset < line.size * 0.4 || offset > line.size * 4) continue
      const key = Math.round(offset * 2) / 2
      counts.set(key, (counts.get(key) || 0) + 1)
      const next = sorted[i + 1]
      if (next && next.base - line.base < line.size * 2.2) {
        const entry = followed.get(key) || { total: 0, margin: 0 }
        entry.total += 1
        if (Math.abs(next.left - ctx.left) < 1.5) entry.margin += 1
        followed.set(key, entry)
      }
    }
  }
  const near = (map, key, pick) => [key - 0.5, key, key + 0.5].reduce((sum, k) => sum + (map.has(k) ? pick(map.get(k)) : 0), 0)
  // Neighbouring half-points are the same indent measured a hair apart. Some
  // books use more than one (a stylesheet's indent in ems under different
  // paragraph classes), so every well-used one counts.
  const clusters = [...counts.keys()].map((key) => {
    const total = near(followed, key, (e) => e.total)
    return { key, near: near(counts, key, (c) => c), margin: total ? near(followed, key, (e) => e.margin) / total : 1 }
  }).filter((c) => c.margin >= 0.3).sort((a, b) => b.near - a.near)
  if (!clusters.length || clusters[0].near < 20 || clusters[0].near < body * 0.08) return []
  const picked = []
  for (const cluster of clusters) {
    if (cluster.near < Math.max(20, body * 0.03)) break
    if (picked.some((key) => Math.abs(key - cluster.key) < 1.5)) continue
    picked.push(cluster.key)
  }
  return picked
}

function headingStyleOf(line) {
  return `${round(line.size, 0)}|${line.fontKey}|${line.bold ? 'b' : ''}${line.italic ? 'i' : ''}`
}

/**
 * Turn the page records into sections of blocks.
 */
export function structureBook(doc) {
  const pages = doc.pages
  stripFurniture(pages)
  const stats = documentStats(pages)
  const outline = doc.outline || []
  const flatOutline = []
  const walk = (entries) => { for (const entry of entries) { flatOutline.push(entry); walk(entry.children) } }
  walk(outline)

  // The heading typefaces: whatever the outline's own headings are set in.
  const pageByNumber = new Map(pages.map((page) => [page.number, page]))
  const itemsByPage = new Map(pages.map((page) => [page.number, pageItems(page)]))

  // Match outline entries to the lines that print them.
  const headingFonts = new Set()
  const outlineHeadings = new Map() // line → { entry }
  for (const entry of flatOutline) {
    if (!entry.page || !entry.title) continue
    const page = pageByNumber.get(entry.page)
    const wanted = normalizeKey(entry.title.replace(/^(\d+|[ivxlc]+|[a-z])[.)]\s+/i, ''))
    if (!wanted || !page) continue
    const destTop = entry.userY !== null ? applyPoint(page.view, 0, entry.userY)[1] : null
    // A section that starts on a fresh page is bookmarked at the foot of the
    // page before (where its content "began" before the page break pushed it
    // on), so its heading can be on the next page.
    const nextPage = pageByNumber.get(entry.page + 1)
    const candidates = [
      ...(itemsByPage.get(entry.page) || []),
      ...(nextPage ? itemsByPage.get(nextPage.number) : []),
    ].filter((item) => item.kind === 'line' && !outlineHeadings.has(item.line))
    // Every line (or run of up to three same-style lines) printing the title;
    // the one nearest the bookmark's destination wins — body text quoting a
    // heading ("see Who This Book Is For") must not steal it.
    const matches = []
    for (let i = 0; i < candidates.length; i += 1) {
      let text = ''
      for (let span = 0; span < 3 && i + span < candidates.length; span += 1) {
        const line = candidates[i + span].line
        // A heading's lines share a style — except a display pair ("CHAPTER
        // ONE" over "ORKA"), both set larger than the text.
        const display = (l) => l.size >= stats.bodySize * 1.12
        if (span > 0 && headingStyleOf(line) !== headingStyleOf(candidates[i].line) && !(display(line) && display(candidates[i].line))) break
        if (span > 0 && line.top - candidates[i + span - 1].line.bottom > line.size * 2.5) break
        text = text ? `${text} ${line.text}` : line.text
        const key = normalizeKey(text)
        if (key === wanted || key.endsWith(` ${wanted}`) || (key.endsWith(wanted) && key.length - wanted.length < 16)) {
          const first = candidates[i].line
          const onNext = first.pageNumber !== entry.page
          const distance = destTop === null
            ? i + (onNext ? 1000 : 0)
            : onNext ? (page.height - destTop) + first.top + 40 : Math.abs(first.top - destTop)
          // A line set larger than body text is far likelier to be the heading.
          const bias = first.size > stats.bodySize * 1.05 || first.bold ? 0 : 200
          matches.push({ i, span, score: distance + bias })
          break
        }
      }
    }
    matches.sort((a, b) => a.score - b.score)
    const best = matches[0]
    if (best) {
      for (let k = 0; k <= best.span; k += 1) outlineHeadings.set(candidates[best.i + k].line, { entry, first: k === 0, span: best.span })
      headingFonts.add(candidates[best.i].line.fontKey)
      entry.headingPage = candidates[best.i].line.pageNumber
    }
  }
  const hasOutline = flatOutline.length > 0

  // Heading tiers for documents (or parts) the outline does not cover.
  const headingSizes = [...new Set(pages.flatMap((page) => page.lines)
    .filter((line) => line.size >= stats.bodySize * 1.12 && line.text.length < 120)
    .map((line) => round(line.size, 0)))].sort((a, b) => b - a)

  const isHeadingCandidate = (line, ctx) => {
    if (outlineHeadings.has(line)) return true
    if (line.math || line.bullet) return false
    const text = line.text.trim()
    // A bare chapter number set in display type ("1", "XII") is a heading.
    if (/^(\d{1,3}|[IVXLC]{1,7})$/.test(text) && line.size >= stats.bodySize * 1.4) return true
    if (!LETTERS.test(text) || text.length > 110) return false
    if (/[.,;:]$/.test(text) && !/\.\.\.$/.test(text)) return false
    if (hasOutline) {
      // With an outline, everything else that is a heading is set in the
      // outline headings' typeface.
      // …and display type well above the text size is a heading in any face.
      return (headingFonts.has(line.fontKey) && (line.bold || line.size >= stats.bodySize * 1.12)) || (line.size >= stats.bodySize * 1.4 && text.length < 80)
    }
    if (line.size >= stats.bodySize * 1.12) return true
    return line.bold && line.fontKey !== stats.bodyFont && text.length < 70 && ctx !== null
  }

  const starts = sectionStarts(pages, outline)
  const sections = []
  let current = null
  for (const page of pages) {
    if (starts.has(page.number) || !current) {
      const start = starts.get(page.number) || { title: null }
      current = { title: start.title, entry: start.entry || null, firstPage: page.number, items: [], cover: false }
      sections.push(current)
    }
    if (isCoverPage(page) && !current.items.length) current.cover = true
    current.items.push(...itemsByPage.get(page.number))
  }

  const docContext = makeContext(pages.flatMap((page) => page.lines), { bodySize: stats.bodySize, left: 0, right: pages[0]?.width || 600 })
  // A page's own margins when it has enough prose to measure them; otherwise
  // the document's (a page holding only an epigraph must not measure the
  // epigraph's indent as its margin).
  const pageContext = new Map(pages.map((page) => [page.number, makeContext(
    itemsByPage.get(page.number).filter((item) => item.kind === 'line' && !item.box).map((item) => item.line),
    { ...docContext, minLines: 8 },
  )]))

  stats.paraIndents = paragraphIndent(pages, pageContext, stats)
  stats.paraIndent = stats.paraIndents[0] || 0

  const env = { stats, outlineHeadings, isHeadingCandidate, headingSizes, hasOutline, pageContext, docContext }

  for (const section of sections) {
    section.index = /^index$/i.test(normalizeKey(section.title || ''))
    section.blocks = section.cover
      ? coverBlocks(section.items)
      : buildBlocks(section.items, env, { index: section.index })
    // A section the outline does not name is titled by its first heading.
    if (!section.title) {
      const heading = section.blocks.find((block) => block.type === 'heading')
      section.title = heading ? inlineText(heading.lines) : null
    }
    section.type = section.cover ? 'cover' : sectionType(section.title || '')
    delete section.items
  }
  // Unlisted pages ahead of the first outlined section are front matter: the
  // copyright page (it carries the ISBN / ©) or the title page.
  const firstOutlined = sections.findIndex((section) => section.entry)
  sections.forEach((section, i) => {
    if (section.entry || section.cover || section.type !== 'chapter' || (firstOutlined >= 0 && i > firstOutlined)) return
    const text = sectionText(section.blocks)
    section.type = /\bISBN\b|©|copyright|all rights reserved/i.test(text) ? 'copyright-page' : 'titlepage'
  })

  return { sections: sections.filter((section) => section.blocks.length), stats }
}

function coverBlocks(items) {
  const image = items.find((item) => item.kind === 'image' && item.image.key)
  return image ? [{ type: 'figure', cover: true, image: image.image, page: image.page, top: image.top }] : []
}

const inlineText = (lines) => lines.map((line) => line.text).join(' ').replace(/\s+/g, ' ').trim()

function buildBlocks(items, env, { index = false } = {}) {
  // Split into sidebar runs and main-flow runs. A sidebar continues across a
  // page break when nothing else comes between its two halves.
  const groups = []
  for (const item of items) {
    const last = groups.at(-1)
    const asideKey = item.box || null
    if (last && last.aside === !!asideKey) {
      const lastItem = last.items.at(-1)
      // Across pages only when the first half's box runs to the foot of its
      // page — two sidebars on facing pages are two sidebars.
      const runsOn = (box) => !box?.pageHeight || box.bottom > box.pageHeight * 0.9
      // …and the new half doesn't open with a title of its own.
      const opensTitled = item.kind === 'line' && item.line.bold && item.line.fontKey !== env.stats.bodyFont
      const sameBox = !asideKey || lastItem.box === asideKey || (lastItem.page !== item.page && runsOn(lastItem.box) && !opensTitled)
      if (sameBox) { last.items.push(item); continue }
    }
    groups.push({ aside: !!asideKey, items: [item] })
  }

  const blocks = []
  for (const group of groups) {
    if (group.aside) {
      const lines = group.items.filter((item) => item.kind === 'line').map((item) => item.line)
      const ctx = makeContext(lines, { bodySize: env.stats.bodySize, left: 0, right: 0 })
      blocks.push({ type: 'aside', blocks: flowBlocks(group.items, env, () => ctx, { aside: true }), page: group.items[0].page, top: group.items[0].top })
    } else {
      blocks.push(...flowBlocks(group.items, env, (page) => env.pageContext.get(page) || env.docContext, { index }))
    }
  }
  return blocks
}

// The core state machine: lines into paragraphs, headings, lists, block
// quotes, definition lists, figures, footnotes.
function flowBlocks(items, env, contextFor, { aside = false, index = false } = {}) {
  const { stats } = env
  const out = []
  let para = null // { lines, left, firstLeft }
  let list = null // { type: 'list', items: [{ lines, textLeft, level }] }
  let dl = null // { type: 'dl', entries: [{ term: lines, desc: [para] }] }
  let dd = null // current entry's description { textLeft, paras, para }
  const consumed = new Set()

  // Prose set in a block indented on both sides (a parable, a letter) keeps
  // its own first-line indents: its paragraphs are paragraphs, not quotes.
  let regionLeft = null
  const inRegion = (block, ctx) => {
    const lines = block.lines
    if (!stats.paraIndent || !lines) return block
    const near = (a, b) => Math.abs(a - b) < 1.5
    if (block.type === 'quote' || block.type === 'p') {
      if (lines.length >= 2 && isParaIndent(lines[0].left - lines[1].left, stats) && lines[1].left > ctx.left + 2) {
        regionLeft = lines[1].left
        return { ...block, type: 'p' }
      }
      if (block.type === 'quote' && regionLeft !== null
        && (isParaIndent(lines[0].left - regionLeft, stats) || (lines.length > 1 && near(lines[1].left, regionLeft)))) {
        return { ...block, type: 'p' }
      }
    }
    if (block.type === 'p' && Math.min(...lines.map((line) => line.left)) < ctx.left + 2) regionLeft = null
    return block
  }
  const flushPara = () => {
    if (!para) return
    if (dd) {
      dd.paras.push(para.lines)
    } else {
      const ctx = contextFor(para.lines[0].pageNumber ?? para.page)
      out.push(inRegion(classifyParagraph(para, ctx, stats, { index }), ctx))
    }
    para = null
  }
  const closeList = () => { flushPara(); if (list) out.push(list); list = null }
  const closeDl = () => { flushPara(); dd = null; if (dl) out.push(dl); dl = null }
  const closeAll = () => { flushPara(); closeList(); closeDl() }

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i]
    if (consumed.has(item)) continue

    if (item.kind === 'image') {
      closeAll()
      if (!item.image.key) continue
      // Caption: smaller or italic lines directly beneath.
      const caption = []
      let cursor = item.bottom
      for (let k = i + 1; k < items.length && caption.length < 6; k += 1) {
        const next = items[k]
        if (next.kind !== 'line') break
        // An image that ends its page can have its caption pushed to the top
        // of the next one.
        const fromPage = caption.length ? caption[caption.length - 1].pageNumber : item.page
        const pageBreak = next.page !== fromPage
        if (pageBreak && !(k === i + 1 && next.page === item.page + 1 && caption.length === 0)) break
        const line = next.line
        const gap = pageBreak ? 0 : line.top - cursor
        const small = line.size < stats.bodySize * 0.92
        const startsLabel = FIGURE_LABEL.test(line.text)
        if (caption.length === 0 ? (gap > stats.bodySize * 2.6 || !((small && line.italic) || startsLabel)) : (gap > line.size * 1.2 || Math.abs(line.size - caption[0].size) > 0.3)) break
        caption.push(line)
        consumed.add(next)
        cursor = line.bottom
      }
      out.push({ type: 'figure', image: item.image, caption, page: item.page, top: item.top })
      continue
    }

    if (item.kind === 'table') {
      closeAll()
      // The "Table 2-1. …" line printed just above is its caption.
      const previous = out.at(-1)
      let caption = []
      if (previous && (previous.type === 'p' || previous.type === 'quote') && previous.page === item.page
        && /^Table\s/i.test(inlineText(previous.lines)) && item.top - previous.lines.at(-1).bottom < stats.bodySize * 3) {
        out.pop()
        caption = previous.lines
      }
      // A table continued from the previous page joins it.
      const last = out.at(-1)
      if (last?.type === 'table' && last.page === item.page - 1 && last.table.columns.length === item.table.columns.length && !caption.length) {
        const rows = item.table.rows
        const header = last.table.rows[0]
        const repeatsHeader = rows.length && header && inlineText(rows[0].flat()) === inlineText(header.flat())
        last.table.rows.push(...(repeatsHeader ? rows.slice(1) : rows))
        continue
      }
      out.push({ type: 'table', table: item.table, caption, page: item.page, top: caption[0]?.top ?? item.top })
      continue
    }

    if (item.kind === 'equation') {
      closeAll()
      out.push({ type: 'equation', equation: item.equation, page: item.page, top: item.top })
      continue
    }

    const line = item.line
    line.pageNumber = item.page
    const ctx = contextFor(item.page)
    const lead = stats.lead(line.size)

    // ── Headings (a full-measure lead-in line that the text runs on from is
    // the start of a paragraph, not a heading)
    const nextLine = items[i + 1]?.kind === 'line' && items[i + 1].page === item.page ? items[i + 1].line : null
    const leadInLine = !env.outlineHeadings.has(line) && nextLine && isLeadIn(line, nextLine, ctx, stats)
    if (!leadInLine && env.isHeadingCandidate(line, ctx)) {
      closeAll()
      const headingLines = [line]
      const outlined = env.outlineHeadings.get(line)
      let k = i + 1
      while (k < items.length && items[k].kind === 'line' && items[k].page === item.page) {
        const next = items[k].line
        const sameOutline = outlined && env.outlineHeadings.get(next)?.entry === outlined.entry
        const sameStyle = !outlined && !env.outlineHeadings.has(next) && headingStyleOf(next) === headingStyleOf(line)
          && next.base - headingLines.at(-1).base <= next.size * 1.6
        if (!sameOutline && !sameStyle) break
        headingLines.push(next)
        consumed.add(items[k])
        k += 1
      }
      const block = { type: 'heading', lines: headingLines, entry: outlined?.entry || null, page: item.page, top: item.top, size: line.size }
      // A smaller heading-style line right above this one is its label
      // ("KEY CONSIDERATION" over "The Human Factor").
      const previous = out.at(-1)
      if (previous?.type === 'heading' && !previous.entry && !block.entry && previous.size < block.size - 0.5
        && previous.lines.length === 1 && line.top - previous.lines[0].bottom < line.size * 1.5) {
        out.pop()
        block.label = previous.lines
      }
      out.push(block)
      continue
    }

    // ── Footnotes: a small line opening with a raised (or bare) number.
    const firstRun = line.runs.find((run) => run.str.trim())
    const footnoteStart = line.size <= stats.bodySize * 0.86 && firstRun && /^\d{1,3}$/.test(firstRun.str.trim())
      && (firstRun.sup || firstRun.font.family !== line.fontKey)
    if (footnoteStart) {
      closeAll()
      para = { lines: [line], footnote: true, left: line.left, page: item.page }
      continue
    }
    if (para?.footnote) {
      const prev = para.lines.at(-1)
      const gap = line.base - prev.base
      if (line.size <= stats.bodySize * 0.86 && (item.page !== prev.pageNumber ? true : gap <= lead * 1.3 + 0.5)) {
        para.lines.push(line)
        continue
      }
      flushPara()
    }

    // ── List items
    if (line.bullet && !index) {
      if (dl) closeDl()
      flushPara()
      if (!list) list = { type: 'list', ordered: false, items: [], page: item.page, top: item.top }
      const levels = list.levels || (list.levels = [])
      let level = levels.findIndex((x) => Math.abs(x - line.bullet.x) < 3)
      // A bullet only slightly off the list's own is a different list, not a
      // nested one (nesting indents by about an em or more).
      if (level === -1 && levels.some((x) => Math.abs(x - line.bullet.x) < line.size * 0.9)) {
        out.push(list)
        list = { type: 'list', ordered: false, items: [], page: item.page, top: item.top, levels: [] }
        list.levels.push(line.bullet.x)
        level = 0
      }
      if (level === -1) { levels.push(line.bullet.x); levels.sort((a, b) => a - b); level = levels.indexOf(line.bullet.x) }
      const textLeft = line.bullet.textRun ? (line.runs.find((run) => run !== line.bullet.textRun && run.str.trim())?.x ?? line.left) : line.left
      list.items.push({ lines: [line], textLeft, level })
      continue
    }
    if (list) {
      const current = list.items.at(-1)
      const prev = current.lines.at(-1)
      const gap = line.base - prev.base
      const samePageCont = item.page === prev.pageNumber && Math.abs(line.left - current.textLeft) < 2.5 && gap <= lead * 1.3 + 0.5
      const nextPageCont = item.page !== prev.pageNumber && Math.abs(line.left - current.textLeft) < 2.5 && prev.right > ctx.right - line.size * 3
      if (samePageCont || nextPageCont) {
        current.lines.push(line)
        continue
      }
      closeList()
    }

    // ── Definition lists: a short italic/bold term, then indented text.
    if (!index) {
      const next = items[i + 1]?.kind === 'line' ? items[i + 1].line : null
      // A term opens a new block (a real gap above it, or a page top) and its
      // description is indented a little — not set flush right like an
      // attribution.
      const opensBlock = !para || line.pageNumber !== para.lines.at(-1).pageNumber
        || line.base - para.lines.at(-1).base > stats.lead(line.size) * 1.22 + 0.5
      const isTerm = (candidate, follower) => candidate && follower && opensBlock && (candidate.italic || candidate.bold)
        && candidate.right < ctx.right - candidate.size * 4
        && follower.left >= candidate.left + candidate.size * 0.9
        && follower.left <= candidate.left + candidate.size * 3.5
        && !/^[—–―]/.test(follower.text)
        && follower.base - candidate.base <= stats.lead(candidate.size) * 1.6 + 0.5
        && !follower.bullet && !env.isHeadingCandidate(follower, ctx)
      if (dd && Math.abs(line.left - dd.textLeft) < 2.5) {
        // Continues the current description (new paragraph on a gap).
        const prev = (para?.lines || dd.lastLines || []).at(-1)
        if (para && prev && line.base - prev.base <= lead * 1.25 + 0.5 && line.size === prev.size) {
          para.lines.push(line)
        } else {
          flushPara()
          para = { lines: [line], left: line.left, page: item.page }
        }
        dd.lastLines = para.lines
        continue
      }
      if (isTerm(line, next)) {
        flushPara()
        if (dd && !dl) dd = null
        if (!dl) { closeList(); dl = { type: 'dl', entries: [], page: item.page, top: item.top } }
        const entry = { term: [line], desc: [] }
        dl.entries.push(entry)
        dd = { textLeft: next.left, paras: entry.desc, lastLines: null }
        continue
      }
      if (dl) closeDl()
    }

    // ── Paragraphs
    // The gap down to the next line of this size on the page: an even run of
    // gaps is one block's leading, however loose.
    let nextGap = null
    for (let k = i + 1; k < items.length && items[k].page === item.page; k += 1) {
      if (items[k].kind !== 'line') break
      if (Math.abs(items[k].line.size - line.size) < 0.3) { nextGap = items[k].line.base - line.base; break }
    }
    if (para && continuesParagraph(para, line, item, ctx, stats, { index, nextGap, prevCtx: contextFor(para.lines.at(-1).pageNumber ?? para.page) })) {
      para.lines.push(line)
      continue
    }
    flushPara()
    para = { lines: [line], left: line.left, page: item.page }
  }
  closeAll()
  return out
}

// Ragged-right text breaks a line early whenever the next word does not fit,
// so "full" means: the next line's first word would not have fitted in the
// space left at the end of this one.
// `slack` (in ems) widens the benefit of the doubt: the estimate of a word's
// width from its share of the line's characters is rough.
// `stretch` widens the estimate itself, for ragged text where a short line
// is the only evidence.
function lineWasFull(prev, next, ctx, slack = 0.25, stretch = 1) {
  const room = ctx.right - prev.right
  if (room < prev.size * 1.2) return true
  const text = next.text || ''
  const firstWord = (text.match(/^\S+/) || [''])[0]
  const width = Math.max(1, next.right - next.left)
  const wordWidth = (firstWord.length / Math.max(1, text.length)) * width
  return wordWidth * stretch + prev.size * slack > room
}

// A line ending at one of the right edges several lines of its page share (the
// page's margin, or the right side of an indented block).
const reachesEdge = (line, ctx) => (ctx.rightEdges || [ctx.right]).some((edge) => Math.abs(line.right - edge) < 1.5)

// A first line in another size that runs the full measure, followed at the
// margin by a text-size line close below: the opening of a paragraph.
function isLeadIn(first, next, ctx, stats) {
  if (Math.abs(next.size - stats.bodySize) >= 0.6 || Math.abs(first.size - stats.bodySize) < 0.6) return false
  if (first.size > stats.bodySize * 1.6 || next.bullet) return false
  const full = reachesEdge(first, ctx) || first.right >= ctx.right - first.size * 1.5
  const gap = next.base - first.base
  return full && Math.abs(next.left - ctx.left) < 2.5 && gap > 0 && gap <= Math.max(first.size, next.size) * 1.9
}

// A line set at the book's first-line paragraph indent.
const isParaIndent = (offset, stats) => (stats.paraIndents || []).some((indent) => Math.abs(offset - indent) < 1.5)
const atParaIndent = (line, ctx, stats) => isParaIndent(line.left - ctx.left, stats)

// Where a paragraph's wrapped lines start, relative to its page's margin: its
// second line, or for a one-line paragraph that opened at the book's indent,
// the margin itself.
function paraTextOffset(para, ctx, stats) {
  const first = para.lines[0]
  if (para.lines.length > 1) return para.lines[1].left - ctx.left
  return atParaIndent(first, ctx, stats) ? 0 : first.left - ctx.left
}

// The right edge a paragraph's lines run to: the page's, less the left indent
// of an indented block (block quotes are indented on both sides).
const blockRight = (para, ctx, stats) => ctx.right - Math.max(0, paraTextOffset(para, ctx, stats))

function continuesParagraph(para, line, item, ctx, stats, { index = false, prevCtx = ctx, nextGap = null } = {}) {
  const prev = para.lines.at(-1)
  const size = line.size
  // A paragraph whose first line is set in small capitals or a larger size
  // (a chapter's lead-in) carries on in the text size from the margin.
  const leadIn = para.lines.length === 1 && item.page === prev.pageNumber && isLeadIn(prev, line, ctx, stats)
  if (Math.abs(line.size - prev.size) > 0.6 && !leadIn) return false
  if (line.bullet) return false
  if (leadIn) return true
  // An index entry's wrapped lines hang deeper than the entry itself.
  if (index && item.page !== prev.pageNumber) return line.left > para.lines[0].left + size * 0.6
  if (item.page !== prev.pageNumber) {
    // Across a page break: the previous line ran to the margin and this one
    // starts where that paragraph's lines start (each page measured against
    // its own margins — facing pages are often offset).
    const offset = paraTextOffset(para, prevCtx, stats)
    const right = { right: blockRight(para, prevCtx, stats) }
    const endsSentence = /[.!?:…]["”’)]?$/.test(prev.text)
    // Same place on the page, or the same place relative to each page's own
    // margin (facing pages offset).
    const sameSpot = Math.abs(line.left - (prevCtx.left + offset)) < 2.5 || Math.abs(line.left - ctx.left - offset) < 2.5
    if (!sameSpot) return false
    // With indented paragraphs a new one is indented, so a line at the text
    // edge continues even after a full stop — unless that stop ended a line
    // that was plainly short (the paragraph before a scene break, whose first
    // paragraph is set flush).
    if (stats.paraIndent > 0) return !(endsSentence && !lineWasFull(prev, line, right, 1.2))
    // Without, a full stop at the foot of a page usually ends the paragraph.
    return lineWasFull(prev, line, right) && !endsSentence
  }
  const gap = line.base - prev.base
  const docLead = stats.lead(size)
  const lead = Math.abs(size - stats.bodySize) < 0.6 && ctx.lead > docLead && ctx.lead <= docLead * 1.25 ? ctx.lead : docLead
  // Text set apart in a different size (an on-screen message, an extract) has
  // leading of its own: the same gap above and below this line, or as between
  // the paragraph's last two lines, is that leading, not a paragraph break.
  const prevGap = para.lines.length > 1 && para.lines.at(-2).pageNumber === prev.pageNumber ? prev.base - para.lines.at(-2).base : null
  const evenRun = Math.abs(size - stats.bodySize) >= 0.6 && gap <= size * 2
    && ((prevGap !== null && Math.abs(gap - prevGap) < 1) || (nextGap !== null && Math.abs(gap - nextGap) < 1))
  // A raised note marker pushes its own line down a little.
  const raised = line.runs.some((run) => run.sup) ? size * 0.6 : 0
  if ((gap > lead * 1.22 + 0.5 + raised && !evenRun) || gap < 0) return false
  const first = para.lines[0]
  // A line that stopped well short of the margin ended its paragraph — a
  // paragraph only breaks early on its last line. In justified text that is
  // plain to see; in ragged-right text with indented paragraphs the indent
  // already says where each starts, and guessing from short lines goes wrong.
  // Either way a line that left over 40% of the column empty, when the next
  // line's first word would have fitted, was a paragraph's end.
  const right = blockRight(para, ctx, stats)
  const plainlyShort = right - prev.right > (right - ctx.left) * 0.4 && !lineWasFull(prev, line, { right }, 1.2)
  const prevFull = !plainlyShort && ((stats.paraIndent > 0 && !ctx.justified) || (ctx.justified ? lineWasFull(prev, line, { right }) : lineWasFull(prev, line, { right }, 1.2, 1.4)))
  const centred = (a, b) => Math.abs(b.centre - a.centre) < 2 && first.left - ctx.left > size
  if (para.lines.length === 1) {
    // Second line of a first-line-indented paragraph sits LEFT of the first.
    if (line.left > first.left + size * 0.6) {
      // Right-aligned continuation (an attribution set flush right), or a
      // centred line under a centred one (a title-page subtitle).
      return Math.abs(line.right - first.right) < 1.5 || centred(first, line)
    }
    // A short first line was the whole paragraph, and so is a line opening at
    // the book's paragraph indent — unless both lines sit there and the first
    // ran out to a right edge lines on this page share: then they are the
    // text of a block indented on both sides.
    if (atParaIndent(line, ctx, stats) && !(Math.abs(line.left - first.left) < 1.5 && reachesEdge(first, ctx))) return false
    return prevFull || centred(first, line)
  }
  const textLeft = para.lines[1].left
  if (Math.abs(line.left - textLeft) < 2.5) return prevFull || centred(prev, line)
  // Flush-right or centred blocks keep going while they keep their alignment
  // — every line of them, not a last line that happens to line up.
  if (para.lines.every((l) => Math.abs(line.right - l.right) < 1.5)) return true
  if (para.lines.every((l) => Math.abs(line.centre - l.centre) < 2) && Math.abs(line.left - textLeft) > size) return true
  return false
}

function classifyParagraph(para, ctx, stats, { index = false } = {}) {
  const lines = para.lines
  const size = lines[0].size
  const left = Math.min(...lines.map((line) => line.left))
  const maxRight = Math.max(...lines.map((line) => line.right))
  const block = { type: 'p', lines, page: para.page, top: lines[0].top }
  if (para.footnote) return { ...block, type: 'footnote' }
  if (index) return { ...block, type: 'index-entry', indent: Math.max(0, Math.round((left - ctx.left) / (size * 1.6))) }

  // A one-line paragraph opening at the book's paragraph indent is ordinary
  // prose ("Maybe he won't come."), not an indented quote.
  if (lines.length === 1 && atParaIndent(lines[0], ctx, stats)) return block
  const indentL = left - ctx.left
  const indentR = ctx.right - maxRight
  const rightAligned = lines.length > 1
    ? lines.every((line) => Math.abs(line.right - lines[0].right) < 1.5) && lines.some((line) => Math.abs(line.left - lines[0].left) > 3)
    : indentL > size * 6 && indentR < size * 8 && /^[—–―]/.test(lines[0].text)
  if (rightAligned && indentL > size * 3) return { ...block, type: 'attribution' }
  // Centred text (a title page's subtitle) is centred prose, not a quote.
  const centre = (ctx.left + ctx.right) / 2
  if (lines.length > 1 && lines.every((line) => Math.abs(line.centre - centre) < 3)) return block
  if (indentL >= size * 0.35 && indentR >= size * 0.35 && indentL < size * 6) return { ...block, type: 'quote' }
  return block
}

// ─────────────────────────────────────────────────────────────────────────────
// 9. Inline markup
// ─────────────────────────────────────────────────────────────────────────────

// Two annotations for the same target (one per wrapped line) are one link.
const linkKey = (link) => (link ? link.url || `#${link.dest?.page}:${Math.round(link.dest?.userY ?? -1)}` : null)

// The smallest rectangle wins: a wrapped link's union rectangle also covers
// the words of any short link inside it.
function linkAt(links, x, y) {
  let best = null
  let bestArea = Infinity
  for (const link of links) {
    if (x >= link.left - 0.5 && x <= link.right + 0.5 && y >= link.top - 1 && y <= link.bottom + 1) {
      const area = (link.right - link.left) * (link.bottom - link.top)
      if (area < bestArea) { best = link; bestArea = area }
    }
  }
  return best
}

const WORD_CHAR = /[\p{L}\p{N}]/u
const LEAD_TRIM = /[\s,;:.\-–—(]/
const TAIL_TRIM = /[\s,;:.\-–—)]/

// Each run is cut where a link starts or ends inside it. Characters are
// placed proportionally across the run's width — the only per-character
// geometry the text layer gives — so the cuts are then tidied: snapped to
// word edges, with separating punctuation left outside the link.
function segmentsForLines(lines, linksByPage, opts) {
  const all = []
  lines.forEach((line, lineIndex) => {
    const links = linksByPage.get(line.pageNumber) || []
    const chars = []
    let prev = null
    line.runs.forEach((run) => {
      if (needsSpaceBetween(prev, run)) chars.push({ ch: ' ', space: true, link: null })
      prev = run
      const text = run.str
      if (!text) return
      const flags = {
        i: run.font.italic && !opts.dropItalic,
        b: run.font.bold && !opts.dropBold,
        code: run.font.mono && !opts.dropCode,
        sup: run.sup,
      }
      const y = run.y - run.size * 0.3
      for (let c = 0; c < text.length; c += 1) {
        const link = links.length ? linkAt(links, run.x + (run.w * (c + 0.5)) / text.length, y) : null
        chars.push({ ch: text[c], flags, link })
      }
    })
    if (links.length) tidyLineLinks(chars, line)
    all.push(...chars)
    if (lineIndex < lines.length - 1) all.push({ lineBreak: true, line, next: lines[lineIndex + 1], link: null })
  })
  trimLinkEdges(all)
  // Group into segments of equal style and link.
  const segments = []
  let current = null
  for (const char of all) {
    if (char.lineBreak) { current = null; segments.push({ lineBreak: true, line: char.line, next: char.next }); continue }
    if (char.space) { current = null; segments.push({ text: ' ', space: true }); continue }
    if (current && current.flags === char.flags && current.link === char.link) { current.text += char.ch; continue }
    current = { text: char.ch, flags: char.flags, link: char.link }
    segments.push(current)
  }
  for (const segment of segments) {
    if (segment.flags) { Object.assign(segment, segment.flags); delete segment.flags }
  }
  return trimWrappedUrlLinks(segments)
}

function tidyLineLinks(chars, line) {
  const lineHeight = Math.max(1, line.bottom - line.top)
  // 1. A union rectangle over several lines: on its first line the link is a
  //    suffix of the line, on its last a prefix (the text between is whole).
  const tall = new Set(chars.map((c) => c.link).filter((link) => link && link.bottom - link.top > lineHeight * 1.6))
  for (const link of tall) {
    const firstLine = Math.abs(line.top - link.top) < lineHeight * 0.6
    const lastLine = Math.abs(line.bottom - link.bottom) < lineHeight * 0.6
    if (firstLine && !lastLine) {
      let k = chars.length - 1
      while (k >= 0 && (chars[k].link === link || chars[k].space)) k -= 1
      for (let c = 0; c <= k; c += 1) if (chars[c].link === link) chars[c].link = null
    } else if (lastLine && !firstLine) {
      let k = 0
      while (k < chars.length && (chars[k].link === link || chars[k].space)) k += 1
      for (let c = k; c < chars.length; c += 1) if (chars[c].link === link) chars[c].link = null
    }
  }
  // 2. A boundary inside a word moves to the word's edge, the word going to
  //    whichever side holds most of it.
  let w = 0
  while (w < chars.length) {
    if (!WORD_CHAR.test(chars[w].ch)) { w += 1; continue }
    // A word never spans two runs (a superscript note number touching the
    // word before it is its own word).
    let e = w
    while (e < chars.length && WORD_CHAR.test(chars[e].ch) && chars[e].flags === chars[w].flags) e += 1
    const counts = new Map()
    for (let c = w; c < e; c += 1) counts.set(chars[c].link, (counts.get(chars[c].link) || 0) + 1)
    if (counts.size > 1) {
      const winner = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0]
      for (let c = w; c < e; c += 1) chars[c].link = winner
    }
    w = e
  }
}

// Separators at a link's edges stay outside it. A link runs on across a line
// break (or an inter-word gap) when the same target picks up after it.
function trimLinkEdges(chars) {
  const gap = (c) => c.space || c.lineBreak
  let r = 0
  while (r < chars.length) {
    const key = linkKey(chars[r].link)
    if (!key || gap(chars[r])) { r += 1; continue }
    let e = r
    for (;;) {
      while (e < chars.length && !gap(chars[e]) && linkKey(chars[e].link) === key) e += 1
      let g = e
      while (g < chars.length && gap(chars[g])) g += 1
      if (g > e && g < chars.length && linkKey(chars[g].link) === key) { e = g; continue }
      break
    }
    const members = []
    for (let c = r; c < e; c += 1) if (!gap(chars[c])) members.push(chars[c])
    let a = 0
    while (a < members.length && LEAD_TRIM.test(members[a].ch)) { members[a].link = null; a += 1 }
    let b = members.length - 1
    while (b >= a && TAIL_TRIM.test(members[b].ch)) { members[b].link = null; b -= 1 }
    r = e
  }
}

// A link that wraps is often ONE annotation whose rectangle is the union of
// both lines, so every character in those full-width lines lands inside it.
// When the visible text spells the URL, keep the link on exactly that text.
function trimWrappedUrlLinks(segments) {
  const out = []
  let i = 0
  while (i < segments.length) {
    const seg = segments[i]
    if (!seg.link?.url) { out.push(seg); i += 1; continue }
    const key = linkKey(seg.link)
    let j = i + 1
    let wraps = false
    while (j < segments.length) {
      const s = segments[j]
      if (s.space || s.lineBreak) {
        // Only part of the group when the link continues after it.
        let k = j
        while (k < segments.length && (segments[k].space || segments[k].lineBreak)) k += 1
        if (k < segments.length && linkKey(segments[k].link) === key) {
          if (segments.slice(j, k).some((x) => x.lineBreak)) wraps = true
          j = k
          continue
        }
        break
      }
      if (linkKey(s.link) !== key) break
      j += 1
    }
    const group = segments.slice(i, j)
    if (!wraps) { out.push(...group); i = j; continue }
    const textSegs = group.filter((s) => !s.space && !s.lineBreak)
    const joined = textSegs.map((s) => s.text).join('')
    const url = seg.link.url
    const candidates = [url, url.replace(/^[a-z]+:\/\//i, ''), url.replace(/\/$/, ''), url.replace(/^[a-z]+:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '')]
    let at = -1
    let len = 0
    for (const candidate of candidates) {
      at = joined.toLowerCase().indexOf(candidate.toLowerCase())
      if (at >= 0) { len = candidate.length; break }
    }
    if (at < 0) { out.push(...group); i = j; continue }
    let pos = 0
    const end = at + len
    for (const s of group) {
      if (s.space || s.lineBreak) {
        // Gaps inside the URL stay linked; gaps outside it lose the link.
        out.push(pos > at && pos < end ? s : { ...s, link: null })
        continue
      }
      const a = pos
      const b = pos + s.text.length
      pos = b
      const cuts = [[a, Math.min(b, at), null], [Math.max(a, at), Math.min(b, end), s.link], [Math.max(a, end), b, null]]
      for (const [from, to, link] of cuts) {
        if (to > from) out.push({ ...s, text: s.text.slice(from - a, to - a), link })
      }
    }
    i = j
  }
  return out
}

// Nested <ul> from a flat list of { level, html, attrs }.
export function renderNestedList(entries) {
  if (!entries.length) return ''
  let html = '<ul>'
  let depth = 0
  entries.forEach((entry, index) => {
    const level = Math.max(0, Math.min(4, entry.level || 0))
    if (index > 0) {
      if (level > depth) {
        while (depth < level) { html += '<ul>'; depth += 1 }
      } else {
        while (depth > level) { html += '</li></ul>'; depth -= 1 }
        html += '</li>\n'
      }
    } else {
      while (depth < level) { html += '<li><ul>'; depth += 1 }
    }
    html += `<li${entry.attrs || ''}>${entry.html}`
  })
  while (depth > 0) { html += '</li></ul>'; depth -= 1 }
  return `${html}</li></ul>`
}

export function renderInline(lines, linksByPage, resolveHref, opts = {}) {
  // Bold across a WHOLE block is the block's styling (an author line, a
  // lead-in set by a stylesheet), not emphasis inside it.
  const visibleRuns = lines.flatMap((line) => line.runs).filter((run) => run.str.trim())
  if (!opts.keepBold && visibleRuns.length && visibleRuns.every((run) => run.font.bold)) opts = { ...opts, dropBold: true }
  const segments = segmentsForLines(lines, linksByPage, opts)
  // Resolve line breaks into spaces (or nothing, or <br/>).
  const flat = []
  for (let k = 0; k < segments.length; k += 1) {
    const segment = segments[k]
    if (!segment.lineBreak) { flat.push(segment); continue }
    const before = flat.filter((s) => !s.space).at(-1)
    const after = segments.slice(k + 1).find((s) => !s.space && !s.lineBreak)
    const prevText = before?.text || ''
    const nextText = after?.text || ''
    if (opts.br) { flat.push({ text: '', br: true }); continue }
    const sameUrl = before?.link?.url && after?.link?.url && before.link.url === after.link.url
    const noSpace = /[-‐‑–—/]$/.test(prevText.trimEnd()) && !/\s[-–]$/.test(prevText)
      || /^[—]/.test(nextText)
      || (sameUrl && !/\s$/.test(prevText) && /[/.?=&#_-]$/.test(prevText.trimEnd()))
    if (!noSpace && !/\s$/.test(prevText) && !/^\s/.test(nextText)) flat.push({ text: ' ', space: true })
  }

  // Spaces take the styling of their neighbours only when both agree, so
  // "<em>index of difficulty</em> metric" keeps the space outside the em.
  for (let k = 0; k < flat.length; k += 1) {
    const segment = flat[k]
    if (!segment.space && !/^\s+$/.test(segment.text || '')) continue
    const before = flat[k - 1]
    const after = flat[k + 1]
    const agree = (key) => !!(before?.[key] && after?.[key])
    segment.i = agree('i'); segment.b = agree('b'); segment.code = agree('code'); segment.sup = agree('sup')
    segment.link = before?.link && linkKey(before.link) === linkKey(after?.link) ? before.link : null
  }

  // Merge neighbours with identical styling.
  const merged = []
  for (const segment of flat) {
    const last = merged.at(-1)
    if (last && !segment.br && !last.br && last.i === segment.i && last.b === segment.b && last.code === segment.code && last.sup === segment.sup && linkKey(last.link) === linkKey(segment.link)) {
      last.text += segment.text
    } else merged.push({ ...segment })
  }

  let html = ''
  for (const segment of merged) {
    if (segment.br) { html += '<br/>'; continue }
    let text = cleanText(segment.text).replace(/\s+/g, ' ')
    if (!text) continue
    // Keep surrounding spaces outside the tags.
    const lead = text.match(/^\s*/)[0]
    const trail = text.match(/\s*$/)[0]
    let core = escapeXml(text.trim())
    if (!core) { html += text.replace(/\s+/g, ' '); continue }
    if (segment.i) core = `<em>${core}</em>`
    if (segment.b) core = `<strong>${core}</strong>`
    if (segment.code) core = `<code>${core}</code>`
    if (segment.link) {
      const href = segment.link.url || resolveHref?.(segment.link.dest)
      core = href
        ? `<a href="${escapeXml(href)}"${segment.link.url ? '' : ' data-type="xref"'}>${core}</a>`
        : `<a data-type="xref">${core}</a>`
    }
    if (segment.sup) core = `<sup>${core}</sup>`
    html += (lead ? ' ' : '') + core + (trail ? ' ' : '')
  }
  return html.replace(/\s+/g, ' ').replace(/^ | $/g, '')
}

// ─────────────────────────────────────────────────────────────────────────────
// 10. Rendering sections as HTMLBook XHTML
// ─────────────────────────────────────────────────────────────────────────────

const HEADING_SECTION = ['chapter', 'sect1', 'sect2', 'sect3', 'sect4', 'sect5']

function headingDepth(block, env) {
  if (block.entry) return block.entry.depth
  return null
}

export function renderEpubFiles(book, { title = '', author = '', language = 'en', identifier, coverKey = null, imageMime = new Map() } = {}) {
  const sections = book.sections
  const usedIds = new Set()
  const uniqueId = (base) => {
    let id = base
    let n = 2
    while (usedIds.has(id)) id = `${base}_${n++}`
    usedIds.add(id)
    return id
  }

  // File names.
  sections.forEach((section, index) => {
    section.file = section.type === 'cover' ? 'cover.xhtml' : `part${String(index).padStart(3, '0')}.xhtml`
  })

  // Assign ids to every block that can be a link target, then map each
  // internal destination (page, y) to the first block at or below it.
  const targets = [] // { page, top, block, section }
  const visit = (blocks, section) => {
    for (const block of blocks) {
      targets.push({ page: block.page, top: block.top ?? 0, block, section })
      if (block.type === 'aside') visit(block.blocks, section)
    }
  }
  for (const section of sections) visit(section.blocks, section)
  const pageView = book.pageViews || new Map()
  const resolveHref = (dest, fromSection) => {
    if (!dest?.page) return null
    const view = pageView.get(dest.page)
    const y = dest.userY !== null && view ? applyPoint(view, 0, dest.userY)[1] : null
    const onPage = targets.filter((target) => target.page === dest.page)
    if (!onPage.length) return null
    let target = y === null ? onPage[0] : onPage.find((t) => t.top >= y - 6) || onPage.at(-1)
    if (target.block.type === 'aside') target = { ...target }
    if (!target.block.id) target.block.id = uniqueId(target.block.type === 'figure' ? 'fig' : target.block.type === 'footnote' ? 'fn' : 'p')
    target.block.targeted = true
    return `${target.section.file === fromSection?.file ? '' : target.section.file}#${target.block.id}`
  }

  // Heading ids up front so nav fragments and cross references agree.
  for (const section of sections) {
    const assign = (blocks) => {
      for (const block of blocks) {
        if (block.type === 'heading' && !block.id) block.id = uniqueId(slugify(inlineText(block.lines), 'h'))
        if (block.type === 'aside') assign(block.blocks)
      }
    }
    assign(section.blocks)
  }

  // Pass 1 assigns link-target ids (render twice: ids assigned during the first
  // pass are used by the second).
  const linksByPage = book.linksByPage || new Map()
  let files = []
  for (let pass = 0; pass < 2; pass += 1) {
    files = sections.map((section) => ({
      name: section.file,
      title: section.title || title,
      html: renderSection(section, { linksByPage, resolveHref: (dest) => resolveHref(dest, section), title, coverKey, imageMime }),
    }))
  }

  return { files, sections }
}

function imageHref(key, imageMime) {
  const mime = imageMime.get(key) || 'image/png'
  return `images/${key}.${mime === 'image/jpeg' ? 'jpg' : mime === 'image/webp' ? 'webp' : 'png'}`
}

function renderSection(section, env) {
  const { linksByPage, resolveHref, imageMime } = env
  const parts = []
  const pageMark = { last: null }
  const mark = (block) => {
    if (block.page && block.page !== pageMark.last) {
      pageMark.last = block.page
      return ` data-pdf-page="${block.page}"`
    }
    return ''
  }
  const inline = (lines, opts = {}) => renderInline(lines, linksByPage, resolveHref, opts)
  const idAttr = (block) => (block.id ? ` id="${escapeXml(block.id)}"` : '')

  if (section.type === 'cover') {
    const block = section.blocks[0]
    return `<figure data-type="cover"${mark(block)}><img src="${imageHref(block.image.key, imageMime)}" alt=""/></figure>`
  }

  // Section nesting from outline depths: depth 0 opens the chapter wrapper,
  // depth 1 a sect1, and so on. HTMLBook titles sect1 with h1 too — the
  // chapter is h1, its first-level sections h1, then h2, h3...
  const open = [] // depths currently open
  const closeTo = (depth) => {
    while (open.length && open.at(-1) >= depth) {
      open.pop()
      parts.push('</div></section>')
    }
  }
  const sectionTag = section.type === 'index' ? 'index' : section.type
  const isOutlined = !!section.entry
  let sectionOpened = false
  const ensureSectionWrapper = (block) => {
    if (sectionOpened) return
    sectionOpened = true
    const type = sectionTag === 'cover' ? 'chapter' : sectionTag
    const cls = ['chapter', 'index', 'colophon', 'dedication', 'acknowledgments', 'appendix', 'afterword'].includes(type) ? type : 'preface'
    const id = block?.type === 'heading' ? block.id : (section.id || slugify(section.title || section.file, 's'))
    if (block?.type === 'heading') block.wrapperId = true
    parts.push(`<section data-type="${type}" epub:type="${type}"><div class="${cls}" id="${escapeXml(id)}">`)
    section.anchor = id
    open.push(0)
  }

  const footnotes = []
  let firstHeadingSeen = false
  let afterOpener = false
  let blockIndex = 0

  const renderBlock = (block, { inAside = false } = {}) => {
    switch (block.type) {
      case 'heading': {
        let level = 1
        if (block.entry) level = Math.max(1, block.entry.depth)
        else if (inAside) level = 1
        else if (!firstHeadingSeen) level = 1
        else if (section.type === 'index') level = 3
        else if (!section.hasOutlineHeadings) level = 1
        let text = inline(block.lines, { dropBold: true })
        const plain = inlineText(block.lines)
        if (isAllCaps(plain) && (inAside || block.label)) text = escapeXml(titleCase(plain))
        const label = block.label ? `<span class="type">${escapeXml(inlineText(block.label))}</span> ` : ''
        firstHeadingSeen = true
        return `<h${level}${mark(block)}>${label}${text}</h${level}>`
      }
      case 'p': {
        const plain = inlineText(block.lines)
        const caps = block.lines.length === 1 && isAllCaps(plain) && plain.split(/\s+/).length >= 2
        return `<p${idAttr(block)}${mark(block)}>${caps ? escapeXml(titleCase(plain)) : inline(block.lines, { dropBold: false })}</p>`
      }
      case 'footnote':
        return `<p data-type="footnote"${idAttr(block)}${mark(block)}>${inline(block.lines)}</p>`
      case 'figure': {
        const src = imageHref(block.image.key, imageMime)
        if (!block.caption.length) {
          if (afterOpener) return `<div class="opener-ebook"${mark(block)}><img src="${src}" alt=""/></div>`
          return `<figure${mark(block)}><div class="figure"${idAttr(block)}><img src="${src}" alt=""/></div></figure>`
        }
        const captionText = inlineText(block.caption)
        const match = captionText.match(FIGURE_LABEL)
        let captionHtml = inline(block.caption, { dropItalic: true })
        if (match) {
          const labelText = match[1]
          // Peel the label off the rendered caption (it has no markup of its own).
          const rest = captionHtml.startsWith(escapeXml(labelText)) ? captionHtml.slice(escapeXml(labelText).length).trimStart() : escapeXml(captionText.slice(match[0].length))
          captionHtml = `<span class="label">${escapeXml(labelText)} </span>${rest}`
          if (!block.id) block.id = `fig-${slugify(labelText.replace(/^\w+\s+/, '').replace(/[.:]$/, ''), 'f').replace(/_/g, '-')}`
        }
        return `<figure${mark(block)}><div class="figure"${idAttr(block)}><img src="${src}" alt=""/>\n<h6>${captionHtml}</h6>\n</div></figure>`
      }
      case 'simplelist':
        return renderNestedList(block.items.map((item) => ({ level: 0, html: inline(item.lines) }))).replace(/^<ul>/, `<ul${mark(block)}>`)
      case 'table': {
        const rows = block.table.rows
        const cellHtml = (lines) => renderInline(lines, linksByPage, resolveHref, { keepBold: true })
        const headerRow = rows[0]?.every((cell) => !cell.length || cell.every((line) => line.bold)) ? rows[0] : null
        const bodyRows = headerRow ? rows.slice(1) : rows
        let html = `<table${idAttr(block)}${mark(block)}>`
        if (block.caption.length) {
          const text = inlineText(block.caption)
          const match = text.match(FIGURE_LABEL)
          const rest = match ? escapeXml(text.slice(match[0].length)) : inline(block.caption, { dropItalic: true })
          html += `\n<caption>${match ? `<span class="label">${escapeXml(match[1])} </span>` : ''}${rest}</caption>`
        }
        if (headerRow) html += `\n<thead>\n<tr>\n${headerRow.map((cell) => `<th>${cellHtml(cell)}</th>`).join('\n')}\n</tr>\n</thead>`
        html += `\n<tbody>\n${bodyRows.map((row) => `<tr>\n${row.map((cell) => `<td>${cellHtml(cell)}</td>`).join('\n')}\n</tr>`).join('\n')}\n</tbody>\n</table>`
        return html
      }
      case 'equation': {
        if (!block.equation.key) return ''
        return `<div data-type="equation"${mark(block)}><img src="${imageHref(block.equation.key, imageMime)}" alt="${escapeXml(block.equation.text)}"/></div>`
      }
      case 'list': {
        const entries = block.items.map((entry) => {
          const lines = entry.lines.map((line, n) => (n === 0 && line.bullet?.textRun ? { ...line, runs: line.runs.filter((run) => run !== line.bullet.textRun) } : line))
          let text = inline(lines)
          if (entry.lines[0].bullet?.prefix) text = text.replace(/^[•●◦▪■‣∙]\s*/, '')
          // HTMLBook chapters wrap each item's text in <p>; front matter doesn't.
          return { level: entry.level, html: section.type === 'chapter' ? `<p>${text}</p>` : text }
        })
        return renderNestedList(entries).replace(/^<ul>/, `<ul${mark(block)}>`)
      }
      case 'dl': {
        const entries = block.entries.map((entry) => (
          `<dt>${inline(entry.term, { dropItalic: true, dropBold: true })}</dt>\n<dd>${entry.desc.map((lines) => `<p>${inline(lines)}</p>`).join('\n')}</dd>`
        ))
        return `<dl${mark(block)}>\n${entries.join('\n')}\n</dl>`
      }
      case 'aside': {
        // A box titled Note / Tip / Warning is an admonition, not a sidebar.
        const head = block.blocks[0]
        const kind = head?.type === 'heading' && !head.label ? inlineText(head.lines).trim().toLowerCase() : ''
        if (/^(note|tip|warning|caution|important)$/.test(kind)) {
          const rest = block.blocks.slice(1).map((child) => renderBlock(child, { inAside: true })).filter(Boolean).join('\n')
          return `<div data-type="${kind}" epub:type="${kind}"${mark(block)}><h6>${escapeXml(titleCase(kind))}</h6>\n${rest}\n</div>`
        }
        const inner = block.blocks.map((child) => renderBlock(child, { inAside: true })).filter(Boolean).join('\n')
        return `<aside data-type="sidebar" epub:type="sidebar"${mark(block)}><div class="sidebar">\n${inner}\n</div></aside>`
      }
      default:
        return ''
    }
  }

  section.hasOutlineHeadings = section.blocks.some((block) => block.type === 'heading' && block.entry)

  // Group quote / attribution paragraphs into blockquotes.
  const blocks = []
  for (const block of section.blocks) {
    // A contents page's indented entries are entries, not quotes.
    if (section.type === 'toc' && block.type === 'quote') { blocks.push({ ...block, type: 'p' }); continue }
    if (block.type === 'quote' || block.type === 'attribution') {
      const last = blocks.at(-1)
      if (last?.type === 'blockquote' && (block.type === 'quote' ? last.items.at(-1).type !== 'attribution' : true)) {
        last.items.push(block)
        continue
      }
      blocks.push({ type: 'blockquote', items: [block], page: block.page, top: block.top })
      continue
    }
    blocks.push(block)
  }
  // An indented run of single, unwrapped lines is a list set without bullets
  // (an address, a staff list), not a block quote.
  for (const [i, block] of blocks.entries()) {
    if (block.type !== 'blockquote' || block.items.length < 2) continue
    const left = block.items[0].lines[0].left
    const simple = block.items.every((item) => item.type === 'quote' && item.lines.length === 1 && Math.abs(item.lines[0].left - left) < 1.5)
    if (simple) blocks[i] = { type: 'simplelist', items: block.items, page: block.page, top: block.top }
  }

  // Index sections: letter headings and nested entries.
  if (section.type === 'index') {
    return renderIndex(section, blocks, { inline, mark, ensureSectionWrapper, parts, closeTo })
  }

  let previousType = null
  for (const block of blocks) {
    blockIndex += 1
    if (block.type === 'heading' && block.entry) {
      const depth = block.entry.depth
      if (depth === 0 || !sectionOpened) {
        closeTo(0)
        if (sectionOpened && depth === 0) { /* a second top entry in one file */ }
        if (!sectionOpened) {
          ensureSectionWrapper(block)
          parts.push(renderBlock(block))
          afterOpener = true
          previousType = 'heading'
          continue
        }
      }
      closeTo(depth)
      const tag = HEADING_SECTION[Math.min(depth, HEADING_SECTION.length - 1)]
      parts.push(`<section data-type="${tag}"><div class="${tag}" id="${escapeXml(block.id)}">`)
      block.wrapperId = true
      open.push(depth)
      parts.push(renderBlock(block))
      afterOpener = false
      previousType = 'heading'
      continue
    }
    if (!sectionOpened) ensureSectionWrapper(block.type === 'heading' ? block : null)
    if (block.type === 'heading' && !block.wrapperId && block.id && !firstHeadingSeen) {
      // The section's own title: the wrapper carries its id.
    }
    if (block.type === 'blockquote') {
      const epigraph = afterOpener && previousType === 'heading' && section.type === 'chapter'
      const inner = block.items.map((item) => (item.type === 'attribution'
        ? `<p data-type="attribution">${renderInline(stripLeadingDash(item.lines), env.linksByPage, env.resolveHref, { br: true, dropItalic: true })}</p>`
        : `<p>${renderInline(item.lines, env.linksByPage, env.resolveHref, { dropItalic: true })}</p>`)).join('\n')
      parts.push(epigraph
        ? `<blockquote data-type="epigraph" epub:type="epigraph"${mark(block)}>\n${inner}\n</blockquote>`
        : `<blockquote${mark(block)}>\n${inner}\n</blockquote>`)
      previousType = 'blockquote'
      continue
    }
    if (block.type === 'footnote') {
      // Notes printed together (a chapter's endnotes) stay where they print;
      // notes scattered at page feet gather at the end of the section.
      const index = blocks.indexOf(block)
      const notes = blocks.filter((other) => other.type === 'footnote')
      const first = blocks.indexOf(notes[0])
      const last = blocks.indexOf(notes.at(-1))
      const contiguous = blocks.slice(first, last + 1).every((other) => other.type === 'footnote')
      if (contiguous) {
        if (index === first) parts.push(`<div data-type="footnotes">${notes.map((note) => renderBlock(note)).join('\n')}</div>`)
        continue
      }
      footnotes.push(block)
      continue
    }
    if (block.type === 'heading') {
      // Non-outline heading; the first one titles the section.
      parts.push(renderBlock(block))
      previousType = 'heading'
      if (blockIndex === 1) afterOpener = true
      continue
    }
    const html = renderBlock(block)
    if (html) parts.push(html)
    if (block.type !== 'figure') afterOpener = false
    else afterOpener = false
    previousType = block.type
  }
  closeTo(1)
  if (footnotes.length) {
    parts.push(`<div data-type="footnotes">${footnotes.map((block) => renderBlock(block)).join('\n')}</div>`)
  }
  closeTo(0)
  return parts.join('\n')
}

function stripLeadingDash(lines) {
  if (!lines.length) return lines
  const [first, ...rest] = lines
  const runs = [...first.runs]
  const index = runs.findIndex((run) => run.str.trim())
  if (index >= 0 && /^[—–―]\s*/.test(runs[index].str)) {
    runs[index] = { ...runs[index], str: runs[index].str.replace(/^[—–―]\s*/, '') }
  }
  return [{ ...first, runs }, ...rest]
}

// An index: letter headings over entries whose indent is their depth. A line
// that is neither (a trailing note, a watermark) is a plain paragraph.
function renderIndex(section, blocks, { inline, mark, ensureSectionWrapper, parts, closeTo }) {
  let divOpen = false
  let pending = []
  const flushEntries = () => {
    if (pending.length) parts.push(renderNestedList(pending))
    pending = []
  }
  let titled = false
  blocks.forEach((block, blockIndex) => {
    // A bare web address closing the index (a watermark) is not an entry.
    if (blockIndex === blocks.length - 1 && block.type === 'index-entry' && block.lines?.length === 1
      && /^(https?:\/\/)?[\w-]+(\.[\w-]+)+\/?$/i.test(block.lines[0].text.trim())) block = { ...block, type: 'p' }
    if (block.type === 'heading' && !titled) {
      ensureSectionWrapper(block)
      parts.push(`<h1${mark(block)}>${inline(block.lines, { dropBold: true })}</h1>`)
      titled = true
      return
    }
    if (!titled) { ensureSectionWrapper(null); titled = true }
    if (block.type === 'heading') {
      flushEntries()
      if (divOpen) parts.push('</div>')
      parts.push(`<div data-type="indexdiv"${mark(block)}>\n<h3>${inline(block.lines, { dropBold: true })}</h3>`)
      divOpen = true
      return
    }
    const linked = (block.lines || []).some((line) => line.runs.length > 0)
    if (block.type === 'index-entry' && linked && divOpen) {
      pending.push({ level: block.indent ?? 0, html: inline(block.lines), attrs: mark(block) })
      return
    }
    flushEntries()
    if (divOpen) { parts.push('</div>'); divOpen = false }
    if (block.lines) parts.push(`<p${mark(block)}>${inline(block.lines)}</p>`)
  })
  flushEntries()
  if (divOpen) parts.push('</div>')
  closeTo(0)
  return parts.join('\n')
}

// ─────────────────────────────────────────────────────────────────────────────
// 11. Package
// ─────────────────────────────────────────────────────────────────────────────

const XHTML_HEAD = (title) => `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>${escapeXml(title)}</title><link href="style.css" rel="stylesheet" type="text/css"/></head><body data-type="book">`

const EPUB_CSS = `body { font-family: serif; line-height: 1.5; margin: 0 5%; }
h1, h2, h3, h4, h5, h6 { font-family: sans-serif; line-height: 1.25; }
section[data-type="chapter"] > div > h1:first-child { font-size: 1.8em; }
p { margin: 0.6em 0; }
img { max-width: 100%; height: auto; }
figure { margin: 1.2em 0; text-align: center; }
figure h6 { font-size: 0.85em; font-style: italic; font-weight: normal; }
blockquote { margin: 1em 1.5em; font-style: italic; }
p[data-type="attribution"] { text-align: right; font-style: normal; }
p[data-type="attribution"]::before { content: "\\2014"; }
aside[data-type="sidebar"] { margin: 1.5em 0; padding: 0.8em 1em; background: #f7f7f7; border: 1px solid #dcdcdc; }
aside[data-type="sidebar"] h1 { font-size: 1em; text-transform: uppercase; letter-spacing: 1px; text-align: center; }
aside[data-type="sidebar"] span.type { display: block; font-size: 0.75em; text-transform: uppercase; text-align: center; }
div[data-type="footnotes"] { margin-top: 2em; border-top: 1px solid #ccc; font-size: 0.85em; }
div[data-type="equation"] { text-align: center; margin: 1em 0; }
dt { font-style: italic; margin-top: 0.6em; }
`

function navXhtml(sections, outline, title) {
  const fileForEntry = new Map()
  const fragmentForEntry = new Map()
  for (const section of sections) {
    const walk = (blocks) => {
      for (const block of blocks) {
        if (block.type === 'heading' && block.entry) {
          fileForEntry.set(block.entry, section.file)
          fragmentForEntry.set(block.entry, block.id)
        }
        if (block.type === 'aside') walk(block.blocks)
      }
    }
    walk(section.blocks)
    if (section.entry && !fileForEntry.has(section.entry)) {
      fileForEntry.set(section.entry, section.file)
      fragmentForEntry.set(section.entry, section.anchor)
    }
  }
  const items = (entries) => {
    const rendered = entries.map((entry) => {
      const file = fileForEntry.get(entry)
      if (!file) return entry.children?.length ? items(entry.children) : ''
      const fragment = fragmentForEntry.get(entry)
      const children = entry.children?.length ? items(entry.children) : ''
      return `<li><a href="${escapeXml(file)}${fragment ? `#${escapeXml(fragment)}` : ''}">${escapeXml(entry.title)}</a>${children}</li>`
    }).filter(Boolean)
    return rendered.length ? `<ol>${rendered.join('\n')}</ol>` : ''
  }
  let list = items(outline)
  if (!list) {
    // No outline: one entry per titled section.
    list = `<ol>${sections.filter((section) => section.title && section.type !== 'cover').map((section) => `<li><a href="${section.file}${section.anchor ? `#${escapeXml(section.anchor)}` : ''}">${escapeXml(section.title)}</a></li>`).join('\n')}</ol>`
  }
  return `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>${escapeXml(title)}</title></head><body><nav data-type="toc" epub:type="toc" id="toc"><h1>Contents</h1>${list}</nav></body></html>`
}

function ncxXml(navHtml, identifier, title) {
  // Derive navPoints from the nav's anchors in order (flat is enough for EPUB2 readers).
  const points = [...navHtml.matchAll(/<a href="([^"]+)">([^<]*)<\/a>/g)]
  const body = points.map((match, index) => (
    `<navPoint id="np${index + 1}" playOrder="${index + 1}"><navLabel><text>${match[2]}</text></navLabel><content src="${match[1]}"/></navPoint>`
  )).join('\n')
  return `<?xml version="1.0" encoding="utf-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head><meta name="dtb:uid" content="${escapeXml(identifier)}"/></head><docTitle><text>${escapeXml(title)}</text></docTitle><navMap>
${body}
</navMap></ncx>`
}

/**
 * Build every file of the EPUB as { path, data } (strings or Uint8Arrays).
 */
// The library's details for the book, written into the OPF: standard fields
// every reader understands, and the whole Pages record under pages:book so
// another Pages install imports the book exactly as it was.
export function opfBookMetadata(metadata) {
  if (!metadata) return ''
  const out = []
  if (metadata.description) out.push(`<dc:description>${escapeXml(metadata.description)}</dc:description>`)
  if (metadata.publisher) out.push(`<dc:publisher>${escapeXml(metadata.publisher)}</dc:publisher>`)
  if (metadata.date) out.push(`<dc:date>${escapeXml(String(metadata.date))}</dc:date>`)
  for (const subject of metadata.subjects || []) out.push(`<dc:subject>${escapeXml(subject)}</dc:subject>`)
  if (metadata.series) {
    out.push(`<meta property="belongs-to-collection" id="series">${escapeXml(metadata.series)}</meta><meta refines="#series" property="collection-type">series</meta>`)
    if (metadata.seriesIndex) out.push(`<meta refines="#series" property="group-position">${escapeXml(String(metadata.seriesIndex))}</meta>`)
    out.push(`<meta name="calibre:series" content="${escapeXml(metadata.series)}"/>`)
    if (metadata.seriesIndex) out.push(`<meta name="calibre:series_index" content="${escapeXml(String(metadata.seriesIndex))}"/>`)
  }
  if (metadata.pagesBook) out.push(`<meta name="pages:book" content="${escapeXml(JSON.stringify(metadata.pagesBook))}"/>`)
  return out.join('')
}

export function buildEpubEntries(doc, book, { title, author, language = 'en', identifier, metadata = null } = {}) {
  const imageMime = new Map([...doc.images].map(([key, image]) => [key, image.mime]))
  const coverSection = book.sections.find((section) => section.type === 'cover')
  const coverKey = coverSection?.blocks?.[0]?.image?.key || null
  book.linksByPage = new Map(doc.pages.map((page) => [page.number, page.links]))
  book.pageViews = new Map(doc.pages.map((page) => [page.number, page.view]))
  const finalTitle = title || doc.meta.title || 'Untitled'
  const finalAuthor = author || doc.meta.author || ''
  const id = identifier || `urn:uuid:${randomUuid()}`
  const { files, sections } = renderEpubFiles(book, { title: finalTitle, author: finalAuthor, language, identifier: id, coverKey, imageMime })
  // A PDF whose font had no text for its ff/fi/fl ligatures left gaps in the
  // words ("di erent"): put the letters back, in a book that has the defect.
  const bookText = files.map((file) => file.html.replace(/<[^>]+>/g, ' ')).join(' ')
  if (hasLigatureGaps(bookText)) {
    for (const file of files) {
      file.html = repairLigaturesInHtml(file.html)
      file.title = repairLigatures(file.title || '')
    }
    for (const section of sections) if (section.title) section.title = repairLigatures(section.title)
  }

  const entries = []
  const manifest = []
  const spine = []
  files.forEach((file, index) => {
    entries.push({ path: `OEBPS/${file.name}`, data: `${XHTML_HEAD(file.title)}\n${file.html}\n</body></html>` })
    const itemId = `s${index}`
    manifest.push(`<item id="${itemId}" href="${file.name}" media-type="application/xhtml+xml"/>`)
    spine.push(`<itemref idref="${itemId}"/>`)
  })
  const nav = navXhtml(sections, doc.outline || [], finalTitle)
  entries.push({ path: 'OEBPS/nav.xhtml', data: nav })
  entries.push({ path: 'OEBPS/toc.ncx', data: ncxXml(nav, id, finalTitle) })
  entries.push({ path: 'OEBPS/style.css', data: EPUB_CSS })
  // Only the images the book actually uses.
  const used = new Set()
  for (const file of files) for (const match of file.html.matchAll(/src="images\/([^".]+)\./g)) used.add(match[1])
  for (const [key, image] of doc.images) {
    if (!used.has(key)) continue
    const href = imageHref(key, imageMime)
    entries.push({ path: `OEBPS/${href}`, data: image.bytes })
    manifest.push(`<item id="${key}" href="${href}" media-type="${image.mime}"${key === coverKey ? ' properties="cover-image"' : ''}/>`)
  }
  manifest.push('<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>')
  manifest.push('<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>')
  manifest.push('<item id="css" href="style.css" media-type="text/css"/>')
  const modified = new Date().toISOString().replace(/\.\d+Z$/, 'Z')
  const opf = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="pub-id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="pub-id">${escapeXml(id)}</dc:identifier><dc:title>${escapeXml(finalTitle)}</dc:title>${finalAuthor ? `<dc:creator>${escapeXml(finalAuthor)}</dc:creator>` : ''}<dc:language>${escapeXml(language || 'en')}</dc:language>${opfBookMetadata(metadata)}<meta property="dcterms:modified">${modified}</meta>${coverKey ? `<meta name="cover" content="${coverKey}"/>` : ''}<meta name="generator" content="Pages PDF to EPUB ${PDF_EPUB_VERSION}"/></metadata><manifest>
${manifest.join('\n')}
</manifest><spine toc="ncx">
${spine.join('\n')}
</spine></package>`
  entries.push({ path: 'OEBPS/content.opf', data: opf })
  entries.push({ path: 'META-INF/container.xml', data: '<?xml version="1.0" encoding="utf-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>' })
  return { entries, title: finalTitle, author: finalAuthor, sectionPages: sections.map((section) => section.firstPage) }
}

function randomUuid() {
  try { return globalThis.crypto.randomUUID() } catch {}
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
  })
}

export async function packageEpub(entries, JSZip) {
  const zip = new JSZip()
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' })
  for (const entry of entries) {
    const isImage = entry.data instanceof Uint8Array
    zip.file(entry.path, entry.data, { compression: isImage ? 'STORE' : 'DEFLATE' })
  }
  return zip.generateAsync({ type: 'uint8array', mimeType: 'application/epub+zip' })
}
