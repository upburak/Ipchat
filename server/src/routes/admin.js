import { Router } from 'express';
import { requireAuth } from './auth.js';
import { listUsers, applyAction, pendingSummary, AdminError } from '../admin.js';
import { setProfileText, clearAvatar, broadcastProfile, ProfileError } from '../profile.js';
import { adminSummary, deleteOrphans } from '../cleanup.js';
import { profileHandler } from './profile.js';

function requireAdmin(req, res, next) {
  if (!req.user?.isAdmin) return res.status(403).json({ error: 'Yönetici yetkisi gerekli' });
  next();
}

export function createAdminRouter(io) {
  const router = Router();
  router.use('/admin', requireAuth, requireAdmin);

  router.get('/admin/users', (req, res) => res.json(listUsers()));
  // Dosya temizliği (tasarım 2026-12-03): özet ve yetim dosya silme YALNIZCA yöneticiye açıktır.
  router.get('/admin/cleanup', (req, res) => res.json(adminSummary()));
  router.post('/admin/cleanup/orphans/delete', (req, res) => res.json(deleteOrphans()));
  router.get('/admin/pending-count', (req, res) => res.json(pendingSummary()));

  // Yönetici başkasının görünen ad ve ünvanını düzeltir, uygunsuz resmi kaldırır (resim YÜKLEMEZ).
  const targetId = (req) => {
    if (!/^[1-9]\d{0,15}$/.test(req.params.id)) throw new ProfileError(400, 'Kullanıcı bulunamadı. Listeyi yenileyip tekrar dene.');
    return Number(req.params.id);
  };
  router.patch('/admin/users/:id/profile', profileHandler((req) => {
    const id = targetId(req);
    const profile = setProfileText(id, req.body);
    broadcastProfile(io, id);
    return profile;
  }));
  router.delete('/admin/users/:id/avatar', profileHandler((req) => {
    const id = targetId(req);
    const profile = clearAvatar(id);
    broadcastProfile(io, id);
    return profile;
  }));

  router.post('/admin/users/:id/:action', (req, res) => {
    try {
      applyAction(req.user.id, Number(req.params.id), req.params.action, io);
      res.json({ ok: true });
    } catch (err) {
      if (err instanceof AdminError) return res.status(err.status).json({ error: err.message });
      throw err;
    }
  });

  return router;
}
