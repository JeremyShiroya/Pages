// Metadata and document sorting are separate systems. Sorting contributes only
// handling type; it never proves a catalog identity or writes book details.
import { documentTypeOf } from './useDocumentReview'

export const metadataEligible = (book) => documentTypeOf(book) === 'book'
export { metadataCandidateMatches, selectMetadataCandidate, normalizeMetadataText } from '../utils/metadataIdentity'

export const METADATA_FIELDS = ['author', 'blurb', 'genre', 'genreVersion', 'series', 'seriesInstallment', 'seriesTotal', 'seriesChecked', 'seriesStatus', 'publisher', 'publishYear', 'cover', 'webReview', 'externalRatings', 'provenance', 'metaCompleteAt', 'metaCheckedAt', 'metaErrorCount', 'metaMisses', 'seriesRecheckedAt']

export function mergeAutomaticMetadata(current, proposed) {
  const next = { ...current }
  if (!metadataEligible(current)) return next
  for (const field of METADATA_FIELDS) {
    if (!(field in proposed)) continue
    if (current.userDefined === true || current.userDefined?.[field] || field.startsWith('series') && current.userDefined?.series) continue
    if (field === 'seriesTotal' && Number(proposed[field]) < Number(current[field])) continue
    if (field === 'seriesTotal' && current[field] && !proposed[field]) continue
    next[field] = proposed[field]
  }
  return next
}

// "No series" (or a series) only means something when a source that REPORTS
// series (Goodreads, Hardcover, Kobo, Wikidata) took part. Results without
// source tags predate tagging and are trusted as before.
const SERIES_AWARE_SOURCES = ['goodreads', 'hardcover', 'kobo', 'wikidata']
export function seriesAwareSourceConsulted(meta) {
  if (!meta?.primarySource && !Array.isArray(meta?.sourceTags)) return true
  if (Array.isArray(meta?.sourceTags)) return meta.sourceTags.some((tag) => SERIES_AWARE_SOURCES.includes(tag))
  return SERIES_AWARE_SOURCES.includes(meta.primarySource)
}
