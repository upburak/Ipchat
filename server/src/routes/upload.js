import { Router } from 'express';
import multer from 'multer';
import path from 'node:path';
import crypto from 'node:crypto';
import { requireAuth } from './auth.js';
import { uploadsDir } from '../uploads.js';

const storage = multer.diskStorage({
  destination: uploadsDir,
  filename: (req, file, cb) => {
    // Kullanılabilir uzantı: nokta + 1-10 harf/rakam; aksi halde uzantısız (boyut denetimi de aynı biçimi ister).
    // Uzantı KÜÇÜK harfe çevrilir: `.PNG` ile `.png` büyük/küçük harfe duyarsız diskte (Windows/Mac) aynı dosyadır,
    // sunucunun verdiği ad tek yazılışlı olmalı (dosya temizliği adresi harf duyarsız karşılaştırır).
    const e = path.extname(file.originalname);
    const ext = /^\.[A-Za-z0-9]{1,10}$/.test(e) ? e.toLowerCase() : '';
    cb(null, `${crypto.randomBytes(16).toString('hex')}${ext}`);
  },
});

const upload = multer({ storage, defParamCharset: 'utf8', limits: { fileSize: 25 * 1024 * 1024 } });

export const uploadRouter = Router();

uploadRouter.post('/upload', requireAuth, upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Dosya gerekli' });
  res.json({
    url: `/uploads/${req.file.filename}`,
    fileName: req.file.originalname,
    fileType: req.file.mimetype,
    fileSize: req.file.size,
  });
});
