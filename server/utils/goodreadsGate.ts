// One gate for every request to goodreads.com, whichever job sends it.
//
// The book-details loop, the series sweep and an interactive lookup used to
// reach Goodreads independently: three lookups at once, each with a search
// plus several page scrapes, landed a dozen requests in the same second. That
// burst is what trips Goodreads' anti-bot "202 Accepted" page, and every
// lookup it interrupts comes back empty and is retried later. The gate keeps
// a few requests in flight, spaces their starts, and when Goodreads pushes
// back it pauses everyone (growing pauses, reset by the next good answer).
//
// Module state is per process: one gate per phone on device, one per server.

const MAX_ACTIVE = 3;
const MIN_START_GAP_MS = 250;
const FIRST_PAUSE_MS = 15_000;
const MAX_PAUSE_MS = 2 * 60_000;

const GOODREADS_HOST = /^https?:\/\/(?:www\.)?goodreads\.com\//i;

let active = 0;
let lastStartAt = 0;
let pausedUntil = 0;
let strikes = 0;
const waiting: Array<() => void> = [];
let pumpTimer: ReturnType<typeof setTimeout> | null = null;

const now = () => Date.now();

function pump() {
  pumpTimer = null;
  while (waiting.length && active < MAX_ACTIVE) {
    const wait = Math.max(pausedUntil - now(), lastStartAt + MIN_START_GAP_MS - now());
    if (wait > 0) {
      pumpTimer = setTimeout(pump, wait);
      return;
    }
    active += 1;
    lastStartAt = now();
    waiting.shift()!();
  }
}

function acquire() {
  return new Promise<void>((resolve) => {
    waiting.push(resolve);
    if (!pumpTimer) pump();
  });
}

function release() {
  active = Math.max(0, active - 1);
  if (!pumpTimer) pump();
}

function noteStatus(status: number) {
  if (status === 202 || status === 429 || status === 503) {
    strikes += 1;
    // One 202 is often a single blocked endpoint (the search page), and the
    // scraper's next move is a different endpoint that usually answers. Two in
    // a row with no good answer between them is Goodreads pushing back.
    if (strikes >= 2) pausedUntil = now() + Math.min(MAX_PAUSE_MS, FIRST_PAUSE_MS * 2 ** (strikes - 2));
  } else if (status === 200) {
    strikes = 0;
  }
}

// True while Goodreads is pushing back. The background scheduler reads this
// to run work that does not need Goodreads first.
export function goodreadsCoolingDown(at = now()) {
  return at < pausedUntil;
}

export function goodreadsGateState() {
  return { active, waiting: waiting.length, pausedUntil, strikes };
}

// Drop-in for fetch(). Requests to other hosts (search-engine fallbacks) pass
// straight through.
export async function goodreadsFetch(url: string, init?: RequestInit): Promise<Response> {
  const target = String(url);
  const unwrapped = target.includes('_capacitor_http_interceptor_')
    ? decodeURIComponent((target.match(/[?&]u=([^&]+)/) || [])[1] || '')
    : target;
  if (!GOODREADS_HOST.test(unwrapped)) return fetch(url, init);

  await acquire();
  try {
    const response = await fetch(url, init);
    noteStatus(response.status);
    return response;
  } finally {
    release();
  }
}

// Tests only.
export function resetGoodreadsGate() {
  active = 0;
  lastStartAt = 0;
  pausedUntil = 0;
  strikes = 0;
  waiting.length = 0;
  if (pumpTimer) clearTimeout(pumpTimer);
  pumpTimer = null;
}
