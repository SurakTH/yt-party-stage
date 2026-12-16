import { Camera } from 'lucide-react';

export function PartyPhotoOverlay({ photo }) {
  if (!photo?.dataUrl) return null;

  return (
    <div className="polaroid-tv-card" role="status">
      <img
        src={photo.dataUrl}
        alt={photo.caption || 'ภาพจากปาร์ตี้'}
        style={{
          width: '100%',
          aspectRatio: '4 / 3',
          objectFit: 'cover',
          borderRadius: 6,
          display: 'block',
          background: '#0b0f1d',
        }}
      />
      <div style={{ marginTop: 8, padding: '0 4px' }}>
        {photo.caption && (
          <div
            className="font-display"
            style={{
              fontWeight: 700,
              fontSize: '0.96rem',
              lineHeight: 1.25,
              color: '#0b0f1d',
              wordBreak: 'break-word',
              marginBottom: 4,
            }}
          >
            {photo.caption}
          </div>
        )}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 5,
            fontSize: '0.78rem',
            color: '#4b5563',
            fontWeight: 600,
          }}
        >
          <Camera size={13} />
          <span>โดย {photo.senderName || 'ไม่ระบุตัวตน'}</span>
        </div>
      </div>
    </div>
  );
}
