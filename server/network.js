import os from 'node:os';

/**
 * Checks if an IPv4 address belongs to Tailscale's CGNAT range (100.64.0.0/10).
 */
export function isTailscaleIp(ip) {
  if (typeof ip !== 'string') return false;
  const parts = ip.split('.');
  if (parts.length !== 4) return false;
  const first = Number(parts[0]);
  const second = Number(parts[1]);
  const third = Number(parts[2]);
  const fourth = Number(parts[3]);
  if (
    !Number.isInteger(first) ||
    !Number.isInteger(second) ||
    !Number.isInteger(third) ||
    !Number.isInteger(fourth) ||
    third < 0 ||
    third > 255 ||
    fourth < 0 ||
    fourth > 255
  ) {
    return false;
  }
  return first === 100 && second >= 64 && second <= 127;
}

/**
 * Checks if an IPv4 address is a standard private LAN address (RFC 1918).
 */
export function isPrivateLanIp(ip) {
  if (typeof ip !== 'string') return false;
  const parts = ip.split('.');
  if (parts.length !== 4) return false;
  const a = Number(parts[0]);
  const b = Number(parts[1]);
  const c = Number(parts[2]);
  const d = Number(parts[3]);
  if ([a, b, c, d].some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }
  if (a === 192 && b === 168) return true;
  if (a === 10) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  return false;
}

/**
 * Detects private LAN and Tailscale IPv4 addresses from OS network interfaces.
 */
export function detectNetworkAddresses(interfacesObj = os.networkInterfaces()) {
  const lanCandidates = [];
  const tailscaleCandidates = [];

  for (const [ifaceName, addrs] of Object.entries(interfacesObj || {})) {
    if (!Array.isArray(addrs)) continue;
    for (const entry of addrs) {
      if (!entry || entry.internal) continue;
      const isV4 = entry.family === 'IPv4' || entry.family === 4;
      if (!isV4 || !entry.address) continue;

      if (isTailscaleIp(entry.address)) {
        tailscaleCandidates.push({ iface: ifaceName, address: entry.address });
      } else if (isPrivateLanIp(entry.address)) {
        lanCandidates.push({ iface: ifaceName, address: entry.address });
      }
    }
  }

  // Prefer common Wi-Fi/Ethernet interface names first (en0, wlan0, eth0, Wi-Fi)
  const priorityScore = (name) => {
    const lower = String(name).toLowerCase();
    if (lower === 'en0' || lower.startsWith('wlan') || lower.includes('wi-fi')) return 0;
    if (lower.startsWith('en') || lower.startsWith('eth')) return 1;
    return 2;
  };
  lanCandidates.sort((a, b) => priorityScore(a.iface) - priorityScore(b.iface));

  return {
    lanIp: lanCandidates[0]?.address || '127.0.0.1',
    lanCandidates,
    tailscaleIp: tailscaleCandidates[0]?.address || null,
    tailscaleCandidates,
  };
}

/**
 * Builds local and Tailscale join URLs for QR codes without exposing any public tunnel.
 */
export function buildJoinUrls(port, settings = {}, netInfo = detectNetworkAddresses()) {
  const lanUrl = `http://${netInfo.lanIp}:${port}`;
  const tailscaleUrl = netInfo.tailscaleIp ? `http://${netInfo.tailscaleIp}:${port}` : null;

  let customUrl = '';
  if (typeof settings.customHost === 'string' && settings.customHost.trim()) {
    const raw = settings.customHost.trim().replace(/\/+$/, '');
    if (/^https?:\/\/[a-zA-Z0-9.-]+(:\d+)?$/.test(raw)) {
      customUrl = raw;
    } else if (/^[a-zA-Z0-9.-]+(:\d+)?$/.test(raw)) {
      const hasPort = /:\d+$/.test(raw);
      customUrl = hasPort ? `http://${raw}` : `http://${raw}:${port}`;
    }
  }

  let activeMode = settings.networkMode || 'lan';
  let activeUrl = lanUrl;

  if (activeMode === 'tailscale') {
    if (tailscaleUrl) {
      activeUrl = tailscaleUrl;
    } else {
      activeMode = 'lan';
      activeUrl = lanUrl;
    }
  } else if (activeMode === 'custom') {
    if (customUrl) {
      activeUrl = customUrl;
    } else {
      activeMode = 'lan';
      activeUrl = lanUrl;
    }
  } else {
    activeMode = 'lan';
  }

  return {
    lanIp: netInfo.lanIp,
    tailscaleIp: netInfo.tailscaleIp,
    hasTailscale: Boolean(netInfo.tailscaleIp),
    lanUrl,
    tailscaleUrl,
    customUrl,
    activeMode,
    activeUrl,
  };
}
