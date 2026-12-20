import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CalendarClock,
  Clock,
  Dices,
  ExternalLink,
  History,
  ListMusic,
  Lock,
  Maximize2,
  Megaphone,
  Minimize2,
  Music2,
  Pause,
  Play,
  Plus,
  QrCode,
  Radio,
  RotateCcw,
  Settings,
  SkipForward,
  Sparkles,
  Trash2,
  Trophy,
  Unlock,
  Volume2,
  X,
} from 'lucide-react';
import { ActivitySelector } from '../components/ActivitySelector.jsx';
import { AnnounceModal } from '../components/AnnounceModal.jsx';
import { CaptionMenuButton } from '../components/CaptionMenuButton.jsx';
import { FireworksCanvas } from '../components/FireworksCanvas.jsx';
import { PartyPhotoOverlay } from '../components/PartyPhotoOverlay.jsx';
import { PartyReactionsOverlay } from '../components/PartyReactionsOverlay.jsx';
import { PlaybackSeekControls } from '../components/PlaybackSeekControls.jsx';
import { QrCodeBox } from '../components/QrCodeBox.jsx';
import { SchedulePanel } from '../components/SchedulePanel.jsx';
import { SettingsPanel } from '../components/SettingsPanel.jsx';
import { SongSearchBox } from '../components/SongSearchBox.jsx';
import { SpinWheelPanel } from '../components/SpinWheelPanel.jsx';
import { TvSpinWheelOverlay } from '../components/TvSpinWheelOverlay.jsx';
import { TvUpNextBanner } from '../components/TvUpNextBanner.jsx';
import { TvWrappedOverlay } from '../components/TvWrappedOverlay.jsx';
import { YouTubeStage } from '../components/YouTubeStage.jsx';
import { useKaraokeSocket } from '../hooks/useKaraokeSocket.js';
import { getTargetCountdownSeconds, isSlotPassedInPartyDay } from '../utils/partyTime.js';
import { isAudioUnlocked, unlockAudioEngine } from '../utils/audioEngine.js';
import { playPartySfx } from '../utils/partySfx.js';
import {
  normalizeVoiceSettings,
  playChime,
  refreshAvailableThaiVoices,
  speakCountdownDigit,
  speakThai,
  subscribeVoicesChanged,
} from '../utils/siriVoice.js';

function isRawIpHostname(hostname) {
  if (!hostname) return false;
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname) || hostname.includes(':');
}

function isLoopbackHostname(hostname) {
  if (!hostname) return false;
  const h = String(hostname).toLowerCase();
  return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]';
}

function getEmbedErrorHeading(embedError) {
  if (embedError?.tooManyErrors) return 'พบคลิปเล่นไม่ได้ติดกัน 3 เพลง';
  const code = Number(embedError?.code);
  if (code === 5) return 'เครื่องเล่น HTML5 ของ YouTube ขัดข้อง';
  if (code === 100) return 'ไม่พบคลิปนี้หรือถูกตั้งเป็นส่วนตัว';
  return 'คลิปนี้เล่นแบบฝังนอก YouTube ไม่ได้';
}

function formatTimer(totalSeconds) {
  if (totalSeconds === null || totalSeconds === undefined) return '';
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (h > 0) return `${pad(h)}:${pad(m)}:${pad(s)}`;
  return `${pad(m)}:${pad(s)}`;
}

export function TvPage() {
  const {
    connected,
    state,
    scheduleState,
    toast,
    showToast,
    testCountdownEvent,
    clearTestCountdownEvent,
    transitionEvent,
    clearTransitionEvent,
    hostPin,
    clientId,
    isLocalHost,
    sessionInfoLoaded,
    isHostUnlocked,
    logoutHost,
    addSong,
    removeSong,
    reorderQueue,
    playNext,
    moveToBottom,
    clearQueue,
    sendPlayerCmd,
    saveSchedule,
    toggleScheduleEnabled,
    extendSchedule,
    overrideSchedule,
    clearOverride,
    loadPreset,
    updateSettings,
    verifyPin,
    triggerTestCountdown,
    emitTvSongEnded,
    emitTvSongError,
    emitTvToggleQr,
    emitTvProgress,
    emitTvCaptionTracks,
    emitTvVoices,
    tvVoices,
    serverVoices,
    refreshVoices,
    voiceRefreshSeq,
    testVoiceEvent,
    triggerTestVoice,
    clearTestVoiceEvent,
    playerProgress,
    captionTracks,
    seekCommand,
    announceEvent,
    clearAnnounceEvent,
    reactionEvent,
    clearReactionEvent,
    sendAnnouncement,
    clearHistory,
    addSongBatch,
    spinWheelEvent,
    clearSpinWheelEvent,
    closeSpinEvent,
    clearCloseSpinEvent,
    wrappedEvent,
    clearWrappedEvent,
    photoEvent,
    clearPhotoEvent,
    triggerSpinWheel,
  } = useKaraokeSocket({ isTv: true });

  const [drawer, setDrawer] = useState(null); // null | 'queue' | 'schedule' | 'settings'
  const [drawerQueueTab, setDrawerQueueTab] = useState('queue'); // 'queue' | 'history'
  const [selectedQueueKey, setSelectedQueueKey] = useState('freeplay');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [liveBadgeVisible, setLiveBadgeVisible] = useState(true);
  const [embedError, setEmbedError] = useState(null);
  const [siriDucking, setSiriDucking] = useState(false);
  const [songPopup, setSongPopup] = useState(null);
  const [popupDucking, setPopupDucking] = useState(false);
  const [announcePopup, setAnnouncePopup] = useState(null);
  const [announceDucking, setAnnounceDucking] = useState(false);
  const [floatingReactions, setFloatingReactions] = useState([]);
  const [activePhoto, setActivePhoto] = useState(null);
  const [activeSpin, setActiveSpin] = useState(null);
  const [showWrapped, setShowWrapped] = useState(false);
  const [showAnnounceModal, setShowAnnounceModal] = useState(false);
  const [showSpinModal, setShowSpinModal] = useState(false);
  const [duplicateConfirm, setDuplicateConfirm] = useState(null);
  const [showPinModal, setShowPinModal] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [pendingDrawer, setPendingDrawer] = useState(null);
  const [siriResetNonce, setSiriResetNonce] = useState(0);
  const [activityPausedForSiri, setActivityPausedForSiri] = useState(false);
  const [audioUnlocked, setAudioUnlocked] = useState(() => isAudioUnlocked());

  // Test Countdown (10..1 -> 0 celebration)
  const [testCountdown, setTestCountdown] = useState(null); // { title, siriMessage, seconds }
  const [welcomeSplash, setWelcomeSplash] = useState(null); // { title, siriMessage }

  const lastSpokenWarningRef = useRef('');
  const lastSpokenDigitRef = useRef(null);
  const lastPopupKeyRef = useRef(null);
  const prevActiveKeyRef = useRef(null);
  const popupCleanupRef = useRef(null);
  const welcomeCleanupRef = useRef(null);
  const announceCleanupRef = useRef(null);
  const testVoiceCleanupRef = useRef(null);
  const warningSpeechCleanupRef = useRef(null);
  const countdownSpeechCleanupRef = useRef(null);
  const siriTokenRef = useRef(0);
  const photoTimerRef = useRef(null);
  const reactionTimersRef = useRef(new Set());
  const consecutiveErrorsRef = useRef(0);
  const volumeThrottleRef = useRef(0);
  const volumeCommitTimerRef = useRef(null);
  const latestRef = useRef({});
  const [draftVolume, setDraftVolume] = useState(null);

  const effectiveMode = scheduleState?.effectiveMode || 'karaoke';
  const activeSlot = scheduleState?.activeSlot || null;
  const nextSlot = scheduleState?.nextSlot || null;
  const nowPlaying = state?.nowPlaying || null;
  const activeQueueKey = state?.activeQueueKey || 'freeplay';
  const queues = state?.queues || { freeplay: [] };
  const activeQueue = queues[activeQueueKey] || [];
  const selectedQueue = queues[selectedQueueKey] || [];
  const history = state?.history || [];
  const nextSong = activeQueue[0] || null;
  const showQrOnTv = Boolean(state?.playerState?.showQrOnTv);
  const captionsEnabled = Boolean(state?.playerState?.captionsEnabled);
  const captionLang = state?.playerState?.captionLang || 'th';
  const joinUrl = state?.network?.activeUrl || window.location.origin;

  const voiceCfg = state?.settings?.voice || {
    enabled: true,
    announceWarnings: true,
    announceCountdown10: true,
    announceNextSong: false,
  };
  const voiceOpts = normalizeVoiceSettings(voiceCfg);

  const willWaitForSongEnd =
    effectiveMode === 'karaoke' &&
    activeSlot?.transitionMode === 'finish_song' &&
    Boolean(nowPlaying && !nowPlaying.isAutoDj) &&
    Boolean(state?.playerState?.isPlaying);
  const countdownRemaining =
    scheduleState?.enabled && !scheduleState?.waitingForSongEnd
      ? scheduleState?.remainingSeconds ?? scheduleState?.secondsUntilNext ?? null
      : null;
  const isRealCountdown10 =
    scheduleState?.enabled &&
    !scheduleState?.waitingForSongEnd &&
    !willWaitForSongEnd &&
    scheduleState?.warningLevel === '10sec' &&
    countdownRemaining !== null &&
    countdownRemaining >= 1 &&
    countdownRemaining <= 10;

  latestRef.current = {
    voiceCfg,
    activeSlot,
    scheduleEnabled: Boolean(scheduleState?.enabled),
    scheduleOverridden: Boolean(scheduleState?.isOverridden),
    freeplayShowSongPopup: state?.settings?.freeplayShowSongPopup !== false,
  };

  // Unlock shared WebAudio + SpeechSynthesis on first user interaction anywhere on TV
  useEffect(() => {
    if (audioUnlocked) return;
    const tryUnlock = async () => {
      const ok = await unlockAudioEngine();
      if (ok) setAudioUnlocked(true);
    };
    window.addEventListener('pointerdown', tryUnlock, { passive: true });
    window.addEventListener('keydown', tryUnlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', tryUnlock);
      window.removeEventListener('keydown', tryUnlock);
    };
  }, [audioUnlocked]);

  const createSiriCallbacks = (onEndExtra, onCancelExtra) => {
    const token = ++siriTokenRef.current;
    return {
      onStart: () => {
        if (siriTokenRef.current === token) setSiriDucking(true);
      },
      onEnd: () => {
        if (siriTokenRef.current === token) setSiriDucking(false);
        onEndExtra?.();
      },
      onCancel: () => {
        if (siriTokenRef.current === token) setSiriDucking(false);
        onCancelExtra?.();
      },
    };
  };

  // Cleanup timers/speech ONLY on TvPage unmount
  useEffect(() => {
    const rTimers = reactionTimersRef.current;
    return () => {
      popupCleanupRef.current?.();
      welcomeCleanupRef.current?.();
      announceCleanupRef.current?.();
      testVoiceCleanupRef.current?.();
      warningSpeechCleanupRef.current?.();
      countdownSpeechCleanupRef.current?.();
      if (photoTimerRef.current) clearTimeout(photoTimerRef.current);
      if (volumeCommitTimerRef.current) clearTimeout(volumeCommitTimerRef.current);
      for (const t of rTimers) clearTimeout(t);
      rTimers.clear();
    };
  }, []);

  // Report available Thai TTS voices on this TV device to the Server (for Host Remote dropdown)
  useEffect(() => {
    if (!connected) return undefined;
    return subscribeVoicesChanged((voices) => {
      emitTvVoices(voices);
    });
  }, [connected, emitTvVoices]);

  useEffect(() => {
    if (!connected || voiceRefreshSeq <= 0) return;
    emitTvVoices(refreshAvailableThaiVoices());
  }, [connected, voiceRefreshSeq, emitTvVoices]);

  // Handle Host Test Voice triggered from Settings (speaks on TV with current settings)
  useEffect(() => {
    if (!testVoiceEvent) return;
    const msg = testVoiceEvent.message;
    clearTestVoiceEvent();
    if (!msg) return;
    testVoiceCleanupRef.current?.();
    testVoiceCleanupRef.current = null;
    const { voiceCfg: vCfg } = latestRef.current;
    const opts = normalizeVoiceSettings(vCfg);
    testVoiceCleanupRef.current = speakThai(msg, {
      ...opts,
      chime: opts.chimeEnabled ? 'notice' : null,
      ...createSiriCallbacks(),
    });
  }, [testVoiceEvent, clearTestVoiceEvent]);

  // Handle Host Megaphone Announcement (Dims video + duckVolume + Siri reads message)
  useEffect(() => {
    if (!announceEvent) return;
    const msg = announceEvent.message;
    clearAnnounceEvent();
    if (!msg) return;

    announceCleanupRef.current?.();
    announceCleanupRef.current = null;

    setAnnouncePopup({ id: announceEvent.id, message: msg });
    setAnnounceDucking(true);

    let aborted = false;
    let closeTimer = null;
    let safetyTimer = null;
    let cancelSpeech = () => {};
    const { voiceCfg: vCfg } = latestRef.current;
    const opts = normalizeVoiceSettings(vCfg);

    const dismiss = () => {
      if (closeTimer) {
        clearTimeout(closeTimer);
        closeTimer = null;
      }
      if (safetyTimer) {
        clearTimeout(safetyTimer);
        safetyTimer = null;
      }
      announceCleanupRef.current = null;
      setAnnouncePopup(null);
      setAnnounceDucking(false);
    };

    safetyTimer = setTimeout(() => {
      if (!aborted) dismiss();
    }, 25000);

    if (vCfg.enabled) {
      const startedAt = Date.now();
      const scheduleClose = () => {
        if (aborted) return;
        if (closeTimer) clearTimeout(closeTimer);
        const elapsed = Date.now() - startedAt;
        const waitMs = Math.max(900, 2800 - elapsed);
        closeTimer = setTimeout(dismiss, waitMs);
      };
      cancelSpeech = speakThai(`ประกาศจากผู้จัดงาน, ${msg}`, {
        ...opts,
        chime: opts.chimeEnabled ? 'notice' : null,
        ...createSiriCallbacks(scheduleClose, scheduleClose),
      });
    } else {
      closeTimer = setTimeout(dismiss, 5000);
    }

    announceCleanupRef.current = () => {
      aborted = true;
      if (closeTimer) clearTimeout(closeTimer);
      if (safetyTimer) clearTimeout(safetyTimer);
      cancelSpeech();
    };
  }, [announceEvent, clearAnnounceEvent]);

  // Handle Live Party Reactions & Soundboard SFX
  useEffect(() => {
    if (!reactionEvent) return;
    const ev = reactionEvent;
    clearReactionEvent();

    if (ev.sfx && state?.settings?.party?.soundboardEnabled !== false) {
      playPartySfx(ev.sfx);
    }
    const sfxBadges = {
      applause: '👏 ปรบมือ',
      airhorn: '🎺 แตรปาร์ตี้',
      firework: '🎆 พลุ',
      cheer: '🎉 เฮ!',
    };
    const visualEmoji =
      ev.emoji || (ev.sfx && state?.settings?.party?.soundboardEnabled !== false ? sfxBadges[ev.sfx] : '');
    if (visualEmoji && state?.settings?.party?.reactionsEnabled !== false) {
      const offsetRight = Math.floor(Math.random() * 110);
      const item = {
        id: ev.id || `${Date.now()}-${Math.random()}`,
        emoji: visualEmoji,
        senderName: ev.senderName || '',
        offsetRight,
      };
      setFloatingReactions((prev) => [...prev.slice(-14), item]);
      const rTimer = setTimeout(() => {
        reactionTimersRef.current.delete(rTimer);
        setFloatingReactions((prev) => prev.filter((r) => r.id !== item.id));
      }, 3200);
      reactionTimersRef.current.add(rTimer);
    }
  }, [
    reactionEvent,
    clearReactionEvent,
    state?.settings?.party?.reactionsEnabled,
    state?.settings?.party?.soundboardEnabled,
  ]);

  // Handle Party Photo Polaroid (bottom-left for 6.2s without clearing timer on clearPhotoEvent)
  useEffect(() => {
    if (!photoEvent) return;
    const ev = photoEvent;
    clearPhotoEvent();
    setActivePhoto(ev);
    if (photoTimerRef.current) clearTimeout(photoTimerRef.current);
    photoTimerRef.current = setTimeout(() => {
      photoTimerRef.current = null;
      setActivePhoto((curr) => (curr?.id === ev.id ? null : curr));
    }, 6200);
  }, [photoEvent, clearPhotoEvent]);

  // Handle Spin Wheel Event
  useEffect(() => {
    if (!spinWheelEvent) return;
    setActiveSpin(spinWheelEvent);
    clearSpinWheelEvent();
  }, [spinWheelEvent, clearSpinWheelEvent]);

  // Handle Remote Host Close Spin Wheel Event
  useEffect(() => {
    if (!closeSpinEvent) return;
    setActiveSpin(null);
    clearCloseSpinEvent();
  }, [closeSpinEvent, clearCloseSpinEvent]);

  // Handle Party Wrapped Showcase Event
  useEffect(() => {
    if (!wrappedEvent) return;
    setShowWrapped(true);
    clearWrappedEvent();
  }, [wrappedEvent, clearWrappedEvent]);

  // Keep selectedQueueKey synced with activeQueueKey and non-passed slots
  useEffect(() => {
    const validKeys = new Set(
      (state?.schedule || [])
        .filter(
          (s) =>
            s.enabled !== false &&
            s.mode === 'karaoke' &&
            !isSlotPassedInPartyDay(s, scheduleState?.nowClock, activeQueueKey)
        )
        .map((s) => s.id)
    );
    if (activeQueueKey === 'freeplay') validKeys.add('freeplay');

    if (prevActiveKeyRef.current !== activeQueueKey || !validKeys.has(selectedQueueKey)) {
      prevActiveKeyRef.current = activeQueueKey;
      setSelectedQueueKey(activeQueueKey);
    }
  }, [activeQueueKey, state?.schedule, scheduleState?.nowClock, selectedQueueKey]);

  useEffect(() => {
    if (drawer === 'queue') {
      setSelectedQueueKey(activeQueueKey);
    }
  }, [drawer, activeQueueKey]);

  // Clear embedError when song or live video changes
  useEffect(() => {
    setEmbedError(null);
  }, [nowPlaying?.videoId, nowPlaying?.id, effectiveMode, activeSlot?.id, activeSlot?.youtubeVideoId]);

  // Big Center-Screen Pop-up + Dimmer + 25% Ducking (Karaoke Songs & YouTube Live/Linked Videos)
  useEffect(() => {
    // 1. YouTube Live / Linked Video Mode Pop-up (plays video dimmed & ducked behind, NO requester name)
    if (effectiveMode === 'youtube_live' && activeSlot) {
      if (welcomeSplash || testCountdown || isRealCountdown10) {
        return;
      }
      const liveKey = `live:${activeSlot.id}:${activeSlot.youtubeVideoId || ''}`;
      if (lastPopupKeyRef.current === liveKey) return;
      lastPopupKeyRef.current = liveKey;

      popupCleanupRef.current?.();
      popupCleanupRef.current = null;

      if (activeSlot.showSongPopup === false) {
        setSongPopup(null);
        setPopupDucking(false);
        return;
      }

      const customMsg = activeSlot.siriMessage || '';
      const thumb = activeSlot.youtubeVideoId
        ? `https://i.ytimg.com/vi/${activeSlot.youtubeVideoId}/hqdefault.jpg`
        : '';

      setSongPopup({
        id: liveKey,
        badge: 'เริ่มถ่ายทอดสด / คลิปพิเศษ!',
        title: activeSlot.title,
        singerName: '',
        showRequester: false,
        thumbnail: thumb,
        siriMessage: customMsg,
      });
      setPopupDucking(true);

      let aborted = false;
      let closeTimer = null;
      let safetyTimer = null;
      let cancelSpeech = () => {};
      const { voiceCfg: vCfg } = latestRef.current;
      const opts = normalizeVoiceSettings(vCfg);

      const dismiss = () => {
        if (closeTimer) {
          clearTimeout(closeTimer);
          closeTimer = null;
        }
        if (safetyTimer) {
          clearTimeout(safetyTimer);
          safetyTimer = null;
        }
        popupCleanupRef.current = null;
        setSongPopup(null);
        setPopupDucking(false);
      };

      safetyTimer = setTimeout(() => {
        if (!aborted) dismiss();
      }, 25000);

      if (vCfg.enabled) {
        const speechText = `เข้าสู่ช่วง ${activeSlot.title} แล้วค่ะ${
          customMsg ? ` ${customMsg}` : ''
        }`;
        const startedAt = Date.now();
        const scheduleClose = () => {
          if (aborted) return;
          if (closeTimer) clearTimeout(closeTimer);
          const elapsed = Date.now() - startedAt;
          const waitMs = Math.max(800, 2600 - elapsed);
          closeTimer = setTimeout(dismiss, waitMs);
        };
        cancelSpeech = speakThai(speechText, {
          ...opts,
          chime: opts.chimeEnabled ? 'celebrate' : null,
          ...createSiriCallbacks(scheduleClose, scheduleClose),
        });
      } else {
        closeTimer = setTimeout(dismiss, 5000);
      }

      popupCleanupRef.current = () => {
        aborted = true;
        if (closeTimer) clearTimeout(closeTimer);
        if (safetyTimer) clearTimeout(safetyTimer);
        cancelSpeech();
      };
      return;
    }

    // 2. Karaoke / MV Song Pop-up (skip for Auto-DJ background filler)
    if (!nowPlaying?.id || effectiveMode !== 'karaoke' || nowPlaying?.isAutoDj) {
      popupCleanupRef.current?.();
      popupCleanupRef.current = null;
      lastPopupKeyRef.current = null;
      setSongPopup(null);
      setPopupDucking(false);
      return;
    }

    if (
      welcomeSplash ||
      activityPausedForSiri ||
      announcePopup ||
      activeSpin ||
      testCountdown ||
      isRealCountdown10 ||
      transitionEvent
    ) {
      return;
    }

    const songKey = `song:${nowPlaying.id}`;
    if (lastPopupKeyRef.current === songKey) return;
    lastPopupKeyRef.current = songKey;

    popupCleanupRef.current?.();
    popupCleanupRef.current = null;

    const {
      scheduleEnabled,
      scheduleOverridden,
      activeSlot: curSlot,
      freeplayShowSongPopup,
      voiceCfg: vCfg,
    } = latestRef.current;

    const popupAllowed =
      (scheduleEnabled || scheduleOverridden) && curSlot?.mode === 'karaoke'
        ? curSlot.showSongPopup !== false
        : freeplayShowSongPopup;

    if (!popupAllowed) {
      setSongPopup(null);
      setPopupDucking(false);
      return;
    }

    const singer = nowPlaying.singerName || 'ไม่ระบุตัวตน';
    const customMsg = nowPlaying.siriMessage || '';

    setSongPopup({
      id: nowPlaying.id,
      badge: 'เพลงถัดไปมาแล้ว!',
      title: nowPlaying.title,
      singerName: singer,
      showRequester: true,
      thumbnail: nowPlaying.thumbnail,
      siriMessage: customMsg,
    });
    setPopupDucking(true);

    let aborted = false;
    let closeTimer = null;
    let safetyTimer = null;
    let cancelSpeech = () => {};

    const dismiss = () => {
      if (closeTimer) {
        clearTimeout(closeTimer);
        closeTimer = null;
      }
      if (safetyTimer) {
        clearTimeout(safetyTimer);
        safetyTimer = null;
      }
      popupCleanupRef.current = null;
      setSongPopup(null);
      setPopupDucking(false);
    };

    safetyTimer = setTimeout(() => {
      if (!aborted) dismiss();
    }, 25000);

    if (vCfg.enabled) {
      const whoText =
        singer === 'ไม่ระบุตัวตน' ? 'จากผู้ไม่ระบุตัวตน' : `ขอโดยคุณ ${singer}`;
      const speechText = `เพลงต่อไป ${nowPlaying.title} ${whoText}${
        customMsg ? ` ฝากข้อความว่า ${customMsg}` : ''
      }`;
      const startedAt = Date.now();
      const opts = normalizeVoiceSettings(vCfg);
      const scheduleClose = () => {
        if (aborted) return;
        if (closeTimer) clearTimeout(closeTimer);
        const elapsed = Date.now() - startedAt;
        const waitMs = Math.max(800, 2600 - elapsed);
        closeTimer = setTimeout(dismiss, waitMs);
      };
      cancelSpeech = speakThai(speechText, {
        ...opts,
        chime: opts.chimeEnabled ? 'notice' : null,
        ...createSiriCallbacks(scheduleClose, scheduleClose),
      });
    } else {
      closeTimer = setTimeout(dismiss, 5000);
    }

    popupCleanupRef.current = () => {
      aborted = true;
      if (closeTimer) clearTimeout(closeTimer);
      if (safetyTimer) clearTimeout(safetyTimer);
      cancelSpeech();
    };
  }, [
    nowPlaying?.id,
    nowPlaying?.isAutoDj,
    effectiveMode,
    activeSlot?.id,
    activeSlot?.youtubeVideoId,
    welcomeSplash,
    activityPausedForSiri,
    announcePopup,
    activeSpin,
    testCountdown,
    isRealCountdown10,
    transitionEvent,
  ]);

  // Dismiss any active song pop-up immediately when 10s countdown or welcome splash takes over
  useEffect(() => {
    if (!testCountdown && !isRealCountdown10 && !welcomeSplash) return;
    if (popupCleanupRef.current || songPopup || popupDucking) {
      popupCleanupRef.current?.();
      popupCleanupRef.current = null;
      setSongPopup(null);
      setPopupDucking(false);
    }
  }, [testCountdown, isRealCountdown10, welcomeSplash, songPopup, popupDucking]);

  // Auto-skip countdown for unembeddable karaoke video when queue has next song
  useEffect(() => {
    if (
      !embedError ||
      embedError.cancelled ||
      embedError.isLive ||
      effectiveMode !== 'karaoke' ||
      activeQueue.length === 0
    ) {
      return;
    }
    if (embedError.autoSkipLeft <= 0) {
      sendPlayerCmd('skip');
      setEmbedError(null);
      return;
    }
    const t = setTimeout(() => {
      setEmbedError((prev) =>
        prev ? { ...prev, autoSkipLeft: prev.autoSkipLeft - 1 } : null
      );
    }, 1000);
    return () => clearTimeout(t);
  }, [embedError, effectiveMode, activeQueue.length, sendPlayerCmd]);

  // Siri: Announce 5min / 1min warnings & 10s real countdown
  useEffect(() => {
    const { voiceCfg: vCfg } = latestRef.current;
    if (!vCfg.enabled || !scheduleState?.enabled || testCountdown) return;
    const level = scheduleState?.warningLevel;
    const targetTitle =
      scheduleState?.nextTransitionTitle || nextSlot?.title || 'ช่วงเวลาถัดไป';
    const warnKey = `${level}:${targetTitle}`;

    if ((level === '5min' || level === '1min') && vCfg.announceWarnings) {
      if (lastSpokenWarningRef.current !== warnKey) {
        lastSpokenWarningRef.current = warnKey;
        const minsText = level === '5min' ? '5 นาที' : '1 นาที';
        const opts = normalizeVoiceSettings(vCfg);
        warningSpeechCleanupRef.current?.();
        warningSpeechCleanupRef.current = speakThai(
          `อีก ${minsText} จะเข้าสู่ ${targetTitle} ค่ะ`,
          {
            ...opts,
            chime: opts.chimeEnabled ? 'notice' : null,
            ...createSiriCallbacks(),
          }
        );
      }
    } else if (!level) {
      lastSpokenWarningRef.current = '';
      lastSpokenDigitRef.current = null;
    }
  }, [
    scheduleState?.warningLevel,
    scheduleState?.enabled,
    scheduleState?.nextTransitionTitle,
    nextSlot?.title,
    testCountdown,
  ]);

  useEffect(() => {
    if (!isRealCountdown10) {
      lastSpokenDigitRef.current = null;
      return;
    }
    const { voiceCfg: vCfg } = latestRef.current;
    if (!vCfg.enabled || !vCfg.announceCountdown10 || testCountdown) return;
    if (lastSpokenDigitRef.current === countdownRemaining) return;
    lastSpokenDigitRef.current = countdownRemaining;

    countdownSpeechCleanupRef.current = speakCountdownDigit(countdownRemaining, {
      ...normalizeVoiceSettings(vCfg),
      ...createSiriCallbacks(),
    });
  }, [
    isRealCountdown10,
    countdownRemaining,
    scheduleState?.nextTransitionTitle,
    nextSlot?.title,
    testCountdown,
  ]);

  // Handle Test 10s Countdown triggered from Settings
  useEffect(() => {
    if (!testCountdownEvent) return;
    setDrawer(null);
    setTestCountdown({
      title: testCountdownEvent.title,
      siriMessage: '',
      seconds: 10,
    });
    clearTestCountdownEvent();
  }, [testCountdownEvent, clearTestCountdownEvent]);

  useEffect(() => {
    if (!testCountdown) return;
    if (testCountdown.seconds <= 0) {
      const title = testCountdown.title;
      setTestCountdown(null);
      setWelcomeSplash({ title, siriMessage: 'ขอให้ทุกคนมีความสุขตลอดปี 2027 ค่ะ!' });
      return;
    }

    const { voiceCfg: vCfg } = latestRef.current;
    if (vCfg.enabled && vCfg.announceCountdown10) {
      countdownSpeechCleanupRef.current = speakCountdownDigit(testCountdown.seconds, {
        ...normalizeVoiceSettings(vCfg),
        ...createSiriCallbacks(),
      });
    }

    const t = setTimeout(() => {
      setTestCountdown((prev) =>
        prev ? { ...prev, seconds: prev.seconds - 1 } : null
      );
    }, 1000);
    return () => clearTimeout(t);
  }, [testCountdown]);

  // Handle Real Schedule Transition Welcome Splash + PAUSE playback until Siri finishes
  useEffect(() => {
    if (!transitionEvent) return;
    // For youtube_live with pop-up enabled, let the dimmed live pop-up handle Siri without double splash
    if (
      transitionEvent.mode === 'youtube_live' &&
      transitionEvent.slot?.showSongPopup !== false
    ) {
      clearTransitionEvent();
      return;
    }
    const title =
      transitionEvent.slot?.title ||
      (transitionEvent.mode === 'karaoke' ? 'โหมดเล่นเพลงอิสระ' : 'ช่วงกิจกรรมใหม่');
    const customMsg = transitionEvent.slot?.siriMessage || '';
    setWelcomeSplash({ title, siriMessage: customMsg, at: Date.now() });
    clearTransitionEvent();
  }, [transitionEvent, clearTransitionEvent]);

  useEffect(() => {
    if (!welcomeSplash) {
      welcomeCleanupRef.current?.();
      welcomeCleanupRef.current = null;
      setActivityPausedForSiri(false);
      return;
    }

    welcomeCleanupRef.current?.();
    welcomeCleanupRef.current = null;
    setActivityPausedForSiri(true);

    let aborted = false;
    let closeTimer = null;
    let safetyTimer = null;
    let cancelSpeech = () => {};
    const { voiceCfg: vCfg } = latestRef.current;

    const dismiss = () => {
      if (closeTimer) {
        clearTimeout(closeTimer);
        closeTimer = null;
      }
      if (safetyTimer) {
        clearTimeout(safetyTimer);
        safetyTimer = null;
      }
      welcomeCleanupRef.current = null;
      setWelcomeSplash(null);
      setActivityPausedForSiri(false);
    };

    safetyTimer = setTimeout(() => {
      if (!aborted) dismiss();
    }, 25000);

    if (
      vCfg.enabled &&
      (vCfg.announceCountdown10 || vCfg.announceWarnings || Boolean(welcomeSplash.siriMessage))
    ) {
      const text = `เข้าสู่ช่วง ${welcomeSplash.title} แล้วค่ะ${
        welcomeSplash.siriMessage ? ` ${welcomeSplash.siriMessage}` : ''
      }`;
      const startedAt = Date.now();
      const opts = normalizeVoiceSettings(vCfg);
      const scheduleClose = () => {
        if (aborted) return;
        if (closeTimer) clearTimeout(closeTimer);
        const elapsed = Date.now() - startedAt;
        const waitMs = Math.max(800, 2600 - elapsed);
        closeTimer = setTimeout(dismiss, waitMs);
      };
      cancelSpeech = speakThai(text, {
        ...opts,
        chime: opts.chimeEnabled ? 'celebrate' : null,
        ...createSiriCallbacks(scheduleClose, scheduleClose),
      });
    } else {
      closeTimer = setTimeout(dismiss, 3500);
    }

    welcomeCleanupRef.current = () => {
      aborted = true;
      if (closeTimer) clearTimeout(closeTimer);
      if (safetyTimer) clearTimeout(safetyTimer);
      cancelSpeech();
    };
  }, [welcomeSplash]);

  // Auto-hide Live badge after 6s
  useEffect(() => {
    if (effectiveMode !== 'youtube_live') return;
    setLiveBadgeVisible(true);
    const t = setTimeout(() => setLiveBadgeVisible(false), 6000);
    return () => clearTimeout(t);
  }, [effectiveMode, activeSlot?.id, activeSlot?.youtubeVideoId]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const activeControlMedia =
    effectiveMode === 'youtube_live' && activeSlot?.youtubeVideoId
      ? {
          id: activeSlot.id,
          videoId: activeSlot.youtubeVideoId,
          title: activeSlot.title,
          isLiveSlot: true,
        }
      : effectiveMode === 'karaoke' && nowPlaying
        ? {
            id: nowPlaying.id,
            videoId: nowPlaying.videoId,
            title: nowPlaying.title,
            isLiveSlot: false,
          }
        : null;

  useEffect(() => {
    const onKeyDown = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      const key = e.key.toLowerCase();
      if (key === 'escape') {
        if (showPinModal) {
          setShowPinModal(false);
          setPendingDrawer(null);
          setPinError('');
        } else if (duplicateConfirm) setDuplicateConfirm(null);
        else if (welcomeSplash) {
          welcomeCleanupRef.current?.();
          welcomeCleanupRef.current = null;
          setWelcomeSplash(null);
          setActivityPausedForSiri(false);
        } else if (showAnnounceModal) setShowAnnounceModal(false);
        else if (showSpinModal) setShowSpinModal(false);
        else if (activeSpin) setActiveSpin(null);
        else if (showWrapped) setShowWrapped(false);
        else if (drawer) setDrawer(null);
      } else if (key === 'q') {
        e.preventDefault();
        emitTvToggleQr();
      } else if (key === 'f') {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.code === 'Space' && activeControlMedia) {
        e.preventDefault();
        if (requireHostUnlock()) {
          sendPlayerCmd(state?.playerState?.isPlaying ? 'pause' : 'play');
        }
      } else if (key === 'n' && effectiveMode === 'karaoke' && nowPlaying) {
        e.preventDefault();
        if (requireHostUnlock()) {
          sendPlayerCmd('skip');
        }
      } else if (
        e.code === 'ArrowLeft' &&
        activeControlMedia &&
        !playerProgress?.isLiveStream
      ) {
        e.preventDefault();
        if (requireHostUnlock()) {
          sendPlayerCmd('seek-relative', -10);
        }
      } else if (
        e.code === 'ArrowRight' &&
        activeControlMedia &&
        !playerProgress?.isLiveStream
      ) {
        e.preventDefault();
        if (requireHostUnlock()) {
          sendPlayerCmd('seek-relative', 10);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    drawer,
    showPinModal,
    duplicateConfirm,
    isHostUnlocked,
    welcomeSplash,
    showAnnounceModal,
    showSpinModal,
    activeSpin,
    showWrapped,
    emitTvToggleQr,
    effectiveMode,
    nowPlaying,
    activeControlMedia,
    playerProgress?.isLiveStream,
    sendPlayerCmd,
    state?.playerState?.isPlaying,
  ]);

  const warningBannerText = useMemo(() => {
    if (scheduleState?.waitingForSongEnd) {
      const targetName =
        scheduleState?.nextTransitionTitle || nextSlot?.title || 'โหมดเล่นเพลงอิสระ';
      return `จบเพลงนี้แล้วจะเข้าสู่: ${targetName}`;
    }
    const level = scheduleState?.warningLevel;
    if (willWaitForSongEnd && level === '10sec') {
      const secs = countdownRemaining ?? 0;
      return `อีก ${formatTimer(secs)} จบช่วง (จะรอเพลงนี้จบก่อน)`;
    }
    if (level !== '5min' && level !== '1min') return null;
    const secs = countdownRemaining ?? 0;
    const targetName = scheduleState?.nextTransitionTitle || nextSlot?.title || 'ช่วงถัดไป';
    return `อีก ${formatTimer(secs)} จะเข้าสู่: ${targetName}`;
  }, [scheduleState, nextSlot, countdownRemaining, willWaitForSongEnd]);

  if (!state) {
    return (
      <div className="tv-root" style={{ display: 'grid', placeItems: 'center' }}>
        <p style={{ color: 'var(--text-mist)' }}>กำลังเปิดเวทีปีใหม่...</p>
      </div>
    );
  }

  const handleYouTubeError = (errInfo) => {
    const vid =
      errInfo?.videoId ||
      (effectiveMode === 'youtube_live' ? activeSlot?.youtubeVideoId : nowPlaying?.videoId) ||
      '';
    const code = errInfo?.code || 150;
    emitTvSongError(vid, code);
    if (effectiveMode === 'karaoke') {
      consecutiveErrorsRef.current += 1;
      const tooManyErrors = consecutiveErrorsRef.current >= 3;
      setEmbedError({
        videoId: vid,
        code,
        isLive: false,
        title: nowPlaying?.title || '',
        autoSkipLeft: tooManyErrors ? 0 : 5,
        cancelled: tooManyErrors,
        tooManyErrors,
      });
    } else if (effectiveMode === 'youtube_live') {
      setEmbedError({
        videoId: vid,
        code,
        isLive: true,
        title: activeSlot?.title || 'ไลฟ์สด / คลิปพิเศษ',
        autoSkipLeft: 0,
        cancelled: true,
      });
    }
  };

  const isRawIpTvOrigin =
    typeof window !== 'undefined' && isRawIpHostname(window.location.hostname);
  const isInsecureRemoteTvOrigin =
    typeof window !== 'undefined' &&
    window.location.protocol !== 'https:' &&
    !isLoopbackHostname(window.location.hostname);

  const showHostLockUi = Boolean(
    sessionInfoLoaded && !isLocalHost && state?.settings?.pinEnabled
  );

  const requireHostUnlock = (targetDrawer = null) => {
    if (isHostUnlocked) return true;
    setPendingDrawer(targetDrawer);
    setPinError('');
    setShowPinModal(true);
    return false;
  };

  const handleTvPinSubmit = async (e) => {
    e.preventDefault();
    const res = await verifyPin(pinInput.trim());
    if (res?.ok) {
      setShowPinModal(false);
      setPinInput('');
      setPinError('');
      showToast('ปลดล็อกสิทธิ์ Host บนจอ TV แล้ว!');
      if (pendingDrawer) {
        setDrawer(pendingDrawer);
        setPendingDrawer(null);
      }
    } else {
      setPinError(res?.error || 'รหัส Host PIN ไม่ถูกต้อง');
    }
  };

  const dockProps = {
    queueCount: activeQueue.length,
    showQr: showQrOnTv,
    isFullscreen,
    drawer,
    alwaysVisible: Boolean(drawer || !nowPlaying || effectiveMode !== 'karaoke'),
    showHostLockUi,
    isHostUnlocked,
    onToggleHostLock: () => {
      if (isHostUnlocked) {
        logoutHost();
        if (drawer === 'schedule' || drawer === 'settings') setDrawer(null);
        showToast('ล็อกโหมด Host บนจอ TV แล้ว');
      } else {
        setPendingDrawer(null);
        setPinError('');
        setShowPinModal(true);
      }
    },
    onOpenDrawer: (name) => {
      if ((name === 'schedule' || name === 'settings') && !isHostUnlocked) {
        requireHostUnlock(name);
        return;
      }
      setDrawer((curr) => (curr === name ? null : name));
    },
    onToggleQr: emitTvToggleQr,
    onToggleFs: toggleFullscreen,
  };

  const handleTvAddSong = async (video, siriMessage = '') => {
    const inQueue = selectedQueue.some((s) => s.videoId === video.videoId);
    const isPlayingSame =
      selectedQueueKey === activeQueueKey &&
      nowPlaying?.videoId === video.videoId &&
      !nowPlaying?.isAutoDj;
    if (inQueue || isPlayingSame) {
      setDuplicateConfirm({ video, siriMessage });
      return { ok: false, duplicatePrompt: true };
    }
    const res = await addSong(video, selectedQueueKey, siriMessage);
    if (res?.ok) {
      showToast(`เพิ่ม "${video.title.slice(0, 22)}..." ลงคิวแล้ว`);
    }
    return res;
  };

  const handleTvAddBatch = async (videos, shuffle = false) => {
    const res = await addSongBatch(videos, selectedQueueKey, shuffle);
    if (res?.ok) {
      showToast(`เพิ่ม ${res.addedCount} เพลงเข้าคิวแล้ว!`);
    }
    return res;
  };

  const handleVolumeSlide = (val) => {
    setDraftVolume(val);
    const now = Date.now();
    if (now - volumeThrottleRef.current >= 120) {
      volumeThrottleRef.current = now;
      sendPlayerCmd('volume', val);
    }
    if (volumeCommitTimerRef.current) clearTimeout(volumeCommitTimerRef.current);
    volumeCommitTimerRef.current = setTimeout(() => {
      volumeCommitTimerRef.current = null;
      volumeThrottleRef.current = Date.now();
      sendPlayerCmd('volume', val);
      setDraftVolume(null);
    }, 160);
  };

  const commitVolumeImmediate = (val) => {
    if (volumeCommitTimerRef.current) {
      clearTimeout(volumeCommitTimerRef.current);
      volumeCommitTimerRef.current = null;
    }
    volumeThrottleRef.current = Date.now();
    setDraftVolume(null);
    sendPlayerCmd('volume', val);
  };

  const selectedSlotLabel =
    selectedQueueKey === 'freeplay'
      ? 'ตอนนี้ (เล่นอิสระ)'
      : state.schedule.find((s) => s.id === selectedQueueKey)?.title || 'กิจกรรม';

  const renderDrawer = () => {
    if (!drawer) return null;
    return (
      <>
        <div className="drawer-backdrop" onClick={() => setDrawer(null)} />
        <aside className="drawer-panel" aria-label="แผงควบคุม">
          <div className="drawer-header">
            <strong className="font-display" style={{ fontSize: 'var(--text-lg)' }}>
              {drawer === 'queue'
                ? 'คิว & เลือกเพลง'
                : drawer === 'schedule'
                  ? 'ตารางกิจกรรม'
                  : 'ตั้งค่า & เสียงสิริ'}
            </strong>
            <button className="btn-icon" onClick={() => setDrawer(null)} aria-label="ปิด">
              <X size={18} />
            </button>
          </div>

          <div className="drawer-body">
            {drawer === 'queue' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                {/* Playback Controls */}
                <div className="surface-panel" style={{ padding: 14 }}>
                  {!isHostUnlocked && showHostLockUi && (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: '8px 10px',
                        marginBottom: 10,
                        borderRadius: 10,
                        background: 'rgba(245, 158, 11, 0.14)',
                        border: '1px solid rgba(245, 158, 11, 0.35)',
                        fontSize: 'var(--text-sm)',
                        color: 'var(--champagne-bright)',
                      }}
                    >
                      <span>โหมดแขก: ปลดล็อก PIN เพื่อควบคุมเครื่องเล่น</span>
                      <button
                        type="button"
                        className="btn-primary"
                        style={{ minHeight: 32, padding: '4px 10px', fontSize: '0.78rem', flexShrink: 0 }}
                        onClick={() => requireHostUnlock()}
                      >
                        <Lock size={13} />
                        ปลดล็อก
                      </button>
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                    <button
                      className="btn-primary"
                      style={{ flex: 1 }}
                      onClick={() => {
                        if (requireHostUnlock()) {
                          sendPlayerCmd(state.playerState.isPlaying ? 'pause' : 'play');
                        }
                      }}
                    >
                      {state.playerState.isPlaying ? <Pause size={17} /> : <Play size={17} />}
                      {state.playerState.isPlaying ? 'หยุด' : 'เล่น'}
                    </button>
                    {effectiveMode !== 'youtube_live' && (
                      <button
                        className="btn-secondary"
                        style={{ flex: 1 }}
                        onClick={() => {
                          if (requireHostUnlock()) sendPlayerCmd('skip');
                        }}
                      >
                        <SkipForward size={17} />
                        ข้ามเพลง
                      </button>
                    )}
                    <button
                      className="btn-secondary"
                      style={{ flex: 1 }}
                      onClick={() => {
                        if (requireHostUnlock()) sendPlayerCmd('replay');
                      }}
                    >
                      <RotateCcw size={17} />
                      เริ่มใหม่
                    </button>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 12 }}>
                    <button
                      className="btn-secondary"
                      style={{ minHeight: 38, padding: '6px 8px', fontSize: 'var(--text-sm)' }}
                      onClick={() => {
                        if (requireHostUnlock()) setShowAnnounceModal(true);
                      }}
                    >
                      <Megaphone size={15} color="var(--champagne)" />
                      ประกาศสิริ
                    </button>
                    <button
                      className="btn-secondary"
                      style={{ minHeight: 38, padding: '6px 8px', fontSize: 'var(--text-sm)' }}
                      onClick={() => {
                        if (requireHostUnlock()) setShowSpinModal(true);
                      }}
                    >
                      <Dices size={15} color="var(--champagne)" />
                      วงล้อสุ่ม
                    </button>
                    <button
                      className="btn-secondary"
                      style={{ minHeight: 38, padding: '6px 8px', fontSize: 'var(--text-sm)' }}
                      onClick={() => {
                        setDrawer(null);
                        setShowWrapped(true);
                      }}
                    >
                      <Trophy size={15} color="var(--champagne)" />
                      สรุปคืนนี้
                    </button>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Volume2 size={17} color="var(--text-mist)" />
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={draftVolume ?? state.playerState.volume}
                      onChange={(e) => handleVolumeSlide(Number(e.target.value))}
                      onMouseUp={(e) => commitVolumeImmediate(Number(e.currentTarget.value))}
                      onTouchEnd={(e) => commitVolumeImmediate(Number(e.currentTarget.value))}
                      onKeyUp={(e) => commitVolumeImmediate(Number(e.currentTarget.value))}
                      onBlur={(e) => {
                        if (draftVolume !== null) commitVolumeImmediate(Number(e.currentTarget.value));
                      }}
                      style={{ flex: 1, accentColor: 'var(--champagne)' }}
                    />
                    <span className="tabular" style={{ width: 40, textAlign: 'right', fontSize: 'var(--text-sm)' }}>
                      {draftVolume ?? state.playerState.volume}%
                    </span>
                  </div>

                  <PlaybackSeekControls
                    nowPlaying={nowPlaying}
                    activeMedia={activeControlMedia}
                    isLiveSlot={Boolean(activeControlMedia?.isLiveSlot)}
                    progress={playerProgress}
                    onSeekRelative={(delta) => {
                      if (requireHostUnlock()) sendPlayerCmd('seek-relative', delta);
                    }}
                    onSeekTo={(sec) => {
                      if (requireHostUnlock()) sendPlayerCmd('seek-to', sec);
                    }}
                    onSeekLive={() => {
                      if (requireHostUnlock()) sendPlayerCmd('seek-live');
                    }}
                    showToast={showToast}
                  />

                  <div style={{ marginTop: 10 }}>
                    <CaptionMenuButton
                      enabled={captionsEnabled}
                      lang={captionLang}
                      videoTracks={
                        activeControlMedia?.videoId &&
                        captionTracks?.videoId === activeControlMedia.videoId
                          ? captionTracks.tracks
                          : []
                      }
                      openUp={true}
                      onChange={(val) => {
                        if (requireHostUnlock()) sendPlayerCmd('captions', val);
                      }}
                      style={{ width: '100%' }}
                    />
                  </div>
                </div>

                {/* Activity Selector for Pre-Queueing */}
                <ActivitySelector
                  state={state}
                  scheduleState={scheduleState}
                  selectedKey={selectedQueueKey}
                  onSelectKey={setSelectedQueueKey}
                />

                {/* Search & Add into selected activity */}
                <SongSearchBox
                  onAddSong={handleTvAddSong}
                  onAddBatch={handleTvAddBatch}
                  compact
                  targetLabel={selectedQueueKey !== activeQueueKey ? selectedSlotLabel : ''}
                  siriResetNonce={siriResetNonce}
                />

                {/* Queue / History Toggle inside TV Drawer */}
                <div
                  className="segmented"
                  style={{ width: '100%', display: 'grid', gridTemplateColumns: '1fr 1fr' }}
                >
                  <button
                    type="button"
                    className={`segmented-btn ${drawerQueueTab === 'queue' ? 'active-gold' : ''}`}
                    onClick={() => setDrawerQueueTab('queue')}
                  >
                    คิวถัดไป ({selectedQueue.length})
                  </button>
                  <button
                    type="button"
                    className={`segmented-btn ${drawerQueueTab === 'history' ? 'active-gold' : ''}`}
                    onClick={() => setDrawerQueueTab('history')}
                  >
                    ประวัติ ({history.length})
                  </button>
                </div>

                {drawerQueueTab === 'history' ? (
                  <div className="surface-panel" style={{ padding: 14 }}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: 10,
                      }}
                    >
                      <strong style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <History size={16} color="var(--champagne)" />
                        เพลงที่ร้องไปแล้ว ({history.length})
                      </strong>
                      <div style={{ display: 'flex', gap: 6 }}>
                        {history.length > 0 && (
                          <button
                            className="btn-secondary"
                            style={{ minHeight: 34, padding: '4px 10px', fontSize: 'var(--text-sm)' }}
                            onClick={() => setShowWrapped(true)}
                          >
                            <Trophy size={14} color="var(--champagne)" />
                            สรุปคืนนี้
                          </button>
                        )}
                        {history.length > 0 && (
                          <button
                            className="btn-danger"
                            style={{ minHeight: 34, padding: '4px 10px', fontSize: 'var(--text-sm)' }}
                            onClick={() => clearHistory()}
                          >
                            ล้าง
                          </button>
                        )}
                      </div>
                    </div>
                    {history.length === 0 ? (
                      <p style={{ margin: 0, color: 'var(--text-mist)', fontSize: 'var(--text-sm)' }}>
                        ยังไม่มีประวัติเพลงที่เล่นในคืนนี้
                      </p>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column' }}>
                        {history.map((item, idx) => (
                          <div
                            key={`${item.id}-${idx}`}
                            className={idx > 0 ? 'divider-row' : ''}
                            style={{ padding: '9px 0', display: 'flex', alignItems: 'center', gap: 10 }}
                          >
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div
                                style={{
                                  fontSize: 'var(--text-sm)',
                                  fontWeight: 500,
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                }}
                              >
                                {item.title}
                              </div>
                              <div style={{ fontSize: '0.78rem', color: 'var(--text-mist)' }}>
                                {item.singerName}
                              </div>
                            </div>
                            <button
                              type="button"
                              className="btn-secondary"
                              style={{ minHeight: 34, padding: '4px 10px', fontSize: '0.8rem', flexShrink: 0 }}
                              onClick={() => handleTvAddSong(item, '')}
                            >
                              <Plus size={14} />
                              ร้องอีก
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  /* Queue List for selected activity */
                  <div className="surface-panel" style={{ padding: 14 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 10,
                    }}
                  >
                    <strong>
                      คิว: {selectedSlotLabel} ({selectedQueue.length})
                    </strong>
                    {selectedQueue.length > 0 && (
                      <button
                        className="btn-danger"
                        style={{ minHeight: 34, padding: '4px 10px', fontSize: 'var(--text-sm)' }}
                        onClick={() => {
                          if (requireHostUnlock()) clearQueue(selectedQueueKey);
                        }}
                      >
                        ล้างคิว
                      </button>
                    )}
                  </div>
                  {selectedQueue.length === 0 ? (
                    <p style={{ margin: 0, color: 'var(--text-mist)', fontSize: 'var(--text-sm)' }}>
                      ยังไม่มีเพลงในคิวนี้ — ค้นหาด้านบนเพื่อจองเพลงไว้ได้เลย
                    </p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                      {selectedQueue.map((song, idx) => (
                        <div
                          key={song.id}
                          className={idx > 0 ? 'divider-row' : ''}
                          style={{ padding: '10px 0' }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <span className="tabular" style={{ width: 22, color: 'var(--champagne)', fontWeight: 700 }}>
                              {idx + 1}
                            </span>
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div
                                style={{
                                  fontSize: 'var(--text-sm)',
                                  fontWeight: 500,
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                }}
                              >
                                {song.title}
                              </div>
                              <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-mist)' }}>
                                {song.singerName}
                              </div>
                              {song.siriMessage && (
                                <div
                                  style={{
                                    fontSize: '0.75rem',
                                    color: 'var(--champagne)',
                                    whiteSpace: 'nowrap',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                  }}
                                >
                                  🎙️ "{song.siriMessage}"
                                </div>
                              )}
                            </div>
                          </div>
                          <div className="queue-actions-row">
                            <button
                              className="queue-action-btn"
                              disabled={idx === 0}
                              onClick={() => playNext(song.id, selectedQueueKey)}
                            >
                              ลัดคิว
                            </button>
                            <button
                              className="queue-action-btn"
                              disabled={idx === 0}
                              onClick={() => reorderQueue(idx, idx - 1, selectedQueueKey)}
                            >
                              <ArrowUp size={13} />
                              ขึ้น
                            </button>
                            <button
                              className="queue-action-btn"
                              disabled={idx === selectedQueue.length - 1}
                              onClick={() => reorderQueue(idx, idx + 1, selectedQueueKey)}
                            >
                              <ArrowDown size={13} />
                              ลง
                            </button>
                            <button
                              className="queue-action-btn"
                              disabled={idx === selectedQueue.length - 1}
                              onClick={() => moveToBottom(song.id, selectedQueueKey)}
                            >
                              ท้ายคิว
                            </button>
                            {(isHostUnlocked || song.clientId === clientId) && (
                              <button
                                className="queue-action-btn"
                                onClick={() => removeSong(song.id, selectedQueueKey)}
                              >
                                <Trash2 size={13} color="var(--crimson)" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  </div>
                )}
              </div>
            )}

            {drawer === 'schedule' && (
              <SchedulePanel
                state={state}
                scheduleState={scheduleState}
                hostPin={hostPin}
                showToast={showToast}
                saveSchedule={saveSchedule}
                toggleScheduleEnabled={toggleScheduleEnabled}
                extendSchedule={extendSchedule}
                overrideSchedule={overrideSchedule}
                clearOverride={clearOverride}
                loadPreset={loadPreset}
              />
            )}

            {drawer === 'settings' && (
              <SettingsPanel
                state={state}
                hostPin={hostPin}
                showToast={showToast}
                updateSettings={updateSettings}
                verifyPin={verifyPin}
                triggerTestCountdown={triggerTestCountdown}
                tvVoices={tvVoices}
                serverVoices={serverVoices}
                refreshVoices={refreshVoices}
                triggerTestVoice={triggerTestVoice}
              />
            )}
          </div>
        </aside>
      </>
    );
  };

  const activeCountdownDisplay = testCountdown
    ? { seconds: testCountdown.seconds, title: testCountdown.title, isTest: true }
    : isRealCountdown10
      ? {
          seconds: countdownRemaining,
          title: scheduleState?.nextTransitionTitle || nextSlot?.title || 'ช่วงเวลาใหม่',
          isTest: false,
        }
      : null;

  return (
    <>
      {toast && <div className="toast-banner">{toast}</div>}

      {!audioUnlocked && (
        <button
          type="button"
          className="btn-primary"
          style={{
            position: 'fixed',
            top: 16,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 52,
            padding: '10px 20px',
            boxShadow: '0 12px 32px rgba(0, 0, 0, 0.65)',
          }}
          onClick={async () => {
            const ok = await unlockAudioEngine();
            if (ok) {
              setAudioUnlocked(true);
              playChime('notice');
              showToast('เปิดเสียงสิริและเอฟเฟกต์ปาร์ตี้พร้อมแล้ว!');
            }
          }}
        >
          <Volume2 size={18} />
          แตะ 1 ครั้งเพื่อเปิดเสียงสิริ เอฟเฟกต์ และเล่นอัตโนมัติ
        </button>
      )}

      {/* Custom Screen Mode */}
      {effectiveMode === 'custom_screen' && activeSlot ? (
        <div
          className="tv-root"
          style={{
            display: 'grid',
            placeItems: 'center',
            textAlign: 'center',
            padding: 48,
            backgroundImage: activeSlot.screenBgImage
              ? `linear-gradient(180deg, rgba(6,9,22,0.52), rgba(6,9,22,0.78)), url(${activeSlot.screenBgImage})`
              : `linear-gradient(180deg, rgba(6,9,22,0.35), rgba(6,9,22,0.68)), url(/assets/ny-countdown-backdrop.jpg)`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        >
          <FireworksCanvas active={true} intense={false} />
          {warningBannerText && <div className="tv-warning-banner tabular">{warningBannerText}</div>}
          <div style={{ maxWidth: 880, position: 'relative', zIndex: 5 }}>
            <h1
              className="font-display"
              style={{
                fontSize: 'clamp(2.75rem, 6.2vw, 5rem)',
                fontWeight: 700,
                letterSpacing: '-0.02em',
                margin: '0 0 16px',
                lineHeight: 1.1,
              }}
            >
              {activeSlot.screenTitle || activeSlot.title}
            </h1>
            {activeSlot.screenSubtitle && (
              <p
                style={{
                  fontSize: 'clamp(1.2rem, 2.3vw, 1.75rem)',
                  color: 'var(--text-mist)',
                  margin: '0 0 36px',
                }}
              >
                {activeSlot.screenSubtitle}
              </p>
            )}
            <div
              className="tabular font-display"
              style={{
                fontSize: 'clamp(3.5rem, 9.5vw, 7rem)',
                fontWeight: 800,
                color: 'var(--champagne-bright)',
                lineHeight: 1,
                textShadow: '0 0 44px var(--accent-glow)',
              }}
            >
              {(() => {
                const sec =
                  activeSlot.countdownMode === 'slot_end'
                    ? scheduleState?.remainingSeconds
                    : activeSlot.countdownMode === 'target'
                      ? getTargetCountdownSeconds(
                          scheduleState?.nowClock,
                          activeSlot.countdownTargetTime,
                          activeSlot
                        )
                      : null;
                return sec !== null ? formatTimer(sec) : scheduleState?.nowClock || '00:00:00';
              })()}
            </div>
          </div>
          {showQrOnTv && <TvQrFloat url={joinUrl} mode={state.network?.activeMode} />}
          <TvDock {...dockProps} />
        </div>
      ) : effectiveMode === 'youtube_live' && activeSlot ? (
        /* YouTube Live Mode */
        <div className="tv-root">
          {activeSlot.youtubeVideoId ? (
            <YouTubeStage
              videoId={activeSlot.youtubeVideoId}
              isPlaying={state.playerState.isPlaying}
              volume={state.playerState.volume}
              ducked={siriDucking || popupDucking || announceDucking || Boolean(activeSpin)}
              duckVolume={voiceOpts.duckVolume}
              playbackNonce={state.playerState.playbackNonce}
              isLive={true}
              captionsEnabled={captionsEnabled}
              captionLang={captionLang}
              seekCommand={seekCommand}
              onProgress={({ videoId, currentTime, duration, isLiveStream }) =>
                emitTvProgress(videoId, currentTime, duration, isLiveStream)
              }
              onCaptionTracks={emitTvCaptionTracks}
              onPlaying={() => {
                consecutiveErrorsRef.current = 0;
              }}
              onError={handleYouTubeError}
            />
          ) : (
            <div
              style={{
                height: '100%',
                display: 'grid',
                placeItems: 'center',
                textAlign: 'center',
                padding: 32,
                backgroundImage:
                  'linear-gradient(180deg, rgba(6,9,22,0.55), rgba(6,9,22,0.85)), url(/assets/ny-countdown-backdrop.jpg)',
                backgroundSize: 'cover',
                backgroundPosition: 'center',
              }}
            >
              <FireworksCanvas active={true} />
              <div style={{ maxWidth: 600, position: 'relative', zIndex: 5 }}>
                <Radio size={48} color="var(--champagne)" style={{ marginBottom: 16 }} />
                <h1 className="font-display" style={{ fontSize: '2.5rem', margin: '0 0 12px' }}>
                  {activeSlot.title}
                </h1>
                <p style={{ color: 'var(--text-mist)', margin: '0 0 24px', fontSize: '1.1rem' }}>
                  ถึงเวลาถ่ายทอดสดแล้ว แต่ยังไม่ได้วางลิงก์ YouTube
                </p>
                <button className="btn-primary" onClick={() => setDrawer('schedule')}>
                  <CalendarClock size={18} />
                  วางลิงก์ไลฟ์สดตอนนี้
                </button>
              </div>
            </div>
          )}

          {liveBadgeVisible && (
            <div className="tv-hud-top">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Radio size={18} color="var(--crimson)" />
                <span className="font-display" style={{ fontWeight: 600 }}>
                  {activeSlot.title}
                </span>
              </div>
              {scheduleState?.remainingSeconds !== null && (
                <span
                  className="tabular"
                  style={{
                    color: 'var(--text-mist)',
                    paddingRight: 'clamp(200px, 24vw, 380px)',
                  }}
                >
                  เหลือ {formatTimer(scheduleState.remainingSeconds)}
                </span>
              )}
            </div>
          )}
          {embedError && (
            <div
              style={{
                position: 'fixed',
                inset: 0,
                zIndex: 48,
                display: 'grid',
                placeItems: 'center',
                background: 'rgba(6,9,22,0.85)',
                padding: 24,
              }}
            >
              <div className="surface-panel" style={{ maxWidth: 480, textAlign: 'center' }}>
                <h2 className="font-display" style={{ fontSize: '1.35rem', margin: '0 0 8px' }}>
                  {getEmbedErrorHeading(embedError)}
                </h2>
                <p style={{ color: 'var(--text-mist)', margin: '0 0 10px' }}>
                  {embedError.title || activeSlot.title}
                </p>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-mist)', marginBottom: 14 }}>
                  YouTube Error {embedError.code || 150}
                </div>
                {isRawIpTvOrigin && [101, 150, 153].includes(Number(embedError.code)) && (
                  <div
                    style={{
                      textAlign: 'left',
                      fontSize: '0.8rem',
                      lineHeight: 1.5,
                      padding: '10px 12px',
                      marginBottom: 16,
                      borderRadius: 10,
                      background: 'rgba(245, 158, 11, 0.14)',
                      border: '1px solid rgba(245, 158, 11, 0.35)',
                      color: 'var(--champagne-bright)',
                    }}
                  >
                    YouTube มักบล็อกการฝังคลิปเมื่อเปิดหน้า <code>/tv</code> ผ่านเลข IP โดยตรง ({window.location.hostname})
                    — แนะนำเปิดหน้า <code>/tv</code> ผ่าน <code>http://localhost:3456/tv</code>, HTTPS (เช่น <code>tailscale serve</code>),
                    หรือ SSH Tunnel (<code>ssh -L 3456:127.0.0.1:3456</code>) แทน (มือถือแขกยังเข้าผ่าน LAN IP ได้ปกติ)
                  </div>
                )}
                {!isRawIpTvOrigin && Number(embedError.code) === 5 && (
                  <div
                    style={{
                      textAlign: 'left',
                      fontSize: '0.8rem',
                      lineHeight: 1.5,
                      padding: '10px 12px',
                      marginBottom: 16,
                      borderRadius: 10,
                      background: 'rgba(245, 158, 11, 0.14)',
                      border: '1px solid rgba(245, 158, 11, 0.35)',
                      color: 'var(--champagne-bright)',
                    }}
                  >
                    Error 5 มักเกิดตอน YouTube โหลดโฆษณาหรือตัวบล็อกโฆษณาขัดจังหวะ
                    {isInsecureRemoteTvOrigin
                      ? ' โดยเฉพาะเมื่อเปิดผ่าน HTTP นอก localhost (เช่น .local หรือ nip.io) — แนะนำใช้ http://localhost:3456/tv, HTTPS (tailscale serve), หรือ SSH Tunnel แทน'
                      : ' — ลองกดเริ่มใหม่หรือปิดส่วนขยายบล็อกโฆษณาชั่วคราว'}
                  </div>
                )}
                <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
                  <a
                    href={`https://www.youtube.com/watch?v=${embedError.videoId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-primary"
                  >
                    เปิดดูบน YouTube <ExternalLink size={16} />
                  </a>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setEmbedError(null)}
                  >
                    ปิดข้อความ
                  </button>
                </div>
              </div>
            </div>
          )}
          {warningBannerText && <div className="tv-warning-banner tabular">{warningBannerText}</div>}
          {showQrOnTv && <TvQrFloat url={joinUrl} mode={state.network?.activeMode} />}
          <TvDock {...dockProps} />
        </div>
      ) : nowPlaying ? (
        /* Karaoke / MV Playing Mode */
        <div className="tv-root">
          <YouTubeStage
            videoId={nowPlaying.videoId}
            songId={nowPlaying.id}
            isPlaying={state.playerState.isPlaying && !activityPausedForSiri}
            volume={state.playerState.volume}
            ducked={siriDucking || popupDucking || announceDucking || Boolean(activeSpin)}
            duckVolume={voiceOpts.duckVolume}
            playbackNonce={state.playerState.playbackNonce}
            isLive={false}
            captionsEnabled={captionsEnabled}
            captionLang={captionLang}
            seekCommand={seekCommand}
            onProgress={({ videoId, currentTime, duration, isLiveStream }) =>
              emitTvProgress(videoId, currentTime, duration, isLiveStream)
            }
            onCaptionTracks={emitTvCaptionTracks}
            onPlaying={() => {
              consecutiveErrorsRef.current = 0;
            }}
            onEnded={(vid, sid) => emitTvSongEnded(vid, sid)}
            onError={handleYouTubeError}
          />

          {state?.settings?.party?.upNextBannerEnabled !== false &&
            nextSong &&
            !scheduleState?.waitingForSongEnd &&
            !songPopup &&
            !announcePopup &&
            !welcomeSplash &&
            !testCountdown &&
            !isRealCountdown10 &&
            !activeSpin &&
            !showWrapped &&
            !playerProgress.isLiveStream &&
            playerProgress.videoId === nowPlaying.videoId &&
            playerProgress.duration >= 40 &&
            playerProgress.duration - playerProgress.currentTime >= 1 &&
            playerProgress.duration - playerProgress.currentTime <= 20 && (
              <TvUpNextBanner
                song={nextSong}
                remainingSeconds={playerProgress.duration - playerProgress.currentTime}
              />
            )}

          <div className="tv-hud-top">
            <div style={{ minWidth: 0, flex: 1 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                <Music2 size={18} color="var(--champagne)" style={{ flexShrink: 0 }} />
                <span
                  style={{
                    fontWeight: 600,
                    fontSize: 'var(--text-body)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {nowPlaying.title}
                </span>
                {nowPlaying.isAutoDj ? (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      padding: '3px 10px',
                      borderRadius: 999,
                      background: 'var(--accent-soft)',
                      border: '1px solid var(--border-gold)',
                      color: 'var(--champagne-bright)',
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      flexShrink: 0,
                    }}
                  >
                    🤖 Auto-DJ • แทรกคิวได้ทันที
                  </span>
                ) : (
                  <span style={{ color: 'var(--champagne)', fontSize: 'var(--text-sm)', flexShrink: 0 }}>
                    ({nowPlaying.singerName})
                  </span>
                )}
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 18,
                flexShrink: 0,
                fontSize: 'var(--text-sm)',
                color: 'var(--text-mist)',
                paddingRight: 'clamp(220px, 26vw, 390px)',
              }}
            >
              {nextSong ? (
                <span
                  style={{
                    maxWidth: 230,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  ถัดไป: <strong style={{ color: 'var(--text-ivory)' }}>{nextSong.title}</strong>
                </span>
              ) : (
                <span>คิวถัดไปว่าง</span>
              )}

              {scheduleState?.enabled && scheduleState?.remainingSeconds !== null && (
                <span
                  className="tabular"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    color: 'var(--champagne-bright)',
                    fontWeight: 700,
                  }}
                >
                  <Clock size={15} />
                  {formatTimer(scheduleState.remainingSeconds)}
                </span>
              )}
            </div>
          </div>

          {warningBannerText && <div className="tv-warning-banner tabular">{warningBannerText}</div>}

          {embedError && (
            <div
              style={{
                position: 'fixed',
                inset: 0,
                zIndex: 48,
                display: 'grid',
                placeItems: 'center',
                background: 'rgba(6,9,22,0.85)',
                padding: 24,
              }}
            >
              <div className="surface-panel" style={{ maxWidth: 480, textAlign: 'center' }}>
                <h2 className="font-display" style={{ fontSize: '1.35rem', margin: '0 0 8px' }}>
                  {getEmbedErrorHeading(embedError)}
                </h2>
                <p style={{ color: 'var(--text-mist)', margin: '0 0 10px' }}>
                  {embedError.tooManyErrors
                    ? 'อาจเกิดจากเน็ตสะดุดหรือ YouTube ชะลอการโหลด — หยุดข้ามอัตโนมัติชั่วคราวเพื่อให้คุณเลือกเอง'
                    : nowPlaying.title}
                </p>
                {!embedError.tooManyErrors && (
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-mist)', marginBottom: 14 }}>
                    YouTube Error {embedError.code || 150}
                  </div>
                )}
                {isRawIpTvOrigin &&
                  !embedError.tooManyErrors &&
                  [101, 150, 153].includes(Number(embedError.code)) && (
                    <div
                      style={{
                        textAlign: 'left',
                        fontSize: '0.8rem',
                        lineHeight: 1.5,
                        padding: '10px 12px',
                        marginBottom: 16,
                        borderRadius: 10,
                        background: 'rgba(245, 158, 11, 0.14)',
                        border: '1px solid rgba(245, 158, 11, 0.35)',
                        color: 'var(--champagne-bright)',
                      }}
                    >
                      YouTube มักบล็อกการฝังคลิปเมื่อเปิดหน้า <code>/tv</code> ผ่านเลข IP โดยตรง ({window.location.hostname})
                      — แนะนำเปิดหน้า <code>/tv</code> ผ่าน <code>http://localhost:3456/tv</code>, HTTPS (เช่น <code>tailscale serve</code>),
                      หรือ SSH Tunnel (<code>ssh -L 3456:127.0.0.1:3456</code>) แทน (มือถือแขกยังเข้าผ่าน LAN IP ได้ปกติ)
                    </div>
                  )}
                {!isRawIpTvOrigin &&
                  !embedError.tooManyErrors &&
                  Number(embedError.code) === 5 && (
                    <div
                      style={{
                        textAlign: 'left',
                        fontSize: '0.8rem',
                        lineHeight: 1.5,
                        padding: '10px 12px',
                        marginBottom: 16,
                        borderRadius: 10,
                        background: 'rgba(245, 158, 11, 0.14)',
                        border: '1px solid rgba(245, 158, 11, 0.35)',
                        color: 'var(--champagne-bright)',
                      }}
                    >
                      Error 5 มักเกิดตอน YouTube โหลดโฆษณาหรือตัวบล็อกโฆษณาขัดจังหวะ
                      {isInsecureRemoteTvOrigin
                        ? ' โดยเฉพาะเมื่อเปิดผ่าน HTTP นอก localhost (เช่น .local หรือ nip.io) — แนะนำใช้ http://localhost:3456/tv, HTTPS (tailscale serve), หรือ SSH Tunnel แทน'
                        : ' — ลองกดลองเล่นใหม่หรือปิดส่วนขยายบล็อกโฆษณาชั่วคราว'}
                    </div>
                  )}
                <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
                  {(embedError.tooManyErrors || Number(embedError.code) === 5) && (
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => {
                        if (!requireHostUnlock()) return;
                        consecutiveErrorsRef.current = 0;
                        sendPlayerCmd('replay');
                        setEmbedError(null);
                      }}
                    >
                      <RotateCcw size={16} />
                      ลองเล่นใหม่
                    </button>
                  )}
                  <a
                    href={`https://www.youtube.com/watch?v=${embedError.videoId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-secondary"
                  >
                    เปิดดูบน YouTube <ExternalLink size={16} />
                  </a>
                  <button
                    className="btn-primary"
                    onClick={() => {
                      if (embedError.tooManyErrors) consecutiveErrorsRef.current = 0;
                      sendPlayerCmd('skip');
                      setEmbedError(null);
                    }}
                  >
                    <SkipForward size={17} />
                    {activeQueue.length > 0 && !embedError.cancelled
                      ? `ข้ามไปเพลงถัดไป (${embedError.autoSkipLeft})`
                      : 'ข้ามเพลงนี้'}
                  </button>
                  {activeQueue.length > 0 && !embedError.cancelled && (
                    <button
                      className="btn-secondary"
                      onClick={() =>
                        setEmbedError((prev) => (prev ? { ...prev, cancelled: true } : null))
                      }
                    >
                      ยกเลิก
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {showQrOnTv && <TvQrFloat url={joinUrl} mode={state.network?.activeMode} />}
          <TvDock {...dockProps} />
        </div>
      ) : (
        /* New Year Poster Lobby (Clean, Spacious, Festive) */
        <div
          className="tv-root"
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            padding: '76px 60px 32px',
            backgroundImage:
              state.settings.lobbyBg === 'gradient'
                ? 'var(--lobby-grad)'
                : `linear-gradient(90deg, rgba(6,9,22,0.84) 0%, rgba(6,9,22,0.48) 55%, rgba(6,9,22,0.68) 100%), url(${
                    state.settings.lobbyBg || '/assets/ny-stage-backdrop.jpg'
                  })`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        >
          <FireworksCanvas active={state.settings.lobbyFireworks !== false} intense={false} />
          {warningBannerText && <div className="tv-warning-banner tabular">{warningBannerText}</div>}

          <div className="tv-lobby-grid">
            {/* Left Poster Typography + Single Clear CTA */}
            <div style={{ maxWidth: 640 }}>
              <div
                className="tabular font-display"
                style={{
                  fontSize: 'clamp(3.2rem, 6vw, 4.75rem)',
                  fontWeight: 800,
                  color: 'var(--champagne-bright)',
                  lineHeight: 1,
                  marginBottom: 16,
                  textShadow: '0 0 44px var(--accent-glow)',
                }}
              >
                {scheduleState?.nowClock || '00:00:00'}
              </div>

              <h1
                className="font-display"
                style={{
                  fontSize: 'clamp(2.4rem, 4.5vw, 3.6rem)',
                  fontWeight: 700,
                  letterSpacing: '-0.02em',
                  margin: '0 0 12px',
                  lineHeight: 1.12,
                }}
              >
                {state.settings.roomTitle}
              </h1>

              <p style={{ fontSize: '1.25rem', color: 'var(--text-mist)', margin: '0 0 28px' }}>
                สแกน QR Code ด้านขวาด้วยมือถือ เพื่อเลือกเพลง คาราโอเกะ หรือ MV ขึ้นจอใหญ่ได้เลย
              </p>

              <button
                className="btn-primary"
                style={{ padding: '14px 28px', fontSize: '1.1rem', minHeight: 54 }}
                onClick={() => setDrawer('queue')}
              >
                <Plus size={20} />
                เลือกเพลงจากเครื่องนี้
              </button>
            </div>

            {/* Right Champagne QR Poster Card */}
            <div className="qr-poster-card" style={{ minWidth: 320 }}>
              <QrCodeBox value={joinUrl} size={236} />
              <div style={{ textAlign: 'center' }}>
                <div className="font-display" style={{ fontWeight: 700, fontSize: '1.2rem', color: 'var(--champagne-bright)' }}>
                  สแกนเลย! เลือกเพลงขึ้นจอ
                </div>
                <div
                  style={{
                    color: 'var(--text-mist)',
                    fontSize: 'var(--text-sm)',
                    marginTop: 4,
                    wordBreak: 'break-all',
                  }}
                >
                  {joinUrl}
                </div>
                <div
                  style={{
                    color: connected ? 'var(--mint)' : 'var(--crimson)',
                    fontSize: 'var(--text-sm)',
                    marginTop: 6,
                    fontWeight: 500,
                  }}
                >
                  {state.network?.activeMode === 'tailscale'
                    ? 'Tailscale (4G/5G ส่วนตัว)'
                    : 'Wi-Fi ในบ้าน (LAN)'}
                  {connected ? ' • พร้อมรับคิวเพลง' : ' • กำลังเชื่อมต่อ...'}
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Horizon Strip: Tonight's Activities */}
          <div
            style={{
              position: 'relative',
              zIndex: 5,
              display: 'flex',
              gap: 12,
              overflowX: 'auto',
              paddingTop: 14,
              borderTop: '1px solid var(--border-subtle)',
            }}
          >
            {!scheduleState?.enabled ? (
              <div style={{ color: 'var(--text-mist)', fontSize: 'var(--text-body)' }}>
                โหมดเล่นเพลงอิสระ • กด <strong style={{ color: 'var(--champagne)' }}>ตารางกิจกรรม</strong> ด้านบนขวาเพื่อเปิดตารางเคาน์ดาวน์ 23:50
              </div>
            ) : (
              state.schedule.map((slot) => {
                const isNow = activeSlot?.id === slot.id;
                const cnt = slot.mode === 'karaoke' ? (queues[slot.id] || []).length : null;
                return (
                  <div
                    key={slot.id}
                    style={{
                      flex: '1 1 0',
                      minWidth: 200,
                      padding: '10px 14px',
                      borderRadius: 14,
                      background: isNow ? 'var(--accent-soft)' : 'var(--surface-bar)',
                      border: isNow ? '1px solid var(--champagne)' : '1px solid var(--border-subtle)',
                    }}
                  >
                    <div className="tabular" style={{ fontSize: 'var(--text-sm)', color: isNow ? 'var(--champagne-bright)' : 'var(--text-mist)', fontWeight: 700 }}>
                      {slot.startTime}–{slot.endTime} {isNow ? '• ตอนนี้' : ''}
                    </div>
                    <div style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {slot.title}
                    </div>
                    {cnt !== null && (
                      <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-mist)' }}>
                        จองไว้ {cnt} เพลง
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <TvDock {...dockProps} />
        </div>
      )}

      {/* Giant Center-Screen 10-Second Countdown Overlay */}
      {activeCountdownDisplay && (
        <div className="event-countdown-overlay">
          <FireworksCanvas active={true} intense={true} contained={true} />
          <div style={{ position: 'relative', zIndex: 5 }}>
            <div
              className="font-display"
              style={{
                fontSize: 'clamp(1.4rem, 3vw, 2.3rem)',
                fontWeight: 600,
                color: 'var(--text-ivory)',
                marginBottom: 12,
              }}
            >
              กำลังจะเข้าสู่ช่วง: <span style={{ color: 'var(--champagne-bright)' }}>{activeCountdownDisplay.title}</span>
            </div>
            <div key={activeCountdownDisplay.seconds} className="event-countdown-number tabular">
              {activeCountdownDisplay.seconds}
            </div>
            {activeCountdownDisplay.isTest && (
              <button
                className="btn-secondary"
                style={{ marginTop: 24 }}
                onClick={() => {
                  countdownSpeechCleanupRef.current?.();
                  countdownSpeechCleanupRef.current = null;
                  setTestCountdown(null);
                }}
              >
                ปิดการทดสอบ
              </button>
            )}
          </div>
        </div>
      )}

      {/* Live Party Floating Reactions & Polaroid Photos */}
      <PartyReactionsOverlay reactions={floatingReactions} />
      <PartyPhotoOverlay photo={activePhoto} />

      {/* Party Spin Wheel & Party Wrapped Overlays */}
      <TvSpinWheelOverlay
        spinEvent={activeSpin}
        voiceEnabled={voiceCfg.enabled}
        voiceOpts={voiceOpts}
        onClose={() => setActiveSpin(null)}
      />
      <TvWrappedOverlay
        open={showWrapped}
        history={history}
        roomTitle={state.settings.roomTitle}
        onClose={() => setShowWrapped(false)}
      />

      {/* Host Megaphone Announcement Pop-up with Dark Overlay */}
      {announcePopup && !welcomeSplash && !activeCountdownDisplay && (
        <div className="song-popup-dimmer" role="status">
          <div className="song-popup-center-card">
            <button
              type="button"
              className="btn-icon"
              onClick={() => {
                announceCleanupRef.current?.();
                announceCleanupRef.current = null;
                setAnnouncePopup(null);
                setAnnounceDucking(false);
              }}
              aria-label="ปิดประกาศ"
              style={{ position: 'absolute', top: 16, right: 16, width: 36, height: 36 }}
            >
              <X size={16} />
            </button>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '6px 16px',
                borderRadius: 999,
                background: 'var(--accent-soft)',
                border: '1px solid var(--border-gold)',
                color: 'var(--champagne-bright)',
                fontWeight: 700,
                fontSize: '0.95rem',
              }}
            >
              <Megaphone size={16} />
              ประกาศจาก Host
            </div>
            <div
              className="font-display"
              style={{
                fontWeight: 700,
                fontSize: 'clamp(1.6rem, 3.6vw, 2.5rem)',
                lineHeight: 1.25,
                color: 'var(--text-ivory)',
                wordBreak: 'break-word',
              }}
            >
              {announcePopup.message}
            </div>
          </div>
        </div>
      )}

      {/* Big Center-Screen Next-Song Pop-up with Dark Overlay / Dimmer */}
      {songPopup && !announcePopup && !welcomeSplash && !activeCountdownDisplay && !activeSpin && !showWrapped && (
        <div className="song-popup-dimmer" role="status">
          <div className="song-popup-center-card">
            <button
              type="button"
              className="btn-icon"
              onClick={() => {
                popupCleanupRef.current?.();
                popupCleanupRef.current = null;
                setSongPopup(null);
                setPopupDucking(false);
              }}
              aria-label="ปิดป๊อปอัป"
              style={{
                position: 'absolute',
                top: 16,
                right: 16,
                width: 36,
                height: 36,
              }}
            >
              <X size={16} />
            </button>

            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '6px 16px',
                borderRadius: 999,
                background: 'var(--accent-soft)',
                border: '1px solid var(--border-gold)',
                color: 'var(--champagne-bright)',
                fontWeight: 700,
                fontSize: '0.95rem',
              }}
            >
              <Sparkles size={16} />
              {songPopup.badge || 'เพลงถัดไปมาแล้ว!'}
            </div>

            {songPopup.thumbnail && (
              <img
                src={songPopup.thumbnail}
                alt=""
                style={{
                  width: '100%',
                  maxWidth: 360,
                  aspectRatio: '16 / 9',
                  borderRadius: 18,
                  objectFit: 'cover',
                  boxShadow: '0 14px 36px rgba(0, 0, 0, 0.55)',
                }}
              />
            )}

            <div
              className="font-display"
              style={{
                fontWeight: 700,
                fontSize: 'clamp(1.4rem, 3vw, 2.1rem)',
                lineHeight: 1.22,
                color: 'var(--text-ivory)',
              }}
            >
              {songPopup.title}
            </div>

            {songPopup.showRequester && songPopup.singerName && (
              <div
                style={{
                  fontSize: '1.1rem',
                  color: 'var(--champagne-bright)',
                  fontWeight: 600,
                }}
              >
                ขอโดย: {songPopup.singerName}
              </div>
            )}

            {songPopup.siriMessage && (
              <div className="song-popup-quote">
                “{songPopup.siriMessage}”
              </div>
            )}
          </div>
        </div>
      )}

      {/* New Activity Welcome Splash (Pauses song until Siri finishes) */}
      {welcomeSplash && (
        <div className="event-countdown-overlay">
          <FireworksCanvas active={true} intense={true} contained={true} />
          <button
            type="button"
            className="btn-icon"
            onClick={() => {
              welcomeCleanupRef.current?.();
              welcomeCleanupRef.current = null;
              setWelcomeSplash(null);
              setActivityPausedForSiri(false);
            }}
            aria-label="ปิดหน้าต้อนรับ"
            style={{ position: 'absolute', top: 20, right: 20, width: 42, height: 42, zIndex: 10 }}
          >
            <X size={20} />
          </button>
          <div style={{ position: 'relative', zIndex: 5, maxWidth: 820 }}>
            <Sparkles size={52} color="var(--champagne-bright)" style={{ marginBottom: 16 }} />
            <div
              className="font-display"
              style={{
                fontSize: 'clamp(2.4rem, 6vw, 4.75rem)',
                fontWeight: 800,
                color: 'var(--champagne-bright)',
                lineHeight: 1.12,
                textShadow: '0 0 44px var(--accent-glow)',
              }}
            >
              {welcomeSplash.title}
            </div>
            {welcomeSplash.siriMessage && (
              <p
                style={{
                  fontSize: 'clamp(1.25rem, 2.5vw, 1.85rem)',
                  color: 'var(--text-ivory)',
                  marginTop: 18,
                  fontWeight: 500,
                }}
              >
                {welcomeSplash.siriMessage}
              </p>
            )}
          </div>
        </div>
      )}

      {renderDrawer()}

      <AnnounceModal
        open={showAnnounceModal}
        onClose={() => setShowAnnounceModal(false)}
        onSend={sendAnnouncement}
        showToast={showToast}
      />

      {showSpinModal && (
        <div
          className="schedule-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="วงล้อสุ่มปาร์ตี้"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowSpinModal(false);
          }}
        >
          <div className="schedule-modal-sheet" style={{ maxWidth: 460 }}>
            <div className="schedule-modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Dices size={18} color="var(--champagne)" />
                <h3 className="font-display" style={{ fontSize: 'var(--text-lg)', margin: 0 }}>
                  วงล้อสุ่มปาร์ตี้ขึ้นจอทีวี
                </h3>
              </div>
              <button
                type="button"
                className="btn-icon"
                style={{ width: 36, height: 36 }}
                onClick={() => setShowSpinModal(false)}
                aria-label="ปิดหน้าต่าง"
              >
                <X size={18} />
              </button>
            </div>
            <div className="schedule-modal-body">
              <SpinWheelPanel
                history={history}
                queues={queues}
                nowPlaying={nowPlaying}
                onSpin={triggerSpinWheel}
                showToast={showToast}
                onAfterSpin={() => {
                  setShowSpinModal(false);
                  setDrawer(null);
                }}
              />
            </div>
          </div>
        </div>
      )}

      {duplicateConfirm && (
        <div
          className="schedule-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="ยืนยันเพิ่มเพลงซ้ำ"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDuplicateConfirm(null);
          }}
        >
          <div className="schedule-modal-sheet" style={{ maxWidth: 420, padding: 20 }}>
            <h3 className="font-display" style={{ fontSize: '1.15rem', margin: '0 0 8px' }}>
              เพลงนี้อยู่ในคิวแล้ว!
            </h3>
            <p style={{ margin: '0 0 16px', fontSize: 'var(--text-sm)', color: 'var(--text-mist)' }}>
              "{duplicateConfirm.video.title}" กำลังเล่นหรืออยู่ในคิวแล้ว ต้องการเพิ่มซ้ำอีกรอบไหม?
            </p>
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                className="btn-primary"
                style={{ flex: 1 }}
                onClick={async () => {
                  const pending = duplicateConfirm;
                  setDuplicateConfirm(null);
                  const res = await addSong(pending.video, selectedQueueKey, pending.siriMessage);
                  if (res?.ok) {
                    setSiriResetNonce((n) => n + 1);
                    showToast(`เพิ่ม "${pending.video.title.slice(0, 22)}..." ลงคิวแล้ว`);
                  }
                }}
              >
                เพิ่มซ้ำเลย
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setDuplicateConfirm(null)}
              >
                ยกเลิก
              </button>
            </div>
          </div>
        </div>
      )}
      {showPinModal && !isHostUnlocked && (
        <div
          className="drawer-backdrop"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 95,
            padding: 20,
          }}
          onClick={() => {
            setShowPinModal(false);
            setPendingDrawer(null);
            setPinError('');
          }}
        >
          <form
            className="surface-panel"
            style={{ width: '100%', maxWidth: 380, padding: 20 }}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleTvPinSubmit}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <strong className="font-display" style={{ fontSize: 'var(--text-lg)' }}>
                ปลดล็อกสิทธิ์ Host บนจอ TV
              </strong>
              <button
                type="button"
                className="btn-icon"
                aria-label="ปิด"
                onClick={() => {
                  setShowPinModal(false);
                  setPendingDrawer(null);
                  setPinError('');
                }}
              >
                <X size={16} />
              </button>
            </div>
            <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-mist)', margin: '0 0 12px' }}>
              เนื่องจากเปิดหน้าจอ /tv จากเครื่องอื่น กรุณากรอก Host PIN เพื่อควบคุมเครื่องเล่น ตาราง และตั้งค่า
            </p>
            <input
              type="password"
              inputMode="numeric"
              className="field-input"
              placeholder="กรอกรหัส Host PIN (ค่าเริ่มต้น 1234)"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              autoFocus
              style={{ width: '100%', marginBottom: 10 }}
            />
            {pinError && (
              <p style={{ color: 'var(--crimson)', fontSize: 'var(--text-sm)', margin: '0 0 10px' }}>
                {pinError}
              </p>
            )}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setShowPinModal(false);
                  setPendingDrawer(null);
                  setPinError('');
                }}
              >
                ยกเลิก
              </button>
              <button type="submit" className="btn-primary">
                <Unlock size={15} />
                ปลดล็อก
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}

function TvQrFloat({ url, mode }) {
  return (
    <div className="tv-qr-float">
      <QrCodeBox value={url} size={140} />
      <div style={{ fontSize: 'var(--text-sm)', fontWeight: 700, color: 'var(--champagne-bright)' }}>
        สแกนเพิ่มเพลง
      </div>
      <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-mist)' }}>
        {mode === 'tailscale' ? 'Tailscale' : 'Wi-Fi เดียวกัน'}
      </div>
    </div>
  );
}

function TvDock({
  queueCount,
  showQr,
  isFullscreen,
  drawer,
  alwaysVisible,
  showHostLockUi,
  isHostUnlocked,
  onToggleHostLock,
  onOpenDrawer,
  onToggleQr,
  onToggleFs,
}) {
  return (
    <div className={`tv-controls-hover ${alwaysVisible ? 'visible' : ''}`}>
      <button
        className={drawer === 'queue' ? 'btn-primary' : 'btn-secondary'}
        style={{ minHeight: 42, padding: '8px 14px' }}
        onClick={() => onOpenDrawer('queue')}
      >
        <ListMusic size={17} />
        คิว &amp; เลือกเพลง ({queueCount})
      </button>
      <button
        className={drawer === 'schedule' ? 'btn-primary' : 'btn-secondary'}
        style={{ minHeight: 42, padding: '8px 14px' }}
        onClick={() => onOpenDrawer('schedule')}
      >
        <CalendarClock size={17} />
        ตารางกิจกรรม
      </button>
      <button
        className={drawer === 'settings' ? 'btn-primary' : 'btn-secondary'}
        style={{ minHeight: 42, padding: '8px 14px' }}
        onClick={() => onOpenDrawer('settings')}
      >
        <Settings size={17} />
        ตั้งค่า &amp; สิริ
      </button>
      {showHostLockUi && (
        <button
          className={isHostUnlocked ? 'btn-secondary' : 'btn-primary'}
          style={{ minHeight: 42, padding: isHostUnlocked ? '8px 12px' : '8px 14px' }}
          onClick={onToggleHostLock}
          title={isHostUnlocked ? 'โหมด Host เปิดอยู่ (กดเพื่อล็อก)' : 'ปลดล็อกโหมด Host ด้วย PIN'}
        >
          {isHostUnlocked ? (
            <Unlock size={17} color="var(--mint)" />
          ) : (
            <>
              <Lock size={16} />
              ปลดล็อก Host
            </>
          )}
        </button>
      )}
      <button
        className={showQr ? 'btn-primary' : 'btn-secondary'}
        style={{ minHeight: 42, padding: '8px 12px' }}
        onClick={onToggleQr}
        title="เปิด/ปิด QR Code (ปุ่ม Q)"
      >
        <QrCode size={17} />
      </button>
      <button
        className="btn-secondary"
        style={{ minHeight: 42, padding: '8px 12px' }}
        onClick={onToggleFs}
        title="เต็มจอ (ปุ่ม F)"
      >
        {isFullscreen ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
      </button>
    </div>
  );
}
