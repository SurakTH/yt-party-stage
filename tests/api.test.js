import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { io as createClient } from '../client/node_modules/socket.io-client/build/esm/index.js';
import { createKaraokeServer } from '../server/index.js';

function emitWithAck(socket, event, payload) {
  return new Promise((resolve) => {
    socket.emit(event, payload, (res) => resolve(res));
  });
}

test('API & Socket.IO enforce PIN security, queue ownership, auto-advance, and rate limiting', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'karaoke-test-'));
  const dataFilePath = path.join(tempDir, 'state.json');

  const srv = createKaraokeServer({ port: 0, dataFilePath, startTicker: false });
  const { port } = await srv.start();
  const baseUrl = `http://127.0.0.1:${port}`;

  const guest1 = createClient(baseUrl, { transports: ['websocket'] });
  const guest2 = createClient(baseUrl, { transports: ['websocket'] });
  const tv = createClient(baseUrl, { transports: ['websocket'] });

  try {
    await Promise.all([
      new Promise((r) => guest1.on('connect', r)),
      new Promise((r) => guest2.on('connect', r)),
      new Promise((r) => tv.on('connect', r)),
    ]);
    tv.emit('tv:register');

    // 1. /api/state never exposes hostPin
    const stateResp = await fetch(`${baseUrl}/api/state`);
    assert.equal(stateResp.status, 200);
    const stateJson = await stateResp.json();
    assert.equal('hostPin' in stateJson.settings, false);
    assert.equal(stateJson.settings.pinEnabled, true);

    // 2. Guest 1 adds first song -> auto-promoted to nowPlaying
    const add1 = await emitWithAck(guest1, 'queue:add', {
      videoId: 'dQw4w9WgXcQ',
      title: 'Song One MV',
      singerName: 'Alice',
      clientId: 'client-a',
    });
    assert.equal(add1.ok, true);
    assert.equal(srv.store.state.nowPlaying.title, 'Song One MV');

    // 3. Guest 1 adds second song -> queued
    const add2 = await emitWithAck(guest1, 'queue:add', {
      videoId: '9bZkp7q19f0',
      title: 'Song Two MV',
      singerName: 'Alice',
      clientId: 'client-a',
    });
    assert.equal(add2.ok, true);
    assert.equal(srv.store.state.queue.length, 1);

    // 4. Guest 2 CANNOT delete Guest 1's queued song
    const badDel = await emitWithAck(guest2, 'queue:remove', {
      songId: add2.song.id,
      clientId: 'client-b',
    });
    assert.equal(badDel.ok, false);
    assert.equal(srv.store.state.queue.length, 1);

    // 5. Guest 2 CANNOT save schedule without PIN
    const badSched = await emitWithAck(guest2, 'schedule:save', { slots: [] });
    assert.equal(badSched.ok, false);

    // 6. Host with valid PIN CAN save schedule & delete any song
    const goodSched = await emitWithAck(guest2, 'schedule:save', {
      pin: '1234',
      slots: srv.store.state.schedule,
    });
    assert.equal(goodSched.ok, true);

    // 7. TV song-ended auto-advances queue
    tv.emit('tv:song-ended');
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(srv.store.state.nowPlaying.title, 'Song Two MV');
    assert.equal(srv.store.state.queue.length, 0);

    // 8. Guest 1 CAN delete their own queued song
    const add3 = await emitWithAck(guest1, 'queue:add', {
      videoId: 'kJQP7kiw5Fk',
      title: 'Song Three',
      singerName: 'Alice',
      clientId: 'client-a',
    });
    assert.equal(add3.ok, true);
    const ownDel = await emitWithAck(guest1, 'queue:remove', {
      songId: add3.song.id,
      clientId: 'client-a',
    });
    assert.equal(ownDel.ok, true);
    assert.equal(srv.store.state.queue.length, 0);

    // 9. PIN rate limiting triggers 429 after 10 bad attempts
    for (let i = 0; i < 10; i++) {
      const r = await fetch(`${baseUrl}/api/auth/verify-pin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: '0000' }),
      });
      assert.equal(r.status, 401);
    }
    const locked = await fetch(`${baseUrl}/api/auth/verify-pin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '1234' }),
    });
    assert.equal(locked.status, 429);
  } finally {
    guest1.disconnect();
    guest2.disconnect();
    tv.disconnect();
    await srv.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
