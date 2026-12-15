let sharedAudioCtx = null;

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
  const voices = window.speechSynthesis.getVoices() || [];
  const preferred = voices.find(
    (v) =>
      /th/i.test(v.lang) &&
      /(kanya|narisa|siri|premwadee|niwat)/i.test(v.name)
  );
  if (preferred) return preferred;
  return voices.find((v) => /^th/i.test(v.lang)) || null;
}

let safetyTimer = null;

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
  const finish = () => {
    if (finished) return;
    finished = true;
    if (safetyTimer) {
      clearTimeout(safetyTimer);
      safetyTimer = null;
    }
    onEnd?.();
  };

  try {
    if (cancelPrev) {
      window.speechSynthesis.cancel();
    }
    if (safetyTimer) {
      clearTimeout(safetyTimer);
      safetyTimer = null;
    }

    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'th-TH';
    utter.rate = rate;
    utter.pitch = 1.02;

    const voice = pickThaiVoice();
    if (voice) utter.voice = voice;

    utter.onstart = () => onStart?.();
    utter.onend = finish;
    utter.onerror = finish;

    safetyTimer = setTimeout(finish, maxWaitMs);
    onStart?.();
    window.speechSynthesis.speak(utter);
  } catch {
    finish();
  }

  return () => {
    finished = true;
    if (safetyTimer) {
      clearTimeout(safetyTimer);
      safetyTimer = null;
    }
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
    utter.onstart = () => onStart?.();
    utter.onend = () => onEnd?.();
    utter.onerror = () => onEnd?.();
    window.speechSynthesis.speak(utter);
  } catch {
    onEnd?.();
  }
}
