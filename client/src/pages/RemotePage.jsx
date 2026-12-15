import { useEffect, useState } from 'react';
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
  SlidersHorizontal,
  Trash2,
  Unlock,
  User,
} from 'lucide-react';
import { ActivitySelector } from '../components/ActivitySelector.jsx';
import { SchedulePanel } from '../components/SchedulePanel.jsx';
import { SettingsPanel } from '../components/SettingsPanel.jsx';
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

export function RemotePage({ defaultTab = 'search' }) {
  const {
    connected,
    state,
    scheduleState,
    toast,
    showToast,
    clientId,
    singerName,
    setSingerName,
    hostPin,
    isHostUnlocked,
    verifyPin,
    logoutHost,
    addSong,
    removeSong,
    playNext,
    sendPlayerCmd,
    saveSchedule,
    toggleScheduleEnabled,
    extendSchedule,
    overrideSchedule,
    clearOverride,
    loadPreset,
    updateSettings,
    triggerTestCountdown,
  } = useKaraokeSocket({ isTv: false });

  const [tab, setTab] = useState(defaultTab);
  const [selectedQueueKey, setSelectedQueueKey] = useState('freeplay');
  const [showNameModal, setShowNameModal] = useState(false);
  const [showPinModal, setShowPinModal] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  const activeQueueKey = state?.activeQueueKey || 'freeplay';
  const queues = state?.queues || { freeplay: [] };
  const selectedQueue = queues[selectedQueueKey] || [];
  const nowPlaying = state?.nowPlaying || null;
  const activeSlot = scheduleState?.activeSlot || null;

  useEffect(() => {
    setSelectedQueueKey((curr) =>
      curr === 'freeplay' || queues[curr] ? curr : activeQueueKey
    );
  }, [activeQueueKey]);

  // If user locks Host while on host tab, return cleanly to search tab
  useEffect(() => {
    if (tab === 'host' && !isHostUnlocked) {
      setTab('search');
    }
  }, [tab, isHostUnlocked]);

  const handleAdd = async (video) => {
    const res = await addSong(video, selectedQueueKey);
    if (res?.ok) {
      const targetName =
        selectedQueueKey === activeQueueKey
          ? 'คิวตอนนี้'
          : state?.schedule?.find((s) => s.id === selectedQueueKey)?.title || 'กิจกรรม';
      showToast(`เพิ่ม "${video.title.slice(0, 24)}..." ลงใน ${targetName} แล้ว`);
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
      showToast('ปลดล็อกแท็บ "คุมงาน Host" แล้ว');
    } else {
      setPinError(res.error);
    }
  };

  const selectedSlotLabel =
    selectedQueueKey === 'freeplay'
      ? 'ตอนนี้ (เล่นอิสระ)'
      : state?.schedule?.find((s) => s.id === selectedQueueKey)?.title || 'กิจกรรม';

  return (
    <>
      {toast && <div className="toast-banner">{toast}</div>}

      <div className="remote-shell">
        <header
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 12,
            gap: 10,
          }}
        >
          <div style={{ minWidth: 0 }}>
            <h1
              className="font-display"
              style={{
                fontSize: '1.15rem',
                fontWeight: 700,
                margin: 0,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {state?.settings?.roomTitle || 'Happy New Year 2027'}
            </h1>
            <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-mist)' }}>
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
              style={{ minHeight: 38, padding: '6px 12px', fontSize: 'var(--text-sm)' }}
              onClick={() => setShowNameModal((v) => !v)}
            >
              <User size={14} color="var(--champagne)" />
              {singerName.trim() || 'ชื่อเล่น'}
            </button>

            <button
              type="button"
              className="btn-icon"
              style={{ width: 38, height: 38 }}
              title={isHostUnlocked ? 'โหมด Host เปิดอยู่' : 'ปลดล็อกโหมด Host'}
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
                <Unlock size={16} color="var(--mint)" />
              ) : (
                <Lock size={16} />
              )}
            </button>
          </div>
        </header>

        {showNameModal && (
          <div className="surface-panel" style={{ padding: 12, marginBottom: 14 }}>
            <label
              style={{
                display: 'block',
                fontSize: 'var(--text-sm)',
                color: 'var(--text-mist)',
                marginBottom: 6,
              }}
            >
              ชื่อคนขอเพลง (จำไว้ในมือถือของคุณ)
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                className="field-input"
                placeholder="ใส่ชื่อเล่น..."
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

        {showPinModal && !isHostUnlocked && (
          <form
            onSubmit={handlePinSubmit}
            className="surface-panel"
            style={{ padding: 14, marginBottom: 14 }}
          >
            <div style={{ fontWeight: 700, marginBottom: 8 }}>ปลดล็อกแท็บคุมงาน Host</div>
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
              <p style={{ color: 'var(--crimson)', fontSize: 'var(--text-sm)', margin: '6px 0 0' }}>
                {pinError}
              </p>
            )}
          </form>
        )}

        {/* Activity Selector (Visible whenever Karaoke slots exist for pre-queueing) */}
        {tab !== 'host' && state && (
          <div style={{ marginBottom: 14 }}>
            <ActivitySelector
              state={state}
              selectedKey={selectedQueueKey}
              onSelectKey={setSelectedQueueKey}
            />
          </div>
        )}

        {/* Tab 1: Search & Add */}
        {tab === 'search' && (
          <SongSearchBox
            onAddSong={handleAdd}
            targetLabel={selectedQueueKey !== activeQueueKey ? selectedSlotLabel : ''}
          />
        )}

        {/* Tab 2: Queue & Schedule */}
        {tab === 'queue' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <section className="surface-panel" style={{ padding: 14 }}>
              <h2 className="font-display" style={{ fontSize: 'var(--text-lg)', margin: '0 0 10px' }}>
                คิว: {selectedSlotLabel} ({selectedQueue.length})
              </h2>
              {selectedQueue.length === 0 ? (
                <p style={{ margin: 0, color: 'var(--text-mist)' }}>
                  ยังไม่มีเพลงในคิวนี้ — เลือกเพิ่มเพลงจากแท็บ "เลือกเพลง" ได้เลย
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  {selectedQueue.map((song, idx) => {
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
                          style={{ width: 24, color: 'var(--champagne)', fontWeight: 700 }}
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
                          <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-mist)' }}>
                            {song.singerName}
                            {song.durationText ? ` • ${song.durationText}` : ''}
                          </div>
                        </div>

                        {isHostUnlocked && idx > 0 && (
                          <button
                            className="btn-icon"
                            title="ลัดคิวเล่นถัดไป"
                            onClick={() => playNext(song.id, selectedQueueKey)}
                          >
                            <ArrowUp size={15} />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            className="btn-icon"
                            title="ลบ"
                            onClick={() => removeSong(song.id, selectedQueueKey)}
                          >
                            <Trash2 size={15} color="var(--crimson)" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="surface-panel" style={{ padding: 14 }}>
              <h2 className="font-display" style={{ fontSize: 'var(--text-lg)', margin: '0 0 8px' }}>
                ตารางกิจกรรมคืนนี้
              </h2>
              {!scheduleState?.enabled ? (
                <p style={{ margin: 0, color: 'var(--text-mist)', fontSize: 'var(--text-sm)' }}>
                  ตอนนี้เปิดเพลงอิสระ (ยังไม่ได้เปิดตารางเวลา) แต่คุณยังแตะแถบด้านบนเพื่อจองเพลงล่วงหน้าได้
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
                        <span style={{ color: isCurrent ? 'var(--champagne-bright)' : 'var(--text-ivory)', fontWeight: isCurrent ? 700 : 400 }}>
                          {slot.title}
                        </span>
                        <span className="tabular" style={{ color: 'var(--text-mist)', flexShrink: 0 }}>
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

        {/* Tab 3: Inline Host Control (Zero path jumping!) */}
        {tab === 'host' && isHostUnlocked && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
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
            <SettingsPanel
              state={state}
              showToast={showToast}
              updateSettings={updateSettings}
              verifyPin={verifyPin}
              triggerTestCountdown={triggerTestCountdown}
            />
          </div>
        )}
      </div>

      {/* Persistent Mini-Player */}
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
              <div style={{ fontSize: '0.75rem', color: 'var(--champagne)' }}>
                กำลังเล่น • {nowPlaying.singerName}
              </div>
            </div>

            {isHostUnlocked ? (
              <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                <button
                  className="btn-icon"
                  style={{ width: 36, height: 36 }}
                  onClick={() =>
                    sendPlayerCmd(state?.playerState?.isPlaying ? 'pause' : 'play')
                  }
                  aria-label="เล่นหรือหยุด"
                >
                  {state?.playerState?.isPlaying ? <Pause size={15} /> : <Play size={15} />}
                </button>
                <button
                  className="btn-icon"
                  style={{ width: 36, height: 36 }}
                  onClick={() => sendPlayerCmd('skip')}
                  aria-label="ข้ามเพลง"
                >
                  <SkipForward size={15} />
                </button>
                <button
                  className="btn-icon"
                  style={{ width: 36, height: 36 }}
                  onClick={() => sendPlayerCmd('toggle-qr')}
                  aria-label="เปิดปิด QR บนทีวี"
                >
                  <QrCode
                    size={15}
                    color={state?.playerState?.showQrOnTv ? 'var(--champagne)' : undefined}
                  />
                </button>
              </div>
            ) : (
              <Mic2 size={16} color="var(--champagne)" style={{ flexShrink: 0 }} />
            )}
          </div>
        </div>
      )}

      {/* Bottom Tab Bar (2 tabs for guests, 3 tabs when Host unlocked — zero page jumps) */}
      <nav className="remote-tabbar" aria-label="เมนูหลักมือถือ">
        <div
          className="remote-tabbar-inner"
          style={{ gridTemplateColumns: isHostUnlocked ? 'repeat(3, 1fr)' : 'repeat(2, 1fr)' }}
        >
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
            <span>คิว &amp; กิจกรรม ({selectedQueue.length})</span>
          </button>
          {isHostUnlocked && (
            <button
              className={`remote-tab ${tab === 'host' ? 'active' : ''}`}
              onClick={() => setTab('host')}
            >
              <SlidersHorizontal size={20} />
              <span>คุมงาน Host</span>
            </button>
          )}
        </div>
      </nav>
    </>
  );
}
