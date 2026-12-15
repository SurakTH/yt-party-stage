import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildJoinUrls,
  detectNetworkAddresses,
  isPrivateLanIp,
  isTailscaleIp,
} from '../server/network.js';

test('isTailscaleIp & isPrivateLanIp classify IPv4 ranges accurately', () => {
  assert.equal(isTailscaleIp('100.64.0.1'), true);
  assert.equal(isTailscaleIp('100.101.55.9'), true);
  assert.equal(isTailscaleIp('100.127.255.254'), true);
  assert.equal(isTailscaleIp('100.128.0.1'), false);
  assert.equal(isTailscaleIp('192.168.1.25'), false);

  assert.equal(isPrivateLanIp('192.168.1.25'), true);
  assert.equal(isPrivateLanIp('10.0.0.5'), true);
  assert.equal(isPrivateLanIp('172.16.0.1'), true);
  assert.equal(isPrivateLanIp('172.32.0.1'), false);
  assert.equal(isPrivateLanIp('100.80.1.2'), false);
});

test('detectNetworkAddresses separates LAN and Tailscale interfaces', () => {
  const mockIfaces = {
    lo0: [{ family: 'IPv4', address: '127.0.0.1', internal: true }],
    en0: [{ family: 'IPv4', address: '192.168.1.88', internal: false }],
    utun4: [{ family: 'IPv4', address: '100.92.14.7', internal: false }],
  };

  const net = detectNetworkAddresses(mockIfaces);
  assert.equal(net.lanIp, '192.168.1.88');
  assert.equal(net.tailscaleIp, '100.92.14.7');

  const lanUrls = buildJoinUrls(3456, { networkMode: 'lan' }, net);
  assert.equal(lanUrls.activeMode, 'lan');
  assert.equal(lanUrls.activeUrl, 'http://192.168.1.88:3456');

  const tsUrls = buildJoinUrls(3456, { networkMode: 'tailscale' }, net);
  assert.equal(tsUrls.activeMode, 'tailscale');
  assert.equal(tsUrls.activeUrl, 'http://100.92.14.7:3456');

  const customUrls = buildJoinUrls(
    3456,
    { networkMode: 'custom', customHost: 'macbook.tail123.ts.net' },
    net
  );
  assert.equal(customUrls.activeMode, 'custom');
  assert.equal(customUrls.activeUrl, 'http://macbook.tail123.ts.net:3456');
});
