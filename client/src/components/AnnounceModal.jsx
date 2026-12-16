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
        <div className="schedule-modal-header">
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

        <div className="schedule-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <p style={{ margin: 0, fontSize: 'var(--text-sm)', color: 'var(--text-mist)' }}>
            จอทีวีจะหรี่เสียงเพลงเหลือ 25% ขึ้นป๊อปอัปกลางจอ และให้สิริอ่านประกาศให้ทันที
          </p>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {QUICK_MESSAGES.map((q) => (
              <button
                key={q}
                type="button"
                className="btn-secondary"
                style={{ minHeight: 34, padding: '5px 10px', fontSize: '0.8rem' }}
                disabled={sending}
                onClick={() => submitMessage(q)}
              >
                {q}
              </button>
            ))}
          </div>

          <textarea
            className="field-input"
            rows={3}
            maxLength={200}
            placeholder="พิมพ์ข้อความที่ต้องการประกาศ เช่น หมูกระทะสุกแล้วจ้า..."
            value={text}
            onChange={(e) => setText(e.target.value)}
            autoFocus
            style={{ resize: 'vertical', minHeight: 86 }}
          />
        </div>

        <div className="schedule-modal-footer">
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
