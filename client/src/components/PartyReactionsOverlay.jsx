export function PartyReactionsOverlay({ reactions = [] }) {
  if (!reactions.length) return null;

  return (
    <div className="party-reactions-layer" aria-hidden="true">
      {reactions.map((item) => (
        <div
          key={item.id}
          className="party-reaction-bubble"
          style={{ right: `${item.offsetRight ?? 0}px` }}
        >
          <span style={{ fontSize: '1.65rem', lineHeight: 1 }}>{item.emoji}</span>
          {item.senderName && (
            <span
              style={{
                fontSize: '0.78rem',
                fontWeight: 600,
                color: 'var(--text-ivory)',
                maxWidth: 120,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {item.senderName}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
