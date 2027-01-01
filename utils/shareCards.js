// Story-sized (9:16) share cards, drawn on a canvas.
//
// Every card is laid out on a 360 x 640 grid and scaled up, so the preview in
// ShareCardSheet and the exported 1080 x 1920 image are the same drawing.
// Instagram and WhatsApp put their own controls over roughly the top 70 and
// bottom 76 units, so text and the logo stay between them.
//
// Designs and the cards that were not chosen: design-assets/share-cards.html.

export const CARD_WIDTH = 360
export const CARD_HEIGHT = 640

// `styles`: offers the three backgrounds in CARD_STYLES. `colors`: the reader
// can set its background and text colour.
export const SHARE_CARDS = Object.freeze({
  classic: { label: 'Classic', styles: true },
  quote: { label: 'Big Quote', styles: true },
  finished: { label: 'Finished' },
  pages: { label: 'Every Page', colors: true },
  week: { label: 'Reading Week', colors: true },
})

// The card offered for a book on its own, from Share as Card.
export const BOOK_CARDS = Object.freeze([{ id: 'classic', label: SHARE_CARDS.classic.label, data: {} }])

const FONT = '"General Sans", "DM Sans", system-ui, sans-serif'
const font = (size, weight = 400) => `${weight} ${size}px ${FONT}`
const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

// ── Colours from the cover ──────────────────────────────────────────────────

// deep / mid / tint / accent, from RGBA pixels. The strongest hue sets the
// family; a clearly different second hue, when the cover has one, becomes the
// accent. Lightness is fixed per role, so text stays readable on any cover.
export function paletteFromPixels(pixels) {
  const bins = Array.from({ length: 24 }, () => ({ weight: 0, x: 0, y: 0, saturation: 0 }))
  let colourful = 0
  let count = 0
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue
    count += 1
    const r = pixels[i] / 255
    const g = pixels[i + 1] / 255
    const b = pixels[i + 2] / 255
    const max = Math.max(r, g, b)
    const min = Math.min(r, g, b)
    const chroma = max - min
    if (chroma < 0.1) continue
    let hue
    if (max === r) hue = ((g - b) / chroma + 6) % 6
    else if (max === g) hue = (b - r) / chroma + 2
    else hue = (r - g) / chroma + 4
    const angle = (hue * Math.PI) / 3
    const bin = bins[Math.floor(hue * 4) % 24]
    const light = (max + min) / 2
    bin.weight += chroma
    bin.x += Math.cos(angle) * chroma
    bin.y += Math.sin(angle) * chroma
    bin.saturation += (chroma / (1 - Math.abs(2 * light - 1) || 1)) * chroma
    colourful += chroma
  }

  // Black, white and grey covers get a neutral family.
  if (!count || colourful / count < 0.025) {
    return { deep: 'hsl(250 6% 13%)', mid: 'hsl(250 5% 32%)', tint: 'hsl(250 12% 94%)', accent: 'hsl(250 8% 78%)' }
  }

  const hueOf = (bin) => Math.round(((Math.atan2(bin.y, bin.x) * 180) / Math.PI + 360) % 360)
  const main = bins.reduce((best, bin, index) => (bin.weight > bins[best].weight ? index : best), 0)
  let second = -1
  bins.forEach((bin, index) => {
    const apart = Math.min(Math.abs(index - main), 24 - Math.abs(index - main))
    if (apart > 2 && bin.weight > bins[main].weight * 0.18 && (second < 0 || bin.weight > bins[second].weight)) second = index
  })
  const hue = hueOf(bins[main])
  const saturation = Math.round(clamp((bins[main].saturation / bins[main].weight) * 80, 26, 62))
  const accentHue = second < 0 ? hue : hueOf(bins[second])
  return {
    deep: `hsl(${hue} ${Math.round(saturation * 0.75)}% 12%)`,
    mid: `hsl(${hue} ${saturation}% 30%)`,
    tint: `hsl(${hue} ${Math.min(50, saturation)}% 93%)`,
    accent: `hsl(${accentHue} 78% 70%)`,
  }
}

// ── Backgrounds and custom colours ──────────────────────────────────────────

// The three backgrounds of the book and quote cards: the cover's colour, that
// colour fading to black, and black.
export const CARD_STYLES = Object.freeze([
  { id: 'solid', label: 'Cover colour' },
  { id: 'gradient', label: 'Gradient' },
  { id: 'black', label: 'Black' },
])
const BLACK = '#0b0b0c'
export const styleBackground = (style, colors) => ({
  gradient: `linear-gradient(${colors.mid}, ${BLACK})`,
  black: BLACK,
}[style] || colors.mid)

export function hslToHex(hue, saturation, lightness) {
  const s = saturation / 100
  const l = lightness / 100
  const channel = (n) => {
    const k = (n + hue / 30) % 12
    const value = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))
    return Math.round(value * 255).toString(16).padStart(2, '0')
  }
  return `#${channel(0)}${channel(8)}${channel(4)}`
}

// The palette's own `hsl(h s% l%)` strings as hex; hex passes through.
export function toHex(color) {
  const parts = /^hsl\((\d+) (\d+)% (\d+)%\)$/.exec(color)
  return parts ? hslToHex(Number(parts[1]), Number(parts[2]), Number(parts[3])) : color
}

// WCAG contrast, 1 (the same) to 21 (black on white).
export function contrast(first, second) {
  const luminance = (color) => {
    const hex = toHex(color).slice(1)
    const [r, g, b] = [0, 2, 4].map((at) => {
      const value = parseInt(hex.slice(at, at + 2), 16) / 255
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const [light, dark] = [luminance(first), luminance(second)].sort((a, b) => b - a)
  return (light + 0.05) / (dark + 0.05)
}

export const readableOn = (background) => (contrast('#ffffff', background) >= contrast('#111111', background) ? '#ffffff' : '#111111')

// What a reading card is drawn with before the reader changes anything.
export const defaultCardColors = (id, colors) => (id === 'week'
  ? { background: toHex(colors.tint), text: toHex(colors.deep) }
  : { background: toHex(colors.deep), text: toHex(colors.tint) })

// Swatches for a reading card: the book's own colours first, then a fixed set.
export const colorChoices = (colors) => [...new Set([
  colors.deep, colors.mid, colors.accent, colors.tint,
  '#ffffff', '#0b0b0c', '#e5383b', '#f77f00', '#ffd60a', '#2a9d5c', '#1d9bf0', '#7b2ff7', '#ff5fa2',
].map(toHex))]

// ── Text ────────────────────────────────────────────────────────────────────

// Break text into lines no wider than maxWidth. A word that is too long on its
// own (or a script without spaces) breaks between characters. Text past
// maxLines ends in an ellipsis.
export function wrapText(measure, text, maxWidth, maxLines = Infinity) {
  const lines = []
  let line = ''
  const push = () => { if (line) lines.push(line); line = '' }
  for (const word of String(text || '').trim().split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word
    if (measure(next) <= maxWidth) { line = next; continue }
    push()
    if (measure(word) <= maxWidth) { line = word; continue }
    for (const char of word) {
      if (line && measure(line + char) > maxWidth) push()
      line += char
    }
  }
  push()
  if (lines.length <= maxLines) return lines
  const kept = lines.slice(0, maxLines)
  let last = kept[maxLines - 1]
  while (last && measure(`${last}…`) > maxWidth) last = last.slice(0, -1)
  kept[maxLines - 1] = `${last.replace(/[\s,;:.]+$/, '')}…`
  return kept
}

// Draws wrapped text from the top edge `y` and returns the height it took.
const drawText = (ctx, text, { x, y, width, size, weight = 400, leading = 1.35, lines = Infinity, color, align = 'left', alpha = 1 }) => {
  ctx.save()
  ctx.font = font(size, weight)
  ctx.fillStyle = color
  ctx.globalAlpha = alpha
  ctx.textAlign = align
  ctx.textBaseline = 'alphabetic'
  const rows = wrapText((value) => ctx.measureText(value).width, text, width, lines)
  const step = size * leading
  rows.forEach((row, index) => ctx.fillText(row, x, y + index * step + step / 2 + size * 0.34))
  ctx.restore()
  return rows.length * step
}

// The largest size, from max down to min, at which the text fits the box.
const fitText = (ctx, text, { width, height, max, min, weight, leading }) => {
  for (let size = max; size > min; size -= 1) {
    ctx.font = font(size, weight)
    const rows = wrapText((value) => ctx.measureText(value).width, text, width)
    if (rows.length * size * leading <= height) return { size, lines: Infinity }
  }
  return { size: min, lines: Math.max(1, Math.floor(height / (min * leading))) }
}

// ── Shapes and pictures ─────────────────────────────────────────────────────

const fillRound = (ctx, x, y, width, height, radius, color, alpha = 1) => {
  ctx.globalAlpha = alpha
  ctx.beginPath()
  ctx.roundRect(x, y, width, height, radius)
  ctx.fillStyle = color
  ctx.fill()
  ctx.globalAlpha = 1
}

const sourceSize = (image) => ({
  width: image.naturalWidth || image.width || 2,
  height: image.naturalHeight || image.height || 3,
})

const drawCover = (ctx, image, x, y, width, height, radius, shadow = false) => {
  if (shadow) {
    ctx.save()
    // Shadows ignore the canvas transform, so they are scaled by hand.
    const scale = ctx.getTransform().a
    ctx.shadowColor = 'rgba(0, 0, 0, 0.38)'
    ctx.shadowBlur = 40 * scale
    ctx.shadowOffsetY = 18 * scale
    fillRound(ctx, x, y, width, height, radius, '#000')
    ctx.restore()
  }
  const source = sourceSize(image)
  const scale = Math.max(width / source.width, height / source.height)
  const cropWidth = width / scale
  const cropHeight = height / scale
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(x, y, width, height, radius)
  ctx.clip()
  ctx.drawImage(image, (source.width - cropWidth) / 2, (source.height - cropHeight) / 2, cropWidth, cropHeight, x, y, width, height)
  ctx.restore()
}

const LOGO = { width: 27, height: 30, gap: 7, size: 16 }
const logoWidth = (ctx) => {
  ctx.font = font(LOGO.size, 600)
  return LOGO.width + LOGO.gap + ctx.measureText('Pages').width
}
// The Pages logo (public/images/P Logo.png, 500 px with a wide margin that is
// cropped away here) and the name beside it.
const drawLogo = (ctx, logo, x, y, color, align = 'left') => {
  const width = logoWidth(ctx)
  const left = align === 'right' ? x - width : x
  if (logo) {
    const unit = sourceSize(logo).width / 500
    ctx.drawImage(logo, 68 * unit, 46 * unit, 364 * unit, 408 * unit, left, y, LOGO.width, LOGO.height)
  }
  drawText(ctx, 'Pages', { x: left + LOGO.width + LOGO.gap, y: y + 4, width: 200, size: LOGO.size, weight: 600, color })
}

// Cover, title, author and logo in a row, at the foot of the reading cards.
const drawFooter = (ctx, { cover, logo, title, author }, y, color) => {
  drawCover(ctx, cover, 28, y, 60, 90, 4)
  const width = 304 - 60 - 14 - 12 - logoWidth(ctx)
  const height = drawText(ctx, title, { x: 102, y, width, size: 18, weight: 600, leading: 1.12, lines: 3, color })
  drawText(ctx, author, { x: 102, y: y + height + 3, width, size: 14, lines: 1, color, alpha: 0.78 })
  drawLogo(ctx, logo, 332, y, color, 'right')
}

const background = (ctx, color) => {
  ctx.fillStyle = color
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT)
}

// Paints the chosen background and returns the colour for panels on top of it.
const styledBackground = (ctx, style, colors) => {
  if (style === 'black') {
    background(ctx, BLACK)
    return colors.mid
  }
  if (style === 'gradient') {
    const gradient = ctx.createLinearGradient(0, 0, 0, CARD_HEIGHT)
    gradient.addColorStop(0, colors.mid)
    gradient.addColorStop(1, BLACK)
    background(ctx, gradient)
    return colors.deep
  }
  background(ctx, colors.mid)
  return colors.deep
}

// ── The cards ───────────────────────────────────────────────────────────────

const drawClassic = (ctx, data, colors) => {
  const panel = styledBackground(ctx, data.style, colors)
  const source = sourceSize(data.cover)
  // The cover keeps its own shape within reason, so little of it is cropped.
  const coverHeight = 234 / clamp(source.width / source.height, 0.64, 1)
  ctx.font = font(21, 600)
  const titleLines = wrapText((value) => ctx.measureText(value).width, data.title, 234, 2).length
  const titleHeight = titleLines * 21 * 1.1
  const height = 16 + coverHeight + 14 + titleHeight + 3 + 20 + 14 + LOGO.height + 16
  let y = (CARD_HEIGHT - height) / 2
  fillRound(ctx, 47, y, 266, height, 16, panel)
  y += 16
  drawCover(ctx, data.cover, 63, y, 234, coverHeight, 6)
  y += coverHeight + 14
  drawText(ctx, data.title, { x: 63, y, width: 234, size: 21, weight: 600, leading: 1.1, lines: 2, color: colors.tint })
  y += titleHeight + 3
  drawText(ctx, data.author, { x: 63, y, width: 234, size: 15, lines: 1, color: colors.tint, alpha: 0.78 })
  drawLogo(ctx, data.logo, 63, y + 34, colors.tint)
}

const drawQuote = (ctx, data, colors) => {
  const panel = styledBackground(ctx, data.style, colors)
  drawCover(ctx, data.cover, 28, 74, 44, 66, 4)
  ctx.font = font(16, 600)
  const titleLines = wrapText((value) => ctx.measureText(value).width, data.title, 248, 2).length
  const headerTop = 74 + (66 - titleLines * 18 - 21) / 2
  drawText(ctx, data.title, { x: 84, y: headerTop, width: 248, size: 16, weight: 600, leading: 1.125, lines: 2, color: colors.tint })
  drawText(ctx, data.author, { x: 84, y: headerTop + titleLines * 18 + 1, width: 248, size: 15, lines: 1, color: colors.tint, alpha: 0.78 })

  const top = 168
  const bottom = 512
  const quote = { width: 306, height: data.note ? 196 : bottom - top, max: 42, min: 15, weight: 600, leading: 1.18 }
  const fitted = fitText(ctx, data.quote, quote)
  const used = drawText(ctx, data.quote, { ...quote, ...fitted, x: 28, y: top, color: colors.tint })

  if (data.note) {
    const noteTop = top + used + 20
    const box = { width: 272, height: bottom - noteTop - 32, max: 18, min: 13, weight: 400, leading: 1.4 }
    const note = fitText(ctx, data.note, box)
    ctx.font = font(note.size, box.weight)
    const rows = wrapText((value) => ctx.measureText(value).width, data.note, box.width, note.lines).length
    fillRound(ctx, 28, noteTop, 304, rows * note.size * box.leading + 32, 14, panel)
    drawText(ctx, data.note, { ...box, ...note, x: 44, y: noteTop + 16, color: colors.tint })
  }
  drawLogo(ctx, data.logo, 28, 530, colors.tint)
}

const drawFinished = (ctx, data, colors) => {
  background(ctx, colors.tint)
  drawCover(ctx, data.cover, 70, 80, 220, 330, 6, true)

  // The seal: the words run once round the ring, evenly spaced.
  const cx = 278
  const cy = 380
  ctx.beginPath()
  ctx.arc(cx, cy, 67, 0, Math.PI * 2)
  ctx.fillStyle = colors.accent
  ctx.fill()
  const words = [...`${data.finishedLabel ? `Finished ${data.finishedLabel}` : 'Finished reading'} on Pages `]
  ctx.save()
  ctx.fillStyle = colors.deep
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  const ring = 2 * Math.PI * 49
  let size = 16
  let widths
  do {
    ctx.font = font(size, 600)
    widths = words.map((char) => ctx.measureText(char).width)
    size -= 0.5
  } while (widths.reduce((sum, width) => sum + width, 0) > ring && size > 7)
  const gap = (ring - widths.reduce((sum, width) => sum + width, 0)) / words.length
  let travelled = 0
  words.forEach((char, index) => {
    const middle = travelled + widths[index] / 2
    travelled += widths[index] + gap
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate((middle / ring) * Math.PI * 2 - Math.PI / 2)
    ctx.fillText(char, 0, -49)
    ctx.restore()
  })
  ctx.strokeStyle = colors.deep
  ctx.lineWidth = 9
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(cx - 22, cy + 1)
  ctx.lineTo(cx - 7, cy + 16)
  ctx.lineTo(cx + 22, cy - 16)
  ctx.stroke()
  ctx.restore()

  const height = drawText(ctx, data.title, { x: 28, y: 462, width: 304, size: 24, weight: 600, leading: 1.1, lines: 2, color: colors.deep })
  drawText(ctx, data.author, { x: 28, y: 465 + height, width: 304, size: 15, lines: 1, color: colors.deep, alpha: 0.78 })
  const facts = [
    data.pages ? `${data.pages} pages` : '',
    data.timeLabel || '',
  ].filter(Boolean).join(', ')
  if (facts) drawText(ctx, facts, { x: 28, y: 538, width: 200, size: 15, lines: 1, color: colors.deep })
  drawLogo(ctx, data.logo, 332, 533, colors.deep, 'right')
}

// How many blocks the Every Page card draws, how many are filled, and what its
// heading says. A book without a page count gets 100 blocks, one per percent.
export function pageBlocks({ pages = 0, progress = 0 }) {
  const percent = clamp(Number(progress) || 0, 0, 100)
  const total = Math.max(0, Math.round(Number(pages) || 0))
  if (!total) return { count: 100, filled: Math.round(percent), heading: `${Math.round(percent)}% read` }
  // Never call an unfinished book complete because of rounding.
  const read = percent >= 100 ? total : Math.min(total - 1, Math.round((total * percent) / 100))
  const count = Math.min(total, 1400)
  return {
    count,
    filled: Math.round((read / total) * count),
    heading: percent >= 100 ? `All ${total} pages` : `${read} of ${total} pages`,
  }
}

// Custom colours, when the reader picked them: one for the background and one
// for everything on it, with the quieter parts as a faint version of the text.
const drawPages = (ctx, data, colors) => {
  const { custom } = data
  const text = custom?.text || colors.tint
  background(ctx, custom?.background || colors.deep)
  const { count, filled, heading } = pageBlocks(data)
  drawText(ctx, heading, { x: 28, y: 72, width: 304, size: 30, weight: 600, leading: 1.1, lines: 1, color: text })
  drawText(ctx, data.progress >= 100 ? 'Finished' : 'Reading now', { x: 28, y: 110, width: 304, size: 16, lines: 1, color: text })

  // The widest blocks whose rows still fit above the footer.
  const room = 290
  let columns = 9
  let gap
  let width
  let height
  do {
    columns += 1
    gap = columns > 26 ? 2 : 3
    width = (304 - (columns - 1) * gap) / columns
    height = width * 0.92
  } while (Math.ceil(count / columns) * (height + gap) > room && columns < 60)
  for (let index = 0; index < count; index += 1) {
    const x = 28 + (index % columns) * (width + gap)
    const y = 150 + Math.floor(index / columns) * (height + gap)
    const read = index < filled
    const radius = Math.min(3, width / 4)
    if (custom) fillRound(ctx, x, y, width, height, radius, text, read ? 1 : 0.22)
    else fillRound(ctx, x, y, width, height, radius, read ? colors.accent : colors.mid)
  }
  drawFooter(ctx, data, 468, text)
}

const drawWeek = (ctx, data, colors) => {
  const { custom } = data
  const text = custom?.text || colors.deep
  background(ctx, custom?.background || colors.tint)
  drawText(ctx, data.weekLabel, { x: 28, y: 72, width: 304, size: 42, weight: 600, leading: 1.05, lines: 1, color: text })
  drawText(ctx, 'with this book in the last 7 days', { x: 28, y: 122, width: 304, size: 17, lines: 1, color: text })

  const days = data.week || []
  const peak = Math.max(1, ...days.map((day) => day.minutes))
  const base = 412
  const step = 311 / 7
  days.forEach((day, index) => {
    const x = 28 + index * step
    const height = day.minutes ? Math.max(8, (day.minutes / peak) * 206) : 4
    const radius = Math.min(6, height / 2)
    if (custom) fillRound(ctx, x, base - height, step - 7, height, radius, text, day.minutes ? 1 : 0.3)
    else fillRound(ctx, x, base - height, step - 7, height, radius, day.minutes ? colors.mid : colors.accent)
    const center = x + (step - 7) / 2
    if (day.minutes) drawText(ctx, String(day.minutes), { x: center, y: base - height - 21, width: step, size: 13, lines: 1, color: text, align: 'center' })
    drawText(ctx, day.label, { x: center, y: base + 6, width: step + 4, size: 13, lines: 1, color: text, align: 'center' })
  })

  fillRound(ctx, 0, 450, CARD_WIDTH, CARD_HEIGHT - 450, 0, custom ? text : colors.accent, custom ? 0.14 : 1)
  drawFooter(ctx, data, 470, text)
}

const DRAW = { classic: drawClassic, quote: drawQuote, finished: drawFinished, pages: drawPages, week: drawWeek }

// Draws card `id` over the whole canvas behind `ctx`.
export function drawShareCard(ctx, id, data, colors) {
  const draw = DRAW[id]
  if (!draw) throw new Error(`Unknown share card: ${id}`)
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.scale(ctx.canvas.width / CARD_WIDTH, ctx.canvas.height / CARD_HEIGHT)
  ctx.imageSmoothingQuality = 'high'
  draw(ctx, data, colors)
  ctx.restore()
}
