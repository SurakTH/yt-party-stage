import { useEffect, useRef, useState } from 'react';
import { Volume2 } from 'lucide-react';

let ytApiPromise = null;
let tabAutoplayUnlocked = false;

function loadYouTubeIframeApi() {
  if (typeof window === 'undefined') return Promise.reject();
  if (window.YT && window.YT.Player) {
    return Promise.resolve(window.YT);
  }
  if (!ytApiPromise) {
    ytApiPromise = new Promise((resolve, reject) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        if (typeof prev === 'function') prev();
        resolve(window.YT);
      };
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.onerror = () => {
        ytApiPromise = null;
        reject(new Error('YouTube IFrame API load failed'));
      };
      document.head.appendChild(tag);
    });
  }
  return ytApiPromise;
}

function getEffectiveVolume(volume, ducked, duckVolume = 25) {
  const duckCap = Math.min(50, Math.max(0, Number(duckVolume ?? 25)));
  return ducked ? Math.min(volume, duckCap) : volume;
}

export function YouTubeStage({
  videoId,
  songId = '',
  isPlaying = true,
  volume = 85,
  ducked = false,
  duckVolume = 25,
  playbackNonce = 0,
  isLive = false,
  captionsEnabled = false,
  captionLang = 'th',
  seekCommand = null,
  onProgress,
  onCaptionTracks,
  onPlaying,
  onEnded,
  onError,
}) {
  const hostRef = useRef(null);
  const playerRef = useRef(null);
  const readyRef = useRef(false);
  const currentVideoRef = useRef('');
  const currentNonceRef = useRef(playbackNonce);
  const watchdogRef = useRef(null);
  const retryTimerRef = useRef(null);
  const captionSyncTimerRef = useRef(null);
  const captionModuleTimerRef = useRef(null);
  const lastSeekNonceRef = useRef(0);
  const endedKeyRef = useRef('');
  const lastSentTracksKeyRef = useRef('');
  const lastSentProgressRef = useRef({ videoId: '', sec: -1, dur: -1 });
  const latestPropsRef = useRef({
    videoId,
    songId,
    isPlaying,
    volume,
    ducked,
    duckVolume,
    playbackNonce,
    isLive,
    captionsEnabled,
    captionLang,
    onProgress,
    onCaptionTracks,
    onPlaying,
    onEnded,
    onError,
  });

  latestPropsRef.current = {
    videoId,
    songId,
    isPlaying,
    volume,
    ducked,
    duckVolume,
    playbackNonce,
    isLive,
    captionsEnabled,
    captionLang,
    onProgress,
    onCaptionTracks,
    onPlaying,
    onEnded,
    onError,
  };

  const [needsUnmute, setNeedsUnmute] = useState(false);

  function syncCaptionsWithPlayer(player, enabled, lang) {
    if (!player) return;
    try {
      const rawList = player.getOption?.('captions', 'tracklist');
      if (Array.isArray(rawList) && currentVideoRef.current) {
        const seen = new Set();
        const tracks = [];
        for (const t of rawList) {
          const code = typeof t?.languageCode === 'string' ? t.languageCode.trim() : '';
          if (!code || seen.has(code.toLowerCase())) continue;
          seen.add(code.toLowerCase());
          tracks.push({
            languageCode: code,
            displayName: String(t.displayName || t.languageName || code).slice(0, 40),
          });
        }
        const key = `${currentVideoRef.current}|${tracks.map((t) => t.languageCode).join(',')}`;
        if (key !== lastSentTracksKeyRef.current) {
          lastSentTracksKeyRef.current = key;
          latestPropsRef.current.onCaptionTracks?.(currentVideoRef.current, tracks);
        }
      }

      if (!enabled) {
        player.setOption?.('captions', 'track', {});
        player.unloadModule?.('captions');
        return;
      }

      player.loadModule?.('captions');
      const targetLang = String(lang || 'th').trim() || 'th';
      const lower = targetLang.toLowerCase();
      let targetTrack = { languageCode: targetLang };
      if (Array.isArray(rawList) && rawList.length > 0) {
        const exact = rawList.find(
          (t) => String(t?.languageCode || '').toLowerCase() === lower
        );
        const prefix =
          exact ||
          rawList.find((t) =>
            String(t?.languageCode || '')
              .toLowerCase()
              .startsWith(`${lower}-`)
          );
        if (prefix) targetTrack = prefix;
      }
      player.setOption?.('captions', 'track', targetTrack);
    } catch {
      // Never break playback if a video has no captions module
    }
  }

  function clearWatchdog() {
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    if (watchdogRef.current) {
      clearTimeout(watchdogRef.current);
      watchdogRef.current = null;
    }
  }

  function armAutoplayWatchdog(player) {
    clearWatchdog();
    if (!player || !latestPropsRef.current.isPlaying) return;

    // Stage 1 (1.5s): recover stuck UNSTARTED/PAUSED/CUED video WITHOUT muting
    retryTimerRef.current = setTimeout(() => {
      try {
        if (!latestPropsRef.current.isPlaying) return;
        const st = player.getPlayerState?.();
        if (st === -1 || st === 5 || st === 2 || st === undefined) {
          player.playVideo();
        }
      } catch {
        // ignore
      }
    }, 1500);

    // Stage 2 (3.5s): if browser still blocks unmuted autoplay, fall back to muted playback + prompt
    watchdogRef.current = setTimeout(() => {
      try {
        if (!latestPropsRef.current.isPlaying) return;
        const st = player.getPlayerState?.();
        if (st === -1 || st === 5 || st === 2 || st === undefined) {
          if (!tabAutoplayUnlocked || st === -1 || st === 5 || st === 2 || st === undefined) {
            player.mute();
            player.playVideo();
            setNeedsUnmute(true);
          }
        }
      } catch {
        // ignore
      }
    }, 3500);
  }

  useEffect(() => {
    let destroyed = false;
    const mountEl = hostRef.current;
    if (!mountEl) return;

    loadYouTubeIframeApi().then((YT) => {
      if (destroyed || !mountEl) return;

      const playerDiv = document.createElement('div');
      mountEl.innerHTML = '';
      mountEl.appendChild(playerDiv);

      const initialVideoId = latestPropsRef.current.videoId || '';
      currentVideoRef.current = initialVideoId;
      currentNonceRef.current = latestPropsRef.current.playbackNonce;

      playerRef.current = new YT.Player(playerDiv, {
        width: '100%',
        height: '100%',
        host: 'https://www.youtube.com',
        videoId: initialVideoId,
        playerVars: {
          autoplay: latestPropsRef.current.isPlaying ? 1 : 0,
          controls: 1,
          enablejsapi: 1,
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
          iv_load_policy: 3,
          cc_load_policy: latestPropsRef.current.captionsEnabled ? 1 : 0,
          cc_lang_pref: latestPropsRef.current.captionLang || 'th',
          origin: window.location.origin,
        },
        events: {
          onReady: (e) => {
            if (destroyed) return;
            readyRef.current = true;
            const latest = latestPropsRef.current;
            e.target.setVolume(
              getEffectiveVolume(latest.volume, latest.ducked, latest.duckVolume)
            );

            if (latest.videoId && latest.videoId !== initialVideoId) {
              currentVideoRef.current = latest.videoId;
              currentNonceRef.current = latest.playbackNonce;
              if (latest.isPlaying) {
                e.target.loadVideoById(latest.videoId);
                armAutoplayWatchdog(e.target);
              } else {
                clearWatchdog();
                e.target.cueVideoById(latest.videoId);
              }
              return;
            }

            if (latest.isPlaying) {
              e.target.playVideo();
              armAutoplayWatchdog(e.target);
            } else {
              clearWatchdog();
              e.target.pauseVideo();
            }
          },
          onStateChange: (e) => {
            if (destroyed) return;
            const latest = latestPropsRef.current;
            if (e.data === YT.PlayerState.PLAYING) {
              clearWatchdog();
              latest.onPlaying?.();
              syncCaptionsWithPlayer(e.target, latest.captionsEnabled, latest.captionLang);
              if (captionSyncTimerRef.current) clearTimeout(captionSyncTimerRef.current);
              captionSyncTimerRef.current = setTimeout(() => {
                const cur = latestPropsRef.current;
                syncCaptionsWithPlayer(e.target, cur.captionsEnabled, cur.captionLang);
              }, 1200);
              try {
                if (!e.target.isMuted?.()) {
                  tabAutoplayUnlocked = true;
                  setNeedsUnmute(false);
                }
              } catch {
                // ignore
              }
            }
            if (e.data === YT.PlayerState.ENDED && !latest.isLive) {
              clearWatchdog();
              const vid = currentVideoRef.current || latest.videoId;
              const endKey = `${vid}:${latest.songId}:${latest.playbackNonce}`;
              if (endedKeyRef.current === endKey) return;
              endedKeyRef.current = endKey;
              latest.onEnded?.(vid, latest.songId);
            }
          },
          onApiChange: () => {
            if (destroyed || !playerRef.current) return;
            const latest = latestPropsRef.current;
            syncCaptionsWithPlayer(
              playerRef.current,
              latest.captionsEnabled,
              latest.captionLang
            );
          },
          onError: (e) => {
            if (destroyed) return;
            clearWatchdog();
            const latest = latestPropsRef.current;
            latest.onError?.({
              videoId: currentVideoRef.current || latest.videoId,
              code: e.data,
            });
          },
        },
      });
    })
      .catch(() => {});

    return () => {
      destroyed = true;
      readyRef.current = false;
      clearWatchdog();
      if (captionSyncTimerRef.current) clearTimeout(captionSyncTimerRef.current);
      if (captionModuleTimerRef.current) clearTimeout(captionModuleTimerRef.current);
      try {
        playerRef.current?.destroy();
      } catch {
        // ignore
      }
      playerRef.current = null;
    };
  }, []);

  // Sync videoId & replay nonce
  useEffect(() => {
    const player = playerRef.current;
    if (!player || !readyRef.current || !videoId) return;
    if (
      currentVideoRef.current !== videoId ||
      currentNonceRef.current !== playbackNonce
    ) {
      currentVideoRef.current = videoId;
      currentNonceRef.current = playbackNonce;
      lastSentTracksKeyRef.current = '';
      if (isPlaying) {
        player.loadVideoById(videoId);
        armAutoplayWatchdog(player);
      } else {
        clearWatchdog();
        player.cueVideoById(videoId);
      }
    }
  }, [videoId, playbackNonce, isPlaying]);

  // Sync play/pause
  useEffect(() => {
    const player = playerRef.current;
    if (!player || !readyRef.current) return;
    try {
      if (isPlaying) {
        player.playVideo();
        armAutoplayWatchdog(player);
      } else {
        clearWatchdog();
        player.pauseVideo();
      }
    } catch {
      // ignore
    }
  }, [isPlaying]);

  // Sync volume (auto-ducks to configurable duckVolume while Siri or song pop-up is active)
  useEffect(() => {
    const player = playerRef.current;
    if (!player || !readyRef.current) return;
    try {
      player.setVolume(getEffectiveVolume(volume, ducked, duckVolume));
    } catch {
      // ignore
    }
  }, [volume, ducked, duckVolume]);

  // Sync captions (CC on/off & language) without reloading the video
  useEffect(() => {
    const player = playerRef.current;
    if (!player || !readyRef.current) return;
    syncCaptionsWithPlayer(player, captionsEnabled, captionLang);
    if (captionModuleTimerRef.current) {
      clearTimeout(captionModuleTimerRef.current);
      captionModuleTimerRef.current = null;
    }
    if (captionsEnabled) {
      captionModuleTimerRef.current = setTimeout(() => {
        captionModuleTimerRef.current = null;
        syncCaptionsWithPlayer(player, captionsEnabled, captionLang);
      }, 180);
    }
  }, [captionsEnabled, captionLang]);

  // Report currentTime/duration/isLiveStream once per second (only when changed)
  useEffect(() => {
    const timer = setInterval(() => {
      const player = playerRef.current;
      if (!player || !readyRef.current || !currentVideoRef.current) return;
      try {
        const cur = Math.max(0, Math.floor(Number(player.getCurrentTime?.() || 0)));
        const dur = Math.max(0, Math.floor(Number(player.getDuration?.() || 0)));
        const vData = player.getVideoData?.();
        const isLiveStream =
          Boolean(vData?.isLive) || (latestPropsRef.current.isLive && dur <= 0);
        const prev = lastSentProgressRef.current;
        if (
          prev.videoId !== currentVideoRef.current ||
          prev.sec !== cur ||
          prev.dur !== dur ||
          prev.isLiveStream !== isLiveStream
        ) {
          lastSentProgressRef.current = {
            videoId: currentVideoRef.current,
            sec: cur,
            dur,
            isLiveStream,
          };
          latestPropsRef.current.onProgress?.({
            videoId: currentVideoRef.current,
            currentTime: cur,
            duration: dur,
            isLiveStream,
          });
        }
      } catch {
        // ignore
      }
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Handle Host seek commands (-10s/+10s, jump-to-minute, or back-to-live) without reloading video
  useEffect(() => {
    if (!seekCommand || seekCommand.nonce === lastSeekNonceRef.current) return;
    const player = playerRef.current;
    if (!player || !readyRef.current) return;
    if (
      seekCommand.videoId &&
      currentVideoRef.current &&
      seekCommand.videoId !== currentVideoRef.current
    ) {
      return;
    }
    lastSeekNonceRef.current = seekCommand.nonce;
    try {
      const dur = Number(player.getDuration?.() || 0);
      const vData = player.getVideoData?.();
      const isLiveStream =
        Boolean(vData?.isLive) || (latestPropsRef.current.isLive && dur <= 0);

      if (seekCommand.type === 'live') {
        if (dur > 0) {
          player.seekTo(dur, true);
          player.playVideo();
        } else {
          player.loadVideoById(currentVideoRef.current);
        }
        return;
      }

      if (isLiveStream) return;

      const cur = Number(player.getCurrentTime?.() || 0);
      const rawTarget =
        seekCommand.type === 'relative'
          ? cur + Number(seekCommand.value || 0)
          : Number(seekCommand.value || 0);
      const target = Math.max(
        0,
        dur > 1 ? Math.min(dur - 1, rawTarget) : Math.max(0, rawTarget)
      );
      player.seekTo(target, true);
      const secInt = Math.floor(target);
      const durInt = Math.max(0, Math.floor(dur));
      lastSentProgressRef.current = {
        videoId: currentVideoRef.current,
        sec: secInt,
        dur: durInt,
        isLiveStream: false,
      };
      latestPropsRef.current.onProgress?.({
        videoId: currentVideoRef.current,
        currentTime: secInt,
        duration: durInt,
        isLiveStream: false,
      });
    } catch {
      // ignore
    }
  }, [seekCommand]);

  const handleUnmuteClick = () => {
    const player = playerRef.current;
    if (!player) return;
    try {
      player.unMute();
      player.setVolume(
        getEffectiveVolume(
          latestPropsRef.current.volume,
          latestPropsRef.current.ducked,
          latestPropsRef.current.duckVolume
        )
      );
      player.playVideo();
      tabAutoplayUnlocked = true;
      setNeedsUnmute(false);
    } catch {
      // ignore
    }
  };

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        backgroundColor: '#000',
      }}
    >
      <div
        ref={hostRef}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
        }}
      />

      {needsUnmute && (
        <button
          type="button"
          onClick={handleUnmuteClick}
          className="btn-primary"
          style={{
            position: 'fixed',
            top: 72,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 50,
            padding: '12px 22px',
            boxShadow: '0 12px 32px rgba(0, 0, 0, 0.65)',
          }}
        >
          <Volume2 size={18} />
          แตะ 1 ครั้งเพื่อเปิดเสียง (เบราว์เซอร์ปิดเสียงอัตโนมัติ)
        </button>
      )}
    </div>
  );
}
