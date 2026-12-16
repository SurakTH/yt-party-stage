import { Award, Music2, Trophy, Users, X } from 'lucide-react';
import { FireworksCanvas } from './FireworksCanvas.jsx';
import { computePartyWrapped } from '../utils/partyStats.js';

export function TvWrappedOverlay({ open, history = [], roomTitle = '', onClose }) {
  if (!open) return null;

  const stats = computePartyWrapped(history);
  const medals = ['🥇', '🥈', '🥉'];

  return (
    <div className="event-countdown-overlay" role="dialog" aria-modal="true" aria-label="สรุปสถิติปาร์ตี้คืนนี้">
      <FireworksCanvas active={true} intense={true} contained={true} />
      <div
        className="surface-panel"
        style={{
          position: 'relative',
          zIndex: 5,
          width: 'min(780px, 92vw)',
          maxHeight: '90vh',
          overflowY: 'auto',
          padding: '28px 28px 24px',
          textAlign: 'left',
          border: '2px solid var(--champagne)',
          boxShadow: '0 28px 80px rgba(0,0,0,0.8)',
        }}
      >
        <button
          type="button"
          className="btn-icon"
          onClick={onClose}
          aria-label="ปิดสรุปปาร์ตี้"
          style={{ position: 'absolute', top: 16, right: 16, width: 38, height: 38 }}
        >
          <X size={18} />
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--champagne-bright)', marginBottom: 4 }}>
          <Trophy size={24} />
          <span className="font-display" style={{ fontWeight: 700, fontSize: '1.15rem' }}>
            สรุปสถิติปาร์ตี้คืนนี้ (Party Wrapped)
          </span>
        </div>
        <h2 className="font-display" style={{ margin: '0 0 18px', fontSize: '1.75rem', paddingRight: 44 }}>
          {roomTitle || 'Party Karaoke Stage'}
        </h2>

        {/* 3 Big Summary Cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12, marginBottom: 18 }}>
          <div style={{ padding: 14, borderRadius: 14, background: 'var(--accent-soft)', border: '1px solid var(--border-gold)', minWidth: 0 }}>
            <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-mist)', display: 'flex', alignItems: 'center', gap: 6 }}>
              <Music2 size={15} color="var(--champagne)" /> เพลงที่ร้องทั้งหมด
            </div>
            <div className="tabular font-display" style={{ fontSize: '2rem', fontWeight: 800, color: 'var(--champagne-bright)' }}>
              {stats.totalSongs} เพลง
            </div>
          </div>
          <div style={{ padding: 14, borderRadius: 14, background: 'rgba(255,255,255,0.05)', border: '1px solid var(--border-subtle)', minWidth: 0 }}>
            <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-mist)', display: 'flex', alignItems: 'center', gap: 6 }}>
              <Users size={15} color="var(--champagne)" /> นักร้องร่วมแจม
            </div>
            <div className="tabular font-display" style={{ fontSize: '2rem', fontWeight: 800 }}>
              {stats.uniqueSingers} คน
            </div>
          </div>
          <div style={{ padding: 14, borderRadius: 14, background: 'rgba(255,255,255,0.05)', border: '1px solid var(--border-subtle)', minWidth: 0 }}>
            <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-mist)', display: 'flex', alignItems: 'center', gap: 6 }}>
              <Award size={15} color="var(--champagne)" /> เวลาร้องรวม
            </div>
            <div className="tabular font-display" style={{ fontSize: '2rem', fontWeight: 800 }}>
              ~{stats.totalMinutes} นาที
            </div>
          </div>
        </div>

        {/* Leaderboards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14 }}>
          <div style={{ padding: 14, borderRadius: 14, background: 'var(--input-bg)', border: '1px solid var(--border-subtle)', minWidth: 0 }}>
            <div className="font-display" style={{ fontWeight: 700, marginBottom: 8, color: 'var(--champagne-bright)' }}>
              🎤 นักร้องตัวท็อปคืนนี้
            </div>
            {stats.topSingers.length === 0 ? (
              <p style={{ margin: 0, color: 'var(--text-mist)', fontSize: 'var(--text-sm)' }}>ยังไม่มีข้อมูล</p>
            ) : (
              stats.topSingers.slice(0, 3).map((s, idx) => (
                <div key={s.name} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '5px 0', fontSize: 'var(--text-sm)', minWidth: 0 }}>
                  <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>
                    {medals[idx] || '🎵'} {s.name}
                  </span>
                  <strong className="tabular" style={{ color: 'var(--champagne)', flexShrink: 0 }}>{s.count} เพลง</strong>
                </div>
              ))
            )}
          </div>

          <div style={{ padding: 14, borderRadius: 14, background: 'var(--input-bg)', border: '1px solid var(--border-subtle)', minWidth: 0 }}>
            <div className="font-display" style={{ fontWeight: 700, marginBottom: 8, color: 'var(--champagne-bright)' }}>
              🔥 เพลงฮิตประจำงาน
            </div>
            {stats.topSongs.length === 0 ? (
              <p style={{ margin: 0, color: 'var(--text-mist)', fontSize: 'var(--text-sm)' }}>ยังไม่มีข้อมูล</p>
            ) : (
              stats.topSongs.slice(0, 3).map((s, idx) => (
                <div key={s.videoId} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '5px 0', fontSize: 'var(--text-sm)', minWidth: 0 }}>
                  <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>
                    {medals[idx] || '🎵'} {s.title}
                  </span>
                  <strong className="tabular" style={{ color: 'var(--champagne)', flexShrink: 0 }}>{s.count}x</strong>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
