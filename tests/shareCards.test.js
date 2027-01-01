import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, test } from 'vitest'
import { CARD_STYLES, colorChoices, contrast, defaultCardColors, drawShareCard, pageBlocks, paletteFromPixels, readableOn, SHARE_CARDS, toHex, wrapText } from '../utils/shareCards'
import { readingShareCards } from '../utils/readingShareCards'

const read = (path) => readFileSync(resolve(process.cwd(), path), 'utf8')
const measure = (text) => text.length * 10
const pixels = (...colors) => new Uint8ClampedArray(colors.flatMap((color) => Array(50).fill([...color, 255]).flat()))
const lightness = (color) => Number(/([\d.]+)%\)$/.exec(color)[1])
const hue = (color) => Number(/hsl\((\d+)/.exec(color)[1])

describe('share card text', () => {
  test('wraps on words and never exceeds the width', () => {
    expect(wrapText(measure, 'one two three four', 80)).toEqual(['one two', 'three', 'four'])
  })
  test('breaks a word that is too long, losing nothing', () => {
    const lines = wrapText(measure, 'abcdefghijkl', 50)
    expect(lines).toEqual(['abcde', 'fghij', 'kl'])
  })
  test('cuts at the line limit with an ellipsis that still fits', () => {
    const lines = wrapText(measure, 'one two three four five', 80, 2)
    expect(lines).toHaveLength(2)
    expect(lines[1].endsWith('…')).toBe(true)
    expect(measure(lines[1])).toBeLessThanOrEqual(80)
  })
  test('empty text draws no lines', () => expect(wrapText(measure, '  ', 80)).toEqual([]))
})

describe('share card colours', () => {
  test('follow the cover, with the second hue as the accent', () => {
    const colors = paletteFromPixels(pixels([200, 20, 20], [200, 20, 20], [30, 60, 220]))
    expect(Math.min(hue(colors.mid), 360 - hue(colors.mid))).toBeLessThan(10)
    expect(hue(colors.accent)).toBeGreaterThan(200)
  })
  test('keep text readable for any cover, including grey and transparent ones', () => {
    for (const cover of [pixels([255, 255, 255]), pixels([0, 0, 0]), pixels([250, 230, 20]), new Uint8ClampedArray(40)]) {
      const colors = paletteFromPixels(cover)
      expect(lightness(colors.tint) - lightness(colors.mid)).toBeGreaterThan(50)
      expect(lightness(colors.accent) - lightness(colors.deep)).toBeGreaterThan(50)
    }
  })
})

describe('card backgrounds and custom colours', () => {
  const colors = paletteFromPixels(pixels([200, 20, 20], [30, 60, 220]))
  test('two plain backgrounds and one gradient', () => {
    expect(CARD_STYLES.map((style) => style.id)).toEqual(['solid', 'gradient', 'black'])
  })
  test('palette colours convert to hex', () => {
    expect(toHex('hsl(0 100% 50%)')).toBe('#ff0000')
    expect(toHex('hsl(240 100% 50%)')).toBe('#0000ff')
    expect(toHex('#123456')).toBe('#123456')
  })
  test('contrast runs from 1 to 21', () => {
    expect(contrast('#ffffff', '#000000')).toBeCloseTo(21, 1)
    expect(contrast('#777777', '#777777')).toBe(1)
  })
  test('the defaults and the automatic text colour are readable', () => {
    for (const id of ['pages', 'week']) {
      const { background, text } = defaultCardColors(id, colors)
      expect(contrast(background, text)).toBeGreaterThan(7)
    }
    for (const color of colorChoices(colors)) expect(contrast(color, readableOn(color)), color).toBeGreaterThan(3)
  })
})

describe('every page card', () => {
  test('one block per page', () => {
    expect(pageBlocks({ pages: 300, progress: 50 })).toEqual({ count: 300, filled: 150, heading: '150 of 300 pages' })
  })
  test('99% is never shown as finished', () => {
    expect(pageBlocks({ pages: 20, progress: 99 }).heading).toBe('19 of 20 pages')
    expect(pageBlocks({ pages: 20, progress: 100 })).toMatchObject({ filled: 20, heading: 'All 20 pages' })
  })
  test('uses percent when the page count is unknown', () => {
    expect(pageBlocks({ progress: 41.6 })).toEqual({ count: 100, filled: 42, heading: '42% read' })
  })
  test('a very long book stays drawable', () => {
    expect(pageBlocks({ pages: 4000, progress: 25 })).toMatchObject({ count: 1400, filled: 350 })
  })
})

describe('reading cards data', () => {
  const today = new Date(2026, 11, 31, 9)
  const days = { '2026-12-31': { read: 600, listened: 300 }, '2026-12-25': { read: 20 }, '2026-12-24': { read: 9000 } }
  const card = (cards, id) => cards.find((item) => item.id === id)

  test('the week is the last seven days, reading and listening together', () => {
    const { data } = card(readingShareCards({ book: { progress: 10 }, activity: { days }, today }), 'week')
    expect(data.week.map((day) => day.minutes)).toEqual([1, 0, 0, 0, 0, 0, 15])
    expect(data.weekLabel).toBe('15 min')
  })
  test('the Finished card is not offered until the book is finished', () => {
    const cards = readingShareCards({ book: { progress: 99 }, activity: { days }, today })
    expect(cards.map((item) => item.id)).toEqual(['pages', 'week'])
  })
  test('a finished book has it, with its date', () => {
    const finished = card(readingShareCards({ book: { pages: 300 }, activity: { days }, completed: true, finishedAt: today.toISOString(), today }), 'finished')
    expect(finished.unavailable).toBe('')
    expect(finished.data.finishedLabel).toContain('2026')
    expect(finished.data.timeLabel).toBe('2 hrs 45 min')
  })
  test('a book never opened has nothing to share, and does not throw', () => {
    const cards = readingShareCards({ book: {}, activity: null, today })
    expect(cards.every((item) => item.unavailable)).toBe(true)
  })
})

describe('drawing', () => {
  const run = (id, data) => {
    const calls = []
    const target = { canvas: { width: 1080, height: 1920 }, measureText: (text) => ({ width: String(text).length * 8 }), getTransform: () => ({ a: 3 }), createLinearGradient: () => ({ addColorStop() {} }) }
    const ctx = new Proxy(target, {
      get: (object, key) => (key in object ? object[key] : (...args) => { calls.push([key, args]) }),
      set: () => true,
    })
    const colors = { deep: '#000', mid: '#333', tint: '#eee', accent: '#fc0' }
    drawShareCard(ctx, id, { title: 'A title', author: 'An author', cover: { width: 200, height: 300 }, logo: null, ...data }, colors)
    return calls
  }
  test('every card draws with only a title', () => {
    for (const id of Object.keys(SHARE_CARDS)) expect(run(id, {}).length, id).toBeGreaterThan(5)
  })
  test('every background and custom colours draw', () => {
    for (const { id } of CARD_STYLES) for (const card of ['classic', 'quote']) expect(run(card, { style: id }).length).toBeGreaterThan(5)
    for (const card of ['pages', 'week']) expect(run(card, { custom: { background: '#fff', text: '#111' } }).length).toBeGreaterThan(5)
  })
  test('a very long passage and note stay above the logo', () => {
    const calls = run('quote', { quote: 'word '.repeat(900), note: 'note '.repeat(600) })
    const texts = calls.filter(([name]) => name === 'fillText')
    const lowest = Math.max(...texts.filter(([, args]) => args[0] !== 'Pages').map(([, args]) => args[2]))
    expect(lowest).toBeLessThan(520)
  })
  test('an unknown card is an error, not a blank image', () => expect(() => run('nope', {})).toThrow())
})

describe('where the cards live', () => {
  test('Share as Card is in the book options, on book pages and in the library', () => {
    expect(read('components/shared/BookActionSheet.vue')).toContain("action: 'share-card'")
    for (const file of ['components/mobile/BookDetailMobile.vue', 'components/shared/LibraryBookCard.vue']) {
      expect(read(file), file).toContain("action === 'share-card'")
      expect(read(file), file).toContain('<ShareCardSheet')
    }
  })
  test('highlights and notes share the quote card; analytics has the reading cards', () => {
    expect(read('components/mobile/AnnotationListMobile.vue')).toContain("id: 'quote'")
    expect(read('pages/analytics/[id].vue')).toContain('<ShareCardSheet')
    expect(read('pages/analytics/[id].vue')).toContain('ri-share-2-line')
  })
  test('the app buttons have their Android side registered and able to see other apps', () => {
    expect(read('android/app/src/main/java/com/bookish/app/MainActivity.java')).toContain('ShareTargetsPlugin.class')
    expect(read('android/app/src/main/AndroidManifest.xml')).toMatch(/<queries>[\s\S]*action\.SEND[\s\S]*<\/queries>/)
    expect(read('android/app/src/main/java/com/bookish/app/ShareTargetsPlugin.java')).toContain('StoryShareHandlerActivity')
  })
})
