import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_UPLOAD_BYTES, PROGRAM_NOTE, QUEUE_HINT,
  formatSize, fileKind, fileExtLabel, isProgramKind, percent, checkFile,
} from '../src/lib/files.js';

test('sabit metinler ve sinir birebir', () => {
  assert.equal(MAX_UPLOAD_BYTES, 26214400);
  assert.equal(PROGRAM_NOTE, 'Program dosyası: tanıdığın biri göndermediyse açma.');
  assert.equal(QUEUE_HINT, 'Birden fazla dosya seçtin; dosyalar sırayla gönderilir. İptal yalnızca gönderilen dosyayı durdurur.');
});

test('formatSize Turkce ondalik virgul ve 1024 tabani kullanir', () => {
  assert.equal(formatSize(0), '0 B');
  assert.equal(formatSize(1), '1 B');
  assert.equal(formatSize(512), '512 B');
  assert.equal(formatSize(1023), '1023 B');
  assert.equal(formatSize(1024), '1 KB');
  assert.equal(formatSize(1536), '1,5 KB');
  assert.equal(formatSize(1048576), '1 MB');
  assert.equal(formatSize(1288490), '1,2 MB');
  assert.equal(formatSize(26214400), '25 MB');
});

test('formatSize birim sinirinda yuvarlama yuzunden 1024 yazmaz', () => {
  assert.equal(formatSize(1048575), '1 MB');
});

test('formatSize sayi olmayan, negatif ve NaN girdide bos doner', () => {
  for (const v of [-1, NaN, Infinity, '12', null, undefined, {}, [], true]) {
    assert.equal(formatSize(v), '', String(v));
  }
});

test('fileKind her grup icin dogru turu verir', () => {
  const ornekler = {
    'foto.jpg': 'image', 'a.png': 'image', 'b.gif': 'image', 'c.webp': 'image',
    'r.pdf': 'pdf',
    'a.doc': 'word', 'a.docx': 'word', 'a.odt': 'word', 'a.rtf': 'word',
    'a.xls': 'excel', 'a.xlsx': 'excel', 'a.ods': 'excel', 'a.csv': 'excel',
    'a.ppt': 'powerpoint', 'a.pptx': 'powerpoint', 'a.odp': 'powerpoint',
    'a.txt': 'text', 'a.md': 'text', 'a.log': 'text',
    'a.zip': 'archive', 'a.rar': 'archive', 'a.7z': 'archive', 'a.tar': 'archive', 'a.gz': 'archive',
    'a.mp3': 'audio', 'a.wav': 'audio',
    'a.mp4': 'video', 'a.mov': 'video',
    'a.xyz': 'other',
  };
  for (const [ad, tur] of Object.entries(ornekler)) assert.equal(fileKind(ad), tur, ad);
});

test('fileKind program uzantilarini tanir', () => {
  for (const ext of ['exe', 'msi', 'bat', 'cmd', 'com', 'scr', 'ps1', 'vbs', 'vbe', 'js', 'jse', 'wsf', 'jar', 'lnk', 'reg']) {
    assert.equal(fileKind(`x.${ext}`), 'program', ext);
  }
});

test('fileKind son uzantiyi sayar (cift uzanti)', () => {
  assert.equal(fileKind('rapor.pdf.exe'), 'program');
  assert.equal(fileKind('program.exe.pdf'), 'pdf');
  assert.equal(fileKind('a.TAR.GZ'), 'archive');
});

test('fileKind buyuk kucuk harf duyarsizdir', () => {
  assert.equal(fileKind('FOTO.JPG'), 'image');
  assert.equal(fileKind('SETUP.EXE'), 'program');
});

test('fileKind uzanti yoksa MIME turune bakar', () => {
  assert.equal(fileKind('rapor', 'application/pdf'), 'pdf');
  assert.equal(fileKind('foto', 'image/png'), 'image');
  assert.equal(fileKind('ses', 'audio/mpeg'), 'audio');
  assert.equal(fileKind('film', 'video/mp4'), 'video');
  assert.equal(fileKind('not', 'text/plain'), 'text');
  assert.equal(fileKind('arsiv', 'application/zip'), 'archive');
  assert.equal(fileKind('bilinmeyen', 'application/x-garip'), 'other');
});

test('fileKind uzanti MIME turunden once gelir', () => {
  assert.equal(fileKind('a.exe', 'application/pdf'), 'program');
  assert.equal(fileKind('a.pdf', ''), 'pdf');
});

test('fileKind kenar adlar', () => {
  assert.equal(fileKind('.gitignore'), 'other');
  assert.equal(fileKind('dosya.'), 'other');
  assert.equal(fileKind('.'), 'other');
  assert.equal(fileKind(''), 'other');
  assert.equal(fileKind('çalışma raporu ÖĞRENCİ.pdf'), 'pdf');
  assert.equal(fileKind('🙂.PNG'), 'image');
  assert.equal(fileKind('a'.repeat(5000) + '.pdf'), 'pdf');
  assert.equal(fileKind('a'.repeat(5000)), 'other');
});

test('fileKind ve yardimcilar garip girdide cokmez', () => {
  for (const v of [null, undefined, 42, {}, [], true, Symbol('x'), () => {}]) {
    assert.equal(fileKind(v), 'other');
    assert.equal(fileKind('a.pdf', v), 'pdf');
    assert.equal(fileKind(v, v), 'other');
    assert.equal(fileExtLabel(v), '');
  }
  assert.equal(fileKind(null, 'application/pdf'), 'pdf');
});

test('isProgramKind yalnizca program icin dogrudur', () => {
  assert.equal(isProgramKind('program'), true);
  assert.equal(isProgramKind('pdf'), false);
  assert.equal(isProgramKind(null), false);
  assert.equal(isProgramKind(undefined), false);
});

test('fileExtLabel en cok 4 karakter buyuk harf', () => {
  assert.equal(fileExtLabel('a.pdf'), 'PDF');
  assert.equal(fileExtLabel('a.docx'), 'DOCX');
  assert.equal(fileExtLabel('a.jpeg'), 'JPEG');
  assert.equal(fileExtLabel('bir_cok_uzun.uzanti'), 'UZAN');
  assert.equal(fileExtLabel('a.tar.gz'), 'GZ');
  assert.equal(fileExtLabel('noktasiz'), '');
  assert.equal(fileExtLabel('.gitignore'), '');
  assert.equal(fileExtLabel('dosya.'), '');
});

test('percent 0..100 tamsayi uretir', () => {
  assert.equal(percent(0, 100), 0);
  assert.equal(percent(50, 100), 50);
  assert.equal(percent(1, 3), 33);
  assert.equal(percent(2, 3), 67);
  assert.equal(percent(100, 100), 100);
  assert.equal(percent(150, 100), 100);
  assert.equal(percent(-5, 100), 0);
  assert.equal(percent(5, 0), 0);
  assert.equal(percent(5, -1), 0);
  assert.equal(percent(NaN, 10), 0);
  assert.equal(percent('a', 10), 0);
  assert.equal(percent(undefined, undefined), 0);
});

test('checkFile 25 MB tam sinirda gecer, bir bayt fazlasi hata verir', () => {
  assert.deepEqual(checkFile({ size: MAX_UPLOAD_BYTES }), { ok: true });
  assert.deepEqual(checkFile({ size: 0 }), { ok: true });
  assert.deepEqual(checkFile({ size: MAX_UPLOAD_BYTES + 1 }), { ok: false, error: 'Dosya çok büyük (en çok 25 MB)' });
});

test('checkFile garip girdide cokmez', () => {
  for (const v of [null, undefined, 5, {}, { size: 'x' }]) {
    const r = checkFile(v);
    assert.equal(typeof r.ok, 'boolean');
  }
});

test('fileKind MIME aramasi prototip anahtarlarina takilmaz', () => {
  for (const m of ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf']) {
    assert.equal(fileKind('x', m), 'other', m);
  }
});

test('percent sonsuz ve NaN girdide hep gecerli 0..100 tamsayi verir', () => {
  const vakalar = [[Infinity, Infinity], [NaN, 5], [5, Infinity], [5, NaN], [-Infinity, 5], [Infinity, 5]];
  for (const [l, t] of vakalar) {
    const r = percent(l, t);
    assert.ok(Number.isInteger(r) && r >= 0 && r <= 100, `${l}/${t} -> ${r}`);
  }
  assert.equal(percent(Infinity, Infinity), 0);
  assert.equal(percent(5, Infinity), 0);
});

test('fileKind adin sonundaki bosluk ve noktalari yok sayar (Windows de oyle yapar)', () => {
  for (const ad of ['a.exe ', 'a.exe.', 'a.exe. .', 'a.exe  ', 'a.exe...']) {
    assert.equal(fileKind(ad), 'program', JSON.stringify(ad));
    assert.equal(fileExtLabel(ad), 'EXE', JSON.stringify(ad));
  }
  assert.equal(fileKind('a.pdf '), 'pdf');
  assert.equal(fileExtLabel('a.pdf '), 'PDF');
});

test('adin sonu temizlenince uzantisiz kalan ad MIME ya da other olur', () => {
  assert.equal(fileKind('dosya.'), 'other');
  assert.equal(fileKind('dosya. .'), 'other');
  assert.equal(fileKind('   '), 'other');
  assert.equal(fileKind('...'), 'other');
  assert.equal(fileKind('rapor. ', 'application/pdf'), 'pdf');
  assert.equal(fileExtLabel('dosya. .'), '');
  assert.equal(fileExtLabel('.gitignore '), '');
});

test('isOwnUploadUrl: yalnizca sunucunun kendi yukleme adresleri', async () => {
  const { isOwnUploadUrl } = await import('../src/lib/files.js');
  const hex = '0123456789abcdef0123456789abcdef';
  for (const ok of [`/uploads/${hex}`, `/uploads/${hex}.pdf`, `/uploads/${hex}.PNG`, `/uploads/${hex}.webarchive`,
    // eski surum: uzanti dogrudan path.extname'den (Unicode olabilir)
    `/uploads/${hex}.dösya`]) {
    assert.equal(isOwnUploadUrl(ok), true, ok);
  }
  for (const bad of [
    'https://evil.example/x.exe', 'http://127.0.0.1/uploads/' + hex, `//evil.example/uploads/${hex}.pdf`,
    'javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'data:text/html,x', `/uploads/../x`, `/uploads/${hex}/../../x`,
    `/uploads/${hex}.exe?x=1`, `/uploads/${hex}.pdf#a`, `/uploads/${hex.toUpperCase()}.pdf`, `/uploads/${hex.slice(1)}.pdf`,
    `/uploads/${hex}.tar.gz`, `/uploads/${hex}.`, `/uploads/${hex}.a b`, `/uploads/${hex}.%2e%2e`, `/uploads/${hex}.a\\b`,
    ` /uploads/${hex}.pdf`, `/uploads/${hex}.pdf\n`, `/uploads/${hex}\u0000.pdf`, '/uploads/', '', `\\\\evil\\${hex}`,
    null, undefined, 5, true, {}, [`/uploads/${hex}`], { toString: () => `/uploads/${hex}` },
  ]) {
    assert.equal(isOwnUploadUrl(bad), false, JSON.stringify(bad));
  }
});
