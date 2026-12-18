import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DESIGN_CHOICES, DEFAULT_DESIGN, normalizeDesign, designFromConfig, withDesign } from '../src/design.js';
import { DESIGN_CHOICES as WEB_CHOICES, DEFAULT_DESIGN as WEB_DEFAULT } from '../../web/src/lib/design.js';

const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

test('masaustu ve web ayni tasarim listesini ve varsayilani kullanir', () => {
  assert.deepEqual(DESIGN_CHOICES, WEB_CHOICES);
  assert.equal(DEFAULT_DESIGN, WEB_DEFAULT);
});

test('normalizeDesign / designFromConfig: gecersiz ya da eksik -> turkuaz', () => {
  assert.equal(normalizeDesign('ferah'), 'ferah');
  for (const bad of [undefined, null, '', 'mor', 1, {}]) assert.equal(normalizeDesign(bad), 'turkuaz');
  assert.equal(designFromConfig({ design: 'kompakt' }), 'kompakt');
  assert.equal(designFromConfig({}), 'turkuaz');
  assert.equal(designFromConfig(null), 'turkuaz');
});

test('withDesign: gecerli secimi diger ayarlari koruyarak yazar, gecersizi yazmaz', () => {
  assert.deepEqual(withDesign({ theme: 'acik', calendar: { on: true } }, 'ferah'), { theme: 'acik', calendar: { on: true }, design: 'ferah' });
  assert.deepEqual(withDesign(null, 'kompakt'), { design: 'kompakt' });
  assert.equal(withDesign({ theme: 'acik' }, 'bozuk'), null);
  assert.equal(withDesign({}, undefined), null);
});

for (const file of ['connect.html', 'welcome.html', 'calendar.html']) {
  test(`${file}: ?design= ile tasarimi ilk boyanistan once uygular, gecersizde turkuaz`, () => {
    const html = read(`../src/${file}`);
    const head = html.slice(0, html.indexOf('</head>'));
    const script = /<script>([\s\S]*?)<\/script>/.exec(head);
    assert.ok(script);
    const run = (search) => {
      const root = { dataset: {}, style: {} };
      const window = { matchMedia: () => ({ matches: true, addEventListener: () => {} }) };
      new Function('window', 'document', 'location', 'URLSearchParams', script[1])(window, { documentElement: root }, { search }, URLSearchParams);
      return root.dataset.design;
    };
    assert.equal(run(''), 'turkuaz');
    assert.equal(run('?theme=acik&design=ferah'), 'ferah');
    assert.equal(run('?design=kompakt'), 'kompakt');
    assert.equal(run('?design=%3Cscript%3E'), 'turkuaz');
    assert.equal(run('?design=constructor'), 'turkuaz');
    assert.match(html, /:root\[data-design='kompakt'\]/);
  });
}

test('ana surec: design:get/design:set gonderen denetimli, sayfalara ?design= gecer, themeSync tasarimi tasir', () => {
  const main = read('../src/main.js');
  assert.match(main, /ipcMain\.handle\('design:get', \(event\) => \{\s*if \(!isThemeSender\(/);
  assert.match(main, /ipcMain\.handle\('design:set', \(event, choice\) => \{\s*if \(!isThemeSender\(event\.senderFrame\?\.url, serverUrl, \[\]\)\)/);
  assert.match(main, /const query = \{ mode, theme: themeChoice\(\), design: designChoice\(\) \}/);
  assert.match(main, /welcome\.html'\), \{ query: \{ theme: themeChoice\(\), design: designChoice\(\) \} \}/);
  assert.match(main, /event\.returnValue = \{ theme: themeChoice\(\), design: designChoice\(\) \}/);
  assert.match(main, /getDesign: \(\) => designChoice\(\)/);
  const preload = read('../src/preload.cjs');
  assert.match(preload, /getDesign: \(\) => ipcRenderer\.invoke\('design:get'\)/);
  assert.match(preload, /setDesign: \(choice\) => ipcRenderer\.invoke\('design:set', choice\)/);
  const service = read('../src/reminders-service.js');
  assert.match(service, /getDesign/);
});
