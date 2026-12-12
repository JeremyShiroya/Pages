import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, test } from 'vitest'

const root = resolve(process.cwd())
const read = (path) => readFileSync(resolve(root, path), 'utf8')
const lineCount = (path) => read(path).split(/\r?\n/).length
const vueFiles = (dir) => readdirSync(resolve(root, dir))
  .filter((entry) => entry.endsWith('.vue'))
  .map((entry) => `${dir}/${entry}`)

describe('mobile and tablet component split purity', () => {
  test('mobile components do not carry desktop branches or desktop selectors', () => {
    // The one allowed exception: Preferences → Bottom navigation renders this
    // mobile bar as a live preview at every width, so its preview copy needs
    // lifting on landscape tablets. The real (non-preview) bar has no such rule.
    const previewLift = /@media \(min-width: 769px\) and \(orientation: landscape\) \{\s*\.mobile-bottom-nav\.preview-nav \{[^}]*\}\s*\}/
    for (const file of vueFiles('components/mobile')) {
      const source = read(file).replace(previewLift, '')
      expect(source, file).not.toMatch(/desktop-|desktop[A-Z]|Desktop|@media \(min-width:\s*769px\)/)
      expect(source, file).not.toMatch(/@media \(max-width:\s*(?:768|760|1024|1100|1180)px\)/)
    }
  })

  test('landscape tablet components do not carry mobile branches or mobile selectors', () => {
    for (const file of vueFiles('components/tablet')) {
      const source = read(file)
      expect(source, file).not.toMatch(/mobile-|mobile[A-Z]|Mobile|--mobile-|@media \(max-width:\s*(?:768|760|480|430|375|360)px\)/)
    }
  })

  test('mobile home and settings stay focused on their rendered mobile UI', () => {
    const home = read('components/mobile/HomeMobile.vue')
    const settings = read('components/mobile/SettingsMobile.vue')

    // The cap guards against desktop scope creeping back in, not against a
    // precise number — raised from 420 when the search input had to stop using
    // v-model (see the comment on it) and gained the attributes that go with
    // driving @input directly, then to 520 for the accent empty states and the
    // animated search placeholder (1.3.13–1.3.18). The class checks below are
    // what actually catch desktop scope.
    expect(lineCount('components/mobile/HomeMobile.vue')).toBeLessThanOrEqual(520)
    expect(lineCount('components/mobile/SettingsMobile.vue')).toBeLessThanOrEqual(340)

    expect(home).not.toMatch(/recent-card|popular-card|authors-list-card|main-content-row|popular-grid|recent-grid|author-list-|popular-/)
    expect(settings).not.toMatch(/settings-hero|settings-grid|settings-panel|stat-item|metadata-snapshot|format-strip|hero-cover|storage-grid|about-section|segmented-control|chip-group|range-control|switch-control|data-action|theme-mode-toggle/)
  })
})
