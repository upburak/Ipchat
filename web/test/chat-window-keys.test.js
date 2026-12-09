import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// jsdom yok; arayuz kaynagi okunarak denetlenir. Kardes ogelerde ayni key,
// React'in ogeyi silmeyip cogaltmasina yol acar (konusmada arama kutusu birikiyordu).
test('ChatWindow: kardes ogeler ayni key degerini paylasmaz', () => {
  const src = readFileSync(new URL('../src/components/ChatWindow.jsx', import.meta.url), 'utf8');
  const keys = [...src.matchAll(/<(SearchBar|CleanupBanner)\b[^>]*?key=\{([^}]+)\}/gs)].map((m) => m[2]);
  assert.equal(keys.length, 2, 'SearchBar ve CleanupBanner key tasimali');
  assert.equal(new Set(keys).size, keys.length, `ayni key: ${keys.join(' | ')}`);
});
