import { isSlotPassedInPartyDay, sortSlotsByPartyTime } from '../utils/partyTime.js';

export function ActivitySelector({
  state,
  scheduleState,
  selectedKey,
  onSelectKey,
}) {
  if (!state) return null;
  const activeKey = state.activeQueueKey || 'freeplay';
  const queues = state.queues || { freeplay: [] };
  const nowClock = scheduleState?.nowClock || state.scheduleState?.nowClock;
  const karaokeSlots = sortSlotsByPartyTime(
    (state.schedule || []).filter((s) => s.enabled !== false && s.mode === 'karaoke')
  );

  // Build ordered pill items: Active queue ("ตอนนี้") ALWAYS leftmost,
  // followed ONLY by upcoming / non-passed karaoke slots in party-day chronological order.
  const items = [];
  if (activeKey === 'freeplay') {
    items.push({
      key: 'freeplay',
      label: `ตอนนี้ • เล่นอิสระ`,
      count: (queues.freeplay || []).length,
      isLive: true,
    });
  } else {
    const activeSlot = karaokeSlots.find((s) => s.id === activeKey);
    if (activeSlot) {
      items.push({
        key: activeSlot.id,
        label: `ตอนนี้ • ${activeSlot.title}`,
        count: (queues[activeSlot.id] || []).length,
        isLive: true,
      });
    }
  }

  for (const slot of karaokeSlots) {
    if (slot.id === activeKey) continue;
    if (isSlotPassedInPartyDay(slot, nowClock, activeKey)) continue;
    items.push({
      key: slot.id,
      label: `${slot.startTime} ${slot.title}`,
      count: (queues[slot.id] || []).length,
      isLive: false,
    });
  }

  if (items.length <= 1) return null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-mist)' }}>
        เลือกช่วงกิจกรรม (จองเพลงล่วงหน้าได้):
      </div>
      <div className="activity-strip" role="tablist" aria-label="เลือกคิวกิจกรรม">
        {items.map((item) => {
          const isSelected = selectedKey === item.key;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={isSelected}
              className={`activity-pill ${isSelected ? 'active' : ''}`}
              onClick={() => onSelectKey(item.key)}
            >
              <span>{item.label}</span>
              <span
                className="tabular"
                style={{
                  background: isSelected
                    ? 'rgba(246, 210, 126, 0.28)'
                    : 'rgba(255, 255, 255, 0.08)',
                  padding: '2px 8px',
                  borderRadius: 999,
                  fontSize: '0.75rem',
                }}
              >
                {item.count}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
