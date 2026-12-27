// server/utils/koboScraper.ts

import * as cheerio from 'cheerio';
import { sourceGenreFields } from '~/utils/genreIntelligence';
import { settleUntilEnough } from './lookupTiming';

export interface KoboBookData {
  url: string;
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
}

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
};

async function fetchHtml(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(7000) });
    return res.ok ? res.text() : null;
  } catch {
    return null;
  }
}

function extractJsonLdBook(html: string, $: cheerio.CheerioAPI): any | null {
  let book: any = null;
  $('script[type="application/ld+json"]').each((_, el) => {
    if (book) return;
    try {
      const parsed = JSON.parse($(el).html() || '');
      const candidate = Array.isArray(parsed)
        ? parsed.find((j: any) => j['@type'] === 'Book')
        : parsed['@type'] === 'Book' ? parsed : null;
      if (candidate) book = candidate;
    } catch {}
  });
  return book;
}

// Book-page URLs on one Kobo search page, best match first.
function koboUrlsFromSearch(html: string, region: string): string[] {
  const urls: string[] = [];
  const add = (url: string) => { if (!urls.includes(url)) urls.push(url); };
  const $ = cheerio.load(html);

  // Primary: ebook links directly from anchor tags
  $('a[href*="/ebook/"]').each((_, el) => {
    const href = $(el).attr('href');
    if (!href) return;
    const full = href.startsWith('http') ? href : `https://www.kobo.com${href}`;
    add(full.split('?')[0].split('#')[0]);
  });

  // Fallback: the __NEXT_DATA__ SSR blob (Kobo uses Next.js)
  const match = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (match) {
    try {
      const pageProps = JSON.parse(match[1])?.props?.pageProps;
      // Current structure: searchResultSSR.Items[].Book.Slug
      const current = (pageProps?.searchResultSSR?.Items || []).map((item: any) => item.Book?.Slug || item.Book?.slug);
      const legacy = urls.length || current.length
        ? []
        : (pageProps?.searchResults?.items || pageProps?.items || []).map((item: any) => item.slug || item.Slug || item.id);
      for (const slug of [...current, ...legacy]) {
        if (slug) add(`https://www.kobo.com/${region}/en/ebook/${slug}`);
      }
    } catch {}
  }
  return urls;
}

// Returns up to 8 Kobo book-page URLs for a query. The two wordings go out
// together; title + author ranks first because its hits are the right book.
// Other regional stores carry the same catalog, so they are asked only when
// the first store found nothing (it used to walk up to four stores one by one).
export async function searchKobo(title: string, author?: string): Promise<string[]> {
  const full = encodeURIComponent([title, author].filter(Boolean).join(' '));
  const search = async (region: string, query: string) => {
    const html = await fetchHtml(`https://www.kobo.com/${region}/en/search?query=${query}`);
    return html ? koboUrlsFromSearch(html, region) : [];
  };
  const merge = (lists: Array<string[] | undefined>) => [...new Set(lists.flatMap((list) => list || []))].slice(0, 8);

  const first = merge(await settleUntilEnough([
    search('us', full),
    search('us', `${encodeURIComponent(title)}&fcsearchfield=Title`),
  ], (values) => ((values[0]?.length || 0) >= 4 ? 0 : null)));
  if (first.length) return first;

  return merge(await settleUntilEnough(
    ['ww', 'gb', 'ca'].map((region) => search(region, full)),
    (values) => (values.some((list) => list?.length) ? 0 : null),
  ));
}

// Scrapes a Kobo book detail page. Returns null if blocked or page has no cover.
export async function scrapeKoboBook(url: string): Promise<KoboBookData | null> {
  const html = await fetchHtml(url);
  if (!html) return null;

  const $ = cheerio.load(html);
  const ld = extractJsonLdBook(html, $);

  // Cover — OG image is the highest quality Kobo exposes in HTML
  const cover = $('meta[property="og:image"]').attr('content') || ld?.image || null;
  // Absence of cover is a strong signal the page is a bot-wall (CAPTCHA etc.)
  if (!cover) return null;

  // Title
  const title =
    ld?.name?.trim()
    || $('meta[property="og:title"]').attr('content')?.trim()
    || $('h1.title, h1[class*="title"]').first().text().trim()
    || '';

  // Author — JSON-LD author can be a string, object, or array
  const ldAuthor = ld?.author;
  const author =
    (typeof ldAuthor === 'string' ? ldAuthor
      : Array.isArray(ldAuthor) ? ldAuthor[0]?.name
      : ldAuthor?.name)
    || $('[class*="contributor"] a, [class*="author"] a').first().text().trim()
    || '';

  // Blurb
  const blurb =
    ld?.description?.trim()
    || $('meta[property="og:description"]').attr('content')?.trim()
    || $('[class*="synopsis"] p, [class*="description"] p').first().text().trim()
    || null;

  // Series — JSON-LD first, then DOM
  let series: string | null = ld?.bookSeries?.name || null;
  let seriesInstallment: string | null = ld?.bookSeries?.position?.toString() || null;
  if (!series) {
    const seriesText = $('[class*="series"] a, a[href*="series"]').first().text().trim();
    if (seriesText) {
      const m = seriesText.match(/^(.*?)(?:\s+#?(\d+(?:\.\d+)?))?$/);
      if (m) { series = m[1].trim() || null; seriesInstallment = m[2] || null; }
    }
  }

  // Genre — from breadcrumbs or category nav links
  const skipLabels = new Set(['Home', 'eBooks', 'Books', 'Kobo', 'en', 'us']);
  const genreSet = new Set<string>();
  $('[class*="breadcrumb"] a, nav a[href*="/category/"], [class*="genre"] a').each((_, el) => {
    const g = $(el).text().trim();
    if (g && !skipLabels.has(g)) genreSet.add(g);
  });
  const { genre, genreTags } = sourceGenreFields('kobo', [...genreSet]);

  // Publish year — JSON-LD first, then DOM text search
  let publishYear: number | null = null;
  if (ld?.datePublished) {
    const y = parseInt(ld.datePublished.slice(0, 4), 10);
    if (!isNaN(y)) publishYear = y;
  }
  if (!publishYear) {
    const pubText = $('time, [class*="publish"], [itemprop="datePublished"]').first().text().trim();
    const m = pubText.match(/\b(19|20)\d{2}\b/);
    if (m) publishYear = parseInt(m[0], 10);
  }

  return { url, title, author, cover, blurb, series, seriesInstallment, seriesTotal: null, genre, genreTags, publishYear };
}
