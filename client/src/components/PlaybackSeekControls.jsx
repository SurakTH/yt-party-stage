import { useEffect, useState } from 'react';
import { FastForward, Radio, Rewind } from 'lucide-react';

export function formatMediaTime(totalSeconds) {
  const clamped = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (h > 0) return `${h}:${pad(m)}:${pad(s)}`;
  return `${pad(m)}:${pad(s)}`;
}

/**
 * Parses "15" (minutes), "2.5" (2m30s), "1:30" (mm:ss), or "1:04:04" (hh:mm:ss) into seconds.
 */
export function parseJumpInput(raw) {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s) return null;

  if (s.includes(':')) {
    const parts = s.split(':').map((p) => p.trim());
    if (parts.length < 2 || parts.length > 3 || parts.some((p) => !/^\d+$/.test(p))) {
      return null;
    }
    if (parts.length === 2) {
      const m = Number(parts[0]);
      const sec = Number(parts[1]);
      if (sec >= 60) return null;
      return m * 60 + sec;
    }
    const h = Number(parts[0]);
    const m = Number(parts[1]);
    const sec = Number(parts[2]);
    if (m >= 60 || sec >= 60) return null;
    return h * 3600 + m * 60 + sec;
  }

  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const mins = Number(s);
  if (!Number.isFinite(mins) || mins < 0) return null;
  return Math.round(mins * 60);
}

export function PlaybackSeekControls({
  nowPlaying,
  activeMedia,
  isLiveSlot = false,
  compactJump = false,
  showJump = true,
  progress,
  onSeekRelative,
  onSeekTo,
  onSeekLive,
  showToast,
}) {
  const [draggingSec, setDraggingSec] = useState(null);
  const [jumpText, setJumpText] = useState('');

  const media = activeMedia || nowPlaying;
  const sameVideo =
    Boolean(media?.videoId) && progress?.videoId === media.videoId;
  const duration = sameVideo ? Math.max(0, Number(progress?.duration) || 0) : 0;
  const liveTime = sameVideo ? Math.max(0, Number(progress?.currentTime) || 0) : 0;
  const isLiveStream = sameVideo
    ? Boolean(progress?.isLiveStream)
    : Boolean(isLiveSlot);
  const displayTime = draggingSec !== null ? draggingSec : liveTime;

  useEffect(() => {
    setDraggingSec(null);
    setJumpText('');
  }, [media?.id, media?.videoId]);

  if (!media?.videoId) return null;

  if (isLiveStream) {
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          marginTop: 12,
          paddingTop: 12,
          borderTop: '1px solid var(--border-subtle)',
          flexWrap: 'wrap',
        }}
      >
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 'var(--text-sm)',
            fontWeight: 600,
            color: '#fda4af',
          }}
        >
          <Radio size={15} color="var(--crimson)" />
          ไลฟ์สด (LIVE)
        </div>
        <button
          type="button"
          className="btn-secondary"
          style={{ minHeight: 38, padding: '6px 14px', fontSize: 'var(--text-sm)' }}
          onClick={() => onSeekLive?.()}
        >
          <Radio size={15} color="var(--crimson)" />
          กลับไปจุดสด (LIVE)
        </button>
      </div>
    );
  }

  const sliderMax = Math.max(1, Math.floor(duration));
  const sliderVal = Math.min(Math.floor(displayTime), sliderMax);

  const commitSlider = (val) => {
    const sec = Math.max(0, Math.floor(Number(val) || 0));
    setDraggingSec(null);
    onSeekTo?.(sec);
  };

  const handleJumpSubmit = (e) => {
    e.preventDefault();
    const parsed = parseJumpInput(jumpText);
    if (parsed === null) {
      showToast?.('ใส่เวลาเป็น นาที หรือ นาที:วินาที เช่น 15 หรือ 1:30');
      return;
    }
    const target =
      duration > 1 ? Math.min(Math.max(0, Math.floor(duration) - 1), parsed) : parsed;
    onSeekTo?.(target);
    setJumpText('');
  };

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        marginTop: 12,
        paddingTop: 12,
        borderTop: '1px solid var(--border-subtle)',
      }}
    >
      {/* Live Seek Bar */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div
          className="tabular"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: '0.78rem',
            color: 'var(--text-mist)',
          }}
        >
          <span>{formatMediaTime(displayTime)}</span>
          <span>{duration > 0 ? formatMediaTime(duration) : '--:--'}</span>
        </div>
        <input
          type="range"
          min={0}
          max={sliderMax}
          value={sliderVal}
          disabled={duration <= 0}
          onChange={(e) => setDraggingSec(Number(e.target.value))}
          onMouseUp={(e) => commitSlider(e.currentTarget.value)}
          onTouchEnd={(e) => commitSlider(e.currentTarget.value)}
          style={{ width: '100%', accentColor: 'var(--champagne)' }}
          aria-label="แถบเลื่อนเวลาคลิป"
        />
      </div>

      {/* -10s / +10s Buttons */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <button
          type="button"
          className="btn-secondary"
          style={{ minHeight: 40, padding: '6px 10px', fontSize: 'var(--text-sm)' }}
          onClick={() => onSeekRelative?.(-10)}
        >
          <Rewind size={16} />
          -10 วิ
        </button>
        <button
          type="button"
          className="btn-secondary"
          style={{ minHeight: 40, padding: '6px 10px', fontSize: 'var(--text-sm)' }}
          onClick={() => onSeekRelative?.(10)}
        >
          +10 วิ
          <FastForward size={16} />
        </button>
      </div>

      {/* Jump to Minute / Timestamp */}
      {(!compactJump || showJump) && (
        <form onSubmit={handleJumpSubmit} style={{ display: 'flex', gap: 8 }}>
          <input
            className="field-input"
            style={{ minHeight: 42 }}
            enterKeyHint="go"
            placeholder="ข้ามไปนาที เช่น 15 หรือ 1:30"
            value={jumpText}
            onChange={(e) => setJumpText(e.target.value)}
            aria-label="ข้ามไปนาทีที่ต้องการ"
          />
          <button
            type="submit"
            className="btn-secondary"
            style={{ minHeight: 40, padding: '6px 14px', flexShrink: 0, fontSize: 'var(--text-sm)' }}
          >
            ไปเลย
          </button>
        </form>
      )}
    </div>
  );
}
