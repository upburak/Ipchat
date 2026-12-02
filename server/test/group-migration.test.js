// 0.6.5 ve öncesinden gelen (kind / joined_message_id sütunu olmayan, mesajlı) veritabanında göç.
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
    CREATE TABLE groups (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL,
      created_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (datetime('now')));
    CREATE TABLE group_members (group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, PRIMARY KEY (group_id, user_id));
    CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, sender_id INTEGER NOT NULL REFERENCES users(id),
      recipient_type TEXT NOT NULL CHECK (recipient_type IN ('user', 'group')), recipient_id INTEGER NOT NULL,
      body TEXT, file_url TEXT, file_name TEXT, file_type TEXT, file_size INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')));
    CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    INSERT INTO meta (key, value) VALUES ('unread_baseline_id', '1');
    INSERT INTO users (username, password_hash, is_admin) VALUES ('ali', 'x', 1), ('veli', 'x', 0);
    INSERT INTO groups (name, created_by) VALUES ('ekip', 1);
    INSERT INTO group_members (group_id, user_id) VALUES (1, 1), (1, 2);
    INSERT INTO messages (sender_id, recipient_type, recipient_id, body) VALUES (1, 'group', 1, 'a'), (2, 'group', 1, 'b'), (1, 'user', 2, 'c');
  `);
  return db;
}

test('göç: eski veritabanına kind ve joined_message_id eklenir, mevcut satırlar eski davranışta kalır', () => {
  const db = oldDb();
  migrate(db);
  assert.deepEqual(db.prepare('SELECT kind FROM messages ORDER BY id').all().map((r) => r.kind), ['message', 'message', 'message']);
  assert.deepEqual(db.prepare('SELECT joined_message_id AS j FROM group_members').all().map((r) => r.j), [0, 0]);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM messages').get().n, 3);
  assert.equal(db.prepare("SELECT value FROM meta WHERE key = 'unread_baseline_id'").get().value, '1');
  // yeni satırlar varsayılanı alır
  db.prepare("INSERT INTO messages (sender_id, recipient_type, recipient_id, body) VALUES (1, 'user', 2, 'd')").run();
  assert.equal(db.prepare('SELECT kind FROM messages ORDER BY id DESC LIMIT 1').get().kind, 'message');
});

test('göç iki kez çalışınca bozulmaz (idempotent), kind değerleri korunur', () => {
  const db = oldDb();
  migrate(db);
  db.prepare("UPDATE messages SET kind = 'system' WHERE id = 2").run();
  db.prepare('UPDATE group_members SET joined_message_id = 5 WHERE user_id = 2').run();
  migrate(db);
  assert.equal(db.prepare('SELECT kind FROM messages WHERE id = 2').get().kind, 'system');
  assert.equal(db.prepare('SELECT joined_message_id AS j FROM group_members WHERE user_id = 2').get().j, 5);
});

test('göç: kind yalnızca message ya da system olabilir', () => {
  const db = oldDb();
  migrate(db);
  assert.throws(() => db.prepare("INSERT INTO messages (sender_id, recipient_type, recipient_id, body, kind) VALUES (1, 'user', 2, 'x', 'baska')").run());
});
