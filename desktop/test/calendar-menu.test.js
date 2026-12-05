import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCalendarMenu } from '../src/calendar-menu.js';

function make(over = {}) {
  const calls = [];
  const h = (n) => (...a) => calls.push([n, ...a]);
  const template = buildCalendarMenu({
    pinned: over.pinned ?? false,
    alwaysOnTop: over.alwaysOnTop ?? false,
    handlers: {
      newReminder: h('new'), today: h('today'), setSize: h('size'), togglePin: h('pin'),
      toggleOnTop: h('top'), exportCsv: h('export'), importCsv: h('import'), close: h('close'),
    },
  });
  return { template, calls };
}
const find = (items, label) => items.find((i) => i.label === label);

test('sağ tık menüsünde istenen tüm maddeler var', () => {
  const { template } = make();
  const labels = template.filter((i) => i.label).map((i) => i.label);
  assert.deepEqual(labels, ['Yeni hatırlatıcı…', 'Bugüne git', 'Boyut', 'Yerini sabitle', 'Her zaman üstte', "CSV'ye aktar…", "CSV'den al…", 'Kapat']);
});

test('tıklamalar işleyicilere gider; boyut adı iletilir', () => {
  const { template, calls } = make();
  find(template, 'Yeni hatırlatıcı…').click();
  find(template, 'Bugüne git').click();
  find(find(template, 'Boyut').submenu, 'Büyük').click();
  find(template, "CSV'ye aktar…").click();
  find(template, "CSV'den al…").click();
  find(template, 'Kapat').click();
  assert.deepEqual(calls.map((c) => c.join(':')), ['new', 'today', 'size:Büyük', 'export', 'import', 'close']);
});

test('sabit/üstte kutuları durumu yansıtır ve değişimi bildirir', () => {
  const { template, calls } = make({ pinned: true, alwaysOnTop: true });
  const pin = find(template, 'Yerini sabitle');
  const top = find(template, 'Her zaman üstte');
  assert.equal(pin.type, 'checkbox');
  assert.equal(pin.checked, true);
  assert.equal(top.checked, true);
  pin.click({ checked: false });
  top.click({ checked: false });
  assert.deepEqual(calls, [['pin', false], ['top', false]]);
});

test('sabitken boyut seçenekleri pasif, değilken etkin', () => {
  const locked = make({ pinned: true }).template;
  assert.ok(find(locked, 'Boyut').submenu.every((i) => i.enabled === false));
  const free = make().template;
  assert.ok(find(free, 'Boyut').submenu.every((i) => i.enabled !== false));
  assert.deepEqual(find(free, 'Boyut').submenu.map((i) => i.label), ['Küçük', 'Orta', 'Büyük']);
});
