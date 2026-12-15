import { useState } from 'react';
import { Check, Copy, ExternalLink, ShieldCheck, Wifi } from 'lucide-react';
import { QrCodeBox } from './QrCodeBox.jsx';

export function SettingsPanel({
  state,
  showToast,
  updateSettings,
  verifyPin,
  showHostWindowLink = true,
}) {
  const [roomTitle, setRoomTitle] = useState(state?.settings?.roomTitle || '');
  const [customHost, setCustomHost] = useState(state?.settings?.customHost || '');
  const [newPin, setNewPin] = useState('');
  const [copied, setCopied] = useState(false);

  const joinUrl = state?.network?.activeUrl || window.location.origin;

  const copyLink = () => {
    navigator.clipboard?.writeText(joinUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Network & QR Mode */}
      <div className="surface-panel" style={{ padding: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, marginBottom: 8 }}>
          <Wifi size={17} color="var(--accent-gold)" />
          ลิงก์สำหรับมือถือเพื่อน (Local + Tailscale)
        </div>
        <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-muted)', margin: '0 0 12px' }}>
          ไม่เปิดพอร์ตออกอินเทอร์เน็ตสาธารณะ ปลอดภัย 100%
        </p>

        <div className="segmented" style={{ marginBottom: 12, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`segmented-btn ${
              state?.settings?.networkMode === 'lan' ? 'active-gold' : ''
            }`}
            onClick={() => updateSettings({ networkMode: 'lan' })}
          >
            Wi-Fi ในบ้าน
          </button>
          <button
            type="button"
            className={`segmented-btn ${
              state?.settings?.networkMode === 'tailscale' ? 'active-gold' : ''
            }`}
            disabled={!state?.network?.hasTailscale}
            onClick={() => updateSettings({ networkMode: 'tailscale' })}
          >
            Tailscale (4G/5G)
          </button>
          <button
            type="button"
            className={`segmented-btn ${
              state?.settings?.networkMode === 'custom' ? 'active-gold' : ''
            }`}
            onClick={() => updateSettings({ networkMode: 'custom' })}
          >
            กำหนดเอง
          </button>
        </div>

        {state?.settings?.networkMode === 'custom' && (
          <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
            <input
              className="field-input"
              placeholder="เช่น macbook.tail123.ts.net:3456"
              value={customHost}
              onChange={(e) => setCustomHost(e.target.value)}
            />
            <button
              type="button"
              className="btn-primary"
              onClick={() => updateSettings({ customHost, networkMode: 'custom' })}
            >
              บันทึก
            </button>
          </div>
        )}

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 10,
            padding: 12,
            background: 'var(--bg-stage)',
            borderRadius: 'var(--radius-md)',
          }}
        >
          <QrCodeBox value={joinUrl} size={150} />
          <div style={{ fontSize: 'var(--text-sm)', wordBreak: 'break-all', textAlign: 'center' }}>
            {joinUrl}
          </div>
          <button type="button" className="btn-secondary" onClick={copyLink}>
            {copied ? <Check size={15} /> : <Copy size={15} />}
            {copied ? 'คัดลอกแล้ว' : 'คัดลอกลิงก์'}
          </button>
        </div>
      </div>

      {/* Room & PIN */}
      <div className="surface-panel" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
          <ShieldCheck size={17} color="var(--accent-gold)" />
          ตั้งค่าห้อง &amp; รหัส PIN มือถือเพื่อน
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <input
            className="field-input"
            placeholder="ชื่อห้องปาร์ตี้"
            value={roomTitle}
            onChange={(e) => setRoomTitle(e.target.value)}
          />
          <button
            type="button"
            className="btn-secondary"
            onClick={async () => {
              await updateSettings({ roomTitle });
              showToast?.('บันทึกชื่อห้องแล้ว');
            }}
          >
            บันทึก
          </button>
        </div>

        <div className="divider-row" style={{ paddingTop: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div>
            <div style={{ fontWeight: 500 }}>ล็อกปุ่มคุมเพลงบนมือถือเพื่อน</div>
            <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-muted)' }}>
              เครื่อง Mac นี้ควบคุมได้ทันทีไม่ต้องใส่ PIN
            </div>
          </div>
          <button
            type="button"
            className={state?.settings?.pinEnabled ? 'btn-primary' : 'btn-secondary'}
            onClick={() => updateSettings({ pinEnabled: !state?.settings?.pinEnabled })}
          >
            {state?.settings?.pinEnabled ? 'เปิด PIN' : 'ปิด PIN'}
          </button>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <input
            type="password"
            inputMode="numeric"
            className="field-input"
            placeholder="เปลี่ยน PIN ใหม่ (4–8 หลัก)"
            value={newPin}
            onChange={(e) => setNewPin(e.target.value)}
          />
          <button
            type="button"
            className="btn-secondary"
            onClick={async () => {
              const res = await updateSettings({ newPin });
              if (res?.ok) {
                await verifyPin(newPin);
                setNewPin('');
                showToast?.('เปลี่ยน PIN แล้ว');
              }
            }}
          >
            เปลี่ยน
          </button>
        </div>

        {showHostWindowLink && (
          <a
            href="/host"
            target="_blank"
            rel="noreferrer"
            className="btn-secondary"
            style={{ width: '100%' }}
          >
            <ExternalLink size={15} />
            แยกหน้าต่างควบคุม (สำหรับต่อ 2 จอ HDMI)
          </a>
        )}
      </div>
    </div>
  );
}
