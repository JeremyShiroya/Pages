import { describe, expect, test } from 'vitest'
import { chromiumMajor, webviewIsOutdated } from './webviewVersion'

const ua = (major) => `Mozilla/5.0 (Linux; Android 13; Pixel 7 Build/TQ3A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/${major}.0.6099.230 Mobile Safari/537.36 EdgA/143.0.0.0`

describe('WebView version check', () => {
  test('reads the real Chromium version, not the appended Edge marker', () => {
    expect(chromiumMajor(ua(98))).toBe(98)
  })

  test('only WebViews older than the CSS the app needs are outdated', () => {
    expect(webviewIsOutdated(ua(98))).toBe(true)
    expect(webviewIsOutdated(ua(111))).toBe(false)
    expect(webviewIsOutdated(ua(131))).toBe(false)
    expect(webviewIsOutdated('Mozilla/5.0 (X11; Linux x86_64; rv:120.0) Gecko/20100101 Firefox/120.0')).toBe(false)
  })
})
