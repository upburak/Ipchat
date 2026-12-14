import { FOLDER_BACK, FOLDER_FRONT } from '../lib/folder-icon.js';
import { useEffect, useRef, useState } from 'react';
import { useStore } from '../state/store.js';
import { api } from '../lib/api.js';
import { identityOf } from '../lib/upload-guard.js';
import { sameSession } from '../lib/messages.js';
import { fileExtLabel, fileKind, formatSize } from '../lib/files.js';
import FileIcon from './FileIcon.jsx';
import {
  FOLDER_MAX_BYTES,
  LEVEL_LABELS,
  NO_FOLDER_UPLOAD_NOTE,
  canDeleteFile,
  canUpload,
  fileTypeLabel,
  sortFiles,
  crumbs,
  parentPath,
  describeLog,
  whenText,
  hostLabel,
  locationLabel,
  quotaText,
  folderTooltip,
} from '../lib/folders.js';
import ConfirmDialog from './ConfirmDialog.jsx';
import FolderAdminDialog from './FolderAdminDialog.jsx';

// Ortak klasor gezgini (tasarim 2026-12-09, asama 1: yalnizca sunucuda duran duz klasorler).
// Yetkiyi yalnizca sunucu belirler; burada yalnizca dugmeler yetkiye gore gizlenir.
// Her yanit, istegi baslatan oturum hala aciksa (sameSession) ve secili klasor ayniysa uygulanir.
export default function FoldersPanel({ dragActive = false, dropHandlerRef }) {
  const myId = useStore((st) => st.currentUser?.id);
  const isAdmin = useStore((st) => Boolean(st.currentUser?.isAdmin));
  const [folders, setFolders] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [view, setView] = useState('files'); // 'files' | 'log'
  const [files, setFiles] = useState(null);
  const [level, setLevel] = useState(null);
  const [log, setLog] = useState(null);
  const [notice, setNotice] = useState(null); // { type: 'error'|'info', text }
  const [sort, setSort] = useState({ key: 'name', dir: 'asc' });
  const [path, setPath] = useState(''); // acik alt klasor ('' = kok)
  const [dirs, setDirs] = useState([]);
  const [newDir, setNewDir] = useState(null); // null = kapali, metin = acik form
  const pathRef = useRef('');
  const [upload, setUpload] = useState(null); // { name, index, total, pct }
  const [downloadingId, setDownloadingId] = useState(null);
  const [confirming, setConfirming] = useState(null); // dosya ya da { isDir, name, path }
  const [adminOpen, setAdminOpen] = useState(null); // { trigger }
  const selectedRef = useRef(null);
  const uploadRef = useRef(null); // { abort }
  const mounted = useRef(true);
  const stateRef = useRef({});
  stateRef.current = { selectedId, level, view };

  const sessionGuard = () => {
    const start = identityOf(useStore.getState());
    return () => mounted.current && sameSession(start, identityOf(useStore.getState()));
  };

  function loadFolders() {
    const live = sessionGuard();
    return api
      .listFolders()
      .then((list) => {
        if (!live()) return;
        setFolders(list);
        setLoadError('');
        // Secili klasor artik gorunmuyorsa (yetki alindi, silindi) secim kalkar.
        if (selectedRef.current && !list.some((f) => f.id === selectedRef.current)) select(null);
      })
      .catch((err) => {
        if (live()) setLoadError(err.message);
      });
  }

  function loadFiles(id) {
    const live = sessionGuard();
    const asked = pathRef.current;
    return api
      .folderFiles(id, asked)
      .then((res) => {
        if (!live() || selectedRef.current !== id || pathRef.current !== asked) return;
        setFiles(res.files);
        setDirs(Array.isArray(res.dirs) ? res.dirs : []);
        setLevel(res.folder?.level ?? null);
      })
      .catch((err) => {
        if (!live() || selectedRef.current !== id || pathRef.current !== asked) return;
        setFiles([]);
        setDirs([]);
        setNotice({ type: 'error', text: err.message });
        if (asked) openDir(''); // alt klasor silinmis/erisilemiyor: kok klasore don
      });
  }

  function openDir(p) {
    pathRef.current = p;
    setPath(p);
    setFiles(null);
    setDirs([]);
    setNewDir(null);
    if (selectedRef.current != null) loadFiles(selectedRef.current);
  }

  function select(id) {
    selectedRef.current = id;
    pathRef.current = '';
    setPath('');
    setSelectedId(id);
    setFiles(null);
    setDirs([]);
    setNewDir(null);
    setLevel(null);
    setNotice(null);
    if (id != null) loadFiles(id);
  }

  function showLog() {
    setView('log');
    setLog(null);
    const live = sessionGuard();
    api
      .folderLog()
      .then((list) => {
        if (live()) setLog(Array.isArray(list) ? list : list?.entries || []);
      })
      .catch((err) => {
        if (live()) {
          setLog([]);
          setNotice({ type: 'error', text: err.message });
        }
      });
  }

  useEffect(() => {
    mounted.current = true;
    loadFolders();
    // 5 sn'de bir kendini yeniler (kullanıcı isteği); yükleme/indirme sürerken ve gizli sekmede atlanır.
    const timer = setInterval(() => {
      if (document.hidden || uploadRef.current) return;
      loadFolders();
      // Çevrimdışı PC'nin dosya listesi yenilenmez (hata/boşalma olmasın); klasör listesi durumu güncel tutar.
      if (selectedRef.current != null && !stateRef.current.hostOffline) loadFiles(selectedRef.current);
    }, 5000);
    // Pencerenin herhangi bir yerine birakilan dosyalar acik klasore gider (ChatApp yonlendirir).
    const handler = (list) => stateRef.current.handleFiles?.(list);
    if (dropHandlerRef) dropHandlerRef.current = handler;
    return () => {
      mounted.current = false;
      clearInterval(timer);
      uploadRef.current?.abort();
      if (dropHandlerRef && dropHandlerRef.current === handler) dropHandlerRef.current = null;
    };
  }, []);

  stateRef.current.handleFiles = async (fileList) => {
    const { selectedId: id, level: lvl, view: v } = stateRef.current;
    if (id == null || v !== 'files' || !canUpload(lvl)) {
      setNotice({ type: 'info', text: NO_FOLDER_UPLOAD_NOTE });
      return;
    }
    if (uploadRef.current) {
      setNotice({ type: 'info', text: 'Önceki dosya hâlâ gönderiliyor; bitince tekrar dene.' });
      return;
    }
    const list = Array.from(fileList || []);
    const live = sessionGuard();
    setNotice(null);
    const failures = [];
    for (let i = 0; i < list.length; i += 1) {
      const file = list[i];
      if (file.size > FOLDER_MAX_BYTES) {
        failures.push(`${file.name}: çok büyük (en çok 200 MB)`);
        continue;
      }
      setUpload({ name: file.name, index: i + 1, total: list.length, pct: 0 });
      const handle = api.startFolderUpload(id, file, ({ loaded, total }) => {
        if (mounted.current) setUpload((u) => u && { ...u, pct: Math.round((loaded / total) * 100) });
      }, pathRef.current);
      uploadRef.current = handle;
      try {
        await handle.promise;
      } catch (err) {
        if (err?.code === 'ABORTED') break; // Iptal tum siradaki dosyalari durdurur
        failures.push(`${file.name}: ${err.message}`);
      }
      uploadRef.current = null;
      if (!live()) return;
    }
    uploadRef.current = null;
    if (!live()) return;
    setUpload(null);
    if (failures.length) setNotice({ type: 'error', text: failures.slice(0, 3).join(' · ') });
    if (selectedRef.current === id) loadFiles(id);
    loadFolders(); // dosya sayilari
  };

  async function download(file) {
    if (downloadingId != null) return;
    const live = sessionGuard();
    setDownloadingId(file.id);
    setNotice(null);
    try {
      await api.downloadFolderFile(selectedId, file);
    } catch (err) {
      if (live()) setNotice({ type: 'error', text: `${file.name}: ${err.message}` });
    } finally {
      if (mounted.current) setDownloadingId(null);
    }
  }

  async function remove() {
    const item = confirming;
    const id = selectedId;
    setConfirming(null);
    const live = sessionGuard();
    try {
      if (item.isDir) await api.deleteFolderDir(id, item.path);
      else await api.deleteFolderFile(id, item.id);
      if (live() && selectedRef.current === id) loadFiles(id);
      if (live()) loadFolders();
    } catch (err) {
      if (live()) setNotice({ type: 'error', text: `${item.name}: ${err.message}` });
    }
  }

  async function makeDir(e) {
    e.preventDefault();
    const name = (newDir || '').trim();
    if (!name) return;
    const id = selectedId;
    const live = sessionGuard();
    try {
      await api.createFolderDir(id, pathRef.current, name);
      if (!live()) return;
      setNewDir(null);
      if (selectedRef.current === id) loadFiles(id);
    } catch (err) {
      if (live()) setNotice({ type: 'error', text: err.message });
    }
  }

  const selected = folders?.find((f) => f.id === selectedId) || null;
  stateRef.current.hostOffline = Boolean(selected?.host && !selected.host.online);
  const uploading = upload !== null;

  return (
    <div className="folders-panel">
      <div className="folders-head">
        <h2>Klasörler</h2>
        {isAdmin && (
          <button type="button" className="btn-secondary" onClick={(e) => setAdminOpen({ trigger: e.currentTarget })}>
            Klasör yönetimi
          </button>
        )}
      </div>
      {loadError && <p className="error">{loadError}</p>}
      <div className="folders-body">
        <nav className="folders-list" aria-label="Klasör listesi">
          {folders && folders.length === 0 && (
            <p className="subtitle">
              Sana açılmış klasör yok. Yönetici bir klasör açıp sana yetki verince burada görünür.
            </p>
          )}
          {folders === null && !loadError && <p className="subtitle">Yükleniyor…</p>}
          {(folders || []).map((f) => (
            <button
              key={f.id}
              type="button"
              className={`folder-item${f.id === selectedId && view === 'files' ? ' active' : ''}`}
              aria-current={f.id === selectedId && view === 'files' ? 'true' : undefined}
              title={folderTooltip(f)}
              onClick={() => {
                setView('files');
                select(f.id);
              }}
            >
              <span className="folder-item-head">
                {/* Gerçek klasör görünümü: renkler temadan bağımsız sabittir */}
                <svg viewBox="0 0 24 20" width="22" height="18" aria-hidden="true" focusable="false">
                  <path d="M1 3.5A1.5 1.5 0 0 1 2.5 2h6.2l2 2.2h10.8A1.5 1.5 0 0 1 23 5.7V17a1.5 1.5 0 0 1-1.5 1.5h-19A1.5 1.5 0 0 1 1 17z" fill={FOLDER_BACK} />
                  <path d="M1 7.2A1.5 1.5 0 0 1 2.5 5.7h19A1.5 1.5 0 0 1 23 7.2V17a1.5 1.5 0 0 1-1.5 1.5h-19A1.5 1.5 0 0 1 1 17z" fill={FOLDER_FRONT} />
                </svg>
                <span className="folder-item-name" title={f.name}>
                  {f.name}
                </span>
              </span>
              <span className="folder-item-meta">
                {LEVEL_LABELS[f.level] || ''} · {f.fileCount} dosya
                {quotaText(f) && ` · ${quotaText(f)}`}
                {hostLabel(f) && ` · ${hostLabel(f)}`}
              </span>
              <span className="folder-item-meta">
                {locationLabel(f)}
              </span>
            </button>
          ))}
          <button
            type="button"
            className={`folder-item folder-item-log${view === 'log' ? ' active' : ''}`}
            aria-current={view === 'log' ? 'true' : undefined}
            onClick={showLog}
          >
            <span className="folder-item-name">Kayıtlarım</span>
          </button>
        </nav>

        <section className="folder-content" aria-label={view === 'log' ? 'Kayıtlarım' : selected?.name || 'Klasör içeriği'}>
          {notice && (
            <p className={notice.type === 'error' ? 'error' : 'subtitle'} role={notice.type === 'error' ? 'alert' : 'status'}>
              {notice.text}
            </p>
          )}
          {view === 'log' ? (
            <>
              <p className="subtitle">
                Yalnızca kendi işlemlerin görünür. Yönetici tüm kayıtları görebilir; kayıtlar silinemez.
              </p>
              {log === null && <p className="subtitle">Yükleniyor…</p>}
              {log && log.length === 0 && <p className="subtitle">Henüz kayıt yok.</p>}
              <ul className="folder-log">
                {(log || []).map((e) => (
                  <li key={e.id}>
                    <span className="folder-log-when">{whenText(e.at)}</span>
                    <span className={e.result === 'basarili' ? '' : 'folder-log-bad'}>{describeLog(e)}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : !selected ? (
            <p className="subtitle">Dosyalarını görmek için soldan bir klasör seç.</p>
          ) : (
            <>
              <div className="folder-title-row">
                <h3 title={selected.name}>{selected.name}</h3>
                <span className="chip chip-ok">{LEVEL_LABELS[level || selected.level]}</span>
                <button type="button" className="btn-secondary" onClick={() => loadFiles(selected.id)}>
                  Yenile
                </button>
                {canUpload(level) && (
                  <label className={`btn-primary folder-upload${uploading ? ' disabled' : ''}`}>
                    Dosya bırak
                    <input
                      type="file"
                      multiple
                      disabled={uploading}
                      onChange={(e) => {
                        const list = Array.from(e.target.files || []);
                        e.target.value = ''; // ayni dosya yeniden secilebilsin
                        stateRef.current.handleFiles(list);
                      }}
                    />
                  </label>
                )}
              </div>
              <nav className="folder-crumbs" aria-label="Klasör yolu">
                <button
                  type="button"
                  className="folder-up"
                  onClick={() => openDir(parentPath(path))}
                  disabled={path === ''}
                  aria-label="Üst klasöre çık"
                  title="Üst klasöre çık"
                >
                  ↑
                </button>
                <button type="button" onClick={() => openDir('')} disabled={path === ''}>
                  {selected.name}
                </button>
                {crumbs(path).map((c) => (
                  <span key={c.path}>
                    <span aria-hidden="true" className="folder-crumb-sep">›</span>
                    <button type="button" onClick={() => openDir(c.path)} disabled={c.path === path}>
                      {c.name}
                    </button>
                  </span>
                ))}
              </nav>
              {canUpload(level) &&
                (newDir === null ? (
                  <button type="button" className="btn-secondary folder-newdir" onClick={() => setNewDir('')}>
                    Yeni klasör
                  </button>
                ) : (
                  <form className="folder-newdir-form" onSubmit={makeDir}>
                    <input
                      autoFocus
                      value={newDir}
                      maxLength={200}
                      placeholder="Klasör adı"
                      aria-label="Yeni klasör adı"
                      onChange={(e) => setNewDir(e.target.value)}
                    />
                    <button type="submit" className="btn-primary" disabled={!newDir.trim()}>
                      Oluştur
                    </button>
                    <button type="button" className="btn-secondary" onClick={() => setNewDir(null)}>
                      Vazgeç
                    </button>
                  </form>
                ))}
              {uploading && (
                <div className="folder-upload-row" role="status">
                  <span className="folder-upload-name" title={upload.name}>
                    {upload.total > 1 ? `${upload.index}/${upload.total} · ` : ''}
                    {upload.name}
                  </span>
                  <progress max="100" value={upload.pct} aria-label={`${upload.name} yükleniyor`} />
                  <span>%{upload.pct}</span>
                  <button type="button" className="btn-secondary" onClick={() => uploadRef.current?.abort()}>
                    İptal
                  </button>
                </div>
              )}
              {files === null && <p className="subtitle">Yükleniyor…</p>}
              {files && files.length === 0 && dirs.length === 0 && <p className="subtitle">Bu klasör boş.</p>}
              {files && files.length + dirs.length > 0 && (
                <div className="folder-table-wrap">
                  <table className="folder-table">
                    <thead>
                      <tr>
                        {[
                          ['name', 'Ad'],
                          ['date', 'Tarih'],
                          ['type', 'Tür'],
                          ['size', 'Boyut'],
                          ['owner', 'Bırakan'],
                        ].map(([key, label]) => (
                          <th
                            key={key}
                            scope="col"
                            className={`col-${key}`}
                            aria-sort={sort.key === key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setSort((s0) => ({ key, dir: s0.key === key && s0.dir === 'asc' ? 'desc' : 'asc' }))
                              }
                            >
                              {label}
                              <span aria-hidden="true" className={sort.key === key ? '' : 'sort-idle'}>{sort.key !== key ? ' ↕' : sort.dir === 'asc' ? ' ▲' : ' ▼'}</span>
                            </button>
                          </th>
                        ))}
                        <th scope="col" className="col-actions">
                          <span className="sr-only">İşlemler</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {sortFiles(dirs, ['date', 'owner'].includes(sort.key) ? sort.key : 'name', sort.dir).map((d) => (
                        <tr key={`d:${d.path}`} className="folder-dir-row">
                          <td className="col-name" title={d.name}>
                            <svg viewBox="0 0 24 20" width="22" height="18" aria-hidden="true" focusable="false">
                              <path d="M1 3.5A1.5 1.5 0 0 1 2.5 2h6.2l2 2.2h10.8A1.5 1.5 0 0 1 23 5.7V17a1.5 1.5 0 0 1-1.5 1.5h-19A1.5 1.5 0 0 1 1 17z" fill={FOLDER_BACK} />
                              <path d="M1 7.2A1.5 1.5 0 0 1 2.5 5.7h19A1.5 1.5 0 0 1 23 7.2V17a1.5 1.5 0 0 1-1.5 1.5h-19A1.5 1.5 0 0 1 1 17z" fill={FOLDER_FRONT} />
                            </svg>
                            <button type="button" className="folder-dir-open" onClick={() => openDir(d.path)}>
                              {d.name}
                            </button>
                          </td>
                          <td className="col-date">{whenText(d.createdAt)}</td>
                          <td className="col-type">Dosya klasörü</td>
                          <td className="col-size">{d.fileCount} dosya</td>
                          <td className="col-owner">{d.ownerName}</td>
                          <td className="col-actions">
                            {level === 'full' && (
                              <button
                                type="button"
                                className="btn-danger"
                                aria-label={`Klasörü sil: ${d.name}`}
                                onClick={() => setConfirming({ isDir: true, name: d.name, path: d.path })}
                              >
                                Sil
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                      {sortFiles(files, sort.key, sort.dir).map((f) => (
                        <tr key={f.id}>
                          <td className="col-name" title={f.name}>
                            <FileIcon kind={fileKind(f.name)} label={fileExtLabel(f.name)} />
                            <span className="folder-file-name">{f.name}</span>
                          </td>
                          <td className="col-date">{whenText(f.createdAt)}</td>
                          <td className="col-type">{fileTypeLabel(f.name)}</td>
                          <td className="col-size">{formatSize(f.size)}</td>
                          <td className="col-owner">{f.ownerName}</td>
                          <td className="col-actions">
                            <button
                              type="button"
                              className="btn-secondary"
                              disabled={downloadingId === f.id}
                              aria-label={`İndir: ${f.name}`}
                              onClick={() => download(f)}
                            >
                              İndir
                            </button>
                            {canDeleteFile(level, f, myId) && (
                              <button
                                type="button"
                                className="btn-danger"
                                aria-label={`Sil: ${f.name}`}
                                onClick={() => setConfirming(f)}
                              >
                                Sil
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </section>
      </div>
      {dragActive && (
        <div className="drop-hint" aria-hidden="true">
          <div className="drop-hint-panel">
            {selected && canUpload(level) ? `Dosyayı "${selected.name}" klasörüne bırak` : 'Önce yazma yetkisi olan bir klasör seç'}
          </div>
        </div>
      )}
      {confirming && (
        <ConfirmDialog
          message={confirming.isDir ? `"${confirming.name}" klasörü ve içindeki her şey silinsin mi? Bu geri alınamaz.` : `"${confirming.name}" dosyası silinsin mi? Bu geri alınamaz.`}
          confirmLabel="Sil"
          onConfirm={remove}
          onCancel={() => setConfirming(null)}
        />
      )}
      {adminOpen && (
        <FolderAdminDialog
          returnFocusTo={adminOpen.trigger}
          onClose={() => {
            setAdminOpen(null);
            loadFolders(); // yonetici degisiklikleri (ad, yetki, silme) listeye yansir
            if (selectedRef.current != null) loadFiles(selectedRef.current);
          }}
        />
      )}
    </div>
  );
}
