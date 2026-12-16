import { useStore } from '../state/store.js';
import FileIcon from './FileIcon.jsx';
import { fileExtLabel, fileKind, formatSize, isOwnUploadUrl } from '../lib/files.js';
import { downloadLinkProps, downloadUrl } from '../lib/viewer.js';
import { messageTime } from '../lib/format.js';
import { recentAttachments, serverLabel } from '../lib/design.js';
import { displayNameOf, titleOf } from '../lib/profile.js';
import { APP_VERSION_LABEL } from '../lib/version.js';

// Derin Turkuaz tasariminin sag paneli (genis pencerede): acik sohbetin ozeti, son dosyalari,
// takvim/hatirlatici durumu ve yerel ag sunucusu. Dar pencerede CSS ile gizlenir (bilgi baska yerde de var).
export default function ContextRail({ calendarOn, onToggleCalendar, connected }) {
  const { serverUrl, activeConversation, messages, contacts, groups, conversationKey } = useStore();
  if (!activeConversation) return null;
  const key = conversationKey(activeConversation);
  const files = recentAttachments(messages[key], { limit: 6, isOwn: isOwnUploadUrl });
  const person = activeConversation.type === 'user' ? contacts.find((c) => c.id === activeConversation.id) : null;
  const group = activeConversation.type === 'group' ? groups.find((g) => g.id === activeConversation.id) : null;
  const memberCount = Array.isArray(group?.members) ? group.members.length : null;

  return (
    <aside className="context-rail" aria-label="Sohbet özeti">
      <section className="rail-card">
        <h3 className="rail-title">
          <span>{activeConversation.type === 'group' ? 'Grup' : 'Kişi'}</span>
        </h3>
        <p className="rail-strong" title={activeConversation.name}>
          {person ? displayNameOf(person) : activeConversation.name}
        </p>
        <p className="rail-muted">
          {person
            ? [titleOf(person), person.online ? 'Çevrimiçi' : 'Çevrimdışı'].filter(Boolean).join(' · ')
            : memberCount !== null
              ? `${memberCount} üye`
              : 'Grup sohbeti'}
        </p>
      </section>

      <section className="rail-card">
        <h3 className="rail-title">
          <span>Sohbet ekleri</span>
          <span className="rail-count">{files.length}</span>
        </h3>
        {files.length === 0 ? (
          <p className="rail-muted">Bu sohbette henüz dosya yok.</p>
        ) : (
          <ul className="rail-files">
            {files.map((m) => {
              const size = formatSize(m.file_size);
              return (
                <li key={m.id}>
                  <a
                    className="rail-file"
                    {...downloadLinkProps(downloadUrl(serverUrl, m.file_url, m.file_name), m.file_name)}
                    title={`${m.file_name || 'Dosya'} (indir)`}
                  >
                    <FileIcon kind={fileKind(m.file_name, m.file_type)} label={fileExtLabel(m.file_name)} />
                    <span className="rail-file-text">
                      <span className="rail-file-name">{m.file_name || 'Dosya'}</span>
                      <span className="rail-muted">{[size, messageTime(m.created_at)].filter(Boolean).join(' · ')}</span>
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {calendarOn !== null && (
        <section className="rail-card">
          <h3 className="rail-title">
            <span>Takvim ve hatırlatıcılar</span>
            <span className={`chip ${calendarOn ? 'chip-ok' : 'chip-off'}`}>{calendarOn ? 'Açık' : 'Kapalı'}</span>
          </h3>
          <p className="rail-muted">
            {calendarOn ? 'Takvim penceresi ve hatırlatıcı bildirimleri açık.' : 'Hatırlatıcılar şu an çalmıyor.'}
          </p>
          <button type="button" className="btn-secondary rail-btn" onClick={onToggleCalendar}>
            {calendarOn ? 'Takvimi kapat' : 'Takvimi aç'}
          </button>
        </section>
      )}

      <section className="rail-card">
        <h3 className="rail-title">
          <span>Yerel ağ</span>
          {APP_VERSION_LABEL && <span className="rail-count">{APP_VERSION_LABEL}</span>}
        </h3>
        <p className="rail-muted">
          <span className={`conn-dot ${connected ? 'on' : 'off'}`} aria-hidden="true" />
          {connected ? 'Bağlı' : 'Bağlantı bekleniyor'}
          {serverLabel(serverUrl) && ` · ${serverLabel(serverUrl)}`}
        </p>
        <p className="rail-muted">İnternet gerekmez; veriler okul ağında kalır.</p>
      </section>
    </aside>
  );
}
