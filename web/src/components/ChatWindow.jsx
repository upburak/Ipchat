import { Fragment, useEffect, useRef, useState } from 'react';
import { useStore } from '../state/store.js';
import { api } from '../lib/api.js';
import { getSocket } from '../lib/socket.js';
import { initial, avatarColor } from '../lib/avatar.js';
import { messageTime, dayKey, dayLabel } from '../lib/format.js';
import {
  checkFile,
  fileExtLabel,
  fileKind,
  formatSize,
  isOwnUploadUrl,
  percent,
  MULTI_FILE_NOTE,
  PROGRAM_NOTE,
} from '../lib/files.js';
import FileIcon from './FileIcon.jsx';
import FileCard from './FileCard.jsx';
import { identityOf, isUploadBusy, noticeFor, shouldSendAfterUpload } from '../lib/upload-guard.js';

const MIN_CARD_MS = 600; // cok kucuk dosyada kart yanip sonmesin (yuzde yine gercek)
const ACK_TIMEOUT_MS = 10000;
const ERROR_MS = 8000;
const INFO_MS = 5000;
const CONNECTION_LOST = 'Bağlantı koptu, tekrar dene';
const BUSY_NOTE = 'Önceki dosya hâlâ gönderiliyor; bitince tekrar dene.';

// Ad on ekli bildirim: sohbet degistirdikten sonra cikan satir hangi dosyanin oldugunu soylesin.
function fileNotice(name, text) {
  const n = typeof name === 'string' && name ? (name.length > 60 ? `${name.slice(0, 57)}…` : name) : 'Dosya';
  return `${n}: ${text}`;
}
function failedNotice(name, text) {
  const n = typeof name === 'string' && name ? (name.length > 60 ? `${name.slice(0, 57)}…` : name) : 'Dosya';
  return `${n} gönderilemedi: ${text}`;
}

// Sohbet penceresi kapandiktan sonra (ör. Hesaplar'a gecis) yukleme arka planda surer;
// o sirada cikan hata kaybolmasin: acik pencere varsa hemen, yoksa bir sonraki acilista gosterilir.
// Bildirim yuklemeyi baslatan oturumla etiketlidir; baska bir kullaniciya asla gosterilmez.
let noticeListener = null;
let pendingNotice = null;
let flightSeq = 0;
const SESSION_CHANGED = 'SESSION_CHANGED';
function currentIdentity() {
  return identityOf(useStore.getState());
}
function deliverNotice(notice) {
  if (!noticeFor(notice, currentIdentity())) return;
  if (noticeListener) noticeListener(notice);
  else pendingNotice = notice;
}

function downloadHref(serverUrl, m) {
  const base = `${serverUrl}${m.file_url}`;
  return m.file_name ? `${base}?name=${encodeURIComponent(m.file_name)}` : base;
}

export default function ChatWindow() {
  const { activeConversation, messages, setMessages, markConversationRead, conversationKey, currentUser, serverUrl, contacts, token, uploadInFlight } = useStore();
  const key = conversationKey(activeConversation);
  const list = messages[key] || [];
  const [text, setText] = useState('');
  const [upload, setUpload] = useState(null); // { id, key, name, size, kind, label, pct, url }
  const [notice, setNotice] = useState(null); // { type: 'error' | 'info', text }
  const [dragOver, setDragOver] = useState(false);
  const bottomRef = useRef(null);
  const fileInputRef = useRef(null);
  const activeUpload = useRef(null); // { id, abort }
  const uploadSeq = useRef(0);
  const noticeTimer = useRef(null);
  const waiters = useRef(new Set()); // { timer, resolve }
  const mounted = useRef(true);
  // Pencere yeniden acildiginda arka planda suren yukleme de yazma alanini kilitler.
  const backgroundBusy = isUploadBusy(uploadInFlight, identityOf({ token, currentUser }));
  const uploading = upload !== null || backgroundBusy;

  useEffect(() => {
    mounted.current = true;
    const listener = (n) => showNotice(n.type, n.text);
    noticeListener = listener;
    if (pendingNotice) {
      const n = noticeFor(pendingNotice, currentIdentity());
      pendingNotice = null;
      if (n) listener(n);
    }
    const pending = waiters.current;
    return () => {
      // Yukleme IPTAL EDILMEZ: arka planda biter ve mesaj yine gonderilir (yalnizca arayuz guncellemesi durur).
      mounted.current = false;
      if (noticeListener === listener) noticeListener = null;
      clearTimeout(noticeTimer.current);
      for (const w of pending) {
        clearTimeout(w.timer);
        w.resolve(); // 600 ms beklemesi kapanista atlanir
      }
      pending.clear();
    };
  }, []);

  useEffect(() => {
    const params =
      activeConversation.type === 'user' ? { withUser: activeConversation.id } : { withGroup: activeConversation.id };
    api
      .listMessages(params)
      .then((msgs) => {
        setMessages(key, msgs);
        return api.markRead(activeConversation.type, activeConversation.id);
      })
      .then(() => markConversationRead(key))
      .catch(() => {});
  }, [key]);

  // Gercek mesaj sokete geldiyse kart hemen kalkar (ayni dosya iki kez gorunmez).
  const cardDone = upload?.url && list.some((m) => m.file_url === upload.url);
  const showCard = upload && upload.key === key && !cardDone;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [list.length, showCard ? upload.id : 0]);

  function showNotice(type, noticeText) {
    clearTimeout(noticeTimer.current);
    setNotice({ type, text: noticeText });
    noticeTimer.current = setTimeout(() => {
      if (mounted.current) setNotice(null);
    }, type === 'error' ? ERROR_MS : INFO_MS);
  }

  function wait(ms) {
    return new Promise((resolve) => {
      if (ms <= 0 || !mounted.current) return resolve();
      const w = { resolve };
      w.timer = setTimeout(() => {
        waiters.current.delete(w);
        resolve();
      }, ms);
      waiters.current.add(w);
    });
  }

  function messagePayload(conversation, body, file) {
    return {
      recipientType: conversation.type,
      recipientId: conversation.id,
      body: body || null,
      fileUrl: file?.url,
      fileName: file?.fileName,
      fileType: file?.fileType,
    };
  }

  function sendMessage(body) {
    getSocket()?.emit('message:send', messagePayload(activeConversation, body));
  }

  // Dosya mesaji onayli gonderilir: sunucu reddederse ya da yanit gelmezse hata satiri cikar.
  // Secim anindaki soket ve oturum kullanilir: arada cikis yapilip baskasi girdiyse gonderilmez.
  function sendFileMessage(socket, startIdentity, conversation, file) {
    return new Promise((resolve, reject) => {
      if (!shouldSendAfterUpload(startIdentity, currentIdentity())) {
        return reject(Object.assign(new Error(SESSION_CHANGED), { code: SESSION_CHANGED }));
      }
      if (!socket) return reject(new Error(CONNECTION_LOST));
      socket.timeout(ACK_TIMEOUT_MS).emit('message:send', messagePayload(conversation, '', file), (err, res) => {
        if (err) return reject(new Error(CONNECTION_LOST));
        if (res && typeof res.error === 'string') return reject(new Error(res.error));
        resolve(res?.message);
      });
    });
  }

  function handleSubmit(e) {
    e.preventDefault();
    if (!text.trim()) return;
    sendMessage(text.trim());
    setText('');
  }

  async function handleFile(file) {
    if (!file) return;
    if (activeUpload.current || isUploadBusy(useStore.getState().uploadInFlight, currentIdentity())) {
      showNotice('info', fileNotice(file.name, BUSY_NOTE));
      return;
    }
    const check = checkFile(file);
    if (!check.ok) {
      showNotice('error', failedNotice(file.name, check.error));
      return;
    }

    const id = ++uploadSeq.current;
    // Arayuz yalnizca pencere acikken ve bu yukleme hala gecerliyken guncellenir.
    const isCurrent = () => mounted.current && activeUpload.current?.id === id;
    const conversation = { type: activeConversation.type, id: activeConversation.id };
    const startIdentity = currentIdentity();
    const socket = getSocket();
    const flight = { id: ++flightSeq, ...startIdentity };
    useStore.getState().setUploadInFlight(flight);
    const startedAt = Date.now();
    const handle = api.startUpload(file, ({ loaded, total }) => {
      if (!isCurrent()) return;
      const pct = percent(loaded, total);
      setUpload((u) => (u && u.id === id && u.pct !== pct ? { ...u, pct } : u));
    });
    activeUpload.current = { id, abort: handle.abort };
    setUpload({
      id,
      key,
      name: file.name,
      size: file.size,
      kind: fileKind(file.name, file.type),
      label: fileExtLabel(file.name),
      pct: 0,
      url: null,
    });

    try {
      const result = await handle.promise;
      // Yukleme basariliysa mesaj HER DURUMDA gonderilir (pencere kapanmis olsa bile).
      if (isCurrent()) {
        setUpload((u) => (u && u.id === id ? { ...u, pct: 100, url: result.url } : u));
        await wait(startedAt + MIN_CARD_MS - Date.now());
      }
      await sendFileMessage(socket, startIdentity, conversation, result);
    } catch (err) {
      // Iptali kullanici istedi: kart sessizce kalkar (tasarim §7.5).
      if (err?.code === 'ABORTED') return;
      // Oturum degistiyse (cikis, baska hesap) ne gonderilir ne de yeni kisiye hata gosterilir.
      if (err?.code === SESSION_CHANGED || !shouldSendAfterUpload(startIdentity, currentIdentity())) return;
      const n = { type: 'error', text: failedNotice(file.name, err?.message || 'Yükleme başarısız'), ...startIdentity };
      if (mounted.current) showNotice(n.type, n.text);
      else deliverNotice(n);
    } finally {
      if (useStore.getState().uploadInFlight === flight) useStore.getState().setUploadInFlight(null);
      if (mounted.current && activeUpload.current?.id === id) {
        activeUpload.current = null;
        setUpload(null);
      }
    }
  }

  function handleFiles(files) {
    const all = Array.from(files || []);
    if (all.length === 0) return;
    if (all.length > 1 && !activeUpload.current && !isUploadBusy(useStore.getState().uploadInFlight, currentIdentity())) showNotice('info', fileNotice(all[0].name, MULTI_FILE_NOTE));
    handleFile(all[0]);
  }

  function cancelUpload() {
    activeUpload.current?.abort();
  }

  return (
    <div
      className="chat-window"
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        handleFiles(e.dataTransfer.files);
      }}
    >
      <div className="chat-header">
        <span className="avatar small" style={{ background: avatarColor(activeConversation.name) }}>
          {activeConversation.type === 'group' ? '#' : initial(activeConversation.name)}
        </span>
        {activeConversation.name}
      </div>

      <div className="message-list">
        {list.map((m, i) => {
          const day = dayKey(m.created_at);
          const prevDay = i > 0 ? dayKey(list[i - 1].created_at) : null;
          const label = day && day !== prevDay ? dayLabel(m.created_at) : '';
          const own = m.sender_id === currentUser.id;
          const senderName =
            activeConversation.type === 'group' && !own
              ? contacts.find((c) => c.id === m.sender_id)?.username
              : '';
          const time = messageTime(m.created_at);
          // Yalnizca sunucunun kendi yukleme adresi baglanti/resim olur; baska her sey duz metin.
          const ownFile = isOwnUploadUrl(m.file_url);
          const foreignFile = Boolean(m.file_url) && !ownFile;
          const kind = ownFile ? fileKind(m.file_name, m.file_type) : null;
          // Uzantisi program olan dosya, turu resim gorunse de kart olarak (uyariyla) gosterilir.
          const isImage = ownFile && kind !== 'program' && m.file_type?.startsWith('image/');
          const size = ownFile ? formatSize(m.file_size) : '';
          return (
            <Fragment key={m.id}>
              {label && <div className="day-separator">{label}</div>}
              <div className={`message ${own ? 'own' : ''}`}>
                {senderName && <span className="message-sender">{senderName}</span>}
                {m.body && <p>{m.body}</p>}
                {isImage && (
                  <>
                    <img src={`${serverUrl}${m.file_url}`} alt={m.file_name || ''} className="message-image" />
                    <span className="file-meta" title={m.file_name || ''}>
                      <span className="file-name">{m.file_name}</span>
                      {size && <span className="file-size">{size}</span>}
                    </span>
                  </>
                )}
                {foreignFile && <p className="file-plain">{m.file_name || 'Dosya'}</p>}
                {ownFile && !isImage && (
                  <FileCard
                    href={downloadHref(serverUrl, m)}
                    name={m.file_name}
                    size={size}
                    kind={kind}
                    label={fileExtLabel(m.file_name)}
                    note={kind === 'program' ? PROGRAM_NOTE : ''}
                  />
                )}
                {time && <span className="message-time">{time}</span>}
              </div>
            </Fragment>
          );
        })}
        {showCard && (
          <div className="message own upload-card" role="group" aria-label={`Gönderiliyor: ${upload.name}`}>
            <div className="upload-card-row">
              <FileIcon kind={upload.kind} label={upload.label} />
              <span className="file-card-text" title={upload.name}>
                <span className="file-name">{upload.name}</span>
                <span className="file-size">{formatSize(upload.size)}</span>
              </span>
              <button type="button" className="upload-cancel" onClick={cancelUpload} disabled={Boolean(upload.url)}>
                İptal
              </button>
            </div>
            <div className="upload-progress-row">
              <div
                className="upload-progress"
                role="progressbar"
                aria-label="Yükleme"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={upload.pct}
              >
                <div className="upload-progress-fill" style={{ width: `${upload.pct}%` }} />
              </div>
              <span className="upload-percent">%{upload.pct}</span>
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {notice && (
        <div
          className={`chat-notice ${notice.type === 'error' ? 'chat-notice-error' : 'chat-notice-info'}`}
          role={notice.type === 'error' ? 'alert' : 'status'}
        >
          {notice.text}
        </div>
      )}

      {dragOver && <div className="drop-hint">Dosyayı buraya bırak</div>}

      <form className="composer" onSubmit={handleSubmit}>
        <label className={`attach-btn${uploading ? ' disabled' : ''}`}>
          📎
          <input
            ref={fileInputRef}
            type="file"
            hidden
            disabled={uploading}
            onChange={(e) => {
              const files = e.target.files;
              handleFiles(files);
              // Ayni dosya yeniden secilebilsin
              if (fileInputRef.current) fileInputRef.current.value = '';
            }}
          />
        </label>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Mesaj yaz…"
          disabled={uploading}
        />
        <button type="submit" disabled={uploading}>
          Gönder
        </button>
      </form>
    </div>
  );
}
