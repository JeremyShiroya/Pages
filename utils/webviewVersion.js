// The app's styles rely on CSS that older Chromium engines silently ignore:
// color-mix() (Chromium 111, used for most tints and surfaces), :has() (105)
// and dvh units (108). On a phone whose Android System WebView has not been
// updated, those rules are dropped and the app renders with missing colours
// and broken layouts — a different app from everyone else's. Below this
// version the app asks the reader to update the WebView.
export const MIN_WEBVIEW_MAJOR = 111

export const WEBVIEW_PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.google.android.webview'

// Chromium major version from a user agent, or null when it is not Chromium.
export function chromiumMajor(userAgent = '') {
  const match = /\bChrome\/(\d+)\./.exec(String(userAgent))
  return match ? Number(match[1]) : null
}

export function webviewIsOutdated(userAgent = '', min = MIN_WEBVIEW_MAJOR) {
  const major = chromiumMajor(userAgent)
  return major !== null && major < min
}
