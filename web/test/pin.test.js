import test from 'node:test';
import assert from 'node:assert/strict';
import { pinKeyAction } from '../src/lib/pin.js';

const ev = (key, over = {}) => ({ key, target: { tagName: 'BODY' }, ...over });

test('rakamlar 4 haneye kadar eklenir, fazlasi yok sayilir', () => {
  assert.deepEqual(pinKeyAction(ev('1'), ''), { pin: '1', submit: false });
  assert.deepEqual(pinKeyAction(ev('0'), '123'), { pin: '1230', submit: false });
  assert.deepEqual(pinKeyAction(ev('9'), '1234'), { pin: '1234', submit: false });
});

test('Backspace/Delete son rakami siler; bos PIN bos kalir', () => {
  assert.deepEqual(pinKeyAction(ev('Backspace'), '12'), { pin: '1', submit: false });
  assert.deepEqual(pinKeyAction(ev('Delete'), ''), { pin: '', submit: false });
});

test('Enter yalnizca 4 hanede gonderir', () => {
  assert.deepEqual(pinKeyAction(ev('Enter'), '1234'), { pin: '1234', submit: true });
  assert.deepEqual(pinKeyAction(ev('Enter'), '12'), { pin: '12', submit: false });
});

test('ilgisiz tuslar, kisayollar ve yazi alanlari dokunulmaz (null)', () => {
  assert.equal(pinKeyAction(ev('a'), ''), null);
  assert.equal(pinKeyAction(ev('Tab'), ''), null);
  assert.equal(pinKeyAction(ev('1', { ctrlKey: true }), ''), null);
  assert.equal(pinKeyAction(ev('1', { altKey: true }), ''), null);
  assert.equal(pinKeyAction(ev('1', { metaKey: true }), ''), null);
  assert.equal(pinKeyAction(ev('1', { target: { tagName: 'INPUT' } }), ''), null);
  assert.equal(pinKeyAction(ev('1', { target: { tagName: 'DIV', isContentEditable: true } }), ''), null);
  assert.equal(pinKeyAction(null, ''), null);
});

test('bozuk mevcut PIN temizlenir (yalnizca rakam, en cok 4)', () => {
  assert.deepEqual(pinKeyAction(ev('5'), 'ab12'), { pin: '125', submit: false });
  assert.deepEqual(pinKeyAction(ev('5'), null), { pin: '5', submit: false });
});
