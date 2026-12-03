import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeServerUrl } from '../src/normalize-url.js';

test('çıplak adrese https şeması ve varsayılan port eklenir', () => {
  assert.equal(normalizeServerUrl('192.168.1.10'), 'https://192.168.1.10:3000');
});

test('boşluklar kırpılır, açık port korunur ve https eklenir', () => {
  assert.equal(normalizeServerUrl(' host:8080 '), 'https://host:8080');
});

test('açık https adresi korunur', () => {
  assert.equal(normalizeServerUrl('https://a.b'), 'https://a.b');
  assert.equal(normalizeServerUrl('https://a.b:3000/yol?x=1'), 'https://a.b:3000');
});

test('http:// ile başlayan adres açıklayıcı bir iletiyle reddedilir', () => {
  for (const bad of ['http://192.168.1.10:3000', 'HTTP://host', 'http://a.b']) {
    assert.throws(() => normalizeServerUrl(bad), /https:\/\/ ile/, `girdi: ${bad}`);
  }
});

test('boş girdi ve http(s) dışı şemalar geçersizdir', () => {
  for (const bad of ['', '   ', 'javascript:alert(1)', 'ftp://x', 'a b']) {
    assert.throws(() => normalizeServerUrl(bad), /Geçersiz sunucu adresi/, `girdi: ${JSON.stringify(bad)}`);
  }
});
