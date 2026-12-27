import { defineEventHandler, getQuery, createError } from 'h3';
import { searchBookCovers } from '../../utils/coverSearch';

export default defineEventHandler(async (event) => {
  const query = getQuery(event);
  const title = query.title?.toString();
  const author = query.author?.toString();
  const publisher = query.publisher?.toString();

  if (!title) {
    throw createError({ statusCode: 400, statusMessage: 'Title is required for cover search' });
  }

  // stream=1: one JSON line each time more covers are found, then the final list.
  if (query.stream?.toString() === '1') {
    const res = event.node.res;
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    const send = (payload: unknown) => res.write(`${JSON.stringify(payload)}\n`);
    try {
      const { images } = await searchBookCovers(title, author, publisher, {
        onImages: (found) => send({ type: 'images', images: found }),
      });
      send({ type: 'result', images });
    } catch (error) {
      console.error('Streaming cover search failed:', error);
      send({ type: 'error', message: 'Cover search failed' });
    } finally {
      res.end();
    }
    return;
  }

  return searchBookCovers(title, author, publisher);
});
