import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { createFolderAgent, newKey } from '../src/folder-agent.js';

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ipchat-agent-'));
after(() => fs.rmSync(base, { recursive: true, force: true }));

// Sahte soket: olayları kaydeder, sunucudan gelen istekleri tetikler.
function fakeSocket() {
  const s = new EventEmitter();
  s.emitted = [];
  s.emit = (ev, ...args) => {
    if (ev.startsWith('agent:')) s.emitted.push([ev, args[0]]);
    const ack = args.find((a) => typeof a === 'function');
    if (ack && ev === 'agent:hello') ack({ ok: true });
    return true;
  };
  s.request = (ev, payload) => new Promise((res) => EventEmitter.prototype.emit.call(s, ev, payload, res));
  s.disconnect = () => (s.closed = true);
  return s;
}

let dir, cfg, sock, agent, key;
const store = { load: () => cfg, save: (c) => (cfg = c) };
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(base, 'k-'));
  cfg = {};
  sock = fakeSocket();
  agent = createFolderAgent({ connect: () => sock, store, isDir: (p) => fs.statSync(p).isDirectory() });
  key = agent.addFolder(dir, 'Taramalar').key;
  agent.start({ url: 'https://x', token: 't' });
  EventEmitter.prototype.emit.call(sock, 'connect');
});

test('newKey 32 hex', () => assert.match(newKey(), /^[0-9a-f]{32}$/));

test('bağlanınca klasörleri agent:hello ile bildirir; ayar config\'e yazılır', () => {
  const hello = sock.emitted.find(([e]) => e === 'agent:hello');
  assert.deepEqual(hello[1].folders, [{ key, name: 'Taramalar' }]);
  assert.equal(cfg.sharedFolders[0].path, dir);
});

test('host:list ve host:read yalnızca sunulan klasörden yanıt verir; bilinmeyen anahtar hata', async () => {
  fs.writeFileSync(path.join(dir, 'a.txt'), 'merhaba');
  assert.deepEqual((await sock.request('host:list', { key })).files, [{ name: 'a.txt', size: 7 }]);
  const r = await sock.request('host:read', { key, name: 'a.txt', offset: 0, length: 100 });
  assert.equal(Buffer.from(r.data).toString(), 'merhaba');
  assert.ok((await sock.request('host:list', { key: 'f'.repeat(32) })).error);
  assert.ok((await sock.request('host:read', { key, name: '../x', offset: 0, length: 1 })).error);
});

test('yazma akışı: write, commit, delete; hata ack\'te error olarak döner', async () => {
  const id = 'e'.repeat(32);
  assert.equal((await sock.request('host:write', { key, tmpId: id, offset: 0, data: Buffer.from('xyz') })).ok, true);
  assert.deepEqual(await sock.request('host:commit', { key, tmpId: id, name: 'n.txt', overwrite: false }), { name: 'n.txt', size: 3 });
  assert.equal((await sock.request('host:delete', { key, name: 'n.txt' })).ok, true);
  assert.deepEqual(fs.readdirSync(dir), []);
  assert.ok((await sock.request('host:write', { key, tmpId: 'kotu', offset: 0, data: Buffer.from('x') })).error);
  assert.ok((await sock.request('host:delete', { key, name: 'yok.txt' })).error);
});

test('removeFolder: agent:unshare gönderir ve artık yanıt vermez; stop soketi kapatır', async () => {
  agent.removeFolder(key);
  assert.ok(sock.emitted.some(([e, p]) => e === 'agent:unshare' && p.key === key));
  assert.ok((await sock.request('host:list', { key })).error);
  agent.stop();
  assert.equal(sock.closed, true);
});

test('dosya olmayan yol klasör olarak eklenemez', () => {
  assert.throws(() => agent.addFolder(path.join(dir, 'yok'), 'x'));
});

test('durum: bağlanıyor → bağlı → hata nedeniyle görünür; stop boşta', () => {
  assert.equal(agent.status().state, 'connected'); // beforeEach connect tetikledi
  EventEmitter.prototype.emit.call(sock, 'connect_error', new Error('websocket error'));
  assert.deepEqual(agent.status(), { state: 'error', error: 'websocket error' });
  EventEmitter.prototype.emit.call(sock, 'disconnect');
  assert.equal(agent.status().state, 'connecting');
  agent.stop();
  assert.equal(agent.status().state, 'idle');
});
