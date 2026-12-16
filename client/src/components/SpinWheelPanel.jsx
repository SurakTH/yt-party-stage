import { useEffect, useState } from 'react';
import { Dices, Plus, Sparkles, Users, X } from 'lucide-react';
import { computePartyWrapped } from '../utils/partyStats.js';

const DRAFT_KEY = 'karaoke_spin_wheel_draft';
const DEFAULT_TITLE = 'ใครร้องเพลงต่อไป?';
const DEFAULT_ITEMS = ['ร้องเพลงถัดไป!', 'ชนแก้ว 1 ที!', 'โชว์เต้น 10 วิ', 'รอดตัวสบาย!'];

const FUN_GAME_ITEMS = [
  'ร้องเพลงถัดไป!',
  'ชนแก้ว 1 ที!',
  'โชว์เต้น 10 วิ',
  'เลือกเพลงให้เพื่อน',
  'รอดตัวสบาย!',
  'ร้องเพลงคู่ 2 คน',
];

function loadDraft() {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return {
        title: typeof parsed.title === 'string' ? parsed.title : DEFAULT_TITLE,
        items:
          Array.isArray(parsed.items) && parsed.items.length > 0
            ? parsed.items.slice(0, 16)
            : DEFAULT_ITEMS,
      };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function SpinWheelPanel({
  history = [],
  queues = {},
  nowPlaying = null,
  onSpin,
  showToast,
  onAfterSpin,
}) {
  const [title, setTitle] = useState(() => loadDraft()?.title ?? DEFAULT_TITLE);
  const [items, setItems] = useState(() => loadDraft()?.items ?? DEFAULT_ITEMS);
  const [newItem, setNewItem] = useState('');
  const [spinning, setSpinning] = useState(false);

  useEffect(() => {
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ title, items }));
    } catch {
      // ignore storage errors
    }
  }, [title, items]);

  const fillFromGuests = () => {
    const names = new Set();
    const pushName = (raw) => {
      const n = typeof raw === 'string' ? raw.trim() : '';
      if (n && n !== 'ไม่ระบุตัวตน' && n !== 'Auto-DJ') {
        names.add(n);
      }
    };
    if (nowPlaying && !nowPlaying.isAutoDj) {
      pushName(nowPlaying.singerName);
    }
    for (const list of Object.values(queues || {})) {
      if (!Array.isArray(list)) continue;
      for (const song of list) {
        pushName(song?.singerName);
      }
    }
    const { participantNames } = computePartyWrapped(history);
    for (const n of participantNames) {
      pushName(n);
    }

    const combined = [...names];
    if (combined.length < 2) {
      showToast?.('ยังไม่มีรายชื่อเพื่อนที่ขอเพลงครบ 2 คน (ลองพิมพ์เพิ่มเองได้เลย)');
      return;
    }
    setTitle('ผู้โชคดีร้องเพลงถัดไป!');
    setItems(combined.slice(0, 12));
  };

  const addItem = () => {
    const clean = newItem.trim();
    if (!clean) return;
    if (items.length >= 16) {
      showToast?.('ใส่ตัวเลือกได้สูงสุด 16 รายการ');
      return;
    }
    setItems((prev) => [...prev, clean.slice(0, 40)]);
    setNewItem('');
  };

  const handleSpin = async () => {
    if (items.length < 2) {
      showToast?.('กรุณาใส่ตัวเลือกอย่างน้อย 2 รายการ');
      return;
    }
    setSpinning(true);
    const res = await onSpin?.(title.trim() || 'สุ่มผู้โชคดีปาร์ตี้!', items);
    setSpinning(false);
    if (res?.ok) {
      onAfterSpin?.();
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <input
        className="field-input"
        style={{ minHeight: 40, fontSize: 'var(--text-sm)' }}
        placeholder="หัวข้อวงล้อ เช่น ใครร้องเพลงต่อไป?"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        maxLength={60}
      />

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button
          type="button"
          className="btn-secondary"
          style={{ minHeight: 34, padding: '4px 10px', fontSize: '0.78rem' }}
          onClick={fillFromGuests}
        >
          <Users size={13} color="var(--champagne)" />
          ดึงชื่อเพื่อนคืนนี้
        </button>
        <button
          type="button"
          className="btn-secondary"
          style={{ minHeight: 34, padding: '4px 10px', fontSize: '0.78rem' }}
          onClick={() => {
            setTitle('หมุนวงล้อเกมปาร์ตี้!');
            setItems(FUN_GAME_ITEMS);
          }}
        >
          <Sparkles size={13} color="var(--champagne)" />
          เกมปาร์ตี้ฮา ๆ
        </button>
      </div>

      {/* Choice Chips */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {items.map((item, idx) => (
          <span
            key={`${item}-${idx}`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '4px 10px',
              borderRadius: 999,
              background: 'var(--bg-elevated)',
              border: '1px solid var(--border-subtle)',
              fontSize: '0.8rem',
            }}
          >
            <span>{item}</span>
            <button
              type="button"
              onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
              aria-label={`ลบ ${item}`}
              style={{ color: 'var(--text-mist)', display: 'inline-flex' }}
            >
              <X size={13} />
            </button>
          </span>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 8 }}>
        <input
          className="field-input"
          style={{ minHeight: 38, fontSize: 'var(--text-sm)' }}
          placeholder="+ เพิ่มชื่อหรือตัวเลือก..."
          value={newItem}
          onChange={(e) => setNewItem(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addItem();
            }
          }}
          maxLength={40}
        />
        <button
          type="button"
          className="btn-secondary"
          style={{ minHeight: 38, padding: '6px 12px', flexShrink: 0 }}
          onClick={addItem}
        >
          <Plus size={16} />
          เพิ่ม
        </button>
      </div>

      <button
        type="button"
        className="btn-primary"
        disabled={spinning || items.length < 2}
        onClick={handleSpin}
      >
        <Dices size={18} />
        {spinning ? 'กำลังหมุน...' : 'หมุนวงล้อขึ้นจอทีวี!'}
      </button>
    </div>
  );
}
