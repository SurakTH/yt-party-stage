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

test('Audit fixes: invalid queueKey rejected, schedule:save transitions immediately, and karaoke->karaoke finish_song waits', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'karaoke-audit-'));
  const dataFilePath = path.join(tempDir, 'state.json');

  const srv = createKaraokeServer({
    port: 0,
    dataFilePath,
    startTicker: false,
    trustLocalhost: true,
  });
  const { port } = await srv.start();
  const baseUrl = `http://127.0.0.1:${port}`;
  const tv = createClient(baseUrl, { transports: ['websocket'] });

  try {
    await new Promise((r) => tv.on('connect', r));
    tv.emit('tv:register');
    await new Promise((r) => setTimeout(r, 50));

    // 1. Reject invalid queueKey on all queue mutation events
    const badReorder = await emitWithAck(tv, 'queue:reorder', {
      fromIndex: 0,
      toIndex: 1,
      queueKey: 'nonexistent-slot',
    });
    assert.equal(badReorder.ok, false);

    const badPlayNext = await emitWithAck(tv, 'queue:play-next', {
      songId: 'x',
      queueKey: 'nonexistent-slot',
    });
    assert.equal(badPlayNext.ok, false);

    const badMoveBottom = await emitWithAck(tv, 'queue:move-bottom', {
      songId: 'x',
      queueKey: 'nonexistent-slot',
    });
    assert.equal(badMoveBottom.ok, false);

    const badClear = await emitWithAck(tv, 'queue:clear', {
      queueKey: 'nonexistent-slot',
    });
    assert.equal(badClear.ok, false);

    // 2. schedule:save filters out equal startTime/endTime and activates matching slot immediately
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const hhmm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const start1 = new Date(now.getTime() - 10 * 60000);
    const end1 = new Date(now.getTime() + 10 * 60000);
    const start2 = new Date(end1.getTime());
    const end2 = new Date(end1.getTime() + 20 * 60000);

    await emitWithAck(tv, 'schedule:toggle-enabled', { enabled: true });
    const saveRes = await emitWithAck(tv, 'schedule:save', {
      slots: [
        {
          id: 'slot-zero',
          title: 'Invalid Zero',
          startTime: '12:00',
          endTime: '12:00',
          mode: 'karaoke',
          enabled: true,
        },
        {
          id: 'slot-k1',
          title: 'Karaoke Round 1',
          startTime: hhmm(start1),
          endTime: hhmm(end1),
          mode: 'karaoke',
          transitionMode: 'finish_song',
          enabled: true,
        },
        {
          id: 'slot-k2',
          title: 'Karaoke Round 2',
          startTime: hhmm(start2),
          endTime: hhmm(end2),
          mode: 'karaoke',
          transitionMode: 'hard_cut',
          enabled: true,
        },
      ],
    });
    assert.equal(saveRes.ok, true);
    assert.equal(saveRes.schedule.length, 2);

    // Add song to slot-k1 (nowPlaying) and slot-k2 (pre-queued)
    await emitWithAck(tv, 'queue:add', {
      videoId: 'dQw4w9WgXcQ',
      title: 'Round 1 Song',
      queueKey: 'slot-k1',
    });
    await emitWithAck(tv, 'queue:add', {
      videoId: 'kJQP7kiw5Fk',
      title: 'Round 2 Song',
      queueKey: 'slot-k2',
    });
    assert.equal(srv.store.state.nowPlaying.title, 'Round 1 Song');

    // 3. Advance time into slot-k2: finish_song on karaoke->karaoke must wait!
    const evalWaiting = srv.runSchedulerTick(new Date(start2.getTime() + 5000));
    assert.equal(evalWaiting.waitingForSongEnd, true);
    assert.equal(evalWaiting.activeSlot.id, 'slot-k1');
    assert.equal(evalWaiting.nextTransitionTitle, 'Karaoke Round 2');
    assert.equal(srv.store.state.nowPlaying.title, 'Round 1 Song');

    // Subsequent tick while waiting preserves finishing slot & nextTransitionTitle
    const evalWaiting2 = srv.runSchedulerTick(new Date(start2.getTime() + 6000));
    assert.equal(evalWaiting2.waitingForSongEnd, true);
    assert.equal(evalWaiting2.activeSlot.id, 'slot-k1');
    assert.equal(evalWaiting2.nextTransitionTitle, 'Karaoke Round 2');

    // Mock clock or check tv:song-ended behavior: when tv:song-ended fires, waitingForSongEnd clears
    tv.emit('tv:song-ended', { videoId: 'dQw4w9WgXcQ' });
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(srv.store.state.scheduleRuntime.waitingForSongEnd, false);
  } finally {
    tv.disconnect();
    await srv.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('Seek controls (Host-only, zero playbackNonce bump), tv:progress broadcast, schedule auto-sort, and extend override guard', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'karaoke-seek-'));
  const dataFilePath = path.join(tempDir, 'state.json');

  const srv = createKaraokeServer({
    port: 0,
    dataFilePath,
    startTicker: false,
    trustLocalhost: false,
  });
  const { port } = await srv.start();
  const baseUrl = `http://127.0.0.1:${port}`;
  const tv = createClient(baseUrl, { transports: ['websocket'] });
  const guest = createClient(baseUrl, { transports: ['websocket'] });

  try {
    await Promise.all([
      new Promise((r) => tv.on('connect', r)),
      new Promise((r) => guest.on('connect', r)),
    ]);
    tv.emit('tv:register');
    await new Promise((r) => setTimeout(r, 50));

    // Add a song so nowPlaying is active
    await emitWithAck(guest, 'queue:add', {
      videoId: 'dQw4w9WgXcQ',
      title: 'Long Party Mix',
      singerName: 'DJ',
      clientId: 'guest-1',
    });
    const initialNonce = srv.store.state.playerState.playbackNonce;

    // 1. Guest without PIN CANNOT seek
    const guestSeek = await emitWithAck(guest, 'player:command', {
      command: 'seek-relative',
      value: 10,
    });
    assert.equal(guestSeek.ok, false);

    // 2. Host WITH PIN CAN seek-relative and seek-to without bumping playbackNonce
    const seekEvents = [];
    tv.on('player:seek', (ev) => seekEvents.push(ev));

    const hostSeekRel = await emitWithAck(guest, 'player:command', {
      pin: '1234',
      command: 'seek-relative',
      value: -10,
    });
    assert.equal(hostSeekRel.ok, true);

    const hostSeekTo = await emitWithAck(guest, 'player:command', {
      pin: '1234',
      command: 'seek-to',
      value: 90,
    });
    assert.equal(hostSeekTo.ok, true);

    await new Promise((r) => setTimeout(r, 60));
    assert.equal(seekEvents.length, 2);
    assert.deepEqual(
      { type: seekEvents[0].type, value: seekEvents[0].value, videoId: seekEvents[0].videoId },
      { type: 'relative', value: -10, videoId: 'dQw4w9WgXcQ' }
    );
    assert.deepEqual(
      { type: seekEvents[1].type, value: seekEvents[1].value, videoId: seekEvents[1].videoId },
      { type: 'absolute', value: 90, videoId: 'dQw4w9WgXcQ' }
    );
    assert.equal(srv.store.state.playerState.playbackNonce, initialNonce);

    // 3. tv:progress from TV broadcasts player:progress to mobile guest (non-TV ignored)
    const progressEvents = [];
    guest.on('player:progress', (p) => progressEvents.push(p));
    guest.emit('tv:progress', { videoId: 'dQw4w9WgXcQ', currentTime: 999, duration: 1000 });
    tv.emit('tv:progress', { videoId: 'dQw4w9WgXcQ', currentTime: 92, duration: 3600 });
    await new Promise((r) => setTimeout(r, 60));
    assert.equal(progressEvents.length, 1);
    assert.deepEqual(progressEvents[0], {
      videoId: 'dQw4w9WgXcQ',
      currentTime: 92,
      duration: 3600,
      isLiveStream: false,
    });

    // 4. schedule:save auto-sorts overnight slots chronologically
    const saveRes = await emitWithAck(guest, 'schedule:save', {
      pin: '1234',
      slots: [
        { id: 'late', title: 'Late', startTime: '00:15', endTime: '01:00', mode: 'karaoke' },
        { id: 'early', title: 'Early', startTime: '20:00', endTime: '22:00', mode: 'karaoke' },
        { id: 'mid', title: 'Mid', startTime: '22:00', endTime: '00:15', mode: 'karaoke' },
      ],
    });
    assert.equal(saveRes.ok, true);
    assert.deepEqual(
      saveRes.schedule.map((s) => s.id),
      ['early', 'mid', 'late']
    );

    // 5. schedule:extend is blocked during manual override
    await emitWithAck(guest, 'schedule:toggle-enabled', { pin: '1234', enabled: true });
    await emitWithAck(guest, 'schedule:override', {
      pin: '1234',
      mode: 'manual_slot',
      slotId: 'mid',
    });
    const extBlocked = await emitWithAck(guest, 'schedule:extend', { pin: '1234', minutes: 5 });
    assert.equal(extBlocked.ok, false);

    // 6. youtube_live mode: linked video allows play/pause/replay/seek, while true LIVE blocks seek & allows seek-live
    await emitWithAck(guest, 'schedule:save', {
      pin: '1234',
      slots: [
        {
          id: 'live-slot',
          title: 'Fireworks Live / Video',
          startTime: '00:00',
          endTime: '23:59',
          mode: 'youtube_live',
          youtubeUrl: 'https://www.youtube.com/watch?v=kJQP7kiw5Fk',
          enabled: true,
        },
      ],
    });
    await emitWithAck(guest, 'schedule:override', {
      pin: '1234',
      mode: 'manual_slot',
      slotId: 'live-slot',
    });
    assert.equal(srv.store.state.playerState.isPlaying, true);

    await emitWithAck(guest, 'player:command', { pin: '1234', command: 'pause' });
    assert.equal(srv.store.state.playerState.isPlaying, false);
    await emitWithAck(guest, 'player:command', { pin: '1234', command: 'play' });
    assert.equal(srv.store.state.playerState.isPlaying, true);

    // Linked video (isLiveStream: false) allows seek-relative
    tv.emit('tv:progress', {
      videoId: 'kJQP7kiw5Fk',
      currentTime: 30,
      duration: 280,
      isLiveStream: false,
    });
    await new Promise((r) => setTimeout(r, 40));
    const linkedSeek = await emitWithAck(guest, 'player:command', {
      pin: '1234',
      command: 'seek-relative',
      value: 10,
    });
    assert.equal(linkedSeek.ok, true);

    // True LIVE stream (isLiveStream: true) blocks seek-relative/seek-to and allows seek-live
    tv.emit('tv:progress', {
      videoId: 'kJQP7kiw5Fk',
      currentTime: 120,
      duration: 0,
      isLiveStream: true,
    });
    await new Promise((r) => setTimeout(r, 40));
    const liveSeekBlocked = await emitWithAck(guest, 'player:command', {
      pin: '1234',
      command: 'seek-relative',
      value: -10,
    });
    assert.equal(liveSeekBlocked.ok, false);

    const liveJumpOk = await emitWithAck(guest, 'player:command', {
      pin: '1234',
      command: 'seek-live',
    });
    assert.equal(liveJumpOk.ok, true);
  } finally {
    tv.disconnect();
    guest.disconnect();
    await srv.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('Party v2 features: tv:announce (Host-only), party:react (toggles + cooldown), history[], and theme sync', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'karaoke-v2-'));
  const dataFilePath = path.join(tempDir, 'state.json');

  const srv = createKaraokeServer({
    port: 0,
    dataFilePath,
    startTicker: false,
    trustLocalhost: false,
  });
  const { port } = await srv.start();
  const baseUrl = `http://127.0.0.1:${port}`;
  const tv = createClient(baseUrl, { transports: ['websocket'] });
  const guest = createClient(baseUrl, { transports: ['websocket'] });

  try {
    await Promise.all([
      new Promise((r) => tv.on('connect', r)),
      new Promise((r) => guest.on('connect', r)),
    ]);
    tv.emit('tv:register');
    await new Promise((r) => setTimeout(r, 40));

    // 1. history[] records played songs automatically, and Host can clear it
    await emitWithAck(guest, 'queue:add', {
      videoId: 'dQw4w9WgXcQ',
      title: 'History Song 1',
      singerName: 'พีท',
      clientId: 'g1',
    });
    assert.equal(srv.store.state.history.length, 1);
    assert.equal(srv.store.state.history[0].title, 'History Song 1');

    const badClearHist = await emitWithAck(guest, 'history:clear', {});
    assert.equal(badClearHist.ok, false);
    const okClearHist = await emitWithAck(guest, 'history:clear', { pin: '1234' });
    assert.equal(okClearHist.ok, true);
    assert.equal(srv.store.state.history.length, 0);

    // 2. tv:announce is Host-only and emits event:announce to TV
    const badAnnounce = await emitWithAck(guest, 'tv:announce', { message: 'Hi!' });
    assert.equal(badAnnounce.ok, false);

    const announcements = [];
    tv.on('event:announce', (ev) => announcements.push(ev));
    const okAnnounce = await emitWithAck(guest, 'tv:announce', {
      pin: '1234',
      message: 'หมูกระทะสุกแล้ว!',
    });
    assert.equal(okAnnounce.ok, true);
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(announcements.length, 1);
    assert.equal(announcements[0].message, 'หมูกระทะสุกแล้ว!');

    // 3. party:react respects cooldown toggle and reactionsEnabled/soundboardEnabled toggles
    const reactions = [];
    tv.on('event:reaction', (ev) => reactions.push(ev));

    const r1 = await emitWithAck(guest, 'party:react', {
      emoji: '🔥',
      senderName: 'พีท',
      clientId: 'g1',
    });
    assert.equal(r1.ok, true);

    // Rapid second reaction within 3s is blocked while reactionCooldownEnabled is true
    const r2Blocked = await emitWithAck(guest, 'party:react', {
      emoji: '👏',
      senderName: 'พีท',
      clientId: 'g1',
    });
    assert.equal(r2Blocked.ok, false);

    // Turn OFF cooldown -> rapid reaction succeeds immediately!
    await emitWithAck(guest, 'settings:update', {
      pin: '1234',
      party: { reactionCooldownEnabled: false },
    });
    const r3Ok = await emitWithAck(guest, 'party:react', {
      sfx: 'applause',
      senderName: 'พีท',
      clientId: 'g1',
    });
    assert.equal(r3Ok.ok, true);
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(reactions.length, 2);

    // Disable reactions -> emoji rejected
    await emitWithAck(guest, 'settings:update', {
      pin: '1234',
      party: { reactionsEnabled: false },
    });
    const r4Blocked = await emitWithAck(guest, 'party:react', {
      emoji: '❤️',
      clientId: 'g1',
    });
    assert.equal(r4Blocked.ok, false);

    // 4. theme validation
    await emitWithAck(guest, 'settings:update', { pin: '1234', theme: 'neon' });
    assert.equal(srv.store.state.settings.theme, 'neon');
    await emitWithAck(guest, 'settings:update', { pin: '1234', theme: 'invalid-theme' });
    assert.equal(srv.store.state.settings.theme, 'neon');
  } finally {
    tv.disconnect();
    guest.disconnect();
    await srv.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('Party v3 features: queue:add-batch (playlist safety), Auto-DJ + immediate guest interrupt, Spin Wheel, Wrapped, and Photo Polaroid', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'karaoke-v3-'));
  const dataFilePath = path.join(tempDir, 'state.json');

  const srv = createKaraokeServer({
    port: 0,
    dataFilePath,
    startTicker: false,
    trustLocalhost: false,
  });
  const { port } = await srv.start();
  const baseUrl = `http://127.0.0.1:${port}`;
  const tv = createClient(baseUrl, { transports: ['websocket'] });
  const guest = createClient(baseUrl, { transports: ['websocket'] });

  try {
    await Promise.all([
      new Promise((r) => tv.on('connect', r)),
      new Promise((r) => guest.on('connect', r)),
    ]);
    tv.emit('tv:register');
    await new Promise((r) => setTimeout(r, 40));

    // 1. Add initial real song -> nowPlaying
    await emitWithAck(guest, 'queue:add', {
      videoId: 'dQw4w9WgXcQ',
      title: 'Initial Real Song',
      singerName: 'พีท',
      clientId: 'g1',
    });
    assert.equal(srv.store.state.nowPlaying.title, 'Initial Real Song');

    // 2. queue:add-batch MUST NOT interrupt existing real nowPlaying, deduplicates, caps at 25, and rejects invalid queueKey
    const badBatch = await emitWithAck(guest, 'queue:add-batch', {
      queueKey: 'nonexistent-slot',
      videos: [{ videoId: 'kJQP7kiw5Fk', title: 'S1' }],
    });
    assert.equal(badBatch.ok, false);

    const manyVideos = Array.from({ length: 30 }, (_, i) => ({
      videoId: `vid_${String(i).padStart(7, '0')}`,
      title: `Playlist Track ${i + 1}`,
    }));
    manyVideos.push({ videoId: 'vid_0000000', title: 'Duplicate Track' });

    const okBatch = await emitWithAck(guest, 'queue:add-batch', {
      queueKey: 'freeplay',
      shuffle: true,
      videos: manyVideos,
      singerName: 'มิ้นท์',
      clientId: 'g2',
    });
    assert.equal(okBatch.ok, true);
    assert.equal(okBatch.addedCount, 25);
    assert.equal(srv.store.state.queues.freeplay.length, 25);
    assert.equal(srv.store.state.nowPlaying.title, 'Initial Real Song');

    // 3. Auto-DJ: clear queue, enable Auto-DJ, end current song -> Auto-DJ plays from history without duplicating history[]
    await emitWithAck(guest, 'queue:clear', { pin: '1234', queueKey: 'freeplay' });
    await emitWithAck(guest, 'settings:update', {
      pin: '1234',
      party: { autoDjEnabled: true },
    });
    const histCountBefore = srv.store.state.history.length;
    tv.emit('tv:song-ended', { videoId: 'dQw4w9WgXcQ' });
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(srv.store.state.nowPlaying.isAutoDj, true);
    assert.equal(srv.store.state.history.length, histCountBefore);

    // When guest requests a real song while Auto-DJ is playing, it immediately interrupts Auto-DJ!
    await emitWithAck(guest, 'queue:add', {
      videoId: '9bZkp7q19f0',
      title: 'Guest Priority Song',
      singerName: 'บีม',
      clientId: 'g3',
    });
    assert.equal(srv.store.state.nowPlaying.title, 'Guest Priority Song');
    assert.equal(Boolean(srv.store.state.nowPlaying.isAutoDj), false);

    // 4. Spin Wheel & Wrapped (Host-only)
    const badSpin = await emitWithAck(guest, 'tv:spin-wheel', { items: ['A', 'B'] });
    assert.equal(badSpin.ok, false);

    const spinEvents = [];
    const closeSpinEvents = [];
    tv.on('event:spin-wheel', (ev) => spinEvents.push(ev));
    tv.on('event:close-spin-wheel', (ev) => closeSpinEvents.push(ev));
    const okSpin = await emitWithAck(guest, 'tv:spin-wheel', {
      pin: '1234',
      title: 'ใครร้องต่อ?',
      items: ['พีท', 'มิ้นท์', 'บีม'],
      autoCloseSeconds: 5,
    });
    assert.equal(okSpin.ok, true);
    assert.equal(okSpin.autoCloseSeconds, 5);
    assert.ok(['พีท', 'มิ้นท์', 'บีม'].includes(okSpin.winner));

    const staySpin = await emitWithAck(guest, 'tv:spin-wheel', {
      pin: '1234',
      title: 'ค้างไว้',
      items: ['A', 'B'],
      autoCloseSeconds: 0,
    });
    assert.equal(staySpin.ok, true);
    assert.equal(staySpin.autoCloseSeconds, 0);

    const badCloseSpin = await emitWithAck(guest, 'tv:close-spin-wheel', {});
    assert.equal(badCloseSpin.ok, false);
    const okCloseSpin = await emitWithAck(guest, 'tv:close-spin-wheel', { pin: '1234' });
    assert.equal(okCloseSpin.ok, true);

    const wrappedEvents = [];
    tv.on('event:show-wrapped', (ev) => wrappedEvents.push(ev));
    const okWrapped = await emitWithAck(guest, 'tv:show-wrapped', { pin: '1234' });
    assert.equal(okWrapped.ok, true);
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(spinEvents.length, 2);
    assert.equal(spinEvents[0].autoCloseSeconds, 5);
    assert.equal(spinEvents[1].autoCloseSeconds, 0);
    assert.equal(closeSpinEvents.length, 1);
    assert.equal(wrappedEvents.length, 1);

    // 5. Party Photo Polaroid (validates base64 image, respects photosEnabled toggle)
    const photoEvents = [];
    tv.on('event:photo', (ev) => photoEvents.push(ev));
    const badPhoto = await emitWithAck(guest, 'party:photo', {
      dataUrl: 'javascript:alert(1)',
      clientId: 'g4',
    });
    assert.equal(badPhoto.ok, false);

    const tinyPng =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const okPhoto = await emitWithAck(guest, 'party:photo', {
      dataUrl: tinyPng,
      caption: 'ชนแก้ว!',
      senderName: 'พีท',
      clientId: 'g4',
    });
    assert.equal(okPhoto.ok, true);
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(photoEvents.length, 1);
    assert.equal(photoEvents[0].caption, 'ชนแก้ว!');

    await emitWithAck(guest, 'settings:update', {
      pin: '1234',
      party: { photosEnabled: false },
    });
    const blockedPhoto = await emitWithAck(guest, 'party:photo', {
      dataUrl: tinyPng,
      clientId: 'g5',
    });
    assert.equal(blockedPhoto.ok, false);
  } finally {
    tv.disconnect();
    guest.disconnect();
    await srv.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('Audit hardening: YouTube rate limiter returns 429, Auto-DJ auto-starts when toggled ON idle, and Auto-DJ never blocks finish_song', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'karaoke-audit-'));
  const dataFilePath = path.join(tempDir, 'state.json');

  const srv = createKaraokeServer({
    port: 0,
    dataFilePath,
    startTicker: false,
    trustLocalhost: false,
    ytRateLimitMax: 2,
    ytRateWindowMs: 60000,
  });
  const { port } = await srv.start();
  const baseUrl = `http://127.0.0.1:${port}`;
  const tv = createClient(baseUrl, { transports: ['websocket'] });
  const guest = createClient(baseUrl, { transports: ['websocket'] });

  try {
    await Promise.all([
      new Promise((r) => tv.on('connect', r)),
      new Promise((r) => guest.on('connect', r)),
    ]);
    tv.emit('tv:register');
    await new Promise((r) => setTimeout(r, 40));

    // 1. Per-IP rate limiter on YouTube endpoints returns 429 after ytRateLimitMax requests
    const r1 = await fetch(`${baseUrl}/api/search`);
    assert.equal(r1.status, 200); // empty q bypasses YouTube lookup
    const r2 = await fetch(`${baseUrl}/api/resolve-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'invalid' }),
    });
    assert.equal(r2.status, 400);
    const r3 = await fetch(`${baseUrl}/api/resolve-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'invalid' }),
    });
    assert.equal(r3.status, 400);
    const r4 = await fetch(`${baseUrl}/api/resolve-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'invalid' }),
    });
    assert.equal(r4.status, 429);

    // 2. Auto-DJ auto-starts immediately when toggled ON while idle with history
    srv.store.state.history = [
      {
        id: 'h1',
        videoId: 'dQw4w9WgXcQ',
        title: 'History Track',
        singerName: 'พีท',
      },
    ];
    srv.store.state.nowPlaying = null;
    await emitWithAck(guest, 'settings:update', {
      pin: '1234',
      party: { autoDjEnabled: true },
    });
    assert.equal(srv.store.state.nowPlaying?.isAutoDj, true);
    assert.equal(srv.store.state.nowPlaying?.videoId, 'dQw4w9WgXcQ');

    // 3. Auto-DJ does NOT block finish_song schedule transition
    await emitWithAck(guest, 'schedule:save', {
      pin: '1234',
      slots: [
        {
          id: 's1',
          title: 'Warmup',
          startTime: '20:00',
          endTime: '22:00',
          mode: 'karaoke',
          transitionMode: 'finish_song',
          enabled: true,
        },
        {
          id: 's2',
          title: 'Countdown',
          startTime: '22:00',
          endTime: '22:15',
          mode: 'custom_screen',
          transitionMode: 'hard_cut',
          enabled: true,
        },
      ],
    });
    await emitWithAck(guest, 'schedule:toggle-enabled', { pin: '1234', enabled: true });

    // Re-seed Auto-DJ playing in slot s1
    srv.runSchedulerTick(new Date('2026-12-31T21:59:58'));
    srv.store.state.nowPlaying = {
      id: 'adj1',
      videoId: 'dQw4w9WgXcQ',
      title: 'Auto-DJ Filler',
      singerName: 'Auto-DJ',
      isAutoDj: true,
    };

    const tickAt22 = srv.runSchedulerTick(new Date('2026-12-31T22:00:01'));
    assert.equal(tickAt22.waitingForSongEnd, false);
    assert.equal(tickAt22.effectiveMode, 'custom_screen');
    assert.equal(tickAt22.activeSlot?.id, 's2');

    // 4. tv:song-ended ignores stale songId even when consecutive songs share the same videoId
    await emitWithAck(guest, 'schedule:toggle-enabled', { pin: '1234', enabled: false });
    await emitWithAck(guest, 'queue:clear', { pin: '1234', queueKey: 'freeplay' });
    srv.store.state.nowPlaying = null;
    await emitWithAck(guest, 'queue:add', {
      videoId: 'dQw4w9WgXcQ',
      title: 'Same Video Round 1',
      singerName: 'พีท',
      clientId: 'g1',
    });
    await emitWithAck(guest, 'queue:add', {
      videoId: 'dQw4w9WgXcQ',
      title: 'Same Video Round 2',
      singerName: 'มิ้นท์',
      clientId: 'g2',
    });
    const firstSongId = srv.store.state.nowPlaying.id;
    assert.equal(srv.store.state.nowPlaying.title, 'Same Video Round 1');

    // Advance to Round 2
    tv.emit('tv:song-ended', { videoId: 'dQw4w9WgXcQ', songId: firstSongId });
    await new Promise((r) => setTimeout(r, 50));
    const secondSongId = srv.store.state.nowPlaying.id;
    assert.equal(srv.store.state.nowPlaying.title, 'Same Video Round 2');

    // Duplicate stale ENDED event with firstSongId MUST NOT skip Round 2
    tv.emit('tv:song-ended', { videoId: 'dQw4w9WgXcQ', songId: firstSongId });
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(srv.store.state.nowPlaying?.id, secondSongId);
    assert.equal(srv.store.state.nowPlaying?.title, 'Same Video Round 2');

    // 5. Saving/updating youtubeUrl in an already-active youtube_live slot sets isPlaying = true & bumps playbackNonce
    await emitWithAck(guest, 'schedule:save', {
      pin: '1234',
      slots: [
        {
          id: 'live-now',
          title: 'Live All Day',
          startTime: '00:00',
          endTime: '23:59',
          mode: 'youtube_live',
          transitionMode: 'hard_cut',
          youtubeUrl: '',
          enabled: true,
        },
      ],
    });
    await emitWithAck(guest, 'schedule:toggle-enabled', { pin: '1234', enabled: true });
    await emitWithAck(guest, 'player:command', { pin: '1234', command: 'pause' });
    assert.equal(srv.store.state.playerState.isPlaying, false);
    const nonceBefore = srv.store.state.playerState.playbackNonce;

    await emitWithAck(guest, 'schedule:save', {
      pin: '1234',
      slots: [
        {
          id: 'live-now',
          title: 'Live All Day',
          startTime: '00:00',
          endTime: '23:59',
          mode: 'youtube_live',
          transitionMode: 'hard_cut',
          youtubeUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
          enabled: true,
        },
      ],
    });
    assert.equal(srv.store.state.playerState.isPlaying, true);
    assert.ok(srv.store.state.playerState.playbackNonce > nonceBefore);

    // 6. Caption (CC) controls are Host-only, never bump playbackNonce, and tv:caption-tracks broadcasts sanitized tracks
    const capNonceBefore = srv.store.state.playerState.playbackNonce;
    const guestCapBlocked = await emitWithAck(guest, 'player:command', {
      command: 'captions',
      value: { enabled: true, lang: 'en' },
    });
    assert.equal(guestCapBlocked.ok, false);

    const hostCapOk = await emitWithAck(guest, 'player:command', {
      pin: '1234',
      command: 'captions',
      value: { enabled: true, lang: 'en' },
    });
    assert.equal(hostCapOk.ok, true);
    assert.equal(srv.store.state.playerState.captionsEnabled, true);
    assert.equal(srv.store.state.playerState.captionLang, 'en');
    assert.equal(srv.store.state.playerState.playbackNonce, capNonceBefore);

    // Invalid lang code is ignored safely
    await emitWithAck(guest, 'player:command', {
      pin: '1234',
      command: 'captions',
      value: { enabled: false, lang: 'invalid<script>' },
    });
    assert.equal(srv.store.state.playerState.captionsEnabled, false);
    assert.equal(srv.store.state.playerState.captionLang, 'en');

    const trackPayloads = [];
    guest.on('player:caption-tracks', (d) => trackPayloads.push(d));
    tv.emit('tv:caption-tracks', {
      videoId: 'dQw4w9WgXcQ',
      tracks: [
        { languageCode: 'th', displayName: 'ไทย' },
        { languageCode: 'en', displayName: 'English' },
        { languageCode: 'bad!code', displayName: 'Bad' },
      ],
    });
    await new Promise((r) => setTimeout(r, 40));
    assert.ok(trackPayloads.length >= 1);
    const lastTracks = trackPayloads[trackPayloads.length - 1];
    assert.equal(lastTracks.videoId, 'dQw4w9WgXcQ');
    assert.equal(lastTracks.tracks.length, 2);
  } finally {
    tv.disconnect();
    guest.disconnect();
    await srv.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('Controller contract: /api/controller/status, KARAOKE_DATA_DIR/DATA_FILE_PATH, and EADDRINUSE rejection', async () => {
  const prevDataDir = process.env.KARAOKE_DATA_DIR;
  const prevDataFile = process.env.DATA_FILE_PATH;

  const tempDir1 = fs.mkdtempSync(path.join(os.tmpdir(), 'karaoke-env-dir-'));
  const tempDir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'karaoke-env-file-'));

  let srv1 = null;
  let srv2 = null;
  let srvConflict = null;
  let client = null;

  try {
    // 1. KARAOKE_DATA_DIR redirects state.json & uploads/
    delete process.env.DATA_FILE_PATH;
    process.env.KARAOKE_DATA_DIR = tempDir1;

    srv1 = createKaraokeServer({ port: 0, startTicker: false, trustLocalhost: true });
    const { port: port1 } = await srv1.start();
    const baseUrl1 = `http://127.0.0.1:${port1}`;

    assert.equal(fs.existsSync(path.join(tempDir1, 'state.json')), true);
    assert.equal(fs.existsSync(path.join(tempDir1, 'uploads')), true);

    // 2. /api/controller/status returns stable schemaVersion 1 contract and reflects live queue
    const pkg = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8')
    );
    const statusBefore = await (await fetch(`${baseUrl1}/api/controller/status`)).json();
    assert.equal(statusBefore.ok, true);
    assert.equal(statusBefore.schemaVersion, 1);
    assert.equal(statusBefore.appVersion, pkg.version);
    assert.equal(statusBefore.port, port1);
    assert.equal(statusBefore.urls.tv, `http://localhost:${port1}/tv`);
    assert.equal(statusBefore.urls.remote, `http://localhost:${port1}/`);
    assert.equal(typeof statusBefore.urls.lan, 'string');
    assert.equal(statusBefore.summary.queueCount, 0);
    assert.equal(statusBefore.summary.nowPlayingTitle, null);

    client = createClient(baseUrl1, { transports: ['websocket'] });
    await new Promise((r) => client.on('connect', r));
    await emitWithAck(client, 'queue:add', {
      videoId: 'dQw4w9WgXcQ',
      title: 'Controller Test Song',
      singerName: 'Tester',
      clientId: 'ctrl-test',
    });
    await emitWithAck(client, 'queue:add', {
      videoId: 'kJQP7kiw5Fk',
      title: 'Queued Song Two',
      singerName: 'Tester',
      clientId: 'ctrl-test',
    });

    const statusAfter = await (await fetch(`${baseUrl1}/api/controller/status`)).json();
    assert.equal(statusAfter.summary.nowPlayingTitle, 'Controller Test Song');
    assert.equal(statusAfter.summary.queueCount, 1);

    // 3. Port conflict rejects cleanly with EADDRINUSE
    srvConflict = createKaraokeServer({
      port: port1,
      dataFilePath: path.join(tempDir2, 'conflict.json'),
      startTicker: false,
    });
    await assert.rejects(() => srvConflict.start(), (err) => err?.code === 'EADDRINUSE');

    // 4. DATA_FILE_PATH takes precedence over KARAOKE_DATA_DIR
    const customStatePath = path.join(tempDir2, 'custom-state.json');
    process.env.DATA_FILE_PATH = customStatePath;
    srv2 = createKaraokeServer({ port: 0, startTicker: false });
    await srv2.start();
    assert.equal(fs.existsSync(customStatePath), true);
  } finally {
    if (client) client.disconnect();
    if (srvConflict) await srvConflict.close().catch(() => {});
    if (srv2) await srv2.close();
    if (srv1) await srv1.close();

    if (prevDataDir === undefined) delete process.env.KARAOKE_DATA_DIR;
    else process.env.KARAOKE_DATA_DIR = prevDataDir;

    if (prevDataFile === undefined) delete process.env.DATA_FILE_PATH;
    else process.env.DATA_FILE_PATH = prevDataFile;

    fs.rmSync(tempDir1, { recursive: true, force: true });
    fs.rmSync(tempDir2, { recursive: true, force: true });
  }
});

test('Siri Voice Studio & Up Next Banner: clamps voice settings, syncs tv:voices, and gates tv:test-voice', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'karaoke-voice-studio-'));
  const dataFilePath = path.join(tempDir, 'state.json');

  const srv = createKaraokeServer({
    port: 0,
    dataFilePath,
    startTicker: false,
    trustLocalhost: false,
  });
  const { port } = await srv.start();
  const baseUrl = `http://127.0.0.1:${port}`;

  const tv = createClient(baseUrl, { transports: ['websocket'] });
  const host = createClient(baseUrl, { transports: ['websocket'] });
  const guest = createClient(baseUrl, { transports: ['websocket'] });

  const onceEvent = (socket, event, predicate = () => true) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Timeout waiting for ${event}`)), 3000);
      const handler = (data) => {
        if (predicate(data)) {
          clearTimeout(timer);
          socket.off(event, handler);
          resolve(data);
        }
      };
      socket.on(event, handler);
    });

  try {
    await Promise.all([
      new Promise((r) => tv.on('connect', r)),
      new Promise((r) => host.on('connect', r)),
      new Promise((r) => guest.on('connect', r)),
    ]);

    const regState = onceEvent(tv, 'state:update', (s) => s?.playerState?.tvConnected === true);
    tv.emit('tv:register');
    await regState;

    // 1. TV reports available voices -> Server broadcasts tv:voices-list
    const voicesListPromise = onceEvent(
      host,
      'tv:voices-list',
      (list) => Array.isArray(list) && list.length === 2
    );
    tv.emit('tv:voices', {
      voices: [
        { voiceURI: 'th-kanya', name: 'Kanya', lang: 'th-TH', localService: true },
        { voiceURI: 'th-kanya', name: 'Kanya Dup', lang: 'th-TH', localService: true },
        { voiceURI: 'th-niwat', name: 'Niwat', lang: 'th-TH', localService: false },
      ],
    });
    const syncedVoices = await voicesListPromise;
    assert.equal(syncedVoices.length, 2);
    assert.equal(syncedVoices[0].voiceURI, 'th-kanya');
    assert.equal(syncedVoices[1].voiceURI, 'th-niwat');

    // 2. Host updates clamped voice settings & upNextBannerEnabled
    const updateRes = await emitWithAck(host, 'settings:update', {
      pin: '1234',
      voice: {
        voiceURI: 'th-niwat',
        rate: 5.0,
        pitch: 0.2,
        volume: 0.85,
        duckVolume: 90,
        chimeEnabled: false,
      },
      party: {
        upNextBannerEnabled: false,
      },
    });
    assert.equal(updateRes.ok, true);

    const stateResp = await fetch(`${baseUrl}/api/state`);
    const st = await stateResp.json();
    assert.equal(st.settings.voice.voiceURI, 'th-niwat');
    assert.equal(st.settings.voice.rate, 1.5);
    assert.equal(st.settings.voice.pitch, 0.6);
    assert.equal(st.settings.voice.volume, 0.85);
    assert.equal(st.settings.voice.duckVolume, 50);
    assert.equal(st.settings.voice.chimeEnabled, false);
    assert.equal(st.settings.party.upNextBannerEnabled, false);

    // 3. Guest cannot trigger tv:test-voice; Host can trigger tv:test-voice
    const guestTestRes = await emitWithAck(guest, 'tv:test-voice', {
      pin: '0000',
      message: 'hack',
    });
    assert.equal(guestTestRes.ok, false);

    const tvVoicePromise = onceEvent(tv, 'event:test-voice');
    const hostTestRes = await emitWithAck(host, 'tv:test-voice', {
      pin: '1234',
      message: 'ทดสอบเสียงบนทีวี',
    });
    assert.equal(hostTestRes.ok, true);
    assert.equal(hostTestRes.tvConnected, true);

    const tvEv = await tvVoicePromise;
    assert.equal(tvEv.message, 'ทดสอบเสียงบนทีวี');
  } finally {
    tv.disconnect();
    host.disconnect();
    guest.disconnect();
    await srv.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('Schedule bug fixes: waitingForSongEnd ticks/skip/pause, extend preservation, manual_slot while disabled, caption reset & custom_screen guard', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'karaoke-sched-fixes-'));
  const dataFilePath = path.join(tempDir, 'state.json');

  const srv = createKaraokeServer({
    port: 0,
    dataFilePath,
    startTicker: false,
    trustLocalhost: true,
  });
  const { port } = await srv.start();
  const baseUrl = `http://127.0.0.1:${port}`;
  const tv = createClient(baseUrl, { transports: ['websocket'] });
  const host = createClient(baseUrl, { transports: ['websocket'] });

  const onceEvent = (socket, event, predicate = () => true, timeoutMs = 2000) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        socket.off(event, handler);
        reject(new Error(`Timeout waiting for ${event}`));
      }, timeoutMs);
      const handler = (data) => {
        if (predicate(data)) {
          clearTimeout(timer);
          socket.off(event, handler);
          resolve(data);
        }
      };
      socket.on(event, handler);
    });

  try {
    await Promise.all([
      new Promise((r) => tv.on('connect', r)),
      new Promise((r) => host.on('connect', r)),
    ]);
    tv.emit('tv:register');
    await new Promise((r) => setTimeout(r, 50));

    // 1. manual_slot preview works while scheduleRuntime.enabled === false, and clear-override returns cleanly
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const hhmm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const start1 = new Date(now.getTime() - 10 * 60000);
    const end1 = new Date(now.getTime() + 10 * 60000);
    const start2 = new Date(end1.getTime());
    const end2 = new Date(end1.getTime() + 20 * 60000);

    await emitWithAck(host, 'schedule:save', {
      slots: [
        {
          id: 'slot-k1',
          title: 'Karaoke 1',
          startTime: hhmm(start1),
          endTime: hhmm(end1),
          mode: 'karaoke',
          transitionMode: 'finish_song',
          enabled: true,
        },
        {
          id: 'slot-c2',
          title: 'Break Screen',
          startTime: hhmm(start2),
          endTime: hhmm(end2),
          mode: 'custom_screen',
          transitionMode: 'hard_cut',
          enabled: true,
        },
      ],
    });

    const previewRes = await emitWithAck(host, 'schedule:override', {
      mode: 'manual_slot',
      slotId: 'slot-c2',
    });
    assert.equal(previewRes.ok, true);
    assert.equal(srv.store.state.scheduleRuntime.enabled, false);
    assert.equal(srv.store.state.scheduleRuntime.overrideMode, 'manual_slot');

    // Play/skip during custom_screen must be rejected without consuming queue
    await emitWithAck(host, 'queue:add', {
      videoId: 'dQw4w9WgXcQ',
      title: 'Queued Song',
      queueKey: 'freeplay',
    });
    const skipDuringScreen = await emitWithAck(host, 'player:command', { command: 'skip' });
    assert.equal(skipDuringScreen.ok, false);
    assert.equal(srv.store.state.queues.freeplay.length, 1);

    await emitWithAck(host, 'schedule:clear-override', {});

    // 2. Deleting a slot targeted by manual_slot cleans up overrideMode so extend works
    await emitWithAck(host, 'schedule:toggle-enabled', { enabled: true });
    await emitWithAck(host, 'schedule:override', {
      mode: 'manual_slot',
      slotId: 'slot-c2',
    });
    await emitWithAck(host, 'schedule:save', {
      slots: [
        {
          id: 'slot-k1',
          title: 'Karaoke 1',
          startTime: hhmm(start1),
          endTime: hhmm(end1),
          mode: 'karaoke',
          transitionMode: 'finish_song',
          enabled: true,
        },
        {
          id: 'slot-k2',
          title: 'Karaoke 2',
          startTime: hhmm(start2),
          endTime: hhmm(end2),
          mode: 'karaoke',
          transitionMode: 'hard_cut',
          enabled: true,
        },
      ],
    });
    assert.equal(srv.store.state.scheduleRuntime.overrideMode, null);

    // 3. Editing a DIFFERENT slot preserves active +5 min extension
    const extRes = await emitWithAck(host, 'schedule:extend', { minutes: 5 });
    assert.equal(extRes.ok, true);
    assert.equal(srv.store.state.scheduleRuntime.extendMinutes, 5);
    await emitWithAck(host, 'schedule:save', {
      slots: [
        {
          id: 'slot-k1',
          title: 'Karaoke 1',
          startTime: hhmm(start1),
          endTime: hhmm(end1),
          mode: 'karaoke',
          transitionMode: 'finish_song',
          enabled: true,
        },
        {
          id: 'slot-c2',
          title: 'Break Screen Updated',
          startTime: hhmm(start2),
          endTime: hhmm(end2),
          mode: 'custom_screen',
          transitionMode: 'hard_cut',
          enabled: true,
        },
      ],
    });
    assert.equal(srv.store.state.scheduleRuntime.extendMinutes, 5);

    // Clear extension for waitingForSongEnd tests
    await emitWithAck(host, 'schedule:toggle-enabled', { enabled: false });
    await emitWithAck(host, 'schedule:toggle-enabled', { enabled: true });

    // 4. waitingForSongEnd tick zeroes remainingSeconds/warningLevel, and skip completes transition immediately
    await emitWithAck(host, 'queue:add', {
      videoId: 'kJQP7kiw5Fk',
      title: 'Playing In K1',
      queueKey: 'slot-k1',
    });
    tv.emit('tv:caption-tracks', {
      videoId: 'kJQP7kiw5Fk',
      tracks: [{ languageCode: 'th', displayName: 'ไทย' }],
    });
    await new Promise((r) => setTimeout(r, 40));

    const waitEval = srv.runSchedulerTick(new Date(end1.getTime() + 65000));
    assert.equal(waitEval.waitingForSongEnd, true);
    assert.equal(waitEval.remainingSeconds, 0);
    assert.equal(waitEval.secondsUntilNext, 0);
    assert.equal(waitEval.warningLevel, null);

    // Align schedule times so wall-clock new Date() inside completeWaitingTransition() is in slot-c2
    const past1 = new Date(Date.now() - 15 * 60000);
    const past2 = new Date(Date.now() - 2 * 60000);
    const future2 = new Date(Date.now() + 15 * 60000);
    srv.store.state.schedule[0].startTime = hhmm(past1);
    srv.store.state.schedule[0].endTime = hhmm(past2);
    srv.store.state.schedule[1].startTime = hhmm(past2);
    srv.store.state.schedule[1].endTime = hhmm(future2);

    const transPromise = onceEvent(tv, 'schedule:transition', (ev) => ev?.mode === 'custom_screen');
    const skipRes = await emitWithAck(host, 'player:command', { command: 'skip' });
    assert.equal(skipRes.ok, true);
    const transEv = await transPromise;
    assert.equal(transEv.slot.id, 'slot-c2');
    assert.equal(srv.store.state.scheduleRuntime.waitingForSongEnd, false);

    // 5. Paused song does NOT block finish_song transition
    await emitWithAck(host, 'schedule:clear-override', {});
    await emitWithAck(host, 'schedule:save', {
      slots: [
        {
          id: 'slot-k1',
          title: 'Karaoke 1',
          startTime: hhmm(start1),
          endTime: hhmm(end1),
          mode: 'karaoke',
          transitionMode: 'finish_song',
          enabled: true,
        },
        {
          id: 'slot-c2',
          title: 'Break Screen',
          startTime: hhmm(start2),
          endTime: hhmm(end2),
          mode: 'custom_screen',
          transitionMode: 'hard_cut',
          enabled: true,
        },
      ],
    });
    await emitWithAck(host, 'player:command', { command: 'pause' });
    const pausedEval = srv.runSchedulerTick(new Date(end1.getTime() + 5000));
    assert.equal(pausedEval.waitingForSongEnd, false);
    assert.equal(pausedEval.effectiveMode, 'custom_screen');

    // 6. queue:add onto empty stage resets caption tracks
    await emitWithAck(host, 'schedule:toggle-enabled', { enabled: false });
    srv.store.state.nowPlaying = null;
    const capResetPromise = onceEvent(
      host,
      'player:caption-tracks',
      (d) => d?.videoId === '3JZ_D3ELwOQ' && Array.isArray(d.tracks) && d.tracks.length === 0
    );
    await emitWithAck(host, 'queue:add', {
      videoId: '3JZ_D3ELwOQ',
      title: 'Fresh Stage Song',
      queueKey: 'freeplay',
    });
    await capResetPromise;

    // 7. Second-pass audit checks:
    // 7a. hold override is rejected when schedule is disabled
    const holdDisabledRes = await emitWithAck(host, 'schedule:override', { mode: 'hold' });
    assert.equal(holdDisabledRes.ok, false);

    // 7b. stale tv:song-ended on empty stage does NOT promote queued songs
    srv.store.state.nowPlaying = null;
    srv.store.state.scheduleRuntime.waitingForSongEnd = false;
    await emitWithAck(host, 'queue:add', {
      videoId: '9bZkp7q19f0',
      title: 'Wait In Queue',
      queueKey: 'slot-k1',
    });
    tv.emit('tv:song-ended', { videoId: 'dQw4w9WgXcQ' });
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(srv.store.state.nowPlaying, null);

    // 7c. manual_slot previewing a karaoke slot while disabled uses that slot's queueKey and promotes its song
    const previewK1 = await emitWithAck(host, 'schedule:override', {
      mode: 'manual_slot',
      slotId: 'slot-k1',
    });
    assert.equal(previewK1.ok, true);
    const stResp = await fetch(`${baseUrl}/api/state`);
    const stJson = await stResp.json();
    assert.equal(stJson.activeQueueKey, 'slot-k1');
    assert.equal(srv.store.state.nowPlaying?.videoId, '9bZkp7q19f0');

    // 7d. Toggling auto-schedule ON clears any prior manual_slot preview
    const enableRes = await emitWithAck(host, 'schedule:toggle-enabled', { enabled: true });
    assert.equal(enableRes.ok, true);
    assert.equal(srv.store.state.scheduleRuntime.overrideMode, null);
    assert.equal(srv.store.state.scheduleRuntime.manualSlotId, null);
  } finally {
    tv.disconnect();
    host.disconnect();
    await srv.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('TTS voices API, isRobotic relay, server:voices-list, and Host-only tts:refresh-voices', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'karaoke-tts-api-'));
  const dataFilePath = path.join(tempDir, 'state.json');

  const srv = createKaraokeServer({
    port: 0,
    dataFilePath,
    startTicker: false,
    trustLocalhost: false,
  });
  const { port } = await srv.start();
  const baseUrl = `http://127.0.0.1:${port}`;

  const guest = createClient(baseUrl, { transports: ['websocket'] });
  const tv = createClient(baseUrl, { transports: ['websocket'] });

  try {
    const serverVoicesPromise = new Promise((resolve) => {
      guest.once('server:voices-list', resolve);
    });
    await Promise.all([
      new Promise((r) => guest.on('connect', r)),
      new Promise((r) => tv.on('connect', r)),
    ]);
    const initialServerVoices = await serverVoicesPromise;
    assert.ok(Array.isArray(initialServerVoices));

    tv.emit('tv:register');

    // GET /api/tts/voices returns ok + platform + voices array
    const voicesResp = await fetch(`${baseUrl}/api/tts/voices`);
    assert.equal(voicesResp.status, 200);
    const voicesJson = await voicesResp.json();
    assert.equal(voicesJson.ok, true);
    assert.equal(voicesJson.platform, process.platform);
    assert.ok(Array.isArray(voicesJson.voices));

    // Unknown macOS voice rejected with 400
    const badMacResp = await fetch(
      `${baseUrl}/api/tts?voice=${encodeURIComponent('macos:NonExistentVoice')}&text=${encodeURIComponent('ทดสอบ')}`
    );
    assert.equal(badMacResp.status, 400);

    // tv:voices preserves isRobotic flag when broadcast via tv:voices-list
    const voicesListPromise = new Promise((resolve) => {
      guest.once('tv:voices-list', resolve);
    });
    tv.emit('tv:voices', {
      voices: [
        {
          voiceURI: 'espeak-ng:th',
          name: 'Thai',
          lang: 'th-TH',
          localService: true,
          isRobotic: true,
        },
        {
          voiceURI: 'com.apple.voice.compact.th-TH.Kanya',
          name: 'Kanya',
          lang: 'th-TH',
          localService: true,
          isRobotic: false,
        },
      ],
    });
    const relayed = await voicesListPromise;
    assert.equal(relayed.length, 2);
    assert.equal(relayed[0].isRobotic, true);
    assert.equal(relayed[1].isRobotic, false);

    // Unauthorized guest cannot trigger tts:refresh-voices
    const unauthRefresh = await emitWithAck(guest, 'tts:refresh-voices', {});
    assert.equal(unauthRefresh.ok, false);

    // Authorized Host triggers tts:refresh-voices -> notifies TV with tv:refresh-voices
    const tvRefreshPromise = new Promise((resolve) => {
      tv.once('tv:refresh-voices', () => resolve(true));
    });
    const authRefresh = await emitWithAck(guest, 'tts:refresh-voices', { pin: '1234' });
    assert.equal(authRefresh.ok, true);
    assert.ok(Array.isArray(authRefresh.serverVoices));
    assert.equal(await tvRefreshPromise, true);
  } finally {
    guest.disconnect();
    tv.disconnect();
    await srv.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
