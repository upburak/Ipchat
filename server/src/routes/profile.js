import { Router } from 'express';
import multer from 'multer';
import { requireAuth } from './auth.js';
import {
  ProfileError,
  AVATAR_MAX_BYTES,
  setProfileText,
  saveAvatar,
  clearAvatar,
  broadcastProfile,
} from '../profile.js';
import { setStatus, broadcastStatus } from '../status.js';

// Bellekte tutulur ve ilk baytlar doğrulanmadan diske hiçbir şey yazılmaz.
// Sınır +1: tam 512 KB kabul edilir (busboy sınıra ulaşınca keser), bir bayt fazlası saveAvatar'da 413 olur.
const avatarUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: AVATAR_MAX_BYTES + 1,
    files: 1,
    fields: 5,
    fieldSize: 1024,
    parts: 10,
  },
});

function receiveAvatar(req, res, next) {
  avatarUpload.single('file')(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'Resim en çok 512 KB olabilir' });
    res.status(400).json({ error: 'Resim okunamadı' });
  });
}

// Profil hatalarını (ProfileError) yanıta çevirir; başka hata Express'e gider.
export function profileHandler(fn) {
  return (req, res, next) => {
    try {
      res.json(fn(req));
    } catch (err) {
      if (err instanceof ProfileError) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  };
}

export function createProfileRouter(io) {
  const router = Router();

  router.patch('/profile', requireAuth, profileHandler((req) => {
    const profile = setProfileText(req.user.id, req.body);
    broadcastProfile(io, req.user.id);
    return profile;
  }));

  router.put('/profile/status', requireAuth, profileHandler((req) => {
    const status = setStatus(req.user.id, req.body);
    broadcastStatus(io, req.user.id);
    return status;
  }));

  router.post('/profile/avatar', requireAuth, receiveAvatar, profileHandler((req) => {
    if (!req.file) throw new ProfileError(400, 'Resim gerekli');
    const profile = saveAvatar(req.user.id, req.file.buffer);
    broadcastProfile(io, req.user.id);
    return profile;
  }));

  router.delete('/profile/avatar', requireAuth, profileHandler((req) => {
    const profile = clearAvatar(req.user.id);
    broadcastProfile(io, req.user.id);
    return profile;
  }));

  return router;
}
