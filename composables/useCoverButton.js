import { computed, ref, watch } from 'vue'
import { isRemoteCoverUrl, useCoverImageCache } from '~/composables/useCoverImageCache'
import { COVER_HEIGHT, COVER_WIDTH, directColors } from '~/utils/colorDirector'

// A book page's colours, chosen by the Color Director from the cover. They are
// worked out ahead of time for the whole library (prepareCoverButtons) and kept,
// so a page opens in them. Raise the number in the key when the Color Director
// changes its mind about covers: every book is then read again.
const STORE_KEY = 'bookish:cover-buttons:4'
const OLD_KEYS = ['bookish:cover-buttons', 'bookish:cover-buttons:2', 'bookish:cover-buttons:3']
const KEEP = 1000
const LONGEST_WAIT_MS = 1200

const PAINTS = ['background', 'ink', 'track', 'trackInk', 'listen', 'listenInk', 'ring', 'ringInk']
const isPaint = (paint) => PAINTS.every((name) => typeof paint?.[name] === 'string')

let store = null
const readStore = () => {
  if (store) return store
  store = new Map()
  try {
    OLD_KEYS.forEach((key) => localStorage.removeItem(key))
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || '{}')
    for (const [id, colors] of Object.entries(saved || {})) {
      if (isPaint(colors?.light) && isPaint(colors?.dark)) store.set(id, colors)
    }
  } catch {
    // Nothing usable was saved: the colours are worked out again.
  }
  return store
}

let saving = null
const save = () => {
  clearTimeout(saving)
  saving = null
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(Object.fromEntries(readStore())))
  } catch {
    // Storage is full: the colours are simply worked out again next time.
  }
}

const sourcesOf = (book) => [book?.cover, book?.coverRemote]
  .filter((src, index, all) => src && all.indexOf(src) === index)
// Tells one cover from another without keeping a whole embedded picture.
const signature = (book) => {
  const src = String(sourcesOf(book)[0] || '')
  return `${src.length}:${src.slice(-60)}`
}

const recall = (book) => {
  const saved = readStore().get(String(book.id))
  return saved?.from === signature(book) ? saved : null
}

const remember = (book, from, colors) => {
  const id = String(book.id)
  const next = { from, light: colors.light, dark: colors.dark }
  const all = readStore()
  if (JSON.stringify(all.get(id)) === JSON.stringify(next)) return
  all.delete(id)
  all.set(id, next)
  while (all.size > KEEP) all.delete(all.keys().next().value)
  if (!saving) saving = setTimeout(save, 1000)
}

const readCover = (src) => new Promise((resolve, reject) => {
  const image = new Image()
  // Without this a cover from another site makes the canvas unreadable.
  if (/^https?:/i.test(src)) image.crossOrigin = 'anonymous'
  image.onload = () => {
    try {
      const canvas = document.createElement('canvas')
      canvas.width = COVER_WIDTH
      canvas.height = COVER_HEIGHT
      const context = canvas.getContext('2d', { willReadFrequently: true })
      context.imageSmoothingQuality = 'high'
      context.drawImage(image, 0, 0, COVER_WIDTH, COVER_HEIGHT)
      resolve(directColors(context.getImageData(0, 0, COVER_WIDTH, COVER_HEIGHT).data))
    } catch (error) {
      reject(error)
    }
  }
  image.onerror = () => reject(new Error('The cover could not be loaded.'))
  image.src = src
})

// Has to be fetched while a page or plugin is being set up, not later.
let saveCopy = null
export const setUpCoverReading = () => { saveCopy ||= useCoverImageCache().cacheCoverImage }

// Many sites show a cover but will not let its colours be read. A copy of our
// own (a file on the phone) can be.
const readAnyCover = async (src) => {
  try {
    return await readCover(src)
  } catch (error) {
    if (!isRemoteCoverUrl(src)) throw error
    const copy = await saveCopy?.(src)
    if (!copy || copy === src) throw error
    return readCover(copy)
  }
}

// The colours for a book's cover, or null when no copy of it can be read.
const colorsFor = async (book) => {
  const from = signature(book)
  for (const src of sourcesOf(book)) {
    try {
      const found = await readAnyCover(src)
      if (!found) continue
      remember(book, from, found)
      return found
    } catch {
      // Try the next copy.
    }
  }
  return null
}

const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })
const whenQuiet = () => new Promise((resolve) => {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(resolve, { timeout: 2000 })
  else setTimeout(resolve, 50)
})

// Works out the colours of every book that has none yet, one cover at a time in
// the gaps between other work. `canRun` pauses it, e.g. while reading.
const unreadable = new Set()
let preparing = false
export async function prepareCoverButtons({ getBooks, canRun = () => true }) {
  if (preparing) return
  preparing = true
  try {
    const due = (book) => book?.id && sourcesOf(book).length && !recall(book)
      && !unreadable.has(`${book.id} ${signature(book)}`)
    for (const book of (getBooks() || []).filter(due).slice(0, KEEP)) {
      if (!canRun()) return
      await whenQuiet()
      if (due(book) && !await colorsFor(book)) unreadable.add(`${book.id} ${signature(book)}`)
      await pause(60)
    }
  } finally {
    preparing = false
  }
}

// `book` and `dark` are refs. `paint` is null for a book without a cover, or
// one whose cover cannot be read: its page keeps the app's accent. `pending` is
// true while a cover never seen before is being read, for the page to hold its
// colours back rather than show the accent and then change.
export function useCoverButton(book, dark) {
  setUpCoverReading()
  const colors = ref(null)
  const pending = ref(false)
  let turn = 0

  watch(
    () => (book.value?.id && sourcesOf(book.value).length ? `${book.value.id} ${signature(book.value)}` : ''),
    async (key) => {
      const mine = ++turn
      colors.value = key ? recall(book.value) : null
      pending.value = Boolean(key) && !colors.value
      if (!pending.value) return
      // A cover still downloading can outlast the wait: the buttons then show in
      // the accent, so they can be used, until its colours arrive.
      const reading = colorsFor(book.value)
      await Promise.race([reading, pause(LONGEST_WAIT_MS)])
      if (mine !== turn) return
      pending.value = false
      const found = await reading
      if (mine === turn) colors.value = found
    },
    { immediate: true },
  )

  return {
    paint: computed(() => colors.value?.[dark.value ? 'dark' : 'light'] || null),
    pending,
  }
}
