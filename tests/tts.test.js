import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_TTS_AUDIO_BYTES,
  MAX_TTS_TEXT_LENGTH,
  clearTtsCache,
  fetchGoogleTtsAudio,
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
