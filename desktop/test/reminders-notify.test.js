import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planNotifications } from '../src/reminders-notify.js';

const it = (id, title) => ({ id, title });

test('hiçbir şey çıkmıyorsa bildirim yok', () => {
  assert.deepEqual(planNotifications({ timed: [], untimed: [], missed: [] }), []);
  assert.deepEqual(planNotifications(undefined), []);
});

test('tek saatli iş: başlık "Hatırlatıcı", gövde iş başlığı', () => {
  const [n] = planNotifications({ timed: [it('a', 'Toplantı')], untimed: [], missed: [] });
  assert.deepEqual(n, { title: 'Hatırlatıcı', body: 'Toplantı', ids: ['a'] });
});

test('birden çok saatli iş tek bildirimde toplanır', () => {
  const [n, ...rest] = planNotifications({ timed: [it('a', 'x'), it('b', 'y')], untimed: [], missed: [] });
  assert.equal(rest.length, 0);
  assert.deepEqual(n, { title: 'Hatırlatıcı', body: '2 hatırlatıcı', ids: ['a', 'b'] });
});

test('saatsiz açık işler: tek ve çoklu', () => {
  assert.deepEqual(planNotifications({ timed: [], untimed: [it('a', 'Süt al')], missed: [] })[0], { title: 'Açık iş', body: 'Süt al', ids: ['a'] });
  assert.deepEqual(planNotifications({ timed: [], untimed: [it('a', 'x'), it('b', 'y'), it('c', 'z')], missed: [] })[0], { title: 'Açık işler', body: '3 açık iş', ids: ['a', 'b', 'c'] });
});

test('kaçırılanlar tek bildirimde, en önce', () => {
  const out = planNotifications({ timed: [it('t', 'T')], untimed: [], missed: [it('m1', 'a'), it('m2', 'b')] });
  assert.equal(out.length, 2);
  assert.deepEqual(out[0], { title: 'Kaçırılan hatırlatıcılar', body: '2 hatırlatıcı kaçırıldı', ids: ['m1', 'm2'] });
  assert.equal(out[1].title, 'Hatırlatıcı');
  assert.equal(planNotifications({ timed: [], untimed: [], missed: [it('m', 'Tek')] })[0].body, 'Tek');
});

test('uzun başlık gövdede kısaltılır', () => {
  const [n] = planNotifications({ timed: [it('a', 'x'.repeat(300))], untimed: [], missed: [] });
  assert.ok([...n.body].length <= 100);
  assert.ok(n.body.endsWith('…'));
});
