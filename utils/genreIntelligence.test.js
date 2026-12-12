import { describe, expect, it } from 'vitest'
import {
  bookGenres,
  canonicalGenre,
  classifyGenres,
  cleanGenreValue,
  formatGenres,
  genreNeedsUpgrade,
  primaryGenre,
  secondaryGenres,
  sourceGenreFields,
  trustedResultGenre,
  GENRE_MIND_VERSION,
} from './genreIntelligence.js'

// Real Open Library subject lists (trimmed), the source of most bad genres.
const OL = {
  goneGirl: ['FICTION / Mystery & Detective / General', 'Married people', 'Crimes against', 'Wives', 'Husbands', 'FICTION / Thrillers', 'FICTION / Suspense', 'Fiction', 'Detective and mystery fiction', 'secrets', 'victims of crimes', 'Mystery & Detective fiction', 'Large type books', 'Disappeared persons', 'Mystery & Detective', 'General', 'Fiction, suspense', 'Fiction, mystery & detective, general', 'Married people, fiction', 'nyt:combined-print-and-e-book-fiction=2012-06-24', 'New York Times bestseller', 'Missing persons', 'Marriage', 'Fiction, thrillers, suspense', 'Suspense', 'Thrillers', 'American Detective and mystery stories', 'Diaries'],
  brokenPrey: ['Private investigators', 'Detective and mystery stories', 'Open Library Staff Picks', 'Fiction', 'Mystery fiction', 'Lucas Davenport (Fictitious character)', 'Davenport, Lucas (Fictitious character)', 'Police', 'Murder', 'Investigation', 'Serial murders, fiction', 'Minnesota, fiction', 'Fiction, mystery & detective, general', 'Mystery & Detective', 'Suspense', 'Minneapolis (minn.), fiction', 'Crime, fiction', 'Fiction, mystery & detective, police procedural'],
  nineteen84: ['futurology', 'censorship', 'surveillance', 'rebels', 'thoughtcrime', 'Newspeak', 'perpetual war', 'Satirical literature', 'English science fiction', 'FICTION CLASSICS', 'Man-woman relationships', 'Political fiction', 'Totalitarisme', 'Fiction', 'Totalitarismo', 'Husbands', 'Classic Literature', 'Distopías', 'Dystopias', 'Ciencia-ficción', 'Cautionary tales and verse', 'Dystopias in literature', 'Suburban life'],
  prideAndPrejudice: ['Fiction, Romance, Historical, Regency', 'Brothers and sisters', 'Courtship', 'English fiction', 'Fiction Classics', 'History', 'Literary Fiction', 'Love stories', 'Sisters', 'Social classes', 'Young women, fiction', 'England, fiction', 'Man-woman relationships, fiction'],
  sapiens: ['Technology and civilization', 'Human beings', 'Historia', 'Civilization', 'World history', 'History', 'Non-Fiction', 'Science', 'SCIENCE / Life Sciences / Evolution', 'Civilization, history', 'Evolution', 'Comics & graphic novels, adaptations', 'Psychology', 'Economic history'],
}

const decide = (...sources) => classifyGenres({ sources })

describe('the genre mind picks one primary genre', () => {
  it('Gone Girl is a thriller, not "Husbands, Police"', () => {
    const result = decide(
      { source: 'openLibrary', genreTags: OL.goneGirl },
      { source: 'goodreads', genreTags: ['Fiction', 'Mystery', 'Thriller', 'Suspense', 'Mystery Thriller', 'Crime', 'Audiobook', 'Book Club'] },
    )
    expect(result.primary).toBe('Thriller')
    expect(result.secondary).toEqual(expect.arrayContaining(['Mystery', 'Crime']))
    expect(result.genres).not.toContain('Husbands')
  })

  it('reads Gone Girl from catalog subjects alone too', () => {
    expect(decide({ source: 'openLibrary', genreTags: OL.goneGirl }).primary).toBe('Thriller')
  })

  it('How to Kill Your Family gets a genre, not "antiheroes"', () => {
    const result = decide(
      { source: 'hardcover', genreTags: ['Antiheroes'] },
      { source: 'goodreads', genreTags: ['Fiction', 'Thriller', 'Mystery', 'Humor', 'Crime', 'Contemporary', 'Audiobook'] },
    )
    expect(result.primary).toBe('Thriller')
    expect(result.genres).not.toContain('Antiheroes')
    expect(result.secondary).toContain('Humor')
  })

  it('a darkly comic blurb can stand in when no source names a genre', () => {
    const result = classifyGenres({
      sources: [{ source: 'openLibrary', genreTags: ['English literature'] }],
      blurb: 'I have killed six members of my family. A darkly comic thriller about a woman who will stop at nothing.',
    })
    expect(result.primary).toBe('Thriller')
  })

  it('Broken Prey is a mystery, never "Minneapolis"', () => {
    const result = decide({ source: 'openLibrary', genreTags: OL.brokenPrey })
    expect(result.primary).toBe('Mystery')
    expect(result.genres.join(' ')).not.toMatch(/Minneapolis|Minnesota|Davenport|Police$/)
    expect(result.secondary.length).toBeLessThanOrEqual(3)
  })

  it('1984 is dystopian, without "totalitarianism" duplicates', () => {
    const result = decide({ source: 'openLibrary', genreTags: OL.nineteen84 })
    expect(result.primary).toBe('Dystopian')
    expect(result.secondary).toContain('Science Fiction')
    expect(result.genres.join(' ')).not.toMatch(/totalitari/i)
    expect(new Set(result.genres).size).toBe(result.genres.length)
  })

  it('Pride and Prejudice is a romance first', () => {
    const result = decide(
      { source: 'openLibrary', genreTags: OL.prideAndPrejudice },
      { source: 'goodreads', genreTags: ['Classics', 'Fiction', 'Romance', 'Historical Fiction', 'Literature'] },
    )
    expect(result.primary).toBe('Romance')
    expect(result.secondary).toContain('Classics')
  })

  it('recognises nonfiction and keeps fiction genres out of it', () => {
    const result = decide({ source: 'openLibrary', genreTags: OL.sapiens })
    expect(result.fiction).toBe(false)
    expect(result.primary).toBe('History')
    expect(result.secondary).toContain('Science')
    expect(result.genres).not.toContain('Graphic Novels')
  })

  it('turns a nonfiction label on a novel into its fiction meaning', () => {
    const result = decide(
      { source: 'goodreads', genreTags: ['Fiction', 'History', 'War'] },
      { source: 'openLibrary', genreTags: ['World War, 1939-1945 -- Fiction', 'Historical fiction'] },
    )
    expect(result.primary).toBe('Historical Fiction')
    expect(result.genres).not.toContain('History')
  })

  it('never makes an audience or status label the primary genre', () => {
    const result = decide({ source: 'goodreads', genreTags: ['Classics', 'Young Adult', 'Fantasy', 'Adventure'] })
    expect(result.primary).toBe('Fantasy')
    // At most one descriptor rides along as a secondary genre.
    expect(result.secondary.filter((name) => ['Classics', 'Young Adult'].includes(name)).length).toBeLessThanOrEqual(1)
  })

  it('returns nothing rather than guessing from themes alone', () => {
    expect(decide({ source: 'openLibrary', genreTags: ['Husbands', 'Police'] }).primary).toBeNull()
    expect(decide({ source: 'openLibrary', genreTags: ['Minneapolis (Minn.)', 'Marriage'] }).genre).toBeNull()
  })

  it('caps secondary genres at three', () => {
    const result = decide({ source: 'goodreads', genreTags: ['Fantasy', 'Romance', 'Adventure', 'Young Adult', 'Magic', 'Humor', 'Horror', 'Mystery'] })
    expect(result.secondary.length).toBeLessThanOrEqual(3)
  })

  it('promotes a strong sub-genre and drops its now-redundant parent', () => {
    const result = decide({ source: 'goodreads', genreTags: ['Thriller', 'Psychological Thriller', 'Mystery', 'Suspense', 'Psychological Thriller'] })
    expect(result.primary).toBe('Psychological Thriller')
    expect(result.secondary).not.toContain('Thriller')
  })
})

describe('reading single labels', () => {
  it('maps catalog headings to canonical genres', () => {
    expect(canonicalGenre('Detective and mystery stories')).toBe('Mystery')
    expect(canonicalGenre('FICTION / Thrillers / Suspense')).toBe('Thriller')
    expect(canonicalGenre('Ciencia-ficción')).toBe('Science Fiction')
    expect(canonicalGenre('Dystopias')).toBe('Dystopian')
    expect(canonicalGenre('Young adult fiction')).toBe('Young Adult')
    expect(canonicalGenre('true crime')).toBe('True Crime')
    expect(canonicalGenre('Husbands')).toBeNull()
    expect(canonicalGenre('Lucas Davenport (Fictitious character)')).toBeNull()
  })

  it('gives each provider a clean genre and keeps its raw tags', () => {
    const fields = sourceGenreFields('openLibrary', OL.nineteen84)
    expect(fields.genre.split(', ')[0]).toBe('Dystopian')
    expect(fields.genreTags).toContain('Totalitarisme')
  })
})

describe('stored genres', () => {
  it('cleans values written before the genre mind', () => {
    expect(cleanGenreValue('Husbands, Police')).toEqual([])
    expect(cleanGenreValue('Antiheroes')).toEqual([])
    expect(cleanGenreValue('Minneapolis (Minn.)')).toEqual([])
    expect(cleanGenreValue('Totalitarianism, Totalitarianisme, Dystopias')[0]).toBe('Dystopian')
  })

  it('shows a classified or user-written value exactly as stored, primary first', () => {
    const book = { genre: 'Cozy Christmas, Romance', genreVersion: GENRE_MIND_VERSION }
    expect(primaryGenre(book)).toBe('Cozy Christmas')
    expect(secondaryGenres(book)).toEqual(['Romance'])
    expect(bookGenres({ genre: 'Thriller, Mystery, Crime', genreVersion: 1 })).toEqual(['Thriller', 'Mystery', 'Crime'])
  })

  it('flags only unlocked, pre-mind genres for a fresh lookup', () => {
    expect(genreNeedsUpgrade({ genre: 'Husbands, Police' })).toBe(true)
    expect(genreNeedsUpgrade({ genre: 'Thriller', genreVersion: GENRE_MIND_VERSION })).toBe(false)
    expect(genreNeedsUpgrade({ genre: 'Husbands', userDefined: { genre: true } })).toBe(false)
    expect(genreNeedsUpgrade({ genre: '' })).toBe(false)
  })

  it('formats primary + secondary as one string', () => {
    expect(formatGenres('Thriller', ['Mystery', 'Crime', 'Mystery'])).toBe('Thriller, Mystery, Crime')
    expect(formatGenres('', 'Mystery, Crime')).toBe('Mystery, Crime')
  })

  it('cleans a result from a server that predates the mind', () => {
    expect(trustedResultGenre({ genre: 'Husbands, Police, Thrillers' })).toBe('Thriller')
    expect(trustedResultGenre({ genre: 'Thriller, Mystery', genreVersion: GENRE_MIND_VERSION })).toBe('Thriller, Mystery')
  })
})
