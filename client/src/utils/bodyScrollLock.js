import { useEffect } from 'react';

let activeLocks = 0;
let detachViewportListeners = null;

function clearViewportVars() {
  if (typeof document === 'undefined') return;
  document.documentElement.style.removeProperty('--vv-top');
  document.documentElement.style.removeProperty('--vv-height');
  document.body.classList.remove('keyboard-open');
}

function syncVisualViewport() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const vv = window.visualViewport;
  if (!vv) {
    clearViewportVars();
    return;
  }

  // Only engage when a mobile virtual keyboard is genuinely open (not during pinch-zoom or desktop)
  const scale = typeof vv.scale === 'number' ? vv.scale : 1;
  const keyboardDelta = window.innerHeight - vv.height;
  if (scale <= 1.02 && keyboardDelta > 80) {
    const topPx = Math.max(0, Math.round(vv.offsetTop || 0));
    const heightPx = Math.max(200, Math.round(vv.height));
    document.documentElement.style.setProperty('--vv-top', `${topPx}px`);
    document.documentElement.style.setProperty('--vv-height', `${heightPx}px`);
    document.body.classList.add('keyboard-open');
  } else {
    clearViewportVars();
  }
}

function attachViewportListeners() {
  if (typeof window === 'undefined' || !window.visualViewport || detachViewportListeners) {
    return;
  }
  const vv = window.visualViewport;
  const onUpdate = () => syncVisualViewport();
  vv.addEventListener('resize', onUpdate);
  vv.addEventListener('scroll', onUpdate);
  window.addEventListener('resize', onUpdate);
  syncVisualViewport();

  detachViewportListeners = () => {
    vv.removeEventListener('resize', onUpdate);
    vv.removeEventListener('scroll', onUpdate);
    window.removeEventListener('resize', onUpdate);
    detachViewportListeners = null;
    clearViewportVars();
  };
}

function acquireScrollLock() {
  activeLocks += 1;
  if (typeof document !== 'undefined' && activeLocks === 1) {
    document.body.classList.add('modal-open');
    attachViewportListeners();
  }
}

function releaseScrollLock() {
  activeLocks = Math.max(0, activeLocks - 1);
  if (typeof document !== 'undefined' && activeLocks === 0) {
    document.body.classList.remove('modal-open');
    detachViewportListeners?.();
  }
}

export function useBodyScrollLock(active) {
  useEffect(() => {
    if (!active) return undefined;
    acquireScrollLock();
    return () => {
      releaseScrollLock();
    };
  }, [active]);
}
