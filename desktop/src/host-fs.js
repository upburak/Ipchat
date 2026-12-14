// PC klasörü ajanının dosya işlemleri (tasarım 2026-12-09 §12). Saf Node, Electron'a bağlı değil, testli.
// Güvenlik: yalnızca sunulan klasörün içindeki düz dosyalar ve gerçek alt klasörler; ad içinde yol ayırıcı, "..", NUL ve sembolik bağ reddedilir.
// Alt klasör yolu ('a/b', kökte '') parça parça yürünür: her parça gerçek klasör olmalı, hiçbiri sembolik bağ olamaz.
import fs from 'node:fs';
import path from 'node:path';

export const MAX_BYTES = 200 * 1024 * 1024; // sunucu klasörüyle aynı
export const CHUNK_MAX = 512 * 1024;
const NAME_MAX = 200;
const DEPTH_MAX = 8;
const TMP_PREFIX = '.ipchat-tmp-';
const TMP_ID = /^[0-9a-f]{32}$/;
const TMP_FILE = /^\.ipchat-tmp-[0-9a-f]{32}$/; // yalnızca ajanın kendi açtığı geçici dosyalar
// Windows: ayrılmış aygıt adları (ardından boşluk/uzantı gelse de, COM¹ gibi üst simgeliler dahil) dosya değil aygıt açar.
const WIN_DEVICE = /^(con|prn|aux|nul|conin\$|conout\$|com[1-9¹²³]|lpt[1-9¹²³])\s*(\.|$)/i;

// Güvenli dosya adı ya da null.
export function cleanName(name) {
  if (typeof name !== 'string' || name === '' || name === '.' || name === '..') return null;
  if ([...name].length > NAME_MAX || /[\\/\0:<>"|?*\x01-\x1f]/.test(name) || name.toLowerCase().startsWith(TMP_PREFIX)) return null;
  // Windows: sondaki nokta/boşluk atılır ve ayrılmış aygıt adları dosya değil aygıt açar; ikisi de başka dosyayla çakışma yolu.
  if (/[. ]$/.test(name) || WIN_DEVICE.test(name)) return null;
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

// Alt klasörün gerçek yolu ('' = kök); yoksa/sembolik bağsa/çok derinse hata.
function dirPath(root, rel = '') {
  checkRoot(root);
  if (rel === '' || rel == null) return root;
  if (typeof rel !== 'string') fail('Klasör yolu geçersiz');
  const parts = rel.split('/');
  if (parts.length > DEPTH_MAX) fail('Klasör yolu geçersiz');
  let p = root;
  for (const part of parts) {
    const clean = cleanName(part);
    if (!clean) fail('Klasör yolu geçersiz');
    p = path.join(p, clean);
    const st = fs.lstatSync(p);
    if (!st.isDirectory() || st.isSymbolicLink()) fail('Klasör bulunamadı');
  }
  return p;
}

// Düz dosyanın yolu; yoksa/sembolik bağsa/dosya değilse hata.
function filePath(root, name, rel = '') {
  const base = dirPath(root, rel);
  const clean = cleanName(name);
  if (!clean) fail('Dosya adı geçersiz');
  const p = path.join(base, clean);
  const st = fs.lstatSync(p);
  if (!st.isFile() || st.isSymbolicLink()) fail('Dosya bulunamadı');
  return p;
}

export function listDir(root, rel = '') {
  const base = dirPath(root, rel); // okunamıyorsa hata: sunucu boş liste sanıp kayıtları silmesin
  const out = [];
  for (const e of fs.readdirSync(base, { withFileTypes: true })) {
    // Yarım kalmış yüklemelerin 1 saatten eski geçici dosyalarını temizle (iptal ajana ulaşmıyor).
    // Yalnızca kökte (tmpPath orada açar) ve tam desene uyan dosya: sahibin benzer adlı kendi dosyasına dokunulmaz.
    if (base === root && TMP_FILE.test(e.name) && e.isFile()) {
      try {
        const f = path.join(base, e.name);
        if (Date.now() - fs.lstatSync(f).mtimeMs > 3600e3) fs.rmSync(f, { force: true });
      } catch {}
      continue;
    }
    if (!e.isFile() || e.isSymbolicLink() || !cleanName(e.name)) continue;
    out.push({ name: e.name, size: fs.statSync(path.join(base, e.name)).size });
  }
  return out;
}

// Alt klasör adları (gerçek klasörler; sembolik bağ ve geçersiz adlar yok).
export function listSubdirs(root, rel = '') {
  try {
    const base = dirPath(root, rel);
    return fs
      .readdirSync(base, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !e.isSymbolicLink() && cleanName(e.name))
      .map((e) => ({ name: e.name }));
  } catch {
    return [];
  }
}

export function makeDir(root, rel, name) {
  const base = dirPath(root, rel);
  const clean = cleanName(name) ?? fail('Klasör adı geçersiz');
  if (fs.readdirSync(base).some((n) => n.toLowerCase() === clean.toLowerCase())) fail('Bu adda bir dosya ya da klasör zaten var');
  fs.mkdirSync(path.join(base, clean));
  return { name: clean };
}

// Kökün kendisi silinemez; içindekilerle birlikte siler (sembolik bağların hedefine dokunmaz).
export function removeDir(root, rel) {
  if (typeof rel !== 'string' || rel === '') fail('Klasör yolu geçersiz');
  fs.rmSync(dirPath(root, rel), { recursive: true, force: true });
}

export function readChunk(root, name, offset, length, rel = '') {
  const p = filePath(root, name, rel);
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
  // O_NOFOLLOW: geçici yola konmuş sembolik bağ klasör dışına yazdırmasın (Windows'ta sabit tanımsızdır, 0 olur).
  const fd = fs.openSync(p, fs.constants.O_WRONLY | fs.constants.O_APPEND | fs.constants.O_CREAT | (fs.constants.O_NOFOLLOW ?? 0), 0o600);
  try {
    fs.writeSync(fd, buf);
  } finally {
    fs.closeSync(fd);
  }
}

// Geçici dosyayı son adına taşır. Aynı ad (büyük/küçük harf farksız) varsa overwrite değilse "ad (2).uzantı"; sembolik bağa asla yazılmaz.
export function commitWrite(root, tmpId, name, overwrite, rel = '') {
  const base = dirPath(root, rel);
  const p = tmpPath(root, tmpId);
  const clean = cleanName(name) ?? fail('Dosya adı geçersiz');
  if (!fs.existsSync(p)) fail('Geçici dosya yok');
  const existing = new Map(fs.readdirSync(base, { withFileTypes: true }).map((e) => [e.name.toLowerCase(), e]));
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
  if (overwrite && existing.has(final.toLowerCase())) {
    const dest = path.join(base, existing.get(final.toLowerCase()).name);
    fs.renameSync(p, dest);
    return { name: path.basename(dest), size: fs.statSync(dest).size };
  }
  return placeNew(p, base, final);
}

// Yeni dosyayı ASLA üzerine yazmadan yerleştirir (sabit ad kontrolü yetmez: NTFS 8.3 kısa adları, Unicode katlama).
// Önce sabit bağ (var olana EEXIST verir), bağ desteklenmiyorsa (FAT/exFAT) COPYFILE_EXCL; çakışmada "ad (n)" denenir.
export function placeNew(tmp, base, name) {
  const ext = path.extname(name);
  const stem = ext && ext.length <= 11 ? name.slice(0, -ext.length) : name;
  const suffix = ext && ext.length <= 11 ? ext : '';
  for (let n = 1; n < 1000; n++) {
    const dest = path.join(base, n === 1 ? name : `${stem} (${n})${suffix}`);
    try {
      try {
        fs.linkSync(tmp, dest);
      } catch (e) {
        if (e.code === 'EEXIST') throw e;
        fs.copyFileSync(tmp, dest, fs.constants.COPYFILE_EXCL);
      }
    } catch (e) {
      if (e.code === 'EEXIST') continue;
      throw e;
    }
    fs.rmSync(tmp, { force: true });
    return { name: path.basename(dest), size: fs.statSync(dest).size };
  }
  return fail('Uygun ad bulunamadı');
}

export function abortWrite(root, tmpId) {
  fs.rmSync(tmpPath(root, tmpId), { force: true });
}

export function removeFile(root, name, rel = '') {
  fs.unlinkSync(filePath(root, name, rel));
}
