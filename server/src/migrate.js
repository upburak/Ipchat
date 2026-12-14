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

// Dosya temizliği teklifinin son durumları: 'skipped' (teklif sonrası dosya yeniden iletildi, silinmedi) sonradan
// eklendi. CHECK değiştirilemediği için eski tablo yeniden kurulur; onay satırları (ON DELETE CASCADE) korunur
// (yabancı anahtarlar kapalıyken, allowDeletedStatus ile aynı yöntem).
function allowSkippedProposals(db) {
  const row = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'cleanup_proposals'").get();
  if (!row || row.sql.includes("'skipped'")) return;
  const fkWasOn = db.prepare('PRAGMA foreign_keys').get().foreign_keys === 1;
  db.exec('PRAGMA foreign_keys = OFF');
  try {
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec('DROP TABLE IF EXISTS cleanup_proposals_new');
      db.exec(`CREATE TABLE cleanup_proposals_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        conv_key TEXT NOT NULL,
        created_at TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'approved', 'done', 'skipped')),
        message_ids_json TEXT NOT NULL,
        file_count INTEGER NOT NULL,
        total_bytes INTEGER NOT NULL,
        oldest_at TEXT NOT NULL
      )`);
      db.exec(`INSERT INTO cleanup_proposals_new (id, conv_key, created_at, status, message_ids_json, file_count, total_bytes, oldest_at)
        SELECT id, conv_key, created_at, status, message_ids_json, file_count, total_bytes, oldest_at FROM cleanup_proposals`);
      db.exec('DROP TABLE cleanup_proposals');
      db.exec('ALTER TABLE cleanup_proposals_new RENAME TO cleanup_proposals');
      if (db.prepare('PRAGMA foreign_key_check').all().length > 0) {
        throw new Error('Temizlik teklifi tablosu yeniden kurulurken yabancı anahtar tutarsızlığı bulundu');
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

  // Kullanıcı durumu (tasarım 2026-12-09): allowDeletedStatus tabloyu yeniden kurabildiği için ondan SONRA.
  for (const col of ['status_key', 'status_text', 'status_day']) {
    if (!db.prepare('PRAGMA table_info(users)').all().some((c) => c.name === col)) {
      db.exec(`ALTER TABLE users ADD COLUMN ${col} TEXT`);
    }
  }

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

  // Dosya temizliği (tasarım 2026-12-03): temizlenen dosyanın mesajında ad/tür/boyut kalır, bu işaret yazılır.
  if (messageColumns.length > 0 && !messageColumns.includes('file_cleaned_at')) {
    db.exec('ALTER TABLE messages ADD COLUMN file_cleaned_at TEXT');
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS cleanup_proposals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conv_key TEXT NOT NULL,
      created_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'approved', 'done', 'skipped')),
      message_ids_json TEXT NOT NULL,
      file_count INTEGER NOT NULL,
      total_bytes INTEGER NOT NULL,
      oldest_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS cleanup_approvals (
      proposal_id INTEGER NOT NULL REFERENCES cleanup_proposals(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL,
      approved_at TEXT NOT NULL,
      PRIMARY KEY (proposal_id, user_id)
    );
  `);
  allowSkippedProposals(db);
  // Temizlik sorguları dosya adresini büyük/küçük harfe duyarsız karşılaştırır (lower(file_url)); ifade dizini
  // onları adres başına tüm tabloyu taramaktan kurtarır (100 bin mesajda dakikalar yerine milisaniyeler).
  if (messageColumns.includes('file_url')) {
    db.exec('CREATE INDEX IF NOT EXISTS idx_messages_file_url_lower ON messages (lower(file_url))');
  }

  // Sonradan eklenen üye bu numaraya kadarki grup mesajlarını görmez; mevcut üyeler 0 = her şeyi görür.
  const memberColumns = db.prepare('PRAGMA table_info(group_members)').all().map((c) => c.name);
  if (memberColumns.length > 0 && !memberColumns.includes('joined_message_id')) {
    db.exec('ALTER TABLE group_members ADD COLUMN joined_message_id INTEGER NOT NULL DEFAULT 0');
  }

  // Ortak klasörler (tasarım 2026-12-09). folder_access.user_id 0 = herkes, bu yüzden yabancı anahtar YOK;
  // silinen kullanıcının satırları kodda temizlenir (admin.js). folder_log'da kullanıcı adı kopyalanır.
  db.exec(`
    CREATE TABLE IF NOT EXISTS shared_folders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_shared_folders_name ON shared_folders (lower(name));
    CREATE TABLE IF NOT EXISTS folder_access (
      folder_id INTEGER NOT NULL REFERENCES shared_folders(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL,
      level TEXT NOT NULL CHECK (level IN ('read', 'write', 'full')),
      PRIMARY KEY (folder_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS folder_files (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      folder_id INTEGER NOT NULL REFERENCES shared_folders(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      name_key TEXT NOT NULL,
      size INTEGER NOT NULL,
      owner_id INTEGER NOT NULL,
      stored_name TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_folder_files_name ON folder_files (folder_id, name_key);
    CREATE TABLE IF NOT EXISTS folder_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      at TEXT NOT NULL DEFAULT (datetime('now')),
      user_id INTEGER,
      username TEXT,
      folder_id INTEGER,
      folder_name TEXT,
      file_name TEXT,
      size INTEGER,
      action TEXT NOT NULL,
      result TEXT NOT NULL CHECK (result IN ('basarili', 'reddedildi', 'basarisiz')),
      reason TEXT
    );
  `);

  // PC klasörleri (tasarım 2026-12-09 §12): host_user_id NULL = sunucu klasörü; host_key ajanın ürettiği klasör kimliği.
  const folderColumns = db.prepare('PRAGMA table_info(shared_folders)').all().map((c) => c.name);
  if (!folderColumns.includes('host_user_id')) {
    db.exec('ALTER TABLE shared_folders ADD COLUMN host_user_id INTEGER');
    db.exec('ALTER TABLE shared_folders ADD COLUMN host_key TEXT');
  }
  // Alt klasörler (tasarım 2026-12-09 §13): dosyanın bulunduğu klasör yolu ('' = kök, 'a/b'); dosya anahtarı (name_key) yolu da kapsar.
  const fileColumns = db.prepare('PRAGMA table_info(folder_files)').all().map((c) => c.name);
  if (!fileColumns.includes('dir')) db.exec("ALTER TABLE folder_files ADD COLUMN dir TEXT NOT NULL DEFAULT ''");
  db.exec(`
    CREATE TABLE IF NOT EXISTS folder_dirs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      folder_id INTEGER NOT NULL REFERENCES shared_folders(id) ON DELETE CASCADE,
      path TEXT NOT NULL,
      path_key TEXT NOT NULL,
      parent TEXT NOT NULL,
      name TEXT NOT NULL,
      owner_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_folder_dirs_path ON folder_dirs (folder_id, path_key);
  `);
  // Klasörü kimin oluşturduğu (eski sunucu klasörlerinde NULL = bilinmiyor; PC klasöründe sahip kullanılır).
  if (!db.prepare('PRAGMA table_info(shared_folders)').all().some((c) => c.name === 'created_by')) {
    db.exec('ALTER TABLE shared_folders ADD COLUMN created_by INTEGER');
  }
  // Klasör kotası (tasarım 2026-12-14 §1): mevcut klasörler de varsayılan 1 GB alır.
  if (!db.prepare('PRAGMA table_info(shared_folders)').all().some((c) => c.name === 'quota_bytes')) {
    db.exec('ALTER TABLE shared_folders ADD COLUMN quota_bytes INTEGER NOT NULL DEFAULT 1073741824');
  }
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_shared_folders_host ON shared_folders (host_user_id, host_key) WHERE host_user_id IS NOT NULL');

  const hasAdmin = db.prepare('SELECT 1 FROM users WHERE is_admin = 1 LIMIT 1').get();
  if (!hasAdmin) {
    db.exec('UPDATE users SET is_admin = 1 WHERE id = (SELECT MIN(id) FROM users)');
  }

  ensureUnreadBaseline(db);
}
