import { useEffect, useRef, useState } from 'react';
import { Volume2 } from 'lucide-react';

let ytApiPromise = null;

function loadYouTubeIframeApi() {
  if (typeof window === 'undefined') return Promise.reject();
  if (window.YT && window.YT.Player) {
    return Promise.resolve(window.YT);
  }
  if (!ytApiPromise) {
    ytApiPromise = new Promise((resolve) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        if (typeof prev === 'function') prev();
        resolve(window.YT);
      };
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      document.head.appendChild(tag);
    });
  }
  return ytApiPromise;
}

function getEffectiveVolume(volume, ducked) {
  return ducked ? Math.min(volume, 25) : volume;
}

export function YouTubeStage({
  videoId,
  isPlaying = true,
  volume = 85,
  ducked = false,
  playbackNonce = 0,
  isLive = false,
  onEnded,
  onError,
}) {
  const hostRef = useRef(null);
  const playerRef = useRef(null);
  const readyRef = useRef(false);
  const currentVideoRef = useRef('');
  const currentNonceRef = useRef(playbackNonce);
  const watchdogRef = useRef(null);
  const latestPropsRef = useRef({
    videoId,
    isPlaying,
    volume,
    ducked,
    playbackNonce,
    isLive,
    onEnded,
    onError,
  });

  latestPropsRef.current = {
    videoId,
    isPlaying,
    volume,
    ducked,
    playbackNonce,
    isLive,
    onEnded,
    onError,
  };

  const [needsUnmute, setNeedsUnmute] = useState(false);

  function clearWatchdog() {
    if (watchdogRef.current) {
      clearTimeout(watchdogRef.current);
      watchdogRef.current = null;
    }
  }

  function armAutoplayWatchdog(player) {
    clearWatchdog();
    if (!player || !latestPropsRef.current.isPlaying) return;

    watchdogRef.current = setTimeout(() => {
      try {
        if (!latestPropsRef.current.isPlaying) return;
        const st = player.getPlayerState?.();
        // If browser blocked unmuted autoplay (-1 UNSTARTED, 5 CUED, or 2 PAUSED)
        if (st === -1 || st === 5 || st === 2 || st === undefined) {
          player.mute();
          player.playVideo();
          setNeedsUnmute(true);
        }
      } catch {
        // ignore
      }
    }, 2000);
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
          origin: window.location.origin,
        },
        events: {
          onReady: (e) => {
            if (destroyed) return;
            readyRef.current = true;
            const latest = latestPropsRef.current;
            e.target.setVolume(getEffectiveVolume(latest.volume, latest.ducked));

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
              try {
                if (!e.target.isMuted?.()) {
                  setNeedsUnmute(false);
                }
              } catch {
                // ignore
              }
            }
            if (e.data === YT.PlayerState.ENDED && !latest.isLive) {
              clearWatchdog();
              latest.onEnded?.(currentVideoRef.current || latest.videoId);
            }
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
    });

    return () => {
      destroyed = true;
      readyRef.current = false;
      clearWatchdog();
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

  // Sync volume (auto-ducks to 25% while Siri or song pop-up is active)
  useEffect(() => {
    const player = playerRef.current;
    if (!player || !readyRef.current) return;
    try {
      player.setVolume(getEffectiveVolume(volume, ducked));
    } catch {
      // ignore
    }
  }, [volume, ducked]);

  const handleUnmuteClick = () => {
    const player = playerRef.current;
    if (!player) return;
    try {
      player.unMute();
      player.setVolume(
        getEffectiveVolume(latestPropsRef.current.volume, latestPropsRef.current.ducked)
      );
      player.playVideo();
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
