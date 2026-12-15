let sharedAudioCtx = null;
let cachedVoices = [];
let activeUtterance = null;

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

function getAudioCtx() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function playChime(kind = 'notice') {
  try {
    const ctx = getAudioCtx();
    if (!ctx) return;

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
      gain.gain.exponentialRampToValueAtTime(kind === 'tick' ? 0.12 : 0.16, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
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
  const preferred = voices.find(
    (v) =>
      /th/i.test(v.lang) &&
      /(kanya|narisa|siri|premwadee|niwat)/i.test(v.name)
  );
  if (preferred) return preferred;
  return voices.find((v) => /^th/i.test(v.lang)) || null;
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
  if (!text) {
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
  let started = false;
  let speakDelayTimer = null;
  let startWatchdog = null;
  let safetyTimer = null;

  const clearAllTimers = () => {
    if (speakDelayTimer) {
      clearTimeout(speakDelayTimer);
      speakDelayTimer = null;
    }
    if (startWatchdog) {
      clearTimeout(startWatchdog);
      startWatchdog = null;
    }
    if (safetyTimer) {
      clearTimeout(safetyTimer);
      safetyTimer = null;
    }
  };

  const finish = () => {
    if (finished) return;
    finished = true;
    clearAllTimers();
    activeUtterance = null;
    onEnd?.();
  };

  const startSpeaking = () => {
    if (finished) return;
    try {
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'th-TH';
      utter.rate = rate;
      utter.pitch = 1.02;

      const voice = pickThaiVoice();
      if (voice) utter.voice = voice;

      // Hold module-level reference so Chrome GC never drops onend
      activeUtterance = utter;

      utter.onstart = () => {
        started = true;
        if (startWatchdog) {
          clearTimeout(startWatchdog);
          startWatchdog = null;
        }
        onStart?.();
      };
      utter.onend = finish;
      utter.onerror = finish;

      // If browser silently blocks TTS or fails to start within 2.5s, fall back cleanly
      startWatchdog = setTimeout(() => {
        if (!started && !finished) {
          setTimeout(finish, 2800);
        }
      }, 2500);

      safetyTimer = setTimeout(finish, maxWaitMs);

      onStart?.();
      window.speechSynthesis.resume?.();
      window.speechSynthesis.speak(utter);
    } catch {
      finish();
    }
  };

  try {
    const needDelay =
      cancelPrev &&
      (window.speechSynthesis.speaking || window.speechSynthesis.pending);
    if (cancelPrev) {
      window.speechSynthesis.cancel();
    }
    if (needDelay) {
      speakDelayTimer = setTimeout(startSpeaking, 65);
    } else {
      startSpeaking();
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
    window.speechSynthesis.cancel();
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
}
