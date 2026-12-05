import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MIN_SIZE, SIZE_PRESETS, DEFAULT_CALENDAR, calendarFromConfig, withCalendar, visibleBounds, calendarWindowOptions,
} from '../src/calendar-window.js';

test('varsayılanlar: kapalı, sabit değil, üstte değil, konum yok', () => {
  assert.deepEqual(calendarFromConfig({}), DEFAULT_CALENDAR);
  assert.deepEqual(calendarFromConfig(null), DEFAULT_CALENDAR);
  assert.equal(DEFAULT_CALENDAR.enabled, false);
});

test('calendarFromConfig bozuk değerleri düzeltir (boyut sınırı, tür, sonlu sayı)', () => {
  const c = calendarFromConfig({ calendar: { enabled: 'evet', x: 'a', y: 12.7, width: 10, height: 99999, pinned: 1, alwaysOnTop: true } });
  assert.equal(c.enabled, false);
  assert.equal(c.x, null);
  assert.equal(c.y, 13);
  assert.equal(c.width, MIN_SIZE.width);
  assert.equal(c.height, 2000);
  assert.equal(c.pinned, false);
  assert.equal(c.alwaysOnTop, true);
});

test('withCalendar yalnızca verilen alanları değiştirir ve diğer ayarlara dokunmaz', () => {
  const base = { theme: 'acik', calendar: { enabled: true, width: 400, height: 500, x: 10, y: 20 } };
  const next = withCalendar(base, { pinned: true });
  assert.equal(next.theme, 'acik');
  assert.equal(next.calendar.pinned, true);
  assert.equal(next.calendar.width, 400);
  assert.equal(next.calendar.x, 10);
  assert.equal(base.calendar.pinned, undefined, 'girdi değişmez');
});

test('boyut hazırları en az MIN_SIZE kadar', () => {
  for (const [name, s] of Object.entries(SIZE_PRESETS)) {
    assert.ok(s.width >= MIN_SIZE.width && s.height >= MIN_SIZE.height, name);
  }
  assert.deepEqual(Object.keys(SIZE_PRESETS), ['Küçük', 'Orta', 'Büyük']);
});

const area = (x, y, width, height) => ({ x, y, width, height });

test('visibleBounds: konum yoksa yalnızca boyut döner (ortalanır)', () => {
  assert.deepEqual(visibleBounds({ x: null, y: null, width: 340, height: 420 }, [area(0, 0, 1920, 1040)]), { width: 340, height: 420 });
});

test('visibleBounds: görünür alandaysa aynen kalır', () => {
  const b = { x: 100, y: 120, width: 340, height: 420 };
  assert.deepEqual(visibleBounds(b, [area(0, 0, 1920, 1040)]), b);
});

test('visibleBounds: kaldırılmış ikinci ekranda kalan pencere görünür alana çekilir', () => {
  const out = visibleBounds({ x: 2500, y: 300, width: 340, height: 420 }, [area(0, 0, 1920, 1040)]);
  assert.deepEqual(out, { x: 1580, y: 300, width: 340, height: 420 });
});

test('visibleBounds: negatif ve taşan konum içeri alınır, büyük pencere ekrana sığdırılır', () => {
  const out = visibleBounds({ x: -900, y: -50, width: 3000, height: 3000 }, [area(0, 0, 1366, 728)]);
  assert.deepEqual(out, { x: 0, y: 0, width: 1366, height: 728 });
});

test('visibleBounds: birden çok ekranda en çok örtüştüğü ekranı seçer', () => {
  const areas = [area(0, 0, 1920, 1040), area(1920, 0, 1280, 1024)];
  const b = { x: 1900, y: 100, width: 340, height: 420 }; // çoğu ikinci ekranda
  assert.deepEqual(visibleBounds(b, areas), { x: 1920, y: 100, width: 340, height: 420 });
});

test('visibleBounds: ekran listesi boşsa girdiyi bozmadan döner', () => {
  assert.deepEqual(visibleBounds({ x: 5, y: 5, width: 340, height: 420 }, []), { x: 5, y: 5, width: 340, height: 420 });
});

test('calendarWindowOptions: çerçevesiz, sabitken boyutlandırma/taşıma kapalı, üstte durma ayarı', () => {
  const free = calendarWindowOptions({ ...DEFAULT_CALENDAR }, { areas: [], backgroundColor: '#000' });
  assert.equal(free.frame, false);
  assert.equal(free.resizable, true);
  assert.equal(free.movable, true);
  assert.equal(free.alwaysOnTop, false);
  assert.equal(free.show, false);
  assert.equal(free.skipTaskbar, false);
  assert.equal(free.minWidth, MIN_SIZE.width);
  assert.equal(free.backgroundColor, '#000');
  const pinned = calendarWindowOptions({ ...DEFAULT_CALENDAR, pinned: true, alwaysOnTop: true, x: 10, y: 10 }, { areas: [area(0, 0, 1920, 1040)], backgroundColor: '#000' });
  assert.equal(pinned.resizable, false);
  assert.equal(pinned.movable, false);
  assert.equal(pinned.alwaysOnTop, true);
  assert.equal(pinned.x, 10);
});
