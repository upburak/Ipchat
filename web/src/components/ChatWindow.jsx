import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useStore } from '../state/store.js';
import { api } from '../lib/api.js';
import { getSocket } from '../lib/socket.js';
import Avatar from './Avatar.jsx';
import { displayNameOf, loginNameOf, senderLabel, titleOf } from '../lib/profile.js';
import { messageTime, dayKey, dayLabel } from '../lib/format.js';
import {
  checkFile,
  fileExtLabel,
  fileKind,
  formatSize,
  isOwnUploadUrl,
  percent,
  PROGRAM_NOTE,
  QUEUE_HINT,
} from '../lib/files.js';
import FileIcon from './FileIcon.jsx';
import FileCard from './FileCard.jsx';
import QueueHint from './QueueHint.jsx';
import ImageViewer from './ImageViewer.jsx';
import ForwardDialog from './ForwardDialog.jsx';
import GroupSettingsDialog from './GroupSettingsDialog.jsx';
import EmojiPicker from './EmojiPicker.jsx';
import SearchBar from './SearchBar.jsx';
import CleanupBanner from './CleanupBanner.jsx';
import { isCleaned } from '../lib/cleanup.js';
import { AROUND_ERROR_TEXT, conversationParams, isLoaded, shouldApplyAround } from '../lib/search.js';
import { insertAtCursor, openedByKeyboard, pushRecent, readRecent, writeRecent } from '../lib/emoji.js';
import { isSystemMessage, shouldApplyHistory } from '../lib/messages.js';
import { canForward, forwardFailedNotice, forwardLabel, forwardNotice } from '../lib/forward.js';
import { downloadUrl, viewerLabel } from '../lib/viewer.js';
import {
  REPLY_SEND_ERROR,
  canReply,
  makeReplyTarget,
  quoteView,
  reconcileReply,
  replyToRestore,
  replyBarLabel,
  replyIdFor,
} from '../lib/reply.js';
import { identityOf, isUploadBusy, noticeFor, shouldSendAfterUpload } from '../lib/upload-guard.js';
import {
  addNotice,
  createQueue,
  notSentNotice,
  notStartedCount,
  planQueue,
  queueLabel,
  queueStep,
  rejectedNotice,
  shortName,
  shouldAcceptCancel,
  showQueueHint,
  takeNext,
} from '../lib/upload-queue.js';

const MIN_CARD_MS = 600; // cok kucuk dosyada kart yanip sonmesin (yuzde yine gercek)
const ACK_TIMEOUT_MS = 10000;
const ERROR_MS = 8000;
const INFO_MS = 5000;
const CONNECTION_LOST = 'Bağlantı koptu, tekrar dene';
const BUSY_NOTE = 'Önceki dosya hâlâ gönderiliyor; bitince tekrar dene.';
const MAX_NOTICES = 3; // ayni anda gorunen hata/bilgi satiri (sirada birden cok hata olabilir)
const MAX_PENDING = 5;

// Ad on ekli bildirim: sohbet degistirdikten sonra cikan satir hangi dosyanin oldugunu soylesin.
// (Birden cok dosyada ad yerine "N dosya".)
function fileNotice(name, text) {
  return `${shortName(name)}: ${text}`;
}
function failedNotice(name, text) {
  return `${shortName(name)} gönderilemedi: ${text}`;
}

// Sohbet penceresi kapandiktan sonra (ör. Hesaplar'a gecis) yukleme arka planda surer;
// o sirada cikan hata kaybolmasin: acik pencere varsa hemen, yoksa bir sonraki acilista gosterilir.
// Bildirim yuklemeyi baslatan oturumla etiketlidir; baska bir kullaniciya asla gosterilmez.
let noticeListener = null;
let pendingNotices = [];
let flightSeq = 0;
const SESSION_CHANGED = 'SESSION_CHANGED';
const SOCKET_LOST = 'SOCKET_LOST'; // mesaj gonderilemedi: soket yok ya da onay gelmedi (sira durur)
function currentIdentity() {
  return identityOf(useStore.getState());
}
function deliverNotice(notice) {
  if (!noticeFor(notice, currentIdentity())) return;
  if (noticeListener) noticeListener(notice);
  else pendingNotices = [...pendingNotices, notice].slice(-MAX_PENDING);
}

function downloadHref(serverUrl, m) {
  return downloadUrl(serverUrl, m.file_url, m.file_name);
}

// Sohbet anahtarindan (ör. 'user:5') aliciyi bulur; bilinmiyorsa ''.
function recipientName(conversationKeyValue, contacts, groups) {
  const [type, rawId] = String(conversationKeyValue || '').split(':');
  const id = Number(rawId);
  if (type === 'user') return displayNameOf(contacts.find((c) => c.id === id)) || '';
  if (type === 'group') return groups.find((g) => g.id === id)?.name || '';
  return '';
}

// Mesajin ustundeki alinti kutusu. Gorunmeyen alintida icerik yoktur ve tiklanmaz.
function QuoteBox({ quote, onGo }) {
  if (!quote.clickable) {
    return <div className="quote quote-unavailable">{quote.text}</div>;
  }
  const fileOnly = quote.fileName && !quote.text;
  return (
    <button type="button" className="quote" onClick={onGo}>
      <span className="sr-only">Yanıtlanan mesaja git: </span>
      <span className="quote-name">{quote.name}</span>
      <span className="quote-body">
        {quote.fileName && (
          <span className="quote-file">
            <FileIcon kind={fileKind(quote.fileName, quote.fileType)} label={fileExtLabel(quote.fileName)} />
          </span>
        )}
        <span className="quote-text-line">{fileOnly ? quote.fileName : quote.text || quote.fileName}</span>
      </span>
    </button>
  );
}

// dragActive: pencerede dosya surukleniyor (ChatApp sayar); dropHandlerRef: birakilan dosyalar
// buradan ayni siraya (handleFiles) girer.
export default function ChatWindow({ dragActive = false, dropHandlerRef } = {}) {
  const { activeConversation, messages, setMessages, markConversationRead, conversationKey, currentUser, serverUrl, contacts, groups, people, token, uploadInFlight, composerFocusRequest } = useStore();
  const key = conversationKey(activeConversation);
  const list = messages[key] || [];
  const liveById = new Map(list.map((x) => [x.id, x]));
  const headerPerson = activeConversation.type === 'user' ? contacts.find((c) => c.id === activeConversation.id) : null;
  const headerTitle = titleOf(headerPerson);
  const headerLogin = loginNameOf(headerPerson);
  const [text, setText] = useState('');
  const [upload, setUpload] = useState(null); // { id, key, name, size, kind, label, pct, url, position, total, multi }
  const [notices, setNotices] = useState([]); // [{ id, type: 'error' | 'info', text }]
  const [viewer, setViewer] = useState(null); // { src, name, href, trigger }
  const [forward, setForward] = useState(null); // { file: { url, fileName, fileType }, trigger, identity }
  const [settings, setSettings] = useState(null); // { groupId, trigger }: Grup ayarlari penceresi
  const [emojiOpen, setEmojiOpen] = useState(null); // null | { keyboard }: panel nasil acildi
  const [searchOpen, setSearchOpen] = useState(false); // konusmada arama cubugu
  const [aroundList, setAroundList] = useState(null); // null | mesaj dizisi: eski mesajin cevresi gosteriliyor
  const [highlightTick, setHighlightTick] = useState(0); // ayni mesaja yeniden tiklaninca vurguyu/kaydirmayi yeniden tetikler
  const [highlightId, setHighlightId] = useState(null); // sonuca tiklaninca kisa sure vurgulanan mesaj
  const [replyTo, setReplyTo] = useState(null); // yanit hedefi (lib/reply.js makeReplyTarget); sohbet degisince kapanir
  const replyPending = useRef(false); // yanitli metin mesaji onay beklerken ikinci gonderim olmasin
  const replySeq = useRef(0);
  const keyRef = useRef(key); // async islerde guncel sohbet anahtari
  const searchBtnRef = useRef(null);
  const aroundSeq = useRef(0);
  const highlightTimer = useRef(null);
  const composerRef = useRef(null);
  const emojiBtnRef = useRef(null);
  const pendingCaret = useRef(null); // emoji eklendikten sonra imlecin gidecegi yer
  const bottomRef = useRef(null);
  const fileInputRef = useRef(null);
  const activeUpload = useRef(null); // { id, abort }: o an yuklenen dosya
  const activeQueue = useRef(null); // { abort }: suren sira (bu pencerede baslatilan); abort = o anki dosya
  const uploadSeq = useRef(0);
  const lastCancel = useRef(null); // { id, at }: cift tiklama siradakini iptal etmesin
  const noticeSeq = useRef(0);
  const noticeTimers = useRef(new Set());
  const waiters = useRef(new Set()); // { timer, resolve }
  const mounted = useRef(true);
  // Pencere yeniden acildiginda arka planda suren yukleme de yazma alanini kilitler.
  const backgroundBusy = isUploadBusy(uploadInFlight, identityOf({ token, currentUser }));
  const uploading = upload !== null || backgroundBusy;

  // Emoji eklenince imlec emojinin arkasina gelir (odak yerinden oynamaz).
  useLayoutEffect(() => {
    const caret = pendingCaret.current;
    if (caret === null) return;
    pendingCaret.current = null;
    try {
      composerRef.current?.setSelectionRange(caret, caret);
    } catch {
      // eski tarayici: imlec sonda kalir
    }
  }, [text]);

  // Yazi kutusu kilitlenince (yukleme basladi) ya da sohbet degisince emoji paneli kapanir.
  useEffect(() => {
    if (uploading) setEmojiOpen(null);
  }, [uploading]);
  useEffect(() => {
    setEmojiOpen(null);
    // Sohbet degisince arama kapanir, eski mesaj gorunumu ve bekleyen around yaniti atilir.
    setSearchOpen(false);
    setAroundList(null);
    setHighlightId(null);
    aroundSeq.current += 1;
    // Yanit cubugu baska sohbete sizmaz; bekleyen yanitli gonderimin sonucu eski sohbete aittir.
    setReplyTo(null);
    replySeq.current += 1;
    replyPending.current = false; // eski sohbetin onay beklemesi yeni sohbetteki yaniti engellemesin
    keyRef.current = key;
  }, [key]);

  useEffect(() => {
    mounted.current = true;
    const listener = (n) => showNotice(n.type, n.text);
    noticeListener = listener;
    const queued = pendingNotices;
    pendingNotices = [];
    for (const p of queued) {
      const n = noticeFor(p, currentIdentity());
      if (n) listener(n);
    }
    const pending = waiters.current;
    const timers = noticeTimers.current;
    return () => {
      // Suren yukleme IPTAL EDILMEZ: arka planda biter ve mesaj yine gonderilir (yalnizca arayuz
      // guncellemesi durur). Siradaki, henuz baslamamis dosyalar ise gonderilmez (tasarim §7.7).
      mounted.current = false;
      aroundSeq.current += 1;
      clearTimeout(highlightTimer.current);
      if (noticeListener === listener) noticeListener = null;
      for (const t of timers) clearTimeout(t);
      timers.clear();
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
    // Yanit gelene kadar cikis yapilip baska hesap girdiyse gecmis yeni oturuma yazilmaz.
    const startIdentity = currentIdentity();
    api
      .listMessages(params)
      .then((msgs) => {
        if (!shouldApplyHistory(startIdentity, currentIdentity())) return;
        setMessages(key, msgs);
        return api.markRead(activeConversation.type, activeConversation.id).then(() => {
          if (shouldApplyHistory(startIdentity, currentIdentity())) markConversationRead(key);
        });
      })
      .catch(() => {});
  }, [key]);

  // Sohbet degisince (ör. bildirimden) grup ayarlari penceresi o grubun ustunde acik kalmasin.
  useEffect(() => {
    setSettings((current) => (current && !(activeConversation.type === 'group' && activeConversation.id === current.groupId) ? null : current));
  }, [key]);

  // Kisiye/gruba (ya da bildirime) tiklaninca imlec yazi kutusuna gelir (kullanici istegi, 2 Aralik).
  // Yalnizca acik bir istek varsa calisir (her cizimde ya da sohbet baska nedenle degisince degil);
  // pencere sonradan acilsa da (Hesaplar -> sohbet) ilk cizimde islenir. Bir pencere (Ilet, ayarlar,
  // goruntuleyici) aciksa ya da yazi kutusu kilitliyse (yukleme suruyor) odak calinmaz; istek dusur.
  useEffect(() => {
    const { composerFocusHandled, markComposerFocusHandled } = useStore.getState();
    if (composerFocusRequest === composerFocusHandled) return;
    // Bildirim baska sohbeti actiginda grup ayarlari penceresi bu cizimde kapaniyor (asagidaki
    // [key] etkisi): istek tuketilmez, pencere DOM'dan kalkinca (settings null) etki yeniden calisir.
    const closingSettings =
      settings && !(activeConversation.type === 'group' && activeConversation.id === settings.groupId);
    if (closingSettings) return;
    markComposerFocusHandled(composerFocusRequest);
    const input = composerRef.current;
    if (!input || input.disabled) return;
    if (viewer || forward || settings || document.querySelector('[aria-modal="true"]')) return;
    input.focus();
  }, [composerFocusRequest, settings]);

  // Gercek mesaj sokete geldiyse kart hemen kalkar (ayni dosya iki kez gorunmez).
  // Kart HER sohbette gorunur (tasarim §7.8): baska sohbete gecilince "Alici: <ad>" der ve
  // Iptal orada da calisir; sohbet degistirmek sirayi durdurmaz.
  const cardDone = upload?.url && (messages[upload.key] || []).some((m) => m.file_url === upload.url);
  const showCard = upload && !cardDone;
  const cardRecipient = showCard && upload.key !== key ? recipientName(upload.key, contacts, groups) : '';

  useEffect(() => {
    if (aroundList) return; // eski mesajlara bakilirken sona atlanmaz
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [list.length, showCard ? upload.id : 0, aroundList === null]);

  // Sohbet degisince (kisiye tiklama) liste uzunlugu ayni kalsa bile son mesaja atlanir
  useEffect(() => {
    if (aroundList) return;
    bottomRef.current?.scrollIntoView({ behavior: 'auto' });
  }, [key]);

  // Sonuca tiklaninca mesaj kaydirilir ve kisa sure vurgulanir.
  useEffect(() => {
    if (highlightId === null) return undefined;
    const el = document.querySelector(`[data-message-id="${highlightId}"]`);
    if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    clearTimeout(highlightTimer.current);
    highlightTimer.current = setTimeout(() => setHighlightId(null), 2500);
    return () => clearTimeout(highlightTimer.current);
  }, [highlightId, highlightTick, aroundList]);

  function closeSearch() {
    setSearchOpen(false);
    searchBtnRef.current?.focus();
  }

  // Arama sonucuna git: yuklu gecmiste varsa dogrudan, yoksa sunucudan cevresini cek.
  // Yanit oturum, sohbet ve istek sirasiyla korunur (sameSession ruhu).
  function goToMessage(m) {
    // Eski mesajlara bakilirken hedef zaten gorunen listedeyse yalnizca vurgulanir.
    if (aroundList && isLoaded(aroundList, m.id)) {
      setHighlightId(m.id);
      setHighlightTick((t) => t + 1);
      return;
    }
    if (isLoaded(list, m.id)) {
      aroundSeq.current += 1; // bekleyen around yaniti artik uygulanmasin
      setAroundList(null);
      setHighlightId(m.id);
      setHighlightTick((t) => t + 1);
      return;
    }
    const startIdentity = currentIdentity();
    const seq = ++aroundSeq.current;
    const stale = () =>
      !shouldApplyAround({ mounted: mounted.current, startSeq: seq, currentSeq: aroundSeq.current, startIdentity, currentIdentity: currentIdentity() });
    api
      .messagesAround({ ...conversationParams(activeConversation), id: m.id })
      .then((msgs) => {
        if (stale()) return;
        if (!Array.isArray(msgs) || !msgs.some((x) => x && x.id === m.id)) throw new Error('yok');
        setAroundList(msgs);
        setHighlightId(m.id);
        setHighlightTick((t) => t + 1);
      })
      .catch(() => {
        if (stale()) return;
        showNotice('error', AROUND_ERROR_TEXT);
      });
  }

  function backToLatest() {
    aroundSeq.current += 1;
    setAroundList(null);
    setHighlightId(null);
  }

  function showNotice(type, noticeText) {
    if (!mounted.current || !noticeText) return;
    const id = ++noticeSeq.current;
    // Ayni satir ust uste dizilmez: eskisi kalkar (zamanlayicisi bos yere calisir), yenisi sona gelir.
    setNotices((list) => addNotice(list, { id, type, text: noticeText }, MAX_NOTICES));
    const timer = setTimeout(() => {
      noticeTimers.current.delete(timer);
      if (mounted.current) setNotices((list) => list.filter((n) => n.id !== id));
    }, type === 'error' ? ERROR_MS : INFO_MS);
    noticeTimers.current.add(timer);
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

  function messagePayload(conversation, body, file, replyToId = null) {
    return {
      ...(replyToId !== null ? { replyToId } : {}),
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
  function sendFileMessage(socket, startIdentity, conversation, file, replyToId = null) {
    return new Promise((resolve, reject) => {
      if (!shouldSendAfterUpload(startIdentity, currentIdentity())) {
        return reject(Object.assign(new Error(SESSION_CHANGED), { code: SESSION_CHANGED }));
      }
      const lost = () => Object.assign(new Error(CONNECTION_LOST), { code: SOCKET_LOST });
      if (!socket) return reject(lost());
      socket.timeout(ACK_TIMEOUT_MS).emit('message:send', messagePayload(conversation, '', file, replyToId), (err, res) => {
        if (err) return reject(lost());
        if (res && typeof res.error === 'string') return reject(new Error(res.error));
        resolve(res?.message);
      });
    });
  }

  // Pencere aciksa hemen, kapandiysa (ör. Hesaplar'a gecis) ayni oturumun bir sonraki acilisinda.
  function notify(n) {
    if (mounted.current) showNotice(n.type, n.text);
    else deliverNotice(n);
  }

  // Iletme (tasarim §7.10): yeniden yukleme yok; ayni dosya adresi, ad ve turle yeni bir mesaj.
  // Oturum Ilet'e basildigi anda yakalanir; alici ve soket satira tiklandigi anda.
  function openForward(m, trigger) {
    setForward({
      file: { url: m.file_url, fileName: m.file_name || '', fileType: m.file_type || '' },
      trigger,
      identity: currentIdentity(),
    });
  }

  async function forwardTo(recipient) {
    const pending = forward;
    setForward(null);
    if (!pending) return;
    const { file, identity } = pending;
    const conversation = { type: recipient.type, id: recipient.id };
    const socket = getSocket();
    try {
      // Bagli olmayan sokete yazilan olay bekletilir ve baglanti donunce gidebilir: once denetlenir,
      // boylece "iletilemedi" denen dosya sonradan sessizce gitmez.
      if (socket && !socket.connected) throw Object.assign(new Error(CONNECTION_LOST), { code: SOCKET_LOST });
      await sendFileMessage(socket, identity, conversation, file);
      notify({ type: 'info', text: forwardNotice(file.fileName, recipient.name), ...identity });
    } catch (err) {
      // Oturum degistiyse (cikis, baska hesap) gonderilmez ve yeni kisiye bir sey gosterilmez.
      if (err?.code === SESSION_CHANGED || !shouldSendAfterUpload(identity, currentIdentity())) return;
      notify({ type: 'error', text: forwardFailedNotice(file.fileName, err?.message), ...identity });
    }
  }

  // Emoji imlecin oldugu yere (secili yazinin yerine) girer; panel acik kalir. Fareyle secimde
  // odak yazi kutusuna gelir (imlec emojinin arkasinda, Enter mesaji gonderir); klavyeyle secimde
  // (izgarada Enter/Bosluk, aramada Enter) odak oldugu yerde kalir, ard arda secilebilsin.
  function insertEmoji(char, { keyboard = false } = {}) {
    const input = composerRef.current;
    if (!input || input.disabled) return;
    const { text: next, caret } = insertAtCursor(input.value, input.selectionStart, input.selectionEnd, char);
    pendingCaret.current = caret;
    setText(next);
    if (!keyboard) input.focus();
    writeRecent(pushRecent(readRecent(), char));
  }

  function openEmoji(e) {
    const keyboard = openedByKeyboard(e);
    setEmojiOpen({ keyboard });
    // Fareyle acilinca odak (ve imlec) yazi kutusunda kalir; dugme mousedown'da odak almaz.
    if (!keyboard) composerRef.current?.focus();
  }

  // Esc ve emoji dugmesi odagi yazi kutusuna geri verir; disari tiklamada odak yalnizca hicbir
  // yere gitmediyse (bos alana tiklandiysa) yazi kutusuna doner, tiklanan ogeden calinmaz.
  function closeEmoji(reason) {
    setEmojiOpen(null);
    const focusComposer = () => {
      const input = composerRef.current;
      if (input && !input.disabled) input.focus();
    };
    if (reason === 'escape' || reason === 'toggle') focusComposer();
    else if (reason === 'outside') {
      setTimeout(() => {
        const a = document.activeElement;
        if (!a || a === document.body) focusComposer();
      }, 0);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    if (!text.trim()) return;
    if (aroundList) backToLatest();
    const target = reconcileReply(replyTo, key, currentIdentity());
    if (!target) {
      sendMessage(text.trim());
      setText('');
      return;
    }
    sendReply(text.trim(), target);
  }

  // Yanitli metin mesaji onayli gonderilir: sunucu reddederse (yanitlanan mesaj artik gorunmuyorsa vb.)
  // ya da onay gelmezse cubuk ve metin yerinde kalir, hata satiri cikar.
  function sendReply(body, target) {
    if (replyPending.current) return;
    const startIdentity = currentIdentity();
    const seq = replySeq.current;
    const socket = getSocket();
    const fail = (message) => {
      if (replySeq.current === seq) replyPending.current = false; // sohbet degistiyse bayrak yenisine aittir
      if (!mounted.current || !shouldSendAfterUpload(startIdentity, currentIdentity())) return;
      showNotice('error', `${REPLY_SEND_ERROR}: ${message}`);
    };
    if (!socket || !socket.connected) return fail(CONNECTION_LOST);
    replyPending.current = true;
    socket.timeout(ACK_TIMEOUT_MS).emit('message:send', messagePayload(activeConversation, body, null, target.id), (err, res) => {
      if (err) return fail(CONNECTION_LOST);
      if (res && typeof res.error === 'string') return fail(res.error);
      if (replySeq.current === seq) replyPending.current = false; // sohbet degistiyse bayrak yenisine aittir
      if (!mounted.current) return;
      setText((t) => (t.trim() === body ? '' : t));
      if (replySeq.current === seq) setReplyTo(null);
    });
  }

  function startReply(m, own) {
    const target = makeReplyTarget(m, {
      name: own ? '' : senderLabel(m.sender_id, contacts, people, activeConversation.type === 'user' ? activeConversation.name : 'Üye'),
      self: own,
      key,
      identity: currentIdentity(),
    });
    if (!target) return;
    setReplyTo(target);
    composerRef.current?.focus();
  }

  // Esc yanit cubugunu kapatir; yazilan metne dokunulmaz (cubuk ve yazi kutusundan).
  function onReplyEscape(e) {
    if (e.key !== 'Escape' || !replyTo) return;
    e.preventDefault();
    e.stopPropagation();
    setReplyTo(null);
    composerRef.current?.focus();
  }

  function uploadBusy() {
    return Boolean(activeQueue.current) || isUploadBusy(useStore.getState().uploadInFlight, currentIdentity());
  }

  // Tek dosyanin yuklenmesi ve mesajinin gonderilmesi. Asla firlatmaz; sonucu doner:
  // 'ok' | 'failed' (hata satiri gosterildi) | 'aborted' (Iptal) | 'session' (oturum degisti) |
  // 'disconnected' (hata satiri gosterildi; mesaj soketten gidemedi, sira durur).
  async function uploadOne(item, ctx) {
    const { file, position, total } = item;
    const { ctl, socket, startIdentity, conversation, multi, replyTarget } = ctx;
    const id = ++uploadSeq.current;
    // Arayuz yalnizca pencere acikken ve bu yukleme hala gecerliyken guncellenir.
    const isCurrent = () => mounted.current && activeUpload.current?.id === id;
    const startedAt = Date.now();
    try {
      const handle = api.startUpload(file, ({ loaded, total: bytes }) => {
        if (!isCurrent()) return;
        const pct = percent(loaded, bytes);
        setUpload((u) => (u && u.id === id && u.pct !== pct ? { ...u, pct } : u));
      });
      ctl.abort = handle.abort;
      if (mounted.current) {
        activeUpload.current = { id, abort: handle.abort };
        setUpload({
          id,
          key: conversation.key,
          name: file.name,
          size: file.size,
          kind: fileKind(file.name, file.type),
          label: fileExtLabel(file.name),
          pct: 0,
          url: null,
          position,
          total,
          multi,
        });
      }
      const result = await handle.promise;
      // Yukleme basariliysa mesaj HER DURUMDA gonderilir (pencere kapanmis olsa bile).
      if (isCurrent()) {
        setUpload((u) => (u && u.id === id ? { ...u, pct: 100, url: result.url } : u));
        await wait(startedAt + MIN_CARD_MS - Date.now());
      }
      await sendFileMessage(socket, startIdentity, conversation, result, replyIdFor(replyTarget, position));
      return 'ok';
    } catch (err) {
      // Iptali kullanici istedi: kart sessizce kalkar (tasarim §7.5).
      if (err?.code === 'ABORTED') return 'aborted';
      // Oturum degistiyse (cikis, baska hesap) ne gonderilir ne de yeni kisiye hata gosterilir.
      if (err?.code === SESSION_CHANGED || !shouldSendAfterUpload(startIdentity, currentIdentity())) return 'session';
      const n = { type: 'error', text: failedNotice(file.name, err?.message || 'Yükleme tamamlanamadı, tekrar dene.'), ...startIdentity };
      if (mounted.current) showNotice(n.type, n.text);
      else deliverNotice(n);
      return err?.code === SOCKET_LOST ? 'disconnected' : 'failed';
    } finally {
      ctl.abort = null;
      if (activeUpload.current?.id === id) activeUpload.current = null;
    }
  }

  // Kabul edilen dosyalar secilme sirasiyla, birer birer gonderilir (tasarim §7.7).
  async function runQueue(files, multi, replyTarget = null) {
    // Secim anindaki soket, oturum ve sohbet tum sira icin sabittir; her dosyada yeniden denetlenir.
    const conversation = { type: activeConversation.type, id: activeConversation.id, key };
    const startIdentity = currentIdentity();
    const socket = getSocket();
    const ctl = { abort: null };
    activeQueue.current = ctl;
    // Mesgul isareti sira boyunca durur: pencere kapanip acilsa da yazma alani kilitli kalir.
    const flight = { id: ++flightSeq, ...startIdentity };
    useStore.getState().setUploadInFlight(flight);
    let queue = createQueue(files);
    try {
      for (;;) {
        // Sohbetten cikildi ya da oturum degisti: baslamamis dosyalar gonderilmez; ayni oturum
        // sohbete donunce kac dosyanin gitmedigi soylenir (baska kullaniciya asla).
        if (!mounted.current || !shouldSendAfterUpload(startIdentity, currentIdentity())) {
          const left = notStartedCount(queue);
          if (left > 0) deliverNotice({ type: 'info', text: notSentNotice(left), ...startIdentity });
          break;
        }
        const next = takeNext(queue);
        queue = next.queue;
        if (!next.item) break;
        const outcome = await uploadOne(next.item, { ctl, socket, startIdentity, conversation, multi, replyTarget });
        // Yanit niyeti ilk dosya basariyla gidene kadar saklanir: gitmediyse cubuk geri gelir
        // (kullanici baslattigi yeni bir yaniti ezmez).
        const restore = mounted.current ? replyToRestore(replyTarget, next.item.position, outcome, keyRef.current, currentIdentity()) : null;
        if (restore) setReplyTo((cur) => cur ?? restore);
        // Iptal yalnizca o dosyayi durdurur (sessiz), yukleme hatasinda da sira surer; yalnizca
        // baglanti koparsa kalanlar yuklenmez (yetim dosya birakmasin) ve ayni oturuma soylenir.
        const step = queueStep(queue, outcome);
        if (step.stop) {
          if (step.notSent > 0) deliverNotice({ type: 'info', text: notSentNotice(step.notSent, step.reason), ...startIdentity });
          break;
        }
      }
    } finally {
      if (useStore.getState().uploadInFlight === flight) useStore.getState().setUploadInFlight(null);
      if (activeQueue.current === ctl) activeQueue.current = null;
      if (mounted.current) setUpload(null);
    }
  }

  function handleFiles(files) {
    const selected = Array.from(files || []);
    if (selected.length === 0) return;
    if (uploadBusy()) {
      const who = selected.length === 1 ? selected[0].name : `${selected.length} dosya`;
      showNotice('info', fileNotice(who, BUSY_NOTE));
      return;
    }
    const { accepted, rejected } = planQueue(selected, { checkFile });
    if (rejected.length > 0) showNotice('error', rejectedNotice(rejected));
    if (accepted.length === 0) return;
    // Yanit yalnizca ilk kabul edilen dosyaya eklenir; kuyruk basladigi anda cubuk kapanir.
    const replyTarget = reconcileReply(replyTo, key, currentIdentity());
    if (replyTarget) setReplyTo(null);
    runQueue(accepted, showQueueHint(accepted.length), replyTarget).catch(() => {
      // Beklenmeyen hata: bayraklar runQueue'nun finally'sinde temizlendi; sessiz kalmasin.
      showNotice('error', 'Yükleme tamamlanamadı, tekrar dene.');
    });
  }

  // Iptal yalnizca o an yuklenen dosyayi durdurur; sira siradaki dosyayla surer (karar: kullanici,
  // 2 Aralik, gercek denemeden sonra).
  function cancelUpload(id) {
    const current = activeUpload.current;
    if (!current || current.id !== id) return; // kart eski dosyayi gosteriyorsa yeni dosyaya dokunma
    const now = Date.now();
    if (!shouldAcceptCancel(lastCancel.current, id, now)) return;
    lastCancel.current = { id, at: now };
    current.abort();
  }

  // Pencere duzeyindeki birakma bu sohbetin en guncel handleFiles'ini cagirir.
  useEffect(() => {
    if (!dropHandlerRef) return undefined;
    dropHandlerRef.current = handleFiles;
    return () => {
      if (dropHandlerRef.current === handleFiles) dropHandlerRef.current = null;
    };
  });

  return (
    <div className="chat-window">
      <div className="chat-header">
        {activeConversation.type === 'group' ? (
          <Avatar group name={activeConversation.name} size="small" />
        ) : (
          <Avatar person={headerPerson || { username: activeConversation.name }} size="small" />
        )}
        <span className="chat-heading">
          <span className="chat-title" title={activeConversation.name}>
            {activeConversation.name}
          </span>
          {headerLogin && (
            <span className="chat-subtitle chat-login" title={`giriş adı: ${headerLogin}`}>
              giriş adı: {headerLogin}
            </span>
          )}
          {headerTitle && (
            <span className="chat-subtitle" title={headerTitle}>
              {headerTitle}
            </span>
          )}
        </span>
        <button
          ref={searchBtnRef}
          type="button"
          className="icon-btn search-btn"
          aria-label="Konuşmada ara"
          title="Konuşmada ara"
          aria-expanded={searchOpen}
          onClick={() => (searchOpen ? closeSearch() : setSearchOpen(true))}
        >
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false">
            <circle cx="8.5" cy="8.5" r="5.2" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <path d="M12.4 12.4 17 17" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
        {activeConversation.type === 'group' && (
          <button
            type="button"
            className="icon-btn group-settings-btn"
            aria-label="Grup ayarları"
            title="Grup ayarları"
            onClick={(e) => setSettings({ groupId: activeConversation.id, trigger: e.currentTarget })}
          >
            <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false">
              <path
                d="M10 12.6a2.6 2.6 0 1 0 0-5.2 2.6 2.6 0 0 0 0 5.2Zm6.3-1.4.1-1.2-.1-1.2 1.6-1.3-1.6-2.8-2 .7a6.4 6.4 0 0 0-2-1.2L12 2.2H8.8l-.4 2a6.4 6.4 0 0 0-2 1.2l-2-.7-1.6 2.8 1.6 1.3-.1 1.2.1 1.2-1.6 1.3 1.6 2.8 2-.7c.6.5 1.3.9 2 1.2l.4 2H12l.4-2c.7-.3 1.4-.7 2-1.2l2 .7 1.6-2.8-1.7-1.3Z"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        )}
      </div>

      {searchOpen && (
        <SearchBar
          key={`search:${key}`}
          conversation={activeConversation}
          conversationKey={key}
          selfId={currentUser.id}
          senderName={(id) => senderLabel(id, contacts, people) || (activeConversation.type === 'user' ? activeConversation.name : 'Üye')}
          onPick={goToMessage}
          onClose={closeSearch}
        />
      )}
      {aroundList && (
        <div className="around-banner" role="status">
          <span>Eski mesajlara bakıyorsun.</span>
          <button type="button" className="around-back" onClick={backToLatest}>
            En yeni mesajlara dön
          </button>
        </div>
      )}

      <CleanupBanner key={`cleanup:${key}`}conversation={activeConversation} />

      <div className="message-list">
        {(aroundList || list).map((m, i, shown) => {
          const day = dayKey(m.created_at);
          const prevDay = i > 0 ? dayKey(shown[i - 1].created_at) : null;
          const label = day && day !== prevDay ? dayLabel(m.created_at) : '';
          const own = m.sender_id === currentUser.id;
          const senderName =
            activeConversation.type === 'group' && !own
              ? senderLabel(m.sender_id, contacts, people)
              : '';
          const time = messageTime(m.created_at);
          // Grup bilgi satiri: ortali, soluk tek satir; balon, saat, Ilet, gonderen yok.
          if (isSystemMessage(m)) {
            return (
              <Fragment key={m.id}>
                {label && <div className="day-separator">{label}</div>}
                <div className="system-line" title={time || undefined}>
                  {m.body}
                </div>
              </Fragment>
            );
          }
          // Yalnizca sunucunun kendi yukleme adresi baglanti/resim olur; baska her sey duz metin.
          const ownFile = isOwnUploadUrl(m.file_url);
          const foreignFile = Boolean(m.file_url) && !ownFile;
          // Temizlenmis dosya (tasarim 2026-12-03): "Dosya temizlendi" karti; indirme, buyutme ve Ilet kapali.
          // Eski mesaj goruntusu (aroundList) canli cleanup:done'i kacirmis olabilir: guncel listeden de bakilir.
          const cleanedFile = ownFile && (isCleaned(m) || isCleaned(liveById.get(m.id)));
          const kind = ownFile ? fileKind(m.file_name, m.file_type) : null;
          // Uzantisi program olan dosya, turu resim gorunse de kart olarak (uyariyla) gosterilir.
          const isImage = ownFile && !cleanedFile && kind !== 'program' && m.file_type?.startsWith('image/');
          const size = ownFile ? formatSize(m.file_size) : '';
          const forwardable = ownFile && !cleanedFile && canForward(m.file_url);
          const replyable = canReply(m);
          const quote = quoteView(m, {
            selfId: currentUser.id,
            nameOf: (id, fallback) => senderLabel(id, contacts, people, fallback),
          });
          return (
            <Fragment key={m.id}>
              {label && <div className="day-separator">{label}</div>}
              <div
                data-message-id={m.id}
                className={`message${own ? ' own' : ''}${forwardable || replyable ? ' has-actions' : ''}${highlightId === m.id ? ' search-hit' : ''}`}
              >
                {senderName && <span className="message-sender">{senderName}</span>}
                {quote && <QuoteBox quote={quote} onGo={() => goToMessage({ id: quote.id })} />}
                {m.body && <p>{m.body}</p>}
                {isImage && (
                  <>
                    <button
                      type="button"
                      className="image-open"
                      aria-label={viewerLabel(m.file_name)}
                      onClick={(e) =>
                        setViewer({
                          src: `${serverUrl}${m.file_url}`,
                          name: m.file_name || '',
                          href: downloadHref(serverUrl, m),
                          id: m.id,
                          trigger: e.currentTarget,
                        })
                      }
                    >
                      <img src={`${serverUrl}${m.file_url}`} alt="" className="message-image" draggable={false} />
                    </button>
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
                    cleaned={cleanedFile}
                  />
                )}
                {time && <span className="message-time">{time}</span>}
                {(replyable || forwardable) && (
                  <div className="msg-actions">
                    {replyable && (
                      <button
                        type="button"
                        className="msg-action-btn reply-btn"
                        aria-label="Bu mesajı yanıtla"
                        title="Yanıtla"
                        onClick={() => startReply(m, own)}
                      >
                        <svg className="forward-icon" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
                          <path d="M7 3 2 7.5 7 12M2 7.5h7.5c2.5 0 4.5 2 4.5 4.5v1" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                        Yanıtla
                      </button>
                    )}
                    {forwardable && (
                      <button
                        type="button"
                        className="msg-action-btn forward-btn"
                        aria-label={forwardLabel(m.file_name)}
                        title="İlet"
                        onClick={(e) => openForward(m, e.currentTarget)}
                      >
                        <svg className="forward-icon" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
                          <path d="M9 3l5 4.5L9 12M14 7.5H6.5C4 7.5 2 9.5 2 12v1" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                        İlet
                      </button>
                    )}
                  </div>
                )}
              </div>
            </Fragment>
          );
        })}
        {showCard && (
          <div
            className="message own upload-card"
            role="group"
            aria-label={`Gönderiliyor${queueLabel(upload.position, upload.total) ? ` (${queueLabel(upload.position, upload.total)})` : ''}: ${upload.name}${cardRecipient ? `, alıcı: ${cardRecipient}` : ''}`}
          >
            {cardRecipient && (
              <span className="upload-recipient" title={cardRecipient}>
                Alıcı: {cardRecipient}
              </span>
            )}
            <div className="upload-card-row">
              <FileIcon kind={upload.kind} label={upload.label} />
              <span className="file-card-text">
                <span className="upload-name-row">
                  {queueLabel(upload.position, upload.total) && (
                    <span className="upload-position">{queueLabel(upload.position, upload.total)}</span>
                  )}
                  <span className="file-name" title={upload.name}>
                    {upload.name}
                  </span>
                  {upload.multi && <QueueHint text={QUEUE_HINT} />}
                </span>
                <span className="file-size">{formatSize(upload.size)}</span>
              </span>
              <button type="button" className="upload-cancel" title="Gönderimi durdur" onClick={() => cancelUpload(upload.id)} disabled={Boolean(upload.url)}>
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

      {notices.map((n) => (
        <div
          key={n.id}
          className={`chat-notice ${n.type === 'error' ? 'chat-notice-error' : 'chat-notice-info'}`}
          role={n.type === 'error' ? 'alert' : 'status'}
        >
          {n.text}
        </div>
      ))}

      {viewer && (
        <ImageViewer
          src={viewer.src}
          name={viewer.name}
          href={viewer.href}
          cleaned={isCleaned(list.find((x) => x.id === viewer.id))}
          returnFocusTo={viewer.trigger}
          onClose={() => setViewer(null)}
        />
      )}

      {settings && (
        <GroupSettingsDialog
          groupId={settings.groupId}
          fallbackName={activeConversation.type === 'group' && activeConversation.id === settings.groupId ? activeConversation.name : ''}
          returnFocusTo={settings.trigger}
          onClose={() => setSettings(null)}
        />
      )}

      {forward && (
        <ForwardDialog
          fileName={forward.file.fileName}
          contacts={contacts}
          groups={groups}
          selfId={currentUser?.id}
          currentKey={key}
          returnFocusTo={forward.trigger}
          onPick={forwardTo}
          onClose={() => setForward(null)}
        />
      )}

      {dragActive && (
        <div className="drop-hint" aria-hidden="true">
          <div className="drop-hint-panel">Dosyayı buraya bırak</div>
        </div>
      )}

      {emojiOpen && (
        <EmojiPicker
          anchorRef={emojiBtnRef}
          inputRef={composerRef}
          focusSearch={emojiOpen.keyboard}
          onPick={insertEmoji}
          onClose={closeEmoji}
        />
      )}

      {replyTo && (
        <div className="reply-bar" role="group" aria-label="Yanıt" onKeyDown={onReplyEscape}>
          <span className="reply-bar-text">
            <span className="reply-bar-label">{replyBarLabel(replyTo)}</span>
            <span className="reply-bar-preview" title={replyTo.text}>
              {replyTo.text}
            </span>
          </span>
          <button
            type="button"
            className="reply-bar-cancel"
            aria-label="Yanıtı iptal et"
            title="Vazgeç"
            onClick={() => {
              setReplyTo(null);
              composerRef.current?.focus();
            }}
          >
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
              <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      )}

      <form className="composer" onSubmit={handleSubmit}>
        <label className={`attach-btn${uploading ? ' disabled' : ''}`} title="Dosya ekle">
          📎
          <input
            ref={fileInputRef}
            type="file"
            multiple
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
        <button
          ref={emojiBtnRef}
          type="button"
          className="emoji-btn"
          aria-label="Emoji ekle"
          title="Emoji"
          aria-haspopup="dialog"
          aria-expanded={Boolean(emojiOpen)}
          disabled={uploading}
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => (emojiOpen ? closeEmoji('toggle') : openEmoji(e))}
        >
          <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false">
            <circle cx="10" cy="10" r="7.6" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <circle cx="7.4" cy="8.2" r="1" fill="currentColor" />
            <circle cx="12.6" cy="8.2" r="1" fill="currentColor" />
            <path d="M6.8 11.6a3.8 3.8 0 0 0 6.4 0" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>
        <input
          ref={composerRef}
          aria-label="Mesaj"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onReplyEscape}
          placeholder="Mesaj yaz…"
          disabled={uploading}
        />
        <button type="submit" disabled={uploading} title="Mesajı gönder (Enter)">
          Gönder
        </button>
      </form>
    </div>
  );
}
