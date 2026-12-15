import { useState } from 'react';
import {
  CalendarClock,
  Clock,
  Eye,
  Music2,
  Plus,
  Radio,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';

function createEmptySlot() {
  return {
    id: `slot-${Math.random().toString(36).slice(2, 8)}`,
    title: '',
    startTime: '23:50',
    endTime: '00:15',
    mode: 'youtube_live',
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

export function SchedulePanel({
  state,
  scheduleState,
  hostPin,
  showToast,
  saveSchedule,
  toggleScheduleEnabled,
  extendSchedule,
  overrideSchedule,
  clearOverride,
  loadPreset,
}) {
  const [editingSlot, setEditingSlot] = useState(null);
  const [urlPreview, setUrlPreview] = useState(null);
  const [validatingUrl, setValidatingUrl] = useState(false);
  const [uploadingBg, setUploadingBg] = useState(false);

  const isEnabled = Boolean(state?.scheduleRuntime?.enabled);
  const activeSlot = scheduleState?.activeSlot || null;
  const slots = state?.schedule || [];

  const handleValidateUrl = async () => {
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
        showToast?.(data?.error || 'ลิงก์ YouTube ไม่ถูกต้อง');
      }
    } catch {
      showToast?.('ตรวจสอบลิงก์ไม่สำเร็จ');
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
          'x-host-pin': hostPin || '',
        },
        body: JSON.stringify({ dataUrl }),
      });
      const data = await resp.json();
      if (resp.ok && data.url) {
        setEditingSlot((prev) => ({ ...prev, screenBgImage: data.url }));
        showToast?.('อัปโหลดรูปพื้นหลังแล้ว');
      } else {
        showToast?.(data?.error || 'อัปโหลดรูปไม่สำเร็จ');
      }
    } catch {
      showToast?.('อัปโหลดรูปไม่สำเร็จ');
    } finally {
      setUploadingBg(false);
    }
  };

  const handleSaveSlot = async (e) => {
    e.preventDefault();
    if (!editingSlot) return;
    const next = [...slots];
    const idx = next.findIndex((s) => s.id === editingSlot.id);
    if (idx >= 0) next[idx] = editingSlot;
    else next.push(editingSlot);
    const res = await saveSchedule(next);
    if (res?.ok) {
      setEditingSlot(null);
      setUrlPreview(null);
      showToast?.('บันทึกเวลาตั้งไว้แล้ว');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Alarm-like Master Status */}
      <div className="surface-panel" style={{ padding: 14 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            flexWrap: 'wrap',
          }}
        >
          <div>
            <div style={{ fontWeight: 600 }}>
              {isEnabled ? 'เปิดตั้งเวลาอัตโนมัติอยู่' : 'โหมดเล่นเพลงอิสระ (ยังไม่เปิดตั้งเวลา)'}
            </div>
            <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-muted)' }}>
              {isEnabled
                ? activeSlot
                  ? `กำลังแสดง: ${activeSlot.title} (เหลือ ${formatTimer(scheduleState?.remainingSeconds)})`
                  : 'ยังไม่ถึงช่วงเวลาที่ตั้งไว้ ตอนนี้เปิดเพลงได้ตามปกติ'
                : 'เปิดเพลงจากคิวได้ตลอด ไม่มีอะไรมาตัดขัดจังหวะ'}
            </div>
          </div>

          <button
            className={isEnabled ? 'btn-primary' : 'btn-secondary'}
            onClick={() => toggleScheduleEnabled(!isEnabled)}
          >
            {isEnabled ? 'เปิดอยู่ (กดเพื่อปิด)' : 'เปิดใช้ตั้งเวลา'}
          </button>
        </div>

        {/* Emergency Controls when schedule active or overridden */}
        {isEnabled && (activeSlot || scheduleState?.isOverridden) && (
          <div
            className="divider-row"
            style={{
              marginTop: 12,
              paddingTop: 12,
              display: 'flex',
              gap: 8,
              flexWrap: 'wrap',
            }}
          >
            {activeSlot && (
              <button className="btn-primary" onClick={() => extendSchedule(5)}>
                +5 นาที
              </button>
            )}
            {scheduleState?.nextSlot && (
              <button
                className="btn-secondary"
                onClick={() => overrideSchedule('next_slot')}
              >
                สลับช่วงถัดไปเลย
              </button>
            )}
            {scheduleState?.isOverridden && (
              <button className="btn-secondary" onClick={clearOverride}>
                กลับสู่ตารางปกติ
              </button>
            )}
          </div>
        )}
      </div>

      {/* Quick 1-click actions */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button
          className="btn-primary"
          onClick={() => {
            setEditingSlot(createEmptySlot());
            setUrlPreview(null);
          }}
        >
          <Plus size={16} />
          เพิ่มเวลาใหม่
        </button>
        <button
          className="btn-secondary"
          onClick={async () => {
            await loadPreset('newyear');
            showToast?.('โหลดและเปิดใช้ตารางเคาน์ดาวน์ 23:50 แล้ว');
          }}
        >
          <Sparkles size={16} color="var(--accent-gold)" />
          ใช้ตารางเคาน์ดาวน์ 23:50 ดูพลุ
        </button>
      </div>

      {/* Simple 3-step Add / Edit Form */}
      {editingSlot && (
        <form onSubmit={handleSaveSlot} className="surface-panel" style={{ padding: 16 }}>
          <h3 style={{ fontSize: 'var(--text-lg)', margin: '0 0 12px' }}>
            {slots.some((s) => s.id === editingSlot.id)
              ? 'แก้ไขเวลาที่ตั้งไว้'
              : 'ตั้งเวลาใหม่'}
          </h3>

          {/* Step 1: Time & Name */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
            <div>
              <label style={{ display: 'block', fontSize: 'var(--text-sm)', color: 'var(--text-muted)', marginBottom: 4 }}>
                เวลาเริ่ม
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
              <label style={{ display: 'block', fontSize: 'var(--text-sm)', color: 'var(--text-muted)', marginBottom: 4 }}>
                เวลาจบ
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

          <div style={{ marginBottom: 14 }}>
            <label style={{ display: 'block', fontSize: 'var(--text-sm)', color: 'var(--text-muted)', marginBottom: 4 }}>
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

          {/* Step 2: What to show */}
          <div style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-muted)', marginBottom: 6 }}>
              ถึงเวลานี้แล้วให้จอทีวีเปิดอะไร?
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
              <button
                type="button"
                className={editingSlot.mode === 'karaoke' ? 'btn-primary' : 'btn-secondary'}
                style={{ padding: '10px 8px', flexDirection: 'column', gap: 4, fontSize: 'var(--text-sm)' }}
                onClick={() => setEditingSlot({ ...editingSlot, mode: 'karaoke' })}
              >
                <Music2 size={18} />
                คิวเพลง YouTube
              </button>
              <button
                type="button"
                className={editingSlot.mode === 'youtube_live' ? 'btn-primary' : 'btn-secondary'}
                style={{ padding: '10px 8px', flexDirection: 'column', gap: 4, fontSize: 'var(--text-sm)' }}
                onClick={() => setEditingSlot({ ...editingSlot, mode: 'youtube_live' })}
              >
                <Radio size={18} />
                ไลฟ์สด / คลิป
              </button>
              <button
                type="button"
                className={editingSlot.mode === 'custom_screen' ? 'btn-primary' : 'btn-secondary'}
                style={{ padding: '10px 8px', flexDirection: 'column', gap: 4, fontSize: 'var(--text-sm)' }}
                onClick={() => setEditingSlot({ ...editingSlot, mode: 'custom_screen' })}
              >
                <Clock size={18} />
                หน้าจอนับถอยหลัง
              </button>
            </div>
          </div>

          {editingSlot.mode === 'youtube_live' && (
            <div style={{ marginBottom: 14 }}>
              <label style={{ display: 'block', fontSize: 'var(--text-sm)', color: 'var(--text-muted)', marginBottom: 4 }}>
                วางลิงก์ไลฟ์สดหรือคลิป YouTube
              </label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="field-input"
                  placeholder="https://www.youtube.com/watch?v=..."
                  value={editingSlot.youtubeUrl}
                  onChange={(e) =>
                    setEditingSlot({ ...editingSlot, youtubeUrl: e.target.value })
                  }
                />
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={validatingUrl}
                  onClick={handleValidateUrl}
                  style={{ flexShrink: 0 }}
                >
                  {validatingUrl ? 'เช็ก...' : 'เช็กลิงก์'}
                </button>
              </div>
              {urlPreview && (
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 10 }}>
                  <img
                    src={urlPreview.thumbnail}
                    alt=""
                    width={80}
                    height={46}
                    style={{ borderRadius: 6, objectFit: 'cover' }}
                  />
                  <div style={{ fontSize: 'var(--text-sm)', color: 'var(--status-mint)' }}>
                    {urlPreview.title}
                  </div>
                </div>
              )}
            </div>
          )}

          {editingSlot.mode === 'custom_screen' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 14 }}>
              <input
                className="field-input"
                placeholder="หัวข้อใหญ่ (เช่น สวัสดีปีใหม่ 2027)"
                value={editingSlot.screenTitle}
                onChange={(e) =>
                  setEditingSlot({ ...editingSlot, screenTitle: e.target.value })
                }
              />
              <input
                className="field-input"
                placeholder="ข้อความรอง (เช่น พักเบรค 15 นาที)"
                value={editingSlot.screenSubtitle}
                onChange={(e) =>
                  setEditingSlot({ ...editingSlot, screenSubtitle: e.target.value })
                }
              />
              <select
                className="field-input"
                value={editingSlot.countdownMode}
                onChange={(e) =>
                  setEditingSlot({ ...editingSlot, countdownMode: e.target.value })
                }
              >
                <option value="clock">แสดงนาฬิกาเวลาปัจจุบัน</option>
                <option value="slot_end">นับถอยหลังจนจบช่วงนี้</option>
                <option value="target">นับถอยหลังถึงเวลาเป้าหมาย</option>
              </select>
              {editingSlot.countdownMode === 'target' && (
                <input
                  type="time"
                  className="field-input"
                  value={editingSlot.countdownTargetTime}
                  onChange={(e) =>
                    setEditingSlot({ ...editingSlot, countdownTargetTime: e.target.value })
                  }
                />
              )}
            </div>
          )}

          {/* Step 3: Optional details collapsed */}
          <details style={{ marginBottom: 14, color: 'var(--text-muted)', fontSize: 'var(--text-sm)' }}>
            <summary style={{ cursor: 'pointer', marginBottom: 8 }}>ตัวเลือกเพิ่มเติม</summary>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 6 }}>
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
                    setEditingSlot({ ...editingSlot, transitionMode: 'finish_song' })
                  }
                >
                  รอเพลงจบก่อน
                </button>
              </div>
              {editingSlot.mode === 'custom_screen' && (
                <label className="btn-secondary">
                  <Upload size={15} />
                  {uploadingBg ? 'กำลังอัปโหลด...' : 'อัปโหลดรูปพื้นหลัง'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    hidden
                    onChange={handleBgUpload}
                  />
                </label>
              )}
            </div>
          </details>

          <div style={{ display: 'flex', gap: 8 }}>
            <button type="submit" className="btn-primary">
              บันทึก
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

      {/* Alarm-like Slot List */}
      <div className="surface-panel" style={{ padding: 14 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            marginBottom: 10,
            fontWeight: 600,
          }}
        >
          <CalendarClock size={17} color="var(--accent-gold)" />
          รายการเวลาที่ตั้งไว้ ({slots.length})
        </div>

        {slots.length === 0 ? (
          <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 'var(--text-sm)' }}>
            ยังไม่มีรายการตั้งเวลา
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {slots.map((slot, idx) => {
              const isCurrent = isEnabled && activeSlot?.id === slot.id;
              return (
                <div
                  key={slot.id}
                  className={idx > 0 ? 'divider-row' : ''}
                  style={{
                    padding: '10px 0',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 10,
                    opacity: slot.enabled === false ? 0.5 : 1,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span
                        className="tabular"
                        style={{
                          fontWeight: 700,
                          color: isCurrent ? 'var(--accent-gold)' : 'var(--text-primary)',
                        }}
                      >
                        {slot.startTime}–{slot.endTime}
                      </span>
                      <span style={{ fontWeight: 500 }}>{slot.title}</span>
                    </div>
                    <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-muted)' }}>
                      {slot.mode === 'youtube_live'
                        ? slot.youtubeVideoId
                          ? 'ไลฟ์สด/คลิป YouTube (พร้อมแล้ว)'
                          : 'ไลฟ์สด YouTube (ยังไม่ได้ใส่ลิงก์)'
                        : slot.mode === 'custom_screen'
                          ? 'หน้าจอข้อความ / นับถอยหลัง'
                          : 'คิวเพลง YouTube'}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="btn-icon"
                      title="ลองแสดงบนจอทีวี"
                      onClick={() => overrideSchedule('manual_slot', slot.id)}
                    >
                      <Eye size={15} />
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: '6px 10px', fontSize: 'var(--text-sm)' }}
                      onClick={() => {
                        setEditingSlot({ ...slot });
                        setUrlPreview(null);
                      }}
                    >
                      แก้
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      title="ลบ"
                      onClick={() => saveSchedule(slots.filter((s) => s.id !== slot.id))}
                    >
                      <Trash2 size={15} color="var(--alert-coral)" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
