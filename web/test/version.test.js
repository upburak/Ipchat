import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatVersion } from '../src/lib/version.js';

test('formatVersion geçerli sürümü etikete çevirir', () => {
  assert.equal(formatVersion('0.6.9'), 'Ipchat v0.6.9');
});

test('formatVersion geçersiz ya da eksik değerde boş döner', () => {
  assert.equal(formatVersion(undefined), '');
  assert.equal(formatVersion(''), '');
  assert.equal(formatVersion('abc'), '');
  assert.equal(formatVersion(5), '');
});
