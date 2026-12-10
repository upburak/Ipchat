// PC klasörü ajanı (tasarım 2026-12-09 §12): ana süreçten sunucuya AYRI soket bağlantısı. Yetki kararı vermez;
// sunucunun istediği işi, yalnızca kullanıcının "paylaş" dediği klasörler içinde yapar (host-fs güvenlik kuralları).
import crypto from 'node:crypto';
import fs from 'node:fs';
import { listDir, listSubdirs, makeDir, removeDir, readChunk, writeChunk, commitWrite, abortWrite, removeFile } from './host-fs.js';

export const newKey = () => crypto.randomBytes(16).toString('hex');

// connect(url, { token }) -> soket (socket.io-client benzeri); store: { load(), save(config) }.
export function createFolderAgent({ connect, store, isDir = (p) => fs.statSync(p).isDirectory(), onChange = () => {} }) {
  let socket = null;
  let status = { state: 'idle', error: '' }; // idle | connecting | connected | error
  const setStatus = (state, error = '') => {
    status = { state, error };
    onChange();
  };

  const folders = () => (Array.isArray(store.load().sharedFolders) ? store.load().sharedFolders : []);
  const saveFolders = (list) => store.save({ ...store.load(), sharedFolders: list });
  const rootOf = (key) => folders().find((f) => f.key === key)?.path ?? null;

  // Sunucudan gelen istek: { key, ... } -> yanıt ya da { error }.
  const ops = {
    'host:list': (root, p) => ({ files: listDir(root, p.dir), dirs: listSubdirs(root, p.dir) }),
    'host:mkdir': (root, p) => makeDir(root, p.dir, p.name),
    'host:rmdir': (root, p) => (removeDir(root, p.dir), { ok: true }),
    'host:read': (root, p) => readChunk(root, p.name, p.offset, p.length, p.dir),
    'host:write': (root, p) => (writeChunk(root, p.tmpId, p.offset, p.data), { ok: true }),
    'host:commit': (root, p) => commitWrite(root, p.tmpId, p.name, p.overwrite === true, p.dir),
    'host:abort': (root, p) => (abortWrite(root, p.tmpId), { ok: true }),
    'host:delete': (root, p) => (removeFile(root, p.name, p.dir), { ok: true }),
  };

  function wire(s) {
    s.on('connect', () => setStatus('connected'));
    s.on('disconnect', () => setStatus('connecting'));
    s.on('connect_error', (e) => setStatus('error', String(e?.message ?? e).slice(0, 80)));
    s.on('connect', () => s.emit('agent:hello', { folders: folders().map(({ key, name }) => ({ key, name })) }, () => {}));
    for (const [event, fn] of Object.entries(ops)) {
      s.on(event, (payload, ack) => {
        const done = typeof ack === 'function' ? ack : () => {};
        try {
          const root = rootOf(payload?.key);
          if (!root) return done({ error: 'Klasör paylaşılmıyor' });
          done(fn(root, payload));
        } catch (err) {
          done({ error: err?.message ?? 'İşlem yapılamadı' }); // ayrıntı yerel; sunucu genel hata gösterir
        }
      });
    }
  }

  return {
    folders,
    status: () => status,
    start({ url, token }) {
      socket?.disconnect();
      setStatus('connecting');
      socket = connect(url, { token });
      wire(socket);
    },
    stop() {
      socket?.disconnect();
      socket = null;
      setStatus('idle');
    },
    addFolder(dirPath, name) {
      if (typeof dirPath !== 'string' || !isDir(dirPath)) throw new Error('Klasör bulunamadı');
      const entry = { key: newKey(), name: String(name ?? '').slice(0, 60) || 'Klasör', path: dirPath };
      saveFolders([...folders(), entry]);
      socket?.emit('agent:share', { key: entry.key, name: entry.name }, () => {});
      return entry;
    },
    removeFolder(key) {
      saveFolders(folders().filter((f) => f.key !== key));
      socket?.emit('agent:unshare', { key }, () => {});
    },
  };
}
