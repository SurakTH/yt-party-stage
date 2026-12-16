import { useEffect, useRef } from 'react';

const COLORS = ['#FDE6A6', '#F6D27E', '#F43F5E', '#FAF6EE', '#FBBF24'];

export function FireworksCanvas({ active = true, intense = false, contained = false, zIndex = 2 }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    if (!active) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let rafId = 0;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const onResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', onResize);

    const particles = [];

    function spawnBurst(x, y) {
      if (particles.length >= 220) return;
      const color = COLORS[Math.floor(Math.random() * COLORS.length)];
      const count = Math.min(intense ? 38 : 24, 220 - particles.length);
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.2;
        const speed = (intense ? 2.8 : 1.9) + Math.random() * 2.6;
        particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          alpha: 1,
          decay: 0.012 + Math.random() * 0.012,
          size: 1.5 + Math.random() * 2,
          color,
        });
      }
    }

    // Initial celebratory burst
    spawnBurst(width * 0.78, height * 0.28);

    let lastBurst = performance.now();
    const intervalMs = intense ? 650 : 2400;

    function tick(now) {
      ctx.clearRect(0, 0, width, height);

      if (now - lastBurst > intervalMs) {
        lastBurst = now;
        const bx = width * (0.15 + Math.random() * 0.7);
        const by = height * (0.14 + Math.random() * 0.42);
        spawnBurst(bx, by);
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.035; // gentle gravity
        p.vx *= 0.985;
        p.alpha -= p.decay;

        if (p.alpha <= 0) {
          particles.splice(i, 1);
          continue;
        }

        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      rafId = requestAnimationFrame(tick);
    }

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
    };
  }, [active, intense]);

  if (!active) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{
        position: contained ? 'absolute' : 'fixed',
        inset: 0,
        width: '100%',
        height: '100%',
        zIndex: contained ? 1 : zIndex,
        pointerEvents: 'none',
      }}
    />
  );
}
