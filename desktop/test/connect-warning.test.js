import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Ağsız / sunucusuz açılışta gösterilen uyarı (kullanıcı isteği 3 Aralık 2026): bilmeyen kullanıcı
// "Bu bilgisayar sunucu olsun"a basıp yanlış iş yapmasın. connect.html Electron'a bağlı olduğu için
// yalnızca metin ve bağlantı denetlenir (gerçek pencerede denenmedi).
const html = readFileSync(fileURLToPath(new URL('../src/connect.html', import.meta.url)), 'utf8');

function manualBlock() {
  const start = html.indexOf('<div id="manual">');
  assert.ok(start !== -1, '#manual bölümü yok');
  const end = html.indexOf('<div id="found"', start);
  assert.ok(end !== -1);
  return html.slice(start, end);
}

test('sunucu bulunamadığında görünen bölümde uyarı notu var', () => {
  const block = manualBlock();
  assert.match(block, /id="no-server-warning"/);
  assert.match(block, /role="note"/);
});

test('uyarı ağa bağlanmayı söyler ve "sunucu olsun" düğmesine basmamayı öğütler', () => {
  const m = manualBlock().match(/<p id="no-server-warning"[^>]*>([\s\S]*?)<\/p>/);
  assert.ok(m, 'uyarı paragrafı bulunamadı');
  const text = m[1].replace(/<[^>]+>/g, '');
  assert.match(text, /ağ/i);
  assert.match(text, /Wi-?Fi|kablo/i);
  assert.match(text, /Bu bilgisayar sunucu olsun/);
  assert.match(text, /basma/i);
});

test('uyarı yalnızca belirteç renkleri kullanır (sabit renk yok)', () => {
  assert.match(html, /\.warn\s*\{[^}]*var\(--chip-wait-fg\)/);
  const rule = html.match(/\.warn\s*\{[^}]*\}/)[0];
  assert.doesNotMatch(rule, /#[0-9a-fA-F]{3,8}\b|rgb\(/);
});

test('keşif listesi ve "başka adres yaz" görünümünde uyarı gizlenir', () => {
  const hides = html.match(/getElementById\('no-server-warning'\)\.hidden = true/g) || [];
  assert.ok(hides.length >= 2, 'uyarı en az iki görünümde gizlenmeli (liste, başka adres)');
});
