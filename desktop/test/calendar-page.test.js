import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../src/calendar.html', import.meta.url), 'utf8');
const preload = fs.readFileSync(new URL('../src/calendar-preload.cjs', import.meta.url), 'utf8');
const service = fs.readFileSync(new URL('../src/reminders-service.js', import.meta.url), 'utf8');
const script = html.split('<script>').pop().split('</script>')[0]; // sayfa betiği sonuncu; baştaki erken tema betiği ayrı
const main = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');

test('takvim sayfası kullanıcı verisini yalnızca textContent ile yazar (innerHTML/insertAdjacentHTML/eval yok)', () => {
  for (const bad of ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'eval(', 'new Function']) {
    assert.ok(!script.includes(bad), `${bad} kullanılmamalı`);
  }
  assert.ok(script.includes('textContent'));
});

test('sayfada satır içi olay niteliği yok ve içerik güvenlik ilkesi ağı kapatır', () => {
  assert.doesNotMatch(html, /\son[a-z]+\s*=\s*["']/i);
  assert.match(html, /Content-Security-Policy[^>]*default-src 'none'/);
  assert.doesNotMatch(html, /connect-src|http:\/\/|https:\/\//);
});

test('sayfa yalnızca köprüdeki işlemleri çağırır', () => {
  const used = new Set([...script.matchAll(/window\.calendar\.(\w+)/g)].map((m) => m[1]));
  const exposed = new Set([...preload.matchAll(/^\s{2}(\w+): /gm)].map((m) => m[1]));
  for (const name of used) assert.ok(exposed.has(name), `${name} köprüde yok`);
  assert.ok(used.size >= 8);
});

test('köprü ham ipcRenderer ya da dosya/kabuk işlemi sızdırmaz', () => {
  const exposeBlock = preload.split('exposeInMainWorld')[1];
  assert.doesNotMatch(exposeBlock, /ipcRenderer\s*[,}]/);
  assert.doesNotMatch(preload, /require\('(fs|child_process|shell)'\)/);
});

test('köprüdeki her kanal servisde gönderen denetimli işleyiciye sahip', () => {
  const channels = [...preload.matchAll(/'(cal:[a-z]+)'/g)].map((m) => m[1]);
  for (const ch of new Set(channels)) {
    if (['cal:command', 'cal:changed', 'cal:notice'].includes(ch)) continue; // ana süreçten sayfaya
    assert.ok(service.includes(`'${ch}'`), `${ch} için işleyici yok`);
  }
  assert.ok((service.match(/guard\(event\)/g) || []).length >= 7, 'her işleyici gönderen denetimi yapmalı');
});

test('sayfa en az 280 px genişlikte yatay taşmaz diye ızgara sütunları minmax(0,1fr)', () => {
  assert.match(html, /repeat\(7, minmax\(0, 1fr\)\)/);
});

test('yapıldı işareti onay ister ve durum etiketleri Türkçe yazılır', () => {
  for (const text of ['Yapıldı olarak işaretlensin mi?', 'Evet, yapıldı', 'Vazgeç', 'Yapıldı', 'Yapılmadı', 'Bekliyor']) {
    assert.ok(script.includes(text), `${text} metni yok`);
  }
  // kutu tıklanınca (işaretsizken) varsayılan engellenir; setDone(true) yalnızca onay düğmesinden gelir
  assert.equal((script.match(/setDone\([^)]*true\)/g) || []).length, 1);
});

test('takvim sohbet temasını izler: ?theme= ile açılır, tema değişince canlı güncellenir', () => {
  assert.match(service, /query:\s*\{\s*theme:\s*getTheme\(\)/); // açılışta seçili tema
  assert.match(service, /'cal:theme'/); // canlı güncelleme olayı
  assert.match(preload, /onTheme:\s*\(cb\)\s*=>\s*on\('cal:theme'/);
  assert.match(script, /window\.calendar\.onTheme\(/);
  assert.match(script, /window\.ipchatApplyTheme\(/);
  assert.match(main, /getTheme:\s*\(\)\s*=>\s*themeChoice\(\)/);
  assert.match(main, /reminders\?\.setTheme\(/); // theme:set ve nativeTheme 'updated' yolu
  assert.ok((main.match(/reminders\?\.setTheme\(/g) || []).length >= 2);
});
