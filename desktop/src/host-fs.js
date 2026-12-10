// PC klasörü ajanının dosya işlemleri (tasarım 2026-12-09 §12). Saf Node, Electron'a bağlı değil, testli.
// Güvenlik: yalnızca sunulan klasörün DOĞRUDAN içindeki düz dosyalar; yol ayırıcı, "..", NUL ve sembolik bağ reddedilir.
import fs from 'node:fs';
import path from 'node:path';

export const MAX_BYTES = 200 * 1024 * 1024; // sunucu klasörüyle aynı
export const CHUNK_MAX = 512 * 1024;
const NAME_MAX = 200;
const TMP_PREFIX = '.ipchat-tmp-';
const TMP_ID = /^[0-9a-f]{32}$/;

// Güvenli dosya adı ya da null.
export function cleanName(name) {
  if (typeof name !== 'string' || name === '' || name === '.' || name === '..') return null;
  if ([...name].length > NAME_MAX || /[\\/\0:]/.test(name) || name.startsWith(TMP_PREFIX)) return null;
  return name;
}

const fail = (msg) => {
  throw new Error(msg);
};

// Kök gerçek bir klasör olmalı (kendisi sembolik bağ olamaz).
function checkRoot(root) {
  const st = fs.lstatSync(root);
  if (!st.isDirectory() || st.isSymbolicLink()) fail('Klasör geçersiz');
}

// Kökteki düz dosyanın yolu; yoksa/sembolik bağsa/dosya değilse hata.
function filePath(root, name) {
  checkRoot(root);
  const clean = cleanName(name);
  if (!clean) fail('Dosya adı geçersiz');
  const p = path.join(root, clean);
  const st = fs.lstatSync(p);
  if (!st.isFile() || st.isSymbolicLink()) fail('Dosya bulunamadı');
  return p;
}

export function listDir(root) {
  try {
    checkRoot(root);
  } catch {
    return [];
  }
  const out = [];
  for (const e of fs.readdirSync(root, { withFileTypes: true })) {
    if (!e.isFile() || e.isSymbolicLink() || !cleanName(e.name)) continue;
    out.push({ name: e.name, size: fs.statSync(path.join(root, e.name)).size });
  }
  return out;
}

// Kökteki alt klasör sayısı: alt klasörler listelenmez/erişilmez, arayüz bunu not olarak söyler.
export function countDirs(root) {
  try {
    checkRoot(root);
    return fs.readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.isSymbolicLink()).length;
  } catch {
    return 0;
  }
}

export function readChunk(root, name, offset, length) {
  const p = filePath(root, name);
  const off = Number.isInteger(offset) && offset >= 0 ? offset : fail('Konum geçersiz');
  const len = Math.min(CHUNK_MAX, Number.isInteger(length) && length > 0 ? length : fail('Uzunluk geçersiz'));
  const fd = fs.openSync(p, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    const buf = Buffer.alloc(Math.max(0, Math.min(len, size - off)));
    if (buf.length) fs.readSync(fd, buf, 0, buf.length, off);
    return { data: buf, size };
  } finally {
    fs.closeSync(fd);
  }
}

const tmpPath = (root, tmpId) => {
  if (typeof tmpId !== 'string' || !TMP_ID.test(tmpId)) fail('Geçici kimlik geçersiz');
  return path.join(root, `${TMP_PREFIX}${tmpId}`);
};

// Parçalar sırayla gelir: konum, o ana kadar yazılan boyuta eşit olmalı.
export function writeChunk(root, tmpId, offset, data) {
  checkRoot(root);
  const p = tmpPath(root, tmpId);
  const buf = Buffer.from(data);
  const have = fs.existsSync(p) ? fs.lstatSync(p).size : 0;
  if (offset !== have) fail('Parça sırası bozuk');
  if (have + buf.length > MAX_BYTES) {
    fs.rmSync(p, { force: true });
    fail('Dosya çok büyük');
  }
  fs.appendFileSync(p, buf);
}

// Geçici dosyayı son adına taşır. Aynı ad (büyük/küçük harf farksız) varsa overwrite değilse "ad (2).uzantı"; sembolik bağa asla yazılmaz.
export function commitWrite(root, tmpId, name, overwrite) {
  checkRoot(root);
  const p = tmpPath(root, tmpId);
  const clean = cleanName(name) ?? fail('Dosya adı geçersiz');
  if (!fs.existsSync(p)) fail('Geçici dosya yok');
  const existing = new Map(fs.readdirSync(root, { withFileTypes: true }).map((e) => [e.name.toLowerCase(), e]));
  const isPlain = (n) => {
    const e = existing.get(n.toLowerCase());
    return e && e.isFile() && !e.isSymbolicLink();
  };
  let final = clean;
  if (existing.has(final.toLowerCase()) && !(overwrite && isPlain(final))) {
    const ext = path.extname(clean);
    const baseName = ext && ext.length <= 11 ? clean.slice(0, -ext.length) : clean;
    const suffix = ext && ext.length <= 11 ? ext : '';
    for (let n = 2; existing.has(final.toLowerCase()); n++) final = `${baseName} (${n})${suffix}`;
  }
  const dest = path.join(root, existing.get(final.toLowerCase())?.name ?? final);
  fs.renameSync(p, dest);
  return { name: path.basename(dest), size: fs.statSync(dest).size };
}

export function abortWrite(root, tmpId) {
  fs.rmSync(tmpPath(root, tmpId), { force: true });
}

export function removeFile(root, name) {
  fs.unlinkSync(filePath(root, name));
}
