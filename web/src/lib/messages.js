// Mesaj listesi icin saf yardimcilar (grup yonetimi tasarimi 2026-12-02 §4).

// Grup bilgi satiri ("Ali gruba eklendi"): sunucu kind = 'system' yazar. Eski sunucu kind
// gondermez; o zaman mesaj normal sayilir.
export function isSystemMessage(message) {
  return Boolean(message) && typeof message === 'object' && message.kind === 'system';
}

// Canli olay ve gecmis ayni satiri getirebilir: ayni id ikinci kez eklenmez (ayni dizi doner).
export function appendUnique(list, message) {
  const existing = Array.isArray(list) ? list : [];
  if (message && message.id !== undefined && existing.some((m) => m && m.id === message.id)) return existing;
  return [...existing, message];
}

// Gecmis yuklenirken gelen canli mesajlar kaybolmasin: gecmisin en buyuk numarasindan yeni olan
// canli mesajlar sona eklenir; tekrar yok.
export function mergeHistory(history, live) {
  const base = Array.isArray(history) ? history.filter(Boolean) : [];
  const extra = Array.isArray(live) ? live.filter(Boolean) : [];
  const seen = new Set(base.map((m) => m.id));
  const maxId = base.reduce((max, m) => (typeof m.id === 'number' && m.id > max ? m.id : max), -Infinity);
  const newer = extra.filter((m) => !seen.has(m.id) && (base.length === 0 || (typeof m.id === 'number' && m.id > maxId)));
  const out = [...base];
  for (const m of newer) {
    if (!seen.has(m.id)) {
      seen.add(m.id);
      out.push(m);
    }
  }
  return out;
}

// Gecmis istegi suren bir oturumdan gelir: cikis yapilip baskasi (ya da ayni kisi yeni oturumla)
// girdiyse yanit atilir; aksi halde eski hesabin mesajlari yeni hesabin sohbetine karisirdi.
export function shouldApplyHistory(start, now) {
  return Boolean(
    start && now && typeof start.token === 'string' && start.token && start.token === now.token && start.userId === now.userId,
  );
}

// Ayni kural, gecmis disindaki yanitlar icin (ilk kisi/grup listesi, sayaclar): istegi baslatan
// oturum degistiyse yanit atilir.
export const sameSession = shouldApplyHistory;

// Giris ve cikista oturuma ait her sey sifirlanir (yeni oturum bos baslar).
export function emptySessionState() {
  return {
    uploadInFlight: null,
    pendingCount: 0,
    contacts: [],
    groups: [],
    people: [], // kapali/silinmis hesaplar (eski mesajlarin gonderen adi icin)
    cleanupProposals: [], // dosya temizligi teklifleri (yalnizca bu oturumun onaylayacagi acik olanlar)
    cleanupSeq: 0, // cleanup:updated sayaci (gec gelen cleanup:list yaniti daha yeni guncellemeyi ezmesin)
    cleanupLast: {}, // teklif no -> o teklifi son guncelleyen sayac degeri
    cleanupNotice: null, // 'skipped' teklif bilgisi { id, peerType, peerId, text }
    presence: {},
    myStatus: null, // kendi durumum { key, text } (kisi listesinde yoktur)
    messages: {},
    unread: {},
    activeConversation: null,
    composerFocusRequest: 0,
    composerFocusHandled: 0,
  };
}
