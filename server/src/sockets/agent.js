// PC klasörü ajanı (tasarım 2026-12-09 §12): masaüstü uygulamasının ana sürecinin ayrı bağlantısı.
// Ajan yalnızca KENDİ klasörlerini bildirir/kaldırır; yetki kararı vermez (sunucu verir).
import { db } from '../db.js';
import { createHostFolder, removeHostFolder, FolderError, HOST_FOLDERS_MAX } from '../folders.js';
import { HostError, setAgent, removeAgent } from '../host-registry.js';

const REQUEST_TIMEOUT_MS = 10000;

export function registerAgent(socket) {
  const agent = {
    async request(event, payload) {
      const r = await socket.timeout(REQUEST_TIMEOUT_MS).emitWithAck(event, payload);
      if (r?.error) throw new HostError(502, 'PC işlemi yapamadı. Biraz sonra tekrar dene.');
      return r;
    },
  };
  socket.join(`agent:${socket.userId}`); // revokeUser bu odayı koparır
  setAgent(socket.userId, agent);
  socket.on('disconnect', () => removeAgent(socket.userId, agent));

  const share = (f) => {
    const { id, name } = createHostFolder(socket.userId, f?.key, f?.name);
    return { key: f.key, id, name };
  };
  const guard = (fn) => (payload, ack) => {
    const done = typeof ack === 'function' ? ack : () => {};
    try {
      // Bağlantı açıkken hesap kapatıldıysa (koparma kaçtıysa bile) hiçbir şey kaydetme.
      if (!db.prepare("SELECT 1 FROM users WHERE id = ? AND status = 'active'").get(socket.userId)) throw new FolderError(403, 'Hesap etkin değil.');
      done({ ok: true, ...fn(payload) });
    } catch (err) {
      done({ ok: false, error: err instanceof FolderError ? err.message : 'İşlem tamamlanamadı. Tekrar dene.' });
    }
  };

  socket.on('agent:hello', guard((p) => {
    if (!Array.isArray(p?.folders) || p.folders.length > HOST_FOLDERS_MAX) throw new FolderError(400, 'Klasör listesi okunamadı.');
    return { folders: p.folders.map(share) };
  }));
  socket.on('agent:share', guard((p) => share(p)));
  socket.on('agent:unshare', guard((p) => {
    if (typeof p?.key === 'string') removeHostFolder(socket.userId, p.key);
    return {};
  }));
}
