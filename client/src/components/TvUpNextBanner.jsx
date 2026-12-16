import { Music2 } from 'lucide-react';

export function TvUpNextBanner({ song, remainingSeconds }) {
  if (!song || !Number.isFinite(remainingSeconds) || remainingSeconds <= 0) {
    return null;
  }

  return (
    <div
      className="tv-upnext-banner"
      style={{
        position: 'fixed',
        top: 66,
        left: 20,
        zIndex: 25,
        maxWidth: 'min(360px, calc(100vw - 40px))',
        pointerEvents: 'none',
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '10px 14px',
        borderRadius: 'var(--radius-md)',
        background: 'var(--bg-glass)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        border: '1px solid var(--border-gold)',
        boxShadow: '0 14px 36px rgba(0, 0, 0, 0.45)',
      }}
    >
      {song.thumbnail ? (
        <img
          src={song.thumbnail}
          alt=""
          style={{
            width: 56,
            height: 40,
            objectFit: 'cover',
            borderRadius: 8,
            flexShrink: 0,
            border: '1px solid var(--border-subtle)',
          }}
        />
      ) : (
        <div
          style={{
            width: 56,
            height: 40,
            borderRadius: 8,
            flexShrink: 0,
            display: 'grid',
            placeItems: 'center',
            background: 'var(--accent-soft)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <Music2 size={18} color="var(--champagne)" />
        </div>
      )}

      <div style={{ minWidth: 0, flex: 1 }}>
        <div
          className="tabular"
          style={{
            fontSize: '0.75rem',
            fontWeight: 700,
            color: 'var(--champagne-bright)',
            letterSpacing: '0.01em',
          }}
        >
          ถัดไปในอีก {Math.ceil(remainingSeconds)} วิ • เตรียมจับไมค์
        </div>
        <div
          style={{
            fontSize: 'var(--text-sm)',
            fontWeight: 600,
            color: 'var(--text-ivory)',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            marginTop: 1,
          }}
        >
          {song.title}
        </div>
        <div
          style={{
            fontSize: '0.75rem',
            color: 'var(--text-mist)',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {song.isAutoDj
            ? '🤖 Auto-DJ'
            : `ขอโดย ${song.singerName || 'ไม่ระบุตัวตน'}`}
        </div>
      </div>
    </div>
  );
}
