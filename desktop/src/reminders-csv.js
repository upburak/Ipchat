// Hatırlatıcı CSV dışa/içe aktarma. Saf. Biçim: UTF-8 BOM, ';' ayırıcı (Türkçe Excel),
// sütunlar tarih;saat;baslik;tamamlandi. Tasarım: docs/superpowers/specs/2026-12-05-hatirlatici-takvim-design.md §7

import { MAX_ITEMS, isValidDate, isValidTime, sanitizeTitle } from './reminders-core.js';

export const MAX_CSV_BYTES = 2 * 1024 * 1024;
const HEADER = ['tarih', 'saat', 'baslik', 'tamamlandi'];
const DANGEROUS_START = /^['=+\-@\t\r]/; // dışa aktarırken ön ek alır
const PREFIXED = /^'['=+\-@\t\r]/; // içe aktarırken bir kesme atılır
const TRUE_WORDS = new Set(['evet', '1', 'true', 'x', 'e', 'yes', 'doğru']);

function field(value) {
  let text = String(value ?? '');
  if (DANGEROUS_START.test(text)) text = `'${text}`;
  return /[;,"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(items) {
  const lines = [HEADER.join(';')];
  for (const it of items) {
    lines.push([it.date, it.time || '', field(it.title), it.done ? 'evet' : 'hayır'].join(';'));
  }
  return `﻿${lines.join('\r\n')}\r\n`;
}

function parseRows(text, delimiter) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else cell += c;
    } else if (c === '"' && cell === '') {
      quoted = true;
    } else if (c === delimiter) {
      row.push(cell);
      cell = '';
    } else if (c === '\r' && text[i + 1] === '\n') {
      // CRLF: \n satırı bitirir
    } else if (c === '\n' || c === '\r') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function parseDate(raw) {
  const text = raw.trim();
  if (isValidDate(text)) return text;
  const m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(text); // Excel'in yeniden yazdığı biçim
  if (!m) return null;
  const iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return isValidDate(iso) ? iso : null;
}

function parseTime(raw) {
  const text = raw.trim();
  if (text === '') return { ok: true, value: null };
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(text);
  if (!m) return { ok: false };
  const iso = `${m[1].padStart(2, '0')}:${m[2]}`;
  return isValidTime(iso) ? { ok: true, value: iso } : { ok: false };
}

export function fromCsv(input) {
  const text = String(input ?? '').replace(/^﻿/, '');
  if (Buffer.byteLength(text) > MAX_CSV_BYTES) throw new Error('CSV dosyası çok büyük.');
  const firstLine = text.split('\n', 1)[0];
  const semi = (firstLine.match(/;/g) || []).length;
  const comma = (firstLine.match(/,/g) || []).length;
  const delimiter = semi >= comma && semi > 0 ? ';' : ',';

  const rows = [];
  let invalid = 0;
  let first = true;
  for (const cells of parseRows(text, delimiter)) {
    if (cells.length === 1 && cells[0].trim() === '') continue;
    if (first) {
      first = false;
      if (cells[0].trim().toLocaleLowerCase('tr') === HEADER[0]) continue;
    }
    if (rows.length + invalid >= MAX_ITEMS) throw new Error(`Dosyada çok fazla satır var (en çok ${MAX_ITEMS}).`);
    if (cells.length < 3) {
      invalid += 1;
      continue;
    }
    const date = parseDate(cells[0]);
    const time = parseTime(cells[1]);
    let title = cells[2];
    if (PREFIXED.test(title)) title = title.slice(1);
    title = sanitizeTitle(title);
    if (!date || !time.ok || !title) {
      invalid += 1;
      continue;
    }
    const done = TRUE_WORDS.has((cells[3] || '').trim().toLocaleLowerCase('tr'));
    rows.push({ date, time: time.value, title, done });
  }
  return { rows, invalid };
}
