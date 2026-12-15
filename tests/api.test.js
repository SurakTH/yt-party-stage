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

test('Remote phone enforcement: PIN security, Referrer-Policy, per-activity pre-queueing, and voice settings', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'karaoke-test-'));
  const dataFilePath = path.join(tempDir, 'state.json');

  const srv = createKaraokeServer({
    port: 0,
    dataFilePath,
    startTicker: false,
    trustLocalhost: false,
  });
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

    // 1. /api/state never exposes hostPin, uses strict-origin-when-cross-origin, and starts in free-play mode
    const stateResp = await fetch(`${baseUrl}/api/state`);
    assert.equal(stateResp.status, 200);
    assert.equal(
      stateResp.headers.get('referrer-policy'),
      'strict-origin-when-cross-origin'
    );
    const stateJson = await stateResp.json();
    assert.equal('hostPin' in stateJson.settings, false);
    assert.equal(stateJson.settings.pinEnabled, true);
    assert.equal(stateJson.scheduleRuntime.enabled, false);
    assert.equal(stateJson.activeQueueKey, 'freeplay');

    // 2. Guest 1 adds first song -> auto-promoted to nowPlaying
    const add1 = await emitWithAck(guest1, 'queue:add', {
      videoId: 'dQw4w9WgXcQ',
      title: 'Song One MV',
      singerName: 'Alice',
      clientId: 'client-a',
    });
    assert.equal(add1.ok, true);
    assert.equal(srv.store.state.nowPlaying.title, 'Song One MV');

    // 3. Guest 1 pre-queues a song with optional siriMessage into future activity 'slot-ny-4' WITHOUT interrupting nowPlaying
    const preAdd = await emitWithAck(guest1, 'queue:add', {
      videoId: 'kJQP7kiw5Fk',
      title: 'Afterparty Hit',
      singerName: 'Alice',
      siriMessage: 'สวัสดีปีใหม่ทุกคนจ้า!',
      clientId: 'client-a',
      queueKey: 'slot-ny-4',
    });
    assert.equal(preAdd.ok, true);
    assert.equal(preAdd.song.siriMessage, 'สวัสดีปีใหม่ทุกคนจ้า!');
    assert.equal(preAdd.queueKey, 'slot-ny-4');
    assert.equal(srv.store.state.nowPlaying.title, 'Song One MV');
    assert.equal(srv.store.state.queues['slot-ny-4'].length, 1);
    assert.equal(srv.store.state.queues.freeplay.length, 0);

    // 4. Guest 1 adds two songs to current freeplay queue (one without singerName -> 'ไม่ระบุตัวตน', siriMessage -> '')
    const add2 = await emitWithAck(guest1, 'queue:add', {
      videoId: '9bZkp7q19f0',
      title: 'Song Two MV',
      clientId: 'client-a',
    });
    assert.equal(add2.ok, true);
    assert.equal(add2.song.singerName, 'ไม่ระบุตัวตน');
    assert.equal(add2.song.siriMessage, '');

    const add3 = await emitWithAck(guest1, 'queue:add', {
      videoId: '3JZ_D3ELwOQ',
      title: 'Song Three MV',
      singerName: 'Bob',
      clientId: 'client-a',
    });
    assert.equal(add3.ok, true);
    assert.equal(srv.store.state.queues.freeplay.length, 2);

    // 5. Guest 2 (NO PIN) CAN reorder, play-next, and move-bottom, but CANNOT delete Guest 1's song or use Host commands
    const guestPlayNext = await emitWithAck(guest2, 'queue:play-next', {
      songId: add3.song.id,
      queueKey: 'freeplay',
    });
    assert.equal(guestPlayNext.ok, true);
    assert.equal(srv.store.state.queues.freeplay[0].id, add3.song.id);

    const guestMoveBottom = await emitWithAck(guest2, 'queue:move-bottom', {
      songId: add3.song.id,
      queueKey: 'freeplay',
    });
    assert.equal(guestMoveBottom.ok, true);
    assert.equal(srv.store.state.queues.freeplay[1].id, add3.song.id);

    const guestReorder = await emitWithAck(guest2, 'queue:reorder', {
      fromIndex: 1,
      toIndex: 0,
      queueKey: 'freeplay',
    });
    assert.equal(guestReorder.ok, true);
    assert.equal(srv.store.state.queues.freeplay[0].id, add3.song.id);

    const badHostCmd = await emitWithAck(guest2, 'player:command', { command: 'skip' });
    assert.equal(badHostCmd.ok, false);

    const badDel = await emitWithAck(guest2, 'queue:remove', {
      songId: add2.song.id,
      clientId: 'client-b',
    });
    assert.equal(badDel.ok, false);

    // 6. Host with valid PIN CAN update voice, lobbyBg (rejects unsafe paths), and switch to slot-ny-4
    const voiceRes = await emitWithAck(guest2, 'settings:update', {
      pin: '1234',
      voice: { announceNextSong: true },
      freeplayShowSongPopup: false,
      lobbyFireworks: false,
      lobbyBg: '/assets/ny-countdown-backdrop.jpg',
    });
    assert.equal(voiceRes.ok, true);
    assert.equal(srv.store.state.settings.voice.announceNextSong, true);
    assert.equal(srv.store.state.settings.freeplayShowSongPopup, false);
    assert.equal(srv.store.state.settings.lobbyFireworks, false);
    assert.equal(srv.store.state.settings.lobbyBg, '/assets/ny-countdown-backdrop.jpg');

    await emitWithAck(guest2, 'settings:update', {
      pin: '1234',
      lobbyBg: '../../etc/passwd',
    });
    assert.equal(srv.store.state.settings.lobbyBg, '/assets/ny-countdown-backdrop.jpg');

    const presetRes = await emitWithAck(guest2, 'schedule:load-preset', {
      pin: '1234',
      preset: 'newyear',
    });
    assert.equal(presetRes.ok, true);

    const liveSlot = srv.store.state.schedule.find((s) => s.mode === 'youtube_live');
    assert.equal(liveSlot.showSongPopup, true);

    const updatedSlots = srv.store.state.schedule.map((s) =>
      s.id === liveSlot.id
        ? { ...s, siriMessage: 'เตรียมดูพลุกันเลย!', showSongPopup: false }
        : s
    );
    const saveSchedRes = await emitWithAck(guest2, 'schedule:save', {
      pin: '1234',
      slots: updatedSlots,
    });
    assert.equal(saveSchedRes.ok, true);
    const savedLive = srv.store.state.schedule.find((s) => s.id === liveSlot.id);
    assert.equal(savedLive.siriMessage, 'เตรียมดูพลุกันเลย!');
    assert.equal(savedLive.showSongPopup, false);

    const overrideRes = await emitWithAck(guest2, 'schedule:override', {
      pin: '1234',
      mode: 'manual_slot',
      slotId: 'slot-ny-4',
    });
    assert.equal(overrideRes.ok, true);
    assert.equal(srv.store.state.nowPlaying.title, 'Afterparty Hit');
    assert.equal(srv.store.state.queues['slot-ny-4'].length, 0);

    // 7. PIN rate limiting triggers 429 after 10 bad attempts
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

test('Localhost auto-unlocks Mac Host controls without requiring PIN', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'karaoke-local-'));
  const dataFilePath = path.join(tempDir, 'state.json');

  const srv = createKaraokeServer({
    port: 0,
    dataFilePath,
    startTicker: false,
    trustLocalhost: true,
  });
  const { port } = await srv.start();
  const baseUrl = `http://127.0.0.1:${port}`;
  const localClient = createClient(baseUrl, { transports: ['websocket'] });

  try {
    await new Promise((r) => localClient.on('connect', r));
    const authStatus = await fetch(`${baseUrl}/api/auth/status`).then((r) => r.json());
    assert.equal(authStatus.isLocal, true);

    await emitWithAck(localClient, 'queue:add', {
      videoId: 'dQw4w9WgXcQ',
      title: 'Local Test Song',
      singerName: 'Host',
      clientId: 'mac',
    });

    const cmdRes = await emitWithAck(localClient, 'player:command', { command: 'pause' });
    assert.equal(cmdRes.ok, true);
    assert.equal(srv.store.state.playerState.isPlaying, false);
  } finally {
    localClient.disconnect();
    await srv.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
