import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { contentDisposition } from './content-disposition.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Yükleme klasörünün tek kaynağı (upload.js, chat.js ve index.js bunu kullanır).
export const uploadsDir = path.resolve(
  process.env.IPCHAT_UPLOADS_DIR ||
    (process.env.IPCHAT_DATA_DIR
      ? path.join(process.env.IPCHAT_DATA_DIR, 'uploads')
      : path.join(__dirname, '..', 'uploads'))
);
fs.mkdirSync(uploadsDir, { recursive: true });

// Sunucunun kendi verdiği ad: 32 küçük hex + isteğe bağlı kısa alfasayısal uzantı.
const UPLOAD_URL = /^\/uploads\/([0-9a-f]{32}(?:\.[A-Za-z0-9]{1,10})?)$/;

// Mesajdaki fileUrl yalnızca bu sunucunun verdiği biçimdeyse saklanır (dış adres, //host, javascript: değil).
export function isUploadUrl(fileUrl) {
  return typeof fileUrl === 'string' && UPLOAD_URL.test(fileUrl);
}

// İstemcinin söylediği boyuta güvenilmez: boyut yalnızca yükleme klasöründeki gerçek dosyadan okunur.
// Biçime uymayan adres, klasör dışına çıkan yol, olmayan dosya, klasör ya da sembolik bağ için null.
export function uploadFileSize(fileUrl) {
  try {
    if (typeof fileUrl !== 'string') return null;
    const m = UPLOAD_URL.exec(fileUrl);
    if (!m) return null;
    const file = path.resolve(uploadsDir, path.basename(m[1]));
    if (path.dirname(file) !== uploadsDir) return null;
    const st = fs.lstatSync(file);
    return st.isFile() ? st.size : null;
  } catch {
    return null;
  }
}

// Yükleme adresinin diskteki yolu; biçime uymayan ya da uploads klasörü dışına çıkan adres için null.
// avatars/ alt klasörü bu biçime uymaz (UPLOAD_URL yalnızca doğrudan uploads/ altındaki 32 hex adı kabul eder).
export function uploadFilePath(fileUrl) {
  if (typeof fileUrl !== 'string') return null;
  const m = UPLOAD_URL.exec(fileUrl);
  if (!m) return null;
  const file = path.resolve(uploadsDir, path.basename(m[1]));
  return path.dirname(file) === uploadsDir ? file : null;
}

// Geri alınamaz silme. Yalnızca biçimi doğru, uploads/ altındaki ve lstat ile DÜZ DOSYA olan yol silinir
// (sembolik bağ ve klasör asla; unlink bir bağı izlemez, hedefine dokunmaz).
// Dönüş: 'removed' | 'missing' (zaten yok) | 'unsafe' (biçim/tür uygun değil, dokunulmadı) | 'error' (silinemedi).
export function removeUploadFile(fileUrl) {
  const file = uploadFilePath(fileUrl);
  if (!file) return 'unsafe';
  let st;
  try {
    st = fs.lstatSync(file);
  } catch (err) {
    return err?.code === 'ENOENT' ? 'missing' : 'error';
  }
  if (!st.isFile()) return 'unsafe';
  try {
    fs.unlinkSync(file);
    return 'removed';
  } catch (err) {
    return err?.code === 'ENOENT' ? 'missing' : 'error';
  }
}

// /uploads/<dosya>: her zaman indirme (attachment) ve nosniff; ?name= varsa temizlenmiş özgün ad.
export const uploadsStatic = express.static(uploadsDir, {
  setHeaders: (res) => {
    const name = res.req?.query?.name;
    res.setHeader('Content-Disposition', typeof name === 'string' ? contentDisposition(name) : 'attachment');
    res.setHeader('X-Content-Type-Options', 'nosniff');
  },
});
