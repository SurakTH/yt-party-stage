import { useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Clock,
  Eye,
  Music2,
  Plus,
  Radio,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  findOverlappingSlots,
  isSlotPassedInPartyDay,
  sortSlotsByPartyTime,
} from '../utils/partyTime.js';
import { useBodyScrollLock } from '../utils/bodyScrollLock.js';

function isValidYouTubeInput(raw) {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) return false;
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) return true;
  return /(?:(?:www\.|m\.|music\.)?(?:youtube\.com|youtube-nocookie\.com)\/(?:watch\?(?:[^#\s]*&)?v=|(?:live|shorts|embed|v)\/)|youtu\.be\/)[A-Za-z0-9_-]{11}(?:[?&#/\s]|$)/i.test(
    trimmed
  );
}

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
    siriMessage: '',
    showSongPopup: true,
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
  const [deletingSlot, setDeletingSlot] = useState(null);
  const [urlPreview, setUrlPreview] = useState(null);
  const [validatingUrl, setValidatingUrl] = useState(false);
  const [uploadingBg, setUploadingBg] = useState(false);

  useBodyScrollLock(Boolean(editingSlot || deletingSlot));

  const isEnabled = Boolean(state?.scheduleRuntime?.enabled);
  const activeSlot = scheduleState?.activeSlot || null;
  const slots = sortSlotsByPartyTime(state?.schedule || []);
  const queues = state?.queues || {};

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
    if (!editingSlot.startTime || !editingSlot.endTime) {
      showToast?.('กรุณากำหนดเวลาเริ่มและเวลาจบ');
      return;
    }
    if (editingSlot.startTime === editingSlot.endTime) {
      showToast?.('เวลาเริ่มและเวลาจบต้องไม่เท่ากัน');
      return;
    }
    if (
      editingSlot.mode === 'youtube_live' &&
      editingSlot.youtubeUrl?.trim() &&
      !isValidYouTubeInput(editingSlot.youtubeUrl)
    ) {
      showToast?.('ลิงก์ YouTube ไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง');
      return;
    }
    const next = [...slots];
    const idx = next.findIndex((s) => s.id === editingSlot.id);
    if (idx >= 0) next[idx] = editingSlot;
    else next.push(editingSlot);
    const res = await saveSchedule(next);
    if (res?.ok) {
      setEditingSlot(null);
      setUrlPreview(null);
      showToast?.('บันทึกกิจกรรมแล้ว');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Master Status */}
      <div className="surface-panel" style={{ padding: 16 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div>
            <div style={{ fontWeight: 700, fontSize: 'var(--text-lg)' }}>
              {scheduleState?.isOverridden
                ? 'กำลังลองแสดงกิจกรรมชั่วคราว'
                : isEnabled
                  ? 'เปิดตารางกิจกรรมอัตโนมัติอยู่'
                  : 'โหมดเล่นเพลงอิสระ'}
            </div>
            <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-mist)' }}>
              {scheduleState?.isOverridden
                ? `กำลังแสดง: ${activeSlot?.title || 'โหมดชั่วคราว'} (กด "กลับสู่เวลาปกติ" เพื่อออก)`
                : scheduleState?.waitingForSongEnd
                  ? `รอเพลงนี้จบก่อน → ถัดไป: ${scheduleState.nextTransitionTitle || 'ช่วงถัดไป'}`
                  : isEnabled
                    ? activeSlot
                      ? `กำลังอยู่ในช่วง: ${activeSlot.title} (เหลือ ${formatTimer(scheduleState?.remainingSeconds)})`
                      : 'ยังไม่ถึงช่วงกิจกรรมถัดไป ตอนนี้เปิดเพลงได้ตามปกติ'
                    : 'เปิดเพลงได้เรื่อยๆ และยังสามารถจองเพลงเข้ากิจกรรมล่วงหน้าได้'}
            </div>
            {isEnabled && scheduleState?.extendedMinutes > 0 && !scheduleState?.isOverridden && (
              <div style={{ fontSize: 'var(--text-sm)', color: 'var(--champagne)', marginTop: 4 }}>
                กำลังต่อเวลา +{scheduleState.extendedMinutes} นาที (ถึงเวลาแล้วจะสลับเข้าช่วงถัดไปอัตโนมัติ)
              </div>
            )}
          </div>

          <button
            className={isEnabled ? 'btn-primary' : 'btn-secondary'}
            onClick={() => toggleScheduleEnabled(!isEnabled)}
          >
            {isEnabled ? 'กำลังเปิด (กดเพื่อปิด)' : 'เปิดใช้ตารางกิจกรรม'}
          </button>
        </div>

        {((isEnabled && activeSlot) || scheduleState?.isOverridden) && (
          <div
            className="divider-row"
            style={{
              marginTop: 14,
              paddingTop: 14,
              display: 'flex',
              gap: 8,
              flexWrap: 'wrap',
            }}
          >
            {isEnabled && activeSlot && !scheduleState?.isOverridden && (
              <button className="btn-primary" onClick={() => extendSchedule(5)}>
                ต่อเวลา +5 นาที
              </button>
            )}
            {isEnabled && scheduleState?.nextSlot && (
              <button
                className="btn-secondary"
                onClick={() => overrideSchedule('next_slot')}
              >
                สลับไปช่วงถัดไปเลย
              </button>
            )}
            {scheduleState?.isOverridden && (
              <button className="btn-secondary" onClick={clearOverride}>
                กลับสู่เวลาปกติ
              </button>
            )}
          </div>
        )}
      </div>

      {/* Quick actions */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <button
          className="btn-primary"
          onClick={() => {
            setEditingSlot(createEmptySlot());
            setUrlPreview(null);
          }}
        >
          <Plus size={18} />
          เพิ่มกิจกรรมใหม่
        </button>
        <button
          className="btn-secondary"
          onClick={async () => {
            await loadPreset('newyear');
            showToast?.('เปิดใช้ตารางปาร์ตี้ปีใหม่ 2027 แล้ว');
          }}
        >
          <Sparkles size={17} color="var(--champagne)" />
          ใช้ตารางปาร์ตี้ปีใหม่ 2027
        </button>
      </div>

      {/* Add / Edit Activity Modal / Bottom Sheet */}
      {editingSlot && (
        <div
          className="schedule-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="ตั้งค่ากิจกรรม"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setEditingSlot(null);
              setUrlPreview(null);
            }
          }}
        >
          <form onSubmit={handleSaveSlot} className="schedule-modal-sheet">
            <div className="schedule-modal-header">
              <h3 className="font-display" style={{ fontSize: 'var(--text-lg)', margin: 0 }}>
                {slots.some((s) => s.id === editingSlot.id)
                  ? 'แก้ไขกิจกรรม'
                  : 'เพิ่มกิจกรรมใหม่'}
              </h3>
              <button
                type="button"
                className="btn-icon"
                style={{ width: 36, height: 36 }}
                aria-label="ปิดหน้าต่าง"
                onClick={() => {
                  setEditingSlot(null);
                  setUrlPreview(null);
                }}
              >
                <X size={18} />
              </button>
            </div>

            <div className="schedule-modal-body">

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10, marginBottom: 12 }}>
            <div style={{ minWidth: 0 }}>
              <label style={{ display: 'block', fontSize: 'var(--text-sm)', color: 'var(--text-mist)', marginBottom: 4 }}>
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
            <div style={{ minWidth: 0 }}>
              <label style={{ display: 'block', fontSize: 'var(--text-sm)', color: 'var(--text-mist)', marginBottom: 4 }}>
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

          {(() => {
            const overlaps = findOverlappingSlots(editingSlot, slots);
            if (overlaps.length === 0) return null;
            return (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 8,
                  padding: '9px 12px',
                  borderRadius: 10,
                  marginBottom: 12,
                  background: 'rgba(245, 158, 11, 0.14)',
                  border: '1px solid rgba(245, 158, 11, 0.45)',
                  color: '#fde68a',
                  fontSize: '0.8rem',
                }}
              >
                <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  เวลาซ้อนทับกับ:{' '}
                  {overlaps
                    .map((o) => `"${o.title || 'ช่วงกิจกรรม'}" (${o.startTime}–${o.endTime})`)
                    .join(', ')}
                </div>
              </div>
            );
          })()}

          <div style={{ marginBottom: 14 }}>
            <label style={{ display: 'block', fontSize: 'var(--text-sm)', color: 'var(--text-mist)', marginBottom: 4 }}>
              ชื่อกิจกรรม
            </label>
            <input
              required
              className="field-input"
              enterKeyHint="done"
              placeholder="เช่น เคาน์ดาวน์ดูพลุ 2027"
              value={editingSlot.title}
              onChange={(e) =>
                setEditingSlot({ ...editingSlot, title: e.target.value })
              }
            />
          </div>

          <div style={{ marginBottom: 14 }}>
            <label style={{ display: 'block', fontSize: 'var(--text-sm)', color: 'var(--text-mist)', marginBottom: 4 }}>
              ข้อความให้สิริพูดตอนเข้ากิจกรรมนี้ (เว้นว่างได้)
            </label>
            <input
              className="field-input"
              enterKeyHint="done"
              placeholder="เช่น เตรียมแก้วให้พร้อม สวัสดีปีใหม่ทุกคน!"
              value={editingSlot.siriMessage || ''}
              onChange={(e) =>
                setEditingSlot({ ...editingSlot, siriMessage: e.target.value })
              }
              maxLength={220}
            />
          </div>

          <div style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-mist)', marginBottom: 6 }}>
              กิจกรรมนี้ให้จอทีวีแสดงอะไร?
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
              <button
                type="button"
                className={editingSlot.mode === 'karaoke' ? 'btn-primary' : 'btn-secondary'}
                style={{ minWidth: 0, padding: '10px 6px', flexDirection: 'column', gap: 4, fontSize: 'var(--text-sm)', textAlign: 'center' }}
                onClick={() => setEditingSlot({ ...editingSlot, mode: 'karaoke' })}
              >
                <Music2 size={18} />
                คิวเพลง YouTube
              </button>
              <button
                type="button"
                className={editingSlot.mode === 'youtube_live' ? 'btn-primary' : 'btn-secondary'}
                style={{ minWidth: 0, padding: '10px 6px', flexDirection: 'column', gap: 4, fontSize: 'var(--text-sm)', textAlign: 'center' }}
                onClick={() => setEditingSlot({ ...editingSlot, mode: 'youtube_live' })}
              >
                <Radio size={18} />
                ไลฟ์สด / คลิป
              </button>
              <button
                type="button"
                className={editingSlot.mode === 'custom_screen' ? 'btn-primary' : 'btn-secondary'}
                style={{ minWidth: 0, padding: '10px 6px', flexDirection: 'column', gap: 4, fontSize: 'var(--text-sm)', textAlign: 'center' }}
                onClick={() => setEditingSlot({ ...editingSlot, mode: 'custom_screen' })}
              >
                <Clock size={18} />
                จอนับถอยหลัง
              </button>
            </div>
          </div>

          {(editingSlot.mode === 'karaoke' || editingSlot.mode === 'youtube_live') && (
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
                padding: '10px 12px',
                borderRadius: 12,
                background: 'var(--input-bg)',
                border: '1px solid var(--border-subtle)',
                marginBottom: 14,
              }}
            >
              <div>
                <div style={{ fontWeight: 500, fontSize: 'var(--text-sm)' }}>
                  {editingSlot.mode === 'youtube_live'
                    ? 'แสดงป๊อปอัปน่ารัก + เสียงสิริ + หรี่เสียงตอนเริ่มไลฟ์สด / คลิป'
                    : 'แสดงป๊อปอัปน่ารัก + เสียงสิริ + หรี่เสียงตอนขึ้นเพลงใหม่'}
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-mist)' }}>
                  {editingSlot.mode === 'youtube_live'
                    ? 'เล่นวิดีโอด้านหลังแบบดรอปแสง + หรี่เสียง 25% ค้างรอจนสิริพูดจบ (ไม่โชว์ชื่อคนขอ)'
                    : 'ขึ้นป๊อปอัปใหญ่กลางจอพร้อมดรอปแสงวิดีโอ ค้างรอจนสิริพูดจบ'}
                </div>
              </div>
              <button
                type="button"
                className={editingSlot.showSongPopup !== false ? 'btn-primary' : 'btn-secondary'}
                style={{ minHeight: 36, padding: '6px 14px', fontSize: 'var(--text-sm)', flexShrink: 0 }}
                onClick={() =>
                  setEditingSlot({
                    ...editingSlot,
                    showSongPopup: editingSlot.showSongPopup === false,
                  })
                }
              >
                {editingSlot.showSongPopup !== false ? 'เปิดอยู่' : 'ปิดอยู่'}
              </button>
            </div>
          )}

          {editingSlot.mode === 'youtube_live' && (
            <div style={{ marginBottom: 14 }}>
              <label style={{ display: 'block', fontSize: 'var(--text-sm)', color: 'var(--text-mist)', marginBottom: 4 }}>
                วางลิงก์ไลฟ์สดหรือคลิป YouTube
              </label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="field-input"
                  enterKeyHint="done"
                  style={{ minWidth: 0, flex: 1 }}
                  placeholder="https://www.youtube.com/watch?v=..."
                  value={editingSlot.youtubeUrl}
                  onChange={(e) => {
                    setUrlPreview(null);
                    setEditingSlot({
                      ...editingSlot,
                      youtubeUrl: e.target.value,
                      youtubeVideoId: '',
                    });
                  }}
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
                    style={{ borderRadius: 8, objectFit: 'cover' }}
                  />
                  <div style={{ fontSize: 'var(--text-sm)', color: 'var(--mint)' }}>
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
                placeholder="หัวข้อใหญ่บนหน้าจอ"
                value={editingSlot.screenTitle}
                onChange={(e) =>
                  setEditingSlot({ ...editingSlot, screenTitle: e.target.value })
                }
              />
              <input
                className="field-input"
                placeholder="ข้อความรอง"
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
                <option value="slot_end">นับถอยหลังจนจบกิจกรรมนี้</option>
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

          <details style={{ marginBottom: 14, color: 'var(--text-mist)', fontSize: 'var(--text-sm)' }}>
            <summary style={{ cursor: 'pointer', marginBottom: 8 }}>ตัวเลือกเพิ่มเติม</summary>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 6 }}>
              <div
                className="segmented"
                style={{ width: '100%', display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}
              >
                <button
                  type="button"
                  className={`segmented-btn ${
                    editingSlot.transitionMode === 'hard_cut' ? 'active-gold' : ''
                  }`}
                  style={{ minWidth: 0, padding: '8px 6px' }}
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
                  style={{ minWidth: 0, padding: '8px 6px' }}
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
            </div>

            <div className="schedule-modal-footer">
              <button type="submit" className="btn-primary" style={{ flex: 1 }}>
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
        </div>
      )}

      {/* Activity Timeline Cards */}
      <div className="surface-panel" style={{ padding: 16 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            marginBottom: 12,
            fontWeight: 700,
          }}
        >
          <CalendarClock size={18} color="var(--champagne)" />
          ตารางกิจกรรม ({slots.length})
        </div>

        {slots.length === 0 ? (
          <p style={{ margin: 0, color: 'var(--text-mist)', fontSize: 'var(--text-sm)' }}>
            ยังไม่มีกิจกรรม
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {slots.map((slot) => {
              const isCurrent = (isEnabled || scheduleState?.isOverridden) && activeSlot?.id === slot.id;
              const isPassed =
                isEnabled &&
                !isCurrent &&
                isSlotPassedInPartyDay(slot, scheduleState?.nowClock, activeSlot?.id);
              const hasOverlap = findOverlappingSlots(slot, slots).length > 0;
              const queuedCount =
                slot.mode === 'karaoke' ? (queues[slot.id] || []).length : 0;
              return (
                <div
                  key={slot.id}
                  style={{
                    padding: 12,
                    borderRadius: 14,
                    background: isCurrent
                      ? 'var(--accent-soft)'
                      : 'var(--input-bg)',
                    border: isCurrent
                      ? '1px solid var(--champagne)'
                      : '1px solid var(--border-subtle)',
                    opacity: isPassed ? 0.65 : 1,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 10,
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ minWidth: 0, flex: '1 1 200px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span
                        className="tabular font-display"
                        style={{
                          fontWeight: 700,
                          color: isCurrent ? 'var(--champagne-bright)' : 'var(--text-ivory)',
                        }}
                      >
                        {slot.startTime}–{slot.endTime}
                      </span>
                      <strong>{slot.title}</strong>
                      {hasOverlap && (
                        <span
                          style={{
                            fontSize: '0.72rem',
                            padding: '2px 8px',
                            borderRadius: 999,
                            background: 'rgba(245, 158, 11, 0.16)',
                            border: '1px solid rgba(245, 158, 11, 0.4)',
                            color: '#fde68a',
                          }}
                        >
                          ซ้อนทับเวลา
                        </span>
                      )}
                      {isPassed && (
                        <span
                          style={{
                            fontSize: '0.72rem',
                            padding: '2px 8px',
                            borderRadius: 999,
                            background: 'rgba(255,255,255,0.08)',
                            color: 'var(--text-mist)',
                          }}
                        >
                          ผ่านแล้ว
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-mist)', marginTop: 2 }}>
                      {slot.mode === 'youtube_live'
                        ? `${
                            slot.youtubeVideoId
                              ? 'ไลฟ์สด / คลิป YouTube (พร้อมแล้ว)'
                              : 'ไลฟ์สด / คลิป YouTube (ยังไม่ได้ใส่ลิงก์)'
                          } • ${slot.showSongPopup !== false ? 'มีป๊อปอัป + สิริ' : 'ปิดป๊อปอัป'}`
                        : slot.mode === 'custom_screen'
                          ? 'หน้าจอข้อความ / นับถอยหลัง'
                          : `คิวเพลงแยก (${queuedCount} เพลง) • ${
                              slot.showSongPopup !== false ? 'มีป๊อปอัปเพลง' : 'ปิดป๊อปอัป'
                            }`}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ minHeight: 38, padding: '6px 12px', fontSize: 'var(--text-sm)' }}
                      onClick={() => overrideSchedule('manual_slot', slot.id)}
                    >
                      <Eye size={15} />
                      ลองแสดง
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ minHeight: 38, padding: '6px 12px', fontSize: 'var(--text-sm)' }}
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
                      style={{ width: 38, height: 38 }}
                      title="ลบ"
                      onClick={() => {
                        if (queuedCount > 0) {
                          setDeletingSlot({ slot, queuedCount });
                        } else {
                          saveSchedule(slots.filter((s) => s.id !== slot.id));
                        }
                      }}
                    >
                      <Trash2 size={15} color="var(--crimson)" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {deletingSlot && (
        <div
          className="schedule-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="ยืนยันลบกิจกรรม"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDeletingSlot(null);
          }}
        >
          <div className="schedule-modal-sheet" style={{ maxWidth: 400, padding: 20 }}>
            <h3 className="font-display" style={{ fontSize: '1.15rem', margin: '0 0 8px' }}>
              ลบกิจกรรม "{deletingSlot.slot.title}"?
            </h3>
            <p style={{ margin: '0 0 16px', fontSize: 'var(--text-sm)', color: 'var(--text-mist)' }}>
              กิจกรรมนี้มีเพลงที่จองคิวไว้แล้ว {deletingSlot.queuedCount} เพลง หากลบจะไม่สามารถเลือกช่วงนี้ได้
            </p>
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                className="btn-danger"
                style={{ flex: 1 }}
                onClick={async () => {
                  const id = deletingSlot.slot.id;
                  setDeletingSlot(null);
                  await saveSchedule(slots.filter((s) => s.id !== id));
                  showToast?.('ลบกิจกรรมแล้ว');
                }}
              >
                ยืนยันลบ
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setDeletingSlot(null)}
              >
                ยกเลิก
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
