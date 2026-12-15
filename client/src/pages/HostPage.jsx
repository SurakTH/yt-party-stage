import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CalendarClock,
  Check,
  Copy,
  Eye,
  Lock,
  Monitor,
  Pause,
  Play,
  Plus,
  QrCode,
  Radio,
  RotateCcw,
  ShieldCheck,
  SkipForward,
  Trash2,
  Upload,
  Volume2,
  Wifi,
} from 'lucide-react';
import { QrCodeBox } from '../components/QrCodeBox.jsx';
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

function createEmptySlot() {
  return {
    id: `slot-${Math.random().toString(36).slice(2, 8)}`,
    title: '',
    startTime: '22:00',
    endTime: '23:00',
    mode: 'karaoke',
    transitionMode: 'hard_cut',
    youtubeUrl: '',
    youtubeVideoId: '',
    screenTitle: '',
    screenSubtitle: '',
    screenBgImage: '',
    countdownMode: 'clock',
    countdownTargetTime: '00:00',
    enabled: true,
  };
}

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
    logoutHost,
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

  // Quick Add Song/URL
  const [quickUrl, setQuickUrl] = useState('');
  const [quickAdding, setQuickAdding] = useState(false);

  // Schedule Editor State
  const [editingSlot, setEditingSlot] = useState(null);
  const [urlPreview, setUrlPreview] = useState(null);
  const [validatingUrl, setValidatingUrl] = useState(false);
  const [uploadingBg, setUploadingBg] = useState(false);

  // Settings local draft
  const [roomTitleDraft, setRoomTitleDraft] = useState('');
  const [newPinDraft, setNewPinDraft] = useState('');
  const [customHostDraft, setCustomHostDraft] = useState('');
  const [copiedUrl, setCopiedUrl] = useState(false);

  const handlePinUnlock = async (e) => {
    e.preventDefault();
    setPinError('');
    const res = await verifyPin(pinInput);
    if (!res.ok) {
      setPinError(res.error);
    } else {
      setPinInput('');
    }
  };

  const handleQuickAdd = async (e) => {
    e.preventDefault();
    const val = quickUrl.trim();
    if (!val) return;
    setQuickAdding(true);
    try {
      const resp = await fetch('/api/resolve-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: val }),
      });
      if (resp.ok) {
        const data = await resp.json();
        await addSong(data.video);
        setQuickUrl('');
        showToast(`เพิ่ม "${data.video.title.slice(0, 28)}..." ลงคิวแล้ว`);
      } else {
        const searchResp = await fetch(`/api/search?q=${encodeURIComponent(val)}&karaoke=0`);
        const searchData = await searchResp.json();
        if (searchData?.results?.[0]) {
          await addSong(searchData.results[0]);
          setQuickUrl('');
          showToast(`เพิ่ม "${searchData.results[0].title.slice(0, 28)}..." ลงคิวแล้ว`);
        } else {
          showToast('ไม่พบคลิป YouTube ที่ระบุ');
        }
      }
    } catch {
      showToast('เพิ่มเพลงไม่สำเร็จ');
    } finally {
      setQuickAdding(false);
    }
  };

  const handleValidateSlotUrl = async () => {
    if (!editingSlot?.youtubeUrl?.trim()) return;
    setValidatingUrl(true);
    try {
      const resp = await fetch('/api/resolve-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: editingSlot.youtubeUrl.trim() }),
      });
      const data = await resp.json();
      if (resp.ok && data.video) {
        setUrlPreview(data.video);
        setEditingSlot((prev) => ({
          ...prev,
          youtubeVideoId: data.video.videoId,
          title: prev.title || data.video.title,
        }));
      } else {
        setUrlPreview(null);
        showToast(data?.error || 'ลิงก์ YouTube ไม่ถูกต้อง');
      }
    } catch {
      showToast('ตรวจสอบลิงก์ไม่สำเร็จ');
    } finally {
      setValidatingUrl(false);
    }
  };

  const handleBgUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingBg(true);
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const resp = await fetch('/api/upload-bg', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-host-pin': hostPin,
        },
        body: JSON.stringify({ dataUrl }),
      });
      const data = await resp.json();
      if (resp.ok && data.url) {
        setEditingSlot((prev) => ({ ...prev, screenBgImage: data.url }));
        showToast('อัปโหลดรูปพื้นหลังเรียบร้อย');
      } else {
        showToast(data?.error || 'อัปโหลดรูปไม่สำเร็จ');
      }
    } catch {
      showToast('อัปโหลดรูปไม่สำเร็จ');
    } finally {
      setUploadingBg(false);
    }
  };

  const handleSaveSlot = async (e) => {
    e.preventDefault();
    if (!editingSlot) return;
    const currentSlots = [...(state?.schedule || [])];
    const idx = currentSlots.findIndex((s) => s.id === editingSlot.id);
    if (idx >= 0) {
      currentSlots[idx] = editingSlot;
    } else {
      currentSlots.push(editingSlot);
    }
    const res = await saveSchedule(currentSlots);
    if (res?.ok) {
      setEditingSlot(null);
      setUrlPreview(null);
      showToast('บันทึกตารางเวลาแล้ว');
    }
  };

  const handleDeleteSlot = async (slotId) => {
    const next = (state?.schedule || []).filter((s) => s.id !== slotId);
    const res = await saveSchedule(next);
    if (res?.ok) showToast('ลบช่วงเวลาแล้ว');
  };

  const handleToggleSlotEnabled = async (slot) => {
    const next = (state?.schedule || []).map((s) =>
      s.id === slot.id ? { ...s, enabled: s.enabled === false } : s
    );
    await saveSchedule(next);
  };

  const handleCopyUrl = (text) => {
    navigator.clipboard?.writeText(text).then(() => {
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1800);
    });
  };

  if (!state) {
    return (
      <div style={{ display: 'grid', placeItems: 'center', minHeight: '100vh' }}>
        <p style={{ color: 'var(--text-muted)' }}>กำลังโหลดหน้าควบคุม Host...</p>
      </div>
    );
  }

  const nowPlaying = state.nowPlaying;
  const queue = state.queue || [];
  const activeSlot = scheduleState?.activeSlot || null;
  const joinUrl = state.network?.activeUrl || window.location.origin;

  return (
    <>
      {toast && <div className="toast-banner">{toast}</div>}

      <header className="host-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <strong style={{ fontSize: '1.2rem', letterSpacing: '-0.01em' }}>
            {state.settings.roomTitle}
          </strong>
          <span
            style={{
              fontSize: 'var(--text-sm)',
              color: state.playerState.tvConnected ? 'var(--status-mint)' : 'var(--text-muted)',
            }}
          >
            {connected
              ? state.playerState.tvConnected
                ? '• จอทีวีเชื่อมต่ออยู่'
                : '• ยังไม่เปิดหน้าจอทีวี'
              : '• กำลังเชื่อมต่อ...'}
          </span>
        </div>

        <div className="segmented" role="tablist" aria-label="เมนู Host">
          <button
            className={`segmented-btn ${tab === 'live' ? 'active-gold' : ''}`}
            onClick={() => setTab('live')}
          >
            ควบคุมสด
          </button>
          <button
            className={`segmented-btn ${tab === 'schedule' ? 'active-gold' : ''}`}
            onClick={() => setTab('schedule')}
          >
            ตารางเวลา
          </button>
          <button
            className={`segmented-btn ${tab === 'network' ? 'active-gold' : ''}`}
            onClick={() => {
              setTab('network');
              setRoomTitleDraft(state.settings.roomTitle);
              setCustomHostDraft(state.settings.customHost || '');
            }}
          >
            เครือข่าย &amp; ตั้งค่า
          </button>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <a href="/tv" target="_blank" rel="noreferrer" className="btn-primary">
            <Monitor size={17} />
            เปิดจอทีวี (/tv)
          </a>
          {isHostUnlocked && state.settings.pinEnabled && (
            <button className="btn-secondary" onClick={logoutHost}>
              ล็อก PIN
            </button>
          )}
        </div>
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
              <h1 style={{ fontSize: '1.35rem', margin: 0 }}>ยืนยันตัวตน Host</h1>
            </div>
            <p style={{ color: 'var(--text-muted)', margin: '0 0 16px' }}>
              กรอกรหัส PIN 4 หลักเพื่อจัดการคิวเพลง ตารางเวลา และการตั้งค่าห้อง
              (ค่าเริ่มต้น: 1234)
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
              <p style={{ color: 'var(--alert-coral)', margin: '10px 0 0', fontSize: 'var(--text-sm)' }}>
                {pinError}
              </p>
            )}
          </form>
        ) : (
          <>
            {/* Tab 1: Live Control */}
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
                    <h2 style={{ fontSize: 'var(--text-lg)', margin: '0 0 14px' }}>
                      ควบคุมการเล่นบนจอทีวี
                    </h2>

                    {nowPlaying ? (
                      <div style={{ display: 'flex', gap: 14, alignItems: 'center', marginBottom: 16 }}>
                        <img
                          src={nowPlaying.thumbnail}
                          alt=""
                          width={108}
                          height={64}
                          style={{ borderRadius: 8, objectFit: 'cover', flexShrink: 0 }}
                        />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600 }}>{nowPlaying.title}</div>
                          <div style={{ fontSize: 'var(--text-sm)', color: 'var(--accent-gold)' }}>
                            คนขอ: {nowPlaying.singerName}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <p style={{ color: 'var(--text-muted)', margin: '0 0 16px' }}>
                        ยังไม่มีเพลงที่กำลังเล่น
                      </p>
                    )}

                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
                      <button
                        className="btn-primary"
                        onClick={() =>
                          sendPlayerCmd(state.playerState.isPlaying ? 'pause' : 'play')
                        }
                      >
                        {state.playerState.isPlaying ? <Pause size={17} /> : <Play size={17} />}
                        {state.playerState.isPlaying ? 'หยุดชั่วคราว' : 'เล่น'}
                      </button>
                      <button className="btn-secondary" onClick={() => sendPlayerCmd('skip')}>
                        <SkipForward size={17} />
                        ข้ามเพลง
                      </button>
                      <button className="btn-secondary" onClick={() => sendPlayerCmd('replay')}>
                        <RotateCcw size={17} />
                        เล่นซ้ำ
                      </button>
                      <button
                        className="btn-secondary"
                        onClick={() => sendPlayerCmd('toggle-qr')}
                      >
                        <QrCode size={17} />
                        {state.playerState.showQrOnTv ? 'ซ่อน QR บนทีวี' : 'แสดง QR บนทีวี'}
                      </button>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <Volume2 size={18} color="var(--text-muted)" />
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={state.playerState.volume}
                        onChange={(e) => sendPlayerCmd('volume', Number(e.target.value))}
                        style={{ flex: 1, accentColor: 'var(--accent-gold)' }}
                        aria-label="ระดับเสียงทีวี"
                      />
                      <span className="tabular" style={{ width: 40, textAlign: 'right' }}>
                        {state.playerState.volume}%
                      </span>
                    </div>
                  </section>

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
                        สถานะตารางเวลาอัตโนมัติ
                      </h2>
                      <span className="tabular" style={{ color: 'var(--accent-gold)', fontWeight: 700 }}>
                        {scheduleState?.nowClock || '--:--:--'}
                      </span>
                    </div>

                    <div style={{ marginBottom: 14, color: 'var(--text-muted)' }}>
                      ช่วงปัจจุบัน:{' '}
                      <strong style={{ color: 'var(--text-primary)' }}>
                        {activeSlot ? activeSlot.title : 'โหมดอิสระ (คิวเพลง YouTube)'}
                      </strong>
                      {scheduleState?.remainingSeconds !== null && (
                        <span className="tabular" style={{ color: 'var(--status-mint)' }}>
                          {' '}
                          (เหลือ {formatTimer(scheduleState?.remainingSeconds)})
                        </span>
                      )}
                      {scheduleState?.extendedMinutes > 0 && (
                        <span style={{ color: 'var(--accent-gold)' }}>
                          {' '}
                          • ต่อเวลาแล้ว +{scheduleState.extendedMinutes} นาที
                        </span>
                      )}
                    </div>

                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button
                        className="btn-primary"
                        disabled={!activeSlot}
                        onClick={() => extendSchedule(5)}
                      >
                        +5 นาที
                      </button>
                      <button
                        className="btn-secondary"
                        disabled={!scheduleState?.nextSlot}
                        onClick={() => overrideSchedule('next_slot')}
                      >
                        สลับช่วงถัดไปเลย
                      </button>
                      {scheduleState?.isOverridden ? (
                        <button className="btn-secondary" onClick={clearOverride}>
                          กลับสู่ตารางเวลาปกติ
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
                  </section>
                </div>

                {/* Right Column: Queue Management */}
                <section className="surface-panel">
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 14,
                    }}
                  >
                    <h2 style={{ fontSize: 'var(--text-lg)', margin: 0 }}>
                      คิวเพลงทั้งหมด ({queue.length})
                    </h2>
                    {queue.length > 0 && (
                      <button
                        className="btn-danger"
                        style={{ padding: '6px 12px', fontSize: 'var(--text-sm)' }}
                        onClick={clearQueue}
                      >
                        ล้างคิว
                      </button>
                    )}
                  </div>

                  <form
                    onSubmit={handleQuickAdd}
                    style={{ display: 'flex', gap: 8, marginBottom: 16 }}
                  >
                    <input
                      className="field-input"
                      placeholder="พิมพ์ชื่อเพลงหรือวางลิงก์ YouTube เพื่อเพิ่มด่วน..."
                      value={quickUrl}
                      onChange={(e) => setQuickUrl(e.target.value)}
                    />
                    <button
                      type="submit"
                      className="btn-primary"
                      disabled={quickAdding}
                      style={{ flexShrink: 0 }}
                    >
                      <Plus size={16} />
                      เพิ่ม
                    </button>
                  </form>

                  {queue.length === 0 ? (
                    <p style={{ color: 'var(--text-muted)', margin: 0 }}>
                      ยังไม่มีเพลงในคิว — ให้เพื่อนสแกน QR เพิ่มเพลงได้เลย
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
                            gap: 10,
                            padding: '10px 0',
                          }}
                        >
                          <span
                            className="tabular"
                            style={{ width: 24, color: 'var(--text-muted)', fontWeight: 600 }}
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

                          <div style={{ display: 'flex', gap: 4 }}>
                            {idx > 0 && (
                              <button
                                className="btn-icon"
                                title="ลัดคิวเล่นถัดไป"
                                onClick={() => playNext(song.id)}
                              >
                                <Radio size={15} color="var(--accent-gold)" />
                              </button>
                            )}
                            <button
                              className="btn-icon"
                              disabled={idx === 0}
                              title="เลื่อนขึ้น"
                              onClick={() => reorderQueue(idx, idx - 1)}
                            >
                              <ArrowUp size={15} />
                            </button>
                            <button
                              className="btn-icon"
                              disabled={idx === queue.length - 1}
                              title="เลื่อนลง"
                              onClick={() => reorderQueue(idx, idx + 1)}
                            >
                              <ArrowDown size={15} />
                            </button>
                            <button
                              className="btn-icon"
                              title="ลบเพลง"
                              onClick={() => removeSong(song.id)}
                            >
                              <Trash2 size={15} color="var(--alert-coral)" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* Tab 2: Schedule Builder */}
            {tab === 'schedule' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                <section
                  className="surface-panel"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 12,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <CalendarClock size={22} color="var(--accent-gold)" />
                    <div>
                      <h2 style={{ fontSize: 'var(--text-lg)', margin: 0 }}>
                        ตารางเวลาเปลี่ยนหน้าจออัตโนมัติ
                      </h2>
                      <p style={{ margin: 0, fontSize: 'var(--text-sm)', color: 'var(--text-muted)' }}>
                        ตั้งเวลาสลับระหว่าง คิวเพลง YouTube, ไลฟ์สดดูพลุ/เคาน์ดาวน์ และหน้าจอข้อความ
                      </p>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      className={
                        state.scheduleRuntime.enabled ? 'btn-primary' : 'btn-secondary'
                      }
                      onClick={() =>
                        toggleScheduleEnabled(!state.scheduleRuntime.enabled)
                      }
                    >
                      {state.scheduleRuntime.enabled
                        ? 'กำลังเปิดตารางเวลา'
                        : 'ปิดตารางเวลาอยู่'}
                    </button>
                    <button
                      className="btn-secondary"
                      onClick={() => loadPreset('newyear')}
                    >
                      Preset ปาร์ตี้ปีใหม่
                    </button>
                    <button
                      className="btn-secondary"
                      onClick={() => loadPreset('casual')}
                    >
                      Preset ปาร์ตี้ทั่วไป
                    </button>
                    <button
                      className="btn-primary"
                      onClick={() => {
                        setEditingSlot(createEmptySlot());
                        setUrlPreview(null);
                      }}
                    >
                      <Plus size={17} />
                      เพิ่มช่วงเวลา
                    </button>
                  </div>
                </section>

                {/* Edit / Create Slot Form */}
                {editingSlot && (
                  <form onSubmit={handleSaveSlot} className="surface-panel">
                    <h3 style={{ fontSize: 'var(--text-lg)', margin: '0 0 16px' }}>
                      {state.schedule.some((s) => s.id === editingSlot.id)
                        ? 'แก้ไขช่วงเวลา'
                        : 'เพิ่มช่วงเวลาใหม่'}
                    </h3>

                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                        gap: 14,
                        marginBottom: 16,
                      }}
                    >
                      <div>
                        <label style={{ display: 'block', fontSize: 'var(--text-sm)', color: 'var(--text-muted)', marginBottom: 6 }}>
                          ชื่อช่วงเวลา
                        </label>
                        <input
                          required
                          className="field-input"
                          placeholder="เช่น ไลฟ์สดเคาน์ดาวน์ดูพลุ"
                          value={editingSlot.title}
                          onChange={(e) =>
                            setEditingSlot({ ...editingSlot, title: e.target.value })
                          }
                        />
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: 'var(--text-sm)', color: 'var(--text-muted)', marginBottom: 6 }}>
                          เวลาเริ่ม (HH:MM)
                        </label>
                        <input
                          type="time"
                          required
                          className="field-input"
                          value={editingSlot.startTime}
                          onChange={(e) =>
                            setEditingSlot({ ...editingSlot, startTime: e.target.value })
                          }
                        />
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: 'var(--text-sm)', color: 'var(--text-muted)', marginBottom: 6 }}>
                          เวลาจบ (รองรับข้ามเที่ยงคืน เช่น 00:15)
                        </label>
                        <input
                          type="time"
                          required
                          className="field-input"
                          value={editingSlot.endTime}
                          onChange={(e) =>
                            setEditingSlot({ ...editingSlot, endTime: e.target.value })
                          }
                        />
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', marginBottom: 16 }}>
                      <div>
                        <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-muted)', marginBottom: 6 }}>
                          โหมดการแสดงผลบนจอทีวี
                        </div>
                        <div className="segmented">
                          <button
                            type="button"
                            className={`segmented-btn ${
                              editingSlot.mode === 'karaoke' ? 'active-gold' : ''
                            }`}
                            onClick={() => setEditingSlot({ ...editingSlot, mode: 'karaoke' })}
                          >
                            คิวเพลง YouTube (MV/คาราโอเกะ)
                          </button>
                          <button
                            type="button"
                            className={`segmented-btn ${
                              editingSlot.mode === 'youtube_live' ? 'active-gold' : ''
                            }`}
                            onClick={() =>
                              setEditingSlot({ ...editingSlot, mode: 'youtube_live' })
                            }
                          >
                            คลิป / ไลฟ์สด YouTube
                          </button>
                          <button
                            type="button"
                            className={`segmented-btn ${
                              editingSlot.mode === 'custom_screen' ? 'active-gold' : ''
                            }`}
                            onClick={() =>
                              setEditingSlot({ ...editingSlot, mode: 'custom_screen' })
                            }
                          >
                            หน้าจอข้อความ / นับถอยหลัง
                          </button>
                        </div>
                      </div>

                      <div>
                        <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-muted)', marginBottom: 6 }}>
                          เมื่อหมดเวลาช่วงนี้
                        </div>
                        <div className="segmented">
                          <button
                            type="button"
                            className={`segmented-btn ${
                              editingSlot.transitionMode === 'hard_cut' ? 'active-gold' : ''
                            }`}
                            onClick={() =>
                              setEditingSlot({ ...editingSlot, transitionMode: 'hard_cut' })
                            }
                          >
                            ตัดสลับตรงเวลาเป๊ะ
                          </button>
                          <button
                            type="button"
                            className={`segmented-btn ${
                              editingSlot.transitionMode === 'finish_song' ? 'active-gold' : ''
                            }`}
                            onClick={() =>
                              setEditingSlot({
                                ...editingSlot,
                                transitionMode: 'finish_song',
                              })
                            }
                          >
                            รอเพลงจบก่อน
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Conditional: YouTube Live URL */}
                    {editingSlot.mode === 'youtube_live' && (
                      <div
                        className="divider-row"
                        style={{ paddingTop: 16, marginBottom: 16 }}
                      >
                        <label style={{ display: 'block', fontSize: 'var(--text-sm)', color: 'var(--text-muted)', marginBottom: 6 }}>
                          ลิงก์ไลฟ์สดหรือคลิป YouTube (เช่น ช่องข่าว / งานเคาน์ดาวน์ / คอนเสิร์ต)
                        </label>
                        <div style={{ display: 'flex', gap: 8 }}>
                          <input
                            className="field-input"
                            placeholder="https://www.youtube.com/watch?v=... หรือ youtube.com/live/..."
                            value={editingSlot.youtubeUrl}
                            onChange={(e) =>
                              setEditingSlot({ ...editingSlot, youtubeUrl: e.target.value })
                            }
                          />
                          <button
                            type="button"
                            className="btn-secondary"
                            disabled={validatingUrl}
                            onClick={handleValidateSlotUrl}
                            style={{ flexShrink: 0 }}
                          >
                            {validatingUrl ? 'กำลังเช็ก...' : 'ตรวจสอบลิงก์'}
                          </button>
                        </div>
                        {urlPreview && (
                          <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginTop: 12 }}>
                            <img
                              src={urlPreview.thumbnail}
                              alt=""
                              width={96}
                              height={54}
                              style={{ borderRadius: 8, objectFit: 'cover' }}
                            />
                            <div>
                              <div style={{ fontWeight: 600 }}>{urlPreview.title}</div>
                              <div style={{ fontSize: 'var(--text-sm)', color: 'var(--status-mint)' }}>
                                {urlPreview.channel} • ลิงก์พร้อมใช้งาน
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Conditional: Custom Screen */}
                    {editingSlot.mode === 'custom_screen' && (
                      <div
                        className="divider-row"
                        style={{
                          paddingTop: 16,
                          marginBottom: 16,
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                          gap: 14,
                        }}
                      >
                        <div>
                          <label style={{ display: 'block', fontSize: 'var(--text-sm)', color: 'var(--text-muted)', marginBottom: 6 }}>
                            หัวข้อใหญ่บนหน้าจอ
                          </label>
                          <input
                            className="field-input"
                            placeholder="เช่น สวัสดีปีใหม่ 2027"
                            value={editingSlot.screenTitle}
                            onChange={(e) =>
                              setEditingSlot({ ...editingSlot, screenTitle: e.target.value })
                            }
                          />
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: 'var(--text-sm)', color: 'var(--text-muted)', marginBottom: 6 }}>
                            ข้อความรอง
                          </label>
                          <input
                            className="field-input"
                            placeholder="เช่น พักเบรค 15 นาที แล้วมาร้องต่อ!"
                            value={editingSlot.screenSubtitle}
                            onChange={(e) =>
                              setEditingSlot({ ...editingSlot, screenSubtitle: e.target.value })
                            }
                          />
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: 'var(--text-sm)', color: 'var(--text-muted)', marginBottom: 6 }}>
                            ตัวเลขบนหน้าจอ
                          </label>
                          <select
                            className="field-input"
                            value={editingSlot.countdownMode}
                            onChange={(e) =>
                              setEditingSlot({ ...editingSlot, countdownMode: e.target.value })
                            }
                          >
                            <option value="clock">นาฬิกาเวลาปัจจุบัน</option>
                            <option value="slot_end">นับถอยหลังจนจบช่วงนี้</option>
                            <option value="target">นับถอยหลังถึงเวลาที่กำหนด</option>
                          </select>
                        </div>

                        {editingSlot.countdownMode === 'target' && (
                          <div>
                            <label style={{ display: 'block', fontSize: 'var(--text-sm)', color: 'var(--text-muted)', marginBottom: 6 }}>
                              เวลาเป้าหมายนับถอยหลัง
                            </label>
                            <input
                              type="time"
                              className="field-input"
                              value={editingSlot.countdownTargetTime}
                              onChange={(e) =>
                                setEditingSlot({
                                  ...editingSlot,
                                  countdownTargetTime: e.target.value,
                                })
                              }
                            />
                          </div>
                        )}

                        <div>
                          <label style={{ display: 'block', fontSize: 'var(--text-sm)', color: 'var(--text-muted)', marginBottom: 6 }}>
                            รูปพื้นหลัง (ถ้ามี)
                          </label>
                          <label className="btn-secondary" style={{ width: '100%' }}>
                            <Upload size={16} />
                            {uploadingBg
                              ? 'กำลังอัปโหลด...'
                              : editingSlot.screenBgImage
                                ? 'เปลี่ยนรูปพื้นหลัง'
                                : 'อัปโหลดรูป (PNG/JPG)'}
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              hidden
                              onChange={handleBgUpload}
                            />
                          </label>
                        </div>
                      </div>
                    )}

                    <div style={{ display: 'flex', gap: 10 }}>
                      <button type="submit" className="btn-primary">
                        บันทึกช่วงเวลา
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => {
                          setEditingSlot(null);
                          setUrlPreview(null);
                        }}
                      >
                        ยกเลิก
                      </button>
                    </div>
                  </form>
                )}

                {/* Existing Schedule Slots List */}
                <section className="surface-panel">
                  {state.schedule.length === 0 ? (
                    <p style={{ margin: 0, color: 'var(--text-muted)' }}>
                      ยังไม่มีตารางเวลา — กด "เพิ่มช่วงเวลา" หรือเลือก Preset ด้านบน
                    </p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                      {state.schedule.map((slot, idx) => {
                        const isActive = activeSlot?.id === slot.id;
                        return (
                          <div
                            key={slot.id}
                            className={idx > 0 ? 'divider-row' : ''}
                            style={{
                              padding: '14px 0',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 14,
                              flexWrap: 'wrap',
                              opacity: slot.enabled === false ? 0.5 : 1,
                            }}
                          >
                            <div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                <span
                                  className="tabular"
                                  style={{
                                    fontWeight: 700,
                                    color: isActive ? 'var(--accent-gold)' : 'var(--text-primary)',
                                  }}
                                >
                                  {slot.startTime} – {slot.endTime}
                                </span>
                                <strong>{slot.title}</strong>
                                {isActive && (
                                  <span style={{ color: 'var(--status-mint)', fontSize: 'var(--text-sm)' }}>
                                    (กำลังทำงาน)
                                  </span>
                                )}
                              </div>
                              <div
                                style={{
                                  fontSize: 'var(--text-sm)',
                                  color: 'var(--text-muted)',
                                  marginTop: 4,
                                }}
                              >
                                {slot.mode === 'youtube_live'
                                  ? `คลิป/ไลฟ์สด YouTube${slot.youtubeVideoId ? ` (${slot.youtubeVideoId})` : ' • ยังไม่ใส่ลิงก์'}`
                                  : slot.mode === 'custom_screen'
                                    ? `หน้าจอข้อความ: ${slot.screenTitle || slot.title}`
                                    : 'คิวเพลง YouTube (MV / คาราโอเกะ)'}
                                {' • '}
                                {slot.transitionMode === 'finish_song'
                                  ? 'รอเพลงจบก่อนเปลี่ยน'
                                  : 'ตัดสลับตรงเวลาเป๊ะ'}
                              </div>
                            </div>

                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                              <button
                                className="btn-secondary"
                                title="ทดสอบแสดงช่วงนี้บนจอทีวี"
                                onClick={() => overrideSchedule('manual_slot', slot.id)}
                              >
                                <Eye size={16} />
                                ทดสอบบนทีวี
                              </button>
                              <button
                                className="btn-secondary"
                                onClick={() => handleToggleSlotEnabled(slot)}
                              >
                                {slot.enabled === false ? 'เปิดใช้' : 'ปิดชั่วคราว'}
                              </button>
                              <button
                                className="btn-secondary"
                                onClick={() => {
                                  setEditingSlot({ ...slot });
                                  setUrlPreview(null);
                                }}
                              >
                                แก้ไข
                              </button>
                              <button
                                className="btn-icon"
                                title="ลบช่วงเวลา"
                                onClick={() => handleDeleteSlot(slot.id)}
                              >
                                <Trash2 size={16} color="var(--alert-coral)" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* Tab 3: Network (LAN + Tailscale) & Settings */}
            {tab === 'network' && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
                  gap: 20,
                  alignItems: 'start',
                }}
              >
                <section className="surface-panel">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                    <Wifi size={20} color="var(--accent-gold)" />
                    <h2 style={{ fontSize: 'var(--text-lg)', margin: 0 }}>
                      เครือข่าย &amp; QR Code (Local + Tailscale)
                    </h2>
                  </div>
                  <p style={{ color: 'var(--text-muted)', margin: '0 0 16px' }}>
                    โปรแกรมทำงานแบบ Private 100% ไม่เปิดพอร์ตออกอินเทอร์เน็ตสาธารณะ
                    เลือกโหมดการสร้าง QR สำหรับมือถือเพื่อนด้านล่าง:
                  </p>

                  <div className="segmented" style={{ marginBottom: 16, flexWrap: 'wrap' }}>
                    <button
                      className={`segmented-btn ${
                        state.settings.networkMode === 'lan' ? 'active-gold' : ''
                      }`}
                      onClick={() => updateSettings({ networkMode: 'lan' })}
                    >
                      Wi-Fi ในบ้าน (LAN)
                    </button>
                    <button
                      className={`segmented-btn ${
                        state.settings.networkMode === 'tailscale' ? 'active-gold' : ''
                      }`}
                      disabled={!state.network?.hasTailscale}
                      title={
                        state.network?.hasTailscale
                          ? `ใช้ IP Tailscale ${state.network.tailscaleIp}`
                          : 'ยังไม่พบ Tailscale ในเครื่องนี้'
                      }
                      onClick={() => updateSettings({ networkMode: 'tailscale' })}
                    >
                      Tailscale (4G/5G ส่วนตัว)
                    </button>
                    <button
                      className={`segmented-btn ${
                        state.settings.networkMode === 'custom' ? 'active-gold' : ''
                      }`}
                      onClick={() => updateSettings({ networkMode: 'custom' })}
                    >
                      MagicDNS / กำหนดเอง
                    </button>
                  </div>

                  {state.settings.networkMode === 'custom' && (
                    <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
                      <input
                        className="field-input"
                        placeholder="เช่น macbook.tail1234.ts.net:3456"
                        value={customHostDraft}
                        onChange={(e) => setCustomHostDraft(e.target.value)}
                      />
                      <button
                        className="btn-primary"
                        onClick={() =>
                          updateSettings({ customHost: customHostDraft, networkMode: 'custom' })
                        }
                      >
                        บันทึก
                      </button>
                    </div>
                  )}

                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 12,
                      padding: 16,
                      background: 'var(--bg-stage)',
                      borderRadius: 'var(--radius-md)',
                    }}
                  >
                    <QrCodeBox value={joinUrl} size={180} />
                    <div style={{ fontSize: 'var(--text-sm)', wordBreak: 'break-all', textAlign: 'center' }}>
                      {joinUrl}
                    </div>
                    <button
                      className="btn-secondary"
                      onClick={() => handleCopyUrl(joinUrl)}
                    >
                      {copiedUrl ? <Check size={16} /> : <Copy size={16} />}
                      {copiedUrl ? 'คัดลอกลิงก์แล้ว' : 'คัดลอกลิงก์ให้เพื่อน'}
                    </button>
                  </div>

                  <div
                    style={{
                      marginTop: 14,
                      fontSize: 'var(--text-sm)',
                      color: 'var(--text-muted)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <div>LAN IP ที่ตรวจพบ: {state.network?.lanIp}</div>
                    <div>
                      Tailscale IP:{' '}
                      {state.network?.tailscaleIp
                        ? `${state.network.tailscaleIp} (พร้อมใช้งาน)`
                        : 'ไม่พบ (เปิดแอป Tailscale บนเครื่องก่อนหากต้องการใช้ผ่าน 4G/5G)'}
                    </div>
                  </div>
                </section>

                <section className="surface-panel">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
                    <ShieldCheck size={20} color="var(--accent-gold)" />
                    <h2 style={{ fontSize: 'var(--text-lg)', margin: 0 }}>
                      ตั้งค่าห้อง &amp; รหัส Host PIN
                    </h2>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: 'var(--text-sm)', color: 'var(--text-muted)', marginBottom: 6 }}>
                        ชื่อห้อง / ชื่องานปาร์ตี้
                      </label>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <input
                          className="field-input"
                          value={roomTitleDraft}
                          onChange={(e) => setRoomTitleDraft(e.target.value)}
                        />
                        <button
                          className="btn-primary"
                          onClick={async () => {
                            await updateSettings({ roomTitle: roomTitleDraft });
                            showToast('บันทึกชื่อห้องแล้ว');
                          }}
                        >
                          บันทึก
                        </button>
                      </div>
                    </div>

                    <div className="divider-row" style={{ paddingTop: 16 }}>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          marginBottom: 10,
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 600 }}>ล็อกปุ่มควบคุมด้วย Host PIN</div>
                          <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-muted)' }}>
                            เปิดไว้เพื่อให้เพื่อนขอเพลงได้อย่างเดียว ห้ามข้ามเพลง/แก้ตารางเวลา
                          </div>
                        </div>
                        <button
                          className={
                            state.settings.pinEnabled ? 'btn-primary' : 'btn-secondary'
                          }
                          onClick={() =>
                            updateSettings({ pinEnabled: !state.settings.pinEnabled })
                          }
                        >
                          {state.settings.pinEnabled ? 'เปิด PIN อยู่' : 'ปิด PIN (วงเพื่อนสนิท)'}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: 'var(--text-sm)', color: 'var(--text-muted)', marginBottom: 6 }}>
                        เปลี่ยนรหัส PIN (ตัวเลข 4–8 หลัก)
                      </label>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <input
                          type="password"
                          inputMode="numeric"
                          className="field-input"
                          placeholder="รหัส PIN ใหม่ (เช่น 2569)"
                          value={newPinDraft}
                          onChange={(e) => setNewPinDraft(e.target.value)}
                        />
                        <button
                          className="btn-secondary"
                          onClick={async () => {
                            const res = await updateSettings({ newPin: newPinDraft });
                            if (res?.ok) {
                              await verifyPin(newPinDraft);
                              setNewPinDraft('');
                              showToast('เปลี่ยนรหัส PIN เรียบร้อย');
                            }
                          }}
                        >
                          เปลี่ยน PIN
                        </button>
                      </div>
                    </div>
                  </div>
                </section>
              </div>
            )}
          </>
        )}
      </main>
    </>
  );
}
