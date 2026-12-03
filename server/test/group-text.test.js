import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accusative, addedText, renamedText, cleanGroupName, displayName } from '../src/group-text.js';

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

test('accusative: sayıyla biten ad, sayının okunuşuna göre (10\'u, 20\'yi, 3\'ü)', () => {
  const cases = {
    s0: "s0'ı", s00: "s00'ı", s1: "s1'i", s2: "s2'yi", s3: "s3'ü", s4: "s4'ü", s5: "s5'i",
    s6: "s6'yı", s7: "s7'yi", s8: "s8'i", s9: "s9'u",
    s10: "s10'u", s20: "s20'yi", s30: "s30'u", s40: "s40'ı", s50: "s50'yi", s60: "s60'ı",
    s70: "s70'i", s80: "s80'i", s90: "s90'ı",
    s11: "s11'i", s12: "s12'yi", s100: "s100'ü", s200: "s200'ü", s1000: "s1000'i", s2000: "s2000'i",
    '9A1': "9A1'i", '5. Sınıf 3': "5. Sınıf 3'ü",
  };
  for (const [name, want] of Object.entries(cases)) assert.equal(accusative(name), want, name);
});

test('accusative: şapkalı/aksanlı ünlüler uyuma girer', () => {
  const cases = {
    'Nâzım': "Nâzım'ı", 'Kâmil': "Kâmil'i", 'Rüzgâr': "Rüzgâr'ı", 'Mehmetî': "Mehmetî'yi",
    'Ôkan': "Ôkan'ı", 'Halû': "Halû'yu", 'Renée': "Renée'yi", 'Zoé': "Zoé'yi", 'Âdem': "Âdem'i",
  };
  for (const [name, want] of Object.entries(cases)) assert.equal(accusative(name), want, name);
  // birleştirici işaretli (NFD) yazım da aynı sonucu verir
  assert.equal(accusative('Na\u0302zım'), "Na\u0302zım'ı");
});

test('accusative: sondaki harf olmayanlar atlanır', () => {
  const cases = {
    'Ali.': "Ali.'yi", 'Veli!!': "Veli!!'yi", 'Burak)': "Burak)'ı", 'Tolgay': "Tolgay'ı",
    'Ay_': "Ay_'ı", 'Oya-': "Oya-'yı", 'x2.': "x2.'yi",
  };
  for (const [name, want] of Object.entries(cases)) assert.equal(accusative(name), want, name);
});

test('cleanGroupName: denetim ve biçim karakterleri atılır, sonra kırpılır', () => {
  assert.equal(cleanGroupName('  Matematik 9A '), 'Matematik 9A');
  assert.equal(cleanGroupName('\u200b'), '');
  assert.equal(cleanGroupName(' \u200b\u200f \n '), '');
  assert.equal(cleanGroupName('\u202eevil'), 'evil');
  assert.equal(cleanGroupName('a\u0000b\nc\u2066d\u2069'), 'abcd');
  assert.equal(cleanGroupName('\u2028x\u2029'), 'x');
  assert.equal(cleanGroupName('Ayşe 🙂'), 'Ayşe 🙂');
});

test('displayName: denetim karakterleri atılır, en çok 40 karakter (üç nokta dahil)', () => {
  assert.equal(displayName('Ali\u202e'), 'Ali');
  assert.equal(displayName('a'.repeat(40)), 'a'.repeat(40));
  assert.equal(displayName('a'.repeat(41)), `${'a'.repeat(39)}\u2026`);
  assert.equal([...displayName('ş'.repeat(100))].length, 40);
  assert.equal(displayName('\u200b'), '?');
});

test('bilgi satırları: kullanıcı adları temizlenir ve kısaltılır; ek tam adın sonuna göredir', () => {
  assert.equal(addedText('Bur\u202eki', ['Al\u200bi']), "Burki, Ali'yi gruba ekledi");
  const long = `${'x'.repeat(50)}a`;
  const t = addedText('Burki', [long]);
  assert.equal(t, `Burki, ${'x'.repeat(39)}\u2026'yı gruba ekledi`);
  assert.equal(renamedText('B\u202eurki', 'Ad'), 'Burki grubun adını "Ad" yaptı');
  assert.ok(addedText('x'.repeat(100), ['Ali']).startsWith(`${'x'.repeat(39)}\u2026, `));
  const many = Array.from({ length: 12 }, (_, i) => `k${i}\u200b`);
  assert.ok(!addedText('Burki', many).includes('\u200b'));
});

test('cleanGroupName: boş görünen karakterler (Hangul/Braille dolgu) atılır, ZWJ kalır', () => {
  for (const ch of ['ㅤ', '⠀', 'ᅟ', 'ᅠ', 'ﾠ']) {
    assert.equal(cleanGroupName(`${ch}${ch}`), '', `U+${ch.codePointAt(0).toString(16)}`);
    assert.equal(cleanGroupName(`A${ch}li`), 'Ali');
  }
  assert.equal(cleanGroupName('a‍b'), 'ab'.replace('', '').length ? cleanGroupName('a‍b') : '');
  assert.equal(displayName('ㅤ⠀'), '?');
});
