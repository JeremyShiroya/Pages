import { readdirSync, readFileSync } from 'node:fs'
import { brotliDecompressSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { normalizePagesSettings } from '../composables/usePagesSettings.js'
import { contrast } from '../utils/coverColors.js'
import { COVER_HEIGHT, COVER_WIDTH, chooseColors, directColors } from '../utils/colorDirector.js'

const toBytes = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16))

// The 48 covers judged by hand, with the choice made for each theme. The colour
// file holds two 40 x 60 RGB copies of each: the one that was judged, and the
// one the app reads from the full-size cover. They live in the tests only.
const CHOSEN = JSON.parse(readFileSync('tests/fixtures/chosenCovers.json', 'utf8'))
const COLOURS = brotliDecompressSync(readFileSync('tests/fixtures/chosenCovers.rgb.br'))
const PIXELS = COVER_WIDTH * COVER_HEIGHT
// The same covers as a real phone has them: other scans, other sizes, and in a
// few cases another printing with slightly different colours.
const ON_PHONE = JSON.parse(readFileSync('tests/fixtures/phoneCovers.json', 'utf8'))
const PHONE_COLOURS = brotliDecompressSync(readFileSync('tests/fixtures/phoneCovers.rgb.br'))
const phoneCopy = (index) => {
  const pixels = new Uint8ClampedArray(PIXELS * 4).fill(255)
  for (let i = 0; i < PIXELS; i += 1) pixels.set(PHONE_COLOURS.subarray((index * PIXELS + i) * 3, (index * PIXELS + i) * 3 + 3), i * 4)
  return pixels
}
const copyOf = (index, copy, change = (value) => value) => {
  const pixels = new Uint8ClampedArray(PIXELS * 4)
  const from = (index * 2 + copy) * PIXELS * 3
  for (let i = 0; i < PIXELS; i += 1) {
    for (let channel = 0; channel < 3; channel += 1) pixels[i * 4 + channel] = change(COLOURS[from + i * 3 + channel])
    pixels[i * 4 + 3] = 255
  }
  return pixels
}
const misses = (copy, change) => CHOSEN.flatMap((chosen, index) => {
  const { light, dark } = directColors(copyOf(index, copy, change))
  return light.pick === chosen.light && dark.pick === chosen.dark
    ? []
    : [`${chosen.title}: wanted ${chosen.light}, ${chosen.dark}; got ${light.pick}, ${dark.pick}`]
})

// How far apart two colours look: about 0.02 is just visible side by side.
const oklab = (hex) => {
  const [r, g, b] = toBytes(hex).map((value) => {
    const share = value / 255
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4
  })
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const n = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * n,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * n,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * n,
  ]
}
const apart = (a, b) => Math.hypot(...oklab(a).map((value, i) => value - oklab(b)[i]))

// White label text may be a little softer than dark text, which has to be crisp.
const readable = (button, ink) => (
  contrast(toBytes(button), toBytes(ink)) >= (ink === '#ffffff' ? 3.15 : 4.5)
)

// A cover made of bands: [colour, share of the height] from top to bottom.
const cover = (...bands) => {
  const pixels = new Uint8ClampedArray(COVER_WIDTH * COVER_HEIGHT * 4)
  let row = 0
  bands.forEach(([hex, share], index) => {
    const end = index === bands.length - 1 ? COVER_HEIGHT : row + Math.round(share * COVER_HEIGHT)
    for (; row < end; row += 1) {
      for (let x = 0; x < COVER_WIDTH; x += 1) pixels.set([...toBytes(hex), 255], (row * COVER_WIDTH + x) * 4)
    }
  })
  return pixels
}
const picks = (pixels) => {
  const { light, dark } = directColors(pixels)
  return [light.pick, dark.pick]
}

describe('Color Director', () => {
  it('makes all 96 choices the way they were made by hand', () => {
    expect(CHOSEN).toHaveLength(48)
    expect(misses(0)).toEqual([])
  })

  it('makes the same choices, in the same colours, for the copies on a phone', () => {
    const wrong = ON_PHONE.flatMap((title, index) => {
      const chosen = CHOSEN.find((item) => item.title === title)
      const { light, dark } = directColors(phoneCopy(index))
      const right = light.pick === chosen.light && dark.pick === chosen.dark
        && apart(light.background, chosen.seenLight) < 0.1 && apart(dark.background, chosen.seenDark) < 0.1
      return right ? [] : [`${title}: ${light.pick} ${light.background}, ${dark.pick} ${dark.background}`]
    })
    expect(ON_PHONE).toHaveLength(19)
    expect(wrong).toEqual([])
  })

  it('decides from the picture alone: no book is named in its code', () => {
    const code = ['utils/coverColors.js', 'utils/colorDirector.js', 'composables/useCoverButton.js', 'plugins/cover-buttons.client.js']
      .map((file) => readFileSync(file, 'utf8')).join('\n')
    expect(CHOSEN.filter(({ title }) => code.includes(title)).map(({ title }) => title)).toEqual([])
    expect(code).not.toMatch(/\.(title|author)\b|chosenCovers|phoneCovers/)
  })

  it('makes the same choices from the full-size covers the app reads', () => {
    expect(misses(1)).toEqual([])
  })

  it('makes the same choices for a slightly lighter or darker copy', () => {
    expect(misses(0, (value) => value * 1.03 + 2)).toEqual([])
    expect(misses(0, (value) => value * 0.96)).toEqual([])
  })

  it('paints the shade that was on screen when each choice was made', () => {
    const off = [0, 1].flatMap((copy) => CHOSEN.flatMap((chosen, index) => {
      const { light, dark } = directColors(copyOf(index, copy))
      return [[light, chosen.seenLight], [dark, chosen.seenDark]]
        .filter(([button, seen]) => apart(button.background, seen) > 0.055)
        .map(([button, seen]) => `${chosen.title}: saw ${seen}, got ${button.background}`)
    }))
    expect(off).toEqual([])
  })

  it('makes the same choices when the edges of a cover are trimmed', () => {
    const trimmed = CHOSEN.filter((chosen, index) => {
      const whole = copyOf(index, 0)
      const inner = new Uint8ClampedArray(whole.length)
      for (let y = 0; y < COVER_HEIGHT; y += 1) {
        for (let x = 0; x < COVER_WIDTH; x += 1) {
          const from = Math.min(COVER_HEIGHT - 2, Math.max(1, y)) * COVER_WIDTH + Math.min(COVER_WIDTH - 2, Math.max(1, x))
          inner.set(whole.subarray(from * 4, from * 4 + 4), (y * COVER_WIDTH + x) * 4)
        }
      }
      const { light, dark } = directColors(inner)
      return light.pick !== chosen.light || dark.pick !== chosen.dark
    })
    expect(trimmed.map((chosen) => chosen.title)).toEqual([])
  })

  it('works from the cover alone: no list of books in the app', () => {
    const director = readdirSync('utils').filter((name) => /^color(Director)|^coverColors/.test(name))
    expect(director.sort()).toEqual(['colorDirector.js', 'coverColors.js'])
    const code = director.map((name) => readFileSync(`utils/${name}`, 'utf8')).join('\n')
    for (const { title } of CHOSEN.filter((chosen) => chosen.title.length > 6)) expect(code).not.toContain(title)
  })

  it('swaps black covers and white covers between the themes', () => {
    expect(picks(cover(['#050505', 0.8], ['#c01818', 0.2]))).toEqual(['main', 'bright'])
    expect(picks(cover(['#ffffff', 0.8], ['#c01818', 0.2]))).toEqual(['bright', 'main'])
  })

  it('uses the brightest colour of a colourful cover in both themes', () => {
    expect(picks(cover(['#1d4f91', 0.7], ['#e8e8e8', 0.3]))).toEqual(['bright', 'bright'])
    expect(picks(cover(['#1d4f91', 0.55], ['#050505', 0.45]))).toEqual(['bright', 'bright'])
  })

  it('goes for the overall hue when the brightest spot disagrees with it', () => {
    const cover = {
      main: { L: 0.3, C: 0.02, h: -1.6, w: 0.5 }, bright: { L: 0.7, C: 0.1, h: 1.4, w: 0.02 },
      leads: 0, vivid: true, hue: -1.6, grey: false, unity: 0.6, black: 0.1, white: 0,
    }
    expect(chooseColors(cover)).toEqual({ light: 'even', dark: 'even' })
  })

  it('keeps the label readable and the button apart from the page on any cover', () => {
    const hexes = ['#000000', '#ffffff', '#808080', '#ffe600', '#ff7a00', '#00ff66', '#0000ff', '#ff00c8', '#7fb0c0', '#3a2a10']
    for (const first of hexes) {
      for (const second of hexes) {
        const colors = directColors(cover([first, 0.7], [second, 0.3]))
        for (const [theme, page] of [['light', '#ffffff'], ['dark', '#121212']]) {
          const button = toBytes(colors[theme].background)
          expect(readable(colors[theme].background, colors[theme].ink)).toBe(true)
          expect(contrast(button, toBytes(page))).toBeGreaterThanOrEqual(1.4)
          // Progress Fill's unread part, and the second colour on Listen.
          expect(contrast(toBytes(colors[theme].track), toBytes(colors[theme].trackInk))).toBeGreaterThanOrEqual(4.5)
          expect(contrast(toBytes(colors[theme].listen), toBytes(colors[theme].listenInk))).toBeGreaterThanOrEqual(4.5)
        }
      }
    }
  })

  it('writes in white on rich colours and in dark on light ones', () => {
    // The green of The 22 Immutable Laws of Marketing, asked for in white.
    for (const hex of ['#29a309', '#f4302d', '#177fde']) {
      const { light, dark } = directColors(cover([hex, 1]))
      expect([light.ink, dark.ink]).toEqual(['#ffffff', '#ffffff'])
    }
    for (const hex of ['#c3a551', '#df863a', '#ffe600']) {
      expect(directColors(cover([hex, 1])).light.ink).not.toBe('#ffffff')
    }
  })

  it('gives Listen the colour Read does not wear', () => {
    const { light } = directColors(cover(['#1d4f91', 0.6], ['#e0b020', 0.4]))
    const [red, , blue] = toBytes(light.listen)
    const [readRed, , readBlue] = toBytes(light.background)
    // One is blue and the other yellow, whichever way round.
    expect(Math.sign(red - blue)).toBe(-Math.sign(readRed - readBlue))
  })

  it('has nothing to say about an empty picture', () => {
    expect(directColors(new Uint8ClampedArray(COVER_WIDTH * COVER_HEIGHT * 4))).toBeNull()
  })

  it('colours the Read button, and leaves a book with its own accent alone', () => {
    const page = readFileSync('components/mobile/BookDetailMobile.vue', 'utf8')
    expect(page).toContain(':style="readButtonStyle" @click="openReader"')
    expect(page).toContain('!detailAccent.value ? coverPaint.value : null')
  })

  it('has one Adaptive Mode switch in Preferences, on unless turned off', () => {
    const page = readFileSync('components/mobile/PreferencesMobile.vue', 'utf8')
    expect(page).toContain("set('adaptiveMode', settings.adaptiveMode === false)")
    expect(page).not.toMatch(/Progress Fill|Two Colours/)
    expect(normalizePagesSettings({}).adaptiveMode).toBe(true)
    expect(normalizePagesSettings({ adaptiveMode: false }).adaptiveMode).toBe(false)
  })

  it('introduces Adaptive Mode once, the first time a book page opens', () => {
    const page = readFileSync('components/mobile/BookDetailMobile.vue', 'utf8')
    const modal = readFileSync('components/mobile/AdaptiveModeIntroModal.vue', 'utf8')
    expect(page).toContain('<AdaptiveModeIntroModal :open="showAdaptiveIntro"')
    expect(page).toContain('!isSuggestion.value && !settings.value.adaptiveIntroSeen')
    expect(modal).toContain("updateSettings({ adaptiveMode: mode === 'adaptive' })")
    expect(modal).toContain('updateSettings({ adaptiveIntroSeen: true })')
    expect(normalizePagesSettings({}).adaptiveIntroSeen).toBe(false)
    expect(normalizePagesSettings({ adaptiveIntroSeen: true }).adaptiveIntroSeen).toBe(true)
  })

  it('never shows the accent first: the buttons wait, unpainted, for the cover', () => {
    const page = readFileSync('components/mobile/BookDetailMobile.vue', 'utf8')
    expect(page).toContain("'paint-pending': paintPending")
    expect(page).toMatch(/\.paint-pending \.detail-actions,\s+\.paint-pending \.chapter-ring \{\s+opacity: 0;/)
    expect(page).not.toMatch(/transition: transform 0\.12s ease, background-color/)
  })

  it('reads a cover its site keeps to itself from a copy of our own', () => {
    const reader = readFileSync('composables/useCoverButton.js', 'utf8')
    expect(reader).toMatch(/if \(!isRemoteCoverUrl\(src\)\) throw error\s+const copy = await saveCopy\?\.\(src\)/)
    expect(readFileSync('plugins/cover-buttons.client.js', 'utf8')).toContain('setUpCoverReading()')
  })

  it('gives the chapter rings a readable check on any cover', () => {
    for (const hex of ['#000000', '#ffffff', '#ffe600', '#1d4f91', '#c01818']) {
      const colors = directColors(cover([hex, 1]))
      for (const theme of ['light', 'dark']) {
        expect(readable(colors[theme].ring, colors[theme].ringInk)).toBe(true)
      }
    }
  })
})
