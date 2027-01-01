// What colours are on a cover, measured in OKLCH so that equal lightness
// looks equally light. utils/colorDirector.js decides which one to use.

const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const gam = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)

const toLab = (red, green, blue) => {
  const r = lin(red)
  const g = lin(green)
  const b = lin(blue)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

const toLinear = (L, C, h) => {
  const a = C * Math.cos(h)
  const b = C * Math.sin(h)
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
}

// Screen colour, [0-255] x 3. A colour the screen cannot show loses strength
// rather than shifting hue.
export function toRgb({ L, C, h }) {
  let chroma = C
  let values = toLinear(L, chroma, h)
  while (chroma > 0 && values.some((v) => v < -0.0005 || v > 1.0005)) {
    chroma = Math.max(0, chroma - 0.004)
    values = toLinear(L, chroma, h)
  }
  return values.map((v) => Math.round(gam(Math.min(1, Math.max(0, v))) * 255))
}

export const toHex = (color) => `#${toRgb(color).map((v) => v.toString(16).padStart(2, '0')).join('')}`

const luminance = ([r, g, b]) => 0.2126 * lin(r / 255) + 0.7152 * lin(g / 255) + 0.0722 * lin(b / 255)

// WCAG contrast between two [0-255] x 3 colours, 1 to 21.
export function contrast(first, second) {
  const [light, dark] = [luminance(first), luminance(second)].sort((a, b) => b - a)
  return (light + 0.05) / (dark + 0.05)
}

// Radians between two hues, 0 to pi.
export const hueGap = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))

const toLch = ([L, a, b]) => ({ L, C: Math.hypot(a, b), h: Math.atan2(b, a) })

const CELL = 0.01 // nearly equal pixels are counted together
const HUE_BINS = 24
const VIVID = 0.05 // below this a colour reads as black, white or grey
const LOUD = 0.055
const COOL = -2.3 // the hue of a cool blue, in radians
const FAINT = 0.04 // but on black even this much glows

// Hue differences count for more than lightness, so a shaded red stays one red.
const spread = (p, q) => (p[0] - q[0]) ** 2 + 3 * ((p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2)

const toCells = (points) => {
  const cells = new Map()
  for (const p of points) {
    const key = [Math.round(p[0] / CELL), Math.round((p[1] / CELL) * 1.7), Math.round((p[2] / CELL) * 1.7)].join()
    const cell = cells.get(key) || [0, 0, 0, 0]
    cell[0] += p[0]
    cell[1] += p[1]
    cell[2] += p[2]
    cell[3] += 1
    cells.set(key, cell)
  }
  return [...cells.values()].map(([L, a, b, n]) => [L / n, a / n, b / n, n / points.length])
}

// Sorts the cover into `count` colours (k-means), largest first.
const groupsFrom = (cells, start, count) => {
  let centers = [start]
  const nearest = cells.map((cell) => spread(cell, start))
  while (centers.length < count) {
    let far = 0
    for (let i = 1; i < nearest.length; i += 1) if (nearest[i] > nearest[far]) far = i
    centers.push(cells[far])
    for (let i = 0; i < nearest.length; i += 1) nearest[i] = Math.min(nearest[i], spread(cells[i], cells[far]))
  }
  let sums
  for (let round = 0; round < 6; round += 1) {
    sums = centers.map(() => [0, 0, 0, 0])
    for (const cell of cells) {
      let best = 0
      let least = Infinity
      for (let i = 0; i < count; i += 1) {
        const value = spread(cell, centers[i])
        if (value < least) { least = value; best = i }
      }
      const sum = sums[best]
      sum[0] += cell[0] * cell[3]
      sum[1] += cell[1] * cell[3]
      sum[2] += cell[2] * cell[3]
      sum[3] += cell[3]
    }
    centers = sums.map((sum, i) => (sum[3] ? [sum[0] / sum[3], sum[1] / sum[3], sum[2] / sum[3]] : centers[i]))
  }
  return centers
    .map((center, i) => ({ ...toLch(center), w: sums[i][3] }))
    .filter((group) => group.w > 0)
    .sort((a, b) => b.w - a.w)
}

const toPoint = ({ L, C, h }) => [L, C * Math.cos(h), C * Math.sin(h)]
export const colorGap = (first, second) => {
  const p = toPoint(first)
  const q = toPoint(second)
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])
}

// The colour most of the answers agree on, averaged over those that do. Each
// answer is a colour with the `say` its look has.
const consensus = (answers) => {
  const near = (a, b) => b.say * Math.exp(-(colorGap(a, b) ** 2) / (2 * 0.05 ** 2))
  let choice = answers[0]
  let most = -1
  for (const answer of answers) {
    const support = answers.reduce((total, other) => total + near(answer, other), 0)
    if (support > most + 1e-9) { most = support; choice = answer }
  }
  const sum = [0, 0, 0, 0, 0]
  for (const answer of answers) {
    const share = near(choice, answer)
    toPoint(answer).forEach((value, i) => { sum[i] += share * value })
    sum[3] += share * answer.w
    sum[4] += share
  }
  return { ...toLch([sum[0] / sum[4], sum[1] / sum[4], sum[2] / sum[4]]), w: sum[3] / sum[4] }
}

// Moves a colour part of the way to the pixels around it on the cover, so it
// depends less on where the grouping happened to draw its lines.
const settle = (color, cells) => {
  let center = toPoint(color)
  for (let round = 0; round < 3; round += 1) {
    const sum = [0, 0, 0, 0]
    for (const cell of cells) {
      const share = cell[3] * Math.exp(-spread(cell, center) / (2 * 0.13 ** 2)) * Math.hypot(cell[1], cell[2]) ** 2.2
      for (let i = 0; i < 3; i += 1) sum[i] += share * cell[i]
      sum[3] += share
    }
    if (!sum[3]) break
    center = [sum[0] / sum[3], sum[1] / sum[3], sum[2] / sum[3]]
  }
  return { ...toLch(toPoint(color).map((value, i) => value + (center[i] - value) * 0.4)), w: color.w }
}

// The most colourful group for its size. A hue the whole cover shares counts
// for more, which settles it when several colours are about as strong.
const strength = (group, hue) => group.C ** 1.4 * Math.sqrt(group.w) * (1 + 0.3 * Math.max(0, Math.cos(group.h - hue)))
const brightest = (groups, hue) => groups.reduce((a, b) => (strength(b, hue) > strength(a, hue) ? b : a))

// One look at a cover can go either way when two of its colours are about the
// same size, and then a slightly different copy of the cover got a different
// button. So it is grouped several times, and the answers vote. Each look is
// how many colours to find, where on the cover to start, and its say.
const LOOKS = [
  [6, 0, 2], [6, 1, 3], [6, 0.5, 1],
  [7, 0, 1], [7, 1, 2],
  [8, 0, 3],
  [9, 1, 2], [9, 0.0163, 1], [9, 0.5, 1],
]

// RGBA pixels (a small copy of the cover) to:
//   main    the colour covering the most of it
//   bright  the most colourful one with some size to it (main when none is)
//   leads   how often main is also the most colourful one, 0 to 1
//   vivid   whether bright is a colour rather than a black, white or grey
//   second  its strongest part of a clearly different hue, or null
//   hue     the hue most of the colourful pixels share; `grey` when none do
//   unity   1 when its coloured parts are all one hue, near 0 when they cancel out
//   black, white  the shares of it that are plain black and plain white
// Each colour is { L, C, h, w }, w being the share of the cover it covers.
export function readCoverColors(pixels) {
  const points = []
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    if (pixels[i + 3] >= 128) points.push(toLab(pixels[i] / 255, pixels[i + 1] / 255, pixels[i + 2] / 255))
  }
  if (!points.length) return null

  // Every pixel votes for its hue with how colourful it is.
  const bins = Array.from({ length: HUE_BINS }, () => [0, 0, 0, 0])
  const total = [0, 0, 0]
  let black = 0
  let white = 0
  for (const p of points) {
    const { L, C, h } = toLch(p)
    if (L < 0.25 && C < 0.03) black += 1
    if (L > 0.88 && C < 0.015) white += 1
    if (C < 0.03) continue
    total[0] += p[1]
    total[1] += p[2]
    total[2] += C
    const bin = bins[Math.floor(((h + Math.PI) / (Math.PI * 2)) * HUE_BINS) % HUE_BINS]
    const quiet = Math.min(1, LOUD / C)
    bin[0] += p[1]
    bin[1] += p[2]
    bin[2] += p[1] * quiet
    bin[3] += p[2] * quiet
  }
  const unity = total[2] ? Math.hypot(total[0], total[1]) / total[2] : 1
  const size = (vote) => Math.hypot(...vote)
  const angle = (vote) => Math.atan2(vote[1], vote[0])
  // Each hue's votes with its neighbours', from two columns of the bins.
  const countFrom = (column) => bins.map((_, index) => [-1, 0, 1].reduce(([a, b], step) => {
    const bin = bins[(index + step + HUE_BINS) % HUE_BINS]
    return [a + bin[column], b + bin[column + 1]]
  }, [0, 0]))
  const winnerOf = (votes) => {
    const most = Math.max(...votes.map(size))
    // Two opposite hues can be as good as tied, and a slight crop would then
    // swap them. The cooler one wins a tie, so the answer stays put.
    return votes
      .filter((vote) => size(vote) >= most * (unity < 0.21 ? 0.8 : 1))
      .reduce((a, b) => (hueGap(angle(b), COOL) < hueGap(angle(a), COOL) ? b : a))
  }
  // A small loud title must not outvote the wide quiet colour behind it: with
  // loudness limited, a hue somewhere else entirely may turn out to lead. Where
  // the hues cancel out there is no such background.
  const loudest = winnerOf(countFrom(0))
  const widest = winnerOf(countFrom(2))
  const winner = unity > 0.5 && hueGap(angle(loudest), angle(widest)) > 1 ? widest : loudest
  const hue = angle(winner)

  const cells = toCells(points)
  const looks = LOOKS.map(([count, place, say]) => (
    groupsFrom(cells, points[Math.round(place * (points.length - 1))], count).map((group) => ({ ...group, say }))
  ))
  const everySay = LOOKS.reduce((sum, look) => sum + look[2], 0)
  const sayOf = (answers) => answers.reduce((sum, answer) => sum + answer.say, 0)
  const main = consensus(looks.map((groups) => groups[0]))
  const colorful = (limit, size) => looks.map((groups) => groups.filter((group) => group.C > limit && group.w > size))
  const spotIn = (vivid, limit) => {
    const brights = vivid.filter((groups) => groups.length).map((groups) => brightest(groups, hue))
    if (sayOf(brights) * 2 < everySay) return null
    const spot = settle(consensus(brights), cells)
    return spot.C > limit ? spot : null
  }
  const vivid = colorful(VIVID, 0.015)
  // With no strong colour, a truly black cover still shows a faint or small one.
  const spot = spotIn(vivid, VIVID) || (main.C < 0.016 && main.L < 0.4 && black / points.length > 0.45 ? spotIn(colorful(FAINT, 0.008), FAINT) : null)
  const seconds = vivid
    .map((groups) => groups.filter((group) => hueGap(group.h, hue) > 0.7))
    .filter((groups) => groups.length)
    .map((groups) => brightest(groups, hue))
  const leading = looks.filter((groups) => brightest(groups, hue) === groups[0]).map((groups) => groups[0])

  return {
    main,
    bright: spot || main,
    leads: sayOf(leading) / everySay,
    vivid: spot !== null,
    second: sayOf(seconds) * 2 >= everySay ? consensus(seconds) : null,
    hue,
    grey: Math.hypot(...winner) / points.length < 0.003 && !(spot && main.L < 0.4 && unity > 0.9),
    unity,
    black: black / points.length,
    white: white / points.length,
  }
}
