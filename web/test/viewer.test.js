import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cycleFocus, downloadUrl, viewerLabel } from '../src/lib/viewer.js';

test('cycleFocus: Tab ileri/geri dongu, disaridan ilk/son', () => {
  assert.equal(cycleFocus(0, 2, false), 1);
  assert.equal(cycleFocus(1, 2, false), 0);
  assert.equal(cycleFocus(0, 2, true), 1);
  assert.equal(cycleFocus(1, 2, true), 0);
  assert.equal(cycleFocus(-1, 2, false), 0);
  assert.equal(cycleFocus(-1, 2, true), 1);
  assert.equal(cycleFocus(0, 1, false), 0);
  assert.equal(cycleFocus(5, 3, false), 0);
  for (const bad of [[0, 0, false], [0, -1, false], [NaN, 2, false], [0, NaN, true]]) {
    assert.equal(cycleFocus(...bad), -1, JSON.stringify(bad));
  }
});

test('downloadUrl: ?name= ile ozgun ad, ad yoksa duz adres', () => {
  assert.equal(downloadUrl('http://s:3000', '/uploads/abc.png', 'Sınıf foto.png'), 'http://s:3000/uploads/abc.png?name=S%C4%B1n%C4%B1f%20foto.png');
  assert.equal(downloadUrl('', '/uploads/abc.png', ''), '/uploads/abc.png');
  assert.equal(downloadUrl('', '/uploads/abc.png', null), '/uploads/abc.png');
  assert.equal(downloadUrl('', '/uploads/a.png', 'a&b=c?.png'), '/uploads/a.png?name=a%26b%3Dc%3F.png');
});

test('viewerLabel: dugme etiketi', () => {
  assert.equal(viewerLabel('foto.png'), 'Resmi büyüt: foto.png');
  assert.equal(viewerLabel(''), 'Resmi büyüt');
  assert.equal(viewerLabel(null), 'Resmi büyüt');
});

// Dosya indirmesi uygulamanın İÇİNDE olmalı: target="_blank" Electron'da sistem tarayıcısını açar,
// o da UA'sız olduğundan sunucudan 403 alır ve sertifikayı tanımaz.
import { downloadLinkProps } from '../src/lib/viewer.js';
import fs from 'node:fs';

test('downloadLinkProps: yeni sekme/pencere açmaz, download niteliği taşır', () => {
  const p = downloadLinkProps('https://10.0.0.5:3000/uploads/ab.pdf?name=x', 'Öğrenci Listesi.pdf');
  assert.equal(p.href, 'https://10.0.0.5:3000/uploads/ab.pdf?name=x');
  assert.equal(p.download, 'Öğrenci Listesi.pdf');
  assert.ok(!('target' in p));
  assert.ok(!('rel' in p));
});

test('downloadLinkProps: ad yoksa da download niteliği vardır (boş dize)', () => {
  for (const name of [undefined, null, '', 5]) assert.equal(downloadLinkProps('/uploads/a', name).download, '');
});

test('FileCard ve ImageViewer bağlantıları target="_blank" kullanmaz', () => {
  for (const f of ['FileCard.jsx', 'ImageViewer.jsx']) {
    const src = fs.readFileSync(new URL(`../src/components/${f}`, import.meta.url), 'utf8');
    assert.ok(!/target\s*=\s*["{']_blank/.test(src), `${f} target=_blank içeriyor`);
    assert.ok(/download/.test(src), `${f} download kullanmıyor`);
  }
});

test('sohbet küçük resimleri sürüklenemez', () => {
  const src = fs.readFileSync(new URL('../src/components/ChatWindow.jsx', import.meta.url), 'utf8');
  const thumbnail = src.match(/<img\b[^>]*className="message-image"[^>]*\/>/)?.[0];
  assert.ok(thumbnail, 'sohbet küçük resmi bulunamadı');
  assert.match(thumbnail, /\bdraggable=\{false\}/);
});
