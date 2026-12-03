import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { migrate } from '../src/migrate.js';

// 0.6.7 ve öncesi şema: status CHECK'i 'deleted' içermez; profil sütunları yoktur.
function oldDb() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec(`
    CREATE TABLE users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      pin_hash TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','pending','rejected','disabled')),
      is_admin INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE devices (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, device_token TEXT NOT NULL UNIQUE, failed_attempts INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE);
    CREATE TABLE groups (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, created_by INTEGER NOT NULL REFERENCES users(id));
    CREATE TABLE group_members (group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, joined_message_id INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (group_id, user_id));
    CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, sender_id INTEGER NOT NULL REFERENCES users(id), recipient_type TEXT NOT NULL, recipient_id INTEGER NOT NULL, body TEXT, file_size INTEGER, kind TEXT NOT NULL DEFAULT 'message');
    CREATE TABLE read_state (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, kind TEXT NOT NULL, peer_id INTEGER NOT NULL, last_read_id INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, kind, peer_id));
  `);
  db.prepare("INSERT INTO users (username, password_hash, status, is_admin) VALUES ('ali', 'h1', 'active', 1)").run();
  db.prepare("INSERT INTO users (username, password_hash, pin_hash, status) VALUES ('veli', 'h2', 'p2', 'disabled')").run();
  db.prepare("INSERT INTO devices (user_id, device_token) VALUES (1, 'dev')").run();
  db.prepare("INSERT INTO sessions (token, user_id) VALUES ('tok', 1)").run();
  db.prepare("INSERT INTO groups (name, created_by) VALUES ('g', 1)").run();
  db.prepare('INSERT INTO group_members (group_id, user_id) VALUES (1, 1)').run();
  db.prepare("INSERT INTO messages (sender_id, recipient_type, recipient_id, body) VALUES (2, 'user', 1, 'selam')").run();
  db.prepare("INSERT INTO read_state (user_id, kind, peer_id, last_read_id) VALUES (1, 'user', 2, 1)").run();
  return db;
}

test('migrate adds display_name, title and avatar_url (all NULL for existing users)', () => {
  const db = oldDb();
  migrate(db);
  const cols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  for (const c of ['display_name', 'title', 'avatar_url']) assert.ok(cols.includes(c), c);
  const rows = db.prepare('SELECT display_name, title, avatar_url FROM users').all();
  assert.deepEqual(rows.map((r) => [r.display_name, r.title, r.avatar_url]), [[null, null, null], [null, null, null]]);
});

test("migrate widens the status CHECK so 'deleted' is allowed, keeping every row and related table", () => {
  const db = oldDb();
  migrate(db);
  db.prepare("UPDATE users SET status = 'deleted' WHERE id = 2").run();
  assert.equal(db.prepare('SELECT status FROM users WHERE id = 2').get().status, 'deleted');
  assert.throws(() => db.prepare("UPDATE users SET status = 'bogus' WHERE id = 2").run());

  const u = db.prepare('SELECT id, username, password_hash, pin_hash, is_admin FROM users ORDER BY id').all();
  assert.deepEqual(
    u.map((r) => [r.id, r.username, r.password_hash, r.pin_hash, r.is_admin]),
    [[1, 'ali', 'h1', null, 1], [2, 'veli', 'h2', 'p2', 0]]
  );
  // Yeniden kurma bağımlı tabloları (ON DELETE CASCADE) silmemeli.
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sessions').get().n, 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM devices').get().n, 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM group_members').get().n, 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM read_state').get().n, 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM messages').get().n, 1);
  // Yabancı anahtarlar yeniden açık ve yeni tabloya işliyor.
  assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
  assert.throws(() => db.prepare("INSERT INTO sessions (token, user_id) VALUES ('x', 999)").run());
  // cascade hâlâ çalışıyor
  db.prepare("INSERT INTO users (username, password_hash) VALUES ('can', 'h3')").run();
  db.prepare("INSERT INTO sessions (token, user_id) VALUES ('t3', 3)").run();
  db.prepare('DELETE FROM users WHERE id = 3').run();
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sessions WHERE token = 't3'").get().n, 0);
});

test('migrate is idempotent (second run changes nothing, no rebuild)', () => {
  const db = oldDb();
  migrate(db);
  const sql1 = db.prepare("SELECT sql FROM sqlite_master WHERE name = 'users'").get().sql;
  migrate(db);
  migrate(db);
  const sql2 = db.prepare("SELECT sql FROM sqlite_master WHERE name = 'users'").get().sql;
  assert.equal(sql2, sql1);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM users').get().n, 2);
});

test('migrate restores foreign_keys to its previous setting (off stays off)', () => {
  const db = oldDb();
  db.exec('PRAGMA foreign_keys = OFF');
  migrate(db);
  assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys, 0);
});

test("a fresh legacy table without status gets a CHECK that already allows 'deleted'", () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, pin_hash TEXT)');
  db.prepare("INSERT INTO users (username, password_hash) VALUES ('a', 'x')").run();
  migrate(db);
  db.prepare("UPDATE users SET status = 'deleted' WHERE id = 1").run();
  assert.equal(db.prepare('SELECT status FROM users').get().status, 'deleted');
});
