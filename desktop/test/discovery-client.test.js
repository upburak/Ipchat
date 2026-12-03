import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startDiscovery } from '../../server/src/discovery.js';
import { discoverServers } from '../src/discovery-client.js';

test('finds a server that answers on loopback', async () => {
  const d = await startDiscovery(3000, { udpPort: 0, name: 'sunucu-pc' });
  try {
    const found = await discoverServers({ udpPort: d.port, broadcastAddress: '127.0.0.1', timeoutMs: 500 });
    assert.deepEqual(found, [{ url: 'http://127.0.0.1:3000', name: 'sunucu-pc' }]); // tls alanı yok: eski, düz HTTP sunucu
  } finally {
    d.close();
  }
});

test('tls: true bildiren sunucunun adresi https:// olur; eski sunucununki http:// kalır', async () => {
  const modern = await startDiscovery(3000, { udpPort: 0, name: 'yeni', tls: true });
  const old = await startDiscovery(3001, { udpPort: 0, name: 'eski' });
  try {
    const a = await discoverServers({ udpPort: modern.port, broadcastAddress: '127.0.0.1', timeoutMs: 400 });
    assert.deepEqual(a, [{ url: 'https://127.0.0.1:3000', name: 'yeni' }]);
    const b = await discoverServers({ udpPort: old.port, broadcastAddress: '127.0.0.1', timeoutMs: 400 });
    assert.deepEqual(b, [{ url: 'http://127.0.0.1:3001', name: 'eski' }]);
  } finally {
    modern.close();
    old.close();
  }
});

test('tls alanı yalnızca true ise sayılır (dize, 1 ya da nesne eski sunucu sayılır)', async () => {
  const { addReply } = await import('../src/discovery-client.js');
  for (const tls of ['true', 1, {}, null, false]) {
    const found = new Map();
    addReply(found, Buffer.from(JSON.stringify({ app: 'ipchat', port: 3000, name: 'x', tls })), { address: '10.0.0.5' }, new Set());
    assert.deepEqual([...found.values()], [{ url: 'http://10.0.0.5:3000', name: 'x' }], JSON.stringify(tls));
  }
  const found = new Map();
  addReply(found, Buffer.from(JSON.stringify({ app: 'ipchat', port: 3000, name: 'x', tls: true })), { address: '10.0.0.5' }, new Set());
  assert.deepEqual([...found.values()], [{ url: 'https://10.0.0.5:3000', name: 'x' }]);
});

test('returns an empty list on timeout', async () => {
  const found = await discoverServers({ udpPort: 41999, broadcastAddress: '127.0.0.1', timeoutMs: 200 });
  assert.deepEqual(found, []);
});

test('deduplicates the same server answering twice', async () => {
  const a = await startDiscovery(3000, { udpPort: 0, name: 'a' });
  try {
    const found = await discoverServers({ udpPort: a.port, broadcastAddress: '127.0.0.1', timeoutMs: 400 });
    assert.equal(found.length, 1);
  } finally {
    a.close();
  }
});

test('finds a server running on the same computer even when broadcast is not looped back', async () => {
  const d = await startDiscovery(3000, { udpPort: 0, name: 'ayni-pc', tls: true });
  try {
    const found = await discoverServers({ udpPort: d.port, timeoutMs: 500 });
    assert.equal(found.length, 1);
    assert.equal(found[0].url, 'https://127.0.0.1:3000');
  } finally {
    d.close();
  }
});
