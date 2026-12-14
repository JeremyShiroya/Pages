import { pagesBookFromOpf } from '~/utils/bookCarry.js'
import JSZip from 'jszip'
import { isRenderableSection } from '~/composables/useTTS'
import { sanitizeBookHtml } from '~/composables/useHtmlSanitizer'
import { extractSectionTitle } from '~/composables/useBookChapters'

function parseXml(text) {
  return new DOMParser().parseFromString(text, 'application/xml')
}

// EPUB content is XHTML, but plenty of files are not well-formed XML (an
// undeclared &nbsp;, a stray <br>). Strict XML parsing stops at the first error
// and returns a truncated document, silently cutting the chapter short — so on
// any parse error the file is read again with the forgiving HTML parser.
function parseXhtml(text) {
  const doc = parseXml(text)
  if (!doc.getElementsByTagName('parsererror').length) return doc
  return new DOMParser().parseFromString(text, 'text/html')
}

// One title rule for the whole app: the reader and the book page use
// extractSectionTitle, so the importer does too ("Page N" means "no title").
export function inferEpubSectionTitle(html) {
  const title = extractSectionTitle(html, 0)
  return /^Page \d+$/i.test(title) ? null : title
}

// Walk up from a TOC anchor to the outermost element it opens, so a split
// lands before the whole heading block rather than inside a paragraph.
function hoistAnchor(node, body) {
  let current = node
  while (current.parentNode && current.parentNode !== body) {
    const parent = current.parentNode
    const first = Array.from(parent.childNodes).find((child) => (
      child.nodeType === 1 || (child.nodeType === 3 && child.textContent.trim())
    ))
    if (first !== current) break
    current = parent
  }
  return current
}

// Split one spine file at the TOC's #fragment targets. Many EPUBs (Gutenberg,
// Calibre conversions) put several chapters — or the whole book — in one file;
// taking one TOC title per file collapsed those books to one or two chapters.
// Range.cloneContents keeps each piece's wrapping elements, so classes and
// styles still apply. Returns [{ html, title }] in reading order.
// A copy of `parent` holding only the content from `start` (inclusive) to
// `end` (exclusive), with every wrapping element kept. Hand-rolled rather than
// Range.cloneContents, which some DOM implementations return empty for XML.
const FOLLOWING = 4
function cloneSlice(parent, start, end) {
  const out = parent.cloneNode(false)
  for (const child of Array.from(parent.childNodes)) {
    const holdsEnd = !!end && child !== end && child.contains(end)
    if (end && !holdsEnd && (child === end || end.compareDocumentPosition(child) & FOLLOWING)) break
    const holdsStart = !!start && child !== start && child.contains(start)
    const beforeStart = !!start && !holdsStart && child !== start && !(start.compareDocumentPosition(child) & FOLLOWING)
    if (beforeStart) continue
    if (holdsStart || holdsEnd) out.appendChild(cloneSlice(child, holdsStart ? start : null, holdsEnd ? end : null))
    else out.appendChild(child.cloneNode(true))
  }
  return out
}

function splitBodyAtAnchors(doc, body, entries, fileTitle) {
  const whole = [{ html: body.innerHTML, title: fileTitle ?? entries[0]?.title ?? null }]
  const fragmentEntries = entries.filter((entry) => entry.fragment)
  if (!fragmentEntries.length) return whole

  const byId = new Map()
  body.querySelectorAll('[id], a[name]').forEach((element) => {
    for (const key of [element.getAttribute('id'), element.getAttribute('name')]) {
      if (key && !byId.has(key)) byId.set(key, element)
    }
  })
  const targets = []
  const seen = new Set()
  for (const entry of fragmentEntries) {
    const element = byId.get(entry.fragment)
    if (!element) continue
    const node = hoistAnchor(element, body)
    if (seen.has(node)) continue
    seen.add(node)
    targets.push({ node, title: entry.title })
  }
  if (!targets.length) return whole
  // DOCUMENT_POSITION_FOLLOWING = 4
  targets.sort((a, b) => (a.node.compareDocumentPosition(b.node) & 4 ? -1 : 1))

  const pieces = [{ html: cloneSlice(body, null, targets[0].node).innerHTML, title: fileTitle ?? null }]
  targets.forEach((target, index) => {
    const end = targets[index + 1]?.node || null
    pieces.push({ html: cloneSlice(body, target.node, end).innerHTML, title: target.title })
  })
  // An empty lead (the first chapter starts the file) hands its file-level
  // title to nobody; the first chapter keeps its own TOC title.
  return pieces
}

// Resolve a relative path against a base file path (POSIX-style)
function resolvePath(basePath, relPath) {
  if (!relPath) return basePath
  if (/^[a-z][a-z0-9+\-.]*:/i.test(relPath) || relPath.startsWith('#')) return relPath
  const base = basePath.split('/')
  base.pop() // remove filename, keep directory
  for (const seg of relPath.split('/')) {
    if (seg === '..') base.pop()
    else if (seg !== '.') base.push(seg)
  }
  return base.join('/')
}

// Uint8Array → base64 data URL
function toDataUrl(bytes, mime) {
  // btoa in chunks to avoid call-stack overflow on large images
  const CHUNK = 8192
  let binary = ''
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  }
  return `data:${mime};base64,${btoa(binary)}`
}

// Replace url(...) references in CSS with data URLs (for background images etc.)
function inlineCssUrls(css, cssZipPath, imageMap) {
  return css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (match, q, src) => {
    if (src.startsWith('data:') || /^https?:/.test(src)) return match
    const resolved = resolvePath(cssZipPath, decodeURIComponent(src))
    const url = imageMap[resolved]
    return url ? `url("${url}")` : match
  })
}

// ── Lightweight CSS scoper ─────────────────────────────────────────────────
// Prefixes every selector with `scope` so EPUB styles don't bleed into the
// reader's own UI.  Handles: regular rules, @media/@supports (recursive),
// @font-face/@keyframes (pass-through), @charset/@import (pass-through).

const PASSTHROUGH_AT = new Set([
  'font-face', 'keyframes', '-webkit-keyframes', '-moz-keyframes',
  'counter-style', 'page', 'viewport',
])

function scopeCss(css, scope) {
  let out = ''
  let i = 0
  const len = css.length

  while (i < len) {
    // Whitespace
    if (/\s/.test(css[i])) { out += css[i++]; continue }

    // Comment  /* ... */
    if (css.slice(i, i + 2) === '/*') {
      const end = css.indexOf('*/', i + 2)
      if (end < 0) break
      out += css.slice(i, end + 2); i = end + 2; continue
    }

    // At-rule
    if (css[i] === '@') {
      const atm = css.slice(i).match(/^@([\w-]+)/)
      const atName = (atm?.[1] || '').toLowerCase()

      const semi = css.indexOf(';', i)
      const brace = css.indexOf('{', i)

      // Statement at-rules: @charset, @import, @namespace (end with ;)
      if (semi >= 0 && (brace < 0 || semi < brace)) {
        out += css.slice(i, semi + 1); i = semi + 1; continue
      }
      if (brace < 0) break

      const header = css.slice(i, brace) // e.g. "@media screen and (...)"

      if (PASSTHROUGH_AT.has(atName)) {
        // Pass the whole block through unchanged
        const block = readBlock(css, brace)
        out += header + block.text; i = brace + block.len; continue
      }

      // @media, @supports: recurse into inner rules
      const block = readBlock(css, brace)
      out += header + '{' + scopeCss(block.inner, scope) + '}'; i = brace + block.len; continue
    }

    // Regular rule: find selector → block
    const brace = css.indexOf('{', i)
    if (brace < 0) break

    // Skip stray characters (closing brace from broken CSS, etc.)
    let stray = i
    while (stray < brace && css[stray] !== '}') stray++
    if (stray < brace) { out += css[i++]; continue }

    const rawSel = css.slice(i, brace).trim()
    if (!rawSel) { out += css[i++]; continue }

    const scopedSel = rawSel.split(',').map(s => {
      s = s.trim()
      if (!s) return s
      // Replace bare html/body with scope class
      if (/^(html|body)$/.test(s)) return scope
      s = s.replace(/\b(html|body)\b/g, scope)
      return s.includes(scope) ? s : `${scope} ${s}`
    }).filter(Boolean).join(',\n')

    const block = readBlock(css, brace)
    out += scopedSel + block.text; i = brace + block.len
  }

  return out
}

// Read the block starting at `start` (css[start] must be '{')
function readBlock(css, start) {
  let depth = 0, i = start
  while (i < css.length) {
    if (css[i] === '{') depth++
    else if (css[i] === '}' && --depth === 0) { i++; break }
    i++
  }
  const text = css.slice(start, i)
  return { text, inner: text.slice(1, -1), len: i - start }
}
// ── end CSS scoper ─────────────────────────────────────────────────────────

export async function extractEpub(file) {
  try {
    const ab = await file.arrayBuffer()
    const zip = await JSZip.loadAsync(ab)

    // ── 1. Locate OPF ──────────────────────────────────────────────────────
    const containerXml = await zip.file('META-INF/container.xml').async('string')
    const opfPath = parseXml(containerXml).querySelector('rootfile').getAttribute('full-path')
    if (!opfPath || opfPath.includes('..')) {
      throw new Error('Invalid EPUB: suspicious OPF path')
    }
    const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : ''

    // ── 2. Parse OPF manifest ──────────────────────────────────────────────
    const opfXml = await zip.file(opfPath).async('string')
    const opfDoc = parseXml(opfXml)

    // Dublin Core book metadata — lets auto-import name books properly
    // instead of falling back to the file name.
    const DC_NS = 'http://purl.org/dc/elements/1.1/'
    const dcValue = (tag) => {
      const byNs = opfDoc.getElementsByTagNameNS?.(DC_NS, tag)?.[0]?.textContent
      const byPrefix = opfDoc.getElementsByTagName(`dc:${tag}`)?.[0]?.textContent
      return (byNs || byPrefix || '').replace(/\s+/g, ' ').trim() || null
    }
    const bookTitle = dcValue('title')
    const bookAuthor = dcValue('creator')
    // A book converted by Pages carries its whole library record, so another
    // install imports it with the same details (see utils/bookCarry.js).
    const pagesBook = pagesBookFromOpf([...opfDoc.getElementsByTagName('meta')]
      .find((el) => el.getAttribute('name') === 'pages:book')?.getAttribute('content') || '')

    const manifest = {}
    opfDoc.querySelectorAll('manifest item').forEach(el => {
      manifest[el.getAttribute('id')] = {
        href: el.getAttribute('href') || '',
        mediaType: (el.getAttribute('media-type') || '').toLowerCase(),
        properties: (el.getAttribute('properties') || '').toLowerCase(),
      }
    })

    // ── 3. Load all images as base64 data URLs ─────────────────────────────
    // Key: normalized zip path; value: data URL
    const imageMap = {}
    await Promise.all(
      Object.values(manifest)
        .filter(m => m.mediaType.startsWith('image/'))
        .map(async m => {
          const zipPath = opfDir + decodeURIComponent(m.href)
          const entry = zip.file(zipPath)
          if (!entry) return
          try {
            const bytes = await entry.async('uint8array')
            const url = toDataUrl(bytes, m.mediaType)
            imageMap[zipPath] = url
            // Also store by href relative to opfDir (for url() resolution in CSS)
            imageMap[decodeURIComponent(m.href)] = url
          } catch { /* skip corrupt entries */ }
        })
    )

    // ── 4. Extract cover image ─────────────────────────────────────────────
    let cover = null

    // EPUB3: manifest item with properties="cover-image"
    const coverItem = Object.values(manifest).find(
      m => m.properties.includes('cover-image') && m.mediaType.startsWith('image/')
    )
    if (coverItem) {
      cover = imageMap[opfDir + decodeURIComponent(coverItem.href)] ?? null
    }

    // EPUB2 fallback: <meta name="cover" content="cover-image-id"/>
    if (!cover) {
      const metaEl = opfDoc.querySelector('metadata meta[name="cover"]')
      const coverId = metaEl?.getAttribute('content')
      if (coverId && manifest[coverId]) {
        cover = imageMap[opfDir + decodeURIComponent(manifest[coverId].href)] ?? null
      }
    }

    // Last resort: use the first image in the manifest
    if (!cover) {
      const firstImg = Object.values(manifest).find(m => m.mediaType.startsWith('image/'))
      if (firstImg) cover = imageMap[opfDir + decodeURIComponent(firstImg.href)] ?? null
    }

    // ── 5. Load, inline-url, and scope CSS ────────────────────────────────
    const cssTexts = await Promise.all(
      Object.values(manifest)
        .filter(m => m.mediaType === 'text/css')
        .map(async m => {
          const zipPath = opfDir + decodeURIComponent(m.href)
          const entry = zip.file(zipPath)
          if (!entry) return ''
          let css = await entry.async('string')
          css = inlineCssUrls(css, zipPath, imageMap) // resolve url() to data URLs
          return css
        })
    )
    const rawCss = cssTexts.filter(Boolean).join('\n')
    const scopedCss = rawCss ? scopeCss(rawCss, '.epub-content') : ''

    // ── 6. Spine order ─────────────────────────────────────────────────────
    const spineIds = Array.from(opfDoc.querySelectorAll('spine itemref'))
      .map(el => el.getAttribute('idref'))

    // ── 6b. Parse TOC for real chapter titles (EPUB3 nav or EPUB2 NCX) ────
    // Every TOC entry is kept with its #fragment, keyed by the zip path of the
    // file it points into (resolved against the TOC document's own folder,
    // not the OPF's). A file holding several chapters gets all of them.
    const tocByFile = new Map()
    const tocByBasename = new Map()
    const addTocEntry = (fromZipPath, rawHref, rawTitle) => {
      const title = String(rawTitle || '').replace(/\s+/g, ' ').trim()
      const [file, fragment = ''] = String(rawHref || '').replace(/\\/g, '/').split('#')
      if (!title || !file) return
      let zipPath
      try {
        zipPath = resolvePath(fromZipPath, decodeURIComponent(file))
      } catch {
        zipPath = resolvePath(fromZipPath, file)
      }
      let decodedFragment = fragment
      try { decodedFragment = decodeURIComponent(fragment) } catch {}
      const list = tocByFile.get(zipPath) || []
      if (list.some((entry) => entry.fragment === decodedFragment)) return
      list.push({ fragment: decodedFragment, title })
      tocByFile.set(zipPath, list)
      const base = zipPath.split('/').pop()
      if (!tocByBasename.has(base)) tocByBasename.set(base, list)
    }

    // Try EPUB3 nav document first
    const navManifestItem = Object.values(manifest).find(m => m.properties.includes('nav'))
    if (navManifestItem) {
      const navZipPath = opfDir + decodeURIComponent(navManifestItem.href)
      const navEntry = zip.file(navZipPath)
      if (navEntry) {
        const navHtml = await navEntry.async('string')
        const navDoc = parseXhtml(navHtml)
        const navEls = Array.from(navDoc.querySelectorAll('nav'))
        const tocNav = navEls.find(el =>
          el.getAttribute('epub:type') === 'toc' ||
          el.getAttribute('type') === 'toc' ||
          (el.id || '').toLowerCase() === 'toc' ||
          (el.className || '').toLowerCase().includes('toc')
        ) ?? navEls[0]
        if (tocNav) {
          tocNav.querySelectorAll('a[href]').forEach(a => {
            addTocEntry(navZipPath, a.getAttribute('href'), a.textContent)
          })
        }
      }
    }

    // EPUB2 NCX fallback
    if (!tocByFile.size) {
      const ncxManifestItem = Object.values(manifest).find(m => m.mediaType === 'application/x-dtbncx+xml')
      if (ncxManifestItem) {
        const ncxZipPath = opfDir + decodeURIComponent(ncxManifestItem.href)
        const ncxEntry = zip.file(ncxZipPath)
        if (ncxEntry) {
          const ncxXml = await ncxEntry.async('string')
          const ncxDoc = parseXml(ncxXml)
          ncxDoc.querySelectorAll('navPoint').forEach(np => {
            addTocEntry(
              ncxZipPath,
              np.querySelector('content')?.getAttribute('src') || '',
              np.querySelector('navLabel text')?.textContent || '',
            )
          })
        }
      }
    }

    const tocEntriesFor = (zipPath) => tocByFile.get(zipPath) || tocByBasename.get(zipPath.split('/').pop()) || []
    const hasDedicatedToc = tocByFile.size > 0

    // ── 7. Extract chapters, resolve images ────────────────────────────────
    const chapters = await Promise.all(
      spineIds.map(async idref => {
        const item = manifest[idref]
        if (!item) return []
        const zipPath = opfDir + decodeURIComponent(item.href)
        const entry = zip.file(zipPath)
        if (!entry) return []

        const html = await entry.async('string')
        const doc = parseXhtml(html)
        const body = doc.querySelector('body')
        const tocEntries = tocEntriesFor(zipPath)
        const fileTitle = tocEntries.find((tocEntry) => !tocEntry.fragment)?.title ?? null
        // Never store markup that has not been through the sanitizer.
        if (!body) return [{ html: sanitizeBookHtml(html), title: fileTitle ?? tocEntries[0]?.title ?? null }]

        // Resolve <img src> to data URLs
        body.querySelectorAll('img[src]').forEach(img => {
          const src = img.getAttribute('src')
          if (!src || src.startsWith('data:') || /^https?:/.test(src)) return
          const resolved = resolvePath(zipPath, decodeURIComponent(src))
          if (resolved.includes('..')) return
          const url = imageMap[resolved] ?? imageMap[opfDir + decodeURIComponent(src)]
          if (url) img.setAttribute('src', url)
          // No url found → leave as broken-img placeholder (doesn't cause errors)
        })

        // Resolve SVG <image href> / <image xlink:href>
        body.querySelectorAll('image').forEach(img => {
          for (const attr of ['href', 'xlink:href']) {
            const src = img.getAttribute(attr)
            if (!src || src.startsWith('data:') || /^https?:/.test(src)) continue
            const resolved = resolvePath(zipPath, decodeURIComponent(src))
            if (resolved.includes('..')) continue
            const url = imageMap[resolved]
            if (url) { img.setAttribute(attr, url); break }
          }
        })

        // Scope inline <style> blocks inside chapter bodies
        body.querySelectorAll('style').forEach(styleEl => {
          let css = styleEl.textContent || ''
          css = inlineCssUrls(css, zipPath, imageMap)
          css = scopeCss(css, '.epub-content')
          styleEl.textContent = css
        })

        // Strip epub-internal navigation hrefs (keep link text)
        body.querySelectorAll('a[href]').forEach(a => {
          const href = a.getAttribute('href')
          if (href && !/^(https?:|mailto:)/.test(href)) a.removeAttribute('href')
        })

        return splitBodyAtAnchors(doc, body, tocEntries, fileTitle)
          .map((piece) => ({ html: sanitizeBookHtml(piece.html), title: piece.title }))
      })
    )

    // ── 8. Assemble final self-contained HTML ──────────────────────────────
    // Filter sections and their TOC titles TOGETHER so tocTitles stays
    // index-aligned with the chapter-break sections in the joined content.
    // With a real TOC, a section it does not list has no title (front matter,
    // the second half of a split chapter); without one, titles are inferred.
    const sections = chapters
      .flat()
      .map((section) => ({ html: section.html, title: section.title || (!hasDedicatedToc ? inferEpubSectionTitle(section.html) : null) }))
      .filter(section => isRenderableSection(section.html))
    const bodyHtml = sections.map(section => section.html).join('\n<hr class="chapter-break"/>\n')
    const styleTag = scopedCss ? `<style>${scopedCss}</style>` : ''
    const content = `${styleTag}<div class="epub-content">${bodyHtml}</div>`

    // Estimate page count from plain text length
    const textOnly = bodyHtml.replace(/<[^>]+>/g, '')
    const pages = Math.max(1, Math.round(textOnly.length / 1500))

    return {
      content,
      // Keep the original archive as well as the extracted reading HTML. The
      // archive is what Share needs; rebuilding an EPUB from the rendered
      // chapters would lose its manifest, metadata and embedded resources.
      source: ab,
      pages,
      cover,
      tocTitles: sections.map(section => section.title),
      title: bookTitle,
      author: bookAuthor,
      pagesBook,
    }
  } catch (err) {
    throw new Error(`Failed to parse EPUB: ${err.message}`)
  }
}

// Only the cover, as a data: URL (or null). Same choice as extractEpub —
// cover-image property, then <meta name="cover">, then the first image — but
// reads that one image instead of the whole book. Used to bring back a cover
// whose file was lost (cleared app data, a restore from an older backup).
export async function extractEpubCover(file) {
  try {
    const zip = await JSZip.loadAsync(await file.arrayBuffer())
    const containerXml = await zip.file('META-INF/container.xml')?.async('string')
    const opfPath = containerXml && parseXml(containerXml).querySelector('rootfile')?.getAttribute('full-path')
    if (!opfPath || opfPath.includes('..')) return null
    const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : ''
    const opfDoc = parseXml(await zip.file(opfPath).async('string'))
    const items = {}
    opfDoc.querySelectorAll('manifest item').forEach(el => {
      items[el.getAttribute('id')] = {
        href: el.getAttribute('href') || '',
        mediaType: (el.getAttribute('media-type') || '').toLowerCase(),
        properties: (el.getAttribute('properties') || '').toLowerCase(),
      }
    })
    const images = Object.values(items).filter(m => m.mediaType.startsWith('image/'))
    const metaId = opfDoc.querySelector('metadata meta[name="cover"]')?.getAttribute('content')
    const candidates = [
      images.find(m => m.properties.includes('cover-image')),
      metaId && items[metaId]?.mediaType.startsWith('image/') ? items[metaId] : null,
      images[0],
    ].filter(Boolean)
    for (const item of candidates) {
      const entry = zip.file(opfDir + decodeURIComponent(item.href))
      if (entry) return toDataUrl(await entry.async('uint8array'), item.mediaType)
    }
    return null
  } catch {
    return null
  }
}

export const useEpubExtractor = () => ({ extractEpub })
