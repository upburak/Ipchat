// Geliştirme başlatıcısı (npm run dev): düz HTTP ve tarayıcıdan girişe izin verir.
// Üretimde (masaüstü uygulaması, npm start) bu dosya kullanılmaz; sunucu HTTPS konuşur.
process.env.IPCHAT_TLS ??= '0';
process.env.IPCHAT_ALLOW_BROWSER ??= '1';
await import('./index.js');
