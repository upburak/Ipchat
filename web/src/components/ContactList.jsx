import { useState } from 'react';
import { useStore } from '../state/store.js';
import GroupCreateModal from './GroupCreateModal.jsx';
import Avatar from './Avatar.jsx';
import { matchesSearch } from '../lib/format.js';
import { hasPendingTag } from '../lib/cleanup.js';
import StatusIcon from './StatusIcon.jsx';
import { visibleStatus } from '../lib/status.js';
import { displayNameOf, loginNameOf, loginNameTitle, matchesPerson, titleOf } from '../lib/profile.js';

// onPick: kisiye/gruba tiklaninca (zaten acik olana da) cagrilir; ChatApp Hesaplar'i kapatir.
// Tiklama ayrica yazi kutusuna odak ister (ChatWindow isler; pencere acikken ya da yukleme surerken degil).
export default function ContactList({ onPick } = {}) {
  const { contacts, groups, activeConversation, setActiveConversation, requestComposerFocus, unread, cleanupProposals } = useStore();
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [query, setQuery] = useState('');
  const shownContacts = contacts.filter((c) => matchesPerson(c, query));
  const shownGroups = groups.filter((g) => matchesSearch(g.name, query));
  const noMatch = shownContacts.length === 0 && shownGroups.length === 0 && query.trim() !== '';

  return (
    <>
    <div className="contact-search">
      <input
        type="search"
        aria-label="Kişi ara"
        placeholder="Kişi ara"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
    </div>
    <div className="contact-list">
      <div className="section">
        <div className="section-header">
          <span>Kişiler</span>
        </div>
        {shownContacts.map((c) => {
          const st = visibleStatus(c);
          return (
          <button
            key={c.id}
            className={`contact-item ${activeConversation?.type === 'user' && activeConversation.id === c.id ? 'active' : ''} ${unread[`user:${c.id}`] > 0 ? 'unread' : ''}`}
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
            {unread[`user:${c.id}`] > 0 && <span className="unread-dot" />}
          </button>
          );
        })}
      </div>

      <div className="section">
        <div className="section-header">
          <span>Gruplar</span>
          <button className="link" onClick={() => setShowGroupModal(true)}>
            + Yeni
          </button>
        </div>
        {shownGroups.map((g) => (
          <button
            key={g.id}
            className={`contact-item ${activeConversation?.type === 'group' && activeConversation.id === g.id ? 'active' : ''} ${unread[`group:${g.id}`] > 0 ? 'unread' : ''}`}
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
            {unread[`group:${g.id}`] > 0 && <span className="unread-dot" />}
          </button>
        ))}
      </div>

      {noMatch && <div className="contact-empty">Eşleşen kişi veya grup yok.</div>}

      {showGroupModal && <GroupCreateModal onClose={() => setShowGroupModal(false)} />}
    </div>
    </>
  );
}
