// reply_to_id sütunu olmayan (0.6.8 ve öncesi, mesajlı) veritabanında göç.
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
      kind TEXT NOT NULL DEFAULT 'message' CHECK (kind IN ('message', 'system')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')));
    CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    INSERT INTO users (username, password_hash, is_admin) VALUES ('ali', 'x', 1), ('veli', 'x', 0);
    INSERT INTO messages (sender_id, recipient_type, recipient_id, body) VALUES (1, 'user', 2, 'a'), (2, 'user', 1, 'b');
  `);
  return db;
}

test('göç: reply_to_id eklenir, eski satırlar NULL kalır, satır sayısı korunur', () => {
  const db = oldDb();
  migrate(db);
  const cols = db.prepare('PRAGMA table_info(messages)').all().map((c) => c.name);
  assert.ok(cols.includes('reply_to_id'));
  assert.deepEqual(db.prepare('SELECT reply_to_id AS r FROM messages ORDER BY id').all().map((x) => x.r), [null, null]);
  db.prepare("INSERT INTO messages (sender_id, recipient_type, recipient_id, body, reply_to_id) VALUES (1, 'user', 2, 'c', 1)").run();
  assert.equal(db.prepare('SELECT reply_to_id AS r FROM messages WHERE id = 3').get().r, 1);
});

test('göç iki kez çalışınca bozulmaz, reply_to_id değerleri korunur', () => {
  const db = oldDb();
  migrate(db);
  db.prepare('UPDATE messages SET reply_to_id = 1 WHERE id = 2').run();
  migrate(db);
  assert.equal(db.prepare('SELECT reply_to_id AS r FROM messages WHERE id = 2').get().r, 1);
});
