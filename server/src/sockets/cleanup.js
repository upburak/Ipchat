import { listForUser, approveProposal } from '../cleanup.js';

// Dosya temizliği olayları (tasarım 2026-12-03). Kimlik ve yetki her çağrıda veritabanından okunur
// (cleanup.js); burada yalnızca gelen veri biçimi denetlenir. Bozuk veri çökme yerine hata ack'ine döner.
export function registerCleanupHandlers(io, socket) {
  socket.on('cleanup:list', (payload, ack) => {
    const reply = typeof payload === 'function' ? payload : typeof ack === 'function' ? ack : () => {};
    try {
      reply({ proposals: listForUser(socket.userId) });
    } catch {
      reply({ error: 'Temizlik teklifleri okunamadı' });
    }
  });

  socket.on('cleanup:approve', (payload, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    try {
      const raw = payload?.proposalId;
      const proposalId = typeof raw === 'number' || typeof raw === 'string' ? Number(raw) : NaN;
      reply(approveProposal(socket.userId, proposalId, { io }));
    } catch {
      reply({ error: 'Onay kaydedilemedi' });
    }
  });
}
