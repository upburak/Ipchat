import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '../state/store.js';
import { api } from '../lib/api.js';
import { identityOf } from '../lib/upload-guard.js';
import { sameSession } from '../lib/messages.js';
import { LEVEL_LABELS, LEVEL_ORDER, hostLabel, locationLabel, folderTooltip, accessRows, describeLog, entriesFromRows, whenText, toggleLevel, masterState, setAll, formatGb, quotaText, parseQuotaGb } from '../lib/folders.js';
import { FOLDER_BACK, FOLDER_FRONT } from '../lib/folder-icon.js';
import { useDialogFocus } from './useDialogFocus.js';

// Yonetici klasor penceresi (tasarim 2026-12-09): klasor olustur/adlandir/sil, kisi bazli yetki, tum kayitlar.
// Yetkiyi yalnizca yonetici belirler. Silme onayi pencerenin ICINDE (varsayilan Vazgec): ayri ConfirmDialog
// bu pencerenin Esc/Tab yakalayicilariyla catisirdi.
export default function FolderAdminDialog({ returnFocusTo, onClose }) {
  const dialogRef = useRef(null);
  const closeRef = useRef(null);
  const cancelDeleteRef = useRef(null);
  const mounted = useRef(true);
  const busyRef = useRef(false);
  const titleId = useId();
  const newNameId = useId();
  const renameId = useId();
  const quotaId = useId();
  const [tab, setTab] = useState('folders'); // 'folders' | 'log'
  const [folders, setFolders] = useState(null);
  const [users, setUsers] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [rows, setRows] = useState([]);
  const [newName, setNewName] = useState('');
  const [renameTo, setRenameTo] = useState('');
  const [quotaTo, setQuotaTo] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [log, setLog] = useState(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null); // { type: 'error'|'ok', text }
  const confirmRef = useRef(false);
  confirmRef.current = confirmDelete;
  // Silme onayi aciksa Esc once onu kapatir, pencereyi degil.
  const onCloseRef = useDialogFocus({
    dialogRef,
    initialRef: closeRef,
    returnFocusTo,
    onClose: () => (confirmRef.current ? setConfirmDelete(false) : onClose()),
  });

  const live = () => {
    const start = identityOf(useStore.getState());
    return () => mounted.current && sameSession(start, identityOf(useStore.getState()));
  };

  const selected = folders?.find((f) => f.id === selectedId) || null;

  function pick(folder) {
    setSelectedId(folder ? folder.id : null);
    setRows(folder ? accessRows(folder.access, users) : []);
    setRenameTo(folder ? folder.name : '');
    setQuotaTo(folder?.quotaBytes ? formatGb(folder.quotaBytes) : '');
    setConfirmDelete(false);
    setResult(null);
  }

  async function reload(keepId, usersOverride) {
    const list = await api.adminFolders();
    setFolders(list);
    const f = list.find((x) => x.id === keepId) || null;
    setSelectedId(f ? f.id : null);
    setRows(f ? accessRows(f.access, usersOverride || users) : []);
    setRenameTo(f ? f.name : '');
    setQuotaTo(f?.quotaBytes ? formatGb(f.quotaBytes) : '');
    return list;
  }

  useEffect(() => {
    mounted.current = true;
    const ok = live();
    Promise.all([api.adminFolders(), api.adminListUsers()])
      .then(([list, us]) => {
        if (!ok()) return;
        setFolders(list);
        setUsers(us);
      })
      .catch((err) => {
        if (ok()) {
          setFolders([]);
          setResult({ type: 'error', text: err.message });
        }
      });
    return () => {
      mounted.current = false;
    };
  }, []);

  // Tek seferde bir islem; yanit, istegi baslatan oturum hala aciksa uygulanir.
  async function run(task, okText) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setResult(null);
    const ok = live();
    try {
      await task();
      if (ok() && okText) setResult({ type: 'ok', text: okText });
    } catch (err) {
      if (ok()) setResult({ type: 'error', text: err?.message || 'İşlem tamamlanamadı. Bağlantını kontrol edip tekrar dene.' });
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  // Klasör BU bilgisayardan paylaşılır (seçim ve onay masaüstü uygulamasında); ajan sunucuya kaydolunca liste yenilenir.
  function shareFromHere() {
    run(async () => {
      const ok = live();
      const done = await window.ipchat.shareFolder();
      if (!done || !ok()) return;
      await new Promise((r) => setTimeout(r, 1500));
      if (!ok()) return;
      await reload(selectedId);
      setResult({ type: 'ok', text: 'Klasör paylaşıldı. Yetki vermedikçe kimse göremez. Listede yoksa birkaç saniye sonra pencereyi kapatıp aç.' });
    });
  }

  function create(e) {
    e.preventDefault();
    const name = newName.trim();
    if (!name) {
      setResult({ type: 'error', text: 'Klasör adı boş olamaz.' });
      return;
    }
    run(async () => {
      const ok = live();
      const made = await api.adminCreateFolder(name);
      if (!ok()) return;
      setNewName('');
      await reload(made.id);
    }, 'Klasör oluşturuldu. Yetki vermedikçe kimse göremez.');
  }

  function rename(e) {
    e.preventDefault();
    const name = renameTo.trim();
    if (!selected || !name || name === selected.name) return;
    run(async () => {
      const ok = live();
      await api.adminRenameFolder(selected.id, name);
      if (ok()) await reload(selected.id);
    }, 'Ad değiştirildi.');
  }

  function saveQuota(e) {
    e.preventDefault();
    if (!selected) return;
    const gb = parseQuotaGb(quotaTo);
    if (gb === null) {
      setResult({ type: 'error', text: 'Kotayı 0,1 ile 1000 arasında bir sayı olarak yaz (örn. 2,5).' });
      return;
    }
    const id = selected.id;
    run(async () => {
      const ok = live();
      await api.adminSetFolderQuota(id, gb);
      if (ok()) await reload(id);
    }, 'Kota kaydedildi.');
  }

  function saveAccess() {
    if (!selected) return;
    const id = selected.id;
    run(async () => {
      const ok = live();
      await api.adminSetFolderAccess(id, entriesFromRows(rows));
      if (ok()) await reload(id);
    }, 'Yetkiler kaydedildi.');
  }

  function deleteFolder() {
    const id = selected.id;
    setConfirmDelete(false);
    run(async () => {
      const ok = live();
      await api.adminDeleteFolder(id);
      if (ok()) await reload(null);
    }, 'Klasör silindi.');
  }

  function showLog() {
    setTab('log');
    setLog(null);
    const ok = live();
    api
      .adminFolderLog()
      .then((list) => {
        if (ok()) setLog(Array.isArray(list) ? list : list?.entries || []);
      })
      .catch((err) => {
        if (ok()) {
          setLog([]);
          setResult({ type: 'error', text: err.message });
        }
      });
  }

  useEffect(() => {
    if (confirmDelete) cancelDeleteRef.current?.focus();
  }, [confirmDelete]);

  const dirty = selected ? JSON.stringify(entriesFromRows(rows)) !== JSON.stringify(entriesFromRows(accessRows(selected.access, users))) : false;

  return createPortal(
    <div
      className="modal-overlay forward-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCloseRef.current();
      }}
    >
      <div ref={dialogRef} className="modal folder-admin" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="folder-admin-head">
          <h2 id={titleId} className="forward-title">
            Klasör yönetimi
          </h2>
          <button type="button" className="btn-secondary" ref={closeRef} onClick={() => onClose()}>
            Kapat
          </button>
        </div>
        <div className="folder-admin-tabs" role="tablist" aria-label="Klasör yönetimi bölümleri">
          <button type="button" role="tab" aria-selected={tab === 'folders'} onClick={() => setTab('folders')}>
            Klasörler
          </button>
          <button type="button" role="tab" aria-selected={tab === 'log'} onClick={showLog}>
            Tüm kayıtlar
          </button>
        </div>
        {result && (
          <p className={result.type === 'error' ? 'error' : 'subtitle'} role={result.type === 'error' ? 'alert' : 'status'}>
            {result.text}
          </p>
        )}

        {tab === 'log' ? (
          <div className="folder-admin-scroll">
            <p className="subtitle">Yönetici olarak tüm kullanıcıların işlemlerini görürsün. Kayıtlar silinemez.</p>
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
          </div>
        ) : (
          <div className="folder-admin-body">
            <div className="folder-admin-side">
              <form className="folder-new" onSubmit={create}>
                <label htmlFor={newNameId}>Yeni klasör</label>
                <input
                  id={newNameId}
                  type="text"
                  maxLength={60}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                />
                {/* type verilmedi: ".modal button[type=submit]" dolgulu tam genislik kuralina girmesin; yine de formu gonderir */}
                <button className="btn-primary" disabled={busy}>
                  Oluştur
                </button>
              </form>
              {window.ipchat?.shareFolder && (
                <button type="button" className="btn-secondary" disabled={busy} onClick={shareFromHere}>
                  Bu bilgisayardan paylaş…
                </button>
              )}
              {folders === null && <p className="subtitle">Yükleniyor…</p>}
              {folders && folders.length === 0 && <p className="subtitle">Henüz klasör yok.</p>}
              {(folders || []).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={`folder-item${f.id === selectedId ? ' active' : ''}`}
                  aria-current={f.id === selectedId ? 'true' : undefined}
                  title={folderTooltip(f)}
                  onClick={() => pick(f)}
                >
                  <span className="folder-item-head">
                    <svg viewBox="0 0 24 20" width="22" height="18" aria-hidden="true" focusable="false">
                      <path d="M1 3.5A1.5 1.5 0 0 1 2.5 2h6.2l2 2.2h10.8A1.5 1.5 0 0 1 23 5.7V17a1.5 1.5 0 0 1-1.5 1.5h-19A1.5 1.5 0 0 1 1 17z" fill={FOLDER_BACK} />
                      <path d="M1 7.2A1.5 1.5 0 0 1 2.5 5.7h19A1.5 1.5 0 0 1 23 7.2V17a1.5 1.5 0 0 1-1.5 1.5h-19A1.5 1.5 0 0 1 1 17z" fill={FOLDER_FRONT} />
                    </svg>
                    <span className="folder-item-name" title={f.name}>
                      {f.name}
                    </span>
                  </span>
                  <span className="folder-item-meta">
                    {f.fileCount} dosya{quotaText(f) && ` · ${quotaText(f)}`}{hostLabel(f) && ` · ${hostLabel(f)}`}
                  </span>
                  <span className="folder-item-meta">
                    {locationLabel(f)}
                  </span>
                </button>
              ))}
            </div>
            <div className="folder-admin-main">
              {!selected ? (
                <p className="subtitle">Yetkilerini düzenlemek için bir klasör seç.</p>
              ) : (
                <>
                  <form className="folder-rename" onSubmit={rename}>
                    <label htmlFor={renameId}>Klasör adı</label>
                    <input id={renameId} type="text" maxLength={60} value={renameTo} onChange={(e) => setRenameTo(e.target.value)} />
                    <button className="btn-secondary" disabled={busy || !renameTo.trim() || renameTo.trim() === selected.name}>
                      Adı değiştir
                    </button>
                  </form>
                  {Number.isFinite(selected.quotaBytes) && (
                    <form className="folder-rename" onSubmit={saveQuota}>
                      <label htmlFor={quotaId}>Kota (GB) · kullanılan {quotaText(selected)}</label>
                      <input id={quotaId} type="text" inputMode="decimal" value={quotaTo} onChange={(e) => setQuotaTo(e.target.value)} />
                      <button className="btn-secondary" disabled={busy || !quotaTo.trim() || quotaTo.trim() === formatGb(selected.quotaBytes)}>
                        Kotayı kaydet
                      </button>
                    </form>
                  )}
                  <h3 className="folder-access-title">Kim ne yapabilir</h3>
                  <p className="subtitle">
                    Kutuları işaretleyerek yetki ver. Hiçbiri işaretli değilse kişi klasörü görmez. Okuma: görür ve
                    indirir. Yazma: dosya bırakır, yalnızca kendi bıraktığını siler. Tam yetki: herkesinkini siler.
                    "Herkes" kutusu hepsini bir kerede işaretler; sonra tek tek değiştirebilirsin. Sonradan açılan
                    hesaplara yetki otomatik verilmez.
                  </p>
                  <div className="folder-access-scroll">
                    <table className="folder-access-table">
                      <thead>
                        <tr>
                          <th scope="col">Kişi</th>
                          {LEVEL_ORDER.map((box) => (
                            <th key={box} scope="col">
                              {box === 'full' ? 'Tam yetki' : box === 'write' ? 'Yazma' : LEVEL_LABELS[box]}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        <tr className="everyone">
                          <th scope="row">Herkes</th>
                          {LEVEL_ORDER.map((box) => {
                            const st = masterState(rows, box);
                            return (
                              <td key={box}>
                                <input
                                  type="checkbox"
                                  aria-label={`Herkes: ${LEVEL_LABELS[box]}`}
                                  checked={st === 'all'}
                                  ref={(el) => el && (el.indeterminate = st === 'some')}
                                  disabled={busy}
                                  onChange={(e) => setRows((list) => setAll(list, box, e.target.checked))}
                                />
                              </td>
                            );
                          })}
                        </tr>
                        {rows.map((r) => (
                          <tr key={r.userId}>
                            <th scope="row" title={r.label}>
                              {r.label}
                            </th>
                            {LEVEL_ORDER.map((box) => (
                              <td key={box}>
                                <input
                                  type="checkbox"
                                  aria-label={`${r.label}: ${LEVEL_LABELS[box]}`}
                                  checked={Boolean(r.level) && LEVEL_ORDER.indexOf(r.level) >= LEVEL_ORDER.indexOf(box)}
                                  disabled={busy}
                                  onChange={(e) =>
                                    setRows((list) =>
                                      list.map((x) => (x.userId === r.userId ? { ...x, level: toggleLevel(x.level, box, e.target.checked) } : x)),
                                    )
                                  }
                                />
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {confirmDelete ? (
                    <div className="folder-confirm" role="alertdialog" aria-label="Klasör silme onayı">
                      <p className="confirm-message">
                        "{selected.name}" klasörü ve içindeki {selected.fileCount} dosya silinsin mi? Bu geri alınamaz.
                      </p>
                      <div className="modal-actions confirm-actions">
                        <button type="button" className="btn-danger" disabled={busy} onClick={deleteFolder}>
                          Sil
                        </button>
                        <button type="button" className="btn-primary" ref={cancelDeleteRef} onClick={() => setConfirmDelete(false)}>
                          Vazgeç
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="modal-actions confirm-actions">
                      <button type="button" className="btn-danger" disabled={busy} onClick={() => setConfirmDelete(true)}>
                        Klasörü sil
                      </button>
                      <button type="button" className="btn-primary" disabled={busy || !dirty} onClick={saveAccess}>
                        Yetkileri kaydet
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
