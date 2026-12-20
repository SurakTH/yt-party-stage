import { ensureAudioReady } from './audioEngine.js';

let cachedVoices = [];
let cachedServerMacVoices = [];
let serverVoicesLoaded = false;
let activeUtterance = null;
let activeSpeechCancel = null;

const THAI_COMBINING_RE = /[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/;
const PREFERRED_VOICE_RE = /(kanya|narisa|premwadee|niwat)/i;
const MAC_ENHANCED_QUALITY_RANK = {
  premium: 0,
  enhanced: 1,
  siri: 2,
};

export const SERVER_TTS_VOICE_URI = 'server:thai-online';
export const MACOS_TTS_VOICE_PREFIX = 'macos:';

export function isMacOsVoiceURI(uri) {
  return typeof uri === 'string' && uri.trim().startsWith(MACOS_TTS_VOICE_PREFIX);
}

export function setServerMacVoices(voices) {
  cachedServerMacVoices = Array.isArray(voices) ? voices.filter(Boolean) : [];
  serverVoicesLoaded = true;
}

export function resetServerMacVoices() {
  cachedServerMacVoices = [];
  serverVoicesLoaded = false;
}

export function getServerMacVoices() {
  return cachedServerMacVoices;
}

function stripVoiceQualitySuffix(name) {
  return String(name || '')
    .replace(/\s*\((?:enhanced|premium|compact)\)\s*$/i, '')
    .trim();
}

export function pickBestMacOsEnhancedVoice(serverVoices = null) {
  const list = Array.isArray(serverVoices) ? serverVoices : cachedServerMacVoices;
  const enhanced = list.filter(
    (v) =>
      v &&
      isMacOsVoiceURI(v.voiceURI) &&
      Object.prototype.hasOwnProperty.call(MAC_ENHANCED_QUALITY_RANK, v.quality)
  );
  if (enhanced.length === 0) return null;
  return [...enhanced].sort((a, b) => {
    const qa = MAC_ENHANCED_QUALITY_RANK[a.quality] ?? 9;
    const qb = MAC_ENHANCED_QUALITY_RANK[b.quality] ?? 9;
    if (qa !== qb) return qa - qb;
    const pa = PREFERRED_VOICE_RE.test(a.name || '') ? 0 : 1;
    const pb = PREFERRED_VOICE_RE.test(b.name || '') ? 0 : 1;
    if (pa !== pb) return pa - pb;
    return String(a.name || '').localeCompare(String(b.name || ''));
  })[0];
}

/**
 * Identifies eSpeak-NG voice variants such as "Thai+Adam", "Thai+anikaRobot", "Thai+Demonic".
 */
export function isEspeakVariantVoice(voice) {
  const name = String(voice?.name || '').trim();
  const uri = String(voice?.voiceURI || '').trim();
  if (/^(thai|th)\+/i.test(name)) return true;
  if (/espeak/i.test(name) && /\+/.test(name)) return true;
  if (/espeak.*\+/i.test(uri)) return true;
  return false;
}

/**
 * Identifies robotic eSpeak-NG Thai voices commonly exposed by Linux speech-dispatcher/Firefox.
 * Never matches macOS (Kanya/Narisa/Siri), Windows (Premwadee/Niwat/Pattara), or Chrome Google Thai.
 */
export function isRoboticEspeakVoice(voice) {
  if (isEspeakVariantVoice(voice)) return true;
  const name = String(voice?.name || '').trim();
  const uri = String(voice?.voiceURI || '').trim();
  if (/espeak/i.test(name) || /espeak/i.test(uri)) return true;
  if (/^(thai|th)$/i.test(name)) return true;
  return false;
}

export const DEFAULT_VOICE_SETTINGS = {
  voiceURI: '',
  rate: 0.96,
  pitch: 1.02,
  volume: 1.0,
  duckVolume: 25,
  chimeEnabled: true,
};

function clampNumber(val, min, max, fallback, decimals = 2) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  const clamped = Math.min(max, Math.max(min, num));
  const factor = 10 ** decimals;
  return Math.round(clamped * factor) / factor;
}

/**
 * Normalizes and clamps voice customization settings safely for both server/client & cross-OS usage.
 */
export function normalizeVoiceSettings(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    voiceURI: typeof src.voiceURI === 'string' ? src.voiceURI.trim().slice(0, 160) : '',
    rate: clampNumber(src.rate, 0.6, 1.5, DEFAULT_VOICE_SETTINGS.rate, 2),
    pitch: clampNumber(src.pitch, 0.6, 1.4, DEFAULT_VOICE_SETTINGS.pitch, 2),
    volume: clampNumber(src.volume, 0.1, 1.0, DEFAULT_VOICE_SETTINGS.volume, 2),
    duckVolume: clampNumber(src.duckVolume, 0, 50, DEFAULT_VOICE_SETTINGS.duckVolume, 0),
    chimeEnabled: src.chimeEnabled !== false,
  };
}

if (typeof window !== 'undefined' && window.speechSynthesis) {
  const refreshVoices = () => {
    try {
      cachedVoices = window.speechSynthesis.getVoices() || [];
    } catch {
      cachedVoices = [];
    }
  };
  refreshVoices();
  window.speechSynthesis.addEventListener?.('voiceschanged', refreshVoices);
}

export async function playChime(kind = 'notice') {
  try {
    const audio = await ensureAudioReady();
    if (!audio) return;
    const { ctx, masterOut } = audio;

    const notes =
      kind === 'celebrate'
        ? [523.25, 659.25, 783.99, 1046.5]
        : kind === 'tick'
          ? [880]
          : [587.33, 880];

    const step = kind === 'celebrate' ? 0.11 : 0.14;
    const dur = kind === 'tick' ? 0.14 : 0.35;

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;

      const t0 = ctx.currentTime + idx * step;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(kind === 'tick' ? 0.2 : 0.26, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      osc.connect(gain);
      gain.connect(masterOut);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    });
  } catch {
    // ignore WebAudio restrictions
  }
}

function getRawVoices(sourceVoices = null) {
  if (Array.isArray(sourceVoices)) return sourceVoices;
  if (typeof window === 'undefined' || !window.speechSynthesis) return [];
  return cachedVoices.length > 0
    ? cachedVoices
    : window.speechSynthesis.getVoices() || [];
}

/**
 * Returns deduplicated, sorted Thai voices available on the current OS/browser.
 */
export function getAvailableThaiVoices(sourceVoices = null) {
  const voices = getRawVoices(sourceVoices);
  const thaiVoices = voices.filter(
    (v) => v && /^th/i.test(v.lang || '') && !isEspeakVariantVoice(v)
  );
  const seen = new Set();
  const list = [];
  for (const v of thaiVoices) {
    const voiceURI = String(v.voiceURI || v.name || '').trim();
    let name = String(v.name || v.voiceURI || '').trim();
    if (!voiceURI || seen.has(voiceURI)) continue;
    if (!/\((?:enhanced|premium)\)/i.test(name)) {
      if (/\.enhanced\./i.test(voiceURI)) {
        name = `${name} (Enhanced)`;
      } else if (/\.premium\./i.test(voiceURI)) {
        name = `${name} (Premium)`;
      }
    }
    seen.add(voiceURI);
    list.push({
      voiceURI,
      name,
      lang: String(v.lang || 'th-TH'),
      localService: Boolean(v.localService),
      isRobotic: isRoboticEspeakVoice(v),
    });
  }
  return list.sort((a, b) => {
    if (a.isRobotic !== b.isRobotic) return a.isRobotic ? 1 : -1;
    if (a.localService !== b.localService) return a.localService ? -1 : 1;
    const aPref = PREFERRED_VOICE_RE.test(a.name) ? 0 : 1;
    const bPref = PREFERRED_VOICE_RE.test(b.name) ? 0 : 1;
    if (aPref !== bPref) return aPref - bPref;
    return a.name.localeCompare(b.name);
  });
}

export function hasNaturalThaiVoice(sourceVoices = null) {
  const voices = getRawVoices(sourceVoices);
  return voices.some(
    (v) => v && /^th/i.test(v.lang || '') && !isRoboticEspeakVoice(v)
  );
}

/**
 * Decides which server-side `/api/tts` target should handle speech, if any.
 * - Explicit SERVER_TTS_VOICE_URI => Google Translate TTS (`mode: 'google'`)
 * - Explicit macOS voiceURI => macOS native `/usr/bin/say` bridge (`mode: 'macos'`)
 *   when running on a Mac that exposes that voice (cross-OS safe fallback otherwise)
 * - Explicit browser OS voiceURI => `null` (use browser Web Speech API)
 * - Auto mode ('') =>
 *   1. Prefer downloaded macOS Enhanced/Premium/Siri voice via `/api/tts?voice=macos:...`
 *   2. Else if browser voices loaded with zero natural Thai voices => Google TTS
 *   3. Else => `null` (native Web Speech API)
 */
export function resolveServerTtsTarget(
  preferredVoiceURI = '',
  sourceVoices = null,
  serverVoices = null
) {
  const pref = typeof preferredVoiceURI === 'string' ? preferredVoiceURI.trim() : '';
  const srvVoices = Array.isArray(serverVoices) ? serverVoices : cachedServerMacVoices;
  const hasServerList = Array.isArray(serverVoices) || serverVoicesLoaded;

  if (pref === SERVER_TTS_VOICE_URI) {
    return { mode: 'google', voiceURI: SERVER_TTS_VOICE_URI };
  }
  if (isMacOsVoiceURI(pref)) {
    if (!hasServerList || srvVoices.some((v) => v && v.voiceURI === pref)) {
      return { mode: 'macos', voiceURI: pref };
    }
    // Cross-OS state.json copied from Mac to Windows/Linux or uninstalled voice: fall through to Auto.
  } else if (pref !== '') {
    return null;
  }

  const bestMac = pickBestMacOsEnhancedVoice(srvVoices);
  if (bestMac) {
    return { mode: 'macos', voiceURI: bestMac.voiceURI };
  }

  const raw = getRawVoices(sourceVoices);
  if (raw.length === 0) return null;
  if (!hasNaturalThaiVoice(raw)) {
    return { mode: 'google', voiceURI: SERVER_TTS_VOICE_URI };
  }
  return null;
}

/**
 * Decides whether speech should use the server-side `/api/tts` endpoint.
 */
export function shouldUseServerTts(
  preferredVoiceURI = '',
  sourceVoices = null,
  serverVoices = null
) {
  return Boolean(resolveServerTtsTarget(preferredVoiceURI, sourceVoices, serverVoices));
}

export function refreshAvailableThaiVoices() {
  try {
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      const fresh = window.speechSynthesis.getVoices() || [];
      if (fresh.length > 0) cachedVoices = fresh;
    }
  } catch {
    // ignore
  }
  return getAvailableThaiVoices();
}

/**
 * Groups discovered macOS server voices and TV browser voices for SettingsPanel,
 * hiding redundant macOS compact voices when the browser already exposes a matching voice.
 */
export function buildVoiceMenuGroups({ tvVoices = [], serverVoices = [] } = {}) {
  const browserVoices = Array.isArray(tvVoices) ? tvVoices : [];
  const naturalBrowserBaseNames = new Set(
    browserVoices
      .filter((v) => v && !v.isRobotic)
      .map((v) => stripVoiceQualitySuffix(v.name).toLowerCase())
      .filter(Boolean)
  );

  const macVoices = (Array.isArray(serverVoices) ? serverVoices : []).filter((v) => {
    if (!v || !isMacOsVoiceURI(v.voiceURI)) return false;
    if (Object.prototype.hasOwnProperty.call(MAC_ENHANCED_QUALITY_RANK, v.quality)) {
      return true;
    }
    const baseLower = stripVoiceQualitySuffix(v.baseName || v.name).toLowerCase();
    return !baseLower || !naturalBrowserBaseNames.has(baseLower);
  });

  return { macVoices, browserVoices };
}

export function subscribeVoicesChanged(callback) {
  if (typeof callback !== 'function') return () => {};
  const emit = () => {
    try {
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        const fresh = window.speechSynthesis.getVoices() || [];
        if (fresh.length > 0) cachedVoices = fresh;
      }
    } catch {
      // ignore
    }
    callback(getAvailableThaiVoices());
  };

  emit();
  if (typeof window === 'undefined' || !window.speechSynthesis) {
    return () => {};
  }

  window.speechSynthesis.addEventListener?.('voiceschanged', emit);
  const t1 = setTimeout(emit, 400);
  const t2 = setTimeout(emit, 1500);
  return () => {
    clearTimeout(t1);
    clearTimeout(t2);
    window.speechSynthesis?.removeEventListener?.('voiceschanged', emit);
  };
}

export function pickThaiVoice(preferredVoiceURI = '', sourceVoices = null) {
  const voices = getRawVoices(sourceVoices);
  const thaiVoices = voices.filter((v) => v && /^th/i.test(v.lang || ''));
  if (thaiVoices.length === 0) return null;

  const pref = typeof preferredVoiceURI === 'string' ? preferredVoiceURI.trim() : '';
  if (pref && pref !== SERVER_TTS_VOICE_URI) {
    const exact = thaiVoices.find((v) => v.voiceURI === pref || v.name === pref);
    if (exact) return exact;
  }

  const natural = thaiVoices.filter((v) => !isRoboticEspeakVoice(v));
  const pool = natural.length > 0 ? natural : thaiVoices;

  return (
    pool.find((v) => v.localService && PREFERRED_VOICE_RE.test(v.name || '')) ||
    pool.find((v) => v.localService && !/siri/i.test(v.name || '')) ||
    pool.find((v) => v.localService) ||
    pool.find((v) => PREFERRED_VOICE_RE.test(v.name || '')) ||
    pool[0]
  );
}

/**
 * Strips emojis, URLs, and punctuation that can cause Chrome/macOS speechSynthesis to silently drop utterances.
 */
export function sanitizeSpeechText(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\p{Extended_Pictographic}/gu, ' ')
    .replace(/[\uFE0F\u200D]/g, '')
    .replace(/&/g, ' และ ')
    .replace(/[•·|—–/\\]+/g, ', ')
    .replace(/[\[\]{}()<>#*~_"]+/g, ' ')
    .replace(/\s*,\s*(,\s*)+/g, ', ')
    .replace(/\s+/g, ' ')
    .replace(/^[,.\s]+|[,.\s]+$/g, '')
    .trim();
}

function splitLongClause(clause, maxLen) {
  const out = [];
  let rest = clause.trim();
  while (rest.length > maxLen) {
    let cut = rest.lastIndexOf(' ', maxLen);
    if (cut < Math.floor(maxLen * 0.35)) {
      cut = maxLen;
      while (cut > 1 && THAI_COMBINING_RE.test(rest[cut])) {
        cut -= 1;
      }
    }
    const piece = rest.slice(0, cut).trim();
    if (piece) out.push(piece);
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}

/**
 * Splits long speech text into <= maxLen chunks without ever breaking Thai combining marks.
 */
export function splitSpeechChunks(raw, maxLen = 85) {
  const cleaned = sanitizeSpeechText(raw);
  if (!cleaned) return [];
  if (cleaned.length <= maxLen) return [cleaned];

  const rawClauses = cleaned
    .split(/(?:\n+|[,;.!?]+\s*)/)
    .map((c) => c.trim())
    .filter(Boolean);

  const atomicClauses = [];
  for (const clause of rawClauses) {
    if (clause.length <= maxLen) {
      atomicClauses.push(clause);
    } else {
      atomicClauses.push(...splitLongClause(clause, maxLen));
    }
  }

  const merged = [];
  let current = '';
  for (const part of atomicClauses) {
    if (!current) {
      current = part;
    } else if (`${current}, ${part}`.length <= maxLen) {
      current = `${current}, ${part}`;
    } else {
      merged.push(current);
      current = part;
    }
  }
  if (current) merged.push(current);
  return merged;
}

function speakChunksViaServerTts(
  chunks,
  {
    voiceURI = SERVER_TTS_VOICE_URI,
    rate = DEFAULT_VOICE_SETTINGS.rate,
    volume = DEFAULT_VOICE_SETTINGS.volume,
    maxWaitMs = 20000,
    onStart,
    onEnd,
    onCancel,
    onFallback,
  } = {}
) {
  let finished = false;
  let notifiedStart = false;
  let activeAudio = null;
  let safetyTimer = null;
  let chunkTimer = null;

  const clearTimers = () => {
    if (safetyTimer) {
      clearTimeout(safetyTimer);
      safetyTimer = null;
    }
    if (chunkTimer) {
      clearTimeout(chunkTimer);
      chunkTimer = null;
    }
  };

  const cleanupAudio = () => {
    if (!activeAudio) return;
    const audio = activeAudio;
    activeAudio = null;
    audio.onplaying = null;
    audio.onended = null;
    audio.onerror = null;
    try {
      audio.pause?.();
      audio.removeAttribute?.('src');
      audio.src = '';
    } catch {
      // ignore audio teardown errors
    }
  };

  const notifyStartOnce = () => {
    if (!notifiedStart && !finished) {
      notifiedStart = true;
      onStart?.();
    }
  };

  let cancel = null;

  const finish = () => {
    if (finished) return;
    finished = true;
    clearTimers();
    cleanupAudio();
    if (activeSpeechCancel === cancel) {
      activeSpeechCancel = null;
    }
    onEnd?.();
  };

  cancel = () => {
    if (finished) return;
    finished = true;
    clearTimers();
    cleanupAudio();
    if (activeSpeechCancel === cancel) {
      activeSpeechCancel = null;
    }
    onCancel?.();
  };

  activeSpeechCancel = cancel;

  const effectiveMaxWait = Math.max(maxWaitMs, chunks.length * 10000);
  safetyTimer = setTimeout(finish, effectiveMaxWait);

  const playChunk = (index) => {
    if (finished) return;
    if (index >= chunks.length) {
      finish();
      return;
    }

    const url = isMacOsVoiceURI(voiceURI)
      ? `/api/tts?voice=${encodeURIComponent(voiceURI)}&text=${encodeURIComponent(chunks[index])}`
      : `/api/tts?lang=th&text=${encodeURIComponent(chunks[index])}`;
    let audio;
    try {
      audio = new globalThis.Audio(url);
    } catch {
      if (index === 0 && !notifiedStart && onFallback) {
        finished = true;
        clearTimers();
        if (activeSpeechCancel === cancel) activeSpeechCancel = null;
        onFallback();
        return;
      }
      finish();
      return;
    }

    activeAudio = audio;
    audio.volume = volume;
    try {
      audio.playbackRate = rate;
    } catch {
      // ignore if playbackRate is unsupported
    }

    const handleFailure = () => {
      if (finished) return;
      cleanupAudio();
      if (index === 0 && !notifiedStart && onFallback) {
        finished = true;
        clearTimers();
        if (activeSpeechCancel === cancel) activeSpeechCancel = null;
        onFallback();
        return;
      }
      if (chunkTimer) clearTimeout(chunkTimer);
      chunkTimer = setTimeout(() => playChunk(index + 1), 60);
    };

    audio.onplaying = () => {
      if (finished) return;
      notifyStartOnce();
    };
    audio.onended = () => {
      if (finished) return;
      cleanupAudio();
      if (chunkTimer) clearTimeout(chunkTimer);
      chunkTimer = setTimeout(() => playChunk(index + 1), 80);
    };
    audio.onerror = handleFailure;

    try {
      const playResult = audio.play?.();
      if (playResult && typeof playResult.then === 'function') {
        playResult.catch(handleFailure);
      } else {
        notifyStartOnce();
      }
    } catch {
      handleFailure();
    }
  };

  playChunk(0);
  return cancel;
}

export function speakThai(
  text,
  {
    onStart,
    onEnd,
    onCancel,
    chime = 'notice',
    chimeEnabled = true,
    voiceURI = '',
    rate = DEFAULT_VOICE_SETTINGS.rate,
    pitch = DEFAULT_VOICE_SETTINGS.pitch,
    volume = DEFAULT_VOICE_SETTINGS.volume,
    cancelPrev = true,
    maxWaitMs = 20000,
    _skipServerTts = false,
  } = {}
) {
  const chunks = splitSpeechChunks(text, 85);
  if (chunks.length === 0) {
    onEnd?.();
    return () => {};
  }
  const safeRate = clampNumber(rate, 0.6, 1.5, DEFAULT_VOICE_SETTINGS.rate, 2);
  const safePitch = clampNumber(pitch, 0.6, 1.4, DEFAULT_VOICE_SETTINGS.pitch, 2);
  const safeVolume = clampNumber(volume, 0.1, 1.0, DEFAULT_VOICE_SETTINGS.volume, 2);

  if (cancelPrev && activeSpeechCancel) {
    const prev = activeSpeechCancel;
    activeSpeechCancel = null;
    prev(false);
  }

  if (chime && chimeEnabled !== false) playChime(chime);

  const serverTarget = !_skipServerTts ? resolveServerTtsTarget(voiceURI) : null;
  if (serverTarget && typeof globalThis.Audio === 'function') {
    return speakChunksViaServerTts(chunks, {
      voiceURI: serverTarget.voiceURI,
      rate: safeRate,
      volume: safeVolume,
      maxWaitMs,
      onStart,
      onEnd,
      onCancel,
      onFallback: () =>
        speakThai(text, {
          onStart,
          onEnd,
          onCancel,
          chime: '',
          chimeEnabled: false,
          voiceURI: '',
          rate: safeRate,
          pitch: safePitch,
          volume: safeVolume,
          cancelPrev: false,
          maxWaitMs,
          _skipServerTts: true,
        }),
    });
  }

  if (typeof window === 'undefined' || !window.speechSynthesis) {
    let done = false;
    let fallbackTimer = null;
    const cancelNodeFallback = () => {
      if (done) return;
      done = true;
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      if (activeSpeechCancel === cancelNodeFallback) {
        activeSpeechCancel = null;
      }
      onCancel?.();
    };
    activeSpeechCancel = cancelNodeFallback;
    onStart?.();
    fallbackTimer = setTimeout(() => {
      if (done) return;
      done = true;
      if (activeSpeechCancel === cancelNodeFallback) {
        activeSpeechCancel = null;
      }
      onEnd?.();
    }, 4500);
    return cancelNodeFallback;
  }

  let finished = false;
  let notifiedStart = false;
  let speakDelayTimer = null;
  let chunkWatchdog = null;
  let safetyTimer = null;
  let keepAliveTimer = null;

  const clearChunkTimers = () => {
    if (speakDelayTimer) {
      clearTimeout(speakDelayTimer);
      speakDelayTimer = null;
    }
    if (chunkWatchdog) {
      clearTimeout(chunkWatchdog);
      chunkWatchdog = null;
    }
  };

  const clearAllTimers = () => {
    clearChunkTimers();
    if (safetyTimer) {
      clearTimeout(safetyTimer);
      safetyTimer = null;
    }
    if (keepAliveTimer) {
      clearInterval(keepAliveTimer);
      keepAliveTimer = null;
    }
  };

  let cancel = null;

  const finish = () => {
    if (finished) return;
    finished = true;
    clearAllTimers();
    if (activeSpeechCancel === cancel) {
      activeSpeechCancel = null;
    }
    activeUtterance = null;
    onEnd?.();
  };

  cancel = (suppressSynthCancel = false) => {
    if (finished) return;
    finished = true;
    clearAllTimers();
    if (activeSpeechCancel === cancel) {
      activeSpeechCancel = null;
    }
    activeUtterance = null;
    if (!suppressSynthCancel) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    onCancel?.();
  };

  activeSpeechCancel = cancel;

  const notifyStartOnce = () => {
    if (!notifiedStart) {
      notifiedStart = true;
      onStart?.();
    }
  };

  const speakChunk = (index, retriedDefaultVoice = false) => {
    if (finished) return;
    if (index >= chunks.length) {
      finish();
      return;
    }

    let chunkStarted = false;
    let utterDetached = false;
    try {
      const utter = new SpeechSynthesisUtterance(chunks[index]);
      utter.lang = 'th-TH';
      utter.rate = safeRate;
      utter.pitch = safePitch;
      utter.volume = safeVolume;

      if (!retriedDefaultVoice) {
        const voice = pickThaiVoice(voiceURI);
        if (voice) utter.voice = voice;
      }

      // Hold module-level reference so Chrome GC never drops onend
      activeUtterance = utter;

      utter.onstart = () => {
        if (utterDetached) return;
        chunkStarted = true;
        if (chunkWatchdog) {
          clearTimeout(chunkWatchdog);
          chunkWatchdog = null;
        }
        notifyStartOnce();
      };

      utter.onend = () => {
        if (utterDetached) return;
        if (chunkWatchdog) {
          clearTimeout(chunkWatchdog);
          chunkWatchdog = null;
        }
        if (!finished) {
          speakChunk(index + 1, false);
        }
      };

      utter.onerror = (ev) => {
        if (utterDetached) return;
        if (chunkWatchdog) {
          clearTimeout(chunkWatchdog);
          chunkWatchdog = null;
        }
        if (finished) return;
        if (ev?.error === 'canceled' || ev?.error === 'interrupted') {
          cancel(true);
          return;
        }
        if (!retriedDefaultVoice) {
          speakChunk(index, true);
        } else {
          speakChunk(index + 1, false);
        }
      };

      chunkWatchdog = setTimeout(() => {
        if (chunkStarted || finished) return;
        if (!retriedDefaultVoice) {
          // Detach handlers before cancelling so browser 'canceled' error does not abort retry
          utterDetached = true;
          utter.onstart = null;
          utter.onend = null;
          utter.onerror = null;
          if (activeUtterance === utter) activeUtterance = null;
          try {
            if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
              window.speechSynthesis.cancel();
            }
          } catch {
            // ignore
          }
          speakDelayTimer = setTimeout(() => speakChunk(index, true), 120);
        } else if (index === 0) {
          // Browser silently blocked TTS completely: keep pop-up readable briefly, then close
          speakDelayTimer = setTimeout(finish, 2500);
        } else {
          speakChunk(index + 1, false);
        }
      }, 1800);

      notifyStartOnce();
      window.speechSynthesis.resume?.();
      window.speechSynthesis.speak(utter);
    } catch {
      if (!retriedDefaultVoice) {
        speakChunk(index, true);
      } else {
        speakChunk(index + 1, false);
      }
    }
  };

  try {
    const effectiveMaxWait = Math.max(maxWaitMs, chunks.length * 10000);
    safetyTimer = setTimeout(finish, effectiveMaxWait);
    keepAliveTimer = setInterval(() => {
      if (!finished && window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
        window.speechSynthesis.resume?.();
      }
    }, 4000);

    const wasActive =
      window.speechSynthesis.speaking ||
      window.speechSynthesis.pending ||
      window.speechSynthesis.paused;
    if (cancelPrev && wasActive) {
      window.speechSynthesis.cancel();
      speakDelayTimer = setTimeout(() => speakChunk(0, false), 120);
    } else {
      speakChunk(0, false);
    }
  } catch {
    finish();
  }

  return cancel;
}

export function speakCountdownDigit(
  num,
  {
    onStart,
    onEnd,
    onCancel,
    voiceURI = '',
    rate = DEFAULT_VOICE_SETTINGS.rate,
    pitch = DEFAULT_VOICE_SETTINGS.pitch,
    volume = DEFAULT_VOICE_SETTINGS.volume,
    chimeEnabled = true,
    _skipServerTts = false,
  } = {}
) {
  if (activeSpeechCancel) {
    const prev = activeSpeechCancel;
    activeSpeechCancel = null;
    prev(false);
  }

  if (chimeEnabled !== false) playChime('tick');
  const safeRate = clampNumber(Number(rate) * 1.18, 0.85, 1.5, 1.15, 2);
  const safePitch = clampNumber(pitch, 0.6, 1.4, 1.05, 2);
  const safeVolume = clampNumber(volume, 0.1, 1.0, 1.0, 2);

  const serverTarget = !_skipServerTts ? resolveServerTtsTarget(voiceURI) : null;
  if (serverTarget && typeof globalThis.Audio === 'function') {
    return speakChunksViaServerTts([String(num)], {
      voiceURI: serverTarget.voiceURI,
      rate: safeRate,
      volume: safeVolume,
      maxWaitMs: 2200,
      onStart,
      onEnd,
      onCancel,
      onFallback: () =>
        speakCountdownDigit(num, {
          onStart,
          onEnd,
          onCancel,
          voiceURI: '',
          rate,
          pitch,
          volume,
          chimeEnabled: false,
          _skipServerTts: true,
        }),
    });
  }

  if (typeof window === 'undefined' || !window.speechSynthesis) {
    onEnd?.();
    return () => {};
  }

  let finished = false;
  let notifiedStart = false;
  let delayTimer = null;
  let watchdogTimer = null;

  const notifyStartOnce = () => {
    if (!notifiedStart && !finished) {
      notifiedStart = true;
      onStart?.();
    }
  };

  const clearTimers = () => {
    if (delayTimer) {
      clearTimeout(delayTimer);
      delayTimer = null;
    }
    if (watchdogTimer) {
      clearTimeout(watchdogTimer);
      watchdogTimer = null;
    }
  };

  let cancel = null;

  const finish = () => {
    if (finished) return;
    finished = true;
    clearTimers();
    if (activeSpeechCancel === cancel) {
      activeSpeechCancel = null;
    }
    activeUtterance = null;
    onEnd?.();
  };

  cancel = (suppressSynthCancel = false) => {
    if (finished) return;
    finished = true;
    clearTimers();
    if (activeSpeechCancel === cancel) {
      activeSpeechCancel = null;
    }
    activeUtterance = null;
    if (!suppressSynthCancel) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    onCancel?.();
  };

  activeSpeechCancel = cancel;

  try {
    const wasActive =
      window.speechSynthesis.speaking ||
      window.speechSynthesis.pending ||
      window.speechSynthesis.paused;
    if (wasActive) {
      window.speechSynthesis.cancel();
    }
    const startSpeak = () => {
      if (finished) return;
      try {
        const utter = new SpeechSynthesisUtterance(String(num));
        utter.lang = 'th-TH';
        utter.rate = safeRate;
        utter.pitch = safePitch;
        utter.volume = safeVolume;
        const voice = pickThaiVoice(voiceURI);
        if (voice) utter.voice = voice;
        activeUtterance = utter;
        watchdogTimer = setTimeout(finish, 1500);
        utter.onstart = () => {
          notifyStartOnce();
        };
        utter.onend = () => finish();
        utter.onerror = (ev) => {
          if (ev?.error === 'canceled' || ev?.error === 'interrupted') {
            cancel(true);
          } else {
            finish();
          }
        };
        notifyStartOnce();
        window.speechSynthesis.resume?.();
        window.speechSynthesis.speak(utter);
      } catch {
        finish();
      }
    };
    if (wasActive) {
      delayTimer = setTimeout(startSpeak, 40);
    } else {
      startSpeak();
    }
  } catch {
    finish();
  }

  return cancel;
}
