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
} from '../src/theme.js';

test('masaustu secenekleri web ile ayni (dort duz, yedi cam tema, otomatik)', async () => {
  assert.equal(THEME_CHOICES.includes('ozel'), false);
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
  assert.equal(themeSourceFor('grafit'), 'dark');
  assert.equal(themeSourceFor('kum'), 'light');
  assert.equal(themeSourceFor('cam-orman'), 'dark');
  assert.equal(themeSourceFor('cam-gunbatimi'), 'dark');
  assert.equal(themeSourceFor('cam-nane'), 'light');
  assert.equal(themeSourceFor('ozel'), 'dark');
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

test('main.js ve preload: theme:getSync gondericiyi denetler; ozel tema kanallari yok', () => {
  const main = readFileSync(fileURLToPath(new URL('../src/main.js', import.meta.url)), 'utf8');
  const at = main.indexOf("ipcMain.on('theme:getSync'");
  assert.ok(at !== -1, 'theme:getSync isleyicisi yok');
  assert.match(main.slice(at, at + 350), /isThemeSender\(event\.senderFrame\?\.url/);
  assert.match(main, /event\.returnValue/);
  assert.doesNotMatch(main, /theme:(get|set)Custom/);
  const preload = readFileSync(fileURLToPath(new URL('../src/preload.cjs', import.meta.url)), 'utf8');
  assert.doesNotMatch(preload, /CustomTheme/);
  assert.match(preload, /themeSync/);
  assert.match(preload, /ipcRenderer\.sendSync\('theme:getSync'\)/);
});
