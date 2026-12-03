import { ensureUnreadBaseline } from './unread-baseline.js';

// Eski veritabanlarında status CHECK'i 'deleted' (mezar taşı) içermez. SQLite CHECK'i değiştiremez;
// tablo yeniden kurulur. Yabancı anahtarlar kapalıyken yapılır (açıkken DROP TABLE, ON DELETE CASCADE ile
// oturum/cihaz/üyelik satırlarını silerdi). Kullanıcı sütunlarının tamamı ve sırası korunur.
function allowDeletedStatus(db) {
  const row = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'").get();
  if (!row || row.sql.includes("'deleted'")) return;

  const fkWasOn = db.prepare('PRAGMA foreign_keys').get().foreign_keys === 1;
  db.exec('PRAGMA foreign_keys = OFF');
  try {
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec('DROP TABLE IF EXISTS users_new');
      db.exec(`CREATE TABLE users_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        pin_hash TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        status TEXT NOT NULL DEFAULT 'active'
          CHECK (status IN ('active','pending','rejected','disabled','deleted')),
        is_admin INTEGER NOT NULL DEFAULT 0,
        display_name TEXT,
        title TEXT,
        avatar_url TEXT
      )`);
      db.exec(`INSERT INTO users_new
        (id, username, password_hash, pin_hash, created_at, status, is_admin, display_name, title, avatar_url)
        SELECT id, username, password_hash, pin_hash, created_at, status, is_admin, display_name, title, avatar_url
        FROM users`);
      db.exec('DROP TABLE users');
      db.exec('ALTER TABLE users_new RENAME TO users');
      if (db.prepare('PRAGMA foreign_key_check').all().length > 0) {
        throw new Error('Kullanıcı tablosu yeniden kurulurken yabancı anahtar tutarsızlığı bulundu');
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  } finally {
    if (fkWasOn) db.exec('PRAGMA foreign_keys = ON');
  }
}

export function migrate(db) {
  const columns = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);

  if (!columns.includes('status')) {
    db.exec(
      `ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'active'
       CHECK (status IN ('active','pending','rejected','disabled','deleted'))`
    );
  }
  if (!columns.includes('is_admin')) {
    db.exec('ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0');
  }

  // Profil (tasarım 2026-12-03): giriş adı sabit, görünen ad/ünvan/resim ayrı ve NULL'lanabilir.
  for (const col of ['display_name', 'title', 'avatar_url']) {
    if (!db.prepare('PRAGMA table_info(users)').all().some((c) => c.name === col)) {
      db.exec(`ALTER TABLE users ADD COLUMN ${col} TEXT`);
    }
  }
  allowDeletedStatus(db);

  const deviceColumns = db.prepare('PRAGMA table_info(devices)').all().map((c) => c.name);
  if (deviceColumns.length > 0 && !deviceColumns.includes('failed_attempts')) {
    db.exec('ALTER TABLE devices ADD COLUMN failed_attempts INTEGER NOT NULL DEFAULT 0');
  }

  const messageColumns = db.prepare('PRAGMA table_info(messages)').all().map((c) => c.name);
  if (messageColumns.length > 0 && !messageColumns.includes('file_size')) {
    db.exec('ALTER TABLE messages ADD COLUMN file_size INTEGER');
  }
  // Grup bilgi satırı ("Burki, Ali'yi gruba ekledi") için; mevcut satırlar sıradan mesaj kalır.
  if (messageColumns.length > 0 && !messageColumns.includes('kind')) {
    db.exec(
      `ALTER TABLE messages ADD COLUMN kind TEXT NOT NULL DEFAULT 'message'
       CHECK (kind IN ('message', 'system'))`
    );
  }

  // Yanıtla/alıntıla (tasarım 2026-12-03): yabancı anahtar YOK; tutarlılık kodda (server/src/reply.js).
  if (messageColumns.length > 0 && !messageColumns.includes('reply_to_id')) {
    db.exec('ALTER TABLE messages ADD COLUMN reply_to_id INTEGER');
  }

  // Sonradan eklenen üye bu numaraya kadarki grup mesajlarını görmez; mevcut üyeler 0 = her şeyi görür.
  const memberColumns = db.prepare('PRAGMA table_info(group_members)').all().map((c) => c.name);
  if (memberColumns.length > 0 && !memberColumns.includes('joined_message_id')) {
    db.exec('ALTER TABLE group_members ADD COLUMN joined_message_id INTEGER NOT NULL DEFAULT 0');
  }

  const hasAdmin = db.prepare('SELECT 1 FROM users WHERE is_admin = 1 LIMIT 1').get();
  if (!hasAdmin) {
    db.exec('UPDATE users SET is_admin = 1 WHERE id = (SELECT MIN(id) FROM users)');
  }

  ensureUnreadBaseline(db);
}
