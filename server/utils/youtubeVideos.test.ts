import { describe, expect, it } from 'vitest'
import { durationSeconds, parseYoutubeSearch, rankBookVideos, scoreBookVideo, shortDuration, viewCount } from './youtubeVideos'

const raw = (title: string, extra: Partial<{ views: number; durationSeconds: number; channel: string; snippet: string }> = {}) => ({
  id: title.replace(/\W+/g, '').slice(0, 11),
  title,
  channel: extra.channel || 'Channel',
  durationSeconds: extra.durationSeconds ?? 600,
  views: extra.views ?? 1000,
  published: '1y ago',
  snippet: extra.snippet || '',
  thumbnail: '',
})

describe('book videos', () => {
  it('reads the video list out of a results page', () => {
    const data = {
      contents: { list: [{ videoRenderer: {
        videoId: 'EsEFqi1rORc',
        title: { runs: [{ text: 'American Psycho – Thug Notes Book Summary & Analysis' }] },
        ownerText: { runs: [{ text: 'Wisecrack' }] },
        lengthText: { simpleText: '9:27' },
        viewCountText: { simpleText: '882,556 views' },
        thumbnail: { thumbnails: [{ url: 'https://i.ytimg.com/vi/EsEFqi1rORc/hq720.jpg?sqp=1' }] },
      } }] },
    }
    const html = `<script>var ytInitialData = ${JSON.stringify(data)};</script>`
    expect(parseYoutubeSearch(html)).toEqual([expect.objectContaining({
      id: 'EsEFqi1rORc', channel: 'Wisecrack', durationSeconds: 567, views: 882556,
    })])
  })

  it('reads the mobile page a phone is redirected to (escaped string, other shape)', () => {
    const data = { contents: [{ videoWithContextRenderer: {
      videoId: 'iDy3emCp2ok',
      headline: { runs: [{ text: 'A Comprehensive FALLEN Breakdown' }] },
      shortBylineText: { runs: [{ text: 'FullofLit' }] },
      lengthText: { runs: [{ text: '52:11' }] },
      shortViewCountText: { runs: [{ text: '67K views' }] },
    } }] }
    const escaped = JSON.stringify(data).replace(/[{}"]/g, (ch) => `\\x${ch.charCodeAt(0).toString(16)}`)
    const html = `<script>var ytInitialData = '${escaped}';</script>`
    expect(parseYoutubeSearch(html)).toEqual([expect.objectContaining({
      id: 'iDy3emCp2ok', title: 'A Comprehensive FALLEN Breakdown', channel: 'FullofLit', durationSeconds: 3131, views: 67000,
    })])
  })

  it('parses lengths and view counts', () => {
    expect(durationSeconds('1:02:33')).toBe(3753)
    expect(viewCount('1.2M views')).toBe(1200000)
    expect(viewCount('No views')).toBe(0)
    expect(shortDuration(567)).toBe('9m')
    expect(shortDuration(3753)).toBe('1h 2m')
  })

  it('keeps essays and reviews about the book, drops audiobooks, films and Shorts', () => {
    const book = { title: 'American Psycho', author: 'Bret Easton Ellis' }
    expect(scoreBookVideo(raw('American Psycho – Thug Notes Book Summary & Analysis'), book)).not.toBeNull()
    expect(scoreBookVideo(raw('American Psycho by Bret Easton Ellis | FULL AUDIOBOOK Part 1'), book)).toBeNull()
    expect(scoreBookVideo(raw('AMERICAN PSYCHO (2000) Breakdown | Film Analysis'), book)).toBeNull()
    expect(scoreBookVideo(raw('American Psycho book review', { durationSeconds: 40 }), book)).toBeNull()
    expect(scoreBookVideo(raw('Psycho (1960) explained'), book)).toBeNull()
  })

  it('a one-word title must name the author', () => {
    const book = { title: 'Fallen', author: 'Lauren Kate' }
    expect(scoreBookVideo(raw('Fallen book review'), book)).toBeNull()
    expect(scoreBookVideo(raw('Fallen by Lauren Kate | Book Review'), book)).not.toBeNull()
  })

  it('ranks by views and the kind of video, two per channel at most', () => {
    const book = { title: 'Project Hail Mary', author: 'Andy Weir' }
    const ranked = rankBookVideos([
      raw('Project Hail Mary review', { views: 500, channel: 'A' }),
      raw('Project Hail Mary explained', { views: 400000, channel: 'B' }),
      raw('Project Hail Mary summary', { views: 300000, channel: 'B' }),
      raw('Project Hail Mary analysis', { views: 200000, channel: 'B' }),
    ], book)
    expect(ranked[0].title).toBe('Project Hail Mary explained')
    expect(ranked.filter((video) => video.channel === 'B')).toHaveLength(2)
    expect(ranked.at(-1)?.title).toBe('Project Hail Mary review')
    expect(ranked[0].url).toMatch(/^https:\/\/www\.youtube\.com\/watch\?v=/)
  })
})
