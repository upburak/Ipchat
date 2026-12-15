import { useStore } from '../state/store.js';
import { uploadFile } from './upload.js';

async function request(pathname, { method = 'GET', body, auth = false, isForm = false } = {}) {
  const { serverUrl, token } = useStore.getState();
  const headers = {};
  if (!isForm) headers['Content-Type'] = 'application/json';
  if (auth) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${serverUrl}${pathname}`, {
    method,
    headers,
    body: isForm ? body : body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && auth) {
      useStore.getState().logout('Oturumun sonlandırıldı. Lütfen tekrar giriş yap.');
    }
    throw new Error(data.error || 'İstek tamamlanamadı. Bağlantını kontrol edip tekrar dene.');
  }
  return data;
}

// Çıkışta oturumu sunucuda da bitir (hata olsa da çıkış sürer; 401 yolundan geçmez).
function endServerSession() {
  const { serverUrl, token } = useStore.getState();
  if (!token) return;
  fetch(`${serverUrl}/api/logout`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
}

export const api = {
  logout: endServerSession,
  register: (username, password) => request('/api/register', { method: 'POST', body: { username, password } }),
  login: (username, password) => request('/api/login', { method: 'POST', body: { username, password } }),
  loginWithPin: (deviceToken, pin) => request('/api/login-pin', { method: 'POST', body: { deviceToken, pin } }),
  setPin: (pin) => request('/api/pin/set', { method: 'POST', body: { pin }, auth: true }),
  me: () => request('/api/me', { auth: true }),

  adminPendingCount: () => request('/api/admin/pending-count', { auth: true }),
  adminListUsers: () => request('/api/admin/users', { auth: true }),
  adminAction: (id, action) => request(`/api/admin/users/${id}/${action}`, { method: 'POST', auth: true }),

  // Dosya temizligi (sunucu 0.6.9+; yalnizca yonetici): ozet + bekleyen teklifler, sahipsiz dosya silme.
  adminCleanup: () => request('/api/admin/cleanup', { auth: true }),
  adminDeleteOrphans: () => request('/api/admin/cleanup/orphans/delete', { method: 'POST', auth: true }),

  listUsers: () => request('/api/users', { auth: true }),
  // Kapali/silinmis hesaplar dahil hafif liste (eski mesajlarin gonderen adi icin; sunucu 0.6.8+).
  listPeople: () => request('/api/people', { auth: true }),

  // Profil (sunucu 0.6.8+): yanit { id, username, displayName, title, avatarUrl }.
  updateProfile: (body) => request('/api/profile', { method: 'PATCH', body, auth: true }),
  uploadAvatar: (blob) => {
    const form = new FormData();
    form.append('file', blob, 'avatar.jpg');
    return request('/api/profile/avatar', { method: 'POST', body: form, auth: true, isForm: true });
  },
  removeAvatar: () => request('/api/profile/avatar', { method: 'DELETE', auth: true }),
  // Kullanici durumu (sunucu 0.9+): yanit { statusKey, statusText }; 'cevrimici' secmek durumu temizler.
  setStatus: ({ key, text }) => request('/api/profile/status', { method: 'PUT', body: { key, text }, auth: true }),
  adminUpdateProfile: (id, body) => request(`/api/admin/users/${id}/profile`, { method: 'PATCH', body, auth: true }),
  adminRemoveAvatar: (id) => request(`/api/admin/users/${id}/avatar`, { method: 'DELETE', auth: true }),
  listGroups: () => request('/api/groups', { auth: true }),
  listUnread: () => request('/api/unread', { auth: true }),
  markRead: (type, id) => request('/api/read', { method: 'POST', body: { type, id }, auth: true }),
  listMessages: (params) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/api/messages?${qs}`, { auth: true });
  },

  // Konusmada arama (sunucu 0.6.7+): { results, truncated, nextBefore }; around: mesaj dizisi.
  searchMessages: (params) => request(`/api/messages/search?${new URLSearchParams(params).toString()}`, { auth: true }),
  messagesAround: (params) => request(`/api/messages/around?${new URLSearchParams(params).toString()}`, { auth: true }),

  // Ortak klasorler (sunucu 0.10+; yalnizca sunucuda duran klasorler): seviye 'read'|'write'|'full'.
  listFolders: () => request('/api/folders', { auth: true }),
  folderFiles: (id, path = '') =>
    request(`/api/folders/${id}/files${path ? `?path=${encodeURIComponent(path)}` : ''}`, { auth: true }),
  createFolderDir: (id, path, name) => request(`/api/folders/${id}/dirs`, { method: 'POST', body: { path, name }, auth: true }),
  deleteFolderDir: (id, path) => request(`/api/folders/${id}/dirs?path=${encodeURIComponent(path)}`, { method: 'DELETE', auth: true }),
  deleteFolderFile: (id, fileId) => request(`/api/folders/${id}/files/${fileId}`, { method: 'DELETE', auth: true }),
  folderLog: () => request('/api/folders/log?limit=200', { auth: true }),
  // Indirme kimlik ister: fetch + Bearer -> blob -> a[download] (ozgun ad). 401'de oturum kapanir.
  downloadFolderFile: async (id, file) => {
    const { serverUrl, token } = useStore.getState();
    const res = await fetch(`${serverUrl}/api/folders/${id}/files/${file.id}/download`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) useStore.getState().logout('Oturumun sonlandırıldı. Lütfen tekrar giriş yap.');
      throw new Error(data.error || 'Dosya indirilemedi. Bağlantını kontrol edip tekrar dene.');
    }
    const blob = await res.blob();
    const href = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = href;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 10000);
  },
  startFolderUpload: (id, file, onProgress, path = '') => {
    const { serverUrl, token } = useStore.getState();
    const handle = uploadFile(file, {
      url: `${serverUrl}/api/folders/${id}/files${path ? `?path=${encodeURIComponent(path)}` : ''}`,
      token,
      onProgress,
      accept: (d) => Boolean(d.file),
      tooBigText: 'Dosya çok büyük (en çok 200 MB)',
    });
    const promise = handle.promise.catch((err) => {
      if (err && err.status === 401) useStore.getState().logout('Oturumun sonlandırıldı. Lütfen tekrar giriş yap.');
      throw err;
    });
    return { promise, abort: handle.abort };
  },

  // Klasor yonetimi (yalnizca yonetici). entries: [{ userId, level }], userId 0 = herkes.
  adminFolders: () => request('/api/admin/folders', { auth: true }),
  adminCreateFolder: (name) => request('/api/admin/folders', { method: 'POST', body: { name }, auth: true }),
  adminRenameFolder: (id, name) => request(`/api/admin/folders/${id}`, { method: 'PATCH', body: { name }, auth: true }),
  adminSetFolderQuota: (id, quotaGb) => request(`/api/admin/folders/${id}`, { method: 'PATCH', body: { quotaGb }, auth: true }),
  adminDeleteFolder: (id) => request(`/api/admin/folders/${id}`, { method: 'DELETE', auth: true }),
  adminSetFolderAccess: (id, entries) =>
    request(`/api/admin/folders/${id}/access`, { method: 'PUT', body: { entries }, auth: true }),
  adminFolderLog: () => request('/api/admin/folders/log?limit=200', { auth: true }),

  // Iptal edilebilir yukleme: { promise, abort() }. 401'de oturum diger istekler gibi kapanir.
  startUpload: (file, onProgress) => {
    const { serverUrl, token } = useStore.getState();
    const handle = uploadFile(file, { url: `${serverUrl}/api/upload`, token, onProgress });
    const promise = handle.promise.catch((err) => {
      if (err && err.status === 401) {
        useStore.getState().logout('Oturumun sonlandırıldı. Lütfen tekrar giriş yap.');
      }
      throw err;
    });
    return { promise, abort: handle.abort };
  },

  // Imza geriye uyumlu: upload(file) hala bir Promise doner.
  upload: (file, onProgress) => api.startUpload(file, onProgress).promise,
};
