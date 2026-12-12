// The genre mind.
//
// Book sources describe a book in very different ways, and none of them
// answers "what genre is this?" directly:
//   - Goodreads / Hardcover: community shelves, ordered by votes. The best
//     signal, but mixed with non-genres ("Audiobook", "Book Club", "Adult").
//   - Google Books / Open Library BISAC paths: "FICTION / Thrillers / Suspense".
//   - Open Library / Library of Congress subject headings: mostly THEMES,
//     places and people ("Husbands", "Police", "Minneapolis (Minn.)",
//     "Totalitarianism", "Davenport, Lucas (Fictitious character)") with the
//     odd real genre heading ("Detective and mystery stories") among them.
//   - The blurb: sometimes says it outright ("a gripping psychological
//     thriller"), otherwise only hints ("serial killer", "dragons").
//
// The old pipeline took the first three raw tags from whichever source answered
// first, which is how "Husbands, Police" became Gone Girl's genre. This module
// instead treats every tag as EVIDENCE:
//   1. Each raw tag is broken into segments (BISAC "/", LCSH "--", ", ") and
//      each segment is matched against a closed vocabulary of real genres.
//      Anything that is not a genre — places, characters, themes, formats,
//      marketing noise — contributes nothing (or, for a few strong themes such
//      as "serial murders" or "dragons", only a weak hint).
//   2. Evidence is weighted by how trustworthy the source is and, for ranked
//      sources, by position. Repeats inside one source count with diminishing
//      returns; agreement BETWEEN sources is rewarded.
//   3. The book is decided as fiction or nonfiction first, so "History" on a
//      novel becomes Historical Fiction and "Crime" on a nonfiction book
//      becomes True Crime, and genres from the wrong side are dropped.
//   4. Sub-genres lend weight to their parent ("Dystopian" → Science Fiction);
//      a few well-known sub-genres are promoted to primary when strong.
//   5. One PRIMARY genre is chosen; up to three SECONDARY genres follow, each
//      of which must be backed by more than one stray mention.
//
// Stored format stays one string, primary first: "Thriller, Mystery, Crime".
// `genreVersion` on a book marks a value written by this mind (or the user),
// so older values can be cleaned for display and re-classified in background.

export const GENRE_MIND_VERSION = 1

const MAX_SECONDARY = 3
const MAX_DESCRIPTORS = 1

// ── Vocabulary ───────────────────────────────────────────────────────────────
// kind: fiction | nonfiction | either
// role: genre (may be primary) | descriptor (audience/form/status: secondary
//       only, unless nothing else is known)
// parents: broader genres that receive part of this genre's weight
// promote: a sub-genre specific and common enough to be the primary genre
// inFiction / inNonfiction: what this genre means on the other side
const GENRES = [
  // Fiction
  { name: 'Thriller', kind: 'fiction' },
  { name: 'Psychological Thriller', kind: 'fiction', parents: ['Thriller'], promote: true },
  { name: 'Legal Thriller', kind: 'fiction', parents: ['Thriller'], promote: true },
  { name: 'Spy Thriller', kind: 'fiction', parents: ['Thriller'], promote: true },
  { name: 'Mystery', kind: 'fiction' },
  { name: 'Cozy Mystery', kind: 'fiction', parents: ['Mystery'], promote: true },
  { name: 'Police Procedural', kind: 'fiction', parents: ['Mystery', 'Crime'] },
  { name: 'Crime', kind: 'fiction', inNonfiction: 'True Crime' },
  { name: 'Horror', kind: 'fiction' },
  { name: 'Fantasy', kind: 'fiction' },
  { name: 'Epic Fantasy', kind: 'fiction', parents: ['Fantasy'] },
  { name: 'Urban Fantasy', kind: 'fiction', parents: ['Fantasy'], promote: true },
  { name: 'Dark Fantasy', kind: 'fiction', parents: ['Fantasy'] },
  { name: 'Romantasy', kind: 'fiction', parents: ['Fantasy', 'Romance'], promote: true },
  { name: 'Paranormal', kind: 'fiction' },
  { name: 'Science Fiction', kind: 'fiction' },
  { name: 'Dystopian', kind: 'fiction', parents: ['Science Fiction'], promote: true },
  { name: 'Post-Apocalyptic', kind: 'fiction', parents: ['Science Fiction'], promote: true },
  { name: 'Cyberpunk', kind: 'fiction', parents: ['Science Fiction'] },
  { name: 'Space Opera', kind: 'fiction', parents: ['Science Fiction'] },
  { name: 'Romance', kind: 'fiction' },
  { name: 'Historical Romance', kind: 'fiction', parents: ['Romance', 'Historical Fiction'] },
  { name: 'Contemporary Romance', kind: 'fiction', parents: ['Romance'] },
  { name: 'Romantic Suspense', kind: 'fiction', parents: ['Romance', 'Thriller'] },
  { name: 'Historical Fiction', kind: 'fiction', inNonfiction: 'History' },
  { name: 'Literary Fiction', kind: 'fiction' },
  { name: 'Contemporary Fiction', kind: 'fiction' },
  { name: "Women's Fiction", kind: 'fiction' },
  { name: 'Family Saga', kind: 'fiction' },
  { name: 'Coming of Age', kind: 'fiction' },
  { name: 'Adventure', kind: 'fiction' },
  { name: 'Western', kind: 'fiction' },
  { name: 'War Fiction', kind: 'fiction', inNonfiction: 'Military History' },
  { name: 'Humor', kind: 'either' },
  { name: 'Satire', kind: 'fiction' },
  { name: 'Political Fiction', kind: 'fiction', inNonfiction: 'Politics' },
  { name: 'Magical Realism', kind: 'fiction' },
  { name: 'Gothic', kind: 'fiction' },
  { name: 'Fairy Tales', kind: 'fiction' },
  { name: 'Mythology', kind: 'either' },
  { name: 'Christian Fiction', kind: 'fiction', inNonfiction: 'Religion' },
  { name: 'Erotica', kind: 'fiction' },
  { name: 'Poetry', kind: 'either', form: true },
  { name: 'Drama', kind: 'either', form: true },
  { name: 'Graphic Novels', kind: 'either', form: true },
  // Descriptors: audience, form, status
  { name: 'Classics', kind: 'either', role: 'descriptor' },
  { name: 'Young Adult', kind: 'either', role: 'descriptor' },
  { name: 'New Adult', kind: 'fiction', role: 'descriptor' },
  { name: 'Middle Grade', kind: 'either', role: 'descriptor' },
  { name: "Children's", kind: 'either', role: 'descriptor' },
  { name: 'Short Stories', kind: 'fiction', role: 'descriptor', form: true },
  { name: 'LGBTQ+', kind: 'either', role: 'descriptor' },
  // Nonfiction
  { name: 'Biography', kind: 'nonfiction' },
  { name: 'Memoir', kind: 'nonfiction' },
  { name: 'History', kind: 'nonfiction', inFiction: 'Historical Fiction' },
  { name: 'Military History', kind: 'nonfiction', parents: ['History'], inFiction: 'War Fiction' },
  { name: 'True Crime', kind: 'nonfiction', inFiction: 'Crime' },
  { name: 'Science', kind: 'nonfiction' },
  { name: 'Mathematics', kind: 'nonfiction', parents: ['Science'] },
  { name: 'Nature', kind: 'nonfiction' },
  { name: 'Psychology', kind: 'nonfiction' },
  { name: 'Philosophy', kind: 'nonfiction' },
  { name: 'Self-Help', kind: 'nonfiction' },
  { name: 'Business', kind: 'nonfiction' },
  { name: 'Economics', kind: 'nonfiction' },
  { name: 'Personal Finance', kind: 'nonfiction', parents: ['Business'] },
  { name: 'Politics', kind: 'nonfiction', inFiction: 'Political Fiction' },
  { name: 'Sociology', kind: 'nonfiction' },
  { name: 'Religion', kind: 'nonfiction', inFiction: 'Christian Fiction' },
  { name: 'Spirituality', kind: 'nonfiction' },
  { name: 'Health', kind: 'nonfiction' },
  { name: 'Parenting', kind: 'nonfiction' },
  { name: 'Cooking', kind: 'nonfiction' },
  { name: 'Travel', kind: 'nonfiction' },
  { name: 'Art', kind: 'nonfiction' },
  { name: 'Music', kind: 'nonfiction' },
  { name: 'Sports', kind: 'nonfiction' },
  { name: 'Technology', kind: 'nonfiction' },
  { name: 'Education', kind: 'nonfiction' },
  { name: 'Essays', kind: 'nonfiction' },
  { name: 'Law', kind: 'nonfiction' },
  { name: 'Reference', kind: 'nonfiction', role: 'descriptor' },
]

const GENRE = new Map(GENRES.map((genre) => [genre.name, { role: 'genre', parents: [], ...genre }]))
export const KNOWN_GENRES = GENRES.map((genre) => genre.name)
const CANONICAL_BY_KEY = new Map(KNOWN_GENRES.map((name) => [keyOf(name), name]))

// Near-ties (within TIE_MARGIN) go to the genre earlier in this list: the one a
// reader would name first. A mystery marketed as suspense is a thriller; a
// thriller with a love story is still a thriller.
const PRECEDENCE = [
  'Psychological Thriller', 'Dystopian', 'Romantasy', 'Horror', 'Thriller', 'Fantasy',
  'Science Fiction', 'Romance', 'Mystery', 'Historical Fiction', 'Crime', 'Adventure',
  'Literary Fiction', 'Memoir', 'Biography', 'History', 'True Crime', 'Self-Help',
]
const TIE_MARGIN = 0.1

// ── Tag rules ────────────────────────────────────────────────────────────────
// Rules are tried in order against a normalized segment; a match is cut out of
// the segment and matching continues on what is left, so "true crime" never
// also yields Crime and "science fiction" never also yields a fiction marker.
// Strength 1 is a genre label; below ~0.5 is a thematic hint only.
const rule = (re, ...adds) => ({ re, cut: new RegExp(re.source, 'g'), adds })
const RULES = [
  // Combined labels first
  rule(/\bmystery[\s,/&and]*thrillers?\b|\bthrillers?[\s,/&and]*mystery\b/, ['Thriller', 0.8], ['Mystery', 0.8]),
  rule(/\bmystery[\s,/&and]*suspense\b|\bsuspense[\s,/&and]*mystery\b/, ['Thriller', 0.8], ['Mystery', 0.8]),
  rule(/\bcrime[\s,/&and]*thrillers?\b/, ['Thriller', 0.9], ['Crime', 0.7]),
  rule(/\bromantic suspense\b/, ['Romantic Suspense', 1]),
  rule(/\bpsychological (?:thrillers?|suspense)\b|\bdomestic (?:thrillers?|suspense|noir)\b/, ['Psychological Thriller', 1]),
  rule(/\blegal (?:thrillers?|stories|fiction)\b|\blegal\b(?=.*\bthrill)/, ['Legal Thriller', 1]),
  rule(/\b(?:spy|espionage)(?: thrillers?| stories| fiction| novels?)?\b|\bspies\b/, ['Spy Thriller', 0.85]),
  rule(/\bcozy\b|\bcosy\b/, ['Cozy Mystery', 1]),
  rule(/\bpolice procedurals?\b|\bprocedurals?\b/, ['Police Procedural', 1]),
  rule(/\btrue crime\b/, ['True Crime', 1]),
  rule(/\burban fantasy\b/, ['Urban Fantasy', 1]),
  rule(/\b(?:epic|high) fantasy\b|\bsword and sorcery\b/, ['Epic Fantasy', 1]),
  rule(/\bdark fantasy\b|\bgrimdark\b/, ['Dark Fantasy', 1]),
  rule(/\bromantasy\b|\bfantasy romance\b|\bromantic fantasy\b/, ['Romantasy', 1]),
  rule(/\bparanormal romance\b/, ['Paranormal', 0.8], ['Romance', 0.8]),
  rule(/\bhistorical romance\b|\bregency romance\b|\bromance[\s,/]+historical\b/, ['Historical Romance', 1]),
  rule(/\bcontemporary romance\b|\bromance[\s,/]+contemporary\b/, ['Contemporary Romance', 1]),
  // Bare "historical" only as a whole segment (BISAC "Fiction / Historical"),
  // never inside a theme like "historical negationism".
  rule(/\bhistorical (?:fiction|novels?|stories)\b|\bfiction[\s,/]+historical\b|^historical$/, ['Historical Fiction', 1]),
  rule(/\bliterary criticism\b|\bcriticism\b/, ['Essays', 0.7]),
  rule(/\bliterary (?:fiction|novels?)\b|\bfiction[\s,/]+literary\b|^literary$/, ['Literary Fiction', 1]),
  rule(/\bwomen'?s fiction\b|\bchick lit\b/, ["Women's Fiction", 1]),
  rule(/\bcontemporary (?:fiction|literature|novels?)\b|\bcontemporary\b/, ['Contemporary Fiction', 0.8]),
  rule(/\bfamily sagas?\b|\bsagas?\b/, ['Family Saga', 1]),
  rule(/\bcoming of age\b|\bbildungsroman\b/, ['Coming of Age', 1]),
  rule(/\bdystopi\w*\b|\bdistopi\w*\b|\banti-?utopia\w*\b/, ['Dystopian', 1]),
  rule(/\bpost-?apocalyptic\b|\bapocalyptic\b/, ['Post-Apocalyptic', 1]),
  rule(/\bcyberpunk\b/, ['Cyberpunk', 1]),
  rule(/\bspace opera\b/, ['Space Opera', 1]),
  rule(/\bscience[- ]?fictions?\b|\bsci-?fi\b|\bciencia-?ficcion\b|\bscience-fiction\b|\bfantascienza\b/, ['Science Fiction', 1]),
  rule(/\bmagic(?:al)? realism\b/, ['Magical Realism', 1]),
  rule(/\bgothic\b/, ['Gothic', 1]),
  rule(/\bfairy tales?\b|\bfolklore\b|\bfolk tales?\b|\bretellings?\b/, ['Fairy Tales', 1]),
  rule(/\bmytholog\w*\b|\bmyths?\b/, ['Mythology', 0.9]),
  rule(/\bpolitical (?:fiction|novels?|satire)\b/, ['Political Fiction', 1]),
  rule(/\bsatir\w*\b/, ['Satire', 1]),
  rule(/\b(?:dark|black) (?:comedy|humou?r)\b|\bhumou?r\w*\b|\bcomed\w*\b|\bcomic (?:fiction|novels?)\b|\bfunny\b/, ['Humor', 1]),
  rule(/\bwar (?:fiction|stories|novels?)\b|\bmilitary fiction\b/, ['War Fiction', 1]),
  rule(/\bmilitary history\b|\bmilitary\b/, ['Military History', 0.9]),
  rule(/\bwesterns?\b/, ['Western', 1]),
  rule(/\bchristian (?:fiction|novels?)\b|\bchristian\b(?=.*\bfiction)|\binspirational fiction\b/, ['Christian Fiction', 1]),
  rule(/\berotic\w*\b/, ['Erotica', 1]),
  rule(/\bgraphic novels?\b|\bcomic books?\b|\bcomic strips?\b|\bcomics?\b|\bmanga\b|\bbandes? dessinees?\b/, ['Graphic Novels', 1]),
  rule(/\bshort stories\b|\bshort story\b|\bstories\b(?=.*\bcollect)|\bnovellas?\b/, ['Short Stories', 1]),
  rule(/\bpoe(?:try|ms?|sia|sie)\b|\bverse novels?\b/, ['Poetry', 1]),
  rule(/\bdrama\b|\bplays\b|\btheat(?:er|re)\b/, ['Drama', 0.9]),
  // Genre families
  rule(/\bthrillers?\b|\bsuspense\b|\bthriller\b|\bthrilling\b/, ['Thriller', 1]),
  rule(/\bmyster\w*\b|\bdetective\w*\b|\bwhodunn?its?\b|\bpolicier\w*\b|\bpolicial\w*\b|\bpoliciaca\b|\bnoir\b|\bsleuths?\b/, ['Mystery', 1]),
  rule(/\bcrime (?:fiction|novels?|stories)\b|\bcrime\b|\bheists?\b|\bcriminal\w*\b|\bgangsters?\b|\bmafia\b|\bcrimes\b/, ['Crime', 0.9]),
  rule(/\bhorror\b|\bterror\b|\bghost stories\b|\bscary\b/, ['Horror', 1]),
  rule(/\bsupernatural\b/, ['Paranormal', 0.6], ['Horror', 0.4]),
  rule(/\bparanormal\b|\bvampires?\b|\bwerewolves?\b|\bshapeshifters?\b|\bwitches\b/, ['Paranormal', 0.9]),
  rule(/\bfantas\w*\b|\bfantastique\b|\bfantastica\b/, ['Fantasy', 1]),
  rule(/\bromance\b|\bromantic\b|\blove stories\b|\blove story\b|\bromans? d'amour\b|\bnovela romantica\b/, ['Romance', 1]),
  rule(/\badventure\w*\b|\baventur\w*\b|\baction\b/, ['Adventure', 0.9]),
  // Audience / form / status
  rule(/\bclassics?\b|\bclassic literature\b|\bclassiques?\b|\bclasicos?\b/, ['Classics', 1]),
  rule(/\byoung adult\b|\bteen\w*\b|\bya\b|\badolescen\w*\b/, ['Young Adult', 1]),
  rule(/\bnew adult\b/, ['New Adult', 1]),
  rule(/\bmiddle grade\b/, ['Middle Grade', 1]),
  rule(/\bchildren'?s\b|\bjuvenile\b|\bkids\b|\bpicture books?\b/, ["Children's", 0.9]),
  rule(/\blgbt\w*\b|\bqueer\b|\bgay\b|\blesbian\b/, ['LGBTQ+', 0.9]),
  // Nonfiction
  rule(/\bautobiograph\w*\b|\bmemoirs?\b/, ['Memoir', 1]),
  rule(/\bbiograph\w*\b/, ['Biography', 1]),
  rule(/\bself[- ]?help\b|\bpersonal (?:growth|development)\b|\bself[- ]improvement\b|\bproductivity\b|\bmotivation\w*\b|\bself[- ]?(?:actualization|realization)\b|\bbehavior modification\b|\bhabits?\b|\bgoal setting\b|\btime management\b/, ['Self-Help', 1]),
  rule(/\bpersonal finance\b|\binvesting\b|\binvestments?\b|\bmoney\b/, ['Personal Finance', 1]),
  rule(/\bbusiness\w*\b|\bmanagement\b|\bleadership\b|\bentrepreneur\w*\b|\bmarketing\b/, ['Business', 1]),
  rule(/\beconomic\w*\b|\bfinance\b/, ['Economics', 1]),
  rule(/\bpsycholog\w*\b|\bneuroscience\b/, ['Psychology', 1]),
  rule(/\bphilosoph\w*\b|\bethics\b|\bstoicism\b/, ['Philosophy', 1]),
  rule(/\bpolitic\w*\b|\bgovernment\b|\bcurrent affairs\b|\bcurrent events\b/, ['Politics', 1]),
  rule(/\bsociolog\w*\b|\bsocial sciences?\b|\banthropolog\w*\b|\bfeminis\w*\b|\bcultural studies\b/, ['Sociology', 1]),
  rule(/\bmathemati\w*\b/, ['Mathematics', 1]),
  rule(/\bpopular science\b|\bscien\w*\b|\bphysics\b|\bbiology\b|\bastronom\w*\b|\bchemistry\b|\bevolution\b|\blife sciences\b/, ['Science', 1]),
  rule(/\bnature\b|\benvironment\w*\b|\becology\b|\banimals\b|\bnatural history\b/, ['Nature', 0.9]),
  // History the subject, not every word that starts "histor-" ("historical
  // negationism" is a theme of 1984, not a genre).
  rule(/\bhistory\b|\bhistories\b|\bhistoria\b|\bhistoire\b|\bhistorical (?:studies|chronology|geography)\b|\bhistoriography\b/, ['History', 1]),
  rule(/\breligio\w*\b|\btheolog\w*\b|\bchristianity\b|\bbible\b|\bislam\b|\bjudaism\b|\bbuddhism\b/, ['Religion', 1]),
  rule(/\bspiritual\w*\b|\bmindfulness\b|\bmeditation\b|\bnew age\b/, ['Spirituality', 1]),
  rule(/\bhealth\b|\bfitness\b|\bnutrition\b|\bdiet\w*\b|\bmedic\w*\b|\bwellness\b/, ['Health', 1]),
  rule(/\bparenting\b|\bchild rearing\b/, ['Parenting', 1]),
  rule(/\bcook\w*\b|\brecipes?\b|\bfood\b|\bculinary\b/, ['Cooking', 1]),
  rule(/\btravel\w*\b/, ['Travel', 1]),
  rule(/\bart\b|\barts\b|\bphotography\b|\bdesign\b|\barchitecture\b/, ['Art', 0.9]),
  rule(/\bmusic\w*\b/, ['Music', 1]),
  rule(/\bsports?\b|\bfootball\b|\bsoccer\b|\bbaseball\b|\bbasketball\b/, ['Sports', 1]),
  rule(/\btechnolog\w*\b|\bcomputers?\b|\bprogramming\b|\bsoftware\b|\binternet\b/, ['Technology', 1]),
  rule(/\beducation\w*\b|\bstudy aids?\b|\bteaching\b/, ['Education', 1]),
  rule(/\bessays?\b/, ['Essays', 1]),
  rule(/\blaw\b|\blegal\b/, ['Law', 0.9]),
  rule(/\breference\b|\bdictionar\w*\b|\bencyclopedi\w*\b/, ['Reference', 1]),
  // Thematic hints: weak evidence only, never a genre by themselves at full
  // strength. These are the subject headings that used to leak in as genres.
  rule(/\bserial (?:murders?|murderers?|killers?|killings?)\b|\bpsychopaths?\b/, ['Thriller', 0.4], ['Crime', 0.4]),
  rule(/\bmurders?\b|\bhomicides?\b|\bkillers?\b|\bmeurtres?\b/, ['Crime', 0.4], ['Mystery', 0.25]),
  rule(/\bpolice\b|\bdetectives?\b|\bprivate investigators?\b|\binvestigations?\b|\benquetes?\b|\bpolicemen\b/, ['Mystery', 0.35], ['Crime', 0.3]),
  rule(/\bmissing persons\b|\bdisappeared persons\b|\bdisappearances?\b|\bkidnapping\b/, ['Mystery', 0.35], ['Thriller', 0.3]),
  rule(/\btotalitarian\w*\b|\btotalitarism\w*\b|\btotalitarisme\b|\bsurveillance\b|\bthought control\b/, ['Dystopian', 0.45]),
  rule(/\bdragons?\b|\bwizards?\b|\bmagic\w*\b|\belves\b|\bsorcer\w*\b|\bquests?\b|\bimaginary wars\b/, ['Fantasy', 0.35]),
  rule(/\binterplanetary\b|\bextraterrestrial\b|\baliens?\b|\bspace\b|\brobots?\b|\btime travel\b|\bandroids?\b|\bspaceships?\b/, ['Science Fiction', 0.35]),
  rule(/\bghosts?\b|\bhaunted\b|\bdemons?\b|\bzombies?\b|\bmonsters?\b/, ['Horror', 0.35]),
  rule(/\bman-woman relationships\b|\bcourtship\b|\blove\b/, ['Romance', 0.3]),
  rule(/\bworld war\b|\b19(?:14|39)-19(?:18|45)\b|\bsoldiers\b|\bbattles?\b/, ['War Fiction', 0.35]),
]

// Markers say only "this is fiction / nonfiction". They never become genres.
const FICTION_MARKER = /\bfiction\b|\bficcion\b|\bnovels?\b|\bnovela\b|\bromans?\b|\bnouvelles\b|\bliterature\b|\bliterary\b|\bfictitious\b|\bstories\b|\bprose\b|\btales\b/
const NONFICTION_MARKER = /\bnon-?fiction\b|\bnonfiction\b|\bstudy and teaching\b|\bcriticism and interpretation\b|\bhandbooks?\b|\bmanuals?\b/

// Never evidence of anything: catalog bookkeeping, marketing, formats, and the
// literal "fictitious character" / "imaginary place" headings.
const NOISE = /\bnyt:|new york times|bestsell|\bopen library\b|staff picks|large (?:type|print)|accessible book|protected daisy|\bin library\b|overdrive|open_syllabus|translations? into|\bspecimens\b|\bfacsimiles\b|\bmanuscripts\b|\breviewed\b|\bbook club\b|\baudiobooks?\b|\bebooks?\b|\bkindle\b|\bunfinished\b|\bto-read\b|\bcurrently-reading\b|\bfavou?rites?\b|\bowned\b|\bdnf\b|\bfictitious character\b|\bfictional character\b|\bimaginary place\b|\blugar imaginario\b|\bmedia tie-in\b|\bhistory and criticism\b|\bcriticism and interpretation\b|\bstudy guides?\b|^general$|^adults?$|^\d{3,4}(?:-\d{2,4})?$/

// Sources, in order of how much their genre tags can be trusted.
const SOURCE_PROFILE = {
  user: { weight: 1.3, ordered: true },
  goodreads: { weight: 1, ordered: true },
  hardcover: { weight: 0.85, ordered: true },
  stored: { weight: 0.8, ordered: true },
  googleBooks: { weight: 0.8, ordered: false },
  kobo: { weight: 0.7, ordered: false },
  publisher: { weight: 0.6, ordered: false },
  wikidata: { weight: 0.6, ordered: false },
  openLibrary: { weight: 0.55, ordered: false },
  libraryOfCongress: { weight: 0.5, ordered: false },
  internetArchive: { weight: 0.4, ordered: false },
  openAlex: { weight: 0.2, ordered: false },
  blurb: { weight: 1, ordered: false },
}
const DEFAULT_PROFILE = { weight: 0.5, ordered: false }
const RANK_DECAY = 0.88

// ── Normalization ────────────────────────────────────────────────────────────
function keyOf(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[’`]/g, "'")
    .replace(/[^a-z0-9'+]+/g, '')
}

function normalizeText(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[’`]/g, "'")
    .replace(/&/g, ' and ')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// A source's genre field may be an array of tags or one "a, b; c" string.
export function splitGenreTags(value) {
  if (!value) return []
  const list = Array.isArray(value) ? value : String(value).split(/\s*[;,|]\s*/)
  return list.map((item) => String(item ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean)
}

// Break one raw tag into segments: "FICTION / Mystery & Detective / General",
// "Totalitarianism -- Fiction", "Fiction, thrillers, suspense".
// BISAC paths name sub-genres as "parent / qualifier"; join those back into one
// label before the path is split, or "Romance / Historical" reads as two genres.
const COMPOUNDS = [
  [/\bromance\s*[,/>-]+\s*historical\b/g, 'historical romance'],
  [/\bromance\s*[,/>-]+\s*contemporary\b/g, 'contemporary romance'],
  [/\bromance\s*[,/>-]+\s*(?:fantasy|paranormal)\b|\bfantasy\s*[,/>-]+\s*romance\b/g, 'romantasy'],
  [/\bromance\s*[,/>-]+\s*suspense\b/g, 'romantic suspense'],
  [/\bthrillers?\s*[,/>-]+\s*psychological\b/g, 'psychological thriller'],
  [/\bthrillers?\s*[,/>-]+\s*legal\b/g, 'legal thriller'],
  [/\bthrillers?\s*[,/>-]+\s*espionage\b/g, 'spy thriller'],
  [/\bthrillers?\s*[,/>-]+\s*crime\b/g, 'crime thriller'],
  [/\bfantasy\s*[,/>-]+\s*(epic|urban|dark)\b/g, '$1 fantasy'],
  [/\bscience fiction\s*[,/>-]+\s*(apocalyptic|post-apocalyptic|cyberpunk|space opera)\b/g, '$1'],
  [/\bmystery and detective\s*[,/>-]+\s*(cozy|police procedural)\b/g, '$1'],
]

function segmentsOf(tag) {
  let text = normalizeText(tag)
  for (const [re, replacement] of COMPOUNDS) text = text.replace(re, replacement)
  return text
    .split(/\s*(?:\/|--|>|»|:|,|;|\(|\))\s*/)
    .map((segment) => segment.trim())
    .filter(Boolean)
}

// Read one raw tag. Returns { matches: [[genre, strength]], fiction, nonfiction }.
// The same few thousand headings recur across every book; read each once.
const tagCache = new Map()
const TAG_CACHE_LIMIT = 5000

export function readGenreTag(tag) {
  const key = String(tag ?? '')
  const cached = tagCache.get(key)
  if (cached) return cached
  const result = readGenreTagUncached(key)
  if (tagCache.size >= TAG_CACHE_LIMIT) tagCache.clear()
  tagCache.set(key, result)
  return result
}

function readGenreTagUncached(tag) {
  const result = { matches: [], fiction: false, nonfiction: false }
  const raw = normalizeText(tag)
  if (!raw || raw.length > 90) return result
  if (/\bfictitious character\b|\bfictional character\b|\bimaginary place\b|\blugar imaginario\b/.test(raw)) return result

  for (let segment of segmentsOf(tag)) {
    if (NOISE.test(segment)) continue
    if (NONFICTION_MARKER.test(segment)) {
      result.nonfiction = true
      segment = segment.replace(NONFICTION_MARKER, ' ').trim()
    }
    for (const { re, cut, adds } of RULES) {
      if (!segment) break
      if (!re.test(segment)) continue
      segment = segment.replace(cut, ' ').replace(/\s+/g, ' ').trim()
      for (const [name, strength] of adds) result.matches.push([name, strength])
    }
    if (segment && FICTION_MARKER.test(segment)) result.fiction = true
  }

  // A heading subdivided as fiction ("History -- Fiction") is about fiction.
  if (result.fiction && result.matches.length) {
    result.matches = result.matches.map(([name, strength]) => {
      const target = GENRE.get(name)?.inFiction
      return target ? [target, strength * 0.8] : [name, strength]
    })
  }
  return result
}

// Explicit self-descriptions and strong hints in a blurb.
const BLURB_EXPLICIT = /\b(?:a|an|this|the|her|his|their|my)\s+(?:(?:\w+[- ]){0,3}?)(psychological thriller|domestic thriller|legal thriller|spy thriller|thriller|whodunn?it|murder mystery|cozy mystery|mystery|crime novel|crime thriller|police procedural|ghost story|horror (?:novel|story)|romantasy|epic fantasy|urban fantasy|fantasy|dystopian (?:novel|classic|vision|world|future|society)|dystopia|science fiction|space opera|love story|romance|romantic comedy|historical novel|historical fiction|family saga|coming-of-age (?:story|novel)|coming of age story|literary novel|satire|fable|western|memoir|biography|self-help book|true crime|essay collection)\b/g
const BLURB_HINTS = [
  [/\bserial killers?\b|\bkill(?:s|ed|er|ers|ing)?\b|\bmurder(?:ed|er|s)?\b|\bdetective\b|\binvestigat\w+\b|\bpolice\b|\bmissing\b|\bdisappear\w*\b|\bsuspects?\b/g, [['Crime', 0.12], ['Mystery', 0.1], ['Thriller', 0.1]]],
  [/\btwists?\b|\bpage-?turner\b|\bgripping\b|\bheart-?pounding\b|\bedge of (?:your|the) seat\b|\bsuspense\w*\b|\bchilling\b/g, [['Thriller', 0.18]]],
  [/\bdragons?\b|\bmagic\w*\b|\bkingdoms?\b|\bsorcer\w+\b|\bwizards?\b|\bprophecy\b|\bfae\b|\bspells?\b/g, [['Fantasy', 0.18]]],
  [/\bspaceships?\b|\bplanets?\b|\bgalax\w+\b|\baliens?\b|\bandroids?\b|\brobots?\b|\bstarships?\b/g, [['Science Fiction', 0.18]]],
  [/\btotalitarian\b|\bbig brother\b|\bregime\b|\bsurveillance\b|\bthought police\b/g, [['Dystopian', 0.2]]],
  [/\bhaunt\w*\b|\bghosts?\b|\bdemons?\b|\bterrif\w+\b|\bnightmare\b/g, [['Horror', 0.15]]],
  [/\bfall(?:s|ing)? in love\b|\bromance\b|\bswoon\w*\b|\bhappily ever after\b|\bheart(?:throb|break)\b/g, [['Romance', 0.18]]],
  [/\bdarkly comic\b|\bhilarious\b|\bwickedly funny\b|\bblack comedy\b|\bdark comedy\b|\blaugh-out-loud\b/g, [['Humor', 0.3]]],
]
const BLURB_EXPLICIT_MAP = {
  'psychological thriller': 'Psychological Thriller',
  'domestic thriller': 'Psychological Thriller',
  'legal thriller': 'Legal Thriller',
  'spy thriller': 'Spy Thriller',
  thriller: 'Thriller',
  whodunit: 'Mystery',
  whodunnit: 'Mystery',
  'murder mystery': 'Mystery',
  'cozy mystery': 'Cozy Mystery',
  mystery: 'Mystery',
  'crime novel': 'Crime',
  'crime thriller': 'Thriller',
  'police procedural': 'Police Procedural',
  'ghost story': 'Horror',
  romantasy: 'Romantasy',
  'epic fantasy': 'Epic Fantasy',
  'urban fantasy': 'Urban Fantasy',
  fantasy: 'Fantasy',
  dystopia: 'Dystopian',
  'science fiction': 'Science Fiction',
  'space opera': 'Space Opera',
  'love story': 'Romance',
  romance: 'Romance',
  'romantic comedy': 'Romance',
  'historical novel': 'Historical Fiction',
  'historical fiction': 'Historical Fiction',
  'family saga': 'Family Saga',
  'coming of age story': 'Coming of Age',
  'literary novel': 'Literary Fiction',
  satire: 'Satire',
  fable: 'Fairy Tales',
  western: 'Western',
  memoir: 'Memoir',
  'self-help book': 'Self-Help',
  biography: 'Biography',
  'true crime': 'True Crime',
  'essay collection': 'Essays',
}

function blurbEvidence(blurb) {
  const text = normalizeText(blurb)
  const evidence = new Map()
  if (!text) return evidence
  const add = (name, strength) => evidence.set(name, Math.min(0.9, (evidence.get(name) || 0) + strength))
  // Hints ("darkly comic", "dragons") only break ties between real labels;
  // they may never outvote a source's own shelves.
  const hinted = new Map()
  const addHint = (name, strength) => {
    const room = Math.max(0, 0.1 - (hinted.get(name) || 0))
    const amount = Math.min(room, strength)
    if (!amount) return
    hinted.set(name, (hinted.get(name) || 0) + amount)
    add(name, amount)
  }
  for (const match of text.matchAll(BLURB_EXPLICIT)) {
    let phrase = match[1]
    if (/^horror/.test(phrase)) phrase = 'ghost story'
    if (/^dystopian/.test(phrase)) phrase = 'dystopia'
    if (/^coming-of-age/.test(phrase)) phrase = 'coming of age story'
    if (/^self-help/.test(phrase)) phrase = 'self-help book'
    const name = BLURB_EXPLICIT_MAP[phrase]
    if (name) add(name, 0.6)
  }
  for (const [re, adds] of BLURB_HINTS) {
    const hits = Math.min(3, (text.match(re) || []).length)
    if (!hits) continue
    for (const [name, strength] of adds) addHint(name, strength * hits)
  }
  return evidence
}

// ── Classification ───────────────────────────────────────────────────────────
function emptyStat() {
  return { score: 0, sources: new Set(), mentions: 0, bestRank: Infinity, explicit: false }
}

/**
 * Decide a book's primary and secondary genres from every source's tags.
 *
 * @param {object} input
 * @param {Array<{source: string, tags?: string[]|string, genre?: string, genreTags?: string[]}>} input.sources
 * @param {string} [input.blurb]
 * @returns {{ primary: string|null, secondary: string[], genres: string[], genre: string|null,
 *            confidence: number, fiction: boolean|null }}
 */
export function classifyGenres({ sources = [], blurb = '' } = {}) {
  const stats = new Map()
  let fictionVotes = 0
  let nonfictionVotes = 0

  const stat = (name) => {
    if (!stats.has(name)) stats.set(name, emptyStat())
    return stats.get(name)
  }

  // Merge sources of the same kind so two Open Library editions count as one
  // voice, not two.
  const bySource = new Map()
  for (const entry of sources || []) {
    if (!entry) continue
    const source = entry.source || 'unknown'
    const tags = splitGenreTags(entry.genreTags?.length ? entry.genreTags : (entry.tags ?? entry.genre))
    if (!tags.length) continue
    if (!bySource.has(source)) bySource.set(source, [])
    bySource.get(source).push(tags)
  }

  for (const [source, tagLists] of bySource) {
    const profile = SOURCE_PROFILE[source] || DEFAULT_PROFILE
    const contributions = new Map() // genre -> strengths[]
    let sawFiction = false
    let sawNonfiction = false

    for (const tags of tagLists) {
      let rank = 0
      const seenInList = new Set()
      for (const tag of tags) {
        const reading = readGenreTag(tag)
        sawFiction ||= reading.fiction
        sawNonfiction ||= reading.nonfiction
        if (!reading.matches.length) continue
        const decay = profile.ordered ? RANK_DECAY ** rank : 1
        rank += 1
        for (const [name, strength] of reading.matches) {
          if (!GENRE.has(name)) continue
          // One label repeated across a list's editions is one vote.
          const listKey = `${name}:${tag.toLowerCase()}`
          if (seenInList.has(listKey)) continue
          seenInList.add(listKey)
          if (!contributions.has(name)) contributions.set(name, [])
          contributions.get(name).push(strength * decay)
          const s = stat(name)
          s.mentions += 1
          if (profile.ordered && strength >= 0.7) s.bestRank = Math.min(s.bestRank, rank)
        }
      }
    }

    // In an unranked source (catalog subjects, merged across editions), how
    // consistently a genre recurs is the signal: "Fantasy" on twenty headings
    // outweighs "Graphic novels" from one adaptation's record.
    const strongCount = (values) => values.reduce((sum, value) => sum + Math.min(1, value), 0)
    const topCount = Math.max(1, ...[...contributions.values()].map(strongCount))

    for (const [name, values] of contributions) {
      values.sort((a, b) => b - a)
      // Diminishing returns: the third "Mystery & Detective" adds little.
      let combined = values[0] + 0.35 * (values[1] || 0) + 0.15 * (values[2] || 0)
      if (!profile.ordered) combined *= 0.4 + 0.6 * Math.min(1, strongCount(values) / topCount)
      const s = stat(name)
      s.score += profile.weight * combined
      if (values[0] >= 0.5) s.sources.add(source)
      const kind = GENRE.get(name).kind
      if (kind === 'fiction') fictionVotes += profile.weight * Math.min(1, combined)
      if (kind === 'nonfiction') nonfictionVotes += profile.weight * Math.min(1, combined)
    }
    if (sawFiction) fictionVotes += profile.weight * 0.8
    if (sawNonfiction) nonfictionVotes += profile.weight * 0.8
  }

  // The blurb is one more, independent voice.
  for (const [name, strength] of blurbEvidence(blurb)) {
    const s = stat(name)
    s.score += strength
    if (strength >= 0.5) {
      s.sources.add('blurb')
      s.explicit = true
    }
    s.mentions += 1
    const kind = GENRE.get(name)?.kind
    if (kind === 'fiction') fictionVotes += strength * 0.6
    if (kind === 'nonfiction') nonfictionVotes += strength * 0.6
  }

  // Fiction or nonfiction? Decides how ambiguous labels read.
  let fiction = null
  if (fictionVotes > nonfictionVotes * 1.3 && fictionVotes > 0.3) fiction = true
  else if (nonfictionVotes > fictionVotes * 1.3 && nonfictionVotes > 0.3) fiction = false

  if (fiction !== null) {
    for (const [name, s] of [...stats]) {
      const def = GENRE.get(name)
      if (!def || def.kind === 'either') continue
      const wrongSide = fiction ? def.kind === 'nonfiction' : def.kind === 'fiction'
      if (!wrongSide) continue
      stats.delete(name)
      const target = fiction ? def.inFiction : def.inNonfiction
      if (!target) continue
      const t = stat(target)
      // A stray "History" heading on a novel is weak evidence of anything.
      t.score += s.score * 0.5
      // A translated label is a hint, not a vote: it supports the target only
      // through a ranked shelf, never as an independent source or a mention.
      t.bestRank = Math.min(t.bestRank, s.bestRank)
    }
  }

  // Agreement between independent sources is the strongest sign of truth.
  const finalScore = new Map()
  for (const [name, s] of stats) {
    const agreement = 1 + 0.2 * Math.max(0, s.sources.size - 1)
    finalScore.set(name, s.score * agreement)
  }
  // Sub-genres lend half their weight to their parents.
  for (const [name, score] of [...finalScore]) {
    for (const parent of GENRE.get(name)?.parents || []) {
      if (fiction === false && GENRE.get(parent)?.kind === 'fiction') continue
      finalScore.set(parent, (finalScore.get(parent) || 0) + score * 0.5)
      if (!stats.has(parent)) stats.set(parent, emptyStat())
      stats.get(parent).mentions += stats.get(name).mentions
      stats.get(name).sources.forEach((source) => stats.get(parent).sources.add(source))
      stats.get(parent).bestRank = Math.min(stats.get(parent).bestRank, stats.get(name).bestRank)
    }
  }

  const ranked = [...finalScore]
    .filter(([, score]) => score > 0.05)
    .sort((a, b) => b[1] - a[1])
  if (!ranked.length) {
    return { primary: null, secondary: [], genres: [], genre: null, confidence: 0, fiction }
  }

  // A primary needs at least one real genre label (or a pile of hints):
  // "Husbands, Police" hints at a mystery but names no genre.
  const grounded = ([name, score]) => stats.get(name).sources.size >= 1 || score >= 0.5
  const isGenre = (entry) => GENRE.get(entry[0]).role === 'genre' && grounded(entry)
  const pool = ranked.some(isGenre) ? ranked.filter(isGenre) : ranked.filter(grounded)
  if (!pool.length) {
    return { primary: null, secondary: [], genres: [], genre: null, confidence: 0, fiction }
  }
  const precedence = (name) => {
    const index = PRECEDENCE.indexOf(name)
    return index === -1 ? PRECEDENCE.length : index
  }

  // Pick the leader; near-ties go to the genre a reader would name first.
  let [primary, primaryScore] = pool[0]
  for (const [name, score] of pool.slice(1)) {
    if (score < primaryScore * (1 - TIE_MARGIN)) break
    if (precedence(name) < precedence(primary)) {
      primary = name
      primaryScore = score
    }
  }
  // A strong, well-known sub-genre names the book better than its parent:
  // 1984 is Dystopian before it is Science Fiction.
  const promoted = pool
    .filter(([name, score]) => GENRE.get(name).promote
      && GENRE.get(name).parents.includes(primary)
      && score >= primaryScore * 0.45
      && (stats.get(name).sources.size >= 2 || stats.get(name).mentions >= 2 || stats.get(name).bestRank <= 4 || stats.get(name).explicit))
    .sort((a, b) => b[1] - a[1])[0]
  if (promoted) [primary, primaryScore] = promoted

  const supported = (name) => {
    const s = stats.get(name)
    return s.sources.size >= 2 || s.bestRank <= 5 || s.mentions >= 2 || s.explicit
  }
  const redundantWith = (name, other) => keyOf(other).includes(keyOf(name)) && name !== other
  const secondary = []
  let descriptors = 0
  for (const [name, score] of ranked) {
    if (secondary.length >= MAX_SECONDARY) break
    if (name === primary) continue
    if (score < Math.max(0.25, primaryScore * 0.22)) continue
    if (!supported(name)) continue
    // "Psychological Thriller" already says "Thriller".
    if (redundantWith(name, primary) || secondary.some((other) => redundantWith(name, other))) continue
    // "Historical Romance" adds nothing next to Romance and Historical Fiction.
    const parents = GENRE.get(name).parents
    if (parents.length > 1 && parents.every((parent) => parent === primary || secondary.includes(parent))) continue
    // A format (graphic novel, play) usually comes from an adaptation's
    // catalog record; it must be a real part of the book's identity to show.
    if (GENRE.get(name).form && score < primaryScore * 0.65 && stats.get(name).bestRank > 3) continue
    if (GENRE.get(name).role === 'descriptor') {
      if (descriptors >= MAX_DESCRIPTORS) continue
      descriptors += 1
    }
    secondary.push(name)
  }

  const runnerUp = ranked.find(([name]) => name !== primary)?.[1] || 0
  const margin = primaryScore / (primaryScore + runnerUp)
  const volume = Math.min(1, primaryScore / 1.5)
  const confidence = Math.round(Math.min(1, 0.45 * margin + 0.55 * volume) * 100) / 100
  const genres = [primary, ...secondary]
  return { primary, secondary, genres, genre: genres.join(', '), confidence, fiction }
}

// What one provider says, ready for a MetadataSource: its raw tags kept whole
// for the cross-source vote (genreTags), and its own best reading (genre).
export function sourceGenreFields(source, rawTags, { blurb = '' } = {}) {
  const genreTags = dedupe(
    (Array.isArray(rawTags) ? rawTags : splitGenreTags(rawTags))
      .map((tag) => String(tag ?? '').replace(/\s+/g, ' ').trim())
      .filter((tag) => tag && tag.length <= 120),
  ).slice(0, 80)
  const { genre } = classifyGenres({ sources: [{ source, genreTags }], blurb })
  return { genre: genre || null, genreTags }
}

// ── Stored values ────────────────────────────────────────────────────────────
// A canonical genre name for one label, or null when it is not a genre.
export function canonicalGenre(label) {
  const exact = CANONICAL_BY_KEY.get(keyOf(label))
  if (exact) return exact
  const strong = readGenreTag(label).matches
    .filter(([, strength]) => strength >= 0.8)
    .sort((a, b) => b[1] - a[1])[0]
  return strong ? strong[0] : null
}

function dedupe(list) {
  const seen = new Set()
  return list.filter((item) => {
    const key = keyOf(item)
    if (!key || seen.has(key)) return false
    seen.add(key)
    return true
  })
}

const userLockedGenre = (book) => book?.userDefined === true
  || (book?.userDefined && typeof book.userDefined === 'object' && book.userDefined.genre === true)

// A value written before this mind existed: possibly themes, places and a
// random order. Clean it into canonical genres with the primary first.
// Cards call this on every render, so a cleaned value is remembered.
const cleanCache = new Map()

export function cleanGenreValue(value) {
  const tags = splitGenreTags(value)
  if (!tags.length) return []
  const key = tags.join('\u0001')
  if (cleanCache.has(key)) return [...cleanCache.get(key)]
  const cleaned = tags.every((tag) => CANONICAL_BY_KEY.has(keyOf(tag)))
    ? dedupe(tags.map((tag) => CANONICAL_BY_KEY.get(keyOf(tag))))
    : classifyGenres({ sources: [{ source: 'stored', tags }] }).genres
  if (cleanCache.size >= TAG_CACHE_LIMIT) cleanCache.clear()
  cleanCache.set(key, cleaned)
  return [...cleaned]
}

// The genres to show for a book, primary first.
export function bookGenres(bookOrValue) {
  if (bookOrValue == null) return []
  if (typeof bookOrValue === 'string' || Array.isArray(bookOrValue)) return cleanGenreValue(bookOrValue)
  const book = bookOrValue
  // Written by the mind or by the user: shown exactly as stored.
  if (Number(book.genreVersion) >= 1 || userLockedGenre(book)) return dedupe(splitGenreTags(book.genre))
  return cleanGenreValue(book.genre)
}

export const primaryGenre = (bookOrValue) => bookGenres(bookOrValue)[0] || ''
export const secondaryGenres = (bookOrValue) => bookGenres(bookOrValue).slice(1)

// "Thriller", ["Mystery", "Crime"] -> "Thriller, Mystery, Crime"
export function formatGenres(primary, secondary = []) {
  const extra = Array.isArray(secondary) ? secondary : splitGenreTags(secondary)
  return dedupe([...splitGenreTags(primary).slice(0, 1), ...extra]).join(', ')
}

// True when a book's genre predates the mind and should be looked up again.
export function genreNeedsUpgrade(book) {
  if (!book || userLockedGenre(book)) return false
  if (!String(book.genre ?? '').trim()) return false
  return !(Number(book.genreVersion) >= GENRE_MIND_VERSION)
}

// A provider result's genre, made safe to store. Results from this mind carry
// genreVersion; anything else (an older server) is cleaned first.
export function trustedResultGenre(result) {
  if (!result?.genre) return ''
  if (Number(result.genreVersion) >= GENRE_MIND_VERSION) return dedupe(splitGenreTags(result.genre)).join(', ')
  return cleanGenreValue(result.genre).join(', ')
}
