import { isNativeCapacitorPlatform } from '~/composables/useNativePlatform'

// Facts only the installed Android app knows. Null on the web, and on an APK
// from before this plugin existed.
async function callAppInfo(method, options) {
  if (!isNativeCapacitorPlatform()) return null
  try {
    const { registerPlugin } = await import('@capacitor/core')
    // The proxy is never returned on its own: it answers any property,
    // `then` included, so awaiting it would hang.
    return await registerPlugin('AppInfo')[method](options)
  } catch {
    return null
  }
}

let infoRequest = null
// { appBytes, os, model }
export const readAppInfo = () => (infoRequest ||= callAppInfo('info'))
export const readAppEndings = (since) => callAppInfo('endings', { since })

// The size of the installed app on its own, without books or data; '' when
// this build cannot tell.
export async function readAppSizeLabel() {
  const bytes = Number((await readAppInfo())?.appBytes) || 0
  return bytes ? formatAppSize(bytes) : ''
}

export function formatAppSize(bytes) {
  const megabytes = bytes / (1024 * 1024)
  if (megabytes >= 1024) return `${(megabytes / 1024).toFixed(1)} GB`
  return `${megabytes >= 10 ? Math.round(megabytes) : megabytes.toFixed(1)} MB`
}
