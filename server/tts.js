import { execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export const MAX_TTS_TEXT_LENGTH = 200;
export const MAX_TTS_AUDIO_BYTES = 512 * 1024;
export const TTS_CACHE_TTL_MS = 30 * 60 * 1000;
export const TTS_CACHE_MAX_ENTRIES = 200;

export const MACOS_TTS_VOICE_PREFIX = 'macos:';
export const MACOS_VOICES_CACHE_TTL_MS = 60 * 1000;
export const MACOS_SAY_BINARY = '/usr/bin/say';
export const MACOS_SAY_TIMEOUT_MS = 8000;

const LANG_RE = /^[a-z]{2}(?:-[A-Z]{2})?$/;
const SAY_LINE_RE = /^(.+?)\s+([a-z]{2,3}(?:[_-][A-Za-z0-9]+)*)\s+#/;
const THAI_LANG_RE = /^th(?:[_-]|$)/i;
const PREFERRED_MAC_VOICE_RE = /(kanya|narisa)/i;
const UNSAFE_CONTROL_CHARS_RE = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g;

const QUALITY_RANK = {
  premium: 0,
  enhanced: 1,
  siri: 2,
  compact: 3,
};

const ttsCache = new Map();
const inFlightMacOsTts = new Map();
let macOsVoicesCache = null;

export function clearTtsCache() {
  ttsCache.clear();
  inFlightMacOsTts.clear();
  macOsVoicesCache = null;
}

function classifyMacVoiceQuality(name) {
  if (/\(premium\)/i.test(name)) return 'premium';
  if (/\(enhanced\)/i.test(name)) return 'enhanced';
  if (/\bsiri\b/i.test(name)) return 'siri';
  return 'compact';
}

function extractMacVoiceBaseName(name) {
  return name.replace(/\s*\((?:enhanced|premium|compact)\)\s*$/i, '').trim() || name;
}

/**
 * Parses `say -v '?'` stdout and returns deduplicated, sorted Thai voices.
 */
export function parseMacOsSayVoices(stdout = '') {
  if (typeof stdout !== 'string' || !stdout.trim()) return [];
  const seen = new Set();
  const list = [];
  for (const rawLine of stdout.split(/\r?\n/)) {
    const match = SAY_LINE_RE.exec(rawLine.trim());
    if (!match) continue;
    const name = match[1].trim();
    const langRaw = match[2].trim();
    if (!name || !THAI_LANG_RE.test(langRaw)) continue;
    if (seen.has(name)) continue;
    seen.add(name);
    const quality = classifyMacVoiceQuality(name);
    const baseName = extractMacVoiceBaseName(name);
    list.push({
      voiceURI: `${MACOS_TTS_VOICE_PREFIX}${name}`,
      name,
      baseName,
      quality,
      lang: langRaw.replace(/_/g, '-'),
      localService: true,
      source: 'macos',
    });
  }
  return list.sort((a, b) => {
    const qa = QUALITY_RANK[a.quality] ?? 9;
    const qb = QUALITY_RANK[b.quality] ?? 9;
    if (qa !== qb) return qa - qb;
    const pa = PREFERRED_MAC_VOICE_RE.test(a.baseName) ? 0 : 1;
    const pb = PREFERRED_MAC_VOICE_RE.test(b.baseName) ? 0 : 1;
    if (pa !== pb) return pa - pb;
    return a.name.localeCompare(b.name);
  });
}

/**
 * Lists installed Thai voices on macOS via `/usr/bin/say -v '?'`.
 * Immediately returns `[]` on Windows/Linux without spawning any subprocess.
 */
export async function listMacOsThaiVoices({
  forceRefresh = false,
  platform = process.platform,
  execFileImpl = execFileAsync,
  nowFn = Date.now,
} = {}) {
  if (platform !== 'darwin') return [];
  const isDefaultExec = execFileImpl === execFileAsync;
  const now = nowFn();
  if (
    isDefaultExec &&
    !forceRefresh &&
    macOsVoicesCache &&
    now - macOsVoicesCache.fetchedAt < MACOS_VOICES_CACHE_TTL_MS
  ) {
    return macOsVoicesCache.voices;
  }

  try {
    const result = await execFileImpl(MACOS_SAY_BINARY, ['-v', '?'], {
      timeout: 5000,
      maxBuffer: 1024 * 1024,
    });
    const stdout = typeof result === 'string' ? result : result?.stdout || '';
    const voices = parseMacOsSayVoices(stdout);
    if (isDefaultExec) {
      macOsVoicesCache = { voices, fetchedAt: now };
    }
    return voices;
  } catch {
    if (isDefaultExec && macOsVoicesCache) {
      return macOsVoicesCache.voices;
    }
    return [];
  }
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

async function runMacOsSayToBuffer(text, voiceName, { spawnImpl, timeoutMs }) {
  const tmpFile = path.join(os.tmpdir(), `party-karaoke-tts-${crypto.randomUUID()}.m4a`);
  let timer = null;

  try {
    const exitCode = await new Promise((resolve, reject) => {
      let settled = false;
      const done = (fn, val) => {
        if (settled) return;
        settled = true;
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
        fn(val);
      };

      let child;
      try {
        child = spawnImpl(
          MACOS_SAY_BINARY,
          ['-v', voiceName, '-f', '-', '-o', tmpFile, '--file-format=m4af', '--data-format=aac'],
          { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true }
        );
      } catch (err) {
        done(reject, err);
        return;
      }

      timer = setTimeout(() => {
        try {
          child.kill?.('SIGKILL');
        } catch {
          // ignore kill failures
        }
        done(reject, Object.assign(new Error('macOS TTS timed out'), { code: 'ETIMEDOUT' }));
      }, timeoutMs);

      child.on('error', (err) => done(reject, err));
      child.on('close', (code) => done(resolve, code));

      if (child.stdin) {
        child.stdin.on?.('error', () => {});
        child.stdin.end?.(text, 'utf8');
      }
    });

    if (exitCode !== 0) {
      return { ok: false, status: 502, error: 'macOS TTS synthesis failed' };
    }

    const buffer = await fs.promises.readFile(tmpFile);
    if (!buffer || buffer.byteLength === 0) {
      return { ok: false, status: 502, error: 'macOS TTS returned empty audio' };
    }
    if (buffer.byteLength > MAX_TTS_AUDIO_BYTES) {
      return { ok: false, status: 502, error: 'macOS TTS audio exceeded size limit' };
    }

    return { ok: true, buffer, contentType: 'audio/mp4' };
  } catch (err) {
    return {
      ok: false,
      status: 502,
      error: err?.code === 'ETIMEDOUT' ? 'macOS TTS timed out' : 'macOS TTS unavailable',
    };
  } finally {
    if (timer) clearTimeout(timer);
    await fs.promises.unlink(tmpFile).catch(() => {});
  }
}

/**
 * Synthesizes Thai speech on macOS using `/usr/bin/say` into AAC `.m4a` (`audio/mp4`)
 * with allowlist validation, stdin text passing, RAM LRU/TTL caching, and in-flight dedupe.
 */
export async function synthesizeMacOsTtsAudio(
  rawText,
  rawVoice,
  {
    platform = process.platform,
    listVoicesImpl = listMacOsThaiVoices,
    spawnImpl = spawn,
    timeoutMs = MACOS_SAY_TIMEOUT_MS,
  } = {}
) {
  if (platform !== 'darwin') {
    return { ok: false, status: 400, error: 'macOS native TTS is only available on macOS' };
  }

  const text =
    typeof rawText === 'string' ? rawText.replace(UNSAFE_CONTROL_CHARS_RE, '').trim() : '';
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

  const rawVoiceStr = typeof rawVoice === 'string' ? rawVoice.trim() : '';
  const voiceName = rawVoiceStr.startsWith(MACOS_TTS_VOICE_PREFIX)
    ? rawVoiceStr.slice(MACOS_TTS_VOICE_PREFIX.length).trim()
    : rawVoiceStr;
  if (!voiceName) {
    return { ok: false, status: 400, error: 'Missing macOS voice name' };
  }

  let voices = await listVoicesImpl({ forceRefresh: false, platform });
  let matched = Array.isArray(voices) ? voices.find((v) => v && v.name === voiceName) : null;
  if (!matched) {
    voices = await listVoicesImpl({ forceRefresh: true, platform });
    matched = Array.isArray(voices) ? voices.find((v) => v && v.name === voiceName) : null;
  }
  if (!matched) {
    return { ok: false, status: 400, error: 'Unknown macOS Thai voice' };
  }

  const cacheKey = `${MACOS_TTS_VOICE_PREFIX}${voiceName}:${text}`;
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

  const isDefaultSpawn = spawnImpl === spawn;
  if (isDefaultSpawn && inFlightMacOsTts.has(cacheKey)) {
    const shared = await inFlightMacOsTts.get(cacheKey);
    return shared.ok ? { ...shared, cached: true } : shared;
  }

  const task = runMacOsSayToBuffer(text, voiceName, { spawnImpl, timeoutMs }).then((result) => {
    if (result.ok) {
      setCachedAudio(cacheKey, result.buffer, result.contentType, Date.now());
      return {
        ok: true,
        buffer: result.buffer,
        contentType: result.contentType,
        cached: false,
      };
    }
    return result;
  });

  if (!isDefaultSpawn) {
    return task;
  }

  inFlightMacOsTts.set(cacheKey, task);
  try {
    return await task;
  } finally {
    inFlightMacOsTts.delete(cacheKey);
  }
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
