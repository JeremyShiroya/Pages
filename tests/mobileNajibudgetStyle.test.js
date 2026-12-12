import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, test } from 'vitest'

const root = resolve(process.cwd())
const read = (path) => readFileSync(resolve(root, path), 'utf8')

describe('mobile Najibudget style transfer', () => {
  test('global mobile tokens mirror the Najibudget sizing system', () => {
    const css = read('assets/css/main.css')

    expect(css).toMatch(/--mobile-font-family:\s*"General Sans"/)
    expect(css).toContain('--mobile-page-padding-inline: 10px')
    expect(css).toContain('--mobile-title-size: 20px')
    expect(css).toContain('--mobile-section-title-size: 18px')
    expect(css).toContain('--mobile-body-size: 16px')
    expect(css).toContain('--mobile-subtext-size: 14px')
    expect(css).toContain('--mobile-caption-size: 12px')
    expect(css).toContain('--mobile-icon-size: 24px')
    expect(css).toContain('--mobile-list-icon-size: 44px')
    // Since 1.3.1 this is the space pages reserve under the floating bar
    // (72px bar + 12px offset + 12px gap), not the bar's own height.
    expect(css).toContain('--mobile-bottom-nav-height: 96px')
    expect(css).toContain('--mobile-card-radius: 20px')
  })

  test('mobile shell components consume the shared mobile tokens', () => {
    const topNav = read('components/mobile/MobileTopNav.vue')
    const bottomNav = read('components/mobile/MobileBottomNav.vue')
    const home = read('components/mobile/HomeMobile.vue')
    const settings = read('components/mobile/SettingsMobile.vue')
    const profile = read('components/mobile/ProfileMobile.vue')

    expect(topNav).toContain('var(--mobile-top-avatar-size)')
    expect(topNav).toContain('var(--mobile-icon-size)')
    // The bar sizes itself per style (floating / standard / compact); pages
    // pad by --mobile-bottom-nav-height to clear it.
    expect(bottomNav).toContain('height: 72px')
    expect(bottomNav).toContain('height: calc(70px + env(safe-area-inset-bottom))')
    expect(read('components/mobile/BooksMobile.vue')).toContain('var(--mobile-bottom-nav-height, 72px)')
    expect(bottomNav).toContain('(orientation: portrait)')
    expect(bottomNav).toContain('font-size: var(--mobile-caption-size)')
    expect(home).toContain('font-size: var(--mobile-section-title-size)')
    expect(home).toContain('padding: 0 var(--mobile-page-padding-inline)')
    expect(settings).toContain('class="profile"')
    expect(settings).toContain('class="profile-container"')
    // Since 1.3.9 the grouped settings rows size themselves from the shared
    // --settings-* tokens rather than fixed pixel values.
    expect(settings).toContain('padding: 6px var(--settings-gutter) 100px')
    expect(settings).toContain('grid-template-columns: minmax(0, 1fr) auto')
    expect(settings).toContain('grid-template-columns: 22px minmax(0, 1fr)')
    expect(settings).toContain('padding: var(--settings-row-pad-y) var(--settings-row-inset)')
    expect(settings).toContain('font-size: var(--settings-label-size)')
    expect(settings).toContain('font-size: var(--settings-header-size)')
    expect(read('assets/css/main.css')).toMatch(/--settings-row-inset:/)
    expect(settings).not.toContain('<button')
    expect(profile).not.toContain('profile-header')
    expect(profile).toContain('flex-direction: row')
    expect(profile).toContain('var(--mobile-card-radius)')
    expect(profile).toContain('var(--mobile-section-title-size)')
  })
})
