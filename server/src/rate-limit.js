// Giriş/kayıt deneme sınırı: IP başına, bellekte (sunucu yeniden başlayınca sıfırlanır).
// shortcut: kullanıcı adı başına sayaç yok (çok IP'den tek hesaba saldırı), gerekirse anahtara kullanıcı adı eklenir.
const WINDOW_MS = 15 * 60 * 1000;
const MAX = 10;

function createLimiter({ max = MAX, windowMs = WINDOW_MS } = {}) {
  const hits = new Map(); // anahtar -> { count, resetAt }
  const live = (key) => {
    const h = hits.get(key);
    if (h && h.resetAt <= Date.now()) hits.delete(key);
    return hits.get(key);
  };
  return {
    blocked: (key) => (live(key)?.count ?? 0) >= max,
    hit(key) {
      if (hits.size > 5000) for (const k of [...hits.keys()]) live(k);
      const h = live(key);
      if (h) h.count++;
      else hits.set(key, { count: 1, resetAt: Date.now() + windowMs });
    },
    reset: (key) => hits.delete(key),
    clear: () => hits.clear(),
  };
}

export const loginLimiter = createLimiter(); // yalnızca BAŞARISIZ girişler sayılır
export const registerLimiter = createLimiter(); // her kayıt denemesi sayılır
export const resetLimits = () => {
  loginLimiter.clear();
  registerLimiter.clear();
};

export const TOO_MANY = 'Çok fazla deneme yapıldı. 15 dakika sonra tekrar dene.';
