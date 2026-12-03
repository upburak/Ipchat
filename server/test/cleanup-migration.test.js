// file_cleaned_at sütunu ve temizlik tabloları olmayan (0.6.8 ve öncesi, mesajlı) veritabanında göç.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { migrate } from '../src/migrate.js';

function oldDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL, pin_hash TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')),
      status TEXT NOT NULL DEFAULT 'active', is_admin INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE group_members (group_id INTEGER NOT NULL, user_id INTEGER NOT NULL,
      joined_message_id INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (group_id, user_id));
    CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, sender_id INTEGER NOT NULL REFERENCES users(id),
      recipient_type TEXT NOT NULL CHECK (recipient_type IN ('user', 'group')), recipient_id INTEGER NOT NULL,
      body TEXT, file_url TEXT, file_name TEXT, file_type TEXT, file_size INTEGER,
      kind TEXT NOT NULL DEFAULT 'message' CHECK (kind IN ('message', 'system')), reply_to_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')));
    CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    INSERT INTO users (username, password_hash, is_admin) VALUES ('ali', 'x', 1), ('veli', 'x', 0);
    INSERT INTO messages (sender_id, recipient_type, recipient_id, body, file_url) VALUES
      (1, 'user', 2, 'a', '/uploads/${'a'.repeat(32)}.pdf'), (2, 'user', 1, 'b', NULL);
  `);
  return db;
}

test('göç: file_cleaned_at eklenir (eski satırlar NULL), tablolar kurulur, satırlar korunur', () => {
  const db = oldDb();
  migrate(db);
  const cols = db.prepare('PRAGMA table_info(messages)').all().map((c) => c.name);
  assert.ok(cols.includes('file_cleaned_at'));
  assert.deepEqual(db.prepare('SELECT file_cleaned_at AS c FROM messages ORDER BY id').all().map((x) => x.c), [null, null]);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM messages').get().n, 2);
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name);
  assert.ok(tables.includes('cleanup_proposals'));
  assert.ok(tables.includes('cleanup_approvals'));
  const pcols = db.prepare('PRAGMA table_info(cleanup_proposals)').all().map((c) => c.name);
  for (const c of ['id', 'conv_key', 'created_at', 'status', 'message_ids_json', 'file_count', 'total_bytes', 'oldest_at']) {
    assert.ok(pcols.includes(c), c);
  }
  const acols = db.prepare('PRAGMA table_info(cleanup_approvals)').all().map((c) => c.name);
  for (const c of ['proposal_id', 'user_id', 'approved_at']) assert.ok(acols.includes(c), c);
});

test('göç iki kez çalışınca bozulmaz; dolu değerler ve teklifler korunur', () => {
  const db = oldDb();
  migrate(db);
  db.prepare("UPDATE messages SET file_cleaned_at = '2026-01-01 00:00:00' WHERE id = 1").run();
  db.prepare(
    "INSERT INTO cleanup_proposals (conv_key, created_at, status, message_ids_json, file_count, total_bytes, oldest_at) VALUES ('user:1:2', '2026-01-01 00:00:00', 'open', '[1]', 1, 10, '2025-01-01 00:00:00')"
  ).run();
  db.prepare("INSERT INTO cleanup_approvals (proposal_id, user_id, approved_at) VALUES (1, 1, '2026-01-02 00:00:00')").run();
  migrate(db);
  assert.equal(db.prepare('SELECT file_cleaned_at AS c FROM messages WHERE id = 1').get().c, '2026-01-01 00:00:00');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM cleanup_proposals').get().n, 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM cleanup_approvals').get().n, 1);
});

test('aynı kullanıcı aynı teklifi iki kez onaylayamaz (birincil anahtar)', () => {
  const db = oldDb();
  migrate(db);
  db.prepare("INSERT INTO cleanup_proposals (conv_key, created_at, status, message_ids_json, file_count, total_bytes, oldest_at) VALUES ('user:1:2', 'x', 'open', '[1]', 1, 1, 'x')").run();
  db.prepare("INSERT INTO cleanup_approvals (proposal_id, user_id, approved_at) VALUES (1, 1, 'x')").run();
  assert.throws(() => db.prepare("INSERT INTO cleanup_approvals (proposal_id, user_id, approved_at) VALUES (1, 1, 'y')").run());
});

test('göç: lower(file_url) ifade dizini kurulur ve temizlik sorguları onu kullanır (tüm tablo taraması yok)', () => {
  const db = oldDb();
  migrate(db);
  migrate(db); // ikinci çalıştırma bozulmaz
  const idx = db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_messages_file_url_lower'").get();
  assert.ok(idx);
  const plan = (sql) => db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(`/uploads/${'a'.repeat(32)}.pdf`).map((r) => r.detail).join(' | ');
  assert.match(plan('SELECT id FROM messages WHERE lower(file_url) = lower(?)'), /idx_messages_file_url_lower/);
  assert.match(plan('SELECT id, created_at FROM messages WHERE lower(file_url) = ?'), /idx_messages_file_url_lower/);
  assert.doesNotMatch(plan('SELECT id FROM messages WHERE lower(file_url) = lower(?)'), /SCAN messages(?! USING)/);
});

test('göç: eski (skipped içermeyen) teklif tablosu yeniden kurulur; teklifler ve onaylar korunur, skipped yazılabilir', () => {
  const db = oldDb();
  db.exec(`
    CREATE TABLE cleanup_proposals (id INTEGER PRIMARY KEY AUTOINCREMENT, conv_key TEXT NOT NULL, created_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'approved', 'done')),
      message_ids_json TEXT NOT NULL, file_count INTEGER NOT NULL, total_bytes INTEGER NOT NULL, oldest_at TEXT NOT NULL);
    CREATE TABLE cleanup_approvals (proposal_id INTEGER NOT NULL REFERENCES cleanup_proposals(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL, approved_at TEXT NOT NULL, PRIMARY KEY (proposal_id, user_id));
    INSERT INTO cleanup_proposals (conv_key, created_at, status, message_ids_json, file_count, total_bytes, oldest_at)
      VALUES ('user:1:2', 'x', 'approved', '[1]', 1, 10, 'y');
    INSERT INTO cleanup_approvals VALUES (1, 1, 'z'), (1, 2, 'z');
  `);
  db.exec('PRAGMA foreign_keys = ON');
  migrate(db);
  assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1, 'yabancı anahtarlar eski haline döner');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM cleanup_approvals').get().n, 2, 'onay satırları cascade ile silinmedi');
  assert.equal(db.prepare('SELECT status FROM cleanup_proposals WHERE id = 1').get().status, 'approved');
  db.prepare("UPDATE cleanup_proposals SET status = 'skipped' WHERE id = 1").run();
  assert.equal(db.prepare('SELECT status FROM cleanup_proposals WHERE id = 1').get().status, 'skipped');
  assert.throws(() => db.prepare("UPDATE cleanup_proposals SET status = 'bogus' WHERE id = 1").run());
  migrate(db); // ikinci çalıştırma yeniden kurmaz
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM cleanup_approvals').get().n, 2);
});
