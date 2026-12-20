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
import {
  fetchGoogleTtsAudio,
  listMacOsThaiVoices,
  MACOS_TTS_VOICE_PREFIX,
  synthesizeMacOsTtsAudio,
} from './tts.js';
import {
  computeScheduleState,
  parseTimeToSeconds,
  sortSlotsByPartyTime,
} from './scheduler.js';
import {
  getCasualPartyPreset,
  getNewYearPreset,
  StateStore,
} from './store.js';
import {
  parseYouTubeId,
  resolveYouTubePlaylist,
  resolveYouTubeVideo,
  searchYouTube,
  YOUTUBE_ID_RE,
} from './youtube.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DEFAULT_DATA_PATH = path.join(ROOT_DIR, 'data', 'state.json');
const CLIENT_DIST_DIR = path.join(ROOT_DIR, 'client', 'dist');

function readAppVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));
    return typeof pkg?.version === 'string' && pkg.version.trim()
      ? pkg.version.trim()
      : '0.0.0';
  } catch {
    return '0.0.0';
  }
}

const APP_VERSION = readAppVersion();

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

function clampNum(val, min, max, decimals = 2) {
  const num = Number(val);
  if (!Number.isFinite(num)) return null;
  const clamped = Math.min(max, Math.max(min, num));
  const factor = 10 ** decimals;
  return Math.round(clamped * factor) / factor;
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
  const envDataPath =
    process.env.DATA_FILE_PATH ||
    (process.env.KARAOKE_DATA_DIR
      ? path.join(process.env.KARAOKE_DATA_DIR, 'state.json')
      : '');
  const dataFilePath = options.dataFilePath || envDataPath || DEFAULT_DATA_PATH;
  const startTicker = options.startTicker !== false;
  const trustLocalhost = options.trustLocalhost !== false;
  const ytRateLimitMax = Math.max(1, Number(options.ytRateLimitMax ?? 25));
  const ytRateWindowMs = Math.max(1000, Number(options.ytRateWindowMs ?? 60 * 1000));

  const store = new StateStore(dataFilePath);
  const app = express();
  const server = http.createServer(app);
  const io = new SocketIOServer(server, {
    cors: { origin: false },
  });

  // Track PIN failures and YouTube lookup frequency per IP
  const pinFailures = new Map();
  const ytLookupHistory = new Map();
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
    if (pinFailures.size > 200) {
      for (const [key, val] of pinFailures) {
        if (now - val.firstAt > PIN_WINDOW_MS) pinFailures.delete(key);
      }
    }
    const rec = pinFailures.get(ip);
    if (!rec || now - rec.firstAt > PIN_WINDOW_MS) {
      pinFailures.set(ip, { count: 1, firstAt: now });
    } else {
      rec.count += 1;
    }
  }

  const ttsRateLimitMax = Number(options.ttsRateLimitMax) || 60;
  const ttsRateWindowMs = Number(options.ttsRateWindowMs) || 60 * 1000;
  const ttsLookupHistory = new Map();

  function checkTtsRateLimit(ip) {
    const now = Date.now();
    const cutoff = now - ttsRateWindowMs;
    if (ttsLookupHistory.size > 200) {
      for (const [key, timestamps] of ttsLookupHistory) {
        const recent = timestamps.filter((t) => t > cutoff);
        if (recent.length === 0) ttsLookupHistory.delete(key);
        else ttsLookupHistory.set(key, recent);
      }
    }
    const list = (ttsLookupHistory.get(ip) || []).filter((t) => t > cutoff);
    if (list.length >= ttsRateLimitMax) {
      ttsLookupHistory.set(ip, list);
      return false;
    }
    list.push(now);
    ttsLookupHistory.set(ip, list);
    return true;
  }

  function checkYtRateLimit(ip) {
    const now = Date.now();
    const cutoff = now - ytRateWindowMs;
    if (ytLookupHistory.size > 200) {
      for (const [key, timestamps] of ytLookupHistory) {
        const recent = timestamps.filter((t) => t > cutoff);
        if (recent.length === 0) ytLookupHistory.delete(key);
        else ytLookupHistory.set(key, recent);
      }
    }
    const list = (ytLookupHistory.get(ip) || []).filter((t) => t > cutoff);
    if (list.length >= ytRateLimitMax) {
      ytLookupHistory.set(ip, list);
      return false;
    }
    list.push(now);
    ytLookupHistory.set(ip, list);
    return true;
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

  function getActiveQueueKey(evalState = lastScheduleEval) {
    return (evalState?.enabled || evalState?.isOverridden) &&
      evalState?.activeSlot?.mode === 'karaoke'
      ? evalState.activeSlot.id
      : 'freeplay';
  }

  function getQueueList(queueKey = getActiveQueueKey()) {
    if (!store.state.queues || typeof store.state.queues !== 'object') {
      store.state.queues = { freeplay: [] };
    }
    if (!Array.isArray(store.state.queues[queueKey])) {
      store.state.queues[queueKey] = [];
    }
    return store.state.queues[queueKey];
  }

  function isValidQueueKey(key) {
    if (key === 'freeplay') return true;
    return store.state.schedule.some((s) => s.id === key && s.mode === 'karaoke');
  }

  function buildPublicState() {
    const { hostPin: _redacted, ...safeSettings } = store.state.settings;
    const activeQueueKey = getActiveQueueKey();
    const queues = {
      freeplay: getQueueList('freeplay'),
    };
    for (const slot of store.state.schedule) {
      if (slot.mode === 'karaoke') {
        queues[slot.id] = getQueueList(slot.id);
      }
    }
    return {
      activeQueueKey,
      queues,
      queue: queues[activeQueueKey] || [],
      history: store.state.history || [],
      nowPlaying: store.state.nowPlaying,
      playerState: store.state.playerState,
      schedule: store.state.schedule,
      scheduleRuntime: store.state.scheduleRuntime,
      settings: safeSettings,
      network: getNetworkUrls(),
      scheduleState: lastScheduleEval,
    };
  }

  let lastPlayerProgress = {
    videoId: '',
    currentTime: 0,
    duration: 0,
    isLiveStream: false,
  };
  let lastCaptionTracks = {
    videoId: '',
    tracks: [],
  };
  let lastTvVoices = [];
  let lastServerVoices = [];
  let serverVoicesInitPromise = null;

  async function refreshServerVoices({ forceRefresh = false } = {}) {
    const voices = await listMacOsThaiVoices({ forceRefresh });
    lastServerVoices = voices;
    return voices;
  }

  function ensureServerVoicesLoaded() {
    if (process.platform !== 'darwin') return Promise.resolve([]);
    if (!serverVoicesInitPromise) {
      serverVoicesInitPromise = refreshServerVoices({ forceRefresh: false })
        .then((voices) => {
          if (voices.length > 0) {
            io.emit('server:voices-list', lastServerVoices);
          }
          return voices;
        })
        .catch(() => []);
    }
    return serverVoicesInitPromise;
  }
  let seekNonce = 0;
  const reactionCooldownMap = new Map();
  const ALLOWED_EMOJIS = new Set(['🔥', '👏', '❤️', '🎉', '🎤']);
  const ALLOWED_SFX = new Set(['applause', 'airhorn', 'firework', 'cheer']);

  function getActiveVideoId() {
    if (lastScheduleEval.effectiveMode === 'youtube_live') {
      return lastScheduleEval.activeSlot?.youtubeVideoId || '';
    }
    if (lastScheduleEval.effectiveMode === 'karaoke') {
      return store.state.nowPlaying?.videoId || '';
    }
    return '';
  }

  function broadcastState() {
    io.emit('state:update', buildPublicState());
  }

  function recordHistory(song) {
    if (!song || song.isAutoDj) return;
    if (!Array.isArray(store.state.history)) {
      store.state.history = [];
    }
    store.state.history.unshift({
      id: song.id || `hist-${nanoid(6)}`,
      videoId: song.videoId,
      title: song.title,
      channel: song.channel || '',
      durationText: song.durationText || '',
      thumbnail: song.thumbnail || '',
      singerName: song.singerName || 'ไม่ระบุตัวตน',
      playedAt: new Date().toISOString(),
    });
    if (store.state.history.length > 50) {
      store.state.history = store.state.history.slice(0, 50);
    }
  }

  function pickAutoDjSong(excludeVideoId = '') {
    const hist = Array.isArray(store.state.history) ? store.state.history : [];
    if (hist.length === 0) return null;
    const unique = [];
    const seen = new Set();
    for (const h of hist) {
      if (!h?.videoId || seen.has(h.videoId)) continue;
      seen.add(h.videoId);
      unique.push(h);
    }
    if (unique.length === 0) return null;
    const pool =
      unique.length > 1 && excludeVideoId
        ? unique.filter((h) => h.videoId !== excludeVideoId)
        : unique;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    return {
      id: nanoid(10),
      videoId: pick.videoId,
      queueKey: getActiveQueueKey(),
      title: pick.title,
      channel: pick.channel || 'YouTube',
      durationText: pick.durationText || '',
      durationSeconds: 0,
      thumbnail: pick.thumbnail || `https://i.ytimg.com/vi/${pick.videoId}/hqdefault.jpg`,
      singerName: 'Auto-DJ',
      siriMessage: '',
      clientId: 'auto-dj',
      isAutoDj: true,
      addedAt: Date.now(),
    };
  }

  function resetCaptionTracksForVideo(vid = '') {
    if (lastCaptionTracks.videoId !== vid) {
      lastCaptionTracks = { videoId: vid, tracks: [] };
      io.emit('player:caption-tracks', lastCaptionTracks);
    }
  }

  function completeWaitingTransition() {
    const prevEval = lastScheduleEval;
    store.state.scheduleRuntime.waitingForSongEnd = false;
    store.state.scheduleRuntime.pendingSlotId = null;
    store.state.scheduleRuntime.waitingFromSlotId = null;
    lastScheduleEval = computeScheduleState(
      new Date(),
      store.state.schedule,
      store.state.scheduleRuntime
    );
    applyActivityQueueTransition(prevEval, lastScheduleEval);
    store.save();
    io.emit('schedule:transition', {
      mode: lastScheduleEval.effectiveMode,
      slot: lastScheduleEval.activeSlot,
    });
    broadcastState();
  }

  function promoteNextSong(autoPlay = true, queueKey = getActiveQueueKey()) {
    const prevVid = store.state.nowPlaying?.videoId || '';
    const list = getQueueList(queueKey);
    let next = list.shift() || null;
    if (
      !next &&
      autoPlay &&
      store.state.settings.party?.autoDjEnabled === true &&
      lastScheduleEval.effectiveMode === 'karaoke'
    ) {
      next = pickAutoDjSong(prevVid);
    }
    store.state.nowPlaying = next;
    store.state.playerState.isPlaying = Boolean(next && autoPlay);
    store.state.playerState.lastError = null;
    if (next) {
      store.state.playerState.playbackNonce += 1;
      recordHistory(next);
    }
    lastPlayerProgress = {
      videoId: next?.videoId || '',
      currentTime: 0,
      duration: 0,
      isLiveStream: false,
    };
    io.emit('player:progress', lastPlayerProgress);
    resetCaptionTracksForVideo(next?.videoId || '');
    store.save();
  }

  function applyActivityQueueTransition(prevEval, nextEval) {
    const prevKey = getActiveQueueKey(prevEval);
    const nextKey = getActiveQueueKey(nextEval);

    if (nextEval.effectiveMode === 'youtube_live') {
      const liveVid = nextEval.activeSlot?.youtubeVideoId || '';
      store.state.playerState.isPlaying = true;
      store.state.playerState.lastError = null;
      store.state.playerState.playbackNonce += 1;
      lastPlayerProgress = {
        videoId: liveVid,
        currentTime: 0,
        duration: 0,
        isLiveStream: false,
      };
      io.emit('player:progress', lastPlayerProgress);
      resetCaptionTracksForVideo(liveVid);
      return;
    }

    if (nextEval.effectiveMode !== 'karaoke') {
      store.state.playerState.isPlaying = false;
      return;
    }

    if (prevEval.effectiveMode !== 'karaoke' || prevKey !== nextKey) {
      promoteNextSong(true, nextKey);
    } else if (!store.state.nowPlaying && getQueueList(nextKey).length > 0) {
      promoteNextSong(true, nextKey);
    }
  }

  function sanitizeScheduleSlots(rawSlots) {
    if (!Array.isArray(rawSlots)) return [];
    const cleaned = [];
    for (const raw of rawSlots) {
      if (!raw || typeof raw !== 'object') continue;
      const startTime = sanitizeText(raw.startTime, 5);
      const endTime = sanitizeText(raw.endTime, 5);
      const startSec = parseTimeToSeconds(startTime);
      const endSec = parseTimeToSeconds(endTime);
      if (startSec === null || endSec === null || startSec === endSec) {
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
        siriMessage: sanitizeText(raw.siriMessage, 220),
        showSongPopup: raw.showSongPopup !== false,
        enabled: raw.enabled !== false,
      });
    }
    return sortSlotsByPartyTime(cleaned);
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

  // Stable contract for desktop/external controllers (schemaVersion: 1)
  app.get('/api/controller/status', (_req, res) => {
    const actualPort = getActualPort();
    const urls = getNetworkUrls();
    const activeQueueKey = getActiveQueueKey();
    const activeQueue = store.state.queues?.[activeQueueKey] || [];
    res.json({
      ok: true,
      schemaVersion: 1,
      appVersion: APP_VERSION,
      port: actualPort,
      urls: {
        tv: `http://localhost:${actualPort}/tv`,
        remote: `http://localhost:${actualPort}/`,
        lan: urls.lanUrl,
        tailscale: urls.tailscaleUrl,
        active: urls.activeUrl,
      },
      summary: {
        tvConnected: Boolean(store.state.playerState?.tvConnected),
        queueCount: activeQueue.length,
        nowPlayingTitle: store.state.nowPlaying?.title || null,
        activeSlotTitle: lastScheduleEval?.activeSlot?.title || null,
        effectiveMode: lastScheduleEval?.effectiveMode || 'karaoke',
      },
    });
  });

  app.get('/api/tts/voices', async (req, res) => {
    if (!checkTtsRateLimit(getClientIp(req))) {
      return res.status(429).json({ ok: false, error: 'เรียกข้อมูลเสียงเร็วเกินไป กรุณารอสักครู่' });
    }
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const voices = await refreshServerVoices({ forceRefresh });
    if (forceRefresh) {
      io.emit('server:voices-list', lastServerVoices);
    }
    return res.json({ ok: true, platform: process.platform, voices });
  });

  app.get('/api/tts', async (req, res) => {
    if (!checkTtsRateLimit(getClientIp(req))) {
      return res.status(429).json({ ok: false, error: 'เรียกเสียง TTS เร็วเกินไป กรุณารอสักครู่' });
    }
    const voiceParam = typeof req.query.voice === 'string' ? req.query.voice.trim() : '';
    const result = voiceParam.startsWith(MACOS_TTS_VOICE_PREFIX)
      ? await synthesizeMacOsTtsAudio(req.query.text, voiceParam)
      : await fetchGoogleTtsAudio(req.query.text, req.query.lang || 'th');
    if (!result.ok) {
      return res.status(result.status || 502).json({ ok: false, error: result.error });
    }
    res.setHeader('Content-Type', result.contentType);
    res.setHeader('Cache-Control', 'public, max-age=1800');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-TTS-Cache', result.cached ? 'HIT' : 'MISS');
    return res.send(result.buffer);
  });

  app.get('/api/search', async (req, res) => {
    try {
      const q = sanitizeText(String(req.query.q || ''), 120);
      if (!q) return res.json({ results: [] });
      if (!checkYtRateLimit(getClientIp(req))) {
        return res.status(429).json({ error: 'ค้นหาเร็วเกินไป กรุณารอสักครู่แล้วลองใหม่' });
      }
      const karaokeOnly = req.query.karaoke === '1' || req.query.karaoke === 'true';
      const results = await searchYouTube(q, { karaokeOnly, limit: 12 });
      res.json({ results });
    } catch (err) {
      res.status(err?.statusCode || 500).json({
        error: err?.message || 'ค้นหา YouTube ไม่สำเร็จ',
        code: err?.code || '',
        retryAfterSec: err?.retryAfterSec || 0,
      });
    }
  });

  app.post('/api/resolve-url', async (req, res) => {
    try {
      if (!checkYtRateLimit(getClientIp(req))) {
        return res.status(429).json({ error: 'ตรวจสอบลิงก์เร็วเกินไป กรุณารอสักครู่แล้วลองใหม่' });
      }
      const url = sanitizeText(req.body?.url, 400);
      const video = await resolveYouTubeVideo(url);
      res.json({ video });
    } catch (err) {
      res.status(err?.statusCode || 400).json({ error: err?.message || 'ลิงก์ YouTube ไม่ถูกต้อง' });
    }
  });

  app.post('/api/resolve-playlist', async (req, res) => {
    try {
      if (!checkYtRateLimit(getClientIp(req))) {
        return res.status(429).json({ error: 'โหลดเพลย์ลิสต์เร็วเกินไป กรุณารอสักครู่แล้วลองใหม่' });
      }
      const url = sanitizeText(req.body?.url, 500);
      const limit = Math.min(25, Math.max(1, Number(req.body?.limit) || 25));
      const playlist = await resolveYouTubePlaylist(url, { limit });
      res.json({ playlist });
    } catch (err) {
      res.status(err?.statusCode || 400).json({
        error: err?.message || 'โหลดเพลย์ลิสต์ YouTube ไม่สำเร็จ',
        code: err?.code || '',
        retryAfterSec: err?.retryAfterSec || 0,
      });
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
    socket.emit('player:progress', lastPlayerProgress);
    socket.emit('player:caption-tracks', lastCaptionTracks);
    socket.emit('tv:voices-list', lastTvVoices);
    socket.emit('server:voices-list', lastServerVoices);
    ensureServerVoicesLoaded();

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

    socket.on('tv:progress', (payload = {}) => {
      if (!tvSocketIds.has(socket.id)) return;
      const videoId = sanitizeText(payload.videoId, 20);
      const currentTime = Number(payload.currentTime);
      const duration = Number(payload.duration);
      if (
        !videoId ||
        !Number.isFinite(currentTime) ||
        currentTime < 0 ||
        !Number.isFinite(duration) ||
        duration < 0
      ) {
        return;
      }
      lastPlayerProgress = {
        videoId,
        currentTime: Math.floor(currentTime),
        duration: Math.floor(duration),
        isLiveStream: Boolean(payload.isLiveStream),
      };
      io.emit('player:progress', lastPlayerProgress);
    });

    socket.on('tv:caption-tracks', (payload = {}) => {
      if (!tvSocketIds.has(socket.id)) return;
      const videoId = sanitizeText(payload.videoId, 20);
      const rawTracks = Array.isArray(payload.tracks) ? payload.tracks : [];
      const seen = new Set();
      const tracks = [];
      for (const t of rawTracks) {
        if (!t || typeof t !== 'object') continue;
        const languageCode = sanitizeText(t.languageCode, 16);
        if (!/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/i.test(languageCode)) continue;
        const lower = languageCode.toLowerCase();
        if (seen.has(lower)) continue;
        seen.add(lower);
        tracks.push({
          languageCode,
          displayName: sanitizeText(t.displayName, 40) || languageCode,
        });
        if (tracks.length >= 20) break;
      }
      lastCaptionTracks = { videoId, tracks };
      io.emit('player:caption-tracks', lastCaptionTracks);
    });

    socket.on('tv:voices', (payload = {}) => {
      if (!tvSocketIds.has(socket.id)) return;
      const rawVoices = Array.isArray(payload.voices) ? payload.voices : [];
      const seen = new Set();
      const voices = [];
      for (const v of rawVoices) {
        if (!v || typeof v !== 'object') continue;
        const voiceURI = sanitizeText(v.voiceURI, 160);
        const name = sanitizeText(v.name, 100);
        const key = voiceURI || name;
        if (!key || seen.has(key)) continue;
        seen.add(key);
        voices.push({
          voiceURI: voiceURI || name,
          name: name || voiceURI,
          lang: sanitizeText(v.lang, 32) || 'th-TH',
          localService: Boolean(v.localService),
          isRobotic: Boolean(v.isRobotic),
        });
        if (voices.length >= 60) break;
      }
      lastTvVoices = voices;
      io.emit('tv:voices-list', lastTvVoices);
    });

    socket.on('tts:refresh-voices', async (payload = {}, ack) => {
      const auth = isHostAuthorized(payload?.pin, ip);
      if (!auth.ok) return ack?.({ ok: false, error: auth.error });
      if (!checkTtsRateLimit(ip)) {
        return ack?.({ ok: false, error: 'รีเฟรชเร็วเกินไป กรุณารอสักครู่' });
      }
      await refreshServerVoices({ forceRefresh: true });
      io.emit('server:voices-list', lastServerVoices);
      for (const tvId of tvSocketIds) {
        io.to(tvId).emit('tv:refresh-voices');
      }
      return ack?.({ ok: true, serverVoices: lastServerVoices, tvVoices: lastTvVoices });
    });

    socket.on('tv:song-ended', (payload = {}) => {
      if (!tvSocketIds.has(socket.id)) return;
      if (!store.state.nowPlaying && !store.state.scheduleRuntime.waitingForSongEnd) {
        return;
      }
      if (
        payload?.songId &&
        store.state.nowPlaying?.id &&
        payload.songId !== store.state.nowPlaying.id
      ) {
        return;
      }
      if (
        payload?.videoId &&
        store.state.nowPlaying?.videoId &&
        payload.videoId !== store.state.nowPlaying.videoId
      ) {
        return;
      }
      if (store.state.scheduleRuntime.waitingForSongEnd) {
        completeWaitingTransition();
        return;
      }

      promoteNextSong(true, getActiveQueueKey());
      broadcastState();
    });

    socket.on('tv:test-countdown', (payload = {}, ack) => {
      const auth = isHostAuthorized(payload.pin, ip);
      if (!auth.ok) return ack?.({ ok: false, error: auth.error });
      io.emit('event:test-countdown', {
        title: sanitizeText(payload.title, 80) || 'เคาน์ดาวน์ดูพลุ 2027',
      });
      ack?.({ ok: true });
    });

    socket.on('tv:announce', (payload = {}, ack) => {
      const auth = isHostAuthorized(payload.pin, ip);
      if (!auth.ok) return ack?.({ ok: false, error: auth.error });

      const message = sanitizeText(payload.message, 220);
      if (!message) {
        return ack?.({ ok: false, error: 'กรุณาพิมพ์ข้อความที่จะประกาศ' });
      }
      io.emit('event:announce', {
        id: nanoid(8),
        message,
        at: Date.now(),
      });
      ack?.({ ok: true });
    });

    socket.on('tv:test-voice', (payload = {}, ack) => {
      const auth = isHostAuthorized(payload.pin, ip);
      if (!auth.ok) return ack?.({ ok: false, error: auth.error });

      const message =
        sanitizeText(payload.message, 220) ||
        'สวัสดีค่ะ นี่คือเสียงทดสอบสำหรับงานปาร์ตี้คืนนี้ค่ะ';
      io.emit('event:test-voice', {
        id: nanoid(8),
        message,
        at: Date.now(),
      });
      ack?.({ ok: true, tvConnected: tvSocketIds.size > 0 });
    });

    socket.on('party:react', (payload = {}, ack) => {
      const emoji =
        typeof payload.emoji === 'string' && ALLOWED_EMOJIS.has(payload.emoji)
          ? payload.emoji
          : '';
      const sfx =
        typeof payload.sfx === 'string' && ALLOWED_SFX.has(payload.sfx)
          ? payload.sfx
          : '';

      if (!emoji && !sfx) {
        return ack?.({ ok: false, error: 'รีแอคชั่นไม่ถูกต้อง' });
      }

      const partyCfg = store.state.settings.party || {};
      if (emoji && partyCfg.reactionsEnabled === false) {
        return ack?.({ ok: false, error: 'Host ปิดรีแอคชั่นชั่วคราวอยู่' });
      }
      if (sfx && partyCfg.soundboardEnabled === false) {
        return ack?.({ ok: false, error: 'Host ปิดเสียงเอฟเฟกต์ชั่วคราวอยู่' });
      }

      const now = Date.now();
      if (reactionCooldownMap.size > 200) {
        for (const [k, ts] of reactionCooldownMap) {
          if (now - ts > 60000) reactionCooldownMap.delete(k);
        }
      }
      if (partyCfg.reactionCooldownEnabled !== false) {
        const senderKey = sanitizeText(payload.clientId, 40) || ip;
        const lastAt = reactionCooldownMap.get(senderKey) || 0;
        if (now - lastAt < 3000) {
          return ack?.({ ok: false, error: 'รอสักครู่ก่อนส่งอีกรอบ (กันสแปม 3 วิ)' });
        }
        reactionCooldownMap.set(senderKey, now);
      }

      io.emit('event:reaction', {
        id: nanoid(8),
        emoji,
        sfx,
        senderName: sanitizeText(payload.senderName, 30) || 'ไม่ระบุตัวตน',
        at: now,
      });
      ack?.({ ok: true });
    });

    socket.on('history:clear', (payload = {}, ack) => {
      const auth = isHostAuthorized(payload.pin, ip);
      if (!auth.ok) return ack?.({ ok: false, error: auth.error });

      store.state.history = [];
      store.save();
      broadcastState();
      ack?.({ ok: true });
    });

    socket.on('tv:spin-wheel', (payload = {}, ack) => {
      const auth = isHostAuthorized(payload.pin, ip);
      if (!auth.ok) return ack?.({ ok: false, error: auth.error });

      const rawItems = Array.isArray(payload.items) ? payload.items : [];
      const items = rawItems
        .map((x) => sanitizeText(String(x || ''), 40))
        .filter(Boolean)
        .slice(0, 16);
      if (items.length < 2) {
        return ack?.({ ok: false, error: 'กรุณาใส่ตัวเลือกอย่างน้อย 2 รายการ' });
      }
      const winnerIndex = crypto.randomInt(0, items.length);
      const winner = items[winnerIndex];
      const title = sanitizeText(payload.title, 60) || 'สุ่มผู้โชคดีปาร์ตี้!';
      const rawAutoClose = Number(payload.autoCloseSeconds);
      const autoCloseSeconds = Number.isFinite(rawAutoClose)
        ? Math.min(120, Math.max(0, Math.round(rawAutoClose)))
        : 10;

      io.emit('event:spin-wheel', {
        id: nanoid(8),
        title,
        items,
        winnerIndex,
        winner,
        autoCloseSeconds,
        at: Date.now(),
      });
      ack?.({ ok: true, winner, winnerIndex, autoCloseSeconds });
    });

    socket.on('tv:close-spin-wheel', (payload = {}, ack) => {
      const auth = isHostAuthorized(payload.pin, ip);
      if (!auth.ok) return ack?.({ ok: false, error: auth.error });

      io.emit('event:close-spin-wheel', { at: Date.now() });
      ack?.({ ok: true });
    });

    socket.on('tv:show-wrapped', (payload = {}, ack) => {
      const auth = isHostAuthorized(payload.pin, ip);
      if (!auth.ok) return ack?.({ ok: false, error: auth.error });

      io.emit('event:show-wrapped', {
        id: nanoid(8),
        at: Date.now(),
      });
      ack?.({ ok: true });
    });

    socket.on('party:photo', (payload = {}, ack) => {
      const partyCfg = store.state.settings.party || {};
      if (partyCfg.photosEnabled === false) {
        return ack?.({ ok: false, error: 'Host ปิดการส่งรูปขึ้นจอทีวีชั่วคราวอยู่' });
      }
      const dataUrl = typeof payload.dataUrl === 'string' ? payload.dataUrl.trim() : '';
      if (
        !/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(dataUrl) ||
        dataUrl.length > 480000
      ) {
        return ack?.({ ok: false, error: 'รูปภาพไม่ถูกต้องหรือมีขนาดใหญ่เกินไป' });
      }

      const now = Date.now();
      if (reactionCooldownMap.size > 200) {
        for (const [k, ts] of reactionCooldownMap) {
          if (now - ts > 60000) reactionCooldownMap.delete(k);
        }
      }
      if (partyCfg.reactionCooldownEnabled !== false) {
        const senderKey = sanitizeText(payload.clientId, 40) || ip;
        const lastAt = reactionCooldownMap.get(senderKey) || 0;
        if (now - lastAt < 3000) {
          return ack?.({ ok: false, error: 'รอสักครู่ก่อนส่งอีกรอบ (กันสแปม 3 วิ)' });
        }
        reactionCooldownMap.set(senderKey, now);
      }

      io.emit('event:photo', {
        id: nanoid(8),
        dataUrl,
        caption: sanitizeText(payload.caption, 80),
        senderName: sanitizeText(payload.senderName, 30) || 'ไม่ระบุตัวตน',
        at: now,
      });
      ack?.({ ok: true });
    });

    socket.on('tv:song-error', (payload = {}) => {
      if (!tvSocketIds.has(socket.id)) return;
      const isLiveMode = lastScheduleEval.effectiveMode === 'youtube_live';
      const failed = isLiveMode ? null : store.state.nowPlaying;
      const failedVideoId =
        sanitizeText(payload.videoId, 20) ||
        (isLiveMode ? lastScheduleEval.activeSlot?.youtubeVideoId : failed?.videoId) ||
        '';
      const failedTitle = isLiveMode
        ? lastScheduleEval.activeSlot?.title || 'ไลฟ์สด / คลิปพิเศษ'
        : failed?.title || 'วิดีโอ YouTube';
      const errorCode = Number(payload.code) || 150;
      store.state.playerState.lastError = {
        videoId: failedVideoId,
        title: failedTitle,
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
      const activeKey = getActiveQueueKey();
      const requestedKey = sanitizeText(payload.queueKey, 40);
      const targetKey =
        requestedKey && isValidQueueKey(requestedKey) ? requestedKey : activeKey;

      if (getQueueList(targetKey).length >= 150) {
        return ack?.({ ok: false, error: 'คิวเต็มแล้ว (สูงสุด 150 เพลงต่อช่วง)' });
      }

      const song = {
        id: nanoid(10),
        videoId,
        queueKey: targetKey,
        title: sanitizeText(payload.title, 140) || `YouTube (${videoId})`,
        channel: sanitizeText(payload.channel, 80) || 'YouTube',
        durationText: sanitizeText(payload.durationText, 20),
        durationSeconds: Math.max(0, Number(payload.durationSeconds) || 0),
        thumbnail:
          sanitizeText(payload.thumbnail, 300) ||
          `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        singerName: sanitizeText(payload.singerName, 40) || 'ไม่ระบุตัวตน',
        siriMessage: sanitizeText(payload.siriMessage, 200),
        clientId: sanitizeText(payload.clientId, 60) || 'guest',
        addedAt: Date.now(),
      };

      const inKaraokeMode = lastScheduleEval.effectiveMode === 'karaoke';
      if (
        targetKey === activeKey &&
        inKaraokeMode &&
        (!store.state.nowPlaying || store.state.nowPlaying.isAutoDj)
      ) {
        store.state.nowPlaying = song;
        store.state.playerState.isPlaying = true;
        store.state.playerState.lastError = null;
        store.state.playerState.playbackNonce += 1;
        recordHistory(song);
        lastPlayerProgress = {
          videoId: song.videoId,
          currentTime: 0,
          duration: 0,
          isLiveStream: false,
        };
        io.emit('player:progress', lastPlayerProgress);
        resetCaptionTracksForVideo(song.videoId);
      } else {
        getQueueList(targetKey).push(song);
      }

      store.save();
      broadcastState();
      ack?.({ ok: true, song, queueKey: targetKey });
    });

    socket.on('queue:add-batch', (payload = {}, ack) => {
      const rawVideos = Array.isArray(payload.videos) ? payload.videos : [];
      if (rawVideos.length === 0) {
        return ack?.({ ok: false, error: 'ไม่มีรายการเพลงที่จะเพิ่ม' });
      }

      const requestedKey = sanitizeText(payload.queueKey, 40);
      if (requestedKey && !isValidQueueKey(requestedKey)) {
        return ack?.({ ok: false, error: 'ไม่พบคิวของกิจกรรมที่เลือก' });
      }
      const activeKey = getActiveQueueKey();
      const targetKey = requestedKey || activeKey;
      const targetList = getQueueList(targetKey);

      const remainingCapacity = 150 - targetList.length;
      if (remainingCapacity <= 0) {
        return ack?.({ ok: false, error: 'คิวเต็มแล้ว (สูงสุด 150 เพลงต่อช่วง)' });
      }

      const singerName = sanitizeText(payload.singerName, 40) || 'ไม่ระบุตัวตน';
      const clientId = sanitizeText(payload.clientId, 60) || 'guest';
      const seen = new Set();
      const validSongs = [];
      const cap = Math.min(25, remainingCapacity);

      for (const raw of rawVideos) {
        if (!raw || typeof raw !== 'object') continue;
        const vid = parseYouTubeId(raw.videoId || raw.url || '');
        if (!vid || !YOUTUBE_ID_RE.test(vid) || seen.has(vid)) continue;
        seen.add(vid);
        validSongs.push({
          id: nanoid(10),
          videoId: vid,
          queueKey: targetKey,
          title: sanitizeText(raw.title, 140) || `YouTube (${vid})`,
          channel: sanitizeText(raw.channel, 80) || 'YouTube',
          durationText: sanitizeText(raw.durationText, 20),
          durationSeconds: Math.max(0, Number(raw.durationSeconds) || 0),
          thumbnail:
            sanitizeText(raw.thumbnail, 300) ||
            `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
          singerName,
          siriMessage: '',
          clientId,
          addedAt: Date.now(),
        });
        if (validSongs.length >= cap) break;
      }

      if (validSongs.length === 0) {
        return ack?.({ ok: false, error: 'ไม่พบวิดีโอ YouTube ที่ใช้งานได้ในรายการนี้' });
      }

      if (payload.shuffle === true && validSongs.length > 1) {
        for (let i = validSongs.length - 1; i > 0; i--) {
          const j = crypto.randomInt(0, i + 1);
          [validSongs[i], validSongs[j]] = [validSongs[j], validSongs[i]];
        }
      }

      const inKaraokeMode = lastScheduleEval.effectiveMode === 'karaoke';
      if (
        targetKey === activeKey &&
        inKaraokeMode &&
        (!store.state.nowPlaying || store.state.nowPlaying.isAutoDj)
      ) {
        const [first, ...rest] = validSongs;
        store.state.nowPlaying = first;
        store.state.playerState.isPlaying = true;
        store.state.playerState.lastError = null;
        store.state.playerState.playbackNonce += 1;
        recordHistory(first);
        lastPlayerProgress = {
          videoId: first.videoId,
          currentTime: 0,
          duration: 0,
          isLiveStream: false,
        };
        io.emit('player:progress', lastPlayerProgress);
        resetCaptionTracksForVideo(first.videoId);
        if (rest.length > 0) targetList.push(...rest);
      } else {
        targetList.push(...validSongs);
      }

      store.save();
      broadcastState();
      ack?.({ ok: true, addedCount: validSongs.length, queueKey: targetKey });
    });

    socket.on('queue:remove', (payload = {}, ack) => {
      const songId = sanitizeText(payload.songId, 40);
      if (!songId) return ack?.({ ok: false, error: 'ไม่พบรหัสเพลง' });

      let targetList = null;
      let idx = -1;
      const requestedKey = sanitizeText(payload.queueKey, 40);
      if (requestedKey) {
        if (!isValidQueueKey(requestedKey)) {
          return ack?.({ ok: false, error: 'ไม่พบคิวของกิจกรรมที่เลือก' });
        }
        const list = getQueueList(requestedKey);
        idx = list.findIndex((s) => s.id === songId);
        if (idx !== -1) targetList = list;
      } else {
        for (const key of Object.keys(store.state.queues || {})) {
          const list = getQueueList(key);
          const foundIdx = list.findIndex((s) => s.id === songId);
          if (foundIdx !== -1) {
            targetList = list;
            idx = foundIdx;
            break;
          }
        }
      }

      if (!targetList || idx === -1) return ack?.({ ok: false, error: 'ไม่พบเพลงในคิว' });

      const target = targetList[idx];
      const isOwnSong =
        payload.clientId && target.clientId && target.clientId === payload.clientId;
      const hostAuth = payload.pin
        ? isHostAuthorized(payload.pin, ip)
        : isHostAuthorized('', ip, { allowLocal: true });

      if (!isOwnSong && !hostAuth.ok) {
        return ack?.({
          ok: false,
          error: hostAuth.error || 'ลบได้เฉพาะเพลงที่ตัวเองขอ (หรือปลดล็อก Host PIN)',
        });
      }

      targetList.splice(idx, 1);
      store.save();
      broadcastState();
      ack?.({ ok: true });
    });

    socket.on('queue:reorder', (payload = {}, ack) => {
      const targetKey = sanitizeText(payload.queueKey, 40) || getActiveQueueKey();
      if (!isValidQueueKey(targetKey)) {
        return ack?.({ ok: false, error: 'ไม่พบคิวของกิจกรรมที่เลือก' });
      }
      const list = getQueueList(targetKey);
      const { fromIndex, toIndex } = payload;
      if (
        !Number.isInteger(fromIndex) ||
        !Number.isInteger(toIndex) ||
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= list.length ||
        toIndex >= list.length
      ) {
        return ack?.({ ok: false, error: 'ตำแหน่งคิวไม่ถูกต้อง' });
      }
      const [moved] = list.splice(fromIndex, 1);
      list.splice(toIndex, 0, moved);
      store.save();
      broadcastState();
      ack?.({ ok: true });
    });

    socket.on('queue:play-next', (payload = {}, ack) => {
      const targetKey = sanitizeText(payload.queueKey, 40) || getActiveQueueKey();
      if (!isValidQueueKey(targetKey)) {
        return ack?.({ ok: false, error: 'ไม่พบคิวของกิจกรรมที่เลือก' });
      }
      const list = getQueueList(targetKey);
      const idx = list.findIndex((s) => s.id === payload.songId);
      if (idx === -1) return ack?.({ ok: false, error: 'ไม่พบเพลงในคิว' });
      const [item] = list.splice(idx, 1);
      list.unshift(item);
      store.save();
      broadcastState();
      ack?.({ ok: true });
    });

    socket.on('queue:move-bottom', (payload = {}, ack) => {
      const targetKey = sanitizeText(payload.queueKey, 40) || getActiveQueueKey();
      if (!isValidQueueKey(targetKey)) {
        return ack?.({ ok: false, error: 'ไม่พบคิวของกิจกรรมที่เลือก' });
      }
      const list = getQueueList(targetKey);
      const idx = list.findIndex((s) => s.id === payload.songId);
      if (idx === -1) return ack?.({ ok: false, error: 'ไม่พบเพลงในคิว' });
      const [item] = list.splice(idx, 1);
      list.push(item);
      store.save();
      broadcastState();
      ack?.({ ok: true });
    });

    socket.on('queue:clear', (payload = {}, ack) => {
      const auth = isHostAuthorized(payload.pin, ip);
      if (!auth.ok) return ack?.({ ok: false, error: auth.error });

      const targetKey = sanitizeText(payload.queueKey, 40) || getActiveQueueKey();
      if (!isValidQueueKey(targetKey)) {
        return ack?.({ ok: false, error: 'ไม่พบคิวของกิจกรรมที่เลือก' });
      }
      store.state.queues[targetKey] = [];
      store.save();
      broadcastState();
      ack?.({ ok: true });
    });

    socket.on('player:command', (payload = {}, ack) => {
      const auth = isHostAuthorized(payload.pin, ip);
      if (!auth.ok) return ack?.({ ok: false, error: auth.error });

      switch (payload.command) {
        case 'play':
          if (lastScheduleEval.effectiveMode === 'custom_screen') {
            return ack?.({ ok: false, error: 'ขณะนี้อยู่ในโหมดหน้าจอข้อความ / นับถอยหลัง' });
          } else if (lastScheduleEval.effectiveMode === 'youtube_live') {
            store.state.playerState.isPlaying = true;
          } else if (
            !store.state.nowPlaying &&
            (getQueueList().length > 0 ||
              (store.state.settings.party?.autoDjEnabled === true &&
                (store.state.history || []).length > 0))
          ) {
            promoteNextSong(true, getActiveQueueKey());
          } else {
            store.state.playerState.isPlaying = true;
          }
          break;
        case 'pause':
          store.state.playerState.isPlaying = false;
          break;
        case 'skip':
          if (store.state.scheduleRuntime.waitingForSongEnd) {
            completeWaitingTransition();
            return ack?.({ ok: true });
          }
          if (lastScheduleEval.effectiveMode === 'custom_screen') {
            return ack?.({ ok: false, error: 'ขณะนี้อยู่ในโหมดหน้าจอข้อความ / นับถอยหลัง' });
          }
          promoteNextSong(true, getActiveQueueKey());
          break;
        case 'replay': {
          const activeVid = getActiveVideoId();
          if (activeVid) {
            store.state.playerState.isPlaying = true;
            store.state.playerState.playbackNonce += 1;
            lastPlayerProgress = {
              videoId: activeVid,
              currentTime: 0,
              duration:
                lastPlayerProgress.videoId === activeVid
                  ? lastPlayerProgress.duration
                  : 0,
              isLiveStream:
                lastPlayerProgress.videoId === activeVid
                  ? lastPlayerProgress.isLiveStream
                  : false,
            };
            io.emit('player:progress', lastPlayerProgress);
          }
          break;
        }
        case 'seek-live': {
          const activeVid = getActiveVideoId();
          if (!activeVid) {
            return ack?.({ ok: false, error: 'ไม่มีคลิปหรือไลฟ์สดที่กำลังเล่นอยู่' });
          }
          store.state.playerState.isPlaying = true;
          seekNonce += 1;
          io.emit('player:seek', {
            nonce: seekNonce,
            type: 'live',
            value: 0,
            videoId: activeVid,
          });
          store.save();
          broadcastState();
          return ack?.({ ok: true });
        }
        case 'seek-relative': {
          const activeVid = getActiveVideoId();
          if (!activeVid) {
            return ack?.({ ok: false, error: 'ไม่มีคลิปที่กำลังเล่นอยู่' });
          }
          if (
            lastPlayerProgress.videoId === activeVid &&
            lastPlayerProgress.isLiveStream
          ) {
            return ack?.({
              ok: false,
              error: 'ไลฟ์สดไม่สามารถกรอเวลาได้ (ใช้ปุ่ม กลับไปจุดสด แทน)',
            });
          }
          const delta = Number(payload.value);
          if (!Number.isFinite(delta)) {
            return ack?.({ ok: false, error: 'ค่าเวลาไม่ถูกต้อง' });
          }
          const clampedDelta = Math.max(-600, Math.min(600, Math.round(delta)));
          seekNonce += 1;
          io.emit('player:seek', {
            nonce: seekNonce,
            type: 'relative',
            value: clampedDelta,
            videoId: activeVid,
          });
          return ack?.({ ok: true });
        }
        case 'seek-to': {
          const activeVid = getActiveVideoId();
          if (!activeVid) {
            return ack?.({ ok: false, error: 'ไม่มีคลิปที่กำลังเล่นอยู่' });
          }
          if (
            lastPlayerProgress.videoId === activeVid &&
            lastPlayerProgress.isLiveStream
          ) {
            return ack?.({
              ok: false,
              error: 'ไลฟ์สดไม่สามารถกรอเวลาได้ (ใช้ปุ่ม กลับไปจุดสด แทน)',
            });
          }
          const target = Number(payload.value);
          if (!Number.isFinite(target) || target < 0) {
            return ack?.({ ok: false, error: 'เวลาปลายทางไม่ถูกต้อง' });
          }
          seekNonce += 1;
          io.emit('player:seek', {
            nonce: seekNonce,
            type: 'absolute',
            value: Math.floor(target),
            videoId: activeVid,
          });
          return ack?.({ ok: true });
        }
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
        case 'captions': {
          const val =
            payload.value && typeof payload.value === 'object' ? payload.value : {};
          if (typeof val.enabled === 'boolean') {
            store.state.playerState.captionsEnabled = val.enabled;
          }
          if (
            typeof val.lang === 'string' &&
            /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/i.test(val.lang.trim())
          ) {
            store.state.playerState.captionLang = val.lang.trim();
          }
          break;
        }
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

      const prevEval = lastScheduleEval;
      const prevLiveVideoId =
        prevEval.effectiveMode === 'youtube_live'
          ? prevEval.activeSlot?.youtubeVideoId || ''
          : '';
      const prevExtendedId = store.state.scheduleRuntime.extendedSlotId;
      const prevExtendedSlot = prevExtendedId
        ? store.state.schedule.find((s) => s.id === prevExtendedId)
        : null;

      store.state.schedule = sanitizeScheduleSlots(payload.slots);

      // Preserve active +N min extension ONLY if the extended slot still exists, is enabled, and kept its times
      const nextExtendedSlot = prevExtendedId
        ? store.state.schedule.find((s) => s.id === prevExtendedId && s.enabled !== false)
        : null;
      const keepExtension =
        Boolean(prevExtendedSlot && nextExtendedSlot) &&
        prevExtendedSlot.startTime === nextExtendedSlot.startTime &&
        prevExtendedSlot.endTime === nextExtendedSlot.endTime;
      if (!keepExtension) {
        store.state.scheduleRuntime.extendedSlotId = null;
        store.state.scheduleRuntime.extendMinutes = 0;
      }

      // Clean up dangling override if its target slot was removed
      if (
        store.state.scheduleRuntime.overrideMode === 'manual_slot' &&
        !store.state.schedule.some((s) => s.id === store.state.scheduleRuntime.manualSlotId)
      ) {
        store.state.scheduleRuntime.overrideMode = null;
        store.state.scheduleRuntime.manualSlotId = null;
      } else if (
        store.state.scheduleRuntime.overrideMode === 'hold' &&
        store.state.scheduleRuntime.holdSlotId &&
        !store.state.schedule.some((s) => s.id === store.state.scheduleRuntime.holdSlotId)
      ) {
        store.state.scheduleRuntime.overrideMode = null;
        store.state.scheduleRuntime.holdSlotId = null;
      }

      store.state.scheduleRuntime.waitingForSongEnd = false;
      store.state.scheduleRuntime.pendingSlotId = null;
      store.state.scheduleRuntime.waitingFromSlotId = null;
      lastScheduleEval = computeScheduleState(
        new Date(),
        store.state.schedule,
        store.state.scheduleRuntime
      );
      const prevSlotId = prevEval.activeSlot?.id || null;
      const nextSlotId = lastScheduleEval.activeSlot?.id || null;
      const nextLiveVideoId =
        lastScheduleEval.effectiveMode === 'youtube_live'
          ? lastScheduleEval.activeSlot?.youtubeVideoId || ''
          : '';
      const slotOrModeChanged =
        prevSlotId !== nextSlotId || prevEval.effectiveMode !== lastScheduleEval.effectiveMode;
      const liveVideoChanged = Boolean(nextLiveVideoId && prevLiveVideoId !== nextLiveVideoId);

      if (slotOrModeChanged || liveVideoChanged) {
        applyActivityQueueTransition(prevEval, lastScheduleEval);
        if (slotOrModeChanged) {
          io.emit('schedule:transition', {
            mode: lastScheduleEval.effectiveMode,
            slot: lastScheduleEval.activeSlot,
          });
        }
      }
      store.save();
      broadcastState();
      ack?.({ ok: true, schedule: store.state.schedule });
    });

    socket.on('schedule:toggle-enabled', (payload = {}, ack) => {
      const auth = isHostAuthorized(payload.pin, ip);
      if (!auth.ok) return ack?.({ ok: false, error: auth.error });

      const prevEnabled = Boolean(store.state.scheduleRuntime.enabled);
      store.state.scheduleRuntime.enabled =
        typeof payload.enabled === 'boolean'
          ? payload.enabled
          : !store.state.scheduleRuntime.enabled;
      if (!store.state.scheduleRuntime.enabled) {
        store.state.scheduleRuntime.overrideMode = null;
        store.state.scheduleRuntime.manualSlotId = null;
        store.state.scheduleRuntime.holdSlotId = null;
        store.state.scheduleRuntime.extendedSlotId = null;
        store.state.scheduleRuntime.extendMinutes = 0;
        store.state.scheduleRuntime.waitingForSongEnd = false;
        store.state.scheduleRuntime.pendingSlotId = null;
        store.state.scheduleRuntime.waitingFromSlotId = null;
      } else if (!prevEnabled && store.state.scheduleRuntime.overrideMode === 'manual_slot') {
        store.state.scheduleRuntime.overrideMode = null;
        store.state.scheduleRuntime.manualSlotId = null;
      }
      const prevEval = lastScheduleEval;
      lastScheduleEval = computeScheduleState(
        new Date(),
        store.state.schedule,
        store.state.scheduleRuntime
      );
      applyActivityQueueTransition(prevEval, lastScheduleEval);
      if (
        prevEval.activeSlot?.id !== lastScheduleEval.activeSlot?.id ||
        prevEval.effectiveMode !== lastScheduleEval.effectiveMode
      ) {
        io.emit('schedule:transition', {
          mode: lastScheduleEval.effectiveMode,
          slot: lastScheduleEval.activeSlot,
        });
      }
      store.save();
      broadcastState();
      ack?.({ ok: true });
    });

    socket.on('schedule:extend', (payload = {}, ack) => {
      const auth = isHostAuthorized(payload.pin, ip);
      if (!auth.ok) return ack?.({ ok: false, error: auth.error });

      if (store.state.scheduleRuntime.overrideMode) {
        return ack?.({ ok: false, error: 'กรุณากด "กลับสู่เวลาปกติ" ก่อนต่อเวลา' });
      }
      const prevEval = lastScheduleEval;
      const addMin = Math.min(120, Math.max(1, Number(payload.minutes) || 5));
      const targetSlot = lastScheduleEval.activeSlot;
      const targetSlotId = targetSlot?.id;
      if (!targetSlotId) {
        return ack?.({ ok: false, error: 'ไม่มีช่วงเวลาที่กำลังทำงานอยู่' });
      }

      const now = new Date();
      const nowSec = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
      const startSec = parseTimeToSeconds(targetSlot.startTime);
      const endSec = parseTimeToSeconds(targetSlot.endTime);
      let baseExtend =
        store.state.scheduleRuntime.extendedSlotId === targetSlotId
          ? Number(store.state.scheduleRuntime.extendMinutes) || 0
          : 0;

      if (
        store.state.scheduleRuntime.waitingForSongEnd &&
        startSec !== null &&
        endSec !== null
      ) {
        const baseDur = startSec < endSec ? endSec - startSec : 86400 - startSec + endSec;
        const elapsed = nowSec >= startSec ? nowSec - startSec : 86400 - startSec + nowSec;
        const overshootMin = Math.max(0, Math.ceil((elapsed - baseDur) / 60));
        baseExtend = Math.max(baseExtend, overshootMin);
      }

      store.state.scheduleRuntime.extendedSlotId = targetSlotId;
      store.state.scheduleRuntime.extendMinutes = Math.min(240, baseExtend + addMin);
      store.state.scheduleRuntime.waitingForSongEnd = false;
      store.state.scheduleRuntime.pendingSlotId = null;
      store.state.scheduleRuntime.waitingFromSlotId = null;

      lastScheduleEval = computeScheduleState(
        now,
        store.state.schedule,
        store.state.scheduleRuntime
      );
      if (
        prevEval.activeSlot?.id !== lastScheduleEval.activeSlot?.id ||
        prevEval.effectiveMode !== lastScheduleEval.effectiveMode
      ) {
        applyActivityQueueTransition(prevEval, lastScheduleEval);
        io.emit('schedule:transition', {
          mode: lastScheduleEval.effectiveMode,
          slot: lastScheduleEval.activeSlot,
        });
      }
      store.save();
      broadcastState();
      ack?.({ ok: true, extendedMinutes: store.state.scheduleRuntime.extendMinutes });
    });

    socket.on('schedule:override', (payload = {}, ack) => {
      const auth = isHostAuthorized(payload.pin, ip);
      if (!auth.ok) return ack?.({ ok: false, error: auth.error });

      if (payload.mode === 'manual_slot' && payload.slotId) {
        const cleanSlotId = sanitizeText(payload.slotId, 40);
        if (!store.state.schedule.some((s) => s.id === cleanSlotId)) {
          return ack?.({ ok: false, error: 'ไม่พบช่วงกิจกรรมที่เลือก' });
        }
        store.state.scheduleRuntime.overrideMode = 'manual_slot';
        store.state.scheduleRuntime.manualSlotId = cleanSlotId;
        store.state.scheduleRuntime.waitingForSongEnd = false;
        store.state.scheduleRuntime.pendingSlotId = null;
        store.state.scheduleRuntime.waitingFromSlotId = null;
      } else if (payload.mode === 'hold') {
        if (!store.state.scheduleRuntime.enabled) {
          return ack?.({ ok: false, error: 'กรุณาเปิดใช้ตารางกิจกรรมก่อนพักตาราง' });
        }
        store.state.scheduleRuntime.overrideMode = 'hold';
        store.state.scheduleRuntime.holdSlotId = lastScheduleEval.activeSlot?.id || null;
        store.state.scheduleRuntime.waitingForSongEnd = false;
        store.state.scheduleRuntime.pendingSlotId = null;
        store.state.scheduleRuntime.waitingFromSlotId = null;
      } else if (payload.mode === 'next_slot') {
        const target = lastScheduleEval.nextSlot;
        if (!target) return ack?.({ ok: false, error: 'ไม่มีช่วงเวลาถัดไป' });
        store.state.scheduleRuntime.overrideMode = 'manual_slot';
        store.state.scheduleRuntime.manualSlotId = target.id;
        store.state.scheduleRuntime.waitingForSongEnd = false;
        store.state.scheduleRuntime.pendingSlotId = null;
        store.state.scheduleRuntime.waitingFromSlotId = null;
      } else {
        return ack?.({ ok: false, error: 'โหมด override ไม่ถูกต้อง' });
      }

      const prevOverrideEval = lastScheduleEval;
      lastScheduleEval = computeScheduleState(
        new Date(),
        store.state.schedule,
        store.state.scheduleRuntime
      );
      applyActivityQueueTransition(prevOverrideEval, lastScheduleEval);
      store.save();
      if (
        prevOverrideEval.activeSlot?.id !== lastScheduleEval.activeSlot?.id ||
        prevOverrideEval.effectiveMode !== lastScheduleEval.effectiveMode
      ) {
        io.emit('schedule:transition', {
          mode: lastScheduleEval.effectiveMode,
          slot: lastScheduleEval.activeSlot,
        });
      }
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
      store.state.scheduleRuntime.waitingFromSlotId = null;
      const prevClearEval = lastScheduleEval;
      lastScheduleEval = computeScheduleState(
        new Date(),
        store.state.schedule,
        store.state.scheduleRuntime
      );
      applyActivityQueueTransition(prevClearEval, lastScheduleEval);
      store.save();
      if (
        prevClearEval.activeSlot?.id !== lastScheduleEval.activeSlot?.id ||
        prevClearEval.effectiveMode !== lastScheduleEval.effectiveMode
      ) {
        io.emit('schedule:transition', {
          mode: lastScheduleEval.effectiveMode,
          slot: lastScheduleEval.activeSlot,
        });
      }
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
      store.state.scheduleRuntime.manualSlotId = null;
      store.state.scheduleRuntime.holdSlotId = null;
      store.state.scheduleRuntime.extendedSlotId = null;
      store.state.scheduleRuntime.extendMinutes = 0;
      store.state.scheduleRuntime.waitingForSongEnd = false;
      store.state.scheduleRuntime.pendingSlotId = null;
      store.state.scheduleRuntime.waitingFromSlotId = null;
      const prevPresetEval = lastScheduleEval;
      lastScheduleEval = computeScheduleState(
        new Date(),
        store.state.schedule,
        store.state.scheduleRuntime
      );
      applyActivityQueueTransition(prevPresetEval, lastScheduleEval);
      store.save();
      if (
        prevPresetEval.activeSlot?.id !== lastScheduleEval.activeSlot?.id ||
        prevPresetEval.effectiveMode !== lastScheduleEval.effectiveMode
      ) {
        io.emit('schedule:transition', {
          mode: lastScheduleEval.effectiveMode,
          slot: lastScheduleEval.activeSlot,
        });
      }
      broadcastState();
      ack?.({ ok: true });
    });

    socket.on('settings:update', (payload = {}, ack) => {
      const auth = isHostAuthorized(payload.pin, ip);
      if (!auth.ok) return ack?.({ ok: false, error: auth.error });

      const s = store.state.settings;
      if (typeof payload.roomTitle === 'string') {
        s.roomTitle = sanitizeText(payload.roomTitle, 60) || 'Happy New Year 2027 • Party Karaoke';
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
      if (typeof payload.freeplayShowSongPopup === 'boolean') {
        s.freeplayShowSongPopup = payload.freeplayShowSongPopup;
      }
      if (typeof payload.lobbyFireworks === 'boolean') {
        s.lobbyFireworks = payload.lobbyFireworks;
      }
      if (['newyear', 'neon', 'cozy'].includes(payload.theme)) {
        s.theme = payload.theme;
      }
      if (payload.party && typeof payload.party === 'object') {
        const prevAutoDj = Boolean(s.party?.autoDjEnabled);
        s.party = {
          ...(s.party || {
            reactionsEnabled: true,
            soundboardEnabled: true,
            reactionCooldownEnabled: true,
          }),
          ...(typeof payload.party.reactionsEnabled === 'boolean'
            ? { reactionsEnabled: payload.party.reactionsEnabled }
            : {}),
          ...(typeof payload.party.soundboardEnabled === 'boolean'
            ? { soundboardEnabled: payload.party.soundboardEnabled }
            : {}),
          ...(typeof payload.party.reactionCooldownEnabled === 'boolean'
            ? { reactionCooldownEnabled: payload.party.reactionCooldownEnabled }
            : {}),
          ...(typeof payload.party.photosEnabled === 'boolean'
            ? { photosEnabled: payload.party.photosEnabled }
            : {}),
          ...(typeof payload.party.autoDjEnabled === 'boolean'
            ? { autoDjEnabled: payload.party.autoDjEnabled }
            : {}),
          ...(typeof payload.party.upNextBannerEnabled === 'boolean'
            ? { upNextBannerEnabled: payload.party.upNextBannerEnabled }
            : {}),
        };
        if (
          !prevAutoDj &&
          s.party.autoDjEnabled === true &&
          lastScheduleEval.effectiveMode === 'karaoke' &&
          !store.state.nowPlaying &&
          getQueueList(getActiveQueueKey()).length === 0 &&
          (store.state.history || []).length > 0
        ) {
          promoteNextSong(true, getActiveQueueKey());
        }
      }
      if (typeof payload.lobbyBg === 'string') {
        const bg = sanitizeText(payload.lobbyBg, 200);
        const allowedPresets = new Set([
          '/assets/ny-stage-backdrop.jpg',
          '/assets/ny-countdown-backdrop.jpg',
          'gradient',
        ]);
        if (
          allowedPresets.has(bg) ||
          /^\/uploads\/[A-Za-z0-9_-]+\.(png|jpg|webp)$/.test(bg)
        ) {
          s.lobbyBg = bg;
        }
      }
      if (payload.voice && typeof payload.voice === 'object') {
        const rate = clampNum(payload.voice.rate, 0.6, 1.5, 2);
        const pitch = clampNum(payload.voice.pitch, 0.6, 1.4, 2);
        const volume = clampNum(payload.voice.volume, 0.1, 1.0, 2);
        const duckVolume = clampNum(payload.voice.duckVolume, 0, 50, 0);
        s.voice = {
          ...s.voice,
          ...(typeof payload.voice.enabled === 'boolean'
            ? { enabled: payload.voice.enabled }
            : {}),
          ...(typeof payload.voice.announceWarnings === 'boolean'
            ? { announceWarnings: payload.voice.announceWarnings }
            : {}),
          ...(typeof payload.voice.announceCountdown10 === 'boolean'
            ? { announceCountdown10: payload.voice.announceCountdown10 }
            : {}),
          ...(typeof payload.voice.announceNextSong === 'boolean'
            ? { announceNextSong: payload.voice.announceNextSong }
            : {}),
          ...(typeof payload.voice.voiceURI === 'string'
            ? { voiceURI: sanitizeText(payload.voice.voiceURI, 160) }
            : {}),
          ...(rate !== null ? { rate } : {}),
          ...(pitch !== null ? { pitch } : {}),
          ...(volume !== null ? { volume } : {}),
          ...(duckVolume !== null ? { duckVolume } : {}),
          ...(typeof payload.voice.chimeEnabled === 'boolean'
            ? { chimeEnabled: payload.voice.chimeEnabled }
            : {}),
        };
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
        store.state.scheduleRuntime.waitingFromSlotId = null;
        store.save();
      } else {
        const realEval = computeScheduleState(
          now,
          store.state.schedule,
          store.state.scheduleRuntime
        );
        const finishingSlot =
          store.state.schedule.find(
            (s) => s.id === store.state.scheduleRuntime.waitingFromSlotId
          ) || prev.activeSlot;
        lastScheduleEval = {
          ...realEval,
          effectiveMode: 'karaoke',
          activeSlot: finishingSlot,
          nextSlot: realEval.activeSlot || null,
          nextTransitionTitle: realEval.activeSlot?.title || 'โหมดเล่นเพลงอิสระ',
          remainingSeconds: 0,
          secondsUntilNext: 0,
          warningLevel: null,
          waitingForSongEnd: true,
          pendingSlotId: realEval.activeSlot?.id || null,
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
        !store.state.nowPlaying.isAutoDj &&
        store.state.playerState.isPlaying === true &&
        store.state.playerState.tvConnected &&
        (next.effectiveMode !== 'karaoke' || nextSlotId !== prevSlotId);

      if (shouldWaitForSongEnd) {
        store.state.scheduleRuntime.waitingForSongEnd = true;
        store.state.scheduleRuntime.pendingSlotId = nextSlotId;
        store.state.scheduleRuntime.waitingFromSlotId = prevSlotId;
        store.save();
        lastScheduleEval = {
          ...next,
          effectiveMode: 'karaoke',
          activeSlot: prev.activeSlot,
          nextSlot: next.activeSlot || null,
          nextTransitionTitle: next.activeSlot?.title || 'โหมดเล่นเพลงอิสระ',
          remainingSeconds: 0,
          secondsUntilNext: 0,
          warningLevel: null,
          waitingForSongEnd: true,
          pendingSlotId: nextSlotId,
        };
        broadcastState();
        io.emit('schedule:tick', lastScheduleEval);
        return lastScheduleEval;
      }

      applyActivityQueueTransition(prev, next);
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
      return new Promise((resolve, reject) => {
        const onError = (err) => {
          server.off('listening', onListening);
          reject(err);
        };
        const onListening = () => {
          server.off('error', onError);
          resolve({ port: getActualPort(), urls: getNetworkUrls() });
        };
        server.once('error', onError);
        server.once('listening', onListening);
        server.listen(port, '0.0.0.0');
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
  instance
    .start()
    .then(({ port, urls }) => {
      console.log('');
      console.log('====================================================');
      console.log('  Party Karaoke & Auto-Schedule TV พร้อมใช้งานแล้ว!');
      console.log('====================================================');
      console.log(`  จอทีวี (TV):        http://localhost:${port}/tv`);
      console.log(`  มือถือ Wi-Fi (LAN):  ${urls.lanUrl}`);
      if (urls.tailscaleUrl) {
        console.log(`  มือถือ Tailscale:    ${urls.tailscaleUrl}`);
      }
      console.log('====================================================');
      console.log('');
    })
    .catch((err) => {
      if (err?.code === 'EADDRINUSE') {
        console.error(
          `[ERROR] EADDRINUSE: พอร์ต ${process.env.PORT || 3456} ถูกใช้งานอยู่แล้ว`
        );
      } else {
        console.error('[ERROR] ไม่สามารถเริ่มเซิร์ฟเวอร์ได้:', err?.message || err);
      }
      process.exit(1);
    });

  const shutdown = async () => {
    await instance.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
