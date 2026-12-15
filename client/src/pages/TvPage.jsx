import { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  ExternalLink,
  Maximize2,
  Minimize2,
  Music2,
  QrCode,
  Radio,
  SlidersHorizontal,
  Volume2,
} from 'lucide-react';
import { QrCodeBox } from '../components/QrCodeBox.jsx';
import { YouTubeStage } from '../components/YouTubeStage.jsx';
import { useKaraokeSocket } from '../hooks/useKaraokeSocket.js';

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

function getTargetCountdownSeconds(nowClock, targetHHMM) {
  if (!nowClock || !targetHHMM) return null;
  const [nh, nm, ns] = nowClock.split(':').map(Number);
  const [th, tm] = targetHHMM.split(':').map(Number);
  if ([nh, nm, ns, th, tm].some(Number.isNaN)) return null;
  const nowSec = nh * 3600 + nm * 60 + ns;
  const targetSec = th * 3600 + tm * 60;
  return targetSec >= nowSec ? targetSec - nowSec : 86400 - nowSec + targetSec;
}

export function TvPage() {
  const {
    connected,
    state,
    scheduleState,
    tvErrorNotice,
    sendPlayerCmd,
    emitTvSongEnded,
    emitTvSongError,
    emitTvToggleQr,
  } = useKaraokeSocket({ isTv: true });

  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [liveBadgeVisible, setLiveBadgeVisible] = useState(true);

  const effectiveMode = scheduleState?.effectiveMode || 'karaoke';
  const activeSlot = scheduleState?.activeSlot || null;
  const nextSlot = scheduleState?.nextSlot || null;
  const nowPlaying = state?.nowPlaying || null;
  const nextSong = state?.queue?.[0] || null;
  const showQrOnTv = Boolean(state?.playerState?.showQrOnTv);
  const joinUrl = state?.network?.activeUrl || window.location.origin;

  // Auto-hide minimal label in youtube_live mode after 6 seconds
  useEffect(() => {
    if (effectiveMode !== 'youtube_live') return;
    setLiveBadgeVisible(true);
    const t = setTimeout(() => setLiveBadgeVisible(false), 6000);
    return () => clearTimeout(t);
  }, [effectiveMode, activeSlot?.id, activeSlot?.youtubeVideoId]);

  // Fullscreen state listener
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

  // Keyboard shortcuts: Q = Toggle QR, F = Fullscreen, Space = Play/Pause, N = Next
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      const key = e.key.toLowerCase();
      if (key === 'q') {
        e.preventDefault();
        emitTvToggleQr();
      } else if (key === 'f') {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.code === 'Space' && effectiveMode === 'karaoke' && nowPlaying) {
        e.preventDefault();
        sendPlayerCmd(state?.playerState?.isPlaying ? 'pause' : 'play');
      } else if (key === 'n' && effectiveMode === 'karaoke' && nowPlaying) {
        e.preventDefault();
        sendPlayerCmd('skip');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    emitTvToggleQr,
    effectiveMode,
    nowPlaying,
    sendPlayerCmd,
    state?.playerState?.isPlaying,
  ]);

  const warningText = useMemo(() => {
    if (scheduleState?.waitingForSongEnd && nextSlot) {
      return `กำลังรอเพลงนี้จบ เพื่อสลับไป: ${nextSlot.title}`;
    }
    const level = scheduleState?.warningLevel;
    if (!level) return null;
    const secs =
      scheduleState?.remainingSeconds ?? scheduleState?.secondsUntilNext ?? 0;
    const targetName = nextSlot?.title || 'ช่วงถัดไป';
    if (level === '10sec' || level === '1min' || level === '5min') {
      return `อีก ${formatTimer(secs)} จะเปลี่ยนไป: ${targetName}`;
    }
    return null;
  }, [scheduleState, nextSlot]);

  if (!state) {
    return (
      <div
        className="tv-root"
        style={{ display: 'grid', placeItems: 'center', textAlign: 'center', padding: 24 }}
      >
        <p style={{ color: 'var(--text-muted)' }}>กำลังเชื่อมต่อจอทีวี...</p>
      </div>
    );
  }

  // Initial audio unlock overlay so browser allows autoplay with sound
  if (!audioUnlocked) {
    return (
      <div
        className="tv-root"
        style={{
          display: 'grid',
          placeItems: 'center',
          padding: 32,
          background:
            'radial-gradient(circle at 50% 30%, rgba(245,166,35,0.14), transparent 55%), var(--bg-stage)',
        }}
      >
        <div style={{ maxWidth: 520, textAlign: 'center' }}>
          <h1 style={{ fontSize: '2.25rem', fontWeight: 700, margin: '0 0 12px' }}>
            {state.settings.roomTitle}
          </h1>
          <p style={{ color: 'var(--text-muted)', margin: '0 0 28px', fontSize: '1.05rem' }}>
            กดปุ่มด้านล่าง 1 ครั้งเพื่อเปิดเสียงอัตโนมัติ สำหรับเล่นเพลง YouTube
            และสลับหน้าจอตามตารางเวลาตลอดงาน
          </p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button
              className="btn-primary"
              style={{ padding: '14px 28px', fontSize: '1.05rem' }}
              onClick={() => {
                setAudioUnlocked(true);
                document.documentElement.requestFullscreen?.().catch(() => {});
              }}
            >
              <Volume2 size={20} />
              เริ่มเปิดจอและเปิดเสียง (เต็มจอ)
            </button>
            <button
              className="btn-secondary"
              style={{ padding: '14px 20px' }}
              onClick={() => setAudioUnlocked(true)}
            >
              เปิดแบบไม่เต็มจอ
            </button>
          </div>
          <p style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm)', marginTop: 24 }}>
            คีย์ลัดบนจอทีวี: กด Q เปิด/ปิด QR • กด F เต็มจอ • Space เล่น/หยุด • N ข้ามเพลง
          </p>
        </div>
      </div>
    );
  }

  // Custom Screen Mode
  if (effectiveMode === 'custom_screen' && activeSlot) {
    const customCountdownSec =
      activeSlot.countdownMode === 'slot_end'
        ? scheduleState?.remainingSeconds
        : activeSlot.countdownMode === 'target'
          ? getTargetCountdownSeconds(
              scheduleState?.nowClock,
              activeSlot.countdownTargetTime
            )
          : null;

    return (
      <div
        className="tv-root"
        style={{
          display: 'grid',
          placeItems: 'center',
          textAlign: 'center',
          padding: 48,
          backgroundImage: activeSlot.screenBgImage
            ? `linear-gradient(180deg, rgba(11,11,15,0.58), rgba(11,11,15,0.78)), url(${activeSlot.screenBgImage})`
            : 'radial-gradient(circle at 50% 35%, rgba(245,166,35,0.16), transparent 60%), linear-gradient(180deg, #0B0B0F 0%, #14151D 100%)',
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
      >
        {warningText && <div className="tv-warning-banner tabular">{warningText}</div>}

        <div style={{ maxWidth: 860 }}>
          <h1
            style={{
              fontSize: 'clamp(2.5rem, 6vw, 4.75rem)',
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
                fontSize: 'clamp(1.15rem, 2.2vw, 1.65rem)',
                color: 'var(--text-muted)',
                margin: '0 0 36px',
              }}
            >
              {activeSlot.screenSubtitle}
            </p>
          )}

          <div
            className="tabular"
            style={{
              fontSize: 'clamp(3.25rem, 9vw, 6.75rem)',
              fontWeight: 700,
              color: 'var(--accent-gold)',
              lineHeight: 1,
              letterSpacing: '-0.03em',
            }}
          >
            {customCountdownSec !== null
              ? formatTimer(customCountdownSec)
              : scheduleState?.nowClock || '00:00:00'}
          </div>
          {scheduleState?.remainingSeconds !== null && (
            <p style={{ color: 'var(--text-muted)', marginTop: 20, fontSize: '1.1rem' }} className="tabular">
              ช่วงเวลา {activeSlot.startTime} – {activeSlot.endTime} (เหลือ{' '}
              {formatTimer(scheduleState.remainingSeconds)})
            </p>
          )}
        </div>

        <TvHoverControls
          showQr={showQrOnTv}
          isFullscreen={isFullscreen}
          onToggleQr={emitTvToggleQr}
          onToggleFs={toggleFullscreen}
        />
        {showQrOnTv && <TvQrFloat url={joinUrl} mode={state.network?.activeMode} />}
      </div>
    );
  }

  // YouTube Live / Scheduled Video Mode
  if (effectiveMode === 'youtube_live' && activeSlot) {
    return (
      <div className="tv-root">
        {activeSlot.youtubeVideoId ? (
          <YouTubeStage
            videoId={activeSlot.youtubeVideoId}
            isPlaying={true}
            volume={state.playerState.volume}
            isLive={true}
            onError={(code) => emitTvSongError(activeSlot.youtubeVideoId, code)}
          />
        ) : (
          <div
            style={{
              height: '100%',
              display: 'grid',
              placeItems: 'center',
              textAlign: 'center',
              padding: 32,
            }}
          >
            <div style={{ maxWidth: 640 }}>
              <Radio size={44} color="var(--accent-gold)" style={{ marginBottom: 16 }} />
              <h1 style={{ fontSize: '2.2rem', margin: '0 0 12px' }}>{activeSlot.title}</h1>
              <p style={{ color: 'var(--text-muted)', margin: '0 0 24px' }}>
                ถึงเวลาช่วงถ่ายทอดสดแล้ว แต่ยังไม่ได้ใส่ลิงก์ YouTube ในหน้า Host (/host)
              </p>
              <a href="/host" target="_blank" rel="noreferrer" className="btn-primary">
                <SlidersHorizontal size={18} />
                ไปใส่ลิงก์ YouTube ในหน้า Host
              </a>
            </div>
          </div>
        )}

        {liveBadgeVisible && (
          <div className="tv-hud-top">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Radio size={18} color="var(--alert-coral)" />
              <span style={{ fontWeight: 600 }}>{activeSlot.title}</span>
            </div>
            {scheduleState?.remainingSeconds !== null && (
              <span className="tabular" style={{ color: 'var(--text-muted)' }}>
                เหลือ {formatTimer(scheduleState.remainingSeconds)}
              </span>
            )}
          </div>
        )}

        {warningText && <div className="tv-warning-banner tabular">{warningText}</div>}
        {showQrOnTv && <TvQrFloat url={joinUrl} mode={state.network?.activeMode} />}
        <TvHoverControls
          showQr={showQrOnTv}
          isFullscreen={isFullscreen}
          onToggleQr={emitTvToggleQr}
          onToggleFs={toggleFullscreen}
        />
      </div>
    );
  }

  // Karaoke / MV Mode - Playing
  if (nowPlaying) {
    return (
      <div className="tv-root">
        <YouTubeStage
          videoId={nowPlaying.videoId}
          isPlaying={state.playerState.isPlaying}
          volume={state.playerState.volume}
          playbackNonce={state.playerState.playbackNonce}
          isLive={false}
          onEnded={emitTvSongEnded}
          onError={(code) => emitTvSongError(nowPlaying.videoId, code)}
        />

        {/* Slim top HUD bar - never touches bottom lyrics */}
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
              <Music2 size={17} color="var(--accent-gold)" style={{ flexShrink: 0 }} />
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
              <span style={{ color: 'var(--accent-gold)', fontSize: 'var(--text-sm)', flexShrink: 0 }}>
                ({nowPlaying.singerName})
              </span>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 18,
              flexShrink: 0,
              fontSize: 'var(--text-sm)',
              color: 'var(--text-muted)',
            }}
          >
            {nextSong ? (
              <span
                style={{
                  maxWidth: 260,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                ถัดไป: <strong style={{ color: 'var(--text-primary)' }}>{nextSong.title}</strong>
              </span>
            ) : (
              <span>ยังไม่มีคิวถัดไป</span>
            )}

            {scheduleState?.remainingSeconds !== null && (
              <span
                className="tabular"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  color: 'var(--text-primary)',
                  fontWeight: 600,
                }}
              >
                <Clock size={15} color="var(--accent-gold)" />
                {formatTimer(scheduleState.remainingSeconds)}
              </span>
            )}
          </div>
        </div>

        {warningText && <div className="tv-warning-banner tabular">{warningText}</div>}

        {tvErrorNotice && (
          <div
            className="toast-banner"
            style={{
              top: 76,
              background: 'rgba(20,21,29,0.96)',
              borderColor: 'var(--alert-coral)',
              display: 'flex',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <span>{tvErrorNotice.message}</span>
            {tvErrorNotice.url && (
              <a
                href={tvErrorNotice.url}
                target="_blank"
                rel="noreferrer"
                className="btn-secondary"
                style={{ padding: '4px 10px', fontSize: 'var(--text-sm)' }}
              >
                เปิดบน YouTube <ExternalLink size={14} />
              </a>
            )}
          </div>
        )}

        {/* QR Code hidden by default during playback; shown only when toggled */}
        {showQrOnTv && <TvQrFloat url={joinUrl} mode={state.network?.activeMode} />}

        <TvHoverControls
          showQr={showQrOnTv}
          isFullscreen={isFullscreen}
          onToggleQr={emitTvToggleQr}
          onToggleFs={toggleFullscreen}
        />
      </div>
    );
  }

  // Karaoke / MV Lobby (Queue Empty)
  return (
    <div
      className="tv-root"
      style={{
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1.2fr) minmax(0, 0.9fr)',
        alignItems: 'center',
        gap: 48,
        padding: '48px 64px',
        background:
          'radial-gradient(circle at 75% 40%, rgba(245,166,35,0.13), transparent 55%), var(--bg-stage)',
      }}
    >
      {warningText && <div className="tv-warning-banner tabular">{warningText}</div>}

      <div>
        <div
          className="tabular"
          style={{
            fontSize: '3.5rem',
            fontWeight: 700,
            color: 'var(--accent-gold)',
            lineHeight: 1,
            marginBottom: 16,
          }}
        >
          {scheduleState?.nowClock || '00:00:00'}
        </div>

        <h1
          style={{
            fontSize: 'clamp(2.25rem, 4.5vw, 3.5rem)',
            fontWeight: 700,
            letterSpacing: '-0.02em',
            margin: '0 0 12px',
            lineHeight: 1.15,
          }}
        >
          {state.settings.roomTitle}
        </h1>
        <p style={{ fontSize: '1.2rem', color: 'var(--text-muted)', margin: '0 0 32px' }}>
          สแกน QR Code ด้านขวาจากมือถือ เพื่อเลือกเพลง คาราโอเกะ หรือ MV ลงคิวได้เลย
        </p>

        <div className="surface-panel" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ color: 'var(--text-muted)' }}>ช่วงเวลาปัจจุบัน</span>
            <span style={{ fontWeight: 600 }}>
              {activeSlot ? activeSlot.title : 'โหมดเปิดอิสระ (คิวเพลง YouTube)'}
            </span>
          </div>
          {scheduleState?.remainingSeconds !== null && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ color: 'var(--text-muted)' }}>เหลือเวลาช่วงนี้</span>
              <span className="tabular" style={{ fontWeight: 600, color: 'var(--accent-gold)' }}>
                {formatTimer(scheduleState.remainingSeconds)}
              </span>
            </div>
          )}
          {nextSlot && (
            <div
              className="divider-row"
              style={{
                paddingTop: 10,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <span style={{ color: 'var(--text-muted)' }}>ถัดไปเวลา {nextSlot.startTime}</span>
              <span style={{ fontWeight: 500 }}>{nextSlot.title}</span>
            </div>
          )}
          <div
            className="divider-row"
            style={{
              paddingTop: 10,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: 'var(--text-sm)',
              color: connected ? 'var(--status-mint)' : 'var(--alert-coral)',
            }}
          >
            <span>สถานะการเชื่อมต่อ</span>
            <span>{connected ? 'พร้อมรับคิวเพลง' : 'กำลังเชื่อมต่อใหม่...'}</span>
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
        <QrCodeBox value={joinUrl} size={260} />
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontWeight: 600, fontSize: '1.15rem', marginBottom: 4 }}>
            สแกนเพื่อเลือกเพลงบนมือถือ
          </div>
          <div
            style={{
              color: 'var(--text-muted)',
              fontSize: 'var(--text-body)',
              wordBreak: 'break-all',
            }}
          >
            {joinUrl}
          </div>
          <div style={{ color: 'var(--accent-gold)', fontSize: 'var(--text-sm)', marginTop: 6 }}>
            {state.network?.activeMode === 'tailscale'
              ? 'โหมด Tailscale (เข้าผ่าน 4G/5G ส่วนตัว)'
              : state.network?.activeMode === 'custom'
                ? 'โหมดลิงก์ส่วนตัว (MagicDNS)'
                : 'โหมด Wi-Fi ในบ้าน (LAN)'}
          </div>
        </div>
      </div>

      <TvHoverControls
        showQr={showQrOnTv}
        isFullscreen={isFullscreen}
        onToggleQr={emitTvToggleQr}
        onToggleFs={toggleFullscreen}
      />
    </div>
  );
}

function TvQrFloat({ url, mode }) {
  return (
    <div className="tv-qr-float">
      <QrCodeBox value={url} size={146} />
      <div style={{ fontSize: 'var(--text-sm)', fontWeight: 600 }}>สแกนเพิ่มเพลง</div>
      <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-muted)' }}>
        {mode === 'tailscale' ? 'Tailscale' : 'Wi-Fi เดียวกัน'}
      </div>
    </div>
  );
}

function TvHoverControls({ showQr, isFullscreen, onToggleQr, onToggleFs }) {
  return (
    <div className="tv-controls-hover">
      <button
        className="btn-secondary"
        onClick={onToggleQr}
        title="เปิด/ปิด QR Code (ปุ่ม Q)"
      >
        <QrCode size={16} />
        {showQr ? 'ซ่อน QR' : 'แสดง QR'}
      </button>
      <button
        className="btn-secondary"
        onClick={onToggleFs}
        title="เต็มจอ (ปุ่ม F)"
      >
        {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
      </button>
      <a href="/host" target="_blank" rel="noreferrer" className="btn-secondary">
        <SlidersHorizontal size={16} />
        Host
      </a>
    </div>
  );
}
