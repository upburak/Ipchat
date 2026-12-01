import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contentDisposition } from '../src/content-disposition.js';

// Başlık değeri tek satır, yalnızca yazdırılabilir ASCII olmalı.
const assertSafeHeader = (value) => {
  assert.match(value, /^[\x20-\x7e]*$/, `başlık ASCII dışı ya da denetim karakteri içeriyor: ${JSON.stringify(value)}`);
};
// Başlığın iki parçasını ayırır: quoted filename ve filename*.
const parts = (value) => {
  const m = /^attachment; filename="([^"]*)"; filename\*=UTF-8''([A-Za-z0-9%._~!$&+^`|#-]*)$/.exec(value);
  assert.ok(m, `beklenen biçimde değil: ${JSON.stringify(value)}`);
  return { fallback: m[1], star: m[2], decoded: decodeURIComponent(m[2]) };
};

test('plain ascii name', () => {
  const v = contentDisposition('rapor.pdf');
  assert.equal(v, `attachment; filename="rapor.pdf"; filename*=UTF-8''rapor.pdf`);
});

test('unicode (ğüşıöçĞÜŞİÖÇ) goes into filename* percent-encoded with an ASCII fallback', () => {
  const v = contentDisposition('ğüşıöçĞÜŞİÖÇ.docx');
  assertSafeHeader(v);
  const p = parts(v);
  assert.equal(p.decoded, 'ğüşıöçĞÜŞİÖÇ.docx');
  assert.equal(p.fallback, '____________.docx');
  assert.ok(p.star.includes('%C4%9F')); // ğ
});

test('RFC 5987 reserved characters in the name are percent-encoded in filename*', () => {
  const v = contentDisposition("a'b(c)d*e%f.txt");
  const p = parts(v);
  assert.equal(p.decoded, "a'b(c)d*e%f.txt");
  assert.ok(!/['()*]/.test(p.star));
});

test('quotes and backslashes cannot break out of the header', () => {
  const v = contentDisposition('a"b\\c".txt; filename="evil.exe');
  assertSafeHeader(v);
  const p = parts(v); // tek bir filename="..." ve tek bir filename* kalmalı
  assert.ok(!p.fallback.includes('"') && !p.fallback.includes('\\'));
  assert.ok(!p.decoded.includes('"') && !p.decoded.includes('\\'));
  assert.equal(p.fallback, 'abc.txt; filename=evil.exe'); // metin olarak kalır, ama tırnağın içinde
  assert.equal(v.split('"').length, 3); // yalnızca açan ve kapayan tırnak
});

test('CR LF and other control chars are removed (no header injection)', () => {
  const evil = 'a\r\nSet-Cookie: x=1\r\nX-Evil: 1\u0000\u0007\u001b\u007f\u0085  .txt';
  const v = contentDisposition(evil);
  assertSafeHeader(v);
  assert.ok(!/[\r\n]/.test(v));
  const p = parts(v);
  assert.equal(p.decoded, 'aSet-Cookie: x=1X-Evil: 1.txt');
  assert.ok(!/%0[0-9A-F]|%1[0-9A-F]|%7F|%C2%85|%E2%80%A8|%E2%80%A9/i.test(p.star));
});

test('bidi override characters are removed', () => {
  const p = parts(contentDisposition('rapor‮gpj.exe'));
  assert.equal(p.decoded, 'raporgpj.exe');
});

test('path separators are removed (a/b\\c -> abc)', () => {
  const p = parts(contentDisposition('a/b\\c'));
  assert.equal(p.decoded, 'abc');
  assert.equal(p.fallback, 'abc');
  const t = parts(contentDisposition('../../etc/passwd'));
  assert.ok(!t.decoded.includes('/'));
  assert.equal(t.decoded, '....etcpasswd');
});

test('names consisting only of dots or spaces are unusable', () => {
  assert.equal(contentDisposition('..'), 'attachment');
  assert.equal(contentDisposition(' . . '), 'attachment');
  assert.equal(contentDisposition('...'), 'attachment');
});

test('surrounding whitespace is trimmed', () => {
  assert.equal(parts(contentDisposition('   a.txt \t')).decoded, 'a.txt');
});

test('names longer than 200 chars are truncated and keep a short extension', () => {
  const v = contentDisposition('x'.repeat(500) + '.pdf');
  const p = parts(v);
  assert.equal(Array.from(p.decoded).length, 200);
  assert.ok(p.decoded.endsWith('.pdf'));
  assert.equal(p.decoded, 'x'.repeat(196) + '.pdf');
  // uzantı yoksa yalnızca kesilir
  assert.equal(parts(contentDisposition('y'.repeat(500))).decoded, 'y'.repeat(200));
  // çok uzun "uzantı" korunmaz
  assert.equal(parts(contentDisposition('z'.repeat(50) + '.' + 'e'.repeat(300))).decoded.length, 200);
});

test('truncation does not split a surrogate pair', () => {
  const name = '😀'.repeat(150) + '.txt'; // 150 kod noktası + 4
  const p = parts(contentDisposition(name));
  assert.ok(Array.from(p.decoded).length <= 200);
  assert.ok(p.decoded.endsWith('.txt'));
  assert.doesNotThrow(() => encodeURIComponent(p.decoded));
});

test('empty/undefined/non-string/only-forbidden-chars -> plain attachment', () => {
  for (const v of ['', '   ', undefined, null, 42, true, {}, [], ['a.txt'], '///', '\\\\', '"""', '\r\n', '\u0000\u0001']) {
    assert.equal(contentDisposition(v), 'attachment', `girdi: ${JSON.stringify(v)}`);
  }
});

test('never throws on odd input (null, number, object, 1MB string, lone surrogates)', () => {
  const big = 'a'.repeat(1024 * 1024);
  const odd = [
    null,
    undefined,
    NaN,
    123,
    10n,
    Symbol('x'),
    () => 'f',
    { toString() { throw new Error('boom'); } },
    { toString: () => 'a.txt' },
    big,
    big + '.txt',
    '\ud800',
    'a\udc00b.txt',
    '\ud800\ud800.txt',
    'ab\ud83d',
    '😀\ud83d',
  ];
  for (const v of odd) {
    let out;
    assert.doesNotThrow(() => {
      out = contentDisposition(v);
    });
    assert.equal(typeof out, 'string');
    assertSafeHeader(out);
    assert.ok(out === 'attachment' || out.startsWith('attachment; filename="'));
  }
  // lone surrogate atılır, geri kalan korunur
  assert.equal(parts(contentDisposition('a\udc00b.txt')).decoded, 'ab.txt');
});

test('all format characters (Cf) are removed: U+061C, zero-width, ZWJ, soft hyphen, tag characters', () => {
  const name = 'a\u061Cb\u200Bc\u200Dd\u00ADe\u2060f\uFEFFg\u{E0041}h.txt';
  const v = contentDisposition(name);
  assertSafeHeader(v);
  const p = parts(v);
  assert.equal(p.decoded, 'abcdefgh.txt');
  assert.equal(p.fallback, 'abcdefgh.txt');
  assert.ok(!/%D8%9C|%E2%80%8B|%E2%80%8D|%C2%AD|%F3%A0/i.test(p.star));
});

test('a percent sign becomes _ in the ASCII fallback only; filename* keeps it percent-encoded', () => {
  const p = parts(contentDisposition('100%25 başarı%.txt'));
  assert.ok(!p.fallback.includes('%'));
  assert.equal(p.fallback, '100_25 ba_ar__.txt');
  assert.equal(p.decoded, '100%25 başarı%.txt');
  assert.ok(p.star.includes('%2525') && p.star.includes('%25.txt'));
});
