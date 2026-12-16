function parseDurationTextSeconds(str) {
  if (typeof str !== 'string' || !str.includes(':')) return 0;
  const parts = str.trim().split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

/**
 * Computes Party Wrapped statistics from played song history[].
 */
export function computePartyWrapped(history = []) {
  const list = Array.isArray(history) ? history : [];
  const singerCounts = new Map();
  const songMap = new Map();
  let totalSec = 0;

  for (const item of list) {
    if (!item) continue;
    const singer = (item.singerName || 'ไม่ระบุตัวตน').trim() || 'ไม่ระบุตัวตน';
    singerCounts.set(singer, (singerCounts.get(singer) || 0) + 1);

    if (item.videoId) {
      const existing = songMap.get(item.videoId);
      if (existing) {
        existing.count += 1;
      } else {
        songMap.set(item.videoId, {
          videoId: item.videoId,
          title: item.title || 'YouTube Video',
          thumbnail: item.thumbnail || '',
          count: 1,
        });
      }
    }

    const sec = parseDurationTextSeconds(item.durationText);
    totalSec += sec > 0 ? sec : 210; // ~3.5m fallback if duration missing
  }

  const topSingers = [...singerCounts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);

  const topSongs = [...songMap.values()].sort((a, b) => b.count - a.count);

  const participantNames = topSingers
    .map((s) => s.name)
    .filter((name) => name !== 'ไม่ระบุตัวตน' && name !== 'Auto-DJ');

  return {
    totalSongs: list.length,
    uniqueSingers: singerCounts.size,
    totalMinutes: Math.max(list.length > 0 ? 1 : 0, Math.round(totalSec / 60)),
    topSingers: topSingers.slice(0, 5),
    topSongs: topSongs.slice(0, 5),
    participantNames,
  };
}

/**
 * Resizes and compresses a mobile photo file into a lightweight JPEG data URL (<= 720px wide).
 */
export function resizePhotoToDataUrl(file, maxWidth = 720, quality = 0.78) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('อ่านไฟล์รูปไม่สำเร็จ'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('ไฟล์รูปภาพไม่ถูกต้อง'));
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('ไม่สามารถประมวลผลรูปได้'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const out = canvas.toDataURL('image/jpeg', quality);
        resolve(out);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}
