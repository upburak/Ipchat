// Grup ayarlari penceresi (tasarim 2026-12-02 §4) icin saf yardimcilar. Hicbiri firlatmaz.
// Yetki gosterimi kolaylik icindir; asil denetim sunucudadir (§5).
import { normalizeQuery } from './forward.js';
import { displayNameOf, titleOf } from './profile.js';

export const GROUP_NAME_MAX = 60;
export const ACK_TIMEOUT_MS = 10000;
export const NO_SOCKET = 'Bağlantı koptu, tekrar dene';
export const NO_REPLY = 'Sunucu yanıt vermedi, tekrar dene';
// Grup ayarlarinda zaman asimi: eski sunucu bu olaylari bilmez ve hic yanit vermez.
export const UNEXPECTED_REPLY = 'Beklenmeyen yanıt, tekrar dene.';
export const NO_REPLY_GROUP = 'Sunucu yanıt vermedi. Sunucu eski sürümdeyse güncellenmesi gerekir.';
export const READ_ONLY_NOTE = 'Adı yalnızca grubu oluşturan ya da yönetici değiştirebilir';

// Grubu olusturan ya da sunucu yoneticisi. Tur karisikligi (ör. '1' ile 1) yetki vermez.
export function canManageGroup(group, currentUser) {
  if (!group || typeof group !== 'object' || !currentUser || typeof currentUser !== 'object') return false;
  if (currentUser.isAdmin === true) return true;
  return Number.isInteger(currentUser.id) && group.created_by === currentUser.id;
}

// Sunucudaki (server/src/group-text.js) ile ayni sinif: denetim (Cc), bicim (Cf: sifir genislik,
// yon degistirme/izolasyon, BOM, yumusak tire) ve satir/paragraf ayiricilari.
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;

export function cleanGroupName(name) {
  if (typeof name !== 'string') return '';
  return name.replace(INVISIBLE, '').trim();
}

// Sunucuyla ayni kurallar: bos olmaz, en cok 60 kod noktasi. Gecerliyse temizlenmis ad doner.
export function validateGroupName(name) {
  const clean = cleanGroupName(name);
  if (!clean) return { ok: false, error: 'Grup adı boş olamaz' };
  if ([...clean].length > GROUP_NAME_MAX) return { ok: false, error: `Grup adı en çok ${GROUP_NAME_MAX} karakter olabilir` };
  return { ok: true, name: clean };
}

// Eklenebilecek kisiler: onayli (kisi listesi sunucudan zaten yalnizca onaylilari getirir; status
// alani varsa ve 'active' degilse yine elenir), grupta olmayan, kendin olmayan. Turkce arama.
export function addCandidates(contacts, members, query, selfId) {
  const memberIds = new Set((Array.isArray(members) ? members : []).filter((m) => m && typeof m === 'object').map((m) => m.id));
  const q = normalizeQuery(query);
  const out = [];
  for (const c of Array.isArray(contacts) ? contacts : []) {
    if (!c || typeof c !== 'object' || !Number.isInteger(c.id)) continue;
    if (typeof c.username !== 'string' || !c.username.trim()) continue;
    if (c.status !== undefined && c.status !== 'active') continue;
    if (c.id === selfId || memberIds.has(c.id)) continue;
    if (q && ![displayNameOf(c), c.username, titleOf(c)].some((t) => normalizeQuery(t).includes(q))) continue;
    out.push(c);
  }
  return out;
}

export function summarizeAdded(added) {
  const names = (Array.isArray(added) ? added : [])
    .map((u) => (u && typeof u.username === 'string' ? displayNameOf(u) : ''))
    .filter(Boolean);
  if (names.length === 0) return 'Seçilen kişiler zaten grupta';
  return `${names.join(', ')} eklendi`;
}

// Uye listesi: kurucu once, sonra ada gore (Turkce); kurucu ve "sen" isaretli.
export function memberRows(group, currentUser) {
  const list = group && Array.isArray(group.members) ? group.members : [];
  const selfId = currentUser?.id;
  return list
    .filter((m) => m && typeof m === 'object' && Number.isInteger(m.id) && typeof m.username === 'string')
    .map((m) => ({
      id: m.id,
      name: displayNameOf(m),
      title: titleOf(m),
      person: m,
      creator: m.id === group.created_by,
      self: m.id === selfId,
    }))
    .sort((a, b) => (a.creator !== b.creator ? (a.creator ? -1 : 1) : a.name.localeCompare(b.name, 'tr')));
}

// Sunucunun { group, members } yanitini (group:updated ve ack) liste ogesine cevirir.
export function groupFromUpdate(payload) {
  const group = payload && typeof payload === 'object' ? payload.group : null;
  if (!group || typeof group !== 'object' || !Number.isInteger(group.id) || typeof group.name !== 'string') return null;
  const members = Array.isArray(payload.members) ? payload.members : [];
  return { ...group, members };
}

// Onayli soket istegi: soket yok/bagli degilse hic gonderilmez (sonradan sessizce gitmesin),
// 10 sn'de yanit yoksa NO_REPLY, sunucu hatasi aynen gosterilir.
export function requestAck(socket, event, payload, ms = ACK_TIMEOUT_MS, noReplyText = NO_REPLY) {
  return new Promise((resolve, reject) => {
    if (!socket || !socket.connected) return reject(new Error(NO_SOCKET));
    socket.timeout(ms).emit(event, payload, (err, res) => {
      if (err) return reject(new Error(noReplyText));
      if (!res || typeof res !== 'object') return reject(new Error(UNEXPECTED_REPLY));
      if (typeof res.error === 'string') return reject(new Error(res.error));
      resolve(res);
    });
  });
}

// Basarili eklemeden sonra secim: eklenenler ve artik uye olanlar cikar; istek surerken
// isaretlenen diger kutular kalir.
export function remainingSelection(selected, added, members) {
  const drop = new Set();
  for (const u of Array.isArray(added) ? added : []) if (u && typeof u === 'object') drop.add(u.id);
  for (const m of Array.isArray(members) ? members : []) if (m && typeof m === 'object') drop.add(m.id);
  return (Array.isArray(selected) ? selected : []).filter((id) => !drop.has(id));
}

// Yeniden baglaninca gelen grup listesi: gelenler guncellenir ya da sona eklenir; yerelde olup
// listede olmayanlar silinmez (uye cikarma yok; liste gecici olarak eksik donerse kaybolmasin).
export function mergeGroups(existing, fetched) {
  const out = (Array.isArray(existing) ? existing : []).filter((g) => g && Number.isInteger(g.id));
  if (!Array.isArray(fetched)) return out;
  const next = [...out];
  for (const g of fetched) {
    if (!g || typeof g !== 'object' || !Number.isInteger(g.id) || typeof g.name !== 'string') continue;
    const i = next.findIndex((x) => x.id === g.id);
    if (i === -1) next.push(g);
    else next[i] = { ...next[i], ...g };
  }
  return next;
}
