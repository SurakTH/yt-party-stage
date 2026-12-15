import { useState } from 'react';
import {
  ArrowUp,
  ListMusic,
  Lock,
  Mic2,
  Pause,
  Play,
  QrCode,
  Search,
  SkipForward,
  Trash2,
  Unlock,
  User,
} from 'lucide-react';
import { SongSearchBox } from '../components/SongSearchBox.jsx';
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
  } = useKaraokeSocket({ isTv: false });

  const [tab, setTab] = useState('search'); // 'search' | 'queue'
  const [showNameModal, setShowNameModal] = useState(false);
  const [showPinModal, setShowPinModal] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  const handleAdd = async (video) => {
    const res = await addSong(video);
    if (res?.ok) {
      showToast(`เพิ่ม "${video.title.slice(0, 28)}..." ลงคิวแล้ว`);
    }
    return res;
  };

  const handlePinSubmit = async (e) => {
    e.preventDefault();
    setPinError('');
    const res = await verifyPin(pinInput);
    if (res.ok) {
      setPinInput('');
      setShowPinModal(false);
      showToast('ปลดล็อกสิทธิ์ Host แล้ว');
    } else {
      setPinError(res.error);
    }
  };

  const nowPlaying = state?.nowPlaying || null;
  const queue = state?.queue || [];
  const activeSlot = scheduleState?.activeSlot || null;

  return (
    <>
      {toast && <div className="toast-banner">{toast}</div>}

      <div className="remote-shell">
        {/* Clean compact top bar */}
        <header
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 14,
            gap: 10,
          }}
        >
          <div style={{ minWidth: 0 }}>
            <h1
              style={{
                fontSize: '1.15rem',
                fontWeight: 700,
                margin: 0,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {state?.settings?.roomTitle || 'Party Karaoke & MV'}
            </h1>
            <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-muted)' }}>
              {!connected
                ? 'กำลังเชื่อมต่อ...'
                : scheduleState?.enabled && activeSlot
                  ? `${activeSlot.title} • เหลือ ${formatTimer(scheduleState.remainingSeconds)}`
                  : 'พร้อมรับคิวเพลง'}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
            <button
              type="button"
              className="btn-secondary"
              style={{ padding: '6px 10px', fontSize: 'var(--text-sm)' }}
              onClick={() => setShowNameModal((v) => !v)}
            >
              <User size={14} color="var(--accent-gold)" />
              {singerName.trim() || 'ตั้งชื่อเล่น'}
            </button>

            <button
              type="button"
              className="btn-icon"
              style={{ width: 34, height: 34 }}
              title={isHostUnlocked ? 'ปลดล็อก Host อยู่' : 'ปลดล็อก Host PIN'}
              onClick={() => {
                if (isHostUnlocked && state?.settings?.pinEnabled) {
                  logoutHost();
                  showToast('ล็อกโหมด Host แล้ว');
                } else {
                  setShowPinModal((v) => !v);
                }
              }}
            >
              {isHostUnlocked ? (
                <Unlock size={15} color="var(--status-mint)" />
              ) : (
                <Lock size={15} />
              )}
            </button>
          </div>
        </header>

        {/* Inline Singer Name Editor */}
        {showNameModal && (
          <div className="surface-panel" style={{ padding: 12, marginBottom: 14 }}>
            <label
              style={{
                display: 'block',
                fontSize: 'var(--text-sm)',
                color: 'var(--text-muted)',
                marginBottom: 6,
              }}
            >
              ชื่อคนขอเพลง (จะจำไว้ให้ในมือถือ)
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                className="field-input"
                placeholder="ใส่ชื่อเล่นของคุณ..."
                value={singerName}
                onChange={(e) => setSingerName(e.target.value)}
                maxLength={40}
              />
              <button className="btn-primary" onClick={() => setShowNameModal(false)}>
                ตกลง
              </button>
            </div>
          </div>
        )}

        {/* Inline Host PIN Modal */}
        {showPinModal && !isHostUnlocked && (
          <form
            onSubmit={handlePinSubmit}
            className="surface-panel"
            style={{ padding: 14, marginBottom: 14 }}
          >
            <div style={{ fontWeight: 600, marginBottom: 8 }}>ปลดล็อกสิทธิ์ Host</div>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="password"
                inputMode="numeric"
                className="field-input"
                placeholder="กรอกรหัส PIN (ค่าเริ่มต้น 1234)"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
              />
              <button type="submit" className="btn-primary" style={{ flexShrink: 0 }}>
                ปลดล็อก
              </button>
            </div>
            {pinError && (
              <p style={{ color: 'var(--alert-coral)', fontSize: 'var(--text-sm)', margin: '6px 0 0' }}>
                {pinError}
              </p>
            )}
          </form>
        )}

        {/* Tab 1: Search & Paste URL */}
        {tab === 'search' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <SongSearchBox onAddSong={handleAdd} />
          </div>
        )}

        {/* Tab 2: Queue & Schedule */}
        {tab === 'queue' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <section className="surface-panel" style={{ padding: 14 }}>
              <h2 style={{ fontSize: 'var(--text-lg)', margin: '0 0 10px' }}>
                คิวถัดไป ({queue.length})
              </h2>
              {queue.length === 0 ? (
                <p style={{ margin: 0, color: 'var(--text-muted)' }}>
                  ยังไม่มีเพลงรอคิว — กดเลือกเพลงจากแท็บ "เลือกเพลง" ได้เลย
                </p>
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
                          style={{ width: 22, color: 'var(--text-muted)', fontWeight: 600 }}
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
                            <ArrowUp size={15} />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            className="btn-icon"
                            title="ลบ"
                            onClick={() => removeSong(song.id)}
                          >
                            <Trash2 size={15} color="var(--alert-coral)" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Schedule Summary Card */}
            <section className="surface-panel" style={{ padding: 14 }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 8,
                }}
              >
                <h2 style={{ fontSize: 'var(--text-lg)', margin: 0 }}>ตารางเวลา</h2>
                {isHostUnlocked && scheduleState?.enabled && activeSlot && (
                  <button
                    className="btn-secondary"
                    style={{ padding: '4px 10px', fontSize: 'var(--text-sm)' }}
                    onClick={() => extendSchedule(5)}
                  >
                    +5 นาที
                  </button>
                )}
              </div>

              {!scheduleState?.enabled ? (
                <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 'var(--text-sm)' }}>
                  ตอนนี้เปิดเพลงอิสระตลอดเวลา (Host ยังไม่ได้เปิดตั้งเวลาสลับหน้าจอ)
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  {(state?.schedule || []).map((slot, idx) => {
                    const isCurrent = activeSlot?.id === slot.id;
                    return (
                      <div
                        key={slot.id}
                        className={idx > 0 ? 'divider-row' : ''}
                        style={{ padding: '8px 0', display: 'flex', justifyContent: 'space-between', gap: 8 }}
                      >
                        <span style={{ color: isCurrent ? 'var(--accent-gold)' : 'var(--text-primary)', fontWeight: isCurrent ? 600 : 400 }}>
                          {slot.title}
                        </span>
                        <span className="tabular" style={{ color: 'var(--text-muted)', flexShrink: 0 }}>
                          {slot.startTime}–{slot.endTime}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}
      </div>

      {/* Persistent Mini-Player Bar */}
      {nowPlaying && (
        <div className="remote-miniplayer">
          <div className="remote-miniplayer-inner">
            <img
              src={nowPlaying.thumbnail}
              alt=""
              width={44}
              height={32}
              style={{ borderRadius: 6, objectFit: 'cover', flexShrink: 0 }}
            />
            <div style={{ minWidth: 0, flex: 1 }}>
              <div
                style={{
                  fontSize: 'var(--text-sm)',
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {nowPlaying.title}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--accent-gold)' }}>
                กำลังเล่น • {nowPlaying.singerName}
              </div>
            </div>

            {isHostUnlocked ? (
              <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                <button
                  className="btn-icon"
                  style={{ width: 32, height: 32 }}
                  onClick={() =>
                    sendPlayerCmd(state?.playerState?.isPlaying ? 'pause' : 'play')
                  }
                  aria-label="เล่นหรือหยุด"
                >
                  {state?.playerState?.isPlaying ? <Pause size={15} /> : <Play size={15} />}
                </button>
                <button
                  className="btn-icon"
                  style={{ width: 32, height: 32 }}
                  onClick={() => sendPlayerCmd('skip')}
                  aria-label="ข้ามเพลง"
                >
                  <SkipForward size={15} />
                </button>
                <button
                  className="btn-icon"
                  style={{ width: 32, height: 32 }}
                  onClick={() => sendPlayerCmd('toggle-qr')}
                  aria-label="เปิดปิด QR บนทีวี"
                >
                  <QrCode
                    size={15}
                    color={state?.playerState?.showQrOnTv ? 'var(--accent-gold)' : undefined}
                  />
                </button>
              </div>
            ) : (
              <Mic2 size={16} color="var(--accent-gold)" style={{ flexShrink: 0 }} />
            )}
          </div>
        </div>
      )}

      {/* 2-Tab Bottom Bar */}
      <nav className="remote-tabbar" aria-label="เมนูหลักมือถือ">
        <div className="remote-tabbar-inner">
          <button
            className={`remote-tab ${tab === 'search' ? 'active' : ''}`}
            onClick={() => setTab('search')}
          >
            <Search size={20} />
            <span>เลือกเพลง</span>
          </button>
          <button
            className={`remote-tab ${tab === 'queue' ? 'active' : ''}`}
            onClick={() => setTab('queue')}
          >
            <ListMusic size={20} />
            <span>คิว &amp; เวลา ({queue.length})</span>
          </button>
        </div>
      </nav>
    </>
  );
}
