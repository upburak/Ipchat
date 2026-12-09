// Masaustu bildirim anahtari (tasarim 2026-12-09-kullanici-durumu-ve-bildirim-anahtari-design.md).
// config.json `notificationsMuted`: boolean, varsayilan false; bozuk deger false sayilir.

export function mutedFromConfig(config) {
  return config?.notificationsMuted === true;
}

// Boolean olmayan deger yazilmaz (null doner); digerleri korunarak yeni nesne, girdi degismez.
export function withMuted(config, value) {
  if (typeof value !== 'boolean') return null;
  return { ...(config ?? {}), notificationsMuted: value };
}
