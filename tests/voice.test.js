import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_VOICE_SETTINGS,
  SERVER_TTS_VOICE_URI,
  buildVoiceMenuGroups,
  getAvailableThaiVoices,
  hasNaturalThaiVoice,
  isEspeakVariantVoice,
  isRoboticEspeakVoice,
  normalizeVoiceSettings,
  pickThaiVoice,
  resetServerMacVoices,
  resolveServerTtsTarget,
  sanitizeSpeechText,
  setServerMacVoices,
  shouldUseServerTts,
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

test('eSpeak-NG voice detection never flags macOS, Windows, or Chrome natural Thai voices', () => {
  const natural = [
    { name: 'Kanya', voiceURI: 'com.apple.voice.compact.th-TH.Kanya', lang: 'th-TH', localService: true },
    { name: 'Narisa', voiceURI: 'com.apple.voice.enhanced.th-TH.Narisa', lang: 'th-TH', localService: true },
    { name: 'Siri', voiceURI: 'com.apple.ttsbundle.siri_female_th-TH_compact', lang: 'th-TH', localService: true },
    { name: 'Microsoft Premwadee Online (Natural) - Thai (Thailand)', voiceURI: 'Microsoft Premwadee', lang: 'th-TH', localService: false },
    { name: 'Microsoft Niwat Online (Natural) - Thai (Thailand)', voiceURI: 'Microsoft Niwat', lang: 'th-TH', localService: false },
    { name: 'Microsoft Pattara - Thai (Thailand)', voiceURI: 'Microsoft Pattara', lang: 'th-TH', localService: true },
    { name: 'Google ไทย', voiceURI: 'Google ไทย', lang: 'th-TH', localService: false },
  ];
  for (const v of natural) {
    assert.equal(isEspeakVariantVoice(v), false, `variant false positive: ${v.name}`);
    assert.equal(isRoboticEspeakVoice(v), false, `robotic false positive: ${v.name}`);
  }

  const espeakVariants = [
    { name: 'Thai+Adam', voiceURI: 'urn:moz-tts:speechd:Thai+Adam?th', lang: 'th-TH', localService: false },
    { name: 'Thai+anikaRobot', voiceURI: 'urn:moz-tts:speechd:Thai+anikaRobot?th', lang: 'th-TH', localService: false },
    { name: 'Thai+Demonic', voiceURI: 'urn:moz-tts:speechd:Thai+Demonic?th', lang: 'th-TH', localService: false },
  ];
  for (const v of espeakVariants) {
    assert.equal(isEspeakVariantVoice(v), true, `expected variant: ${v.name}`);
    assert.equal(isRoboticEspeakVoice(v), true, `expected robotic: ${v.name}`);
  }

  const baseEspeak = { name: 'Thai', voiceURI: 'urn:moz-tts:speechd:Thai?th', lang: 'th-TH', localService: false };
  assert.equal(isEspeakVariantVoice(baseEspeak), false);
  assert.equal(isRoboticEspeakVoice(baseEspeak), true);
});

test('getAvailableThaiVoices filters eSpeak variants and marks robotic voice cleanly', () => {
  const mixed = [
    { name: 'Thai', voiceURI: 'sd-thai', lang: 'th-TH', localService: false },
    { name: 'Thai+Adam', voiceURI: 'sd-thai-adam', lang: 'th-TH', localService: false },
    { name: 'Thai+Annie', voiceURI: 'sd-thai-annie', lang: 'th-TH', localService: false },
    { name: 'Thai+Demonic', voiceURI: 'sd-thai-demonic', lang: 'th-TH', localService: false },
  ];
  const filtered = getAvailableThaiVoices(mixed);
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].name, 'Thai');
  assert.equal(filtered[0].isRobotic, true);
  assert.equal(hasNaturalThaiVoice(mixed), false);
});

test('shouldUseServerTts protects macOS/Windows startup and activates only for Linux eSpeak or explicit choice', () => {
  const macVoices = [
    { name: 'Kanya', voiceURI: 'th-kanya', lang: 'th-TH', localService: true },
  ];
  const espeakOnly = [
    { name: 'Thai', voiceURI: 'sd-thai', lang: 'th-TH', localService: false },
    { name: 'Thai+Adam', voiceURI: 'sd-thai-adam', lang: 'th-TH', localService: false },
  ];
  // Voices not loaded yet -> NEVER hijack macOS/Windows startup
  assert.equal(shouldUseServerTts('', []), false);
  // Natural Thai voice present -> keep OS Web Speech API
  assert.equal(shouldUseServerTts('', macVoices), false);
  // Only robotic eSpeak voices loaded -> auto-switch to /api/tts
  assert.equal(shouldUseServerTts('', espeakOnly), true);
  // Explicit server voice -> always true
  assert.equal(shouldUseServerTts(SERVER_TTS_VOICE_URI, macVoices), true);
  // Explicit OS voice -> always false
  assert.equal(shouldUseServerTts('th-kanya', espeakOnly), false);
});

test('speakThai uses Audio for SERVER_TTS_VOICE_URI and falls back cleanly on error', async () => {
  const prevAudio = globalThis.Audio;
  const prevWindow = globalThis.window;
  const prevUtter = globalThis.SpeechSynthesisUtterance;
  try {
    // 1. Happy path: Audio plays and finishes
    const created = [];
    const requestedUrls = [];
    globalThis.Audio = class MockAudio {
      constructor(src) {
        this.src = src;
        requestedUrls.push(src);
        this.volume = 1;
        this.playbackRate = 1;
        created.push(this);
      }
      play() {
        queueMicrotask(() => {
          this.onplaying?.();
          queueMicrotask(() => this.onended?.());
        });
        return Promise.resolve();
      }
      pause() {}
      removeAttribute() {}
    };

    const events = [];
    await new Promise((resolve) => {
      speakThai('สวัสดีครับ', {
        chime: null,
        voiceURI: SERVER_TTS_VOICE_URI,
        rate: 1.05,
        volume: 0.8,
        onStart: () => events.push('start'),
        onEnd: () => {
          events.push('end');
          resolve();
        },
        onCancel: () => events.push('cancel'),
      });
    });
    assert.equal(created.length, 1);
    assert.ok(requestedUrls[0].startsWith('/api/tts?lang=th&text='));
    assert.equal(created[0].volume, 0.8);
    assert.equal(created[0].playbackRate, 1.05);
    assert.deepEqual(events, ['start', 'end']);

    // 2. Fallback path: Audio fails -> falls back to speechSynthesis without getting stuck
    globalThis.Audio = class FailingAudio {
      constructor(src) {
        this.src = src;
      }
      play() {
        queueMicrotask(() => this.onerror?.(new Event('error')));
        return Promise.resolve();
      }
      pause() {}
      removeAttribute() {}
    };
    globalThis.SpeechSynthesisUtterance = class FakeUtter {
      constructor(t) {
        this.text = t;
      }
    };
    const synth = {
      speaking: false,
      pending: false,
      paused: false,
      getVoices: () => [],
      cancel() {},
      resume() {},
      speak(u) {
        queueMicrotask(() => {
          u.onstart?.();
          u.onend?.();
        });
      },
    };
    globalThis.window = { speechSynthesis: synth };

    const fallbackEvents = [];
    await new Promise((resolve) => {
      speakThai('ทดสอบออฟไลน์', {
        chime: null,
        voiceURI: SERVER_TTS_VOICE_URI,
        onStart: () => fallbackEvents.push('start'),
        onEnd: () => {
          fallbackEvents.push('end');
          resolve();
        },
        onCancel: () => fallbackEvents.push('cancel'),
      });
    });
    assert.deepEqual(fallbackEvents, ['start', 'end']);
  } finally {
    if (prevAudio === undefined) delete globalThis.Audio;
    else globalThis.Audio = prevAudio;
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
    if (prevUtter === undefined) delete globalThis.SpeechSynthesisUtterance;
    else globalThis.SpeechSynthesisUtterance = prevUtter;
  }
});

test('resolveServerTtsTarget prefers macOS Enhanced/Premium in Auto mode and stays cross-OS safe', () => {
  const macAll = [
    { voiceURI: 'macos:Kanya (Enhanced)', name: 'Kanya (Enhanced)', baseName: 'Kanya', quality: 'enhanced' },
    { voiceURI: 'macos:Narisa (Enhanced)', name: 'Narisa (Enhanced)', baseName: 'Narisa', quality: 'enhanced' },
    { voiceURI: 'macos:Kanya', name: 'Kanya', baseName: 'Kanya', quality: 'compact' },
  ];
  const macCompactOnly = [
    { voiceURI: 'macos:Kanya', name: 'Kanya', baseName: 'Kanya', quality: 'compact' },
  ];
  const browserKanya = [
    { voiceURI: 'com.apple.voice.compact.th-TH.Kanya', name: 'Kanya', lang: 'th-TH', localService: true },
  ];
  const linuxEspeak = [
    { voiceURI: 'espeak-ng:th', name: 'Thai', lang: 'th-TH', localService: true },
  ];

  // Auto mode upgrades to macOS Enhanced when available
  assert.deepEqual(resolveServerTtsTarget('', browserKanya, macAll), {
    mode: 'macos',
    voiceURI: 'macos:Kanya (Enhanced)',
  });
  assert.equal(shouldUseServerTts('', browserKanya, macAll), true);

  // Auto mode stays on browser Web Speech API when macOS only has Compact
  assert.equal(resolveServerTtsTarget('', browserKanya, macCompactOnly), null);
  assert.equal(shouldUseServerTts('', browserKanya, macCompactOnly), false);

  // Auto mode still picks Google TTS on Linux Firefox eSpeak when serverVoices is empty
  assert.deepEqual(resolveServerTtsTarget('', linuxEspeak, []), {
    mode: 'google',
    voiceURI: SERVER_TTS_VOICE_URI,
  });

  // Explicit macOS voice works on macOS
  assert.deepEqual(resolveServerTtsTarget('macos:Narisa (Enhanced)', browserKanya, macAll), {
    mode: 'macos',
    voiceURI: 'macos:Narisa (Enhanced)',
  });

  // Cross-OS portability: state.json copied from Mac to Windows/Linux (serverVoices=[])
  assert.equal(resolveServerTtsTarget('macos:Narisa (Enhanced)', browserKanya, []), null);
  assert.deepEqual(resolveServerTtsTarget('macos:Narisa (Enhanced)', linuxEspeak, []), {
    mode: 'google',
    voiceURI: SERVER_TTS_VOICE_URI,
  });
});

test('getAvailableThaiVoices disambiguates Enhanced/Premium labels and buildVoiceMenuGroups hides duplicate compact', () => {
  const browserVoices = [
    { voiceURI: 'com.apple.voice.compact.th-TH.Kanya', name: 'Kanya', lang: 'th-TH', localService: true },
    { voiceURI: 'com.apple.voice.enhanced.th-TH.Kanya', name: 'Kanya', lang: 'th-TH', localService: true },
    { voiceURI: 'com.apple.voice.premium.th-TH.Narisa', name: 'Narisa', lang: 'th-TH', localService: true },
  ];
  const list = getAvailableThaiVoices(browserVoices);
  assert.deepEqual(
    list.map((v) => v.name).sort(),
    ['Kanya', 'Kanya (Enhanced)', 'Narisa (Premium)']
  );

  const serverVoices = [
    { voiceURI: 'macos:Kanya (Enhanced)', name: 'Kanya (Enhanced)', baseName: 'Kanya', quality: 'enhanced' },
    { voiceURI: 'macos:Narisa (Enhanced)', name: 'Narisa (Enhanced)', baseName: 'Narisa', quality: 'enhanced' },
    { voiceURI: 'macos:Kanya', name: 'Kanya', baseName: 'Kanya', quality: 'compact' },
  ];
  const groupedWithBrowser = buildVoiceMenuGroups({ tvVoices: list, serverVoices });
  assert.deepEqual(
    groupedWithBrowser.macVoices.map((v) => v.name),
    ['Kanya (Enhanced)', 'Narisa (Enhanced)']
  );

  const groupedNoBrowser = buildVoiceMenuGroups({ tvVoices: [], serverVoices });
  assert.equal(groupedNoBrowser.macVoices.length, 3);
});

test('speakThai and speakCountdownDigit route macOS Enhanced voice via /api/tts?voice=macos:... and fall back cleanly', async () => {
  const prevAudio = globalThis.Audio;
  const prevWindow = globalThis.window;
  const prevUtter = globalThis.SpeechSynthesisUtterance;
  const requestedUrls = [];

  setServerMacVoices([
    {
      voiceURI: 'macos:Narisa (Enhanced)',
      name: 'Narisa (Enhanced)',
      baseName: 'Narisa',
      quality: 'enhanced',
    },
  ]);

  globalThis.Audio = class FakeAudio {
    constructor(src) {
      this.src = src;
      requestedUrls.push(src);
    }
    play() {
      queueMicrotask(() => {
        this.onplaying?.();
        this.onended?.();
      });
      return Promise.resolve();
    }
    pause() {}
    removeAttribute() {}
  };

  try {
    await new Promise((resolve) => {
      speakThai('สวัสดีค่ะ', {
        chime: null,
        voiceURI: 'macos:Narisa (Enhanced)',
        onEnd: resolve,
      });
    });
    assert.equal(
      requestedUrls[0],
      `/api/tts?voice=${encodeURIComponent('macos:Narisa (Enhanced)')}&text=${encodeURIComponent('สวัสดีค่ะ')}`
    );

    await new Promise((resolve) => {
      speakCountdownDigit(3, {
        chimeEnabled: false,
        voiceURI: '',
        onEnd: resolve,
      });
    });
    assert.equal(
      requestedUrls[1],
      `/api/tts?voice=${encodeURIComponent('macos:Narisa (Enhanced)')}&text=3`
    );

    // Fallback to Web Speech API when Audio fails on countdown digit
    globalThis.Audio = class FailingAudio {
      constructor(src) {
        this.src = src;
      }
      play() {
        queueMicrotask(() => this.onerror?.(new Event('error')));
        return Promise.resolve();
      }
      pause() {}
      removeAttribute() {}
    };
    let spokeFallback = false;
    globalThis.SpeechSynthesisUtterance = class FakeUtter {
      constructor(t) {
        this.text = t;
      }
    };
    globalThis.window = {
      speechSynthesis: {
        speaking: false,
        pending: false,
        paused: false,
        getVoices: () => [
          { voiceURI: 'com.apple.voice.compact.th-TH.Kanya', name: 'Kanya', lang: 'th-TH', localService: true },
        ],
        cancel() {},
        resume() {},
        speak(u) {
          spokeFallback = true;
          queueMicrotask(() => {
            u.onstart?.();
            u.onend?.();
          });
        },
      },
    };
    await new Promise((resolve) => {
      speakCountdownDigit(2, {
        chimeEnabled: false,
        voiceURI: 'macos:Narisa (Enhanced)',
        onEnd: resolve,
      });
    });
    assert.equal(spokeFallback, true);
  } finally {
    resetServerMacVoices();
    if (prevAudio === undefined) delete globalThis.Audio;
    else globalThis.Audio = prevAudio;
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
    if (prevUtter === undefined) delete globalThis.SpeechSynthesisUtterance;
    else globalThis.SpeechSynthesisUtterance = prevUtter;
  }
});
