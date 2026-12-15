import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { nanoid } from 'nanoid';
import QRCode from 'qrcode';
import { Server as SocketIOServer } from 'socket.io';
import { buildJoinUrls, detectNetworkAddresses } from './network.js';
import { computeScheduleState, parseTimeToSeconds } from './scheduler.js';
import {
  getCasualPartyPreset,
  getNewYearPreset,
  StateStore,
} from './store.js';
import {
  parseYouTubeId,
  resolveYouTubeVideo,
  searchYouTube,
  YOUTUBE_ID_RE,
} from './youtube.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DEFAULT_DATA_PATH = path.join(ROOT_DIR, 'data', 'state.json');
const CLIENT_DIST_DIR = path.join(ROOT_DIR, 'client', 'dist');

const VALID_MODES = new Set(['karaoke', 'youtube_live', 'custom_screen']);
const VALID_TRANSITIONS = new Set(['hard_cut', 'finish_song']);
const VALID_COUNTDOWN_MODES = new Set(['clock', 'target', 'slot_end']);
const MAX_PIN_FAILURES = 10;
const PIN_WINDOW_MS = 5 * 60 * 1000;
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

function sanitizeText(val, maxLen = 120) {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function timingSafePinEqual(provided, expected) {
  if (typeof provided !== 'string' || typeof expected !== 'string') return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function isLoopbackIp(ip) {
  if (typeof ip !== 'string') return false;
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
}

export function createKaraokeServer(options = {}) {
  const port = Number(options.port ?? process.env.PORT ?? 3456);
  const dataFilePath = options.dataFilePath || DEFAULT_DATA_PATH;
  const startTicker = options.startTicker !== false;
  const trustLocalhost = options.trustLocalhost !== false;

  const store = new StateStore(dataFilePath);
  const app = express();
  const server = http.createServer(app);
  const io = new SocketIOServer(server, {
    cors: { origin: false },
  });

  // Track PIN failures per IP to prevent brute-force
  const pinFailures = new Map();
  let tvSocketIds = new Set();
  let lastScheduleEval = computeScheduleState(
    new Date(),
    store.state.schedule,
    store.state.scheduleRuntime
  );

  function getClientIp(reqOrSocket) {
    return (
      reqOrSocket?.ip ||
      reqOrSocket?.handshake?.address ||
      reqOrSocket?.socket?.remoteAddress ||
      'unknown'
    );
  }

  function isRateLimited(ip) {
    const rec = pinFailures.get(ip);
    if (!rec) return false;
    if (Date.now() - rec.firstAt > PIN_WINDOW_MS) {
      pinFailures.delete(ip);
      return false;
    }
    return rec.count >= MAX_PIN_FAILURES;
  }

  function recordPinFailure(ip) {
    const now = Date.now();
    const rec = pinFailures.get(ip);
    if (!rec || now - rec.firstAt > PIN_WINDOW_MS) {
      pinFailures.set(ip, { count: 1, firstAt: now });
    } else {
      rec.count += 1;
    }
  }

  function clearPinFailures(ip) {
    pinFailures.delete(ip);
  }

  function isHostAuthorized(providedPin, ip, { allowLocal = true } = {}) {
    if (!store.state.settings.pinEnabled) return { ok: true };
    if (trustLocalhost && allowLocal && isLoopbackIp(ip)) {
      return { ok: true, local: true };
    }
    if (isRateLimited(ip)) {
      return { ok: false, rateLimited: true, error: 'ใส่ PIN ผิดเกินกำหนด กรุณารอ 5 นาที' };
    }
    if (timingSafePinEqual(String(providedPin || ''), store.state.settings.hostPin)) {
      clearPinFailures(ip);
      return { ok: true };
    }
    recordPinFailure(ip);
    return { ok: false, error: 'รหัส PIN ไม่ถูกต้อง' };
  }

  function getActualPort() {
    const addr = server.address();
    return typeof addr === 'object' && addr ? addr.port : port;
  }

  function getNetworkUrls() {
    const netInfo = detectNetworkAddresses();
    return buildJoinUrls(getActualPort(), store.state.settings, netInfo);
  }

  function buildPublicState() {
    const { hostPin: _redacted, ...safeSettings } = store.state.settings;
    return {
      queue: store.state.queue,
      nowPlaying: store.state.nowPlaying,
      playerState: store.state.playerState,
      schedule: store.state.schedule,
      scheduleRuntime: store.state.scheduleRuntime,
      settings: safeSettings,
      network: getNetworkUrls(),
      scheduleState: lastScheduleEval,
    };
  }

  function broadcastState() {
    io.emit('state:update', buildPublicState());
  }

  function promoteNextSong(autoPlay = true) {
    const next = store.state.queue.shift() || null;
    store.state.nowPlaying = next;
    store.state.playerState.isPlaying = Boolean(next && autoPlay);
    store.state.playerState.lastError = null;
    if (next) {
      store.state.playerState.playbackNonce += 1;
    }
    store.save();
  }

  function sanitizeScheduleSlots(rawSlots) {
    if (!Array.isArray(rawSlots)) return [];
    const cleaned = [];
    for (const raw of rawSlots) {
      if (!raw || typeof raw !== 'object') continue;
      const startTime = sanitizeText(raw.startTime, 5);
      const endTime = sanitizeText(raw.endTime, 5);
      if (parseTimeToSeconds(startTime) === null || parseTimeToSeconds(endTime) === null) {
        continue;
      }
      const mode = VALID_MODES.has(raw.mode) ? raw.mode : 'karaoke';
      const transitionMode = VALID_TRANSITIONS.has(raw.transitionMode)
        ? raw.transitionMode
        : 'hard_cut';
      const youtubeUrl = sanitizeText(raw.youtubeUrl, 300);
      const youtubeVideoId = youtubeUrl ? parseYouTubeId(youtubeUrl) || '' : '';
      const countdownMode = VALID_COUNTDOWN_MODES.has(raw.countdownMode)
        ? raw.countdownMode
        : 'clock';
      const countdownTargetTime =
        parseTimeToSeconds(sanitizeText(raw.countdownTargetTime, 5)) !== null
          ? sanitizeText(raw.countdownTargetTime, 5)
          : endTime;

      let screenBgImage = sanitizeText(raw.screenBgImage, 300);
      if (
        screenBgImage &&
        !screenBgImage.startsWith('/uploads/') &&
        !/^https?:\/\//i.test(screenBgImage)
      ) {
        screenBgImage = '';
      }

      cleaned.push({
        id: sanitizeText(raw.id, 40) || `slot-${nanoid(6)}`,
        title: sanitizeText(raw.title, 80) || 'ช่วงเวลาใหม่',
        startTime,
        endTime,
        mode,
        transitionMode,
        youtubeUrl,
        youtubeVideoId,
        screenTitle: sanitizeText(raw.screenTitle, 100),
        screenSubtitle: sanitizeText(raw.screenSubtitle, 240),
        screenBgImage,
        countdownMode,
        countdownTargetTime,
        enabled: raw.enabled !== false,
      });
    }
    return cleaned;
  }

  // Security headers
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '8mb' }));
  app.use('/uploads', express.static(store.uploadsDir));

  // REST API
  app.get('/api/state', (_req, res) => {
    res.json(buildPublicState());
  });

  app.get('/api/search', async (req, res) => {
    try {
      const q = sanitizeText(String(req.query.q || ''), 120);
      if (!q) return res.json({ results: [] });
      const karaokeOnly = req.query.karaoke === '1' || req.query.karaoke === 'true';
      const results = await searchYouTube(q, { karaokeOnly, limit: 12 });
      res.json({ results });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'ค้นหา YouTube ไม่สำเร็จ' });
    }
  });

  app.post('/api/resolve-url', async (req, res) => {
    try {
      const url = sanitizeText(req.body?.url, 400);
      const video = await resolveYouTubeVideo(url);
      res.json({ video });
    } catch (err) {
      res.status(err?.statusCode || 400).json({ error: err?.message || 'ลิงก์ YouTube ไม่ถูกต้อง' });
    }
  });

  app.get('/api/auth/status', (req, res) => {
    const ip = getClientIp(req);
    res.json({
      isLocal: trustLocalhost && isLoopbackIp(ip),
      pinEnabled: store.state.settings.pinEnabled,
    });
  });

  app.post('/api/auth/verify-pin', (req, res) => {
    const ip = getClientIp(req);
    const auth = isHostAuthorized(req.body?.pin, ip, { allowLocal: false });
    if (!auth.ok) {
      return res.status(auth.rateLimited ? 429 : 401).json({ ok: false, error: auth.error });
    }
    res.json({ ok: true, pinEnabled: store.state.settings.pinEnabled });
  });

  app.post('/api/upload-bg', (req, res) => {
    const ip = getClientIp(req);
    const pin = req.headers['x-host-pin'] || req.body?.pin;
    const auth = isHostAuthorized(pin, ip);
    if (!auth.ok) {
      return res.status(auth.rateLimited ? 429 : 401).json({ error: auth.error });
    }

    const dataUrl = req.body?.dataUrl;
    if (typeof dataUrl !== 'string') {
      return res.status(400).json({ error: 'ไม่พบข้อมูลรูปภาพ' });
    }

    const match = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) {
      return res.status(400).json({ error: 'รองรับเฉพาะไฟล์ PNG, JPG หรือ WebP' });
    }

    const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
    const buf = Buffer.from(match[2], 'base64');
    if (buf.length === 0 || buf.length > MAX_UPLOAD_BYTES) {
      return res.status(400).json({ error: 'ขนาดรูปภาพต้องไม่เกิน 5 MB' });
    }

    const filename = `bg-${nanoid(10)}.${ext}`;
    const destPath = path.join(store.uploadsDir, filename);
    fs.writeFileSync(destPath, buf);
    res.json({ url: `/uploads/${filename}` });
  });

  app.get('/api/qr', async (req, res) => {
    try {
      const urls = getNetworkUrls();
      const reqMode = String(req.query.mode || urls.activeMode);
      let baseUrl = urls.activeUrl;
      if (reqMode === 'lan') baseUrl = urls.lanUrl;
      else if (reqMode === 'tailscale' && urls.tailscaleUrl) baseUrl = urls.tailscaleUrl;
      else if (reqMode === 'custom' && urls.customUrl) baseUrl = urls.customUrl;

      const target = req.query.target === 'host' ? '/host' : '/';
      const fullUrl = `${baseUrl}${target}`;
      const dataUrl = await QRCode.toDataURL(fullUrl, {
        width: 360,
        margin: 2,
        color: { dark: '#0B0B0F', light: '#FFFFFF' },
      });
      res.json({ url: fullUrl, dataUrl });
    } catch {
      res.status(500).json({ error: 'สร้าง QR Code ไม่สำเร็จ' });
    }
  });

  // Serve built client if present
  if (fs.existsSync(CLIENT_DIST_DIR)) {
    app.use(express.static(CLIENT_DIST_DIR));
    app.use((req, res, next) => {
      if (
        req.method !== 'GET' ||
        req.path.startsWith('/api') ||
        req.path.startsWith('/uploads') ||
        req.path.startsWith('/socket.io')
      ) {
        return next();
      }
      res.sendFile(path.join(CLIENT_DIST_DIR, 'index.html'));
    });
  }

  // Socket.IO events
  io.on('connection', (socket) => {
    const ip = getClientIp(socket);
    socket.emit('session:info', {
      isLocal: trustLocalhost && isLoopbackIp(ip),
    });
    socket.emit('state:update', buildPublicState());

    socket.on('tv:register', () => {
      tvSocketIds.add(socket.id);
      store.state.playerState.tvConnected = tvSocketIds.size > 0;
      broadcastState();
    });

    socket.on('disconnect', () => {
      if (tvSocketIds.has(socket.id)) {
        tvSocketIds.delete(socket.id);
        store.state.playerState.tvConnected = tvSocketIds.size > 0;
        broadcastState();
      }
    });

    socket.on('tv:toggle-qr', () => {
      if (!tvSocketIds.has(socket.id)) return;
      store.state.playerState.showQrOnTv = !store.state.playerState.showQrOnTv;
      store.save();
      broadcastState();
    });

    socket.on('tv:song-ended', (payload = {}) => {
      if (!tvSocketIds.has(socket.id)) return;
      if (
        payload?.videoId &&
        store.state.nowPlaying?.videoId &&
        payload.videoId !== store.state.nowPlaying.videoId
      ) {
        return;
      }
      if (store.state.scheduleRuntime.waitingForSongEnd) {
        store.state.scheduleRuntime.waitingForSongEnd = false;
        store.state.scheduleRuntime.pendingSlotId = null;
        store.state.playerState.isPlaying = false;
        store.save();
        lastScheduleEval = computeScheduleState(
          new Date(),
          store.state.schedule,
          store.state.scheduleRuntime
        );
        io.emit('schedule:transition', {
          mode: lastScheduleEval.effectiveMode,
          slot: lastScheduleEval.activeSlot,
        });
        broadcastState();
        return;
      }

      promoteNextSong(true);
      broadcastState();
    });

    socket.on('tv:song-error', (payload = {}) => {
      if (!tvSocketIds.has(socket.id)) return;
      const failed = store.state.nowPlaying;
      const failedVideoId = sanitizeText(payload.videoId, 20) || failed?.videoId || '';
      const errorCode = Number(payload.code) || 150;
      store.state.playerState.lastError = {
        videoId: failedVideoId,
        title: failed?.title || 'วิดีโอ YouTube',
        code: errorCode,
        message: 'คลิปนี้เจ้าของห้ามเล่นนอก YouTube',
        url: failedVideoId ? `https://www.youtube.com/watch?v=${failedVideoId}` : '',
        at: Date.now(),
      };
      io.emit('tv:error-notice', store.state.playerState.lastError);
      store.save();
      broadcastState();
    });

    socket.on('queue:add', (payload = {}, ack) => {
      const videoId = parseYouTubeId(payload.videoId || payload.url || '');
      if (!videoId || !YOUTUBE_ID_RE.test(videoId)) {
        return ack?.({ ok: false, error: 'รหัสวิดีโอ YouTube ไม่ถูกต้อง' });
      }
      const song = {
        id: nanoid(10),
        videoId,
        title: sanitizeText(payload.title, 140) || `YouTube (${videoId})`,
        channel: sanitizeText(payload.channel, 80) || 'YouTube',
        durationText: sanitizeText(payload.durationText, 20),
        durationSeconds: Math.max(0, Number(payload.durationSeconds) || 0),
        thumbnail:
          sanitizeText(payload.thumbnail, 300) ||
          `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        singerName: sanitizeText(payload.singerName, 40) || 'เพื่อนในวง',
        clientId: sanitizeText(payload.clientId, 60) || 'guest',
        addedAt: Date.now(),
      };

      const inKaraokeMode = lastScheduleEval.effectiveMode === 'karaoke';
      if (!store.state.nowPlaying && inKaraokeMode) {
        store.state.nowPlaying = song;
        store.state.playerState.isPlaying = true;
        store.state.playerState.lastError = null;
        store.state.playerState.playbackNonce += 1;
      } else {
        store.state.queue.push(song);
      }

      store.save();
      broadcastState();
      ack?.({ ok: true, song });
    });

    socket.on('queue:remove', (payload = {}, ack) => {
      const songId = sanitizeText(payload.songId, 40);
      if (!songId) return ack?.({ ok: false, error: 'ไม่พบรหัสเพลง' });

      const idx = store.state.queue.findIndex((s) => s.id === songId);
      if (idx === -1) return ack?.({ ok: false, error: 'ไม่พบเพลงในคิว' });

      const target = store.state.queue[idx];
      const isOwnSong =
        payload.clientId && target.clientId && target.clientId === payload.clientId;
      const hostAuth = payload.pin ? isHostAuthorized(payload.pin, ip) : { ok: !store.state.settings.pinEnabled };

      if (!isOwnSong && !hostAuth.ok) {
        return ack?.({
          ok: false,
          error: hostAuth.error || 'ลบได้เฉพาะเพลงที่ตัวเองขอ (หรือปลดล็อก Host PIN)',
        });
      }

      store.state.queue.splice(idx, 1);
      store.save();
      broadcastState();
      ack?.({ ok: true });
    });

    socket.on('queue:reorder', (payload = {}, ack) => {
      const auth = isHostAuthorized(payload.pin, ip);
      if (!auth.ok) return ack?.({ ok: false, error: auth.error });

      const { fromIndex, toIndex } = payload;
      if (
        !Number.isInteger(fromIndex) ||
        !Number.isInteger(toIndex) ||
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= store.state.queue.length ||
        toIndex >= store.state.queue.length
      ) {
        return ack?.({ ok: false, error: 'ตำแหน่งคิวไม่ถูกต้อง' });
      }
      const [moved] = store.state.queue.splice(fromIndex, 1);
      store.state.queue.splice(toIndex, 0, moved);
      store.save();
      broadcastState();
      ack?.({ ok: true });
    });

    socket.on('queue:play-next', (payload = {}, ack) => {
      const auth = isHostAuthorized(payload.pin, ip);
      if (!auth.ok) return ack?.({ ok: false, error: auth.error });

      const idx = store.state.queue.findIndex((s) => s.id === payload.songId);
      if (idx === -1) return ack?.({ ok: false, error: 'ไม่พบเพลงในคิว' });
      const [item] = store.state.queue.splice(idx, 1);
      store.state.queue.unshift(item);
      store.save();
      broadcastState();
      ack?.({ ok: true });
    });

    socket.on('queue:clear', (payload = {}, ack) => {
      const auth = isHostAuthorized(payload.pin, ip);
      if (!auth.ok) return ack?.({ ok: false, error: auth.error });

      store.state.queue = [];
      store.save();
      broadcastState();
      ack?.({ ok: true });
    });

    socket.on('player:command', (payload = {}, ack) => {
      const auth = isHostAuthorized(payload.pin, ip);
      if (!auth.ok) return ack?.({ ok: false, error: auth.error });

      switch (payload.command) {
        case 'play':
          if (!store.state.nowPlaying && store.state.queue.length > 0) {
            promoteNextSong(true);
          } else {
            store.state.playerState.isPlaying = true;
          }
          break;
        case 'pause':
          store.state.playerState.isPlaying = false;
          break;
        case 'skip':
          promoteNextSong(true);
          break;
        case 'replay':
          if (store.state.nowPlaying) {
            store.state.playerState.isPlaying = true;
            store.state.playerState.playbackNonce += 1;
          }
          break;
        case 'volume': {
          const vol = Math.min(100, Math.max(0, Number(payload.value) || 0));
          store.state.playerState.volume = vol;
          break;
        }
        case 'toggle-qr':
          store.state.playerState.showQrOnTv =
            typeof payload.value === 'boolean'
              ? payload.value
              : !store.state.playerState.showQrOnTv;
          break;
        default:
          return ack?.({ ok: false, error: 'ไม่รู้จักคำสั่งควบคุม' });
      }

      store.save();
      broadcastState();
      ack?.({ ok: true });
    });

    socket.on('schedule:save', (payload = {}, ack) => {
      const auth = isHostAuthorized(payload.pin, ip);
      if (!auth.ok) return ack?.({ ok: false, error: auth.error });

      store.state.schedule = sanitizeScheduleSlots(payload.slots);
      lastScheduleEval = computeScheduleState(
        new Date(),
        store.state.schedule,
        store.state.scheduleRuntime
      );
      store.save();
      broadcastState();
      ack?.({ ok: true, schedule: store.state.schedule });
    });

    socket.on('schedule:toggle-enabled', (payload = {}, ack) => {
      const auth = isHostAuthorized(payload.pin, ip);
      if (!auth.ok) return ack?.({ ok: false, error: auth.error });

      store.state.scheduleRuntime.enabled =
        typeof payload.enabled === 'boolean'
          ? payload.enabled
          : !store.state.scheduleRuntime.enabled;
      if (!store.state.scheduleRuntime.enabled) {
        store.state.scheduleRuntime.overrideMode = null;
        store.state.scheduleRuntime.waitingForSongEnd = false;
        store.state.scheduleRuntime.pendingSlotId = null;
      }
      lastScheduleEval = computeScheduleState(
        new Date(),
        store.state.schedule,
        store.state.scheduleRuntime
      );
      store.save();
      broadcastState();
      ack?.({ ok: true });
    });

    socket.on('schedule:extend', (payload = {}, ack) => {
      const auth = isHostAuthorized(payload.pin, ip);
      if (!auth.ok) return ack?.({ ok: false, error: auth.error });

      const addMin = Math.min(120, Math.max(1, Number(payload.minutes) || 5));
      const targetSlotId = lastScheduleEval.activeSlot?.id;
      if (!targetSlotId) {
        return ack?.({ ok: false, error: 'ไม่มีช่วงเวลาที่กำลังทำงานอยู่' });
      }

      if (store.state.scheduleRuntime.extendedSlotId === targetSlotId) {
        store.state.scheduleRuntime.extendMinutes += addMin;
      } else {
        store.state.scheduleRuntime.extendedSlotId = targetSlotId;
        store.state.scheduleRuntime.extendMinutes = addMin;
      }
      store.state.scheduleRuntime.waitingForSongEnd = false;
      store.state.scheduleRuntime.pendingSlotId = null;

      lastScheduleEval = computeScheduleState(
        new Date(),
        store.state.schedule,
        store.state.scheduleRuntime
      );
      store.save();
      broadcastState();
      ack?.({ ok: true, extendedMinutes: store.state.scheduleRuntime.extendMinutes });
    });

    socket.on('schedule:override', (payload = {}, ack) => {
      const auth = isHostAuthorized(payload.pin, ip);
      if (!auth.ok) return ack?.({ ok: false, error: auth.error });

      if (payload.mode === 'manual_slot' && payload.slotId) {
        store.state.scheduleRuntime.overrideMode = 'manual_slot';
        store.state.scheduleRuntime.manualSlotId = sanitizeText(payload.slotId, 40);
        store.state.scheduleRuntime.waitingForSongEnd = false;
        store.state.scheduleRuntime.pendingSlotId = null;
      } else if (payload.mode === 'hold') {
        store.state.scheduleRuntime.overrideMode = 'hold';
        store.state.scheduleRuntime.holdSlotId = lastScheduleEval.activeSlot?.id || null;
        store.state.scheduleRuntime.waitingForSongEnd = false;
        store.state.scheduleRuntime.pendingSlotId = null;
      } else if (payload.mode === 'next_slot') {
        const target = lastScheduleEval.nextSlot;
        if (!target) return ack?.({ ok: false, error: 'ไม่มีช่วงเวลาถัดไป' });
        store.state.scheduleRuntime.overrideMode = 'manual_slot';
        store.state.scheduleRuntime.manualSlotId = target.id;
        store.state.scheduleRuntime.waitingForSongEnd = false;
        store.state.scheduleRuntime.pendingSlotId = null;
      } else {
        return ack?.({ ok: false, error: 'โหมด override ไม่ถูกต้อง' });
      }

      lastScheduleEval = computeScheduleState(
        new Date(),
        store.state.schedule,
        store.state.scheduleRuntime
      );
      store.save();
      io.emit('schedule:transition', {
        mode: lastScheduleEval.effectiveMode,
        slot: lastScheduleEval.activeSlot,
      });
      broadcastState();
      ack?.({ ok: true });
    });

    socket.on('schedule:clear-override', (payload = {}, ack) => {
      const auth = isHostAuthorized(payload.pin, ip);
      if (!auth.ok) return ack?.({ ok: false, error: auth.error });

      store.state.scheduleRuntime.overrideMode = null;
      store.state.scheduleRuntime.manualSlotId = null;
      store.state.scheduleRuntime.holdSlotId = null;
      store.state.scheduleRuntime.waitingForSongEnd = false;
      store.state.scheduleRuntime.pendingSlotId = null;
      lastScheduleEval = computeScheduleState(
        new Date(),
        store.state.schedule,
        store.state.scheduleRuntime
      );
      store.save();
      broadcastState();
      ack?.({ ok: true });
    });

    socket.on('schedule:load-preset', (payload = {}, ack) => {
      const auth = isHostAuthorized(payload.pin, ip);
      if (!auth.ok) return ack?.({ ok: false, error: auth.error });

      store.state.schedule =
        payload.preset === 'casual' ? getCasualPartyPreset() : getNewYearPreset();
      store.state.scheduleRuntime.enabled = true;
      store.state.scheduleRuntime.overrideMode = null;
      store.state.scheduleRuntime.extendedSlotId = null;
      store.state.scheduleRuntime.extendMinutes = 0;
      store.state.scheduleRuntime.waitingForSongEnd = false;
      store.state.scheduleRuntime.pendingSlotId = null;
      lastScheduleEval = computeScheduleState(
        new Date(),
        store.state.schedule,
        store.state.scheduleRuntime
      );
      store.save();
      broadcastState();
      ack?.({ ok: true });
    });

    socket.on('settings:update', (payload = {}, ack) => {
      const auth = isHostAuthorized(payload.pin, ip);
      if (!auth.ok) return ack?.({ ok: false, error: auth.error });

      const s = store.state.settings;
      if (typeof payload.roomTitle === 'string') {
        s.roomTitle = sanitizeText(payload.roomTitle, 60) || 'Party Karaoke & MV';
      }
      if (typeof payload.pinEnabled === 'boolean') {
        s.pinEnabled = payload.pinEnabled;
      }
      if (typeof payload.newPin === 'string' && payload.newPin.trim()) {
        const cleanPin = payload.newPin.trim();
        if (!/^\d{4,8}$/.test(cleanPin)) {
          return ack?.({ ok: false, error: 'PIN ต้องเป็นตัวเลข 4–8 หลัก' });
        }
        s.hostPin = cleanPin;
      }
      if (['lan', 'tailscale', 'custom'].includes(payload.networkMode)) {
        s.networkMode = payload.networkMode;
      }
      if (typeof payload.customHost === 'string') {
        s.customHost = sanitizeText(payload.customHost, 120);
      }

      store.save();
      broadcastState();
      ack?.({ ok: true });
    });
  });

  // Authoritative 1-second scheduler loop
  let ticker = null;
  function runSchedulerTick(now = new Date()) {
    const prev = lastScheduleEval;

    // While waiting for the current song to end, keep effectiveMode as karaoke
    if (store.state.scheduleRuntime.waitingForSongEnd) {
      if (!store.state.nowPlaying || !store.state.playerState.tvConnected) {
        store.state.scheduleRuntime.waitingForSongEnd = false;
        store.state.scheduleRuntime.pendingSlotId = null;
        store.save();
      } else {
        const realEval = computeScheduleState(
          now,
          store.state.schedule,
          store.state.scheduleRuntime
        );
        lastScheduleEval = {
          ...realEval,
          effectiveMode: 'karaoke',
          waitingForSongEnd: true,
        };
        io.emit('schedule:tick', lastScheduleEval);
        return lastScheduleEval;
      }
    }

    const next = computeScheduleState(
      now,
      store.state.schedule,
      store.state.scheduleRuntime
    );

    const prevSlotId = prev.activeSlot?.id || null;
    const nextSlotId = next.activeSlot?.id || null;
    const slotChanged = prevSlotId !== nextSlotId || prev.effectiveMode !== next.effectiveMode;

    if (slotChanged && !next.isOverridden) {
      // Clear extension when leaving extended slot
      if (
        store.state.scheduleRuntime.extendedSlotId &&
        store.state.scheduleRuntime.extendedSlotId !== nextSlotId
      ) {
        store.state.scheduleRuntime.extendedSlotId = null;
        store.state.scheduleRuntime.extendMinutes = 0;
      }

      const shouldWaitForSongEnd =
        prev.effectiveMode === 'karaoke' &&
        prev.activeSlot?.transitionMode === 'finish_song' &&
        store.state.nowPlaying !== null &&
        store.state.playerState.tvConnected &&
        next.effectiveMode !== 'karaoke';

      if (shouldWaitForSongEnd) {
        store.state.scheduleRuntime.waitingForSongEnd = true;
        store.state.scheduleRuntime.pendingSlotId = nextSlotId;
        store.save();
        lastScheduleEval = {
          ...next,
          effectiveMode: 'karaoke',
          activeSlot: prev.activeSlot,
          waitingForSongEnd: true,
          pendingSlotId: nextSlotId,
        };
        broadcastState();
        io.emit('schedule:tick', lastScheduleEval);
        return lastScheduleEval;
      }

      if (next.effectiveMode === 'karaoke' && !store.state.nowPlaying && store.state.queue.length > 0) {
        promoteNextSong(true);
      } else if (next.effectiveMode !== 'karaoke') {
        store.state.playerState.isPlaying = false;
      }
      store.save();
      lastScheduleEval = next;
      io.emit('schedule:transition', {
        mode: next.effectiveMode,
        slot: next.activeSlot,
      });
      broadcastState();
    } else {
      lastScheduleEval = next;
    }

    io.emit('schedule:tick', lastScheduleEval);
    return lastScheduleEval;
  }

  if (startTicker) {
    ticker = setInterval(() => runSchedulerTick(new Date()), 1000);
  }

  return {
    app,
    server,
    io,
    store,
    runSchedulerTick,
    start() {
      return new Promise((resolve) => {
        server.listen(port, '0.0.0.0', () => {
          resolve({ port: getActualPort(), urls: getNetworkUrls() });
        });
      });
    },
    async close() {
      if (ticker) clearInterval(ticker);
      await new Promise((resolve) => io.close(() => resolve()));
      if (server.listening) {
        await new Promise((resolve) => server.close(() => resolve()));
      }
    },
  };
}

// Start server only when executed directly
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const instance = createKaraokeServer();
  instance.start().then(({ port, urls }) => {
    console.log('');
    console.log('====================================================');
    console.log('  Party Karaoke & Auto-Schedule TV พร้อมใช้งานแล้ว!');
    console.log('====================================================');
    console.log(`  จอทีวี (TV):        http://localhost:${port}/tv`);
    console.log(`  หน้าควบคุม (Host):   http://localhost:${port}/host`);
    console.log(`  มือถือ Wi-Fi (LAN):  ${urls.lanUrl}`);
    if (urls.tailscaleUrl) {
      console.log(`  มือถือ Tailscale:    ${urls.tailscaleUrl}`);
    }
    console.log('====================================================');
    console.log('');
  });

  const shutdown = async () => {
    await instance.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
