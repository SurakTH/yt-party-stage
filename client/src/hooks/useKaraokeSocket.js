import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { setServerMacVoices } from '../utils/siriVoice.js';

function getOrCreateClientId() {
  const key = 'karaoke_client_id';
  let id = localStorage.getItem(key);
  if (!id) {
    id = `guest_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(key, id);
  }
  return id;
}

export function useKaraokeSocket({ isTv = false } = {}) {
  const socketRef = useRef(null);
  const [connected, setConnected] = useState(false);
  const [state, setState] = useState(null);
  const [scheduleTick, setScheduleTick] = useState(null);
  const [toast, setToast] = useState(null);
  const [testCountdownEvent, setTestCountdownEvent] = useState(null);
  const [transitionEvent, setTransitionEvent] = useState(null);
  const [playerProgress, setPlayerProgress] = useState({
    videoId: '',
    currentTime: 0,
    duration: 0,
    isLiveStream: false,
  });
  const [seekCommand, setSeekCommand] = useState(null);
  const [captionTracks, setCaptionTracks] = useState({ videoId: '', tracks: [] });
  const [tvVoices, setTvVoices] = useState([]);
  const [serverVoices, setServerVoices] = useState([]);
  const [voiceRefreshSeq, setVoiceRefreshSeq] = useState(0);
  const [testVoiceEvent, setTestVoiceEvent] = useState(null);
  const [announceEvent, setAnnounceEvent] = useState(null);
  const [reactionEvent, setReactionEvent] = useState(null);
  const [spinWheelEvent, setSpinWheelEvent] = useState(null);
  const [closeSpinEvent, setCloseSpinEvent] = useState(null);
  const [wrappedEvent, setWrappedEvent] = useState(null);
  const [photoEvent, setPhotoEvent] = useState(null);

  const clientId = useMemo(() => getOrCreateClientId(), []);
  const [singerName, setSingerNameState] = useState(
    () => localStorage.getItem('karaoke_singer_name') || ''
  );
  const [hostPin, setHostPinState] = useState(
    () => sessionStorage.getItem('karaoke_host_pin') || ''
  );
  const [pinVerified, setPinVerified] = useState(false);
  const [isLocalHost, setIsLocalHost] = useState(false);
  const [sessionInfoLoaded, setSessionInfoLoaded] = useState(false);

  const toastTimerRef = useRef(null);

  const showToast = useCallback((msg) => {
    setToast(msg);
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
      toastTimerRef.current = null;
    }, 3200);
  }, []);

  const setSingerName = useCallback((name) => {
    setSingerNameState(name);
    localStorage.setItem('karaoke_singer_name', name);
  }, []);

  useEffect(() => {
    const socket = io({
      transports: ['websocket', 'polling'],
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      if (isTv) {
        socket.emit('tv:register');
      }
    });

    socket.on('disconnect', () => {
      setConnected(false);
    });

    socket.on('session:info', (info) => {
      setIsLocalHost(Boolean(info?.isLocal));
      setSessionInfoLoaded(true);
    });

    socket.on('state:update', (nextState) => {
      setState(nextState);
      if (nextState?.scheduleState) {
        setScheduleTick(nextState.scheduleState);
      }
    });

    socket.on('schedule:tick', (tick) => {
      setScheduleTick(tick);
    });

    socket.on('schedule:transition', (ev) => {
      setTransitionEvent({ ...ev, at: Date.now() });
    });

    socket.on('event:test-countdown', (ev) => {
      setTestCountdownEvent({ ...ev, at: Date.now() });
    });

    socket.on('player:progress', (progress) => {
      if (progress && typeof progress === 'object') {
        setPlayerProgress({
          videoId: progress.videoId || '',
          currentTime: Number(progress.currentTime) || 0,
          duration: Number(progress.duration) || 0,
          isLiveStream: Boolean(progress.isLiveStream),
        });
      }
    });

    socket.on('player:seek', (cmd) => {
      if (cmd && typeof cmd === 'object') {
        setSeekCommand(cmd);
      }
    });

    socket.on('player:caption-tracks', (data) => {
      if (data && typeof data === 'object') {
        setCaptionTracks({
          videoId: data.videoId || '',
          tracks: Array.isArray(data.tracks) ? data.tracks : [],
        });
      }
    });

    socket.on('tv:voices-list', (list) => {
      if (Array.isArray(list)) {
        setTvVoices(list);
      }
    });

    socket.on('server:voices-list', (list) => {
      if (Array.isArray(list)) {
        setServerMacVoices(list);
        setServerVoices(list);
      }
    });

    socket.on('tv:refresh-voices', () => {
      if (isTv) {
        setVoiceRefreshSeq((n) => n + 1);
      }
    });

    socket.on('event:test-voice', (ev) => {
      if (ev && typeof ev === 'object') {
        setTestVoiceEvent(ev);
      }
    });

    socket.on('event:announce', (ev) => {
      if (ev && typeof ev === 'object') {
        setAnnounceEvent(ev);
      }
    });

    socket.on('event:reaction', (ev) => {
      if (ev && typeof ev === 'object') {
        setReactionEvent(ev);
      }
    });

    socket.on('event:spin-wheel', (ev) => {
      if (ev && typeof ev === 'object') {
        setSpinWheelEvent(ev);
      }
    });

    socket.on('event:close-spin-wheel', (ev) => {
      setCloseSpinEvent(ev || { at: Date.now() });
    });

    socket.on('event:show-wrapped', (ev) => {
      if (ev && typeof ev === 'object') {
        setWrappedEvent(ev);
      }
    });

    socket.on('event:photo', (ev) => {
      if (ev && typeof ev === 'object') {
        setPhotoEvent(ev);
      }
    });

    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
      socket.disconnect();
    };
  }, [isTv]);

  // Sync party color theme across TV and all mobile devices
  useEffect(() => {
    const theme = state?.settings?.theme || 'newyear';
    if (theme === 'newyear') {
      delete document.documentElement.dataset.theme;
    } else {
      document.documentElement.dataset.theme = theme;
    }
  }, [state?.settings?.theme]);

  // Check localhost auto-unlock & verify stored PIN
  useEffect(() => {
    fetch('/api/auth/status')
      .then((r) => r.json())
      .then((d) => {
        if (d?.isLocal) setIsLocalHost(true);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!state?.settings) return;
    if (isLocalHost || !state.settings.pinEnabled) {
      setPinVerified(true);
      return;
    }
    if (!hostPin) {
      setPinVerified(false);
      return;
    }
    fetch('/api/auth/verify-pin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: hostPin }),
    })
      .then((r) => r.json())
      .then((data) => {
        if (data?.ok) {
          setPinVerified(true);
        } else {
          setPinVerified(false);
        }
      })
      .catch(() => {});
  }, [state?.settings?.pinEnabled, hostPin, isLocalHost]);

  const emitAck = useCallback(
    (event, payload = {}) =>
      new Promise((resolve) => {
        if (!socketRef.current || !socketRef.current.connected) {
          const msg = 'ยังไม่ได้เชื่อมต่อเซิร์ฟเวอร์';
          showToast(msg);
          resolve({ ok: false, error: msg });
          return;
        }
        let settled = false;
        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          const msg = 'การเชื่อมต่อขัดข้อง กรุณาลองใหม่';
          showToast(msg);
          resolve({ ok: false, error: msg });
        }, 8000);

        socketRef.current.emit(event, payload, (res) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (res && !res.ok && res.error) {
            showToast(res.error);
          }
          resolve(res || { ok: true });
        });
      }),
    [showToast]
  );

  const verifyPin = useCallback(async (pin) => {
    const resp = await fetch('/api/auth/verify-pin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin }),
    });
    const data = await resp.json();
    if (resp.ok && data.ok) {
      sessionStorage.setItem('karaoke_host_pin', pin);
      setHostPinState(pin);
      setPinVerified(true);
      return { ok: true };
    }
    return { ok: false, error: data?.error || 'รหัส PIN ไม่ถูกต้อง' };
  }, []);

  const logoutHost = useCallback(() => {
    sessionStorage.removeItem('karaoke_host_pin');
    setHostPinState('');
    setPinVerified(false);
  }, []);

  const isHostUnlocked = Boolean(isLocalHost || !state?.settings?.pinEnabled || pinVerified);

  const addSong = useCallback(
    (video, queueKey, siriMessage = '') =>
      emitAck('queue:add', {
        ...video,
        queueKey,
        siriMessage: typeof siriMessage === 'string' ? siriMessage.trim() : '',
        singerName: singerName.trim() || 'ไม่ระบุตัวตน',
        clientId,
      }),
    [emitAck, singerName, clientId]
  );

  const removeSong = useCallback(
    (songId, queueKey) =>
      emitAck('queue:remove', {
        songId,
        queueKey,
        clientId,
        pin: hostPin,
      }),
    [emitAck, clientId, hostPin]
  );

  const reorderQueue = useCallback(
    (fromIndex, toIndex, queueKey) =>
      emitAck('queue:reorder', { fromIndex, toIndex, queueKey, pin: hostPin }),
    [emitAck, hostPin]
  );

  const playNext = useCallback(
    (songId, queueKey) => emitAck('queue:play-next', { songId, queueKey }),
    [emitAck]
  );

  const moveToBottom = useCallback(
    (songId, queueKey) => emitAck('queue:move-bottom', { songId, queueKey }),
    [emitAck]
  );

  const clearQueue = useCallback(
    (queueKey) => emitAck('queue:clear', { queueKey, pin: hostPin }),
    [emitAck, hostPin]
  );

  const triggerTestCountdown = useCallback(
    (title) => emitAck('tv:test-countdown', { title, pin: hostPin }),
    [emitAck, hostPin]
  );

  const sendPlayerCmd = useCallback(
    (command, value) =>
      emitAck('player:command', { command, value, pin: hostPin }),
    [emitAck, hostPin]
  );

  const saveSchedule = useCallback(
    (slots) => emitAck('schedule:save', { slots, pin: hostPin }),
    [emitAck, hostPin]
  );

  const toggleScheduleEnabled = useCallback(
    (enabled) => emitAck('schedule:toggle-enabled', { enabled, pin: hostPin }),
    [emitAck, hostPin]
  );

  const extendSchedule = useCallback(
    (minutes = 5) => emitAck('schedule:extend', { minutes, pin: hostPin }),
    [emitAck, hostPin]
  );

  const overrideSchedule = useCallback(
    (mode, slotId) => emitAck('schedule:override', { mode, slotId, pin: hostPin }),
    [emitAck, hostPin]
  );

  const clearOverride = useCallback(
    () => emitAck('schedule:clear-override', { pin: hostPin }),
    [emitAck, hostPin]
  );

  const loadPreset = useCallback(
    (preset) => emitAck('schedule:load-preset', { preset, pin: hostPin }),
    [emitAck, hostPin]
  );

  const updateSettings = useCallback(
    (patch) => emitAck('settings:update', { ...patch, pin: hostPin }),
    [emitAck, hostPin]
  );

  const emitTvSongEnded = useCallback((videoId, songId = '') => {
    socketRef.current?.emit('tv:song-ended', { videoId, songId });
  }, []);

  const emitTvSongError = useCallback((videoId, code) => {
    socketRef.current?.emit('tv:song-error', { videoId, code });
  }, []);

  const emitTvToggleQr = useCallback(() => {
    socketRef.current?.emit('tv:toggle-qr');
  }, []);

  const emitTvProgress = useCallback(
    (videoId, currentTime, duration, isLiveStream = false) => {
      socketRef.current?.emit('tv:progress', {
        videoId,
        currentTime,
        duration,
        isLiveStream: Boolean(isLiveStream),
      });
    },
    []
  );

  const emitTvCaptionTracks = useCallback((videoId, tracks) => {
    socketRef.current?.emit('tv:caption-tracks', { videoId, tracks });
  }, []);

  const emitTvVoices = useCallback((voices) => {
    socketRef.current?.emit('tv:voices', { voices });
  }, []);

  const refreshVoices = useCallback(
    () => emitAck('tts:refresh-voices', { pin: hostPin }),
    [emitAck, hostPin]
  );

  const triggerTestVoice = useCallback(
    (message = '') => emitAck('tv:test-voice', { message, pin: hostPin }),
    [emitAck, hostPin]
  );

  const clearTestVoiceEvent = useCallback(() => {
    setTestVoiceEvent(null);
  }, []);

  const clearTestCountdownEvent = useCallback(() => {
    setTestCountdownEvent(null);
  }, []);

  const clearTransitionEvent = useCallback(() => {
    setTransitionEvent(null);
  }, []);

  const clearAnnounceEvent = useCallback(() => {
    setAnnounceEvent(null);
  }, []);

  const clearReactionEvent = useCallback(() => {
    setReactionEvent(null);
  }, []);

  const clearSpinWheelEvent = useCallback(() => {
    setSpinWheelEvent(null);
  }, []);

  const clearCloseSpinEvent = useCallback(() => {
    setCloseSpinEvent(null);
  }, []);

  const clearWrappedEvent = useCallback(() => {
    setWrappedEvent(null);
  }, []);

  const clearPhotoEvent = useCallback(() => {
    setPhotoEvent(null);
  }, []);

  const addSongBatch = useCallback(
    (videos, queueKey, shuffle = false) =>
      emitAck('queue:add-batch', {
        videos,
        queueKey,
        shuffle,
        singerName: singerName.trim() || 'ไม่ระบุตัวตน',
        clientId,
      }),
    [emitAck, singerName, clientId]
  );

  const triggerSpinWheel = useCallback(
    (title, items, autoCloseSeconds = 10) =>
      emitAck('tv:spin-wheel', { title, items, autoCloseSeconds, pin: hostPin }),
    [emitAck, hostPin]
  );

  const closeSpinWheel = useCallback(
    () => emitAck('tv:close-spin-wheel', { pin: hostPin }),
    [emitAck, hostPin]
  );

  const triggerShowWrapped = useCallback(
    () => emitAck('tv:show-wrapped', { pin: hostPin }),
    [emitAck, hostPin]
  );

  const sendPartyPhoto = useCallback(
    (dataUrl, caption = '') =>
      emitAck('party:photo', {
        dataUrl,
        caption,
        senderName: singerName.trim() || 'ไม่ระบุตัวตน',
        clientId,
      }),
    [emitAck, singerName, clientId]
  );

  const sendAnnouncement = useCallback(
    (message) => emitAck('tv:announce', { message, pin: hostPin }),
    [emitAck, hostPin]
  );

  const sendReaction = useCallback(
    ({ emoji = '', sfx = '' } = {}) =>
      emitAck('party:react', {
        emoji,
        sfx,
        senderName: singerName.trim() || 'ไม่ระบุตัวตน',
        clientId,
      }),
    [emitAck, singerName, clientId]
  );

  const clearHistory = useCallback(
    () => emitAck('history:clear', { pin: hostPin }),
    [emitAck, hostPin]
  );

  return {
    connected,
    state,
    scheduleState: scheduleTick || state?.scheduleState || null,
    toast,
    showToast,
    testCountdownEvent,
    clearTestCountdownEvent,
    transitionEvent,
    clearTransitionEvent,
    clientId,
    singerName,
    setSingerName,
    hostPin,
    isLocalHost,
    sessionInfoLoaded,
    isHostUnlocked,
    verifyPin,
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
    sendReaction,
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
    closeSpinWheel,
    triggerShowWrapped,
    sendPartyPhoto,
  };
}
