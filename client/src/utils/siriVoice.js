import { ensureAudioReady } from './audioEngine.js';

let cachedVoices = [];
let activeUtterance = null;

const THAI_COMBINING_RE = /[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/;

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

export function pickThaiVoice() {
  if (typeof window === 'undefined' || !window.speechSynthesis) return null;
  const voices =
    cachedVoices.length > 0
      ? cachedVoices
      : window.speechSynthesis.getVoices() || [];
  const thaiVoices = voices.filter((v) => /^th/i.test(v.lang));
  if (thaiVoices.length === 0) return null;

  const preferredRe = /(kanya|narisa|premwadee|niwat)/i;
  return (
    thaiVoices.find((v) => v.localService && preferredRe.test(v.name)) ||
    thaiVoices.find((v) => v.localService && !/siri/i.test(v.name)) ||
    thaiVoices.find((v) => v.localService) ||
    thaiVoices.find((v) => preferredRe.test(v.name)) ||
    thaiVoices[0]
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

export function speakThai(
  text,
  {
    onStart,
    onEnd,
    chime = 'notice',
    rate = 0.96,
    cancelPrev = true,
    maxWaitMs = 20000,
  } = {}
) {
  const chunks = splitSpeechChunks(text, 85);
  if (chunks.length === 0) {
    onEnd?.();
    return () => {};
  }
  if (chime) playChime(chime);

  if (typeof window === 'undefined' || !window.speechSynthesis) {
    onStart?.();
    const fallbackTimer = setTimeout(() => onEnd?.(), 4500);
    return () => clearTimeout(fallbackTimer);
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

  const finish = () => {
    if (finished) return;
    finished = true;
    clearAllTimers();
    activeUtterance = null;
    onEnd?.();
  };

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
    try {
      const utter = new SpeechSynthesisUtterance(chunks[index]);
      utter.lang = 'th-TH';
      utter.rate = rate;
      utter.pitch = 1.02;

      if (!retriedDefaultVoice) {
        const voice = pickThaiVoice();
        if (voice) utter.voice = voice;
      }

      // Hold module-level reference so Chrome GC never drops onend
      activeUtterance = utter;

      utter.onstart = () => {
        chunkStarted = true;
        if (chunkWatchdog) {
          clearTimeout(chunkWatchdog);
          chunkWatchdog = null;
        }
        notifyStartOnce();
      };

      utter.onend = () => {
        if (chunkWatchdog) {
          clearTimeout(chunkWatchdog);
          chunkWatchdog = null;
        }
        if (!finished) {
          speakChunk(index + 1, false);
        }
      };

      utter.onerror = () => {
        if (chunkWatchdog) {
          clearTimeout(chunkWatchdog);
          chunkWatchdog = null;
        }
        if (finished) return;
        if (!retriedDefaultVoice) {
          speakChunk(index, true);
        } else {
          speakChunk(index + 1, false);
        }
      };

      chunkWatchdog = setTimeout(() => {
        if (chunkStarted || finished) return;
        if (!retriedDefaultVoice) {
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

  return () => {
    finished = true;
    clearAllTimers();
    activeUtterance = null;
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  };
}

export function speakCountdownDigit(num, { onStart, onEnd } = {}) {
  playChime('tick');
  if (typeof window === 'undefined' || !window.speechSynthesis) return;
  try {
    const wasActive =
      window.speechSynthesis.speaking ||
      window.speechSynthesis.pending ||
      window.speechSynthesis.paused;
    if (wasActive) {
      window.speechSynthesis.cancel();
    }
    const startSpeak = () => {
      try {
        const utter = new SpeechSynthesisUtterance(String(num));
        utter.lang = 'th-TH';
        utter.rate = 1.15;
        utter.pitch = 1.05;
        const voice = pickThaiVoice();
        if (voice) utter.voice = voice;
        activeUtterance = utter;
        utter.onstart = () => onStart?.();
        utter.onend = () => {
          activeUtterance = null;
          onEnd?.();
        };
        utter.onerror = () => {
          activeUtterance = null;
          onEnd?.();
        };
        window.speechSynthesis.resume?.();
        window.speechSynthesis.speak(utter);
      } catch {
        onEnd?.();
      }
    };
    if (wasActive) {
      setTimeout(startSpeak, 40);
    } else {
      startSpeak();
    }
  } catch {
    onEnd?.();
  }
}
