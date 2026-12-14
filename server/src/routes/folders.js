// Ortak klasör uçları (tasarım 2026-12-09, aşama 1). Yetki yalnızca burada ve folders.js'te, sunucuda belirlenir.
import { Router } from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import { requireAuth } from './auth.js';
import { contentDisposition } from '../content-disposition.js';
import {
  FOLDER_MAX_BYTES, FolderError, can, effectiveLevel, folderDir, newStoredName, getFolder, createFolder, renameFolder,
  deleteFolder, setAccess, listFoldersFor, adminFolders, listFiles, addFile, getFile, removeFile, fileView, logAction, listLog,
  syncHostFiles, recordHostFile, cleanDirPath, dirExists, listDirs, createDir, checkNewDir, cleanFileName, deleteDir, winUnsafeName,
  folderUsage, quotaExceeded, quotaMessage, setQuota,
} from '../folders.js';
import { db, dataDir } from '../db.js';
import { HostError, hostRequest } from '../host-registry.js';

const CHUNK = 512 * 1024;
const hostTmpDir = path.join(dataDir, 'host-tmp'); // PC klasörüne giden yüklemenin geçici yeri; iş bitince silinir
export const HOST_UPLOAD_MAX = 8; // aynı anda PC'ye akan yükleme (sunucu diski host-tmp'de en çok 8 x 200 MB tutar)
let hostUploads = 0;
const TMP_MAX_AGE_MS = 3600e3;

// Çökme/kapanmada yarım kalan host-tmp dosyalarını sil (1 saatten eski; sürmekte olan yükleme bu kadar sürmez).
export function cleanHostTmp() {
  let names = [];
  try {
    names = fs.readdirSync(hostTmpDir);
  } catch {
    return;
  }
  for (const n of names) {
    try {
      const p = path.join(hostTmpDir, n);
      if (Date.now() - fs.lstatSync(p).mtimeMs > TMP_MAX_AGE_MS) fs.rmSync(p, { force: true, recursive: true });
    } catch {}
  }
}

// Ajan hatası: yanıtı yaz ve kaydı düş (reddedilmedi, başarısız).
function hostFail(res, entry, err) {
  if (!(err instanceof HostError)) throw err;
  logAction({ ...entry, result: 'basarisiz', reason: err.message });
  if (!res.headersSent) res.status(err.status).json({ error: err.message });
}

function requireAdmin(req, res, next) {
  if (!req.user?.isAdmin) return res.status(403).json({ error: 'Yönetici yetkisi gerekli' });
  next();
}

const parseId = (s) => (/^[1-9]\d{0,15}$/.test(String(s)) ? Number(s) : null);
const fail = (res, err) => {
  if (err instanceof FolderError) return res.status(err.status).json({ error: err.message });
  throw err;
};
const wrap = (fn) => (req, res, next) => {
  Promise.resolve()
    .then(() => fn(req, res, next))
    .catch((err) => {
      try {
        fail(res, err);
      } catch (e) {
        next(e);
      }
    });
};

// Klasörü ve kullanıcının yetkisini çözer; yoksa/yetkisizse yanıtı yazar, kaydı düşer ve null döner.
// Görünmeyen klasör ile olmayan klasör aynı 404'tür (klasörün varlığı sızmaz).
function access(req, res, action, logAction_, fileName = null) {
  const id = parseId(req.params.id);
  if (id === null) {
    res.status(404).json({ error: 'Klasör bulunamadı' });
    return null;
  }
  const folder = getFolder(id);
  const level = folder ? effectiveLevel(req.user.id, req.user.isAdmin, id) : null;
  const entry = { userId: req.user.id, folderId: id, folderName: folder?.name ?? null, fileName, action: logAction_ };
  if (!level) {
    logAction({ ...entry, result: 'reddedildi', reason: 'Klasör yok ya da erişim yetkisi yok' });
    res.status(404).json({ error: 'Klasör bulunamadı' });
    return null;
  }
  if (!can(level, action, { userId: req.user.id })) {
    logAction({ ...entry, result: 'reddedildi', reason: 'Yetki yetersiz' });
    res.status(403).json({ error: 'Bu işlem için yetkin yok' });
    return null;
  }
  return { id, folder, level, entry };
}

// Dosya gereken uçlar (indirme, silme): dosya o klasörde değilse 404 ve kayıt.
function accessFile(req, res, action, logName) {
  const fileId = parseId(req.params.fileId);
  if (parseId(req.params.id) === null || fileId === null) {
    res.status(404).json({ error: 'Dosya bulunamadı' });
    return null;
  }
  // Silme için kendi/başkası ayrımı dosya bilinince yapılır: önce erişim (read yeter), sonra dosya, sonra tam denetim.
  const a = access(req, res, 'download', logName);
  if (!a) return null;
  const file = getFile(a.id, fileId);
  if (!file) {
    logAction({ ...a.entry, result: 'reddedildi', reason: 'Dosya bu klasörde yok' });
    res.status(404).json({ error: 'Dosya bulunamadı' });
    return null;
  }
  if (!can(a.level, action, { ownerId: file.ownerId, userId: req.user.id })) {
    logAction({ ...a.entry, fileName: file.name, size: file.size, result: 'reddedildi', reason: 'Yetki yetersiz' });
    res.status(403).json({ error: 'Bu işlem için yetkin yok' });
    return null;
  }
  return { ...a, file, fileId };
}

const rmQuiet = (p) => p && fs.rmSync(p, { force: true });

// Kota aşılırsa 413 ve kayıt; true döner (yanıt yazıldı).
function rejectIfFull(res, a, incomingBytes) {
  if (!quotaExceeded(a.id, incomingBytes)) return false;
  logAction({ ...a.entry, result: 'basarisiz', reason: 'Klasör dolu' });
  res.status(413).json({ error: quotaMessage(folderUsage(a.id).quotaBytes) });
  return true;
}

// PC klasörüne bırakma: geçici dosyayı ajana parça parça akıt, sonra kaydettir; geçici dosya hep silinir.
async function hostUpload(req, res) {
  const { id, entry, folder, dir } = req.folderCtx;
  const key = folder.hostKey;
  const tmpId = path.basename(req.file.path).replace(/\.[^.]*$/, '');
  // Ajana da kayda da AYNI temizlenmiş ad gider: aksi halde görünmez karakterli ad, kayıtta başkasının dosyasını sahiplenirdi.
  const cleanName = cleanFileName(req.file.originalname);
  const fd = fs.openSync(req.file.path, 'r');
  try {
    if (winUnsafeName(cleanName)) {
      throw new FolderError(400, 'Bu dosya adı PC klasöründe kullanılamaz. Adı değiştir: < > " | ? * karakterleri ve CON, PRN, AUX, NUL, COM1, LPT1 gibi adlar olmasın.');
    }
    const buf = Buffer.alloc(CHUNK);
    for (let off = 0; off < req.file.size; ) {
      const n = fs.readSync(fd, buf, 0, CHUNK, off);
      if (n <= 0) break;
      await hostRequest(folder.hostUserId, 'host:write', { key, tmpId, offset: off, data: Buffer.from(buf.subarray(0, n)) });
      off += n;
    }
    // Aynı adlı dosya HİÇ üzerine yazılmaz (sunucu klasörüyle aynı kural): ajan "ad (2)" verir.
    const done = await hostRequest(folder.hostUserId, 'host:commit', { key, tmpId, dir, name: cleanName, overwrite: false });
    const file = recordHostFile(id, { name: done.name, size: done.size, ownerId: req.user.id, dir });
    logAction({ ...entry, action: 'birakma', fileName: file.name, size: file.size, result: 'basarili' });
    res.json({ file, overwritten: false });
  } catch (err) {
    if (!(err instanceof FolderError)) await hostRequest(folder.hostUserId, 'host:abort', { key, tmpId }).catch(() => {});
    logAction({ ...entry, fileName: req.file.originalname, result: 'basarisiz', reason: err instanceof HostError || err instanceof FolderError ? err.message : 'Dosya kaydedilemedi' });
    if (err instanceof HostError) return res.status(err.status).json({ error: err.message });
    throw err;
  } finally {
    fs.closeSync(fd);
    req.folderDone = true;
    rmQuiet(req.file.path);
  }
}

// PC dosyasını parça parça çek ve yanıta akıt; istemci koparsa dur. Sunucuda hiçbir şey saklanmaz.
async function hostDownload(req, res, a) {
  const { folder, file } = a;
  const entry = { ...a.entry, fileName: file.name, size: file.size };
  try {
    let first = await hostRequest(folder.hostUserId, 'host:read', { key: folder.hostKey, dir: file.dir, name: file.name, offset: 0, length: CHUNK });
    const size = Number(first.size);
    if (!Number.isInteger(size) || size < 0 || size > FOLDER_MAX_BYTES) throw new HostError(502, 'PC dosyayı veremedi. Biraz sonra tekrar dene.');
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', contentDisposition(file.name));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Length', String(size));
    let off = 0;
    let closed = false;
    res.on('close', () => (closed = true));
    while (off < size && !closed) {
      const r = first ?? (await hostRequest(folder.hostUserId, 'host:read', { key: folder.hostKey, dir: file.dir, name: file.name, offset: off, length: CHUNK }));
      first = null;
      const chunk = Buffer.from(r.data ?? []);
      if (chunk.length === 0 || off + chunk.length > size) throw new HostError(502, 'PC dosyayı yarıda kesti.');
      off += chunk.length;
      if (!res.write(chunk)) await new Promise((ok) => res.once('drain', ok).once('close', ok));
    }
    if (closed || off < size) {
      logAction({ ...entry, result: 'basarisiz', reason: 'İndirme yarıda kesildi' });
      return res.destroy();
    }
    logAction({ ...entry, size, result: 'basarili' });
    res.end();
  } catch (err) {
    if (res.headersSent) {
      logAction({ ...entry, result: 'basarisiz', reason: err instanceof HostError ? err.message : 'İndirme yarıda kesildi' });
      return res.destroy();
    }
    hostFail(res, entry, err);
  }
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    try {
      const dir = req.folderCtx.folder.hostUserId != null ? hostTmpDir : folderDir(req.folderCtx.id);
      fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    } catch (err) {
      cb(err);
    }
  },
  filename: (req, file, cb) => {
    const name = newStoredName(file.originalname);
    req.folderTmp = path.join(req.folderCtx.folder.hostUserId != null ? hostTmpDir : folderDir(req.folderCtx.id), name);
    cb(null, name);
  },
});
const uploader = multer({ storage, defParamCharset: 'utf8', limits: { fileSize: FOLDER_MAX_BYTES + 1, files: 1, fields: 5, parts: 10 } });

export function createFoldersRouter(io) {
  const router = Router();
  cleanHostTmp();
  setInterval(cleanHostTmp, TMP_MAX_AGE_MS).unref();

  router.get('/folders', requireAuth, (req, res) => res.json(listFoldersFor(req.user.id, req.user.isAdmin)));

  // /folders/log, /folders/:id/... ile çakışmasın diye önce.
  router.get('/folders/log', requireAuth, (req, res) => res.json(listLog({ userId: req.user.id, limit: req.query.limit })));

  router.get('/folders/:id/files', requireAuth, wrap(async (req, res) => {
    const a = access(req, res, 'list', 'listeleme');
    if (!a) return;
    const dir = cleanDirPath(req.query.path);
    if (a.folder.hostUserId != null) {
      try {
        const r = await hostRequest(a.folder.hostUserId, 'host:list', { key: a.folder.hostKey, dir });
        syncHostFiles(a.id, Array.isArray(r?.files) ? r.files : [], Array.isArray(r?.dirs) ? r.dirs : [], dir);
      } catch (err) {
        return hostFail(res, a.entry, err);
      }
    }
    if (!dirExists(a.id, dir)) return res.status(404).json({ error: 'Klasör bulunamadı' });
    logAction({ ...a.entry, result: 'basarili' });
    res.json({ folder: { id: a.id, name: a.folder.name, level: a.level }, path: dir, dirs: listDirs(a.id, dir), files: listFiles(a.id, dir) });
  }));

  // Alt klasör aç / sil. Açmak yazma, silmek tam yetki ister; içindekilerle birlikte silinir.
  router.post('/folders/:id/dirs', requireAuth, wrap(async (req, res) => {
    const a = access(req, res, 'mkdir', 'klasor-olusturma', String(req.body?.name ?? '').slice(0, 200));
    if (!a) return;
    const dir = cleanDirPath(req.body?.path);
    try {
      const ok = checkNewDir(a.id, dir, req.body?.name); // ajandan ÖNCE doğrula: geçersiz ad PC diskinde klasör oluşturmasın
      if (a.folder.hostUserId != null) await hostRequest(a.folder.hostUserId, 'host:mkdir', { key: a.folder.hostKey, dir: ok.dir, name: ok.name });
      const made = createDir(a.id, ok.dir, ok.name, req.user.id);
      logAction({ ...a.entry, fileName: made.path, result: 'basarili' });
      res.json(made);
    } catch (err) {
      logAction({ ...a.entry, result: 'basarisiz', reason: err instanceof HostError || err instanceof FolderError ? err.message : 'Klasör açılamadı' });
      if (err instanceof HostError) return res.status(err.status).json({ error: err.message });
      throw err;
    }
  }));

  router.delete('/folders/:id/dirs', requireAuth, wrap(async (req, res) => {
    const a = access(req, res, 'rmdir', 'klasor-silme', String(req.query.path ?? '').slice(0, 500));
    if (!a) return;
    const dir = cleanDirPath(req.query.path);
    try {
      if (a.folder.hostUserId != null) await hostRequest(a.folder.hostUserId, 'host:rmdir', { key: a.folder.hostKey, dir });
      const r = deleteDir(a.id, dir);
      logAction({ ...a.entry, fileName: dir, result: 'basarili', reason: `${r.files} dosya` });
      res.json({ ok: true });
    } catch (err) {
      logAction({ ...a.entry, result: 'basarisiz', reason: err instanceof HostError || err instanceof FolderError ? err.message : 'Klasör silinemedi' });
      if (err instanceof HostError) return res.status(err.status).json({ error: err.message });
      throw err;
    }
  }));

  router.post(
    '/folders/:id/files',
    requireAuth,
    // Yetki gövde okunmadan denetlenir: yetkisiz istek diske hiçbir şey yazmaz.
    (req, res, next) => {
      const a = access(req, res, 'upload', 'birakma');
      if (!a) return;
      try {
        a.dir = cleanDirPath(req.query.path);
        if (!dirExists(a.id, a.dir)) throw new FolderError(404, 'Klasör bulunamadı');
      } catch (err) {
        return fail(res, err);
      }
      // Kota gövde okunmadan denetlenir (Content-Length çok parçalı gövdenin tamamıdır, dosyadan biraz büyüktür).
      const len = Number(req.headers['content-length']);
      if (Number.isSafeInteger(len) && len >= 0 && rejectIfFull(res, a, len)) return;
      // PC'ye giden yükleme önce sunucu diskine (host-tmp) iner: aynı anda en çok HOST_UPLOAD_MAX.
      if (a.folder.hostUserId != null) {
        if (hostUploads >= HOST_UPLOAD_MAX) {
          logAction({ ...a.entry, result: 'basarisiz', reason: 'Çok fazla eşzamanlı yükleme' });
          return res.status(503).json({ error: 'Şu an çok fazla yükleme sürüyor. Biraz sonra tekrar dene.' });
        }
        hostUploads++;
        res.once('close', () => hostUploads--);
      }
      req.folderCtx = a;
      // İstek yarıda kesilir ya da hata olursa yarım dosya kalmasın.
      res.on('close', () => {
        if (!req.folderDone) rmQuiet(req.folderTmp);
      });
      next();
    },
    (req, res, next) => {
      uploader.single('file')(req, res, (err) => {
        const tooBig = err?.code === 'LIMIT_FILE_SIZE' || (!err && req.file && req.file.size > FOLDER_MAX_BYTES);
        if (!err && !tooBig) return next();
        rmQuiet(req.folderTmp);
        const { entry } = req.folderCtx;
        if (tooBig) {
          logAction({ ...entry, result: 'basarisiz', reason: 'Dosya çok büyük' });
          return res.status(413).json({ error: 'Dosya çok büyük (en çok 200 MB)' });
        }
        logAction({ ...entry, result: 'basarisiz', reason: 'Dosya okunamadı' });
        res.status(400).json({ error: 'Dosya okunamadı' });
      });
    },
    wrap(async (req, res) => {
      const { id, level, entry, folder } = req.folderCtx;
      if (!req.file) return res.status(400).json({ error: 'Dosya gerekli' });
      // Content-Length yoksa (ya da eşzamanlı yüklemede) gerçek boyutla yeniden denetle.
      if (quotaExceeded(id, req.file.size)) {
        rmQuiet(req.file.path);
        req.folderDone = true;
        logAction({ ...entry, fileName: req.file.originalname, result: 'basarisiz', reason: 'Klasör dolu' });
        return res.status(413).json({ error: quotaMessage(folderUsage(id).quotaBytes) });
      }
      if (folder.hostUserId != null) return hostUpload(req, res);
      try {
        const r = addFile(id, {
          originalName: req.file.originalname,
          storedPath: path.resolve(req.file.path),
          size: req.file.size,
          ownerId: req.user.id,
          level,
          dir: req.folderCtx.dir,
        });
        req.folderDone = true;
        logAction({ ...entry, action: r.overwritten ? 'uzerine-yazma' : 'birakma', fileName: r.file.name, size: r.file.size, result: 'basarili' });
        res.json(r);
      } catch (err) {
        rmQuiet(req.folderTmp);
        logAction({ ...entry, fileName: req.file.originalname, result: 'basarisiz', reason: 'Dosya kaydedilemedi' });
        throw err;
      }
    })
  );

  router.get('/folders/:id/files/:fileId/download', requireAuth, wrap(async (req, res) => {
    const a = accessFile(req, res, 'download', 'indirme');
    if (!a) return;
    if (a.folder.hostUserId != null) return hostDownload(req, res, a);
    const entry = { ...a.entry, fileName: a.file.name, size: a.file.size };
    if (!fs.existsSync(a.file.storedPath)) {
      logAction({ ...entry, result: 'basarisiz', reason: 'Dosya diskte bulunamadı' });
      return res.status(404).json({ error: 'Dosya bulunamadı' });
    }
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', contentDisposition(a.file.name));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    logAction({ ...entry, result: 'basarili' });
    res.sendFile(a.file.storedPath, { dotfiles: 'allow' });
  }));

  router.delete('/folders/:id/files/:fileId', requireAuth, wrap(async (req, res) => {
    const a = accessFile(req, res, 'delete', 'silme');
    if (!a) return;
    if (a.folder.hostUserId != null) {
      try {
        await hostRequest(a.folder.hostUserId, 'host:delete', { key: a.folder.hostKey, dir: a.file.dir, name: a.file.name });
      } catch (err) {
        return hostFail(res, { ...a.entry, fileName: a.file.name, size: a.file.size }, err);
      }
    }
    const { name, size } = removeFile(a.id, a.fileId);
    logAction({ ...a.entry, fileName: name, size, result: 'basarili' });
    res.json({ ok: true });
  }));

  // ---- Yönetici ----
  const admin = [requireAuth, requireAdmin];
  const adminRow = (id) => adminFolders().find((f) => f.id === id);

  router.get('/admin/folders', ...admin, (req, res) => res.json(adminFolders()));
  router.get('/admin/folders/log', ...admin, (req, res) => res.json(listLog({ limit: req.query.limit })));

  router.post('/admin/folders', ...admin, wrap((req, res) => res.json(createFolder(req.body?.name, req.user.id))));

  const adminId = (req, res) => {
    const id = parseId(req.params.id);
    if (id === null) res.status(404).json({ error: 'Klasör bulunamadı' });
    return id;
  };
  router.patch('/admin/folders/:id', ...admin, wrap((req, res) => {
    const id = adminId(req, res);
    if (id === null) return;
    const body = req.body ?? {};
    const wantsQuota = 'quotaGb' in body;
    // Geçersiz kota hiçbir şeyi değiştirmeden 400 döner; ad ve kota birlikte gelirse önce kota yazılır.
    if (wantsQuota) setQuota(id, body.quotaGb);
    if (!wantsQuota || 'name' in body) return res.json({ ...renameFolder(id, body.name), ...(wantsQuota ? { quotaBytes: folderUsage(id).quotaBytes } : {}) });
    res.json({ id, quotaBytes: folderUsage(id).quotaBytes });
  }));
  router.delete('/admin/folders/:id', ...admin, wrap((req, res) => {
    const id = adminId(req, res);
    if (id === null) return;
    deleteFolder(id);
    res.json({ ok: true });
  }));
  router.put('/admin/folders/:id/access', ...admin, wrap((req, res) => {
    const id = adminId(req, res);
    if (id === null) return;
    setAccess(id, req.body?.entries);
    res.json(adminRow(id));
  }));

  return router;
}
