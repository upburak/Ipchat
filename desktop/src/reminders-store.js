// Hatırlatıcı deposu: kullanıcı verisi klasöründe reminders.json (atomik yazım, bozuk dosyada üzerine yazmama).
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { MAX_ITEMS, isValidDate, isValidTime, normalizeEntry, sanitizeTitle } from './reminders-core.js';

export { MAX_ITEMS };
const FILE = 'reminders.json';
const LIMIT_MESSAGE = `Hatırlatıcı sayısı en çok ${MAX_ITEMS} olabilir.`;

function cleanItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.id !== 'string' || !raw.id) return null;
  if (!isValidDate(raw.date)) return null;
  const time = raw.time === undefined || raw.time === null ? null : raw.time;
  if (time !== null && !isValidTime(time)) return null;
  const title = sanitizeTitle(raw.title);
  if (!title) return null;
  const notifiedAt = Number.isFinite(raw.notifiedAt) ? raw.notifiedAt : null;
  return { id: raw.id, date: raw.date, time, title, done: raw.done === true, notifiedAt };
}

const keyOf = (it) => `${it.date}|${it.time || ''}|${it.title.toLocaleLowerCase('tr')}`;

export function createReminderStore({ dir, now = Date.now, idGen = randomUUID }) {
  const file = path.join(dir, FILE);
  let items = [];
  let recoveredFrom = null;

  function load() {
    if (!fs.existsSync(file)) return;
    let parsed = null;
    try {
      parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      parsed = null;
    }
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && parsed.version === 1 && Array.isArray(parsed.items)) {
      const seen = new Set();
      for (const raw of parsed.items) {
        const item = cleanItem(raw);
        if (!item || seen.has(item.id)) continue;
        seen.add(item.id);
        items.push(item);
        if (items.length >= MAX_ITEMS) break;
      }
      return;
    }
    // Bozuk ya da bilinmeyen biçim: üzerine yazma, kenara al (veri kaybı olmasın).
    const aside = `${FILE}.bozuk-${now()}`;
    fs.renameSync(file, path.join(dir, aside));
    recoveredFrom = aside;
  }

  function commit(next) {
    fs.mkdirSync(dir, { recursive: true });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, items: next }, null, 2));
    fs.renameSync(tmp, file);
    items = next;
  }

  load();

  const copy = (it) => ({ ...it });
  const findIndex = (id) => items.findIndex((it) => it.id === id);

  return {
    recoveredFrom,
    list: () => items.map(copy),
    listForDay(date) {
      const day = items.filter((it) => it.date === date).map(copy);
      return [...day.filter((it) => it.time).sort((a, b) => a.time.localeCompare(b.time)), ...day.filter((it) => !it.time)];
    },
    daysWithItems(month) {
      const out = {};
      for (const it of items) if (it.date.startsWith(`${month}-`)) out[it.date] = (out[it.date] || 0) + 1;
      return out;
    },
    add(entry) {
      const norm = normalizeEntry(entry);
      if (items.length >= MAX_ITEMS) throw new Error(LIMIT_MESSAGE);
      const item = { id: idGen(), ...norm, done: false, notifiedAt: null };
      commit([...items, item]);
      return copy(item);
    },
    update(id, patch = {}) {
      const i = findIndex(id);
      if (i < 0) return false;
      const cur = items[i];
      const norm = normalizeEntry({
        date: patch.date !== undefined ? patch.date : cur.date,
        time: patch.time !== undefined ? patch.time : cur.time,
        title: patch.title !== undefined ? patch.title : cur.title,
      });
      const moved = norm.date !== cur.date || norm.time !== cur.time;
      const next = items.slice();
      next[i] = { ...cur, ...norm, notifiedAt: moved ? null : cur.notifiedAt };
      commit(next);
      return true;
    },
    setDone(id, done) {
      const i = findIndex(id);
      if (i < 0) return false;
      const next = items.slice();
      next[i] = { ...items[i], done: done === true };
      commit(next);
      return true;
    },
    remove(id) {
      const i = findIndex(id);
      if (i < 0) return false;
      commit(items.filter((it) => it.id !== id));
      return true;
    },
    markNotified(ids, ts) {
      const set = new Set(ids);
      commit(items.map((it) => (set.has(it.id) ? { ...it, notifiedAt: ts } : it)));
    },
    importRows(rows) {
      const seen = new Set(items.map(keyOf));
      const fresh = [];
      let duplicates = 0;
      let invalid = 0;
      for (const row of Array.isArray(rows) ? rows : []) {
        let norm;
        try {
          norm = normalizeEntry(row);
        } catch {
          invalid += 1;
          continue;
        }
        const candidate = { ...norm };
        if (seen.has(keyOf(candidate))) {
          duplicates += 1;
          continue;
        }
        seen.add(keyOf(candidate));
        fresh.push({ id: idGen(), ...norm, done: row.done === true, notifiedAt: null });
      }
      if (items.length + fresh.length > MAX_ITEMS) throw new Error(LIMIT_MESSAGE);
      if (fresh.length) commit([...items, ...fresh]);
      return { added: fresh.length, duplicates, invalid };
    },
  };
}
