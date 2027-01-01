// The Color Director: looks at a cover and decides which of its colours the
// Read and Listen buttons and the chapter rings wear, separately for the light and the dark theme.
//
//   main    the colour covering the most of the cover
//   bright  the most colourful part of it
//   even    the cover's overall hue at a matched depth
//
// It works only from what is on the cover: there is no list of books anywhere.
// The rules come from 48 covers judged by hand, and tests/colorDirector.test.js
// holds it to every one of those choices.
import { contrast, hueGap, readCoverColors, toHex, toRgb } from './coverColors.js'

// Every cover is read at this size.
export const COVER_WIDTH = 40
export const COVER_HEIGHT = 60

const RAD = Math.PI / 180
const GOLD = 85 * RAD
const BLUE = -110 * RAD

const both = (pick) => ({ light: pick, dark: pick })

export function chooseColors({ main, bright, leads, vivid, second, hue, grey, unity, black, white }) {
  // One flat colour from edge to edge: that colour is the cover.
  if (main.w > 0.75 && main.C > 0.02 && (main.L > 0.2 || black < 0.5)) return both('bright')

  // One colour runs through the whole cover, but washed out or nearly black:
  // same hue, stronger. A mid grey with a tint shows up on the dark page as it is.
  // A small mark in an opposite hue does not change that.
  const washed = (color, limit) => color.C / color.L < 0.18 && color.L < limit
  const deep = main.L < 0.2 || (main.L < 0.3 && main.C < 0.08 && main.w > 0.4)
  const marked = second && unity > 0.8 && unity < 0.92
  const leading = marked ? leads > 0.5 && vivid && washed(bright, 0.7) : leads > 0.72 && washed(main, 0.65)
  if (main.C > 0.028 && unity > 0.78 && (leading || (leads > 0.72 && deep))) return both('even')

  // A white cover, one that white leads and not just appears on: white stands
  // out on the dark page and its colour on the light one. A many-coloured
  // emblem on white is what one remembers, so it leads in both; with next to
  // no colour, the white itself does.
  if (white > 0.255 && main.L > 0.85 && (vivid || grey)) {
    if (vivid && unity < 0.5) return both('bright')
    return { light: grey ? 'main' : 'bright', dark: 'main' }
  }

  // No real colour, only a tint. In light it is strengthened if the whole cover
  // has it, as is anything so pale it would vanish; in dark only a tint too deep
  // to see that covers most of it is.
  if (!vivid) {
    const tinted = bright.C > 0.016 && bright.L > 0.18 && (unity > 0.9 || main.w > 0.4)
    return {
      light: tinted || bright.L > 0.88 ? 'even' : 'bright',
      dark: tinted && bright.L < 0.4 && main.w > 0.4 ? 'even' : 'bright',
    }
  }

  // The brightest spot is not what the cover looks like as a whole: its hues
  // cancel out, or it is off on its own.
  if (!grey && (unity < 0.21 || hueGap(bright.h, hue) > 45 * RAD)) return both('even')

  // A black cover: black in light, its colour in dark, lifted when it is dull
  // (pale gold is meant to look that way). Black has to be clear-cut,
  // though. Half black and dull is only a dark cover: it wears its colour if it
  // has a single one, and its overall hue if several quarrel.
  const dull = bright.C < 0.12
  if (black > (dull ? 0.4 : 0.33) && main.L < 0.3) {
    const quarrelling = unity < 0.9
    const clearCut = black > (quarrelling ? (second && second.C < bright.C ? 0.56 : 0.51) : 0.46)
    if (dull && (unity < 0.4 || (!clearCut && quarrelling))) return both('even')
    if (dull && !clearCut) return both('bright')
    return { light: 'main', dark: dull && !(bright.C / bright.L < 0.125 && hueGap(bright.h, GOLD) < 30 * RAD) ? 'even' : 'bright' }
  }

  // The strong blue of a pale blue cover glares on the dark page.
  const glares = main.L > 0.8 && bright.C > 0.11 && hueGap(bright.h, BLUE) < 40 * RAD
  return { light: 'bright', dark: glares ? 'even' : 'bright' }
}

const WHITE = [255, 255, 255]
const DARK_PAGE = [18, 18, 18]
const MIN_STEP = 1.9 // button against page
const MIN_WHITE = 3.15 // white text against button
const MIN_TEXT = 4.5 // dark text against button

// Yellow and orange only look like themselves when light, so they are lifted.
const evenTone = ({ hue, grey }, dark) => {
  const lift = grey ? 0 : Math.exp(-((hueGap(hue, 1.6) / (28 * RAD)) ** 2) / 2)
  return {
    L: (dark ? 0.55 : 0.5) + lift * (dark ? 0.27 : 0.31),
    C: grey ? 0.008 : 0.15 + lift * 0.015,
    h: hue,
  }
}

// Moves a colour just far enough to stand apart from the page behind it.
const standOut = (color, dark) => {
  const moved = { L: color.L, C: color.C, h: color.h }
  const page = dark ? DARK_PAGE : WHITE
  while (contrast(toRgb(moved), page) < MIN_STEP && (dark ? moved.L < 0.98 : moved.L > 0.05)) {
    moved.L += dark ? 0.01 : -0.01
  }
  return moved
}

// White on any rich colour, mid greens and reds included; a near-black of the
// button's own hue only on light ones such as gold, peach and orange.
const inkOn = (color) => {
  const button = toRgb(color)
  if (contrast(button, WHITE) >= MIN_WHITE) return '#ffffff'
  const ink = { L: 0.2, C: Math.min(0.05, color.C), h: color.h }
  return contrast(button, toRgb(ink)) >= MIN_TEXT ? toHex(ink) : '#000000'
}

// Progress fill: the unread part of the button is a pale version of its colour,
// with ink dark (or light) enough to read on it.
const trackFor = (color, dark) => {
  const paleLight = color.L > 0.7 ? 0.95 : 0.9
  const paleDark = color.L < 0.5 ? 0.25 : 0.3
  return {
    track: toHex({ L: dark ? paleDark : paleLight, C: Math.min(color.C * 0.4, dark ? 0.06 : 0.05), h: color.h }),
    trackInk: toHex({ L: dark ? 0.9 : 0.34, C: Math.min(color.C, dark ? 0.06 : 0.1), h: color.h }),
  }
}

// Two colours: Listen wears the colour Read does not. Beside a black or white
// Read button that is the cover's own hue; otherwise its second hue, or a
// softer shade of the same one when the cover has no second.
const listenFor = ({ main, hue, grey, second }, pick, dark) => {
  const ownHue = pick === 'main' && main.C < 0.04
  const tint = (L, C) => {
    if (!ownHue && second) return toHex({ L, C, h: second.h })
    return toHex({ L, C: grey ? 0.008 : C * (ownHue ? 1 : 0.6), h: hue })
  }
  return {
    listen: tint(dark ? 0.32 : 0.9, dark ? 0.07 : 0.055),
    listenInk: tint(dark ? 0.9 : 0.34, dark ? 0.06 : 0.09),
  }
}

// The chapter rings: always the cover's own hue, since Read may be black or
// white. A cover of many hues has none of its own, so they take the brightest.
const ringFor = (colors, dark) => {
  const { bright, vivid, grey } = colors
  const color = evenTone(grey && vivid ? { hue: bright.h, grey: false } : colors, dark)
  return { ring: toHex(color), ringInk: inkOn(color) }
}

const paint = (colors, pick, dark) => {
  const color = pick === 'even' ? evenTone(colors, dark) : standOut(colors[pick], dark)
  return {
    pick,
    background: toHex(color),
    ink: inkOn(color),
    ...trackFor(color, dark),
    ...listenFor(colors, pick, dark),
    ...ringFor(colors, dark),
  }
}

// The cover's 40 x 60 RGBA pixels to
// { light: { pick, background, ink, track, trackInk, listen, listenInk, ring,
// ringInk },
// dark: { … } }, or null when there is nothing to read.
export function directColors(pixels) {
  const colors = readCoverColors(pixels)
  if (!colors) return null
  const picks = chooseColors(colors)
  return { light: paint(colors, picks.light, false), dark: paint(colors, picks.dark, true) }
}
