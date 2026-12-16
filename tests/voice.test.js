import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_VOICE_SETTINGS,
  getAvailableThaiVoices,
  normalizeVoiceSettings,
  pickThaiVoice,
  sanitizeSpeechText,
  speakCountdownDigit,
  speakThai,
  splitSpeechChunks,
} from '../client/src/utils/siriVoice.js';

test('sanitizeSpeechText strips emojis/URLs/bullets and normalizes ampersands', () => {
  const input = '🎉 รอบอุ่นเครื่อง • เพลงชิล & MV | https://youtu.be/abc123 🔥';
  const out = sanitizeSpeechText(input);
  assert.equal(out.includes('🎉'), false);
  assert.equal(out.includes('https://'), false);
  assert.equal(out.includes('•'), false);
  assert.equal(out.includes('และ'), true);
});

test('splitSpeechChunks splits long Thai activity names cleanly without breaking combining marks', () => {
  const longText =
    'เข้าสู่ช่วง คาราโอเกะเดือดก่อนเคาน์ดาวน์ต้อนรับปีใหม่สองพันยี่สิบเจ็ดสุดมันส์แบบไม่มีสะดุดร้องกันยันเช้าเลยนะคะทุกคน ขอให้ทุกคนมีความสุขมากๆ เฮงๆ รวยๆ ตลอดปีใหม่นี้เลยค่ะ';
  const chunks = splitSpeechChunks(longText, 85);
  assert.ok(chunks.length >= 2);
  const thaiCombining = /^[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/;
  for (const chunk of chunks) {
    assert.ok(chunk.length <= 85, `chunk too long: ${chunk.length}`);
    assert.equal(thaiCombining.test(chunk), false, `chunk starts with combining mark: ${chunk}`);
  }
});

test('normalizeVoiceSettings clamps values and falls back to defaults safely', () => {
  assert.deepEqual(normalizeVoiceSettings(), DEFAULT_VOICE_SETTINGS);

  const clamped = normalizeVoiceSettings({
    voiceURI: '  com.apple.voice.Kanya  ',
    rate: 9.9,
    pitch: 0.1,
    volume: 2.5,
    duckVolume: -10,
    chimeEnabled: false,
  });
  assert.equal(clamped.voiceURI, 'com.apple.voice.Kanya');
  assert.equal(clamped.rate, 1.5);
  assert.equal(clamped.pitch, 0.6);
  assert.equal(clamped.volume, 1.0);
  assert.equal(clamped.duckVolume, 0);
  assert.equal(clamped.chimeEnabled, false);
});

test('getAvailableThaiVoices and pickThaiVoice support cross-OS selection and fallback', () => {
  const sampleVoices = [
    { voiceURI: 'en-samantha', name: 'Samantha', lang: 'en-US', localService: true },
    { voiceURI: 'th-cloud', name: 'Premwadee Online', lang: 'th-TH', localService: false },
    { voiceURI: 'th-siri', name: 'Siri', lang: 'th-TH', localService: true },
    { voiceURI: 'th-kanya', name: 'Kanya', lang: 'th-TH', localService: true },
  ];

  const list = getAvailableThaiVoices(sampleVoices);
  assert.equal(list.length, 3);
  assert.equal(list[0].voiceURI, 'th-kanya'); // Local preferred first

  const pickedExact = pickThaiVoice('th-cloud', sampleVoices);
  assert.equal(pickedExact?.voiceURI, 'th-cloud');

  const crossOsFallback = pickThaiVoice('Microsoft Niwat Online (Natural)', sampleVoices);
  assert.equal(crossOsFallback?.voiceURI, 'th-kanya');
});

function withMockSpeechSynthesis(fn) {
  const prevWindow = globalThis.window;
  const prevUtter = globalThis.SpeechSynthesisUtterance;
  const spoken = [];
  let cancelCount = 0;

  const synth = {
    speaking: false,
    pending: false,
    paused: false,
    getVoices: () => [
      { voiceURI: 'th-kanya', name: 'Kanya', lang: 'th-TH', localService: true },
    ],
    speak: (utter) => {
      spoken.push(utter);
      synth.speaking = true;
      queueMicrotask(() => {
        utter.onstart?.();
      });
    },
    cancel: () => {
      cancelCount += 1;
      const active = spoken[spoken.length - 1];
      synth.speaking = false;
      if (active) {
        active.onerror?.({ error: 'canceled' });
      }
    },
    resume: () => {},
  };

  class MockUtterance {
    constructor(text) {
      this.text = text;
      this.lang = '';
      this.rate = 1;
      this.pitch = 1;
      this.volume = 1;
      this.voice = null;
      this.onstart = null;
      this.onend = null;
      this.onerror = null;
    }
  }

  globalThis.window = { speechSynthesis: synth };
  globalThis.SpeechSynthesisUtterance = MockUtterance;

  return Promise.resolve()
    .then(() => fn({ synth, spoken, getCancelCount: () => cancelCount }))
    .finally(() => {
      if (prevWindow === undefined) delete globalThis.window;
      else globalThis.window = prevWindow;
      if (prevUtter === undefined) delete globalThis.SpeechSynthesisUtterance;
      else globalThis.SpeechSynthesisUtterance = prevUtter;
    });
}

test('speakThai calls onStart & onEnd on normal completion, and onCancel (not onEnd) on cancel()', async () => {
  await withMockSpeechSynthesis(async ({ synth, spoken }) => {
    const events = [];
    speakThai('สวัสดีค่ะ', {
      chime: null,
      onStart: () => events.push('start'),
      onEnd: () => events.push('end'),
      onCancel: () => events.push('cancel'),
    });

    await new Promise((r) => setTimeout(r, 10));
    assert.equal(spoken.length, 1);
    synth.speaking = false;
    spoken[0].onend?.();
    assert.deepEqual(events, ['start', 'end']);

    // Now test explicit cancel()
    const events2 = [];
    const cancel = speakThai('ข้อความสอง', {
      chime: null,
      onStart: () => events2.push('start'),
      onEnd: () => events2.push('end'),
      onCancel: () => events2.push('cancel'),
    });
    await new Promise((r) => setTimeout(r, 10));
    cancel();
    assert.deepEqual(events2, ['start', 'cancel']);
  });
});

test('speakThai supersedes prior speech cleanly without retrying canceled utterance', async () => {
  await withMockSpeechSynthesis(async ({ synth, spoken }) => {
    const events1 = [];
    const events2 = [];

    speakThai('เสียงแรก', {
      chime: null,
      onStart: () => events1.push('start'),
      onEnd: () => events1.push('end'),
      onCancel: () => events1.push('cancel'),
    });

    await new Promise((r) => setTimeout(r, 10));

    speakThai('เสียงสอง', {
      chime: null,
      onStart: () => events2.push('start'),
      onEnd: () => events2.push('end'),
      onCancel: () => events2.push('cancel'),
    });

    // Wait past 120ms cancelPrev delay
    await new Promise((r) => setTimeout(r, 150));
    assert.equal(spoken.length, 2);
    assert.deepEqual(events1, ['start', 'cancel']);

    synth.speaking = false;
    spoken[1].onend?.();
    assert.deepEqual(events2, ['start', 'end']);
  });
});

test('speakCountdownDigit fires onEnd via watchdog if browser drops onend', async () => {
  await withMockSpeechSynthesis(async ({ spoken }) => {
    let ended = false;
    speakCountdownDigit(5, {
      chimeEnabled: false,
      onEnd: () => {
        ended = true;
      },
    });
    assert.equal(spoken.length, 1);
    await new Promise((r) => setTimeout(r, 1600));
    assert.equal(ended, true);
  });
});

test('speakThai interrupted by speakCountdownDigit triggers onCancel on popup speech while countdown finishes', async () => {
  await withMockSpeechSynthesis(async ({ synth, spoken }) => {
    const popupEvents = [];
    const digitEvents = [];

    speakThai('เพลงต่อไป ทดสอบ ขอโดยคุณ อลิซ', {
      chime: null,
      onStart: () => popupEvents.push('start'),
      onEnd: () => popupEvents.push('end'),
      onCancel: () => popupEvents.push('cancel'),
    });

    await new Promise((r) => setTimeout(r, 10));

    speakCountdownDigit(10, {
      chimeEnabled: false,
      onStart: () => digitEvents.push('start'),
      onEnd: () => digitEvents.push('end'),
      onCancel: () => digitEvents.push('cancel'),
    });

    await new Promise((r) => setTimeout(r, 60));
    assert.deepEqual(popupEvents, ['start', 'cancel']);
    assert.equal(spoken.length, 2);

    synth.speaking = false;
    spoken[1].onend?.();
    assert.deepEqual(digitEvents, ['start', 'end']);
  });
});

test('speakThai chunkWatchdog retries with default voice without aborting via onCancel', async () => {
  const prevWindow = globalThis.window;
  const prevUtter = globalThis.SpeechSynthesisUtterance;
  const spoken = [];

  const synth = {
    speaking: false,
    pending: false,
    paused: false,
    getVoices: () => [
      { voiceURI: 'th-kanya', name: 'Kanya', lang: 'th-TH', localService: true },
    ],
    speak: (utter) => {
      spoken.push(utter);
      synth.speaking = true;
      // 1st attempt (named voice) silently hangs: never fires onstart!
      // 2nd attempt (default voice, utter.voice === null) fires onstart + onend.
      if (spoken.length === 2) {
        queueMicrotask(() => {
          utter.onstart?.();
        });
      }
    },
    cancel: () => {
      const active = spoken[spoken.length - 1];
      synth.speaking = false;
      if (active) {
        active.onerror?.({ error: 'canceled' });
      }
    },
    resume: () => {},
  };

  class MockUtterance {
    constructor(text) {
      this.text = text;
      this.lang = '';
      this.rate = 1;
      this.pitch = 1;
      this.volume = 1;
      this.voice = null;
      this.onstart = null;
      this.onend = null;
      this.onerror = null;
    }
  }

  globalThis.window = { speechSynthesis: synth };
  globalThis.SpeechSynthesisUtterance = MockUtterance;

  try {
    const events = [];
    speakThai('ทดสอบระบบเสียงสำรอง', {
      chime: null,
      voiceURI: 'th-kanya',
      onStart: () => events.push('start'),
      onEnd: () => events.push('end'),
      onCancel: () => events.push('cancel'),
    });

    // Wait past 1800ms chunkWatchdog + 120ms retry delay
    await new Promise((r) => setTimeout(r, 2000));
    assert.equal(spoken.length, 2);
    assert.equal(spoken[0].voice?.voiceURI, 'th-kanya');
    assert.equal(spoken[1].voice, null);

    synth.speaking = false;
    spoken[1].onend?.();
    assert.deepEqual(events, ['start', 'end']);
  } finally {
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
    if (prevUtter === undefined) delete globalThis.SpeechSynthesisUtterance;
    else globalThis.SpeechSynthesisUtterance = prevUtter;
  }
});
