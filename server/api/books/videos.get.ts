import { createError, defineEventHandler, getQuery } from 'h3';
import { searchBookVideos } from '../../utils/youtubeVideos';

// YouTube videos about a book (see server/utils/youtubeVideos.ts). The web app
// cannot read youtube.com itself (CORS); the native app calls the same module
// directly.
export default defineEventHandler(async (event) => {
  const query = getQuery(event);
  const title = query.title?.toString().trim();
  const author = query.author?.toString().trim() || undefined;
  if (!title) {
    throw createError({ statusCode: 400, statusMessage: 'A book title is required' });
  }
  return { videos: await searchBookVideos(title, author) };
});
