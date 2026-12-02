import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '../state/store.js';
import { getSocket } from '../lib/socket.js';
import { useDialogFocus } from './useDialogFocus.js';
import { initial, avatarColor } from '../lib/avatar.js';
import {
  addCandidates,
  canManageGroup,
  groupFromUpdate,
  memberRows,
  READ_ONLY_NOTE,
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
  const [nameBusy, setNameBusy] = useState(false);
  const [nameResult, setNameResult] = useState(null); // { type: 'error'|'ok', text }
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState([]);
  const [addBusy, setAddBusy] = useState(false);
  const [addResult, setAddResult] = useState(null);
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
    if (nameBusy) return; // cift tiklama ikinci istek gondermesin
    const check = validateGroupName(name);
    if (!check.ok) {
      setNameResult({ type: 'error', text: check.error });
      return;
    }
    setNameBusy(true);
    setNameResult(null);
    try {
      const res = await requestAck(getSocket(), 'group:rename', { groupId, name: check.name });
      const updated = applyReply(res);
      if (!mounted.current) return;
      if (updated) setName(updated.name);
      nameDirty.current = false;
      setNameResult({ type: 'ok', text: res.message ? 'Grup adı kaydedildi' : 'Ad değişmedi' });
    } catch (err) {
      if (mounted.current) setNameResult({ type: 'error', text: err?.message || 'Grup adı değiştirilemedi' });
    } finally {
      if (mounted.current) setNameBusy(false);
    }
  }

  async function addMembers(e) {
    e.preventDefault();
    if (addBusy) return;
    if (selected.length === 0) {
      setAddResult({ type: 'error', text: 'Eklenecek kişi seçilmedi' });
      return;
    }
    setAddBusy(true);
    setAddResult(null);
    try {
      const res = await requestAck(getSocket(), 'group:addMembers', { groupId, userIds: selected });
      applyReply(res);
      if (!mounted.current) return;
      setSelected([]);
      setQuery('');
      setAddResult({ type: 'ok', text: summarizeAdded(res.added) });
    } catch (err) {
      if (mounted.current) setAddResult({ type: 'error', text: err?.message || 'Kişiler gruba eklenemedi' });
    } finally {
      if (mounted.current) setAddBusy(false);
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

        <form className="group-name-form" onSubmit={saveName} noValidate>
          <label htmlFor={nameId} className="group-label">
            Grup adı
          </label>
          <div className="group-name-row">
            <input
              id={nameId}
              ref={nameRef}
              value={name}
              readOnly={!manage}
              aria-describedby={manage ? undefined : `${nameId}-note`}
              onChange={(e) => {
                nameDirty.current = true;
                setName(e.target.value);
                setNameResult(null);
              }}
            />
            {manage && (
              <button type="submit" className="btn-primary" disabled={nameBusy}>
                Kaydet
              </button>
            )}
          </div>
          {!manage && (
            <p id={`${nameId}-note`} className="group-note">
              {READ_ONLY_NOTE}
            </p>
          )}
          {result(nameResult)}
        </form>

        <div className="group-section" role="group" aria-label={`Üyeler (${rows.length})`}>
          <div className="forward-section-title" aria-hidden="true">
            Üyeler ({rows.length})
          </div>
          <ul className="group-members">
            {rows.map((r) => (
              <li key={r.id} className="group-member">
                <span className="avatar small" style={{ background: avatarColor(r.name) }} aria-hidden="true">
                  {initial(r.name)}
                </span>
                <span className="group-member-name">{r.name}</span>
                {r.creator && <span className="group-tag">kurucu</span>}
                {r.self && <span className="group-tag">sen</span>}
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
                  <span className="group-member-name">{c.username}</span>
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
