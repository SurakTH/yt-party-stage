import { useEffect, useRef } from 'react';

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

export function YouTubeStage({
  videoId,
  isPlaying = true,
  volume = 85,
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
  const callbacksRef = useRef({ onEnded, onError, isLive });

  callbacksRef.current = { onEnded, onError, isLive };

  useEffect(() => {
    let destroyed = false;
    const mountEl = hostRef.current;
    if (!mountEl) return;

    loadYouTubeIframeApi().then((YT) => {
      if (destroyed || !mountEl) return;

      const playerDiv = document.createElement('div');
      mountEl.innerHTML = '';
      mountEl.appendChild(playerDiv);

      currentVideoRef.current = videoId || '';
      currentNonceRef.current = playbackNonce;

      playerRef.current = new YT.Player(playerDiv, {
        width: '100%',
        height: '100%',
        videoId: videoId || '',
        playerVars: {
          autoplay: 1,
          controls: 1,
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
            e.target.setVolume(volume);
            if (isPlaying) {
              e.target.playVideo();
            } else {
              e.target.pauseVideo();
            }
          },
          onStateChange: (e) => {
            if (destroyed) return;
            if (e.data === YT.PlayerState.ENDED && !callbacksRef.current.isLive) {
              callbacksRef.current.onEnded?.();
            }
          },
          onError: (e) => {
            if (destroyed) return;
            callbacksRef.current.onError?.(e.data);
          },
        },
      });
    });

    return () => {
      destroyed = true;
      readyRef.current = false;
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
      player.loadVideoById(videoId);
    }
  }, [videoId, playbackNonce]);

  // Sync play/pause
  useEffect(() => {
    const player = playerRef.current;
    if (!player || !readyRef.current) return;
    try {
      if (isPlaying) {
        player.playVideo();
      } else {
        player.pauseVideo();
      }
    } catch {
      // ignore
    }
  }, [isPlaying]);

  // Sync volume
  useEffect(() => {
    const player = playerRef.current;
    if (!player || !readyRef.current) return;
    try {
      player.setVolume(volume);
    } catch {
      // ignore
    }
  }, [volume]);

  return (
    <div
      ref={hostRef}
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        backgroundColor: '#000',
      }}
    />
  );
}
