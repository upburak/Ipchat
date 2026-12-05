import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toCsv, fromCsv, MAX_CSV_BYTES } from '../src/reminders-csv.js';

const item = (over) => ({ id: 'x', date: '2026-12-05', time: null, title: 'iş', done: false, notifiedAt: null, ...over });
const strip = (rows) => rows.map(({ date, time, title, done }) => ({ date, time, title, done }));

test('toCsv: BOM, ; ayırıcı, başlık satırı, CRLF', () => {
  const csv = toCsv([item({ time: '09:30', title: 'Süt', done: true })]);
  assert.ok(csv.startsWith('﻿tarih;saat;baslik;tamamlandi\r\n'));
  assert.ok(csv.includes('2026-12-05;09:30;Süt;evet\r\n'));
  assert.ok(toCsv([item()]).includes('2026-12-05;;iş;hayır\r\n'));
});

test('gidiş-dönüş kayıpsız: Türkçe, ; , " ve satır sonu', () => {
  const items = [
    item({ title: 'Çiğdem; Şükrü, "ödev" — İĞÜŞÖÇ', time: '08:05' }),
    item({ date: '2027-01-02', title: 'iki  boşluk', done: true }),
  ];
  const { rows, invalid } = fromCsv(toCsv(items));
  assert.equal(invalid, 0);
  assert.deepEqual(strip(rows), [
    { date: '2026-12-05', time: '08:05', title: 'Çiğdem; Şükrü, "ödev" — İĞÜŞÖÇ', done: false },
    { date: '2027-01-02', time: null, title: 'iki boşluk', done: true },
  ]);
});

test('CSV enjeksiyonu: tehlikeli başlıklar ön ek alır ve geri alınır (kayıpsız)', () => {
  const titles = ['=1+1', '+SUM(A1)', '-2', '@x', "'=a", "'abc", "'", '=HYPERLINK("http://x")'];
  const csv = toCsv(titles.map((title) => item({ title })));
  for (const t of ['=1+1', '+SUM(A1)', '-2', '@x']) {
    const line = csv.split('\r\n').find((l) => l.includes(t));
    assert.ok(line.includes(`;'${t}`) || line.includes(`;"'${t.replace(/"/g, '""')}`), `${t} ön eksiz yazılmış: ${line}`);
  }
  const { rows } = fromCsv(csv);
  assert.deepEqual(rows.map((r) => r.title), titles);
});

test('elle yazılmış CSV: tek baştaki kesme korunur, tehlikeli önünde olan atılır', () => {
  const { rows } = fromCsv("tarih;saat;baslik;tamamlandi\n2026-12-05;;'merhaba;hayır\n2026-12-05;;'=x;hayır\n");
  assert.deepEqual(rows.map((r) => r.title), ["'merhaba", '=x']);
});

test('fromCsv: virgül ayırıcıyı ve BOM yokluğunu tanır, tırnaklı satır sonu', () => {
  const { rows } = fromCsv('tarih,saat,baslik,tamamlandi\n2026-12-05,10:00,"a,b",evet\n2026-12-06,,"satır\nsonu",hayır');
  assert.deepEqual(strip(rows), [
    { date: '2026-12-05', time: '10:00', title: 'a,b', done: true },
    { date: '2026-12-06', time: null, title: 'satır sonu', done: false },
  ]);
});

test('fromCsv: Excel\'in yeniden yazdığı GG.AA.YYYY ve S:DD biçimleri kabul edilir', () => {
  const { rows } = fromCsv('tarih;saat;baslik;tamamlandi\n05.12.2026;9:05;a;1\n5.1.2027;;b;x');
  assert.deepEqual(strip(rows), [
    { date: '2026-12-05', time: '09:05', title: 'a', done: true },
    { date: '2027-01-05', time: null, title: 'b', done: true },
  ]);
});

test('fromCsv: bozuk satırlar atlanır ve sayılır; başlık satırı yoksa da okur', () => {
  const text = [
    '2026-12-05;;iyi;hayır',
    '2026-02-30;;kötü tarih;hayır',
    '2026-12-05;25:00;kötü saat;hayır',
    '2026-12-05;;;hayır',
    'sadece;iki',
    '',
  ].join('\n');
  const { rows, invalid } = fromCsv(text);
  assert.equal(rows.length, 1);
  assert.equal(invalid, 4);
});

test('fromCsv: başlıklar sanitize edilir (denetim karakteri, uzunluk)', () => {
  const { rows } = fromCsv(`2026-12-05;;"a‮b\u0000c";hayır\n2026-12-05;;${'x'.repeat(500)};hayır`);
  assert.equal(rows[0].title, 'abc');
  assert.equal(rows[1].title.length, 200);
});

test('fromCsv: aşırı büyük dosya ve satır sayısı reddedilir', () => {
  assert.throws(() => fromCsv('a'.repeat(MAX_CSV_BYTES + 1)), /büyük/);
  const many = Array.from({ length: 5001 }, () => '2026-12-05;;a;hayır').join('\n');
  assert.throws(() => fromCsv(many), /çok fazla|en çok/);
});

test('fromCsv: boş ve yalnızca başlık içeren dosya sorun çıkarmaz', () => {
  assert.deepEqual(fromCsv(''), { rows: [], invalid: 0 });
  assert.deepEqual(fromCsv('﻿tarih;saat;baslik;tamamlandi\r\n'), { rows: [], invalid: 0 });
});
