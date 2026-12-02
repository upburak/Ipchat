import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accusative, addedText, renamedText } from '../src/group-text.js';

test('accusative: Türkçe ünlü uyumu ve kaynaştırma harfi', () => {
  const cases = {
    Ali: "Ali'yi", Veli: "Veli'yi", 'Ayşe': "Ayşe'yi", Burak: "Burak'ı", Okan: "Okan'ı",
    'Ümit': "Ümit'i", 'Selçuk': "Selçuk'u", 'Gül': "Gül'ü", 'Doğu': "Doğu'yu", Oya: "Oya'yı",
    Burki: "Burki'yi", 'Gökçe': "Gökçe'yi", Tolga: "Tolga'yı", Onur: "Onur'u", Ertuğrul: "Ertuğrul'u",
    'Şükrü': "Şükrü'yü", ALI: "ALI'yı", x123: "x123'ü", xyz: "xyz'i",
  };
  for (const [name, want] of Object.entries(cases)) assert.equal(accusative(name), want, name);
});

test('addedText: bir, iki, üç kişi; çok kişide liste kısalır', () => {
  assert.equal(addedText('Burki', ['Ali']), "Burki, Ali'yi gruba ekledi");
  assert.equal(addedText('Burki', ['Ali', 'Veli']), "Burki, Ali ve Veli'yi gruba ekledi");
  assert.equal(addedText('Burki', ['Ali', 'Veli', 'Burak']), "Burki, Ali, Veli ve Burak'ı gruba ekledi");
  const many = Array.from({ length: 13 }, (_, i) => `k${i}a`);
  assert.equal(
    addedText('Burki', many),
    'Burki, k0a, k1a, k2a, k3a, k4a, k5a, k6a, k7a, k8a, k9a ve 3 kişiyi daha gruba ekledi'
  );
});

test('renamedText', () => {
  assert.equal(renamedText('Burki', 'Matematik 9A'), 'Burki grubun adını "Matematik 9A" yaptı');
});
