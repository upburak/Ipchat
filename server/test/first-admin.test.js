import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

process.env.IPCHAT_DB_PATH = ':memory:';
const { db } = await import('../src/db.js');
const auth = await import('../src/auth.js');
const { isLocalAddress } = await import('../src/local-request.js');

beforeEach(() => db.exec('DELETE FROM sessions; DELETE FROM devices; DELETE FROM users;'));

test('sunucu bilgisayarından açılan ilk hesap yönetici olur', () => {
  const r = auth.register('ilk', 'sifre123', { local: true });
  assert.equal(r.status, 'active');
  assert.equal(r.isAdmin, true);
  assert.ok(r.token);
});

test('başka bilgisayardan açılan ilk hesap yönetici OLMAZ, onay bekler', () => {
  const r = auth.register('uzak', 'sifre123', { local: false });
  assert.equal(r.status, 'pending');
  assert.equal(r.token, undefined);
  assert.equal(db.prepare("SELECT is_admin FROM users WHERE username = 'uzak'").get().is_admin, 0);
});

test('uzaktan kayıt sunucudaki ilk yönetici hesabını engellemez', () => {
  auth.register('uzak', 'sifre123', { local: false });
  const r = auth.register('sunucu', 'sifre123', { local: true });
  assert.equal(r.status, 'active');
  assert.equal(r.isAdmin, true);
});

test('yönetici varken sunucu bilgisayarından açılan hesap da onay bekler', () => {
  auth.register('ilk', 'sifre123', { local: true });
  const r = auth.register('ikinci', 'sifre123', { local: true });
  assert.equal(r.status, 'pending');
  assert.equal(db.prepare("SELECT is_admin FROM users WHERE username = 'ikinci'").get().is_admin, 0);
});

test('isLocalAddress: döngü-geri ve bu bilgisayarın kendi adresleri yerel, diğerleri değil', () => {
  const ifaces = { eth0: [{ address: '192.168.1.10' }, { address: 'fe80::1' }], lo: [{ address: '127.0.0.1' }] };
  for (const ip of ['127.0.0.1', '::1', '::ffff:127.0.0.1', '192.168.1.10', '::ffff:192.168.1.10']) assert.equal(isLocalAddress(ip, ifaces), true, ip);
  for (const ip of ['192.168.1.50', '10.0.0.5', '', undefined, null]) assert.equal(isLocalAddress(ip, ifaces), false, String(ip));
});
