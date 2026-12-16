import fs from 'node:fs';
import path from 'node:path';
import { nanoid } from 'nanoid';
import { sortSlotsByPartyTime } from './scheduler.js';

export function getNewYearPreset() {
  return [
    {
      id: 'slot-ny-1',
      title: 'รอบอุ่นเครื่อง • เพลงชิล & MV',
      startTime: '20:00',
      endTime: '22:00',
      mode: 'karaoke',
      transitionMode: 'finish_song',
      youtubeUrl: '',
      youtubeVideoId: '',
      screenTitle: '',
      screenSubtitle: '',
      screenBgImage: '',
      countdownMode: 'clock',
      countdownTargetTime: '22:00',
      siriMessage: '',
      showSongPopup: true,
      enabled: true,
    },
    {
      id: 'slot-ny-2',
      title: 'คาราโอเกะเดือดก่อนเคาน์ดาวน์',
      startTime: '22:00',
      endTime: '23:50',
      mode: 'karaoke',
      transitionMode: 'hard_cut',
      youtubeUrl: '',
      youtubeVideoId: '',
      screenTitle: '',
      screenSubtitle: '',
      screenBgImage: '',
      countdownMode: 'clock',
      countdownTargetTime: '23:50',
      siriMessage: '',
      showSongPopup: true,
      enabled: true,
    },
    {
      id: 'slot-ny-3',
      title: 'เคาน์ดาวน์ดูพลุ 2027',
      startTime: '23:50',
      endTime: '00:15',
      mode: 'youtube_live',
      transitionMode: 'hard_cut',
      youtubeUrl: '',
      youtubeVideoId: '',
      screenTitle: 'สวัสดีปีใหม่ 2027',
      screenSubtitle: 'ขอให้ทุกคนมีความสุขตลอดปี!',
      screenBgImage: '',
      countdownMode: 'target',
      countdownTargetTime: '00:00',
      siriMessage: '',
      showSongPopup: true,
      enabled: true,
    },
    {
      id: 'slot-ny-4',
      title: 'Afterparty ฉลองปีใหม่',
      startTime: '00:15',
      endTime: '02:30',
      mode: 'karaoke',
      transitionMode: 'finish_song',
      youtubeUrl: '',
      youtubeVideoId: '',
      screenTitle: '',
      screenSubtitle: '',
      screenBgImage: '',
      countdownMode: 'clock',
      countdownTargetTime: '02:30',
      siriMessage: '',
      showSongPopup: true,
      enabled: true,
    },
  ];
}

export function getCasualPartyPreset() {
  return [
    {
      id: `slot-${nanoid(6)}`,
      title: 'เปิดวงปาร์ตี้ MV & คาราโอเกะ',
      startTime: '19:00',
      endTime: '22:00',
      mode: 'karaoke',
      transitionMode: 'finish_song',
      youtubeUrl: '',
      youtubeVideoId: '',
      screenTitle: '',
      screenSubtitle: '',
      screenBgImage: '',
      countdownMode: 'clock',
      countdownTargetTime: '22:00',
      siriMessage: '',
      showSongPopup: true,
      enabled: true,
    },
    {
      id: `slot-${nanoid(6)}`,
      title: 'พักเบรคเติมน้ำเติมของกิน',
      startTime: '22:00',
      endTime: '22:15',
      mode: 'custom_screen',
      transitionMode: 'hard_cut',
      youtubeUrl: '',
      youtubeVideoId: '',
      screenTitle: 'พักเบรค 15 นาที',
      screenSubtitle: 'เติมน้ำ เข้าห้องน้ำ แล้วกลับมาลุยต่อ!',
      screenBgImage: '',
      countdownMode: 'slot_end',
      countdownTargetTime: '22:15',
      siriMessage: '',
      showSongPopup: true,
      enabled: true,
    },
    {
      id: `slot-${nanoid(6)}`,
      title: 'คาราโอเกะรอบดึก',
      startTime: '22:15',
      endTime: '01:00',
      mode: 'karaoke',
      transitionMode: 'finish_song',
      youtubeUrl: '',
      youtubeVideoId: '',
      screenTitle: '',
      screenSubtitle: '',
      screenBgImage: '',
      countdownMode: 'clock',
      countdownTargetTime: '01:00',
      siriMessage: '',
      showSongPopup: true,
      enabled: true,
    },
  ];
}

export function createDefaultState() {
  return {
    queues: {
      freeplay: [],
    },
    history: [],
    nowPlaying: null,
    playerState: {
      isPlaying: false,
      volume: 85,
      showQrOnTv: false,
      tvConnected: false,
      lastError: null,
      playbackNonce: 0,
      captionsEnabled: false,
      captionLang: 'th',
    },
    schedule: getNewYearPreset(),
    scheduleRuntime: {
      enabled: false,
      overrideMode: null,
      manualSlotId: null,
      holdSlotId: null,
      extendedSlotId: null,
      extendMinutes: 0,
      waitingForSongEnd: false,
      pendingSlotId: null,
      waitingFromSlotId: null,
    },
    settings: {
      roomTitle: 'Happy New Year 2027 • Party Karaoke',
      hostPin: '1234',
      pinEnabled: true,
      networkMode: 'lan',
      customHost: '',
      freeplayShowSongPopup: true,
      lobbyBg: '/assets/ny-stage-backdrop.jpg',
      lobbyFireworks: true,
      theme: 'newyear',
      party: {
        reactionsEnabled: true,
        soundboardEnabled: true,
        reactionCooldownEnabled: true,
        photosEnabled: true,
        autoDjEnabled: false,
        upNextBannerEnabled: true,
      },
      voice: {
        enabled: true,
        announceWarnings: true,
        announceCountdown10: true,
        announceNextSong: false,
        voiceURI: '',
        rate: 0.96,
        pitch: 1.02,
        volume: 1.0,
        duckVolume: 25,
        chimeEnabled: true,
      },
    },
  };
}

export class StateStore {
  constructor(dataFilePath) {
    this.dataFilePath = dataFilePath;
    this.dataDir = path.dirname(dataFilePath);
    this.uploadsDir = path.join(this.dataDir, 'uploads');
    fs.mkdirSync(this.dataDir, { recursive: true });
    fs.mkdirSync(this.uploadsDir, { recursive: true });
    this.state = this.load();
  }

  load() {
    const defaults = createDefaultState();
    try {
      if (!fs.existsSync(this.dataFilePath)) {
        this.writeAtomic(defaults);
        return defaults;
      }
      const raw = fs.readFileSync(this.dataFilePath, 'utf8');
      const parsed = JSON.parse(raw);

      // Migrate legacy flat queue[] -> queues.freeplay
      let queues = { freeplay: [] };
      if (parsed.queues && typeof parsed.queues === 'object') {
        queues = { freeplay: [], ...parsed.queues };
      } else if (Array.isArray(parsed.queue)) {
        queues = { freeplay: parsed.queue };
      }

      const validThemes = new Set(['newyear', 'neon', 'cozy']);
      const loadedTheme = validThemes.has(parsed.settings?.theme)
        ? parsed.settings.theme
        : defaults.settings.theme;

      return {
        queues,
        history: Array.isArray(parsed.history) ? parsed.history.slice(0, 50) : [],
        nowPlaying: parsed.nowPlaying || null,
        playerState: {
          ...defaults.playerState,
          ...(parsed.playerState || {}),
          tvConnected: false,
          lastError: null,
        },
        schedule: sortSlotsByPartyTime(
          (Array.isArray(parsed.schedule) ? parsed.schedule : defaults.schedule).map(
            (s) => ({
              ...s,
              siriMessage: typeof s?.siriMessage === 'string' ? s.siriMessage : '',
              showSongPopup: s?.showSongPopup !== false,
            })
          )
        ),
        scheduleRuntime: {
          ...defaults.scheduleRuntime,
          ...(parsed.scheduleRuntime || {}),
          waitingForSongEnd: false,
          pendingSlotId: null,
          waitingFromSlotId: null,
        },
        settings: {
          ...defaults.settings,
          ...(parsed.settings || {}),
          theme: loadedTheme,
          party: {
            ...defaults.settings.party,
            ...(parsed.settings?.party || {}),
          },
          voice: {
            ...defaults.settings.voice,
            ...(parsed.settings?.voice || {}),
          },
        },
      };
    } catch {
      this.writeAtomic(defaults);
      return defaults;
    }
  }

  writeAtomic(data) {
    const tmpPath = `${this.dataFilePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.dataFilePath);
  }

  save() {
    this.writeAtomic(this.state);
  }
}
