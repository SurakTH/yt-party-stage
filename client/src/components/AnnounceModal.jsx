import { useState } from 'react';
import { Megaphone, X } from 'lucide-react';

const QUICK_MESSAGES = [
  'อาหารพร้อมแล้ว มากินกันเลย!',
  'อีก 2 นาทีรวมตัวถ่ายรูปนะ!',
  'ชนแก้วกันหน่อยทุกคน!',
  'เตรียมตัวนับถอยหลังแล้วนะ!',
];

export function AnnounceModal({ open, onClose, onSend, showToast }) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);

  if (!open) return null;

  const submitMessage = async (msg) => {
    const clean = msg.trim();
    if (!clean) {
      showToast?.('กรุณาพิมพ์ข้อความที่จะประกาศ');
      return;
    }
    setSending(true);
    const res = await onSend?.(clean);
    setSending(false);
    if (res?.ok) {
      setText('');
      showToast?.('ส่งประกาศขึ้นจอทีวีแล้ว!');
      onClose?.();
    }
  };

  return (
    <div
      className="schedule-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="ประกาศด่วนด้วยเสียงสิริ"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <form
        className="schedule-modal-sheet"
        onSubmit={(e) => {
          e.preventDefault();
          submitMessage(text);
        }}
      >
        <div className="schedule-modal-header" style={{ padding: '12px 16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Megaphone size={18} color="var(--champagne)" />
            <h3 className="font-display" style={{ fontSize: 'var(--text-lg)', margin: 0 }}>
              ประกาศด่วนด้วยเสียงสิริ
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

        <div
          className="schedule-modal-body"
          style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '12px 14px' }}
        >
          <textarea
            className="field-input"
            rows={2}
            maxLength={200}
            enterKeyHint="send"
            placeholder="พิมพ์ข้อความประกาศ เช่น หมูกระทะสุกแล้วจ้า..."
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !sending) {
                e.preventDefault();
                submitMessage(text);
              }
            }}
            autoFocus
            style={{ resize: 'none', minHeight: 72 }}
          />

          <div className="quick-chips-strip" role="group" aria-label="ข้อความประกาศด่วน">
            {QUICK_MESSAGES.map((q) => (
              <button
                key={q}
                type="button"
                className="quick-chip-btn"
                disabled={sending}
                onClick={() => submitMessage(q)}
              >
                {q}
              </button>
            ))}
          </div>

          <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-mist)' }}>
            หรี่เสียงเพลงเหลือ 25% • ขึ้นป้ายกลางจอทีวี • สิริอ่านให้ทันที
          </p>
        </div>

        <div className="schedule-modal-footer" style={{ padding: '10px 14px' }}>
          <button type="submit" className="btn-primary" style={{ flex: 1 }} disabled={sending}>
            <Megaphone size={17} />
            {sending ? 'กำลังส่ง...' : 'ประกาศขึ้นจอทีวีเลย'}
          </button>
          <button type="button" className="btn-secondary" onClick={onClose}>
            ยกเลิก
          </button>
        </div>
      </form>
    </div>
  );
}
