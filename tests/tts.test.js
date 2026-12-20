import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import test from 'node:test';
import {
  MACOS_TTS_VOICE_PREFIX,
  MAX_TTS_AUDIO_BYTES,
  MAX_TTS_TEXT_LENGTH,
  clearTtsCache,
  fetchGoogleTtsAudio,
  listMacOsThaiVoices,
  parseMacOsSayVoices,
  synthesizeMacOsTtsAudio,
} from '../server/tts.js';

function makeAudioResponse(bytes, contentType = 'audio/mpeg', status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name) => (String(name).toLowerCase() === 'content-type' ? contentType : null),
    },
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  };
}

test('fetchGoogleTtsAudio rejects empty and oversized text inputs', async () => {
  clearTtsCache();
  const empty = await fetchGoogleTtsAudio('   ', 'th');
  assert.equal(empty.ok, false);
  assert.equal(empty.status, 400);

  const tooLong = await fetchGoogleTtsAudio('ก'.repeat(MAX_TTS_TEXT_LENGTH + 1), 'th');
  assert.equal(tooLong.ok, false);
  assert.equal(tooLong.status, 400);
});

test('fetchGoogleTtsAudio caches audio bytes across repeated requests', async () => {
  clearTtsCache();
  let calls = 0;
  const fakeFetch = async () => {
    calls += 1;
    return makeAudioResponse(Buffer.from('fake-mp3-bytes'));
  };

  const first = await fetchGoogleTtsAudio('สวัสดีครับ', 'th', { fetchImpl: fakeFetch });
  assert.equal(first.ok, true);
  assert.equal(first.cached, false);
  assert.equal(first.contentType, 'audio/mpeg');
  assert.equal(calls, 1);

  const second = await fetchGoogleTtsAudio('สวัสดีครับ', 'th', { fetchImpl: fakeFetch });
  assert.equal(second.ok, true);
  assert.equal(second.cached, true);
  assert.deepEqual(second.buffer, first.buffer);
  assert.equal(calls, 1);
});

test('fetchGoogleTtsAudio rejects upstream errors, non-audio responses, and oversized audio', async () => {
  clearTtsCache();

  const errRes = await fetchGoogleTtsAudio('ทดสอบ 1', 'th', {
    fetchImpl: async () => makeAudioResponse(Buffer.alloc(0), 'audio/mpeg', 503),
  });
  assert.equal(errRes.ok, false);
  assert.equal(errRes.status, 502);

  const htmlRes = await fetchGoogleTtsAudio('ทดสอบ 2', 'th', {
    fetchImpl: async () => makeAudioResponse(Buffer.from('<html></html>'), 'text/html', 200),
  });
  assert.equal(htmlRes.ok, false);
  assert.equal(htmlRes.status, 502);

  const bigRes = await fetchGoogleTtsAudio('ทดสอบ 3', 'th', {
    fetchImpl: async () => makeAudioResponse(Buffer.alloc(MAX_TTS_AUDIO_BYTES + 1), 'audio/mpeg', 200),
  });
  assert.equal(bigRes.ok, false);
  assert.equal(bigRes.status, 502);

  const netErr = await fetchGoogleTtsAudio('ทดสอบ 4', 'th', {
    fetchImpl: async () => {
      throw new Error('offline');
    },
  });
  assert.equal(netErr.ok, false);
  assert.equal(netErr.status, 502);
});

test('parseMacOsSayVoices filters Thai voices, classifies quality, deduplicates, and sorts highest first', () => {
  const sampleStdout = [
    'Alex                en_US    # Most people recognize me by my voice.',
    'Kanya               th_TH    # สวัสดี! ฉันชื่อกันยา',
    'Kanya (Enhanced)    th_TH    # สวัสดี! ฉันชื่อกันยา',
    'Narisa (Enhanced)   th_TH    # สวัสดี! ฉันชื่อนาริสา',
    'Narisa (Enhanced)   th_TH    # duplicate line',
    'Kanya (Premium)     th_TH    # สวัสดี! ฉันชื่อกันยา',
    'Samantha            en_US    # Hello, my name is Samantha.',
  ].join('\n');

  const parsed = parseMacOsSayVoices(sampleStdout);
  assert.equal(parsed.length, 4);
  assert.deepEqual(
    parsed.map((v) => v.name),
    ['Kanya (Premium)', 'Kanya (Enhanced)', 'Narisa (Enhanced)', 'Kanya']
  );
  assert.equal(parsed[0].voiceURI, `${MACOS_TTS_VOICE_PREFIX}Kanya (Premium)`);
  assert.equal(parsed[0].quality, 'premium');
  assert.equal(parsed[0].baseName, 'Kanya');
  assert.equal(parsed[1].quality, 'enhanced');
  assert.equal(parsed[2].baseName, 'Narisa');
  assert.equal(parsed[3].quality, 'compact');
  assert.equal(parsed[3].lang, 'th-TH');
  assert.equal(parsed[3].localService, true);
  assert.equal(parsed[3].source, 'macos');
});

test('listMacOsThaiVoices returns [] immediately on Windows/Linux and handles darwin errors safely', async () => {
  let calls = 0;
  const fakeExec = async () => {
    calls += 1;
    return {
      stdout: 'Kanya (Enhanced)    th_TH    # สวัสดี\nKanya               th_TH    # สวัสดี\n',
    };
  };

  assert.deepEqual(await listMacOsThaiVoices({ platform: 'win32', execFileImpl: fakeExec }), []);
  assert.deepEqual(await listMacOsThaiVoices({ platform: 'linux', execFileImpl: fakeExec }), []);
  assert.equal(calls, 0);

  const macVoices = await listMacOsThaiVoices({ platform: 'darwin', execFileImpl: fakeExec });
  assert.equal(calls, 1);
  assert.equal(macVoices.length, 2);
  assert.equal(macVoices[0].name, 'Kanya (Enhanced)');

  const errVoices = await listMacOsThaiVoices({
    platform: 'darwin',
    execFileImpl: async () => {
      throw new Error('say failed');
    },
  });
  assert.deepEqual(errVoices, []);
});

test('synthesizeMacOsTtsAudio enforces platform/allowlist, writes via stdin, caches audio, and cleans temp files', async () => {
  clearTtsCache();
  const sampleVoices = [
    {
      voiceURI: 'macos:Narisa (Enhanced)',
      name: 'Narisa (Enhanced)',
      baseName: 'Narisa',
      quality: 'enhanced',
      lang: 'th-TH',
      localService: true,
      source: 'macos',
    },
  ];
  const fakeList = async () => sampleVoices;

  // Non-darwin rejected immediately
  const winRes = await synthesizeMacOsTtsAudio('สวัสดี', 'macos:Narisa (Enhanced)', {
    platform: 'win32',
    listVoicesImpl: fakeList,
  });
  assert.equal(winRes.ok, false);
  assert.equal(winRes.status, 400);

  // Unknown voice & flag-like injection rejected without spawning
  let spawns = 0;
  const neverSpawn = () => {
    spawns += 1;
    throw new Error('should not spawn');
  };
  const badVoice = await synthesizeMacOsTtsAudio('สวัสดี', 'macos:-v evil', {
    platform: 'darwin',
    listVoicesImpl: fakeList,
    spawnImpl: neverSpawn,
  });
  assert.equal(badVoice.ok, false);
  assert.equal(badVoice.status, 400);
  assert.equal(spawns, 0);

  // Successful synthesis with leading dash text via stdin + cache hit + temp file cleanup
  let writtenStdin = '';
  let capturedTmpFile = '';
  const mockSpawn = (bin, args) => {
    spawns += 1;
    assert.equal(bin, '/usr/bin/say');
    assert.equal(args.includes('-f'), true);
    assert.equal(args.includes('-'), true);
    const outIdx = args.indexOf('-o');
    capturedTmpFile = args[outIdx + 1];

    const child = new EventEmitter();
    child.stdin = {
      on: () => {},
      end: (chunk) => {
        writtenStdin = String(chunk);
        fs.writeFileSync(capturedTmpFile, Buffer.from('fake-aac-m4a'));
        queueMicrotask(() => child.emit('close', 0));
      },
    };
    child.kill = () => {};
    return child;
  };

  const first = await synthesizeMacOsTtsAudio('-10 ทดสอบเสียงจาก stdin', 'macos:Narisa (Enhanced)', {
    platform: 'darwin',
    listVoicesImpl: fakeList,
    spawnImpl: mockSpawn,
  });
  assert.equal(first.ok, true);
  assert.equal(first.cached, false);
  assert.equal(first.contentType, 'audio/mp4');
  assert.equal(writtenStdin, '-10 ทดสอบเสียงจาก stdin');
  assert.equal(fs.existsSync(capturedTmpFile), false);
  assert.equal(spawns, 1);

  // Second identical request hits RAM cache without spawning
  const second = await synthesizeMacOsTtsAudio('-10 ทดสอบเสียงจาก stdin', 'macos:Narisa (Enhanced)', {
    platform: 'darwin',
    listVoicesImpl: fakeList,
    spawnImpl: mockSpawn,
  });
  assert.equal(second.ok, true);
  assert.equal(second.cached, true);
  assert.deepEqual(second.buffer, first.buffer);
  assert.equal(spawns, 1);

  // Failed synthesis still cleans up temp file
  let failTmpFile = '';
  const failSpawn = (bin, args) => {
    const outIdx = args.indexOf('-o');
    failTmpFile = args[outIdx + 1];
    const child = new EventEmitter();
    child.stdin = {
      on: () => {},
      end: () => {
        fs.writeFileSync(failTmpFile, Buffer.from('partial'));
        queueMicrotask(() => child.emit('close', 1));
      },
    };
    child.kill = () => {};
    return child;
  };
  const failed = await synthesizeMacOsTtsAudio('ข้อความที่ล้มเหลว', 'macos:Narisa (Enhanced)', {
    platform: 'darwin',
    listVoicesImpl: fakeList,
    spawnImpl: failSpawn,
  });
  assert.equal(failed.ok, false);
  assert.equal(failed.status, 502);
  assert.equal(fs.existsSync(failTmpFile), false);
});
