const DEFAULT_PORT = 3000;

export function normalizeServerUrl(input) {
  const value = String(input ?? '').trim();
  const invalid = () => new Error('Geçersiz sunucu adresi');
  if (!value) throw invalid();

  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) {
    let url;
    try {
      url = new URL(value);
    } catch {
      throw invalid();
    }
    // Ipchat artık yalnızca şifreli bağlantı konuşur (tasarım 2026-12-03 §2.5).
    if (url.protocol === 'http:') throw new Error('Adres https:// ile başlamalı; Ipchat artık yalnızca şifreli bağlantı kullanır');
    if (url.protocol !== 'https:') throw invalid();
    return url.origin;
  }

  if (/^[^\s/:]+:\d{1,5}$/.test(value)) return `https://${value}`;
  if (/^[^\s/:]+$/.test(value)) return `https://${value}:${DEFAULT_PORT}`;
  throw invalid();
}
