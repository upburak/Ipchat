import { useState } from 'react';
import { useStore } from '../state/store.js';
import GroupCreateModal from './GroupCreateModal.jsx';
import Avatar from './Avatar.jsx';
import { matchesSearch } from '../lib/format.js';
import { hasPendingTag } from '../lib/cleanup.js';
import StatusIcon from './StatusIcon.jsx';
import { visibleStatus } from '../lib/status.js';
import { displayNameOf, loginNameOf, loginNameTitle, matchesPerson, titleOf } from '../lib/profile.js';
import { ROSTER_FILTERS, ROSTER_FILTER_LABELS, filterRoster, normalizeRosterFilter, unreadBadgeText } from '../lib/design.js';
import { totalUnread } from '../lib/unread.js';

// onPick: kisiye/gruba tiklaninca (zaten acik olana da) cagrilir; ChatApp Hesaplar'i kapatir.
// Tiklama ayrica yazi kutusuna odak ister (ChatWindow isler; pencere acikken ya da yukleme surerken degil).
// view: ana alanda ne gorunuyor ('chat' | 'admin' | 'folders'); kisi satiri yalnizca sohbet gorunurken secili
// gorunur (ayni anda iki bolum secili gorunmesin).
// query/onQueryChange verilirse arama disaridan yonetilir (Ferah Kampus ust cubugu); searchHidden arama kutusunu
// listeden kaldirir (ust cubukta oldugu icin). showFilters Tumu/Okunmamis/Gruplar/Kisiler sekmelerini acar.
export default function ContactList({ onPick, view = 'chat', query: outerQuery, onQueryChange, searchHidden = false, showFilters = false } = {}) {
  const { contacts, groups, activeConversation, setActiveConversation, requestComposerFocus, unread, cleanupProposals } = useStore();
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [innerQuery, setInnerQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const controlled = typeof outerQuery === 'string';
  const query = controlled ? outerQuery : innerQuery;
  const setQuery = controlled ? (v) => onQueryChange?.(v) : setInnerQuery;
  const activeFilter = showFilters ? normalizeRosterFilter(filter) : 'all';
  const filtered = filterRoster({ contacts, groups, unread, filter: activeFilter });
  const shownContacts = filtered.contacts.filter((c) => matchesPerson(c, query));
  const shownGroups = filtered.groups.filter((g) => matchesSearch(g.name, query));
  const nothing = shownContacts.length === 0 && shownGroups.length === 0;
  const noMatch = nothing && query.trim() !== '';
  const chatVisible = view === 'chat';
  const unreadAll = totalUnread(unread);
  const isActive = (type, id) => chatVisible && activeConversation?.type === type && activeConversation.id === id;

  const badge = (key) => {
    const text = unreadBadgeText(unread[key]);
    return text ? (
      <span className="unread-count" aria-label={`${text} okunmamış mesaj`}>
        {text}
      </span>
    ) : null;
  };

  return (
    <>
    {!searchHidden && (
      <div className="contact-search">
        <input
          type="search"
          aria-label="Kişi veya grup ara"
          placeholder="Kişi veya grup ara"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
    )}
    {showFilters && (
      <div className="roster-filters" role="tablist" aria-label="Liste filtresi">
        {ROSTER_FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            role="tab"
            aria-selected={activeFilter === f}
            className="roster-filter"
            onClick={() => setFilter(f)}
          >
            {ROSTER_FILTER_LABELS[f]}
            {f === 'unread' && unreadBadgeText(unreadAll) && <span className="roster-filter-count">{unreadBadgeText(unreadAll)}</span>}
          </button>
        ))}
      </div>
    )}
    <div className="contact-list">
      {activeFilter !== 'groups' && (
      <div className="section">
        <div className="section-header">
          <span>Kişiler</span>
          <span className="section-count">{shownContacts.filter((c) => c.online).length}/{shownContacts.length}</span>
        </div>
        {shownContacts.map((c) => {
          const st = visibleStatus(c);
          const active = isActive('user', c.id);
          return (
          <button
            key={c.id}
            className={`contact-item ${active ? 'active' : ''} ${unread[`user:${c.id}`] > 0 ? 'unread' : ''}`}
            aria-current={active ? 'true' : undefined}
            title={loginNameTitle(c)}
            onClick={() => {
              setActiveConversation({ type: 'user', id: c.id, name: displayNameOf(c) });
              requestComposerFocus(); // imlec yazi kutusuna (zaten acik olana tiklayinca da)
              onPick?.();
            }}
          >
            <Avatar person={c}>
              <span
                className={`status-dot ${c.online ? 'online' : 'offline'}`}
                role="img"
                aria-label={c.online ? 'Çevrimiçi' : 'Çevrimdışı'}
                title={c.online ? 'Çevrimiçi' : 'Çevrimdışı'}
              />
            </Avatar>
            <span className="contact-text">
              <span className="contact-name">{displayNameOf(c)}</span>
              {loginNameOf(c) && <span className="contact-login">giriş adı: {loginNameOf(c)}</span>}
              {titleOf(c) && <span className="contact-title">{titleOf(c)}</span>}
              {st && (
                <span className="contact-status" title={st.title} aria-label={`Durum: ${st.title}`}>
                  <StatusIcon statusKey={st.key} size={12} />
                  <span className="contact-status-text">{st.shown}</span>
                </span>
              )}
              {hasPendingTag(cleanupProposals, 'user', c.id) && <span className="chip chip-wait cleanup-tag">Temizlik onayı</span>}
            </span>
            {badge(`user:${c.id}`)}
          </button>
          );
        })}
      </div>
      )}

      {activeFilter !== 'people' && (
      <div className="section">
        <div className="section-header">
          <span>Gruplar</span>
          <span className="section-count">{shownGroups.length}</span>
          <button className="link" onClick={() => setShowGroupModal(true)}>
            + Yeni
          </button>
        </div>
        {shownGroups.map((g) => {
          const active = isActive('group', g.id);
          return (
          <button
            key={g.id}
            className={`contact-item ${active ? 'active' : ''} ${unread[`group:${g.id}`] > 0 ? 'unread' : ''}`}
            aria-current={active ? 'true' : undefined}
            onClick={() => {
              setActiveConversation({ type: 'group', id: g.id, name: g.name });
              requestComposerFocus();
              onPick?.();
            }}
          >
            <Avatar group name={g.name} />
            {hasPendingTag(cleanupProposals, 'group', g.id) ? (
              <span className="contact-text">
                <span className="contact-name">{g.name}</span>
                <span className="chip chip-wait cleanup-tag">Temizlik onayı</span>
              </span>
            ) : (
              <span className="contact-name">{g.name}</span>
            )}
            {badge(`group:${g.id}`)}
          </button>
          );
        })}
      </div>
      )}

      {noMatch && <div className="contact-empty">Eşleşen kişi veya grup yok.</div>}
      {nothing && !noMatch && activeFilter === 'unread' && <div className="contact-empty">Okunmamış sohbet yok.</div>}

      {showGroupModal && <GroupCreateModal onClose={() => setShowGroupModal(false)} />}
    </div>
    </>
  );
}
