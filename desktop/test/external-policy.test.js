import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyOpen } from '../src/external-policy.js';

const SERVER = 'https://10.0.0.5:3000';

test('sunucunun /uploads/ adresi asla sistem tarayıcısına gitmez: uygulama içinde indirilir', () => {
  assert.equal(classifyOpen(`${SERVER}/uploads/${'a'.repeat(32)}.pdf?name=Ödev.pdf`, SERVER), 'download');
  assert.equal(classifyOpen(`${SERVER}/uploads/avatars/x.png`, SERVER), 'download');
});

test('/uploads/ yolu başka bir ana makinede de dış tarayıcıya gitmez (sunucu adresi değişmiş olabilir)', () => {
  assert.equal(classifyOpen('https://10.0.0.9:3000/uploads/a.pdf', SERVER), 'deny');
  assert.equal(classifyOpen('https://10.0.0.9:3000/uploads/a.pdf', null), 'deny');
  assert.equal(classifyOpen('http://10.0.0.5:3000/UPLOADS/a.pdf', SERVER), 'deny');
});

test('sunucunun başka adresleri dış tarayıcıya gitmez (403 + sertifika uyarısı verirdi)', () => {
  assert.equal(classifyOpen(`${SERVER}/api/health`, SERVER), 'deny');
  assert.equal(classifyOpen(`${SERVER}/`, SERVER), 'deny');
});

test('gerçek dış bağlantı sistem tarayıcısına gider; http/https dışı hiçbir şey açılmaz', () => {
  assert.equal(classifyOpen('https://example.com/a', SERVER), 'external');
  assert.equal(classifyOpen('http://example.com/a', SERVER), 'external');
  for (const bad of ['file:///etc/passwd', 'javascript:alert(1)', 'ms-settings:x', 'ipchat://x', '', null, undefined, 5, 'bozuk adres']) {
    assert.equal(classifyOpen(bad, SERVER), 'deny', String(bad));
  }
});

test('sunucu adresi bozuk/boşsa dış bağlantı yine sınıflanır, istisna fırlamaz', () => {
  for (const s of [null, undefined, '', 'bozuk', 5]) {
    assert.doesNotThrow(() => classifyOpen('https://example.com/', s));
    assert.equal(classifyOpen('https://example.com/', s), 'external');
  }
});
