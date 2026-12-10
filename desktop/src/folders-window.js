// Klasörler penceresi: saf yardımcılar (electron'a bağlı değil). Pencere, bağlı sunucunun web arayüzünü
// `?view=folders` ile açar (FoldersPanel tek başına); oturum ana pencereyle aynı origin'de paylaşılır.
// Tasarım: docs/superpowers/specs/2026-12-09-ortak-klasorler-design.md §14

// shortcut: pencere boyutu/konumu kaydedilmez, her açılışta varsayılan; istenirse config.json'a eklenir.
export function foldersWindowUrl(serverUrl) {
  try {
    const u = new URL(serverUrl);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return `${u.origin}/?view=folders`;
  } catch {
    return null;
  }
}

export function foldersWindowOptions(backgroundColor) {
  return {
    width: 960,
    height: 620,
    minWidth: 640,
    minHeight: 420,
    resizable: true,
    autoHideMenuBar: true,
    show: false,
    title: 'Ipchat Klasörler',
    backgroundColor,
  };
}

// Ana pencere oturumu bu biçimde ana sürece verir, klasörler penceresi oradan alır (belirteç bellekte tutulur).
// Geçersiz her şey null: pencere "oturum yok" gösterir.
const str = (v, max) => (typeof v === 'string' && v.length > 0 && v.length <= max ? v : null);
export function cleanFoldersSession(value) {
  const v = value && typeof value === 'object' ? value : null;
  const u = v && v.user && typeof v.user === 'object' ? v.user : null;
  const token = v && str(v.token, 512);
  const username = u && str(u.username, 200);
  if (!token || !username || !Number.isInteger(u.id) || u.id < 1) return null;
  const opt = (x) => (typeof x === 'string' && x.length <= 500 ? x : null);
  return {
    token,
    user: { id: u.id, username, isAdmin: u.isAdmin === true, displayName: opt(u.displayName), title: opt(u.title), avatarUrl: opt(u.avatarUrl) },
  };
}
