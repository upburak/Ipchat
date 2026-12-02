import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cycleFocus, downloadUrl, viewerLabel } from '../src/lib/viewer.js';

test('cycleFocus: Tab ileri/geri dongu, disaridan ilk/son', () => {
  assert.equal(cycleFocus(0, 2, false), 1);
  assert.equal(cycleFocus(1, 2, false), 0);
  assert.equal(cycleFocus(0, 2, true), 1);
  assert.equal(cycleFocus(1, 2, true), 0);
  assert.equal(cycleFocus(-1, 2, false), 0);
  assert.equal(cycleFocus(-1, 2, true), 1);
  assert.equal(cycleFocus(0, 1, false), 0);
  assert.equal(cycleFocus(5, 3, false), 0);
  for (const bad of [[0, 0, false], [0, -1, false], [NaN, 2, false], [0, NaN, true]]) {
    assert.equal(cycleFocus(...bad), -1, JSON.stringify(bad));
  }
});

test('downloadUrl: ?name= ile ozgun ad, ad yoksa duz adres', () => {
  assert.equal(downloadUrl('http://s:3000', '/uploads/abc.png', 'Sınıf foto.png'), 'http://s:3000/uploads/abc.png?name=S%C4%B1n%C4%B1f%20foto.png');
  assert.equal(downloadUrl('', '/uploads/abc.png', ''), '/uploads/abc.png');
  assert.equal(downloadUrl('', '/uploads/abc.png', null), '/uploads/abc.png');
  assert.equal(downloadUrl('', '/uploads/a.png', 'a&b=c?.png'), '/uploads/a.png?name=a%26b%3Dc%3F.png');
});

test('viewerLabel: dugme etiketi', () => {
  assert.equal(viewerLabel('foto.png'), 'Resmi büyüt: foto.png');
  assert.equal(viewerLabel(''), 'Resmi büyüt');
  assert.equal(viewerLabel(null), 'Resmi büyüt');
});
