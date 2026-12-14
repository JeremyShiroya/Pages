// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { wrapSectionHtml, collectChunkSpans, chunkTextIndex, chunkFragments } from './useChunkSpans'
import { buildReadableChunks } from './useTTS'

// Laws of UX, Chapter 1: the chapter title has no full stop, so narration's
// sentence splitter runs it into the epigraph, and "Key Takeaways" into the
// first bullet. Those chunks cross block boundaries.
const CHAPTER = [
  '<section>',
  '<h1><span class="label">Chapter 1. </span>Jakob’s Law</h1>',
  '<blockquote><p>Users spend most of their time on other sites. This means that users prefer your site to work the same way as all the other sites they already know.</p></blockquote>',
  '<p>Jakob Nielsen coined this law in 2000.</p>',
  '<h2>Key Takeaways</h2>',
  '<ul>',
  '<li><p>Users will transfer expectations they have built around one familiar product to another that appears similar.</p></li>',
  '<li><p>By leveraging existing mental models, we can create superior user experiences.</p></li>',
  '<li><p>When making changes, minimize discord by empowering users to continue using a familiar version for a limited time.</p></li>',
  '</ul>',
  '</section>',
].join('')

const render = (html, base = 0) => {
  const { chunks } = buildReadableChunks(html)
  const host = document.createElement('div')
  host.className = 'paged-content'
  host.innerHTML = wrapSectionHtml(html, chunks, base)
  document.body.appendChild(host)
  return { host, chunks }
}

const emptyElements = (host) => [...host.querySelectorAll('*')]
  .filter(el => !el.textContent.trim() && !['BR', 'IMG', 'HR'].includes(el.tagName))

describe('sentences that cross block boundaries', () => {
  it('keeps every block in place and leaves no empty shells', () => {
    const { host, chunks } = render(CHAPTER)
    // Precondition: the splitter really does join the title to the epigraph.
    expect(chunks.some(c => /Jakob’s Law\s+Users spend/.test(c))).toBe(true)
    expect(chunks.some(c => /Key Takeaways\s+Users will/.test(c))).toBe(true)

    expect(host.querySelectorAll('h1')).toHaveLength(1)
    expect(host.querySelector('h1').textContent).toBe('Chapter 1. Jakob’s Law')
    expect(host.querySelectorAll('h1 .label')).toHaveLength(1)
    expect(host.querySelectorAll('blockquote')).toHaveLength(1)
    expect(host.querySelector('blockquote').textContent).toMatch(/^Users spend most/)
    expect(host.querySelectorAll('h2')).toHaveLength(1)
    expect(host.querySelectorAll('li')).toHaveLength(3)
    for (const li of host.querySelectorAll('li')) expect(li.textContent.trim()).not.toBe('')
    expect(emptyElements(host)).toEqual([])

    // No block element ends up inside a chunk span; spans never nest.
    expect(host.querySelector('span[data-tts-chunk] :is(p, h1, h2, blockquote, ul, li, div)')).toBeNull()
    expect(host.querySelector('span[data-tts-chunk] span[data-tts-chunk]')).toBeNull()
    // Structure is otherwise exactly the source's.
    const plain = document.createElement('div')
    plain.innerHTML = CHAPTER
    expect(host.textContent).toBe(plain.textContent)
    host.remove()
  })

  it('wraps a cross-block sentence as one span per block, all with one index', () => {
    const { host, chunks } = render(CHAPTER, 40)
    const idx = 40 + chunks.findIndex(c => /Jakob’s Law\s+Users spend/.test(c))
    const pieces = [...host.querySelectorAll(`span[data-tts-chunk="${idx}"]`)]
    expect(pieces.map(p => p.parentElement.closest('h1, blockquote')?.tagName)).toEqual(['H1', 'BLOCKQUOTE'])
    expect(pieces[0].textContent).toBe('Jakob’s Law')

    // Any fragment resolves to all of them, and the combined text is the chunk.
    expect(chunkFragments(pieces[1])).toEqual(pieces)
    expect(chunkTextIndex(pieces[1]).text.trim()).toBe(chunks[idx - 40].replace(/\s+/g, ' ').trim())

    // Every chunk index still gets a span, in order (anchors and "read from here").
    const seen = []
    collectChunkSpans(host, (i) => { if (!seen.includes(i)) seen.push(i) })
    expect(seen).toEqual(chunks.map((_, i) => 40 + i))
    host.remove()
  })

  it('splits around a block nested between two text runs of the same block', () => {
    const html = '<div>Lead in text <p>inner para</p> and tail.</div>'
    const host = document.createElement('div')
    host.innerHTML = wrapSectionHtml(html, ['Lead in text inner para and tail.'], 0)
    expect(host.querySelector('span[data-tts-chunk] p')).toBeNull()
    expect(host.querySelectorAll('span[data-tts-chunk="0"]')).toHaveLength(3)
    expect(host.querySelectorAll('div > p')).toHaveLength(1)
  })
})
