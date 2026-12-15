import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

export function QrCodeBox({ value, size = 180 }) {
  const [dataUrl, setDataUrl] = useState('');

  useEffect(() => {
    if (!value) {
      setDataUrl('');
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(value, {
      width: size * 2,
      margin: 1,
      color: { dark: '#0B0B0F', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setDataUrl(url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [value, size]);

  if (!dataUrl) {
    return (
      <div
        className="qr-frame"
        style={{ width: size + 24, height: size + 24 }}
        aria-label="กำลังสร้าง QR Code"
      />
    );
  }

  return (
    <div className="qr-frame">
      <img
        src={dataUrl}
        alt="QR Code สำหรับสแกนเข้าคิวเพลง"
        width={size}
        height={size}
        style={{ display: 'block', borderRadius: 4 }}
      />
    </div>
  );
}
