import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CalendarClock,
  Clock,
  ExternalLink,
  ListMusic,
  Maximize2,
  Minimize2,
  Music2,
  Pause,
  Play,
  QrCode,
  Radio,
  RotateCcw,
  Settings,
  SkipForward,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { QrCodeBox } from '../components/QrCodeBox.jsx';
import { SchedulePanel } from '../components/SchedulePanel.jsx';
import { SettingsPanel } from '../components/SettingsPanel.jsx';
import { SongSearchBox } from '../components/SongSearchBox.jsx';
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
    toast,
    showToast,
    hostPin,
    addSong,
    removeSong,
    reorderQueue,
    playNext,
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
    emitTvSongEnded,
    emitTvSongError,
    emitTvToggleQr,
  } = useKaraokeSocket({ isTv: true });

  const [drawer, setDrawer] = useState(null); // null | 'queue' | 'schedule' | 'settings'
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [liveBadgeVisible, setLiveBadgeVisible] = useState(true);
  const [embedError, setEmbedError] = useState(null); // { videoId, code, autoSkipLeft, cancelled }

  const effectiveMode = scheduleState?.effectiveMode || 'karaoke';
  const activeSlot = scheduleState?.activeSlot || null;
  const nextSlot = scheduleState?.nextSlot || null;
  const nowPlaying = state?.nowPlaying || null;
  const queue = state?.queue || [];
  const nextSong = queue[0] || null;
  const showQrOnTv = Boolean(state?.playerState?.showQrOnTv);
  const joinUrl = state?.network?.activeUrl || window.location.origin;

  // Clear embedError whenever the current song changes
  useEffect(() => {
    setEmbedError(null);
  }, [nowPlaying?.videoId, nowPlaying?.id, effectiveMode]);

  // Countdown auto-skip ONLY when there is a next song and user didn't cancel
  useEffect(() => {
    if (!embedError || embedError.cancelled || queue.length === 0) return;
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
  }, [embedError, queue.length, sendPlayerCmd]);

  // Auto-hide minimal label in youtube_live mode after 6s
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

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      const key = e.key.toLowerCase();
      if (key === 'escape' && drawer) {
        setDrawer(null);
      } else if (key === 'q') {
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
    drawer,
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
    return `อีก ${formatTimer(secs)} จะเปลี่ยนไป: ${targetName}`;
  }, [scheduleState, nextSlot]);

  if (!state) {
    return (
      <div className="tv-root" style={{ display: 'grid', placeItems: 'center' }}>
        <p style={{ color: 'var(--text-muted)' }}>กำลังเปิดเวที...</p>
      </div>
    );
  }

  const handleYouTubeError = (errInfo) => {
    const vid = errInfo?.videoId || nowPlaying?.videoId || '';
    const code = errInfo?.code || 150;
    emitTvSongError(vid, code);
    if (effectiveMode === 'karaoke') {
      setEmbedError({
        videoId: vid,
        code,
        autoSkipLeft: 5,
        cancelled: false,
      });
    }
  };

  const dockProps = {
    queueCount: queue.length,
    showQr: showQrOnTv,
    isFullscreen,
    drawer,
    alwaysVisible: Boolean(drawer || !nowPlaying || effectiveMode !== 'karaoke'),
    onOpenDrawer: (name) => setDrawer((curr) => (curr === name ? null : name)),
    onToggleQr: emitTvToggleQr,
    onToggleFs: toggleFullscreen,
  };

  const renderDrawer = () => {
    if (!drawer) return null;
    return (
      <>
        <div className="drawer-backdrop" onClick={() => setDrawer(null)} />
        <aside className="drawer-panel" aria-label="แผงควบคุม">
          <div className="drawer-header">
            <strong style={{ fontSize: 'var(--text-lg)' }}>
              {drawer === 'queue'
                ? 'คิวเพลง & ค้นหา'
                : drawer === 'schedule'
                  ? 'ตั้งเวลาอัตโนมัติ'
                  : 'ตั้งค่าห้อง & เครือข่าย'}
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
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                    <button
                      className="btn-primary"
                      onClick={() =>
                        sendPlayerCmd(state.playerState.isPlaying ? 'pause' : 'play')
                      }
                    >
                      {state.playerState.isPlaying ? <Pause size={16} /> : <Play size={16} />}
                      {state.playerState.isPlaying ? 'หยุด' : 'เล่น'}
                    </button>
                    <button className="btn-secondary" onClick={() => sendPlayerCmd('skip')}>
                      <SkipForward size={16} />
                      ข้าม
                    </button>
                    <button className="btn-secondary" onClick={() => sendPlayerCmd('replay')}>
                      <RotateCcw size={16} />
                      เริ่มใหม่
                    </button>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Volume2 size={16} color="var(--text-muted)" />
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={state.playerState.volume}
                      onChange={(e) => sendPlayerCmd('volume', Number(e.target.value))}
                      style={{ flex: 1, accentColor: 'var(--accent-gold)' }}
                    />
                    <span className="tabular" style={{ width: 38, textAlign: 'right', fontSize: 'var(--text-sm)' }}>
                      {state.playerState.volume}%
                    </span>
                  </div>
                </div>

                {/* Add Song Search */}
                <SongSearchBox onAddSong={addSong} compact />

                {/* Queue List */}
                <div className="surface-panel" style={{ padding: 14 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 10,
                    }}
                  >
                    <strong>คิวถัดไป ({queue.length})</strong>
                    {queue.length > 0 && (
                      <button
                        className="btn-danger"
                        style={{ padding: '4px 10px', fontSize: 'var(--text-sm)' }}
                        onClick={clearQueue}
                      >
                        ล้างคิว
                      </button>
                    )}
                  </div>
                  {queue.length === 0 ? (
                    <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 'var(--text-sm)' }}>
                      ยังไม่มีคิวถัดไป
                    </p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                      {queue.map((song, idx) => (
                        <div
                          key={song.id}
                          className={idx > 0 ? 'divider-row' : ''}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            padding: '8px 0',
                          }}
                        >
                          <span className="tabular" style={{ width: 20, color: 'var(--text-muted)' }}>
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
                            <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-muted)' }}>
                              {song.singerName}
                            </div>
                          </div>
                          {idx > 0 && (
                            <button
                              className="btn-icon"
                              style={{ width: 32, height: 32 }}
                              title="เล่นถัดไป"
                              onClick={() => playNext(song.id)}
                            >
                              <Radio size={14} color="var(--accent-gold)" />
                            </button>
                          )}
                          <button
                            className="btn-icon"
                            style={{ width: 32, height: 32 }}
                            disabled={idx === 0}
                            onClick={() => reorderQueue(idx, idx - 1)}
                          >
                            <ArrowUp size={14} />
                          </button>
                          <button
                            className="btn-icon"
                            style={{ width: 32, height: 32 }}
                            disabled={idx === queue.length - 1}
                            onClick={() => reorderQueue(idx, idx + 1)}
                          >
                            <ArrowDown size={14} />
                          </button>
                          <button
                            className="btn-icon"
                            style={{ width: 32, height: 32 }}
                            onClick={() => removeSong(song.id)}
                          >
                            <Trash2 size={14} color="var(--alert-coral)" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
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
                showToast={showToast}
                updateSettings={updateSettings}
                verifyPin={verifyPin}
                showHostWindowLink
              />
            )}
          </div>
        </aside>
      </>
    );
  };

  return (
    <>
      {toast && <div className="toast-banner">{toast}</div>}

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
              {(() => {
                const sec =
                  activeSlot.countdownMode === 'slot_end'
                    ? scheduleState?.remainingSeconds
                    : activeSlot.countdownMode === 'target'
                      ? getTargetCountdownSeconds(
                          scheduleState?.nowClock,
                          activeSlot.countdownTargetTime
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
              isPlaying={true}
              volume={state.playerState.volume}
              isLive={true}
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
              }}
            >
              <div style={{ maxWidth: 580 }}>
                <Radio size={44} color="var(--accent-gold)" style={{ marginBottom: 16 }} />
                <h1 style={{ fontSize: '2.2rem', margin: '0 0 12px' }}>{activeSlot.title}</h1>
                <p style={{ color: 'var(--text-muted)', margin: '0 0 24px' }}>
                  ถึงเวลาช่วงถ่ายทอดสดแล้ว แต่ยังไม่ได้วางลิงก์ YouTube
                </p>
                <button className="btn-primary" onClick={() => setDrawer('schedule')}>
                  <CalendarClock size={18} />
                  เปิดแถบตั้งเวลาเพื่อวางลิงก์
                </button>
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
          <TvDock {...dockProps} />
        </div>
      ) : nowPlaying ? (
        /* Karaoke / MV Playing Mode */
        <div className="tv-root">
          <YouTubeStage
            videoId={nowPlaying.videoId}
            isPlaying={state.playerState.isPlaying}
            volume={state.playerState.volume}
            playbackNonce={state.playerState.playbackNonce}
            isLive={false}
            onEnded={(vid) => emitTvSongEnded(vid)}
            onError={handleYouTubeError}
          />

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
                paddingRight: 260,
              }}
            >
              {nextSong ? (
                <span
                  style={{
                    maxWidth: 240,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  ถัดไป: <strong style={{ color: 'var(--text-primary)' }}>{nextSong.title}</strong>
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

          {/* Non-destructive Embed Error Recovery Card */}
          {embedError && (
            <div
              style={{
                position: 'fixed',
                inset: 0,
                zIndex: 48,
                display: 'grid',
                placeItems: 'center',
                background: 'rgba(11,11,15,0.82)',
                padding: 24,
              }}
            >
              <div className="surface-panel" style={{ maxWidth: 460, textAlign: 'center' }}>
                <h2 style={{ fontSize: '1.3rem', margin: '0 0 8px' }}>
                  คลิปนี้เจ้าของไม่อนุญาตให้เล่นนอก YouTube
                </h2>
                <p style={{ color: 'var(--text-muted)', margin: '0 0 18px' }}>
                  {nowPlaying.title}
                </p>
                <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
                  <a
                    href={`https://www.youtube.com/watch?v=${embedError.videoId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-secondary"
                  >
                    เปิดดูบน YouTube <ExternalLink size={15} />
                  </a>
                  <button
                    className="btn-primary"
                    onClick={() => {
                      sendPlayerCmd('skip');
                      setEmbedError(null);
                    }}
                  >
                    <SkipForward size={16} />
                    {queue.length > 0 && !embedError.cancelled
                      ? `ข้ามไปเพลงถัดไป (${embedError.autoSkipLeft})`
                      : 'ข้ามเพลงนี้'}
                  </button>
                  {queue.length > 0 && !embedError.cancelled && (
                    <button
                      className="btn-secondary"
                      onClick={() =>
                        setEmbedError((prev) => (prev ? { ...prev, cancelled: true } : null))
                      }
                    >
                      ยกเลิกการข้าม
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
        /* Stage Lobby (Queue Empty) */
        <div
          className="tv-root"
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1.15fr) minmax(0, 0.85fr)',
            alignItems: 'center',
            gap: 48,
            padding: '64px 56px 40px',
            overflowY: 'auto',
            background:
              'radial-gradient(circle at 75% 40%, rgba(245,166,35,0.13), transparent 55%), var(--bg-stage)',
          }}
        >
          {warningText && <div className="tv-warning-banner tabular">{warningText}</div>}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div
              className="tabular"
              style={{
                fontSize: '3rem',
                fontWeight: 700,
                color: 'var(--accent-gold)',
                lineHeight: 1,
              }}
            >
              {scheduleState?.nowClock || '00:00:00'}
            </div>

            <div>
              <h1
                style={{
                  fontSize: 'clamp(2rem, 3.8vw, 3rem)',
                  fontWeight: 700,
                  letterSpacing: '-0.02em',
                  margin: '0 0 6px',
                  lineHeight: 1.15,
                }}
              >
                {state.settings.roomTitle}
              </h1>
              <p style={{ color: 'var(--text-muted)', margin: 0 }}>
                สแกน QR Code ด้านขวาจากมือถือ หรือค้นหาเพลงจากตรงนี้เพื่อเริ่มเล่นทันที
              </p>
            </div>

            <div className="surface-panel" style={{ padding: 16 }}>
              <SongSearchBox
                onAddSong={addSong}
                compact
                placeholder="ค้นหาเพลง / MV หรือวางลิงก์ YouTube เพื่อเล่นเลย..."
              />
            </div>

            {scheduleState?.enabled && activeSlot && (
              <div
                style={{
                  fontSize: 'var(--text-sm)',
                  color: 'var(--text-muted)',
                  display: 'flex',
                  justifyContent: 'space-between',
                }}
              >
                <span>ตารางเวลา: {activeSlot.title}</span>
                {scheduleState.remainingSeconds !== null && (
                  <span className="tabular" style={{ color: 'var(--accent-gold)' }}>
                    เหลือ {formatTimer(scheduleState.remainingSeconds)}
                  </span>
                )}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
            <QrCodeBox value={joinUrl} size={240} />
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontWeight: 600, fontSize: '1.1rem', marginBottom: 4 }}>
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
              <div
                style={{
                  color: connected ? 'var(--status-mint)' : 'var(--alert-coral)',
                  fontSize: 'var(--text-sm)',
                  marginTop: 6,
                }}
              >
                {state.network?.activeMode === 'tailscale'
                  ? 'Tailscale (4G/5G ส่วนตัว)'
                  : 'Wi-Fi ในบ้าน (LAN)'}
                {connected ? ' • พร้อมรับคิวเพลง' : ' • กำลังเชื่อมต่อ...'}
              </div>
            </div>
          </div>

          <TvDock {...dockProps} />
        </div>
      )}

      {renderDrawer()}
    </>
  );
}

function TvQrFloat({ url, mode }) {
  return (
    <div className="tv-qr-float">
      <QrCodeBox value={url} size={140} />
      <div style={{ fontSize: 'var(--text-sm)', fontWeight: 600 }}>สแกนเพิ่มเพลง</div>
      <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-muted)' }}>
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
  onOpenDrawer,
  onToggleQr,
  onToggleFs,
}) {
  return (
    <div className={`tv-controls-hover ${alwaysVisible ? 'visible' : ''}`}>
      <button
        className={drawer === 'queue' ? 'btn-primary' : 'btn-secondary'}
        style={{ padding: '7px 12px', fontSize: 'var(--text-sm)' }}
        onClick={() => onOpenDrawer('queue')}
      >
        <ListMusic size={15} />
        คิว ({queueCount})
      </button>
      <button
        className={drawer === 'schedule' ? 'btn-primary' : 'btn-secondary'}
        style={{ padding: '7px 12px', fontSize: 'var(--text-sm)' }}
        onClick={() => onOpenDrawer('schedule')}
      >
        <CalendarClock size={15} />
        ตั้งเวลา
      </button>
      <button
        className={showQr ? 'btn-primary' : 'btn-secondary'}
        style={{ padding: '7px 12px', fontSize: 'var(--text-sm)' }}
        onClick={onToggleQr}
        title="เปิด/ปิด QR Code (ปุ่ม Q)"
      >
        <QrCode size={15} />
        QR
      </button>
      <button
        className={drawer === 'settings' ? 'btn-primary' : 'btn-secondary'}
        style={{ padding: '7px 10px', fontSize: 'var(--text-sm)' }}
        onClick={() => onOpenDrawer('settings')}
        title="ตั้งค่า"
      >
        <Settings size={15} />
      </button>
      <button
        className="btn-secondary"
        style={{ padding: '7px 10px', fontSize: 'var(--text-sm)' }}
        onClick={onToggleFs}
        title="เต็มจอ (ปุ่ม F)"
      >
        {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
      </button>
    </div>
  );
}
