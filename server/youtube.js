import ytSearch from 'yt-search';

export const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;
export const PLAYLIST_ID_RE = /^[A-Za-z0-9_-]{10,64}$/;

/**
 * Extracts a YouTube Playlist ID (?list=...) from a URL, ignoring dynamic RD radio mixes.
 */
export function parseYouTubePlaylistId(input) {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (/^(PL|OLAK|UU|FL|LL)[A-Za-z0-9_-]{8,60}$/.test(trimmed)) {
    return trimmed;
  }

  let url;
  try {
    url = new URL(trimmed);
  } catch {
    if (/^(www\.|m\.|music\.)?(youtube\.com|youtu\.be)\//i.test(trimmed)) {
      try {
        url = new URL(`https://${trimmed}`);
      } catch {
        return null;
      }
    } else {
      return null;
    }
  }

  const host = url.hostname.replace(/^www\./i, '').toLowerCase();
  if (
    host !== 'youtube.com' &&
    host !== 'm.youtube.com' &&
    host !== 'music.youtube.com' &&
    host !== 'youtu.be'
  ) {
    return null;
  }

  const listId = url.searchParams.get('list');
  if (!listId || !PLAYLIST_ID_RE.test(listId) || /^RD/i.test(listId)) {
    return null;
  }
  return listId;
}

/**
 * Extracts an 11-character YouTube video ID from a URL or raw ID.
 */
export function parseYouTubeId(input) {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (YOUTUBE_ID_RE.test(trimmed)) {
    return trimmed;
  }

  let url;
  try {
    url = new URL(trimmed);
  } catch {
    // Retry with https:// prefix if user pasted e.g. "youtu.be/abc12345678"
    if (/^(www\.|m\.|music\.)?(youtube\.com|youtu\.be)\//i.test(trimmed)) {
      try {
        url = new URL(`https://${trimmed}`);
      } catch {
        return null;
      }
    } else {
      return null;
    }
  }

  const host = url.hostname.replace(/^www\./i, '').toLowerCase();

  if (host === 'youtu.be') {
    const candidate = url.pathname.split('/').filter(Boolean)[0] || '';
    return YOUTUBE_ID_RE.test(candidate) ? candidate : null;
  }

  if (
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com' ||
    host === 'youtube-nocookie.com'
  ) {
    const vParam = url.searchParams.get('v');
    if (vParam && YOUTUBE_ID_RE.test(vParam)) {
      return vParam;
    }

    const segments = url.pathname.split('/').filter(Boolean);
    if (segments.length >= 2 && ['live', 'shorts', 'embed', 'v'].includes(segments[0])) {
      const candidate = segments[1];
      return YOUTUBE_ID_RE.test(candidate) ? candidate : null;
    }
  }

  return null;
}

/**
 * Searches YouTube videos without requiring an API key.
 * Defaults to all YouTube content (MV, official songs, live, etc.);
 * appends "คาราโอเกะ" only when karaokeOnly is true.
 */
export async function searchYouTube(rawQuery, { karaokeOnly = false, limit = 12 } = {}) {
  const query = typeof rawQuery === 'string' ? rawQuery.trim() : '';
  if (!query) return [];

  let effectiveQuery = query;
  if (karaokeOnly && !/karaoke|คาราโอเกะ/i.test(query)) {
    effectiveQuery = `${query} คาราโอเกะ`;
  }

  const res = await ytSearch(effectiveQuery);
  const videos = Array.isArray(res?.videos) ? res.videos : [];

  return videos
    .filter((v) => v && YOUTUBE_ID_RE.test(v.videoId || ''))
    .slice(0, limit)
    .map((v) => ({
      videoId: v.videoId,
      title: v.title || 'Untitled Video',
      channel: v.author?.name || 'YouTube',
      durationText: v.timestamp || '',
      durationSeconds: Number(v.seconds) || 0,
      thumbnail: v.thumbnail || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
      isLive: Boolean(v.seconds === 0 && /live|สด/i.test(`${v.title} ${v.ago || ''}`)),
      url: `https://www.youtube.com/watch?v=${v.videoId}`,
    }));
}

/**
 * Resolves metadata for a YouTube video or livestream URL/ID.
 * Falls back to YouTube's public oEmbed endpoint for live/unindexed streams.
 */
export async function resolveYouTubeVideo(urlOrId) {
  const videoId = parseYouTubeId(urlOrId);
  if (!videoId) {
    const err = new Error('ลิงก์ YouTube ไม่ถูกต้อง');
    err.statusCode = 400;
    throw err;
  }

  try {
    const meta = await ytSearch({ videoId });
    if (meta && meta.videoId) {
      return {
        videoId,
        title: meta.title || `YouTube (${videoId})`,
        channel: meta.author?.name || 'YouTube',
        durationText: meta.timestamp || (meta.seconds === 0 ? 'LIVE' : ''),
        durationSeconds: Number(meta.seconds) || 0,
        thumbnail: meta.thumbnail || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        isLive: Number(meta.seconds) === 0,
        url: `https://www.youtube.com/watch?v=${videoId}`,
      };
    }
  } catch {
    // Fall through to oEmbed
  }

  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
      `https://www.youtube.com/watch?v=${videoId}`
    )}&format=json`;
    const resp = await fetch(oembedUrl, { signal: AbortSignal.timeout(5000) });
    if (resp.ok) {
      const data = await resp.json();
      return {
        videoId,
        title: data.title || `YouTube (${videoId})`,
        channel: data.author_name || 'YouTube',
        durationText: '',
        durationSeconds: 0,
        thumbnail: data.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        isLive: false,
        url: `https://www.youtube.com/watch?v=${videoId}`,
      };
    }
  } catch {
    // Fall through to minimal safe object
  }

  return {
    videoId,
    title: `YouTube (${videoId})`,
    channel: 'YouTube',
    durationText: '',
    durationSeconds: 0,
    thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    isLive: false,
    url: `https://www.youtube.com/watch?v=${videoId}`,
  };
}

/**
 * Resolves videos inside a public YouTube Playlist (capped at limit, default 25).
 */
export async function resolveYouTubePlaylist(urlOrId, { limit = 25 } = {}) {
  const listId = parseYouTubePlaylistId(urlOrId);
  if (!listId) {
    const err = new Error('ลิงก์เพลย์ลิสต์ YouTube ไม่ถูกต้อง');
    err.statusCode = 400;
    throw err;
  }

  const cap = Math.min(25, Math.max(1, Number(limit) || 25));
  const res = await ytSearch({ listId });
  const rawVideos = Array.isArray(res?.videos) ? res.videos : [];

  const seen = new Set();
  const videos = [];
  for (const v of rawVideos) {
    if (!v || !YOUTUBE_ID_RE.test(v.videoId || '') || seen.has(v.videoId)) continue;
    seen.add(v.videoId);
    videos.push({
      videoId: v.videoId,
      title: v.title || `YouTube (${v.videoId})`,
      channel: v.author?.name || res?.author?.name || 'YouTube',
      durationText: v.duration?.timestamp || v.timestamp || '',
      durationSeconds: Number(v.duration?.seconds || v.seconds) || 0,
      thumbnail: v.thumbnail || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
      url: `https://www.youtube.com/watch?v=${v.videoId}`,
    });
    if (videos.length >= cap) break;
  }

  if (videos.length === 0) {
    const err = new Error('ไม่พบวิดีโอในเพลย์ลิสต์นี้ (อาจเป็นเพลย์ลิสต์ส่วนตัว)');
    err.statusCode = 404;
    throw err;
  }

  return {
    listId,
    title: res?.title || 'YouTube Playlist',
    author: res?.author?.name || 'YouTube',
    totalCount: rawVideos.length,
    videos,
  };
}
