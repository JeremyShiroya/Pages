// The Add and Edit forms show a book's genres as two fields: one primary genre
// and a comma-separated list of secondary genres. They are stored together as
// one "Primary, Secondary, ..." string (see utils/genreIntelligence.js).
import { ref } from 'vue'
import {
  bookGenres,
  formatGenres,
  splitGenreTags,
  trustedResultGenre,
  GENRE_MIND_VERSION,
  KNOWN_GENRES,
} from '~/utils/genreIntelligence'

export const GENRE_SUGGESTIONS = KNOWN_GENRES.filter((name) => name !== 'Reference')

export function useGenreFields() {
  const genrePrimary = ref('')
  const genreSecondary = ref('')
  let initial = ''

  const value = () => formatGenres(genrePrimary.value.trim(), splitGenreTags(genreSecondary.value))

  // Fill the fields from a stored book (older values are shown cleaned).
  const loadGenres = (book) => {
    const list = bookGenres(book || {})
    genrePrimary.value = list[0] || ''
    genreSecondary.value = list.slice(1).join(', ')
    initial = value()
  }

  // Fill the fields from a metadata search result.
  const applyResultGenres = (result) => {
    const list = splitGenreTags(trustedResultGenre(result))
    if (!list.length) return
    genrePrimary.value = list[0]
    genreSecondary.value = list.slice(1).join(', ')
  }

  // Write the fields into a record that is about to be saved. An older genre
  // the user never touched is left as it was, so the background lookup can
  // still replace it with a properly classified one.
  const commitGenres = (record) => {
    const next = value()
    const legacy = record.genre && !(Number(record.genreVersion) >= GENRE_MIND_VERSION)
    if (legacy && next === initial) return record
    record.genre = next
    if (next) record.genreVersion = GENRE_MIND_VERSION
    else delete record.genreVersion
    return record
  }

  return { genrePrimary, genreSecondary, loadGenres, applyResultGenres, commitGenres }
}
