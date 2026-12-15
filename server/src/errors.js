// Beklenmeyen hatada yığın izi/dosya yolu istemciye gitmez (Express varsayılanı NODE_ENV'e bağlıdır). Ayrıntı yalnızca sunucu günlüğüne yazılır.
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  if (err?.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'Dosya çok büyük (en çok 25 MB)' });
  const status = Number.isInteger(err?.status) && err.status >= 400 && err.status < 500 ? err.status : 500;
  if (status === 500) console.error('Beklenmeyen hata:', err);
  res.status(status).json({ error: status === 500 ? 'Sunucu isteği tamamlayamadı. Biraz sonra tekrar dene.' : 'İstek okunamadı. Tekrar dene.' });
}
