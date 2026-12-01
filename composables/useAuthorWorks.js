// Other books an author wrote, for a standalone book's detail page.
//
// The library alone can't answer this (it only knows what you own), so the
// author's bibliography comes from Open Library's search, most-published
// works first, with covers. Results are kept on the device per author and
// refreshed every couple of weeks; offline, the stored list is used as is.
import { computed, watch } from 'vue'
import { authorGroupName, saveAuthorGroup, suggestionCover, suggestionPath, useSeriesSuggestions } from '~/composables/useSeriesSuggestions'

// v2: earlier builds stored the works here too; their timestamps must not
// stop the first fetch into the suggestions store.
const CACHE_PREFIX = 'bookish:author-works:v2:'
const MAX_AGE_MS = 1000 * 60 * 60 * 24 * 14
const LIMIT = 18

export const normalizeWorkTitle = (value) => String(value || '')
  .toLowerCase()
  .replace(/\s*[:(\[].*$/, '')
  .replace(/^(the|a|an)\s+/, '')
  .replace(/[^a-z0-9]+/g, ' ')
  .trim()

const normalizeName = (value) => String(value || '').toLowerCase().replace(/[^a-z]+/g, ' ').trim()

// Study guides, box sets and the like are not "books the author wrote".
const NOT_A_WORK = /\b(summary|study guide|sparknotes|cliffsnotes|analysis of|box(ed)? set|boxset|collection set|omnibus|complete works|works of|novels of|unabridged|annotated|illustrated edition|coloring book|calendar|quotes?)\b/i

export function worksFromSearch(docs = [], author = '') {
  const wanted = normalizeName(author)
  const seen = new Set()
  const works = []
  for (const doc of docs) {
    const raw = String(doc?.title || '').trim()
    // "[collection/set]" marks a box set; other brackets ("[1/2]") are noise.
    if (!raw || NOT_A_WORK.test(raw) || /\[[^\]]*(collection|set|box)[^\]]*\]/i.test(raw)) continue
    const title = raw.replace(/\s*\[[^\]]*\]/g, '').trim()
    if (!title) continue
    const names = (doc.author_name || []).map(normalizeName)
    if (wanted && !names.includes(wanted)) continue
    // Anthologies list many authors; keep books that are the author's own.
    if (names.length > 2) continue
    const key = normalizeWorkTitle(title)
    if (!key || seen.has(key)) continue
    seen.add(key)
    works.push({
      key,
      title,
      year: Number(doc.first_publish_year) || null,
      cover: doc.cover_i ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg` : '',
    })
    if (works.length >= LIMIT) break
  }
  return works
}

// When the author's list was last fetched; the works themselves live in the
// series-suggestions store under the author's group (see saveAuthorGroup).
const readFetchedAt = (author) => {
  try {
    return Number(JSON.parse(localStorage.getItem(CACHE_PREFIX + normalizeName(author)) || 'null')?.fetchedAt) || 0
  } catch {
    return 0
  }
}

const writeFetchedAt = (author) => {
  try {
    localStorage.setItem(CACHE_PREFIX + normalizeName(author), JSON.stringify({ fetchedAt: Date.now() }))
  } catch {
    // Storage full: the list is simply fetched again next time.
  }
}

export const workSlug = (title) => normalizeWorkTitle(title).replace(/\s+/g, '-')

const inflight = new Map()

export async function fetchAuthorWorks(author, { force = false } = {}) {
  const name = String(author || '').trim()
  if (!name || typeof fetch === 'undefined') return false
  if (!force && Date.now() - readFetchedAt(name) < MAX_AGE_MS) return false
  const key = normalizeName(name)
  if (inflight.has(key)) return inflight.get(key)

  const params = new URLSearchParams({
    author: name,
    sort: 'editions',
    limit: '60',
    fields: 'title,author_name,first_publish_year,cover_i',
  })
  const request = fetch(`https://openlibrary.org/search.json?${params.toString()}`)
    .then((response) => (response.ok ? response.json() : Promise.reject(new Error(`HTTP ${response.status}`))))
    .then((data) => {
      const works = worksFromSearch(data?.docs, name).map((work) => ({ ...work, slug: workSlug(work.title) }))
      saveAuthorGroup(name, works)
      writeFetchedAt(name)
      return true
    })
    .catch((error) => {
      // Offline or a failed lookup: tried again on the next visit.
      console.warn('[author works] Lookup failed for', name, error)
      return false
    })
    .finally(() => inflight.delete(key))
  inflight.set(key, request)
  return request
}

// The author's works, live from the suggestions store (so on-device covers and
// fetched details show as soon as they land), most-published first. Each one
// opens its own detail page, like a series' missing book.
export function useAuthorWorks(authorRef) {
  const group = computed(() => (authorRef.value ? authorGroupName(authorRef.value) : ''))
  const { installments } = useSeriesSuggestions(group)
  const works = computed(() => Object.entries(installments.value || {})
    .filter(([, entry]) => entry?.title)
    .sort(([, a], [, b]) => (Number(a.rank) || 0) - (Number(b.rank) || 0))
    .map(([slug, entry]) => ({
      slug,
      key: normalizeWorkTitle(entry.title),
      title: entry.title,
      year: Number(entry.year) || null,
      cover: suggestionCover(entry) || '',
      coverRemote: entry.cover || '',
      to: suggestionPath(group.value, slug),
    })))
  watch(authorRef, (author) => {
    if (author && import.meta.client) fetchAuthorWorks(author)
  }, { immediate: true })
  return { works }
}
