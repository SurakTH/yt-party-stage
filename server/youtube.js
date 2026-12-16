import ytSearch from 'yt-search';

export const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;
export const PLAYLIST_ID_RE = /^[A-Za-z0-9_-]{10,64}$/;

const SEARCH_TTL_MS = 30 * 60 * 1000;
const EMPTY_SEARCH_TTL_MS = 45 * 1000;
const VIDEO_TTL_MS = 60 * 60 * 1000;
const PLAYLIST_TTL_MS = 30 * 60 * 1000;

const DEFAULT_GUARD_CONFIG = {
  minIntervalMs: 1200,
  maxPerMinute: 18,
  maxPending: 4,
  timeoutMs: 8000,
  baseCooldownMs: 60000,
  maxCooldownMs: 180000,
};

let guardConfig = { ...DEFAULT_GUARD_CONFIG };
let scrapeTimestamps = [];
let lastScrapeAt = 0;
let pendingScrapes = 0;
let scrapeQueueTail = Promise.resolve();
let consecutiveScrapeFailures = 0;
let circuitOpenUntil = 0;

function createTtlCache(maxEntries = 250) {
  const map = new Map();
  return {
    get(key) {
      const entry = map.get(key);
      if (!entry) return undefined;
      if (Date.now() > entry.expiresAt) {
        map.delete(key);
        return undefined;
      }
      return entry.value;
    },
    set(key, value, ttlMs) {
      if (map.has(key)) map.delete(key);
      while (map.size >= maxEntries) {
        const oldestKey = map.keys().next().value;
        if (oldestKey === undefined) break;
        map.delete(oldestKey);
      }
      map.set(key, { value, expiresAt: Date.now() + ttlMs });
    },
    clear() {
      map.clear();
    },
  };
}

const ytResultCache = createTtlCache(500);
const ytInFlight = new Map();

export function configureYouTubeGuard(patch = {}) {
  guardConfig = { ...guardConfig, ...patch };
}

export function resetYouTubeGuard() {
  guardConfig = { ...DEFAULT_GUARD_CONFIG };
  scrapeTimestamps = [];
  lastScrapeAt = 0;
  pendingScrapes = 0;
  scrapeQueueTail = Promise.resolve();
  consecutiveScrapeFailures = 0;
  circuitOpenUntil = 0;
}

export function getYouTubeGuardStatus() {
  const now = Date.now();
  scrapeTimestamps = scrapeTimestamps.filter((t) => now - t < 60000);
  return {
    scrapesLastMinute: scrapeTimestamps.length,
    maxPerMinute: guardConfig.maxPerMinute,
    consecutiveFailures: consecutiveScrapeFailures,
    cooldownRemainingSec:
      now < circuitOpenUntil ? Math.max(1, Math.ceil((circuitOpenUntil - now) / 1000)) : 0,
  };
}

/**
 * Clears in-memory YouTube lookup caches and resets scrape guard (useful for automated tests).
 */
export function clearYouTubeCaches() {
  ytResultCache.clear();
  ytInFlight.clear();
  resetYouTubeGuard();
}

function runWithTimeout(fn, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error('YouTube ตอบสนองช้าเกินไป กรุณาลองใหม่');
      err.statusCode = 504;
      err.code = 'YT_TIMEOUT';
      reject(err);
    }, timeoutMs);

    Promise.resolve()
      .then(fn)
      .then(resolve, reject)
      .finally(() => clearTimeout(timer));
  });
}

function makeCooldownError(untilMs) {
  const retryAfterSec = Math.max(1, Math.ceil((untilMs - Date.now()) / 1000));
  const err = new Error(
    `YouTube พักการค้นหาชั่วคราว (รออีก ${retryAfterSec} วิ) — ยังวางลิงก์ YouTube ตรงๆ หรือเปิดเพลงจากประวัติได้ทันที!`
  );
  err.statusCode = 503;
  err.code = 'YT_COOLDOWN';
  err.retryAfterSec = retryAfterSec;
  return err;
}

function makePacedError() {
  const err = new Error(
    'มีการค้นหาพร้อมกันหลายคน กรุณารอสักครู่ (หรือวางลิงก์ YouTube ตรงๆ ได้เลย)'
  );
  err.statusCode = 429;
  err.code = 'YT_PACED';
  return err;
}

function shouldTripCircuitBreaker(err) {
  if (!err) return true;
  if (err.statusCode === 400 || err.statusCode === 404) return false;
  const msg = String(err.message || '');
  if (/not found|unavailable|private|could not find playlist/i.test(msg)) {
    return false;
  }
  return true;
}

function decodeHtmlEntities(str) {
  if (typeof str !== 'string' || !str.includes('&')) return str || '';
  return str
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (m, dec) => {
      const cp = Number(dec);
      return Number.isInteger(cp) && cp >= 0 && cp <= 0x10ffff
        ? String.fromCodePoint(cp)
        : m;
    })
    .replace(/&#x([0-9a-f]+);/gi, (m, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isInteger(cp) && cp >= 0 && cp <= 0x10ffff
        ? String.fromCodePoint(cp)
        : m;
    });
}

/**
 * Global serialized pacer + sliding-window budget + circuit breaker for yt-search HTML scrapes.
 * Cache hits, official oEmbed, and YOUTUBE_API_KEY lookups bypass this guard.
 */
export async function runGuardedScrape(scrapeFn, { tripCircuitOnNotFound = false } = {}) {
  const now = Date.now();
  if (now < circuitOpenUntil) {
    throw makeCooldownError(circuitOpenUntil);
  }
  if (pendingScrapes >= guardConfig.maxPending) {
    throw makePacedError();
  }
  scrapeTimestamps = scrapeTimestamps.filter((t) => now - t < 60000);
  if (scrapeTimestamps.length >= guardConfig.maxPerMinute) {
    throw makePacedError();
  }

  pendingScrapes += 1;
  const task = scrapeQueueTail
    .then(async () => {
      const tNow = Date.now();
      if (tNow < circuitOpenUntil) {
        throw makeCooldownError(circuitOpenUntil);
      }

      const waitMs = Math.max(0, guardConfig.minIntervalMs - (tNow - lastScrapeAt));
      if (waitMs > 0) {
        await new Promise((r) => setTimeout(r, waitMs));
      }

      const execNow = Date.now();
      if (execNow < circuitOpenUntil) {
        throw makeCooldownError(circuitOpenUntil);
      }
      scrapeTimestamps = scrapeTimestamps.filter((t) => execNow - t < 60000);
      if (scrapeTimestamps.length >= guardConfig.maxPerMinute) {
        throw makePacedError();
      }

      lastScrapeAt = execNow;
      scrapeTimestamps.push(execNow);

      try {
        const result = await runWithTimeout(scrapeFn, guardConfig.timeoutMs);
        consecutiveScrapeFailures = 0;
        circuitOpenUntil = 0;
        return result;
      } catch (err) {
        if (tripCircuitOnNotFound || shouldTripCircuitBreaker(err)) {
          consecutiveScrapeFailures += 1;
          const backoffMs = Math.min(
            guardConfig.maxCooldownMs,
            guardConfig.baseCooldownMs * consecutiveScrapeFailures
          );
          circuitOpenUntil = Date.now() + backoffMs;
          if (err && typeof err === 'object') {
            err.statusCode = err.statusCode || 503;
            err.code = err.code || 'YT_COOLDOWN';
            err.retryAfterSec = Math.max(1, Math.ceil(backoffMs / 1000));
          }
        } else if (err && typeof err === 'object') {
          err.statusCode = err.statusCode || 404;
        }
        throw err;
      }
    })
    .finally(() => {
      pendingScrapes = Math.max(0, pendingScrapes - 1);
    });

  scrapeQueueTail = task.catch(() => {});
  return task;
}

async function runCachedLookup(cacheKey, ttlMs, fetcher, getTtl) {
  const cached = ytResultCache.get(cacheKey);
  if (cached !== undefined) return cached;

  const existing = ytInFlight.get(cacheKey);
  if (existing) return existing;

  const promise = Promise.resolve()
    .then(fetcher)
    .then((result) => {
      const effectiveTtl = typeof getTtl === 'function' ? getTtl(result) : ttlMs;
      if (effectiveTtl > 0) {
        ytResultCache.set(cacheKey, result, effectiveTtl);
      }
      return result;
    })
    .finally(() => {
      ytInFlight.delete(cacheKey);
    });

  ytInFlight.set(cacheKey, promise);
  return promise;
}

/**
 * Extracts a YouTube Playlist ID (?list=...) from a URL, ignoring dynamic RD radio mixes.
 */
export function parseYouTubePlaylistId(input) {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (/^(PL|OLAK|UU|FL)[A-Za-z0-9_-]{8,60}$/.test(trimmed)) {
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
  if (!listId || !PLAYLIST_ID_RE.test(listId) || /^(RD|WL|LL)/i.test(listId)) {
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
    // Retry with https:// prefix or extract YouTube URL embedded in chat text
    const embeddedMatch =
      /(?:https?:\/\/)?(?:www\.|m\.|music\.)?(?:youtube\.com\/\S+|youtu\.be\/\S+)/i.exec(
        trimmed
      );
    if (embeddedMatch) {
      const candidateUrl = /^https?:\/\//i.test(embeddedMatch[0])
        ? embeddedMatch[0]
        : `https://${embeddedMatch[0]}`;
      try {
        url = new URL(candidateUrl);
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

  const cacheKey = `search:${effectiveQuery.toLowerCase()}:${limit}`;
  return runCachedLookup(
    cacheKey,
    SEARCH_TTL_MS,
    async () => {
      const apiKey = process.env.YOUTUBE_API_KEY?.trim();
      if (apiKey) {
        try {
          const apiUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=${limit}&q=${encodeURIComponent(
            effectiveQuery
          )}&key=${encodeURIComponent(apiKey)}`;
          const resp = await fetch(apiUrl, { signal: AbortSignal.timeout(5000) });
          if (resp.ok) {
            const data = await resp.json();
            const items = Array.isArray(data?.items) ? data.items : [];
            return items
              .map((item) => {
                const vid = item?.id?.videoId || '';
                if (!YOUTUBE_ID_RE.test(vid)) return null;
                const snippet = item.snippet || {};
                const thumb =
                  snippet.thumbnails?.high?.url ||
                  snippet.thumbnails?.medium?.url ||
                  `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`;
                return {
                  videoId: vid,
                  title: decodeHtmlEntities(snippet.title) || 'Untitled Video',
                  channel: decodeHtmlEntities(snippet.channelTitle) || 'YouTube',
                  durationText: '',
                  durationSeconds: 0,
                  thumbnail: thumb,
                  isLive: snippet.liveBroadcastContent === 'live',
                  url: `https://www.youtube.com/watch?v=${vid}`,
                };
              })
              .filter(Boolean);
          }
        } catch {
          // Fall through to guarded yt-search fallback
        }
      }

      const res = await runGuardedScrape(() => ytSearch(effectiveQuery));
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
    },
    (list) => (Array.isArray(list) && list.length > 0 ? SEARCH_TTL_MS : EMPTY_SEARCH_TTL_MS)
  );
}

/**
 * Resolves metadata for a YouTube video or livestream URL/ID.
 * Prefers YouTube's official oEmbed endpoint first to avoid unnecessary HTML scraping,
 * then falls back to yt-search and finally a minimal safe object.
 */
export async function resolveYouTubeVideo(urlOrId) {
  const videoId = parseYouTubeId(urlOrId);
  if (!videoId) {
    const err = new Error('ลิงก์ YouTube ไม่ถูกต้อง');
    err.statusCode = 400;
    throw err;
  }

  const cacheKey = `video:${videoId}`;
  return runCachedLookup(cacheKey, VIDEO_TTL_MS, async () => {
    try {
      const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
        `https://www.youtube.com/watch?v=${videoId}`
      )}&format=json`;
      const resp = await fetch(oembedUrl, { signal: AbortSignal.timeout(4000) });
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
      // Fall through to yt-search
    }

    if (Date.now() >= circuitOpenUntil) {
      try {
        const meta = await runGuardedScrape(() => ytSearch({ videoId }));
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
        // Fall through to minimal safe object
      }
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
  });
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
  const cacheKey = `playlist:${listId}:${cap}`;
  return runCachedLookup(cacheKey, PLAYLIST_TTL_MS, async () => {
    const res = await runGuardedScrape(() => ytSearch({ listId }));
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
  });
}
