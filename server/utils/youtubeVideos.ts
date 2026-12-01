// YouTube videos ABOUT a book — essays, breakdowns, reviews, summaries,
// "explained" videos — for the book page. No API key: YouTube's own results
// page carries its data as `ytInitialData`, which this reads. The same module
// runs on the server (web) and in the app (native, through CapacitorHttp).
//
// Picking the videos:
//   1. Search a few phrasings of "<title> <author> book …".
//   2. Keep only videos that are really about THIS book: the video title must
//      contain the book's title, and either name the author or read like a
//      book video ("review", "summary", "explained" …). A short or common book
//      title ("Fallen", "Genesis") must also name the author.
//   3. Drop what is not commentary: full audiobooks, trailers and movie
//      clips, Shorts, and very long streams.
//   4. Rank by views (log scale, so one viral video doesn't drown the rest)
//      plus a bonus for the kinds of video the section is for; at most two
//      per channel, so one creator can't fill the row.

export interface BookVideo {
  id: string;
  title: string;
  channel: string;
  durationSeconds: number;
  durationText: string;
  views: number;
  published: string;
  thumbnail: string;
  url: string;
}

interface RawVideo {
  id: string;
  title: string;
  channel: string;
  durationSeconds: number;
  views: number;
  published: string;
  snippet: string;
  thumbnail: string;
}

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9',
};

const STOP_WORDS = new Set(['the', 'a', 'an', 'of', 'and', 'in', 'on', 'to', 'for', 'by', 'at', 'with', 'from', 'is']);
const BOOK_WORDS = /\b(book|novel|review|reviews|summary|summarised|summarized|recap|explained|explanation|analysis|essay|breakdown|ending|themes?|symbolism|chapter|reading|read|booktube|literature|author|interview|lore|characters?|vs\.?\s+(?:the\s+)?(?:film|movie|show)|adaptation)\b/i;
const KIND_BONUS: Array<[RegExp, number]> = [
  [/\b(explained|analysis|essay|breakdown|symbolism|themes?|what (?:most )?people miss|meaning)\b/i, 0.7],
  [/\b(summary|recap|summari[sz]ed)\b/i, 0.5],
  [/\breview\b/i, 0.4],
  [/\b(book vs\.? (?:the )?(?:film|movie|show)|adaptation)\b/i, 0.3],
  [/\b(interview|author)\b/i, 0.2],
];
const LONG_FORM_TALK = /\b(interview|podcast|discussion|conversation|book club|talk|lecture|q\s*&\s*a)\b/i;
const FILM = /\((?:19|20)\d\d\)|\b(film|movie|cinema|based on the novel)\b/i;
const EXCLUDE = /\b(audio\s*book|full audio|unabridged|trailer|official (?:video|clip|teaser)|full movie|movie clip|scene|#shorts|asmr|unboxing|haul|lyrics?)\b/i;

export const normaliseText = (value: string) => String(value || '')
  .toLowerCase()
  .normalize('NFKD')
  .replace(/[̀-ͯ]/g, '')
  .replace(/[’']/g, '')
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();

const significantWords = (value: string) => normaliseText(value)
  .split(' ')
  .filter((word) => word && !STOP_WORDS.has(word));

// "1:02:33" / "9:27" → seconds.
export function durationSeconds(text?: string | null) {
  const parts = String(text || '').trim().split(':').map(Number);
  if (!parts.length || parts.some((part) => !Number.isFinite(part))) return 0;
  return parts.reduce((total, part) => total * 60 + part, 0);
}

// "882,556 views" / "1.2M views" / "No views" → number.
export function viewCount(text?: string | null) {
  const value = String(text || '').replace(/,/g, '').trim();
  const match = value.match(/([\d.]+)\s*([KMB])?/i);
  if (!match) return 0;
  const scale = { K: 1e3, M: 1e6, B: 1e9 }[String(match[2] || '').toUpperCase() as 'K' | 'M' | 'B'] || 1;
  return Math.round(Number(match[1]) * scale);
}

// "9:27" → "9m", "1:02:33" → "1h 2m", "0:45" → "45s".
export function shortDuration(seconds: number) {
  if (!seconds) return '';
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours) return minutes ? `${hours}h ${minutes}m` : `${hours}h`;
  if (minutes) return `${minutes}m`;
  return `${seconds}s`;
}

const runsText = (value: any) => (value?.simpleText ?? (value?.runs || []).map((run: any) => run?.text || '').join('')) || '';

// The video list out of a results page.
// The page's data. The desktop page embeds it as an object literal; the mobile
// page (m.youtube.com — where a phone's request is redirected, whatever the
// app asks for) embeds it as a JS string with \xNN escapes.
function initialData(html: string): any {
  const text = String(html || '');
  const literal = text.match(/var ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/)
    || text.match(/ytInitialData"\]\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);
  if (literal) {
    try { return JSON.parse(literal[1]); } catch {}
  }
  const quoted = text.match(/var ytInitialData\s*=\s*'((?:[^'\\]|\\.)*)'/);
  if (quoted) {
    const json = quoted[1]
      .replace(/\\x([0-9a-fA-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
      .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
      .replace(/\\(.)/g, '$1');
    try { return JSON.parse(json); } catch {}
  }
  return null;
}

export function parseYoutubeSearch(html: string): RawVideo[] {
  const data = initialData(html);
  if (!data) return [];
  const videos: RawVideo[] = [];
  const seen = new Set<string>();
  const walk = (node: any, depth = 0) => {
    if (!node || typeof node !== 'object' || depth > 40) return;
    // Desktop results use videoRenderer, mobile ones videoWithContextRenderer
    // (headline / shortBylineText / shortViewCountText).
    const renderer = node.videoRenderer || node.videoWithContextRenderer;
    if (renderer?.videoId) {
      if (!seen.has(renderer.videoId)) {
        seen.add(renderer.videoId);
        const thumbs = renderer.thumbnail?.thumbnails || [];
        videos.push({
          id: renderer.videoId,
          title: runsText(renderer.title) || runsText(renderer.headline),
          channel: runsText(renderer.ownerText) || runsText(renderer.longBylineText) || runsText(renderer.shortBylineText),
          durationSeconds: durationSeconds(runsText(renderer.lengthText)),
          views: viewCount(runsText(renderer.viewCountText) || runsText(renderer.shortViewCountText)),
          published: runsText(renderer.publishedTimeText),
          snippet: (renderer.detailedMetadataSnippets || [])
            .map((item: any) => runsText(item?.snippetText)).join(' '),
          thumbnail: String(thumbs[thumbs.length - 1]?.url || '').split('?')[0],
        });
      }
      return;
    }
    for (const key of Object.keys(node)) walk(node[key], depth + 1);
  };
  walk(data);
  return videos;
}

// Is this video about this book? Returns a score, or null when it is not.
export function scoreBookVideo(video: RawVideo, book: { title: string; author?: string | null }) {
  const titleWords = significantWords(book.title);
  if (!titleWords.length || !video.title) return null;
  const videoTitle = normaliseText(video.title);
  const haystack = ` ${videoTitle} `;
  // Every word of the book's title, in the video's title.
  if (!titleWords.every((word) => haystack.includes(` ${word} `))) return null;
  if (EXCLUDE.test(video.title)) return null;
  // Shorts and streams are not what the section is for.
  if (video.durationSeconds && (video.durationSeconds < 90 || video.durationSeconds > 3 * 3600)) return null;
  // Over 70 minutes is a film or an audiobook unless it says it is a talk.
  if (video.durationSeconds > 70 * 60 && !LONG_FORM_TALK.test(video.title)) return null;
  // About the film, not the book: "(2000)", "Film Analysis", "Movie" with no
  // word for the book.
  const aboutFilm = FILM.test(video.title);
  const aboutBook = /\b(book|novel|read|reading|author|booktube)\b/i.test(video.title);
  if (aboutFilm && !aboutBook) return null;

  const surname = significantWords(book.author || '').at(-1) || '';
  const namesAuthor = Boolean(surname) && (
    haystack.includes(` ${surname} `)
    || ` ${normaliseText(video.snippet)} `.includes(` ${surname} `)
    || ` ${normaliseText(video.channel)} `.includes(` ${surname} `)
  );
  const bookish = BOOK_WORDS.test(video.title);
  // "Fallen", "Genesis", "Date": a short title alone matches songs, films and
  // games, so the author has to be there too.
  const generic = titleWords.length <= 1 || normaliseText(book.title).length <= 8;
  if (generic ? !namesAuthor : !(namesAuthor || bookish)) return null;

  let score = Math.log10((video.views || 0) + 10);
  for (const [pattern, bonus] of KIND_BONUS) if (pattern.test(video.title)) score += bonus;
  if (namesAuthor) score += 0.3;
  if (video.durationSeconds >= 4 * 60 && video.durationSeconds <= 60 * 60) score += 0.3;
  return score;
}

export function rankBookVideos(videos: RawVideo[], book: { title: string; author?: string | null }, limit = 8): BookVideo[] {
  const scored = videos
    .map((video) => ({ video, score: scoreBookVideo(video, book) }))
    .filter((item): item is { video: RawVideo; score: number } => item.score !== null)
    .sort((a, b) => b.score - a.score);
  const perChannel = new Map<string, number>();
  const picked: BookVideo[] = [];
  for (const { video } of scored) {
    const channel = normaliseText(video.channel);
    if ((perChannel.get(channel) || 0) >= 2) continue;
    perChannel.set(channel, (perChannel.get(channel) || 0) + 1);
    picked.push({
      id: video.id,
      title: video.title,
      channel: video.channel,
      durationSeconds: video.durationSeconds,
      durationText: shortDuration(video.durationSeconds),
      views: video.views,
      published: video.published,
      // The 16:9 HD frame (hqdefault is 4:3 with black bars). Not every video
      // has one; the card falls back to mqdefault, which is always 16:9.
      thumbnail: `https://i.ytimg.com/vi/${video.id}/hq720.jpg`,
      url: `https://www.youtube.com/watch?v=${video.id}`,
    });
    if (picked.length >= limit) break;
  }
  return picked;
}

async function searchYoutube(query: string): Promise<RawVideo[]> {
  // The mobile results page: a phone is redirected there anyway, and it is
  // about a third of the desktop page's size. parseYoutubeSearch reads both.
  const url = `https://m.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=en&gl=US`;
  try {
    const response = await fetch(url, { headers: HEADERS });
    if (!response.ok) return [];
    return parseYoutubeSearch(await response.text());
  } catch {
    return [];
  }
}

export async function searchBookVideos(title: string, author?: string | null, limit = 8): Promise<BookVideo[]> {
  const cleanTitle = String(title || '').replace(/\s*[:(].*$/, '').trim() || String(title || '').trim();
  if (!cleanTitle) return [];
  const by = author ? ` ${author}` : '';
  const queries = [
    `${cleanTitle}${by} book`,
    `${cleanTitle}${by} book explained analysis`,
    `${cleanTitle}${by} book review summary`,
  ];
  // One at a time, stopping once the row is full: on a phone every results
  // page is a large download through the native bridge, and three at once
  // starved the page's other lookups (the author's books went missing).
  const byId = new Map<string, RawVideo>();
  let ranked: BookVideo[] = [];
  for (const query of queries) {
    for (const video of await searchYoutube(query)) if (!byId.has(video.id)) byId.set(video.id, video);
    ranked = rankBookVideos([...byId.values()], { title: cleanTitle, author }, limit);
    if (ranked.length >= limit) break;
  }
  return ranked;
}
