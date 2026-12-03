// Profil (gorunen ad, unvan, resim) icin saf yardimcilar (tasarim 2026-12-03-profil-ve-kullanici-silme §6).
// Hicbiri firlatmaz; sunucudan gelen ya da bozuk veriye karsi savunmalidir.
import { initial, avatarColor } from './avatar.js';
import { matchesSearch } from './format.js';

export const DELETED_NAME = 'Silinmiş kullanıcı';
export const PROFILE_TEXT_MAX = 40;
export const AVATAR_SIZE = 256;
export const AVATAR_SOURCE_MAX = 25 * 1024 * 1024; // kaynak resim; kucultulmus sonuc sunucuya gider (en cok 512 KB)
export const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

// Sunucunun avatar adresi (tasarim §3). Dosya mesajlarinin yukleme adresinden (files.js) ayridir.
const AVATAR_URL = /^\/uploads\/avatars\/[0-9a-f]{32}\.(jpg|png|webp)$/;
// Sunucudaki (server/src/group-text.js) ile ayni sinif: denetim, bicim, satir/paragraf ayiricilari.
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\u3164\u2800\u115F\u1160\uFFA0]/gu;

const isObject = (v) => Boolean(v) && typeof v === 'object';
const str = (v) => (typeof v === 'string' ? v : '');

export function isAvatarUrl(value) {
  return typeof value === 'string' && AVATAR_URL.test(value);
}

export function isDeleted(person) {
  return isObject(person) && person.deleted === true;
}

// Gosterim adi: silinmis -> sabit ad; aksi halde displayName, yoksa giris adi.
export function displayNameOf(person) {
  if (!isObject(person)) return '';
  if (person.deleted === true) return DELETED_NAME;
  return str(person.displayName).trim() || str(person.username).trim();
}

// Taklit onlemi: görünen ad giriş adından farklıysa giriş adı (karşı tarafın kim olduğu anlaşılsın); yoksa ''.
export function loginNameOf(person) {
  if (!isObject(person) || person.deleted === true) return '';
  const username = str(person.username).trim();
  const name = str(person.displayName).trim();
  if (!username || !name) return '';
  return name.toLocaleLowerCase('tr') === username.toLocaleLowerCase('tr') ? '' : username;
}

// title ipucu metni: "Görünen Ad (giriş adı: ali)"; fark yoksa yalnızca ad.
export function loginNameTitle(person) {
  const name = displayNameOf(person);
  const login = loginNameOf(person);
  return login ? `${name} (giriş adı: ${login})` : name;
}

// Yönetici "Sil" düğmesi: kendi hesabın ve yönetici hesabı silinemez (sunucu da reddeder).
export function canDeleteUser(user, myId) {
  return isObject(user) && user.id !== myId && user.isAdmin !== true;
}

export function titleOf(person) {
  if (!isObject(person) || person.deleted === true) return '';
  return str(person.title).trim();
}

// Avatar: resim varsa url; yoksa harf + renk. Silinmiste '?' ve renk '' (CSS .avatar.deleted soluk ton verir).
export function avatarOf(person) {
  if (isDeleted(person)) return { url: '', letter: '?', color: '', deleted: true };
  const name = displayNameOf(person);
  return {
    url: isObject(person) && isAvatarUrl(person.avatarUrl) ? person.avatarUrl : '',
    letter: initial(name),
    color: avatarColor(name),
    deleted: false,
  };
}

export function cleanProfileText(value) {
  return typeof value === 'string' ? value.replace(INVISIBLE, '').trim() : '';
}

// Sunucuyla ayni kural: her alan en cok 40 kod noktasi; bos gorunen ad = giris adina don.
export function validateProfile(input) {
  const src = isObject(input) ? input : {};
  const displayName = cleanProfileText(src.displayName);
  const title = cleanProfileText(src.title);
  if ([...displayName].length > PROFILE_TEXT_MAX) {
    return { ok: false, error: `Görünen ad en çok ${PROFILE_TEXT_MAX} karakter olabilir` };
  }
  if ([...title].length > PROFILE_TEXT_MAX) {
    return { ok: false, error: `Ünvan en çok ${PROFILE_TEXT_MAX} karakter olabilir` };
  }
  return { ok: true, displayName, title };
}

// Resmi 256x256'ya merkezden kare kirpma: kaynaktan (sx, sy, side x side) alinip size x size'a cizilir.
export function avatarCrop(width, height) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;
  const side = Math.floor(Math.min(width, height));
  if (side < 1) return null;
  return {
    sx: Math.floor((width - side) / 2),
    sy: Math.floor((height - side) / 2),
    side,
    size: AVATAR_SIZE,
  };
}

// JPEG saydamlik tasimaz (saydam pikseller siyah olurdu): RGBA verisini beyaz zemine yayar, alfa 255 olur.
// Yerinde calisir; renk sabiti yok (ham sayi islemi). pixels: Uint8ClampedArray ya da dizi (r,g,b,a ...).
export function flattenAlpha(pixels) {
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    const a = pixels[i + 3];
    if (a === 255) continue;
    const k = a / 255;
    for (let c = 0; c < 3; c++) pixels[i + c] = Math.round(pixels[i + c] * k + 255 * (1 - k));
    pixels[i + 3] = 255;
  }
  return pixels;
}

export function checkAvatarFile(file) {
  if (!isObject(file)) return { ok: false, error: 'Resim seçilemedi' };
  if (!AVATAR_TYPES.includes(file.type)) return { ok: false, error: 'Yalnızca JPEG, PNG ya da WebP resim seçebilirsin' };
  if (!(file.size > 0)) return { ok: false, error: 'Seçilen dosya boş' };
  if (file.size > AVATAR_SOURCE_MAX) return { ok: false, error: 'Resim çok büyük (en çok 25 MB)' };
  return { ok: true };
}

// Gonderen: once kisi listesi (guncel), sonra people (kapali/silinmis hesaplar).
export function findPerson(id, contacts, people) {
  for (const list of [contacts, people]) {
    if (!Array.isArray(list)) continue;
    const p = list.find((x) => isObject(x) && x.id === id);
    if (p) return p;
  }
  return null;
}

// Mesajin gonderen adi; bulunamazsa fallback ('' = ad gosterme).
export function senderLabel(id, contacts, people, fallback = '') {
  const p = findPerson(id, contacts, people);
  return p ? displayNameOf(p) || fallback : fallback;
}

// Arama: gorunen ad, giris adi ya da unvan (Turkce buyuk/kucuk).
export function matchesPerson(person, query) {
  if (!isObject(person)) return false;
  return (
    matchesSearch(displayNameOf(person), query) ||
    matchesSearch(person.username, query) ||
    matchesSearch(person.title, query)
  );
}

const pick = (payload) => ({
  displayName: typeof payload.displayName === 'string' ? payload.displayName : null,
  title: typeof payload.title === 'string' ? payload.title : null,
  avatarUrl: typeof payload.avatarUrl === 'string' ? payload.avatarUrl : null,
});

// 'profile:updated' olayini oturum durumuna uygular. Doner: degisen alanlar (degisiklik yoksa {}).
// Girdi degistirilmez; ayni olay iki kez gelse sonuc ayni.
export function applyProfileUpdate(state, payload) {
  if (!isObject(payload) || !Number.isInteger(payload.id)) return {};
  const id = payload.id;
  const deleted = payload.deleted === true;
  const fields = pick(payload);
  const patch = (p) => (isObject(p) && p.id === id ? { ...p, ...fields } : p);
  const out = {};

  if (Array.isArray(state.contacts)) {
    out.contacts = deleted ? state.contacts.filter((c) => !(isObject(c) && c.id === id)) : state.contacts.map(patch);
  }
  if (Array.isArray(state.groups)) {
    out.groups = state.groups.map((g) => {
      if (!isObject(g) || !Array.isArray(g.members)) return g;
      const members = deleted
        ? g.members.filter((m) => !(isObject(m) && m.id === id))
        : g.members.map(patch);
      return { ...g, members };
    });
  }
  if (Array.isArray(state.people)) {
    const tomb = { id, username: null, displayName: null, title: null, avatarUrl: null, deleted: true };
    if (deleted) {
      out.people = state.people.some((p) => isObject(p) && p.id === id)
        ? state.people.map((p) => (isObject(p) && p.id === id ? tomb : p))
        : [...state.people, tomb];
    } else {
      out.people = state.people.map(patch); // yoksa eklenmez: kisi listesi zaten karsiliyor
    }
  }
  out.currentUser =
    !deleted && isObject(state.currentUser) && state.currentUser.id === id
      ? { ...state.currentUser, ...fields }
      : state.currentUser;

  const active = state.activeConversation;
  if (isObject(active) && active.type === 'user' && active.id === id) {
    if (deleted) out.activeConversation = null;
    else {
      const person = (out.contacts || state.contacts || []).find((c) => isObject(c) && c.id === id);
      const name = person ? displayNameOf(person) : '';
      if (name && name !== active.name) out.activeConversation = { ...active, name };
    }
  }
  return out;
}

// Yonetici "Sil" onayi (tasarim §5): gorunen ad VE giris adi yazilir.
export function deleteConfirmText(user) {
  const username = str(user?.username);
  const name = displayNameOf(user);
  const who = name && name !== username ? `${name} (giriş adı: ${username}) hesabı` : `${username} adlı hesap`;
  return `${who} silinsin mi? Hesap, giriş ve profil silinir; mesajları kalır, "${DELETED_NAME}" görünür. Geri alınamaz.`;
}

