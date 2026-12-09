import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRESET_AVATARS, presetAvatarSvg, presetAvatarDataUrl } from '../src/lib/preset-avatars.js';

test('hazir avatarlar: sekiz tane, her biri gecerli kendi icinde kapali SVG, dis kaynak yok', () => {
  assert.equal(PRESET_AVATARS.length, 8);
  for (const { index, name } of PRESET_AVATARS) {
    assert.ok(name.length > 0);
    const svg = presetAvatarSvg(index);
    assert.match(svg, /^<svg [^>]*viewBox="0 0 256 256"[\s\S]*<\/svg>$/);
    assert.doesNotMatch(svg, /<script|href=|url\(|http:\/\/(?!www\.w3\.org)/i);
    assert.match(presetAvatarDataUrl(index), /^data:image\/svg\+xml;charset=utf-8,%3Csvg/);
  }
  assert.equal(new Set(PRESET_AVATARS.map((a) => presetAvatarSvg(a.index))).size, 8, 'avatarlar birbirinden farkli');
});

test('gecersiz indeks null doner', () => {
  for (const bad of [-1, 8, 1.5, undefined, 'x']) {
    assert.equal(presetAvatarSvg(bad), null);
    assert.equal(presetAvatarDataUrl(bad), null);
  }
});
