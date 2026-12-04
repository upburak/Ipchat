import { test } from 'node:test';
import assert from 'node:assert/strict';
import { windowOptions } from '../src/window-options.js';

test('window options are fixed 800x620 and not resizable', () => {
  const o = windowOptions();
  assert.equal(o.width, 880);
  assert.equal(o.height, 682);
  assert.equal(o.resizable, false);
  assert.equal(o.maximizable, false);
  assert.equal(o.fullscreenable, false);
});

import { webPreferences } from '../src/window-options.js';

test('webPreferences disables background throttling and keeps isolation', () => {
  const p = webPreferences('/x/preload.cjs');
  assert.equal(p.preload, '/x/preload.cjs');
  assert.equal(p.backgroundThrottling, false);
  assert.equal(p.contextIsolation, true);
  assert.equal(p.nodeIntegration, false);
  assert.equal(p.sandbox, true);
});

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

test('windowOptions() carries the dark background colour equal to web --bg', () => {
  const css = readFileSync(fileURLToPath(new URL('../../web/src/style.css', import.meta.url)), 'utf8');
  const bg = /:root\[data-theme=['"]koyu['"]\]\s*\{[^}]*?--bg:\s*(#[0-9a-f]{6})\s*;/i.exec(css);
  assert.ok(bg, 'web --bg bulunamadi');
  const o = windowOptions();
  assert.equal(typeof o.backgroundColor, 'string');
  assert.equal(o.backgroundColor.toLowerCase(), bg[1].toLowerCase());
});

import { backgroundFor } from '../src/window-options.js';

const webBg = (theme) => {
  const css = readFileSync(fileURLToPath(new URL('../../web/src/style.css', import.meta.url)), 'utf8');
  const m = new RegExp(`:root\\[data-theme=['"]${theme}['"]\\]\\s*\\{[^}]*?--bg:\\s*(#[0-9a-f]{6})\\s*;`, 'i').exec(css);
  assert.ok(m, `web ${theme} --bg bulunamadi`);
  return m[1].toLowerCase();
};

test('backgroundFor: each resolved theme gives its web --bg, invalid falls back to dark', () => {
  assert.equal(backgroundFor('koyu'), '#0a1018');
  assert.equal(backgroundFor('koyu'), webBg('koyu'));
  assert.equal(backgroundFor('acik'), webBg('acik'));
  assert.notEqual(backgroundFor('acik'), backgroundFor('koyu'));
  for (const bad of [undefined, null, 'otomatik', 'mor']) assert.equal(backgroundFor(bad), '#0a1018');
});

test('windowOptions(theme) uses backgroundFor(theme); default stays dark', () => {
  assert.equal(windowOptions().backgroundColor, '#0a1018');
  assert.equal(windowOptions('acik').backgroundColor, webBg('acik'));
  assert.equal(windowOptions('koyu').backgroundColor, webBg('koyu'));
});

// Cam temalar: pencere ilk boyanis rengi, web --bg (= --page-bg degradesinin ust rengi) ile ayni
for (const cam of ['cam-okyanus', 'cam-gece', 'cam-buz', 'cam-lavanta']) {
  test(`backgroundFor(${cam}) is the top gradient colour (web --bg) of that theme`, () => {
    const css = readFileSync(fileURLToPath(new URL('../../web/src/style.css', import.meta.url)), 'utf8');
    const block = new RegExp(`:root\\[data-theme=['"]${cam}['"]\\]\\s*\\{[^}]*\\}`).exec(css);
    assert.ok(block, `${cam} blogu yok`);
    const bg = /--bg:\s*(#[0-9a-f]{6})\s*;/i.exec(block[0]);
    const page = /--page-bg:\s*linear-gradient\(\s*(?:[^,()]+,\s*)?(#[0-9a-f]{6})\s*,/i.exec(block[0]);
    assert.ok(bg && page, `${cam} --bg ya da --page-bg yok`);
    assert.equal(bg[1].toLowerCase(), page[1].toLowerCase(), 'web --bg degradenin ust rengi olmali');
    assert.equal(backgroundFor(cam), bg[1].toLowerCase());
    assert.equal(windowOptions(cam).backgroundColor, bg[1].toLowerCase());
  });
}

// Ozel tema: pencere ilk boyanis rengi secilen Zemin rengi
import * as webCustom from '../../web/src/lib/theme-custom.js';

test('backgroundFor(ozel, custom) secilen Zemin rengidir; kayit yoksa/bozuksa koyu', () => {
  const custom = webCustom.makeCustom('acik', { ...webCustom.defaultColors('acik'), bg: '#dde6ee' });
  assert.ok(custom);
  assert.equal(backgroundFor('ozel', custom), '#dde6ee');
  assert.equal(windowOptions('ozel', custom).backgroundColor, '#dde6ee');
  for (const bad of [undefined, null, {}, { colors: {} }, { colors: { bg: 'red' } }, { colors: { bg: 'javascript:1' } }]) {
    assert.equal(backgroundFor('ozel', bad), '#0a1018');
  }
  // ozel disindaki secimler kayittan etkilenmez
  assert.equal(backgroundFor('acik', custom), webBg('acik'));
});
