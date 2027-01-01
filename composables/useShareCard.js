import { useCoverImageCache, isRemoteCoverUrl } from '~/composables/useCoverImageCache'
import { coverPlaceholder } from '~/composables/useCoverFallback'
import { isNativeCapacitorPlatform } from '~/composables/useNativePlatform'
import { CARD_HEIGHT, CARD_WIDTH, drawShareCard, paletteFromPixels } from '~/utils/shareCards'

const EXPORT_SCALE = 3 // 1080 x 1920, the size Stories and Status use

const loadImage = (src) => new Promise((resolve, reject) => {
  const image = new Image()
  // Without this a cover from another site would make the canvas unreadable,
  // and the card could be shown but never exported.
  if (/^https?:/i.test(src)) image.crossOrigin = 'anonymous'
  image.onload = () => resolve(image)
  image.onerror = () => reject(new Error('The image could not be loaded.'))
  image.src = src
})

const paletteOf = (image) => {
  const canvas = document.createElement('canvas')
  canvas.width = 40
  canvas.height = 60
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(image, 0, 0, 40, 60)
  return paletteFromPixels(ctx.getImageData(0, 0, 40, 60).data)
}

const toBase64 = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(String(reader.result).split(',')[1] || '')
  reader.onerror = () => reject(new Error('The image could not be prepared.'))
  reader.readAsDataURL(blob)
})

const toBlob = (canvas) => new Promise((resolve, reject) => {
  canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The image could not be created.'))), 'image/png')
})

const nativeMedia = async () => {
  if (!isNativeCapacitorPlatform()) return null
  const { Capacitor } = await import('@capacitor/core')
  const plugin = Capacitor.Plugins?.ApkInstaller
  // Wrapped: a bare plugin proxy looks like a promise to `await`.
  return plugin ? { plugin } : null
}

// The app buttons for this phone: [{ id, label, icon }]. Empty on the web, and
// in an installed app older than the ShareTargets plugin (an over-the-air
// update can bring this code to one). The list is short-lived on purpose, so a
// newly installed app shows up the next time a card is opened.
const shareTargets = async () => {
  if (!isNativeCapacitorPlatform()) return null
  const { Capacitor, registerPlugin } = await import('@capacitor/core')
  return Capacitor.isPluginAvailable('ShareTargets') ? { plugin: registerPlugin('ShareTargets') } : null
}
const listTargets = async () => {
  try {
    const native = await shareTargets()
    return native ? (await native.plugin.list()).targets || [] : []
  } catch (error) {
    console.warn('[Pages] Share targets unavailable:', error)
    return []
  }
}

const download = (blob, fileName) => {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const fileNameFor = (book, id) => {
  const slug = String(book?.title || 'book').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)
  return `pages-${slug || 'book'}-${id}.png`
}

export const useShareCard = () => {
  const { cacheCoverImage } = useCoverImageCache()

  // Everything a card needs besides its own numbers and words: the cover, its
  // colours, the logo and the font. A cover that will not load becomes the
  // app's placeholder, so a card can always be made.
  const loadCardAssets = async (book) => {
    const loadCover = async () => {
      const source = book?.cover
      if (source) {
        try {
          const image = await loadImage(isRemoteCoverUrl(source) ? await cacheCoverImage(source) : source)
          return { image, colors: paletteOf(image) }
        } catch {}
      }
      const image = await loadImage(coverPlaceholder(book?.title))
      return { image, colors: paletteOf(image) }
    }
    const [cover, logo] = await Promise.all([
      loadCover(),
      loadImage('/images/P Logo.png').catch(() => null),
      ...[400, 600].map((weight) => document.fonts?.load(`${weight} 20px "General Sans"`).catch(() => null)),
    ])
    return { cover: cover.image, colors: cover.colors, logo }
  }

  const drawCard = (canvas, id, book, data, assets, scale = 2) => {
    canvas.width = CARD_WIDTH * scale
    canvas.height = CARD_HEIGHT * scale
    drawShareCard(canvas.getContext('2d'), id, {
      title: String(book?.title || 'Book'),
      author: String(book?.author || ''),
      ...data,
      cover: assets.cover,
      logo: assets.logo,
    }, assets.colors)
  }

  const exportCard = async (id, book, data, assets) => {
    const canvas = document.createElement('canvas')
    drawCard(canvas, id, book, data, assets, EXPORT_SCALE)
    return toBlob(canvas)
  }

  const shareCard = async (id, book, data, assets) => {
    try {
      const blob = await exportCard(id, book, data, assets)
      const fileName = fileNameFor(book, id)
      const text = [book?.title, book?.author].filter(Boolean).join(' by ')
      const native = await nativeMedia()
      if (native) {
        await native.plugin.shareImage({ data: await toBase64(blob), fileName, title: 'Share card', subject: text, text })
        return { ok: true }
      }
      const payload = { title: text, text, files: [new File([blob], fileName, { type: 'image/png' })] }
      if (navigator.share && navigator.canShare?.(payload)) {
        await navigator.share(payload)
        return { ok: true }
      }
      download(blob, fileName)
      return { ok: true, saved: true }
    } catch (error) {
      if (error?.name === 'AbortError') return { ok: false, cancelled: true }
      console.warn('[Pages] Share card failed:', error)
      return { ok: false, reason: 'The card could not be shared. Try again.' }
    }
  }

  // Opens one app with the card ready to send or post.
  const shareCardTo = async (target, id, book, data, assets) => {
    try {
      const native = await shareTargets()
      if (!native) return shareCard(id, book, data, assets)
      const blob = await exportCard(id, book, data, assets)
      await native.plugin.share({
        target: target.id,
        data: await toBase64(blob),
        fileName: fileNameFor(book, id),
        text: [book?.title, book?.author].filter(Boolean).join(' by '),
      })
      return { ok: true }
    } catch (error) {
      console.warn('[Pages] Direct share failed:', error)
      return { ok: false, reason: `The card could not be opened in ${target.label}. Try More.` }
    }
  }

  const saveCard = async (id, book, data, assets) => {
    try {
      const blob = await exportCard(id, book, data, assets)
      const fileName = fileNameFor(book, id)
      const native = await nativeMedia()
      if (native) await native.plugin.saveImage({ data: await toBase64(blob), fileName })
      else download(blob, fileName)
      return { ok: true }
    } catch (error) {
      console.warn('[Pages] Saving a share card failed:', error)
      return { ok: false, reason: 'The card could not be saved. Try again.' }
    }
  }

  return { loadCardAssets, drawCard, listTargets, shareCard, shareCardTo, saveCard }
}
