import { sourceGenreFields } from '~/utils/genreIntelligence';
import { settleUntilEnough } from './lookupTiming';

export interface OLResult {
  id: string;
  title: string;
  author: string;
  cover: string | null;
  blurb: string | null;
  series: string | null;
  seriesInstallment: string | null;
  seriesTotal: string | null;
  genre: string | null;
  genreTags?: string[];
  publishYear: number | null;
  publisher: string | null;
  isbn13s: string[];
}

function pickPublisher(value: unknown): string | null {
  if (!value) return null;
  if (Array.isArray(value)) {
    const first = value.find((item) => typeof item === 'string' && item.trim());
    return first ? String(first).trim() : null;
  }
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

const openLibraryHeaders = {
  'User-Agent': 'Pages/1.0 (metadata lookup; contact: local-app)',
  'Accept': 'application/json',
};

const OPEN_LIBRARY_KEY_RE = /^\/(?:works|books)\/OL\d+[WME]$/;

function safeOpenLibraryKey(value: unknown): string | null {
  return typeof value === 'string' && OPEN_LIBRARY_KEY_RE.test(value) ? value : null;
}

// `details: false` skips the per-work page (blurb and subjects): a cover
// search only needs the title, author and cover id the search already returns.
export async function searchOpenLibrary(
  title: string,
  author?: string,
  { details = true }: { details?: boolean } = {},
): Promise<OLResult[]> {
  try {
    const urls = [
      `https://openlibrary.org/search.json?title=${encodeURIComponent(title)}${author ? `&author=${encodeURIComponent(author)}` : ''}&limit=8`,
      `https://openlibrary.org/search.json?title=${encodeURIComponent(title)}&limit=8`,
      `https://openlibrary.org/search.json?q=${encodeURIComponent([title, author].filter(Boolean).join(' '))}&limit=8`,
    ];
    const seenResults = new Set<string>();
    const docs: any[] = [];

    // The three wordings go out together; the strictest one's hits still rank
    // first. Once it has answered with something, the looser two get a moment
    // rather than being waited for.
    const answers = await settleUntilEnough(
      [...new Set(urls)].map(async (url): Promise<any[]> => {
        const res = await fetch(url, { headers: openLibraryHeaders, signal: AbortSignal.timeout(8000) });
        if (!res.ok) return [];
        const data = await res.json();
        return Array.isArray(data.docs) ? data.docs : [];
      }),
      (values) => (values[0]?.length ? 700 : null),
    );

    for (const found of answers) {
      for (const doc of found || []) {
        const key = doc.key || `${doc.title}:${doc.author_name?.join(',') || ''}`;
        if (seenResults.has(key)) continue;
        seenResults.add(key);
        docs.push(doc);
      }

    }

    if (!docs.length) return [];

    const results = await Promise.all(
      docs.slice(0, 8).map(async (doc): Promise<OLResult> => {
        let blurb: string | null = null;
        let detailSubjects: string[] = [];
        const safeKey = details ? safeOpenLibraryKey(doc.key) : null;
        if (safeKey) {
          try {
            const detailRes = await fetch(`https://openlibrary.org${safeKey}.json`, {
              headers: openLibraryHeaders,
              signal: AbortSignal.timeout(2500),
            });
            if (detailRes.ok) {
              const detail = await detailRes.json();
              blurb = typeof detail.description === 'string'
                ? detail.description
                : detail.description?.value ?? null;
              detailSubjects = Array.isArray(detail.subjects) ? detail.subjects : [];
            }
          } catch {}
        }

        const isbn13s: string[] = doc.isbn
          ? (doc.isbn as string[]).filter((s: string) => s.length === 13)
          : [];

        return {
          id: doc.key,
          title: doc.title,
          author: doc.author_name ? (doc.author_name as string[]).join(', ') : '',
          cover: doc.cover_i ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg` : null,
          blurb,
          series: doc.series_name?.[0] ?? null,
          seriesInstallment: doc.series_position?.[0] ?? null,
          seriesTotal: null,
          ...sourceGenreFields('openLibrary', [...detailSubjects, ...(doc.subject || [])]),
          publishYear: doc.first_publish_year ?? null,
          publisher: pickPublisher(doc.publisher),
          isbn13s,
        };
      })
    );

    return results;
  } catch (err) {
    console.error('OpenLibrary search error:', err);
    return [];
  }
}
