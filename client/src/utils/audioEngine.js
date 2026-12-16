let sharedCtx = null;
let masterCompressor = null;

function getOrCreateAudio() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedCtx) {
    sharedCtx = new Ctx();
    masterCompressor = sharedCtx.createDynamicsCompressor();
    masterCompressor.threshold.setValueAtTime(-14, sharedCtx.currentTime);
    masterCompressor.knee.setValueAtTime(18, sharedCtx.currentTime);
    masterCompressor.ratio.setValueAtTime(6, sharedCtx.currentTime);
    masterCompressor.attack.setValueAtTime(0.004, sharedCtx.currentTime);
    masterCompressor.release.setValueAtTime(0.15, sharedCtx.currentTime);
    masterCompressor.connect(sharedCtx.destination);
  }
  return { ctx: sharedCtx, masterOut: masterCompressor };
}

export function isAudioUnlocked() {
  return Boolean(sharedCtx && sharedCtx.state === 'running');
}

/**
 * Unlocks WebAudio + SpeechSynthesis on the first user gesture on TV/Host.
 */
export async function unlockAudioEngine() {
  const audio = getOrCreateAudio();
  if (!audio) return false;
  const { ctx } = audio;

  if (ctx.state === 'suspended') {
    await ctx.resume().catch(() => {});
  }

  try {
    const buf = ctx.createBuffer(1, 1, 22050);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.start(0);
  } catch {
    // ignore
  }

  try {
    window.speechSynthesis?.getVoices?.();
    window.speechSynthesis?.resume?.();
  } catch {
    // ignore
  }

  return ctx.state === 'running';
}

/**
 * Ensures the shared AudioContext is resumed before scheduling WebAudio nodes.
 */
export async function ensureAudioReady() {
  const audio = getOrCreateAudio();
  if (!audio) return null;
  if (audio.ctx.state === 'suspended') {
    await audio.ctx.resume().catch(() => {});
  }
  return audio.ctx.state === 'running' ? audio : null;
}
