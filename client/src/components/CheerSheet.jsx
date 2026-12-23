import { useEffect, useRef, useState } from 'react';
import { Camera, Flame, Sparkles, Volume2, X } from 'lucide-react';
import { resizePhotoToDataUrl } from '../utils/partyStats.js';

const EMOJIS = ['🔥', '👏', '❤️', '🎉', '🎤'];
const SFX_ITEMS = [
  { id: 'applause', label: '👏 ปรบมือ' },
  { id: 'airhorn', label: '🎺 แตรปาร์ตี้' },
  { id: 'firework', label: '🎆 พลุ' },
  { id: 'cheer', label: '🎉 เฮ!' },
];

export function CheerSheet({
  open,
  onClose,
  partySettings,
  onReact,
  onSendPhoto,
  showToast,
}) {
  const [caption, setCaption] = useState('');
  const [sendingPhoto, setSendingPhoto] = useState(false);
  const [sentKey, setSentKey] = useState('');
  const flashTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    };
  }, []);

  if (!open) return null;

  const triggerReaction = async (key, payload) => {
    const res = await onReact?.(payload);
    if (res?.ok !== false) {
      setSentKey(key);
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      flashTimerRef.current = setTimeout(() => {
        setSentKey((curr) => (curr === key ? '' : curr));
      }, 650);
    }
  };

  const reactionsOn = partySettings?.reactionsEnabled !== false;
  const soundboardOn = partySettings?.soundboardEnabled !== false;
  const photosOn = partySettings?.photosEnabled !== false;
  const cooldownOn = partySettings?.reactionCooldownEnabled !== false;

  const handlePhotoPick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onSendPhoto) return;
    setSendingPhoto(true);
    try {
      const dataUrl = await resizePhotoToDataUrl(file, 720, 0.78);
      const res = await onSendPhoto(dataUrl, caption.trim());
      if (res?.ok) {
        setCaption('');
        showToast?.('ส่งรูปขึ้นจอทีวีแล้ว!');
        onClose?.();
      }
    } catch (err) {
      showToast?.(err?.message || 'ส่งรูปไม่สำเร็จ');
    } finally {
      setSendingPhoto(false);
    }
  };

  return (
    <div
      className="schedule-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="ส่งรีแอคชั่นเชียร์สด"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="schedule-modal-sheet" style={{ maxWidth: 440 }}>
        <div className="schedule-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Flame size={18} color="var(--champagne)" />
            <h3 className="font-display" style={{ fontSize: 'var(--text-lg)', margin: 0 }}>
              เชียร์สดขึ้นจอทีวี
            </h3>
          </div>
          <button
            type="button"
            className="btn-icon"
            style={{ width: 36, height: 36 }}
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
          >
            <X size={18} />
          </button>
        </div>

        <div className="schedule-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {!reactionsOn && !soundboardOn && !photosOn && (
            <p style={{ margin: 0, color: 'var(--text-mist)', textAlign: 'center', padding: '12px 0' }}>
              Host ปิดรีแอคชั่น เสียงเอฟเฟกต์ และการส่งรูปชั่วคราวอยู่
            </p>
          )}

          {reactionsOn && (
            <div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 'var(--text-sm)',
                  color: 'var(--text-mist)',
                  marginBottom: 8,
                }}
              >
                <Sparkles size={14} color="var(--champagne)" />
                ส่งอีโมจิลอยขึ้นจอทีวี
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 8 }}>
                {EMOJIS.map((em) => {
                  const key = `emoji:${em}`;
                  const active = sentKey === key;
                  return (
                    <button
                      key={em}
                      type="button"
                      className={active ? 'btn-primary' : 'btn-secondary'}
                      style={{ fontSize: '1.5rem', minHeight: 50, padding: 0 }}
                      onClick={() => triggerReaction(key, { emoji: em })}
                    >
                      {em}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {soundboardOn && (
            <div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 'var(--text-sm)',
                  color: 'var(--text-mist)',
                  marginBottom: 8,
                }}
              >
                <Volume2 size={14} color="var(--champagne)" />
                กดเสียงเอฟเฟกต์ออกลำโพงทีวี
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
                {SFX_ITEMS.map((item) => {
                  const key = `sfx:${item.id}`;
                  const active = sentKey === key;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={active ? 'btn-primary' : 'btn-secondary'}
                      style={{ minHeight: 42, fontSize: 'var(--text-sm)' }}
                      onClick={() => triggerReaction(key, { sfx: item.id })}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {photosOn && onSendPhoto && (
            <div className="divider-row" style={{ paddingTop: 12 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 'var(--text-sm)',
                  color: 'var(--text-mist)',
                  marginBottom: 8,
                }}
              >
                <Camera size={14} color="var(--champagne)" />
                ส่งรูปโพลารอยด์ขึ้นมุมจอทีวี (6 วิ)
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="field-input"
                  style={{ minHeight: 42 }}
                  enterKeyHint="done"
                  placeholder="แคปชันสั้น ๆ (เว้นว่างได้)"
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  maxLength={80}
                />
                <label
                  className="btn-primary"
                  style={{
                    minHeight: 40,
                    padding: '6px 14px',
                    flexShrink: 0,
                    fontSize: 'var(--text-sm)',
                    opacity: sendingPhoto ? 0.55 : 1,
                    pointerEvents: sendingPhoto ? 'none' : 'auto',
                  }}
                >
                  <Camera size={16} />
                  {sendingPhoto ? 'กำลังส่ง...' : 'ส่งรูป'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    hidden
                    disabled={sendingPhoto}
                    onChange={handlePhotoPick}
                  />
                </label>
              </div>
            </div>
          )}

          {cooldownOn && (reactionsOn || soundboardOn || photosOn) && (
            <div style={{ fontSize: '0.75rem', color: 'var(--text-mist)', textAlign: 'center' }}>
              เปิดกันสแปมอยู่: ส่งได้ 1 ครั้งทุก 3 วินาที
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
