import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Lock,
  Monitor,
  Pause,
  Play,
  QrCode,
  Radio,
  RotateCcw,
  SkipForward,
  Trash2,
  Volume2,
} from 'lucide-react';
import { SchedulePanel } from '../components/SchedulePanel.jsx';
import { SettingsPanel } from '../components/SettingsPanel.jsx';
import { SongSearchBox } from '../components/SongSearchBox.jsx';
import { useKaraokeSocket } from '../hooks/useKaraokeSocket.js';

export function HostPage() {
  const {
    connected,
    state,
    scheduleState,
    toast,
    showToast,
    hostPin,
    isHostUnlocked,
    verifyPin,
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
  } = useKaraokeSocket({ isTv: false });

  const [tab, setTab] = useState('live');
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  const handlePinUnlock = async (e) => {
    e.preventDefault();
    setPinError('');
    const res = await verifyPin(pinInput);
    if (!res.ok) setPinError(res.error);
    else setPinInput('');
  };

  if (!state) {
    return (
      <div style={{ display: 'grid', placeItems: 'center', minHeight: '100vh' }}>
        <p style={{ color: 'var(--text-muted)' }}>กำลังโหลดหน้าควบคุม...</p>
      </div>
    );
  }

  const nowPlaying = state.nowPlaying;
  const queue = state.queue || [];

  return (
    <>
      {toast && <div className="toast-banner">{toast}</div>}

      <header className="host-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <strong style={{ fontSize: '1.15rem' }}>{state.settings.roomTitle}</strong>
          <span
            style={{
              fontSize: 'var(--text-sm)',
              color: state.playerState.tvConnected ? 'var(--status-mint)' : 'var(--text-muted)',
            }}
          >
            {connected
              ? state.playerState.tvConnected
                ? '• จอทีวีเปิดอยู่'
                : '• ยังไม่เปิดหน้าจอทีวี'
              : '• กำลังเชื่อมต่อ...'}
          </span>
        </div>

        <div className="segmented" role="tablist">
          <button
            className={`segmented-btn ${tab === 'live' ? 'active-gold' : ''}`}
            onClick={() => setTab('live')}
          >
            คิว &amp; ควบคุม
          </button>
          <button
            className={`segmented-btn ${tab === 'schedule' ? 'active-gold' : ''}`}
            onClick={() => setTab('schedule')}
          >
            ตั้งเวลา
          </button>
          <button
            className={`segmented-btn ${tab === 'network' ? 'active-gold' : ''}`}
            onClick={() => setTab('network')}
          >
            เครือข่าย &amp; ตั้งค่า
          </button>
        </div>

        <a href="/tv" target="_blank" rel="noreferrer" className="btn-primary">
          <Monitor size={17} />
          เปิดจอทีวี
        </a>
      </header>

      <main className="host-shell" style={{ paddingTop: 24 }}>
        {!isHostUnlocked ? (
          <form
            onSubmit={handlePinUnlock}
            className="surface-panel"
            style={{ maxWidth: 420, margin: '48px auto' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
              <Lock size={22} color="var(--accent-gold)" />
              <h1 style={{ fontSize: '1.3rem', margin: 0 }}>ปลดล็อกหน้าควบคุม</h1>
            </div>
            <p style={{ color: 'var(--text-muted)', margin: '0 0 14px' }}>
              กรอกรหัส PIN (ค่าเริ่มต้น 1234)
            </p>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="password"
                inputMode="numeric"
                className="field-input"
                placeholder="รหัส PIN"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                autoFocus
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
            {tab === 'live' && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
                  gap: 20,
                  alignItems: 'start',
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                  <section className="surface-panel">
                    <h2 style={{ fontSize: 'var(--text-lg)', margin: '0 0 12px' }}>
                      ควบคุมการเล่น
                    </h2>
                    {nowPlaying ? (
                      <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 14 }}>
                        <img
                          src={nowPlaying.thumbnail}
                          alt=""
                          width={96}
                          height={58}
                          style={{ borderRadius: 8, objectFit: 'cover', flexShrink: 0 }}
                        />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600 }}>{nowPlaying.title}</div>
                          <div style={{ fontSize: 'var(--text-sm)', color: 'var(--accent-gold)' }}>
                            {nowPlaying.singerName}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <p style={{ color: 'var(--text-muted)', margin: '0 0 14px' }}>
                        ยังไม่มีเพลงกำลังเล่น
                      </p>
                    )}

                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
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
                      <button
                        className="btn-secondary"
                        onClick={() => sendPlayerCmd('toggle-qr')}
                      >
                        <QrCode size={16} />
                        {state.playerState.showQrOnTv ? 'ซ่อน QR' : 'แสดง QR'}
                      </button>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <Volume2 size={17} color="var(--text-muted)" />
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={state.playerState.volume}
                        onChange={(e) => sendPlayerCmd('volume', Number(e.target.value))}
                        style={{ flex: 1, accentColor: 'var(--accent-gold)' }}
                      />
                      <span className="tabular" style={{ width: 40, textAlign: 'right' }}>
                        {state.playerState.volume}%
                      </span>
                    </div>
                  </section>

                  <section className="surface-panel">
                    <h2 style={{ fontSize: 'var(--text-lg)', margin: '0 0 12px' }}>
                      ค้นหาและเพิ่มเพลงลงคิว
                    </h2>
                    <SongSearchBox onAddSong={addSong} />
                  </section>
                </div>

                <section className="surface-panel">
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 12,
                    }}
                  >
                    <h2 style={{ fontSize: 'var(--text-lg)', margin: 0 }}>
                      คิวเพลง ({queue.length})
                    </h2>
                    {queue.length > 0 && (
                      <button
                        className="btn-danger"
                        style={{ padding: '5px 11px', fontSize: 'var(--text-sm)' }}
                        onClick={clearQueue}
                      >
                        ล้างคิว
                      </button>
                    )}
                  </div>
                  {queue.length === 0 ? (
                    <p style={{ margin: 0, color: 'var(--text-muted)' }}>
                      ยังไม่มีเพลงในคิว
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
                            padding: '9px 0',
                          }}
                        >
                          <span className="tabular" style={{ width: 22, color: 'var(--text-muted)' }}>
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
                            </div>
                          </div>
                          {idx > 0 && (
                            <button
                              className="btn-icon"
                              title="เล่นถัดไป"
                              onClick={() => playNext(song.id)}
                            >
                              <Radio size={14} color="var(--accent-gold)" />
                            </button>
                          )}
                          <button
                            className="btn-icon"
                            disabled={idx === 0}
                            onClick={() => reorderQueue(idx, idx - 1)}
                          >
                            <ArrowUp size={14} />
                          </button>
                          <button
                            className="btn-icon"
                            disabled={idx === queue.length - 1}
                            onClick={() => reorderQueue(idx, idx + 1)}
                          >
                            <ArrowDown size={14} />
                          </button>
                          <button
                            className="btn-icon"
                            onClick={() => removeSong(song.id)}
                          >
                            <Trash2 size={14} color="var(--alert-coral)" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}

            {tab === 'schedule' && (
              <div style={{ maxWidth: 680 }}>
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
              </div>
            )}

            {tab === 'network' && (
              <div style={{ maxWidth: 620 }}>
                <SettingsPanel
                  state={state}
                  showToast={showToast}
                  updateSettings={updateSettings}
                  verifyPin={verifyPin}
                  showHostWindowLink={false}
                />
              </div>
            )}
          </>
        )}
      </main>
    </>
  );
}
