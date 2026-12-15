import { useEffect, useState } from 'react';
import {
  ArrowUp,
  CalendarClock,
  Link2,
  ListMusic,
  Lock,
  Mic2,
  Pause,
  Play,
  Plus,
  QrCode,
  RotateCcw,
  Search,
  SkipForward,
  SlidersHorizontal,
  Trash2,
  Volume2,
} from 'lucide-react';
import { useKaraokeSocket } from '../hooks/useKaraokeSocket.js';

function formatTimer(totalSeconds) {
  if (totalSeconds === null || totalSeconds === undefined) return '--:--';
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (h > 0) return `${pad(h)}:${pad(m)}:${pad(s)}`;
  return `${pad(m)}:${pad(s)}`;
}

function looksLikeYouTubeUrl(val) {
  const s = val.trim();
  return (
    /(youtube\.com|youtu\.be)\//i.test(s) || /^[A-Za-z0-9_-]{11}$/.test(s)
  );
}

export function RemotePage() {
  const {
    connected,
    state,
    scheduleState,
    toast,
    showToast,
    clientId,
    singerName,
    setSingerName,
    isHostUnlocked,
    verifyPin,
    logoutHost,
    addSong,
    removeSong,
    playNext,
    sendPlayerCmd,
    extendSchedule,
    overrideSchedule,
    clearOverride,
  } = useKaraokeSocket({ isTv: false });

  const [tab, setTab] = useState('search');
  const [query, setQuery] = useState('');
  const [karaokeOnly, setKaraokeOnly] = useState(false); // Default: ALL YouTube videos (MV, songs, karaoke)
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState([]);
  const [resolvedUrlVideo, setResolvedUrlVideo] = useState(null);
  const [addedIds, setAddedIds] = useState({});
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  // Auto-resolve if user pastes a YouTube URL
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed || !looksLikeYouTubeUrl(trimmed)) {
      setResolvedUrlVideo(null);
      return;
    }
    let cancelled = false;
    setSearching(true);
    fetch('/api/resolve-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: trimmed }),
    })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((data) => {
        if (!cancelled && data?.video) {
          setResolvedUrlVideo(data.video);
        }
      })
      .catch(() => {
        if (!cancelled) setResolvedUrlVideo(null);
      })
      .finally(() => {
        if (!cancelled) setSearching(false);
      });
    return () => {
      cancelled = true;
    };
  }, [query]);

  const handleSearch = async (e, overrideKaraoke) => {
    e?.preventDefault();
    const q = query.trim();
    if (!q) return;
    if (looksLikeYouTubeUrl(q)) return;

    const useKaraoke =
      typeof overrideKaraoke === 'boolean' ? overrideKaraoke : karaokeOnly;
    setSearching(true);
    setResolvedUrlVideo(null);
    try {
      const resp = await fetch(
        `/api/search?q=${encodeURIComponent(q)}&karaoke=${useKaraoke ? '1' : '0'}`
      );
      const data = await resp.json();
      setResults(Array.isArray(data.results) ? data.results : []);
    } catch {
      showToast('ค้นหา YouTube ไม่สำเร็จ');
    } finally {
      setSearching(false);
    }
  };

  const handleAdd = async (video) => {
    const res = await addSong(video);
    if (res?.ok) {
      setAddedIds((prev) => ({ ...prev, [video.videoId]: true }));
      showToast(`เพิ่ม "${video.title.slice(0, 28)}..." ลงคิวแล้ว`);
      setTimeout(() => {
        setAddedIds((prev) => ({ ...prev, [video.videoId]: false }));
      }, 2000);
    }
  };

  const handlePinSubmit = async (e) => {
    e.preventDefault();
    setPinError('');
    const res = await verifyPin(pinInput);
    if (!res.ok) {
      setPinError(res.error);
    } else {
      setPinInput('');
      showToast('ปลดล็อกโหมด Host แล้ว');
    }
  };

  const nowPlaying = state?.nowPlaying || null;
  const queue = state?.queue || [];
  const activeSlot = scheduleState?.activeSlot || null;

  return (
    <>
      {toast && <div className="toast-banner">{toast}</div>}

      <div className="remote-shell">
        <header
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 14,
            gap: 12,
          }}
        >
          <div>
            <h1 style={{ fontSize: '1.25rem', fontWeight: 700, margin: 0 }}>
              {state?.settings?.roomTitle || 'Party Karaoke & MV'}
            </h1>
            <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-muted)' }}>
              {connected ? (
                <span>
                  {activeSlot ? activeSlot.title : 'โหมดคิวเพลงอิสระ'}
                  {scheduleState?.remainingSeconds !== null &&
                    ` • เหลือ ${formatTimer(scheduleState?.remainingSeconds)}`}
                </span>
              ) : (
                <span style={{ color: 'var(--alert-coral)' }}>กำลังเชื่อมต่อ...</span>
              )}
            </div>
          </div>

          <a
            href="/tv"
            target="_blank"
            rel="noreferrer"
            className="btn-secondary"
            style={{ padding: '6px 12px', fontSize: 'var(--text-sm)', flexShrink: 0 }}
          >
            ดูจอทีวี
          </a>
        </header>

        {/* Tab 1: Search & Paste URL */}
        {tab === 'search' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="surface-panel" style={{ padding: 14 }}>
              <label
                htmlFor="singer-input"
                style={{
                  display: 'block',
                  fontSize: 'var(--text-sm)',
                  color: 'var(--text-muted)',
                  marginBottom: 6,
                }}
              >
                ชื่อคนขอเพลง / คนร้อง
              </label>
              <input
                id="singer-input"
                className="field-input"
                placeholder="ใส่ชื่อเล่นของคุณ (เช่น บีม, ต้น)"
                value={singerName}
                onChange={(e) => setSingerName(e.target.value)}
                maxLength={40}
              />
            </div>

            <form
              onSubmit={handleSearch}
              style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
            >
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="field-input"
                  placeholder="พิมพ์ชื่อเพลง / MV หรือวางลิงก์ YouTube..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label="ค้นหาเพลงหรือวางลิงก์ YouTube"
                />
                <button type="submit" className="btn-primary" style={{ flexShrink: 0 }}>
                  <Search size={18} />
                  ค้นหา
                </button>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <span style={{ fontSize: 'var(--text-sm)', color: 'var(--text-muted)' }}>
                  ประเภทค้นหา:
                </span>
                <div className="segmented" role="group" aria-label="ตัวกรองการค้นหา">
                  <button
                    type="button"
                    className={`segmented-btn ${!karaokeOnly ? 'active-gold' : ''}`}
                    onClick={() => {
                      setKaraokeOnly(false);
                      if (query.trim() && !looksLikeYouTubeUrl(query)) {
                        handleSearch(null, false);
                      }
                    }}
                  >
                    ทั้งหมด (MV / เพลง)
                  </button>
                  <button
                    type="button"
                    className={`segmented-btn ${karaokeOnly ? 'active-gold' : ''}`}
                    onClick={() => {
                      setKaraokeOnly(true);
                      if (query.trim() && !looksLikeYouTubeUrl(query)) {
                        handleSearch(null, true);
                      }
                    }}
                  >
                    + คาราโอเกะ
                  </button>
                </div>
              </div>
            </form>

            {searching && (
              <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: 16 }}>
                กำลังค้นหาจาก YouTube...
              </p>
            )}

            {/* Instant Pasted URL Preview */}
            {resolvedUrlVideo && (
              <div className="surface-panel" style={{ padding: 14 }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    color: 'var(--accent-gold)',
                    fontSize: 'var(--text-sm)',
                    fontWeight: 600,
                    marginBottom: 10,
                  }}
                >
                  <Link2 size={15} />
                  ตรวจพบลิงก์ YouTube พร้อมเพิ่มลงคิว
                </div>
                <VideoResultRow
                  video={resolvedUrlVideo}
                  added={Boolean(addedIds[resolvedUrlVideo.videoId])}
                  onAdd={() => handleAdd(resolvedUrlVideo)}
                />
              </div>
            )}

            {/* Search Results */}
            {!searching && results.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {results.map((video) => (
                  <div
                    key={video.videoId}
                    className="surface-panel"
                    style={{ padding: 12 }}
                  >
                    <VideoResultRow
                      video={video}
                      added={Boolean(addedIds[video.videoId])}
                      onAdd={() => handleAdd(video)}
                    />
                  </div>
                ))}
              </div>
            )}

            {!searching && !resolvedUrlVideo && results.length === 0 && (
              <div
                className="surface-panel"
                style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 28 }}
              >
                พิมพ์ชื่อเพลง ศิลปิน MV หรือก๊อปลิงก์จากแอป YouTube มาวางในช่องด้านบนได้เลย
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Queue */}
        {tab === 'queue' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <section className="surface-panel" style={{ padding: 16 }}>
              <h2 style={{ fontSize: 'var(--text-lg)', margin: '0 0 10px' }}>กำลังเล่นอยู่</h2>
              {nowPlaying ? (
                <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                  <img
                    src={nowPlaying.thumbnail}
                    alt=""
                    width={84}
                    height={56}
                    style={{ borderRadius: 8, objectFit: 'cover', flexShrink: 0 }}
                  />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 600 }}>{nowPlaying.title}</div>
                    <div style={{ fontSize: 'var(--text-sm)', color: 'var(--accent-gold)' }}>
                      คนขอ: {nowPlaying.singerName}
                    </div>
                  </div>
                </div>
              ) : (
                <p style={{ margin: 0, color: 'var(--text-muted)' }}>
                  ยังไม่มีเพลงที่กำลังเล่น — กดเลือกเพลงลงคิวได้เลย!
                </p>
              )}
            </section>

            <section className="surface-panel" style={{ padding: 16 }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 12,
                }}
              >
                <h2 style={{ fontSize: 'var(--text-lg)', margin: 0 }}>
                  คิวถัดไป ({queue.length})
                </h2>
              </div>

              {queue.length === 0 ? (
                <p style={{ margin: 0, color: 'var(--text-muted)' }}>ยังไม่มีเพลงในคิว</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  {queue.map((song, idx) => {
                    const canDelete = isHostUnlocked || song.clientId === clientId;
                    return (
                      <div
                        key={song.id}
                        className={idx > 0 ? 'divider-row' : ''}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10,
                          padding: '10px 0',
                        }}
                      >
                        <span
                          className="tabular"
                          style={{
                            width: 24,
                            color: 'var(--text-muted)',
                            fontWeight: 600,
                            flexShrink: 0,
                          }}
                        >
                          {idx + 1}
                        </span>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div
                            style={{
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
                            {song.durationText ? ` • ${song.durationText}` : ''}
                          </div>
                        </div>

                        {isHostUnlocked && idx > 0 && (
                          <button
                            className="btn-icon"
                            title="ลัดคิวเล่นถัดไป"
                            onClick={() => playNext(song.id)}
                          >
                            <ArrowUp size={16} />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            className="btn-icon"
                            title="ลบออกจากคิว"
                            onClick={() => removeSong(song.id)}
                          >
                            <Trash2 size={16} color="var(--alert-coral)" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {/* Tab 3: Schedule */}
        {tab === 'schedule' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <section className="surface-panel">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ color: 'var(--text-muted)' }}>เวลาปัจจุบัน</span>
                <span
                  className="tabular"
                  style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--accent-gold)' }}
                >
                  {scheduleState?.nowClock || '--:--:--'}
                </span>
              </div>
              {activeSlot && (
                <div
                  className="divider-row"
                  style={{ marginTop: 12, paddingTop: 12, display: 'flex', justifyContent: 'space-between' }}
                >
                  <span>กำลังอยู่ในช่วง: <strong>{activeSlot.title}</strong></span>
                  {scheduleState?.remainingSeconds !== null && (
                    <span className="tabular" style={{ color: 'var(--status-mint)' }}>
                      เหลือ {formatTimer(scheduleState.remainingSeconds)}
                    </span>
                  )}
                </div>
              )}
            </section>

            <section className="surface-panel">
              <h2 style={{ fontSize: 'var(--text-lg)', margin: '0 0 12px' }}>
                ตารางเวลาของวันนี้
              </h2>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {(state?.schedule || []).map((slot, idx) => {
                  const isCurrent = activeSlot?.id === slot.id;
                  return (
                    <div
                      key={slot.id}
                      className={idx > 0 ? 'divider-row' : ''}
                      style={{
                        padding: '12px 0',
                        opacity: slot.enabled === false ? 0.45 : 1,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                        <strong style={{ color: isCurrent ? 'var(--accent-gold)' : 'var(--text-primary)' }}>
                          {slot.title}
                        </strong>
                        <span className="tabular" style={{ color: 'var(--text-muted)', flexShrink: 0 }}>
                          {slot.startTime} – {slot.endTime}
                        </span>
                      </div>
                      <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-muted)', marginTop: 4 }}>
                        {slot.mode === 'youtube_live'
                          ? 'เปิดคลิป / ไลฟ์สด YouTube'
                          : slot.mode === 'custom_screen'
                            ? 'หน้าจอข้อความ / นับถอยหลัง'
                            : 'คิวเพลง YouTube (MV / คาราโอเกะ)'}
                        {isCurrent ? ' • กำลังทำงาน' : ''}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {/* Tab 4: Host Control */}
        {tab === 'host' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {!isHostUnlocked ? (
              <form onSubmit={handlePinSubmit} className="surface-panel">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                  <Lock size={20} color="var(--accent-gold)" />
                  <h2 style={{ fontSize: 'var(--text-lg)', margin: 0 }}>ปลดล็อกโหมด Host</h2>
                </div>
                <p style={{ color: 'var(--text-muted)', margin: '0 0 14px' }}>
                  กรอกรหัส PIN เพื่อควบคุมเพลง ข้ามเพลง ซ่อน/โชว์ QR หรือต่อเวลา
                </p>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    type="password"
                    inputMode="numeric"
                    className="field-input"
                    placeholder="รหัส PIN (ค่าเริ่มต้น 1234)"
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value)}
                  />
                  <button type="submit" className="btn-primary" style={{ flexShrink: 0 }}>
                    ปลดล็อก
                  </button>
                </div>
                {pinError && (
                  <p style={{ color: 'var(--alert-coral)', margin: '8px 0 0', fontSize: 'var(--text-sm)' }}>
                    {pinError}
                  </p>
                )}
              </form>
            ) : (
              <>
                <section className="surface-panel">
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 14,
                    }}
                  >
                    <h2 style={{ fontSize: 'var(--text-lg)', margin: 0 }}>ควบคุมจอทีวี</h2>
                    {state?.settings?.pinEnabled && (
                      <button className="btn-secondary" onClick={logoutHost}>
                        ล็อก Host
                      </button>
                    )}
                  </div>

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
                    <button
                      className="btn-primary"
                      onClick={() =>
                        sendPlayerCmd(state?.playerState?.isPlaying ? 'pause' : 'play')
                      }
                    >
                      {state?.playerState?.isPlaying ? <Pause size={18} /> : <Play size={18} />}
                      {state?.playerState?.isPlaying ? 'หยุดชั่วคราว' : 'เล่นต่อ'}
                    </button>
                    <button className="btn-secondary" onClick={() => sendPlayerCmd('skip')}>
                      <SkipForward size={18} />
                      ข้ามเพลง
                    </button>
                    <button className="btn-secondary" onClick={() => sendPlayerCmd('replay')}>
                      <RotateCcw size={18} />
                      เริ่มใหม่
                    </button>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
                    <Volume2 size={18} color="var(--text-muted)" />
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={state?.playerState?.volume ?? 85}
                      onChange={(e) => sendPlayerCmd('volume', Number(e.target.value))}
                      style={{ flex: 1, accentColor: 'var(--accent-gold)' }}
                      aria-label="ระดับเสียงทีวี"
                    />
                    <span className="tabular" style={{ width: 38, textAlign: 'right' }}>
                      {state?.playerState?.volume ?? 85}%
                    </span>
                  </div>

                  <button
                    className="btn-secondary"
                    style={{ width: '100%' }}
                    onClick={() => sendPlayerCmd('toggle-qr')}
                  >
                    <QrCode size={18} />
                    {state?.playerState?.showQrOnTv
                      ? 'ซ่อน QR Code บนจอทีวี'
                      : 'แสดง QR Code บนจอทีวี'}
                  </button>
                </section>

                <section className="surface-panel">
                  <h2 style={{ fontSize: 'var(--text-lg)', margin: '0 0 12px' }}>
                    จัดการตารางเวลาฉุกเฉิน
                  </h2>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
                    <button className="btn-primary" onClick={() => extendSchedule(5)}>
                      +5 นาที
                    </button>
                    <button
                      className="btn-secondary"
                      onClick={() => overrideSchedule('next_slot')}
                    >
                      สลับช่วงถัดไปเลย
                    </button>
                    {scheduleState?.isOverridden ? (
                      <button className="btn-secondary" onClick={clearOverride}>
                        กลับสู่ตารางปกติ
                      </button>
                    ) : (
                      <button
                        className="btn-secondary"
                        onClick={() => overrideSchedule('hold')}
                      >
                        หยุดตารางเวลาชั่วคราว
                      </button>
                    )}
                  </div>
                  <a
                    href="/host"
                    target="_blank"
                    rel="noreferrer"
                    className="btn-secondary"
                    style={{ width: '100%' }}
                  >
                    <SlidersHorizontal size={18} />
                    เปิดหน้าตั้งค่าตารางเวลาแบบเต็ม (/host)
                  </a>
                </section>
              </>
            )}
          </div>
        )}
      </div>

      {/* Bottom Tab Bar */}
      <nav className="remote-tabbar" aria-label="เมนูหลักมือถือ">
        <div className="remote-tabbar-inner">
          <button
            className={`remote-tab ${tab === 'search' ? 'active' : ''}`}
            onClick={() => setTab('search')}
          >
            <Mic2 size={20} />
            <span>เลือกเพลง</span>
          </button>
          <button
            className={`remote-tab ${tab === 'queue' ? 'active' : ''}`}
            onClick={() => setTab('queue')}
          >
            <ListMusic size={20} />
            <span>คิว ({queue.length})</span>
          </button>
          <button
            className={`remote-tab ${tab === 'schedule' ? 'active' : ''}`}
            onClick={() => setTab('schedule')}
          >
            <CalendarClock size={20} />
            <span>ตารางเวลา</span>
          </button>
          <button
            className={`remote-tab ${tab === 'host' ? 'active' : ''}`}
            onClick={() => setTab('host')}
          >
            <SlidersHorizontal size={20} />
            <span>Host</span>
          </button>
        </div>
      </nav>
    </>
  );
}

function VideoResultRow({ video, added, onAdd }) {
  return (
    <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
      <img
        src={video.thumbnail}
        alt=""
        width={96}
        height={60}
        style={{ borderRadius: 8, objectFit: 'cover', flexShrink: 0 }}
      />
      <div style={{ minWidth: 0, flex: 1 }}>
        <div
          style={{
            fontWeight: 600,
            fontSize: 'var(--text-body)',
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
          }}
        >
          {video.title}
        </div>
        <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-muted)', marginTop: 2 }}>
          {video.channel}
          {video.durationText ? ` • ${video.durationText}` : ''}
        </div>
      </div>
      <button
        type="button"
        className={added ? 'btn-secondary' : 'btn-primary'}
        style={{ padding: '8px 12px', flexShrink: 0 }}
        onClick={onAdd}
      >
        <Plus size={16} />
        {added ? 'แล้ว' : 'คิว'}
      </button>
    </div>
  );
}
