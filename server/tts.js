export const MAX_TTS_TEXT_LENGTH = 200;
export const MAX_TTS_AUDIO_BYTES = 512 * 1024;
export const TTS_CACHE_TTL_MS = 30 * 60 * 1000;
export const TTS_CACHE_MAX_ENTRIES = 200;

const LANG_RE = /^[a-z]{2}(?:-[A-Z]{2})?$/;
const ttsCache = new Map();

export function clearTtsCache() {
  ttsCache.clear();
}

function getCachedAudio(key, now) {
  const entry = ttsCache.get(key);
  if (!entry) return null;
  if (now - entry.createdAt > TTS_CACHE_TTL_MS) {
    ttsCache.delete(key);
    return null;
  }
  // Refresh insertion order for basic LRU eviction
  ttsCache.delete(key);
  ttsCache.set(key, entry);
  return entry;
}

function setCachedAudio(key, buffer, contentType, now) {
  if (ttsCache.size >= TTS_CACHE_MAX_ENTRIES) {
    const oldestKey = ttsCache.keys().next().value;
    if (oldestKey !== undefined) ttsCache.delete(oldestKey);
  }
  ttsCache.set(key, { buffer, contentType, createdAt: now });
}

/**
 * Fetches Thai (or BCP-47 short lang) speech MP3 audio from Google Translate TTS
 * using Node's native fetch with TTL/LRU caching and strict size/timeout limits.
 */
export async function fetchGoogleTtsAudio(
  rawText,
  rawLang = 'th',
  { fetchImpl = globalThis.fetch, timeoutMs = 5000 } = {}
) {
  const text = typeof rawText === 'string' ? rawText.trim() : '';
  if (!text) {
    return { ok: false, status: 400, error: 'Missing text parameter' };
  }
  if (text.length > MAX_TTS_TEXT_LENGTH) {
    return {
      ok: false,
      status: 400,
      error: `Text exceeds maximum length of ${MAX_TTS_TEXT_LENGTH} characters`,
    };
  }

  const langCandidate = typeof rawLang === 'string' ? rawLang.trim() : '';
  const lang = LANG_RE.test(langCandidate) ? langCandidate : 'th';
  const cacheKey = `${lang}:${text}`;
  const now = Date.now();

  const cached = getCachedAudio(cacheKey, now);
  if (cached) {
    return {
      ok: true,
      buffer: cached.buffer,
      contentType: cached.contentType,
      cached: true,
    };
  }

  const upstreamUrl =
    `https://translate.google.com/translate_tts?ie=UTF-8&tl=${encodeURIComponent(lang)}` +
    `&client=tw-ob&q=${encodeURIComponent(text)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const resp = await fetchImpl(upstreamUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0',
        Referer: 'https://translate.google.com/',
      },
      signal: controller.signal,
    });

    if (!resp || !resp.ok) {
      return {
        ok: false,
        status: 502,
        error: `Upstream TTS request failed (${resp?.status || 'no response'})`,
      };
    }

    const contentType = String(resp.headers?.get?.('content-type') || '').toLowerCase();
    if (!contentType.includes('audio')) {
      return {
        ok: false,
        status: 502,
        error: 'Upstream TTS returned non-audio content',
      };
    }

    const arrBuf = await resp.arrayBuffer();
    if (!arrBuf || arrBuf.byteLength === 0) {
      return {
        ok: false,
        status: 502,
        error: 'Upstream TTS returned empty audio',
      };
    }
    if (arrBuf.byteLength > MAX_TTS_AUDIO_BYTES) {
      return {
        ok: false,
        status: 502,
        error: 'Upstream TTS audio exceeded size limit',
      };
    }

    const buffer = Buffer.from(arrBuf);
    const normalizedType = contentType.split(';')[0].trim() || 'audio/mpeg';
    setCachedAudio(cacheKey, buffer, normalizedType, now);

    return {
      ok: true,
      buffer,
      contentType: normalizedType,
      cached: false,
    };
  } catch (err) {
    return {
      ok: false,
      status: 502,
      error: err?.name === 'AbortError' ? 'Upstream TTS timed out' : 'Upstream TTS unavailable',
    };
  } finally {
    clearTimeout(timer);
  }
}
