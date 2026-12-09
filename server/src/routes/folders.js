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
} from '../folders.js';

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
  try {
    fn(req, res, next);
  } catch (err) {
    try {
      fail(res, err);
    } catch (e) {
      next(e);
    }
  }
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

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    try {
      const dir = folderDir(req.folderCtx.id);
      fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    } catch (err) {
      cb(err);
    }
  },
  filename: (req, file, cb) => {
    const name = newStoredName(file.originalname);
    req.folderTmp = path.join(folderDir(req.folderCtx.id), name);
    cb(null, name);
  },
});
const uploader = multer({ storage, defParamCharset: 'utf8', limits: { fileSize: FOLDER_MAX_BYTES + 1, files: 1, fields: 5, parts: 10 } });

export function createFoldersRouter(io) {
  const router = Router();

  router.get('/folders', requireAuth, (req, res) => res.json(listFoldersFor(req.user.id, req.user.isAdmin)));

  // /folders/log, /folders/:id/... ile çakışmasın diye önce.
  router.get('/folders/log', requireAuth, (req, res) => res.json(listLog({ userId: req.user.id, limit: req.query.limit })));

  router.get('/folders/:id/files', requireAuth, wrap((req, res) => {
    const a = access(req, res, 'list', 'listeleme');
    if (!a) return;
    logAction({ ...a.entry, result: 'basarili' });
    res.json({ folder: { id: a.id, name: a.folder.name, level: a.level }, files: listFiles(a.id) });
  }));

  router.post(
    '/folders/:id/files',
    requireAuth,
    // Yetki gövde okunmadan denetlenir: yetkisiz istek diske hiçbir şey yazmaz.
    (req, res, next) => {
      const a = access(req, res, 'upload', 'birakma');
      if (!a) return;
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
    wrap((req, res) => {
      const { id, level, entry } = req.folderCtx;
      if (!req.file) return res.status(400).json({ error: 'Dosya gerekli' });
      try {
        const r = addFile(id, {
          originalName: req.file.originalname,
          storedPath: path.resolve(req.file.path),
          size: req.file.size,
          ownerId: req.user.id,
          level,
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

  router.get('/folders/:id/files/:fileId/download', requireAuth, wrap((req, res) => {
    const a = accessFile(req, res, 'download', 'indirme');
    if (!a) return;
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

  router.delete('/folders/:id/files/:fileId', requireAuth, wrap((req, res) => {
    const a = accessFile(req, res, 'delete', 'silme');
    if (!a) return;
    const { name, size } = removeFile(a.id, a.fileId);
    logAction({ ...a.entry, fileName: name, size, result: 'basarili' });
    res.json({ ok: true });
  }));

  // ---- Yönetici ----
  const admin = [requireAuth, requireAdmin];
  const adminRow = (id) => adminFolders().find((f) => f.id === id);

  router.get('/admin/folders', ...admin, (req, res) => res.json(adminFolders()));
  router.get('/admin/folders/log', ...admin, (req, res) => res.json(listLog({ limit: req.query.limit })));

  router.post('/admin/folders', ...admin, wrap((req, res) => res.json(createFolder(req.body?.name))));

  const adminId = (req, res) => {
    const id = parseId(req.params.id);
    if (id === null) res.status(404).json({ error: 'Klasör bulunamadı' });
    return id;
  };
  router.patch('/admin/folders/:id', ...admin, wrap((req, res) => {
    const id = adminId(req, res);
    if (id !== null) res.json(renameFolder(id, req.body?.name));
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
