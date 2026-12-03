import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  THEME_CHOICES,
  normalizeTheme,
  themeFromConfig,
  withTheme,
  themeSourceFor,
  resolveDesktopTheme,
  isThemeSender,
  CUSTOM_TOKEN_NAMES,
  COLOR_KEYS,
  CUSTOM_BASES,
  sanitizeCustomConfig,
  customFromConfig,
  withCustom,
  pageThemeFor,
} from '../src/theme.js';
import * as webCustom from '../../web/src/lib/theme-custom.js';

test('masaustu secenekleri web ile ayni (koyu, acik, dort cam tema, ozel, otomatik)', async () => {
  assert.deepEqual(THEME_CHOICES, ['koyu', 'acik', 'cam-okyanus', 'cam-gece', 'cam-buz', 'cam-lavanta', 'ozel', 'otomatik']);
  const web = await import('../../web/src/lib/theme.js');
  assert.deepEqual(THEME_CHOICES, web.THEME_CHOICES);
});

test('normalizeTheme / themeFromConfig: gecersiz ya da eksik deger koyu', () => {
  for (const c of THEME_CHOICES) assert.equal(normalizeTheme(c), c);
  for (const bad of [undefined, null, '', 'dark', 'Acik', 3, {}, 'constructor']) assert.equal(normalizeTheme(bad), 'koyu');
  assert.equal(themeFromConfig({}), 'koyu');
  assert.equal(themeFromConfig({ theme: 'acik' }), 'acik');
  assert.equal(themeFromConfig({ theme: 'mor' }), 'koyu');
  assert.equal(themeFromConfig({ theme: 'cam-buz' }), 'cam-buz');
  assert.equal(themeFromConfig({ theme: 'cam-mor' }), 'koyu');
  assert.equal(themeFromConfig(null), 'koyu');
  assert.equal(themeFromConfig(undefined), 'koyu');
});

test('withTheme: yalnizca gecerli secimi yazar, diger ayarlari korur', () => {
  const config = { serverIdentity: { fingerprint: 'ab' }, welcomeAccepted: { version: 1 } };
  assert.deepEqual(withTheme(config, 'acik'), { ...config, theme: 'acik' });
  assert.deepEqual(config, { serverIdentity: { fingerprint: 'ab' }, welcomeAccepted: { version: 1 } }, 'girdi degismemeli');
  assert.deepEqual(withTheme(config, 'cam-gece'), { ...config, theme: 'cam-gece' });
  assert.equal(withTheme(config, 'mor'), null);
  assert.equal(withTheme(config, undefined), null);
});

test('themeSourceFor: Electron nativeTheme.themeSource degeri', () => {
  assert.equal(themeSourceFor('koyu'), 'dark');
  assert.equal(themeSourceFor('acik'), 'light');
  assert.equal(themeSourceFor('otomatik'), 'system');
  assert.equal(themeSourceFor('cam-okyanus'), 'dark');
  assert.equal(themeSourceFor('cam-gece'), 'dark');
  assert.equal(themeSourceFor('cam-buz'), 'light');
  assert.equal(themeSourceFor('cam-lavanta'), 'light');
  assert.equal(themeSourceFor('bozuk'), 'dark');
});

test('resolveDesktopTheme: Otomatik isletim sisteminin koyu ayarini izler', () => {
  assert.equal(resolveDesktopTheme('koyu', false), 'koyu');
  assert.equal(resolveDesktopTheme('acik', true), 'acik');
  assert.equal(resolveDesktopTheme('otomatik', true), 'koyu');
  assert.equal(resolveDesktopTheme('otomatik', false), 'acik');
  assert.equal(resolveDesktopTheme('x', false), 'koyu');
  for (const cam of ['cam-okyanus', 'cam-gece', 'cam-buz', 'cam-lavanta']) {
    assert.equal(resolveDesktopTheme(cam, true), cam);
    assert.equal(resolveDesktopTheme(cam, false), cam);
  }
});

test('isThemeSender: yalnizca bagli sunucunun sayfasi ve uygulamanin kendi sayfalari', () => {
  const pages = ['file:///app/src/connect.html', 'file:///app/src/welcome.html'];
  const server = 'http://192.168.1.10:3000';
  assert.equal(isThemeSender('http://192.168.1.10:3000/', server, pages), true);
  assert.equal(isThemeSender('http://192.168.1.10:3000/index.html#x', server, pages), true);
  assert.equal(isThemeSender('file:///app/src/connect.html?mode=manual', null, pages), true);
  assert.equal(isThemeSender('file:///app/src/welcome.html', null, pages), true);
  assert.equal(isThemeSender('http://192.168.1.11:3000/', server, pages), false);
  assert.equal(isThemeSender('http://192.168.1.10:3000/', null, pages), false);
  assert.equal(isThemeSender('file:///baska.html', server, pages), false);
  assert.equal(isThemeSender(undefined, server, pages), false);
  assert.equal(isThemeSender('https://evil.example/', server, pages), false);
});

test('main.js: tema koprusu gondericiyi denetler, secimi config.json\'a yazar ve nativeTheme\'i secimden alir', () => {
  const main = readFileSync(fileURLToPath(new URL('../src/main.js', import.meta.url)), 'utf8');
  assert.doesNotMatch(main, /nativeTheme\.themeSource\s*=\s*'dark'/, 'themeSource sabit dark kalmamali');
  assert.match(main, /nativeTheme\.themeSource\s*=\s*themeSourceFor\(/);
  for (const channel of ['theme:get', 'theme:set']) {
    const at = main.indexOf(`ipcMain.handle('${channel}'`);
    assert.ok(at !== -1, `${channel} isleyicisi yok`);
    assert.match(main.slice(at, at + 300), /isThemeSender\(event\.senderFrame\?\.url/, `${channel} gondericiyi denetlemiyor`);
  }
  const preload = readFileSync(fileURLToPath(new URL('../src/preload.cjs', import.meta.url)), 'utf8');
  assert.match(preload, /getTheme:\s*\(\)\s*=>\s*ipcRenderer\.invoke\('theme:get'\)/);
  assert.match(preload, /setTheme:\s*\(choice\)\s*=>\s*ipcRenderer\.invoke\('theme:set',\s*choice\)/);
});


// ---- Ozel tema (tasarim 2026-12-03-tema-ozellestirme-design.md)
const goodCustom = webCustom.makeCustom('acik', { ...webCustom.defaultColors('acik'), accent: '#7a2fa0' });

test('ozel tema sabitleri web ile birebir ayni (belirtec adlari, alti renk, tabanlar)', () => {
  assert.deepEqual(CUSTOM_TOKEN_NAMES, webCustom.CUSTOM_TOKEN_NAMES);
  assert.deepEqual(COLOR_KEYS, webCustom.COLOR_KEYS);
  assert.deepEqual(CUSTOM_BASES, webCustom.CUSTOM_BASES);
});

test('sanitizeCustomConfig: web sanitizeCustom ile ayni karari verir (gecerli, bozuk, tehlikeli, fazla anahtar)', () => {
  const inputs = [
    goodCustom,
    JSON.stringify(goodCustom),
    { ...goodCustom, evil: 1, colors: { ...goodCustom.colors, extra: '#000000' }, tokens: { ...goodCustom.tokens, extra: '#000000' } },
    null, undefined, 5, 'x', '{', [], {},
    { ...goodCustom, base: 'mor' },
    { ...goodCustom, colors: { ...goodCustom.colors, bg: '#12' } },
    { ...goodCustom, colors: { ...goodCustom.colors, bg: 'javascript:alert(1)' } },
    { ...goodCustom, colors: { ...goodCustom.colors, text: 'a'.repeat(5000) } },
    { ...goodCustom, tokens: { ...goodCustom.tokens, bg: 'url(http://evil)' } },
    { ...goodCustom, tokens: { ...goodCustom.tokens, border: undefined } },
    { ...goodCustom, colors: { ...goodCustom.colors, bg: goodCustom.colors.bg.toUpperCase() } },
    'a'.repeat(100000),
    JSON.parse('{"__proto__": {"x": 1}, "base": "koyu"}'),
  ];
  for (const input of inputs) {
    assert.deepEqual(sanitizeCustomConfig(input), webCustom.sanitizeCustom(input), JSON.stringify(input)?.slice(0, 80));
  }
});

test('customFromConfig / withCustom: yalniz gecerli kayit, diger ayarlar korunur, girdi degismez', () => {
  const config = { theme: 'ozel', serverIdentity: { fingerprint: 'ab' } };
  assert.equal(customFromConfig(config), null);
  assert.equal(customFromConfig(null), null);
  assert.equal(customFromConfig({ themeCustom: { ...goodCustom, base: 'mor' } }), null);
  const next = withCustom(config, goodCustom);
  assert.deepEqual(next, { ...config, themeCustom: goodCustom });
  assert.deepEqual(config, { theme: 'ozel', serverIdentity: { fingerprint: 'ab' } });
  assert.deepEqual(customFromConfig(next), goodCustom);
  assert.equal(withCustom(config, { ...goodCustom, base: 'mor' }), null);
  assert.equal(withCustom(config, null), null);
  assert.equal(withCustom(config, 'x'), null);
  // fazladan anahtar temizlenerek yazilir
  assert.deepEqual(withCustom({}, { ...goodCustom, evil: 1 }).themeCustom, goodCustom);
});

test('themeSourceFor(ozel, custom): tabana gore; kayit yoksa koyu', () => {
  assert.equal(themeSourceFor('ozel', goodCustom), 'light');
  assert.equal(themeSourceFor('ozel', webCustom.makeCustom('koyu', webCustom.defaultColors('koyu'))), 'dark');
  assert.equal(themeSourceFor('ozel', null), 'dark');
  assert.equal(themeSourceFor('ozel'), 'dark');
  assert.equal(themeSourceFor('acik', goodCustom), 'light', 'ozel disindaki secim kayittan etkilenmez');
});

test('resolveDesktopTheme: ozel oldugu gibi kalir (Otomatik ozeli secmez)', () => {
  assert.equal(resolveDesktopTheme('ozel', true), 'ozel');
  assert.equal(resolveDesktopTheme('ozel', false), 'ozel');
});

test('pageThemeFor: masaustu sayfalarina (?theme=) ozel tema yerine TABAN gider; digerleri oldugu gibi', () => {
  assert.equal(pageThemeFor('ozel', goodCustom), 'acik');
  assert.equal(pageThemeFor('ozel', webCustom.makeCustom('koyu', webCustom.defaultColors('koyu'))), 'koyu');
  assert.equal(pageThemeFor('ozel', null), 'koyu');
  assert.equal(pageThemeFor('cam-buz', goodCustom), 'cam-buz');
  assert.equal(pageThemeFor('otomatik', goodCustom), 'otomatik');
  assert.equal(pageThemeFor('bozuk', goodCustom), 'koyu');
});

test('main.js ve preload: ozel tema IPC kanallari gondericiyi denetler; esz zamanli kopru yalniz yetkili sayfaya', () => {
  const main = readFileSync(fileURLToPath(new URL('../src/main.js', import.meta.url)), 'utf8');
  for (const [kind, channel] of [['handle', 'theme:getCustom'], ['handle', 'theme:setCustom'], ['on', 'theme:getSync']]) {
    const at = main.indexOf(`ipcMain.${kind}('${channel}'`);
    assert.ok(at !== -1, `${channel} isleyicisi yok`);
    assert.match(main.slice(at, at + 350), /isThemeSender\(event\.senderFrame\?\.url/, `${channel} gondericiyi denetlemiyor`);
  }
  // yazma yalnizca bagli sunucunun sayfasindan (ownPageUrls bos)
  const setAt = main.indexOf("ipcMain.handle('theme:setCustom'");
  assert.match(main.slice(setAt, setAt + 350), /isThemeSender\(event\.senderFrame\?\.url, serverUrl, \[\]\)/);
  assert.match(main, /event\.returnValue/);
  assert.match(main, /themeSourceFor\(themeChoice\(\), themeCustom\(\)\)/);
  assert.match(main, /backgroundFor\(resolvedTheme\(\), themeCustom\(\)\)/);
  assert.match(main, /windowOptions\(resolvedTheme\(\), themeCustom\(\)\)/);
  assert.match(main, /theme: pageThemeFor\(themeChoice\(\), themeCustom\(\)\)/);
  const preload = readFileSync(fileURLToPath(new URL('../src/preload.cjs', import.meta.url)), 'utf8');
  assert.match(preload, /getCustomTheme:\s*\(\)\s*=>\s*ipcRenderer\.invoke\('theme:getCustom'\)/);
  assert.match(preload, /setCustomTheme:\s*\(custom\)\s*=>\s*ipcRenderer\.invoke\('theme:setCustom',\s*custom\)/);
  assert.match(preload, /themeSync/);
  assert.match(preload, /ipcRenderer\.sendSync\('theme:getSync'\)/);
});
