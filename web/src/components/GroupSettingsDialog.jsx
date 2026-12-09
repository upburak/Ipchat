import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '../state/store.js';
import { getSocket } from '../lib/socket.js';
import { useDialogFocus } from './useDialogFocus.js';
import Avatar from './Avatar.jsx';
import { displayNameOf, loginNameTitle } from '../lib/profile.js';
import {
  addCandidates,
  canManageGroup,
  groupFromUpdate,
  memberRows,
  NO_REPLY_GROUP,
  READ_ONLY_NOTE,
  remainingSelection,
  requestAck,
  summarizeAdded,
  validateGroupName,
} from '../lib/group-admin.js';

// Grup ayarlari (tasarim 2026-12-02 §4): ad, uye listesi, uye ekleme. Herkes acar; ad alani
// ve Uye ekle yalnizca olusturan ya da yoneticide etkindir (asil denetim sunucuda). Esc, Kapat
// ve disari tiklama kapatir, odak Grup ayarlari dugmesine doner.
export default function GroupSettingsDialog({ groupId, fallbackName, returnFocusTo, onClose }) {
  const { groups, contacts, currentUser, upsertGroup } = useStore();
  const group = groups.find((g) => g.id === groupId) || { id: groupId, name: fallbackName || '', members: [] };
  const manage = canManageGroup(group, currentUser);
  const dialogRef = useRef(null);
  const nameRef = useRef(null);
  const closeRef = useRef(null);
  const mounted = useRef(true);
  const titleId = useId();
  const nameId = useId();
  const searchId = useId();
  const [name, setName] = useState(group.name || '');
  const [nameBusy, setNameBusy] = useState(false); // yalnizca gorunum (dugme pasif)
  const nameBusyRef = useRef(false); // cift tiklama korumasi: ayni olay dongusunde de gecerli
  const [nameResult, setNameResult] = useState(null); // { type: 'error'|'ok', text }
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState([]);
  const [addBusy, setAddBusy] = useState(false);
  const addBusyRef = useRef(false);
  const [addResult, setAddResult] = useState(null);
  const [confirmRemove, setConfirmRemove] = useState(null); // çıkarılacak üyenin id'si
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [manageBusy, setManageBusy] = useState(false);
  const manageBusyRef = useRef(false);
  const [manageResult, setManageResult] = useState(null);
  const { removeGroup } = useStore();
  const onCloseRef = useDialogFocus({ dialogRef, initialRef: manage ? nameRef : closeRef, returnFocusTo, onClose });

  useEffect(() => () => {
    mounted.current = false;
  }, []);

  // Ad baska yerden degisirse (group:updated) ve alana dokunulmadiysa alan da guncellenir.
  const nameDirty = useRef(false);
  useEffect(() => {
    if (!nameDirty.current && typeof group.name === 'string') setName(group.name);
  }, [group.name]);

  const rows = memberRows(group, currentUser);
  const candidates = manage ? addCandidates(contacts, group.members, query, currentUser?.id) : [];
  const anyCandidate = manage && addCandidates(contacts, group.members, '', currentUser?.id).length > 0;

  function applyReply(res) {
    const updated = groupFromUpdate(res);
    if (updated) upsertGroup(updated);
    return updated;
  }

  async function saveName(e) {
    e.preventDefault();
    if (nameBusyRef.current) return; // cift tiklama ikinci istek gondermesin
    const check = validateGroupName(name);
    if (!check.ok) {
      setNameResult({ type: 'error', text: check.error });
      return;
    }
    nameBusyRef.current = true;
    setNameBusy(true);
    setNameResult(null);
    try {
      const res = await requestAck(getSocket(), 'group:rename', { groupId, name: check.name }, undefined, NO_REPLY_GROUP);
      const updated = applyReply(res);
      if (!mounted.current) return;
      if (updated) setName(updated.name);
      nameDirty.current = false;
      setNameResult({ type: 'ok', text: res.message ? 'Grup adı kaydedildi' : 'Ad değişmedi' });
    } catch (err) {
      if (mounted.current) setNameResult({ type: 'error', text: err?.message || 'Grup adı değiştirilemedi' });
    } finally {
      nameBusyRef.current = false;
      if (mounted.current) setNameBusy(false);
    }
  }

  async function addMembers(e) {
    e.preventDefault();
    if (addBusyRef.current) return;
    if (selected.length === 0) {
      setAddResult({ type: 'error', text: 'Eklenecek kişi seçilmedi' });
      return;
    }
    addBusyRef.current = true;
    setAddBusy(true);
    setAddResult(null);
    try {
      const res = await requestAck(getSocket(), 'group:addMembers', { groupId, userIds: selected }, undefined, NO_REPLY_GROUP);
      applyReply(res);
      if (!mounted.current) return;
      // Yalnizca eklenenler (ve artik uye olanlar) secimden cikar; istek surerken isaretlenenler kalir.
      setSelected((prev) => remainingSelection(prev, res.added, res.members));
      setAddResult({ type: 'ok', text: summarizeAdded(res.added) });
    } catch (err) {
      if (mounted.current) setAddResult({ type: 'error', text: err?.message || 'Kişiler gruba eklenemedi' });
    } finally {
      addBusyRef.current = false;
      if (mounted.current) setAddBusy(false);
    }
  }

  async function removeMember(userId) {
    if (manageBusyRef.current) return;
    manageBusyRef.current = true;
    setManageBusy(true);
    setManageResult(null);
    try {
      const res = await requestAck(getSocket(), 'group:removeMember', { groupId, userId }, undefined, NO_REPLY_GROUP);
      applyReply(res);
      if (mounted.current) setConfirmRemove(null);
    } catch (err) {
      if (mounted.current) setManageResult({ type: 'error', text: err?.message || 'Kişi gruptan çıkarılamadı' });
    } finally {
      manageBusyRef.current = false;
      if (mounted.current) setManageBusy(false);
    }
  }

  async function deleteGroup() {
    if (manageBusyRef.current) return;
    manageBusyRef.current = true;
    setManageBusy(true);
    setManageResult(null);
    try {
      await requestAck(getSocket(), 'group:delete', { groupId }, undefined, NO_REPLY_GROUP);
      removeGroup(groupId);
      onCloseRef.current();
    } catch (err) {
      if (mounted.current) setManageResult({ type: 'error', text: err?.message || 'Grup silinemedi' });
    } finally {
      manageBusyRef.current = false;
      if (mounted.current) setManageBusy(false);
    }
  }

  async function leaveGroup() {
    if (manageBusyRef.current) return;
    manageBusyRef.current = true;
    setManageBusy(true);
    setManageResult(null);
    try {
      await requestAck(getSocket(), 'group:leave', { groupId }, undefined, NO_REPLY_GROUP);
      removeGroup(groupId);
      onCloseRef.current();
    } catch (err) {
      if (mounted.current) setManageResult({ type: 'error', text: err?.message || 'Gruptan ayrılamadın. Tekrar dene.' });
    } finally {
      manageBusyRef.current = false;
      if (mounted.current) setManageBusy(false);
    }
  }

  function toggle(id) {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    setAddResult(null);
  }

  function result(r) {
    if (!r) return null;
    return (
      <p className={r.type === 'error' ? 'group-result group-result-error' : 'group-result group-result-ok'} role={r.type === 'error' ? 'alert' : 'status'}>
        {r.text}
      </p>
    );
  }

  return createPortal(
    <div
      className="modal-overlay forward-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCloseRef.current();
      }}
    >
      <div ref={dialogRef} className="modal group-settings" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <h2 id={titleId} className="forward-title">
          Grup ayarları
        </h2>

        {manage ? (
          <form className="group-name-form" onSubmit={saveName} noValidate>
            <label htmlFor={nameId} className="group-label">
              Grup adı
            </label>
            <div className="group-name-row">
              <input
                id={nameId}
                ref={nameRef}
                value={name}
                onChange={(e) => {
                  nameDirty.current = true;
                  setName(e.target.value);
                  setNameResult(null);
                }}
              />
              <button type="submit" className="btn-primary" disabled={nameBusy}>
                Kaydet
              </button>
            </div>
            {result(nameResult)}
          </form>
        ) : (
          // Yetkisiz uye: ad duz metin (duzenlenebilir alan gibi gorunmez) ve aciklama; etiket-deger
          // eslesmesi tanim listesiyle (dt/dd) kurulur.
          <dl className="group-name-form group-name-dl">
            <dt className="group-label">Grup adı</dt>
            <dd className="group-name-text">{group.name}</dd>
            <dd className="group-note">{READ_ONLY_NOTE}</dd>
          </dl>
        )}

        <div className="group-section" role="group" aria-label={`Üyeler (${rows.length})`}>
          <div className="forward-section-title" aria-hidden="true">
            Üyeler ({rows.length})
          </div>
          <ul className="group-members">
            {rows.map((r) => (
              <li key={r.id} className="group-member">
                <Avatar person={r.person} size="small" />
                <span className="group-member-text">
                  <span className="group-member-name" title={loginNameTitle(r.person)}>
                    {r.name}
                  </span>
                  {r.title && <span className="group-member-title">{r.title}</span>}
                </span>
                {r.creator && <span className="group-tag">kurucu</span>}
                {r.self && <span className="group-tag">sen</span>}
                {manage && !r.creator && !r.self &&
                  (confirmRemove === r.id ? (
                    <span className="group-confirm">
                      <button type="button" className="btn-danger" disabled={manageBusy} onClick={() => removeMember(r.id)}>
                        Çıkar
                      </button>
                      <button type="button" className="btn-secondary" disabled={manageBusy} onClick={() => setConfirmRemove(null)}>
                        Vazgeç
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="btn-secondary group-remove"
                      aria-label={`${r.name} kişisini gruptan çıkar`}
                      onClick={() => {
                        setConfirmRemove(r.id);
                        setManageResult(null);
                      }}
                    >
                      Çıkar
                    </button>
                  ))}
              </li>
            ))}
          </ul>
        </div>

        {manage && (
          <form className="group-section group-add" onSubmit={addMembers} noValidate>
            <label htmlFor={searchId} className="group-label">
              Üye ekle
            </label>
            <input
              id={searchId}
              type="search"
              className="forward-search"
              placeholder="Kişi ara"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.preventDefault(); // aramada Enter ekleme yapmasin
              }}
            />
            <div className="group-candidates" role="group" aria-label="Eklenecek kişiler">
              {candidates.map((c) => (
                <label key={c.id} className="group-candidate">
                  <input type="checkbox" checked={selected.includes(c.id)} onChange={() => toggle(c.id)} />
                  <span className="group-member-name" title={loginNameTitle(c)}>
                    {displayNameOf(c)}
                  </span>
                </label>
              ))}
              {candidates.length === 0 && (
                <div className="forward-empty">{anyCandidate ? 'Eşleşen kişi yok.' : 'Eklenecek kişi yok; herkes zaten grupta.'}</div>
              )}
            </div>
            <div className="group-add-row">
              <span className="group-note">{selected.length > 0 ? `${selected.length} kişi seçildi` : ''}</span>
              <button type="submit" className="btn-primary" disabled={addBusy}>
                Ekle
              </button>
            </div>
            {result(addResult)}
          </form>
        )}

        {manage && (
          <div className="group-section group-danger">
            {confirmDelete ? (
              <>
                <p className="group-note">Grup ve içindeki tüm mesajlar herkes için silinecek. Bu geri alınamaz.</p>
                <div className="group-confirm">
                  <button type="button" className="btn-danger" disabled={manageBusy} onClick={deleteGroup}>
                    Evet, grubu sil
                  </button>
                  <button type="button" className="btn-secondary" disabled={manageBusy} onClick={() => setConfirmDelete(false)}>
                    Vazgeç
                  </button>
                </div>
              </>
            ) : (
              <button type="button" className="btn-danger" onClick={() => { setConfirmDelete(true); setManageResult(null); }}>
                Grubu sil
              </button>
            )}
            {result(manageResult)}
          </div>
        )}

        {rows.some((r) => r.self && !r.creator) && (
          <div className="group-section group-danger">
            {confirmLeave ? (
              <>
                <p className="group-note">Gruptan ayrılırsan grubu ve eski mesajları göremezsin. Yeniden eklenirsen eski mesajlar görünmez.</p>
                <div className="group-confirm">
                  <button type="button" className="btn-danger" disabled={manageBusy} onClick={leaveGroup}>
                    Evet, ayrıl
                  </button>
                  <button type="button" className="btn-secondary" disabled={manageBusy} onClick={() => setConfirmLeave(false)}>
                    Vazgeç
                  </button>
                </div>
              </>
            ) : (
              <button type="button" className="btn-danger" onClick={() => { setConfirmLeave(true); setManageResult(null); }}>
                Gruptan ayrıl
              </button>
            )}
            {!manage && result(manageResult)}
          </div>
        )}

        <div className="modal-actions">
          <button ref={closeRef} type="button" className="btn-secondary" onClick={() => onCloseRef.current()}>
            Kapat
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
