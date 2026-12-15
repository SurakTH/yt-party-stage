export function ActivitySelector({
  state,
  selectedKey,
  onSelectKey,
}) {
  if (!state) return null;
  const activeKey = state.activeQueueKey || 'freeplay';
  const queues = state.queues || { freeplay: [] };
  const karaokeSlots = (state.schedule || []).filter(
    (s) => s.enabled !== false && s.mode === 'karaoke'
  );

  // Build ordered pill items: Active queue first, then upcoming karaoke slots
  const items = [];
  if (activeKey === 'freeplay') {
    items.push({
      key: 'freeplay',
      label: `ตอนนี้ • เล่นอิสระ`,
      count: (queues.freeplay || []).length,
      isLive: true,
    });
  }

  for (const slot of karaokeSlots) {
    const isNow = slot.id === activeKey;
    items.push({
      key: slot.id,
      label: isNow ? `ตอนนี้ • ${slot.title}` : `${slot.startTime} ${slot.title}`,
      count: (queues[slot.id] || []).length,
      isLive: isNow,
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
