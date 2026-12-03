import { useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useDialogFocus } from './useDialogFocus.js';
import Avatar from './Avatar.jsx';
import { buildRecipients, moveIndex } from '../lib/forward.js';
import { loginNameTitle } from '../lib/profile.js';

const EMPTY_SEARCH = 'Eşleşen kişi veya grup yok.';
const EMPTY_ALL = 'İletilecek kişi ya da grup yok.';

// Dosyayi iletme penceresi (tasarim §7.10). Bir satira tiklamak dosyayi HEMEN o aliciya
// gonderir (onay sorulmaz); pencereyi ust bilesen kapatir. Esc, Kapat ve disari tiklama kapatir,
// odak Ilet dugmesine doner. Alici listesi canli okunur (kisi listesi 3 sn'de bir yenilenir).
export default function ForwardDialog({ fileName, contacts, groups, selfId, currentKey, returnFocusTo, onPick, onClose }) {
  const dialogRef = useRef(null);
  const searchRef = useRef(null);
  const picked = useRef(false);
  const titleId = useId();
  const [query, setQuery] = useState('');
  const onCloseRef = useDialogFocus({ dialogRef, initialRef: searchRef, returnFocusTo, onClose });

  const all = buildRecipients(contacts, groups, selfId, '');
  const shown = query.trim() ? buildRecipients(contacts, groups, selfId, query) : all;
  const people = shown.filter((r) => r.type === 'user');
  const teams = shown.filter((r) => r.type === 'group');

  function pick(recipient) {
    if (picked.current) return; // cift tiklama ikinci kez gondermesin
    picked.current = true;
    onPick(recipient);
  }

  // Ok tuslari: arama kutusundan satirlara, satirlar arasinda; yukari ilk satirdan aramaya doner.
  function onKeyDown(e) {
    const rows = [...(dialogRef.current?.querySelectorAll('.forward-row') || [])];
    const index = rows.indexOf(document.activeElement);
    const inSearch = document.activeElement === searchRef.current;
    if (!inSearch && index < 0) return;
    if (inSearch && (e.key === 'Home' || e.key === 'End')) return; // imlec hareketi
    const next = moveIndex(index, rows.length, e.key);
    if (next === null) return;
    e.preventDefault();
    if (next < 0) searchRef.current?.focus();
    else rows[next]?.focus();
  }

  function row(r) {
    const person = r.type === 'group' ? null : (Array.isArray(contacts) ? contacts : []).find((c) => c && c.id === r.id) || null;
    return (
      <button key={r.key} type="button" className="forward-row" onClick={() => pick(r)}>
        {r.type === 'group' ? (
          <Avatar group name={r.name} size="small" />
        ) : (
          <Avatar person={(Array.isArray(contacts) ? contacts : []).find((c) => c && c.id === r.id) || { username: r.name }} size="small" />
        )}
        <span className="forward-row-name" title={person ? loginNameTitle(person) : r.name}>
          {r.name}
        </span>
        {r.key === currentKey && <span className="forward-row-note">bu sohbet</span>}
      </button>
    );
  }

  return createPortal(
    <div
      className="modal-overlay forward-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCloseRef.current();
      }}
    >
      <div
        ref={dialogRef}
        className="modal forward-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={onKeyDown}
      >
        <h2 id={titleId} className="forward-title">
          Dosyayı ilet
        </h2>
        <p className="forward-file" title={fileName || ''}>
          {fileName || 'Dosya'}
        </p>
        <input
          ref={searchRef}
          type="search"
          className="forward-search"
          aria-label="Kişi veya grup ara"
          placeholder="Kişi veya grup ara"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="forward-list">
          {people.length > 0 && (
            <div className="forward-section" role="group" aria-label="Kişiler">
              <div className="forward-section-title" aria-hidden="true">
                Kişiler
              </div>
              {people.map(row)}
            </div>
          )}
          {teams.length > 0 && (
            <div className="forward-section" role="group" aria-label="Gruplar">
              <div className="forward-section-title" aria-hidden="true">
                Gruplar
              </div>
              {teams.map(row)}
            </div>
          )}
          {shown.length === 0 && (
            <div className="forward-empty" role="status">
              {all.length === 0 ? EMPTY_ALL : EMPTY_SEARCH}
            </div>
          )}
        </div>
        <div className="modal-actions">
          <button type="button" className="btn-secondary" onClick={() => onCloseRef.current()}>
            Kapat
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
