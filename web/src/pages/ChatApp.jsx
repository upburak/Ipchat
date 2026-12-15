import { useEffect, useRef, useState } from 'react';
import { useStore } from '../state/store.js';
import { api } from '../lib/api.js';
import { connectSocket, disconnectSocket } from '../lib/socket.js';
import ContactList from '../components/ContactList.jsx';
import ChatWindow from '../components/ChatWindow.jsx';
import AdminPanel from '../components/AdminPanel.jsx';
import FoldersPanel from '../components/FoldersPanel.jsx';
import ThemeMenu from '../components/ThemeMenu.jsx';
import StatusMenu from '../components/StatusMenu.jsx';
import HelpDialog from '../components/HelpDialog.jsx';
import { APP_VERSION_LABEL } from '../lib/version.js';
import Avatar from '../components/Avatar.jsx';
import ProfileDialog from '../components/ProfileDialog.jsx';
import { displayNameOf, senderLabel } from '../lib/profile.js';
import {
  conversationKeyOf,
  totalUnread,
  pageTitle,
  shouldNotify,
  shouldCoalesce,
  notificationFor,
} from '../lib/unread.js';
import { mergeContacts, trackPending, notificationText, startPoller } from '../lib/polling.js';
import { hasFiles, dropTarget, dragDepth, NO_CHAT_NOTE } from '../lib/drop.js';
import { addNotice } from '../lib/upload-queue.js';
import { isSystemMessage, sameSession, shouldApplyHistory } from '../lib/messages.js';
import { groupFromUpdate } from '../lib/group-admin.js';
import { identityOf } from '../lib/upload-guard.js';

const DRAG_IDLE_MS = 1000; // tarayici surukleme surerken ~350 ms'de bir dragover yollar
const APP_NOTICE_MS = 5000;

export default function ChatApp() {
  const {
    serverUrl,
    token,
    currentUser,
    setContacts,
    setGroups,
    setPeople,
    setPresence,
    clearPresence,
    pendingCount,
    setPendingCount,
    appendMessage,
    upsertGroup,
    activeConversation,
    logout,
  } = useStore();

  const [showAdmin, setShowAdmin] = useState(false);
  const [helpDialog, setHelpDialog] = useState(null); // {trigger}
  const [calendarOn, setCalendarOn] = useState(null); // null: masaüstü köprüsü yok (tarayıcı)
  const [foldersOn, setFoldersOn] = useState(null); // masaüstü Klasörler penceresi açık mı; null: köprü yok (eski uygulama)
  const [showFolders, setShowFolders] = useState(false); // ortak klasor gezgini; Hesaplar ile birlikte acilmaz
  const [profileDialog, setProfileDialog] = useState(null); // { trigger }: Profilim penceresi
  const [dragActive, setDragActive] = useState(false);
  const [appNotices, setAppNotices] = useState([]); // sohbet penceresi yokken bilgi satiri
  const lastNotifiedAt = useRef({});
  const showAdminRef = useRef(showAdmin);
  showAdminRef.current = showAdmin;
  const showFoldersRef = useRef(showFolders);
  showFoldersRef.current = showFolders;
  // Acik ChatWindow kendi handleFiles'ini buraya koyar; birakilan dosyalar ayni siradan gider.
  const dropHandlerRef = useRef(null);

  // Pencerenin HERHANGI bir yerine birakilan dosya acik sohbete gider (tasarim §7.9).
  // Dinleyiciler pencere duzeyindedir: ipucu katmani hedef olmaz (pointer-events: none),
  // cocuk ogeler arasinda gezinmek ipucunu titretmez (sayac), birakma sayfayi dosyaya
  // asla yonlendirmez (dosya tasiyan her dragover/drop'ta preventDefault).
  // Masaüstü köprüsü varsa Takvim düğmesinin durumu okunur (tarayıcıda düğme çıkmaz)
  useEffect(() => {
    let alive = true;
    Promise.resolve(window.ipchat?.getCalendarOn?.())
      .then((v) => alive && typeof v === 'boolean' && setCalendarOn(v))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let depth = 0;
    let idleTimer = null;
    let noticeSeq = 0;
    const timers = new Set();
    const hide = () => {
      depth = 0;
      clearTimeout(idleTimer);
      setDragActive(false);
    };
    const onEnter = (e) => {
      if (!hasFiles(e.dataTransfer)) return;
      e.preventDefault();
      depth = dragDepth(depth, 'dragenter');
      setDragActive(true);
    };
    const onOver = (e) => {
      if (!hasFiles(e.dataTransfer)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      setDragActive(true);
      clearTimeout(idleTimer);
      idleTimer = setTimeout(hide, DRAG_IDLE_MS); // Esc ya da pencere disinda birakma yedegi
    };
    const onLeave = (e) => {
      if (!hasFiles(e.dataTransfer)) return;
      depth = dragDepth(depth, 'dragleave');
      if (depth === 0) hide();
    };
    const onDrop = (e) => {
      if (!hasFiles(e.dataTransfer)) return;
      e.preventDefault();
      hide();
      const state = useStore.getState();
      const files = e.dataTransfer.files;
      const target = dropTarget({
        activeConversation: state.activeConversation,
        showAdmin: showAdminRef.current || showFoldersRef.current,
      });
      // Klasorler gorunumundeyken birakilan dosya acik klasore gider (FoldersPanel yerlestirir).
      if ((target === 'chat' || showFoldersRef.current) && dropHandlerRef.current) {
        dropHandlerRef.current(files);
        return;
      }
      const id = ++noticeSeq;
      setAppNotices((list) => addNotice(list, { id, type: 'info', text: NO_CHAT_NOTE }, 3));
      const t = setTimeout(() => {
        timers.delete(t);
        setAppNotices((list) => list.filter((n) => n.id !== id));
      }, APP_NOTICE_MS);
      timers.add(t);
    };
    window.addEventListener('dragenter', onEnter);
    window.addEventListener('dragover', onOver);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onEnter);
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('drop', onDrop);
      clearTimeout(idleTimer);
      for (const t of timers) clearTimeout(t);
    };
  }, []);

  // Klasörler penceresi (masaüstü): durum okunur ve pencere kendiliğinden kapanınca güncellenir.
  useEffect(() => {
    let alive = true;
    Promise.resolve(window.ipchat?.getFoldersOn?.())
      .then((v) => alive && typeof v === 'boolean' && setFoldersOn(v))
      .catch(() => {});
    const off = window.ipchat?.onFoldersState?.((on) => alive && setFoldersOn(on));
    return () => {
      alive = false;
      if (typeof off === 'function') off();
    };
  }, []);

  // Klasörler penceresi oturumu ana süreçten alır; çıkışta null verilir (pencere kapanır).
  useEffect(() => {
    if (token && currentUser) window.ipchat?.setFoldersSession?.({ token, user: currentUser });
  }, [token, currentUser]);
  useEffect(() => () => window.ipchat?.setFoldersSession?.(null), [token]);

  // PC klasörü ajanı (masaüstü): oturum belirteci ana sürece verilir, çıkışta null ile durdurulur.
  useEffect(() => {
    window.ipchat?.setAgentToken?.(token || null);
    return () => window.ipchat?.setAgentToken?.(null);
  }, [token]);

  useEffect(() => {
    const socket = connectSocket(serverUrl, token);
    // Bu bilesenin oturumu: cikis yapilip baska hesap girdikten sonra gelen gec yanitlar
    // (kisi/grup listesi, okunmamis ve bekleyen sayaci) yeni oturumun store'una yazilmaz.
    const sessionIdentity = identityOf(useStore.getState());
    const live = () => sameSession(sessionIdentity, identityOf(useStore.getState()));

    const reflectUnread = (counts) => {
      window.ipchat?.setUnread?.(totalUnread(counts));
      document.title = pageTitle(totalUnread(counts));
    };

    // Pencere yeniden odaklanınca açık sohbet okundu sayılır.
    const markActiveRead = () => {
      if (!document.hasFocus()) return;
      const state = useStore.getState();
      const active = state.activeConversation;
      if (!active) return;
      const key = state.conversationKey(active);
      api.markRead(active.type, active.id).catch(() => {});
      state.markConversationRead(key);
      reflectUnread(useStore.getState().unread);
    };
    window.addEventListener('focus', markActiveRead);
    document.addEventListener('visibilitychange', markActiveRead);

    const dropToLogin = () => logout('Oturumun sonlandırıldı. Lütfen tekrar giriş yap.');
    socket.on('disconnect', (reason) => {
      if (reason === 'io server disconnect') dropToLogin();
    });
    socket.on('connect_error', (err) => {
      if (err.message === 'Yetkisiz') dropToLogin();
    });
    socket.on('presence:update', ({ userId, online }) => setPresence(userId, online));
    socket.on('message:new', (message) => {
      appendMessage(message);
      // Grup bilgi satiri yalnizca listede gorunur: bildirim, okunmamis, rozet ve baslik degismez.
      if (isSystemMessage(message)) return;
      const state = useStore.getState();
      const myId = state.currentUser?.id;
      if (message.sender_id === myId) return;
      const key = conversationKeyOf(message, myId);
      const activeKey = state.activeConversation ? state.conversationKey(state.activeConversation) : null;
      if (shouldNotify({ message, myId, activeKey, focused: document.hasFocus() })) {
        const now = Date.now();
        if (!shouldCoalesce(lastNotifiedAt.current[key], now)) {
          // Gorunen ad (profil); kisi listesinde yoksa people'dan, o da yoksa 'Ipchat'.
          const senderName = senderLabel(message.sender_id, state.contacts, state.people, 'Ipchat');
          window.ipchat?.notify?.(notificationFor(message, senderName, myId));
          lastNotifiedAt.current[key] = now;
        }
        state.bumpUnread(key);
        reflectUnread(useStore.getState().unread);
      } else {
        api.markRead(message.recipient_type, message.recipient_type === 'group' ? message.recipient_id : message.sender_id).catch(() => {});
        state.markConversationRead(key);
      }
    });
    // Yeniden baglaninca (Wi-Fi kopmasi, sunucu yeniden baslamasi) arada kacirilan grup olaylari
    // (ad degisti, gruba eklendim) ve acik sohbetin mesajlari tazelenir. Ilk baglanti atlanir
    // (asagida zaten yukleniyor). Yanit, istegi baslatan oturum hala aciksa uygulanir.
    let connectedOnce = false;
    socket.on('connect', () => {
      if (!connectedOnce) {
        connectedOnce = true;
        return;
      }
      const startIdentity = identityOf(useStore.getState());
      const stillSame = () => shouldApplyHistory(startIdentity, identityOf(useStore.getState()));
      api
        .listGroups()
        .then((fetched) => {
          if (stillSame()) useStore.getState().mergeGroupList(fetched);
        })
        .catch(() => {});
      api
        .listPeople()
        .then((fetched) => {
          if (stillSame()) useStore.getState().setPeople(fetched);
        })
        .catch(() => {});
      // Arada kacirilan durum degisiklikleri (gece yarisi sifirlamasi dahil) listeden tazelenir.
      api
        .listUsers()
        .then((users) => {
          if (stillSame()) useStore.getState().setContacts(mergeContacts(users, useStore.getState().presence));
        })
        .catch(() => {});
      api
        .me()
        .then((me) => {
          if (stillSame() && me && 'statusKey' in me) useStore.getState().setMyStatus(me);
        })
        .catch(() => {});
      const active = useStore.getState().activeConversation;
      if (active) {
        const key = useStore.getState().conversationKey(active);
        const params = active.type === 'user' ? { withUser: active.id } : { withGroup: active.id };
        api
          .listMessages(params)
          .then((msgs) => {
            if (!stillSame()) return;
            useStore.getState().setMessages(key, msgs);
            markActiveRead();
          })
          .catch(() => {});
      }
    });
    // Profil degisti (ad, unvan, resim) ya da hesap silindi: listeler, grup uyeleri, kendi profilim
    // ve acik sohbet yerinde guncellenir (eski sunucu bu olayi yollamaz; kisi listesi yine de 3 sn'de tazelenir).
    // Kullanici durumu degisti (ya da gece yarisi sifirlandi): yalnizca bu oturum hala aciksa uygulanir.
    socket.on('user:status', (payload) => {
      if (live()) useStore.getState().setUserStatus(payload);
    });
    socket.on('profile:updated', (payload) => useStore.getState().applyProfile(payload));
    // Dosya temizligi (tasarim 2026-12-03): teklifler ve temizlenen mesajlar. Mesaj OLMADIKLARI icin bildirim,
    // okunmamis sayisi, rozet ve sayfa basligi degismez. Yanit/olay, istegi baslatan oturum hala aciksa uygulanir.
    const loadCleanup = () => {
      const startSeq = useStore.getState().cleanupSeq; // istekten sonra gelen cleanup:updated bu yanıtı yener
      socket.emit('cleanup:list', (res) => {
        if (!live() || !res || !Array.isArray(res.proposals)) return;
        useStore.getState().setCleanupProposals(res.proposals, startSeq);
      });
    };
    socket.on('connect', loadCleanup); // ilk baglanti ve her yeniden baglanma (kacirilan teklifler tazelenir)
    if (socket.connected) loadCleanup();
    socket.on('cleanup:updated', (view) => {
      if (live()) useStore.getState().applyCleanupUpdate(view);
    });
    socket.on('cleanup:done', (payload) => {
      if (live() && payload && Array.isArray(payload.messageIds)) useStore.getState().applyCleaned(payload.messageIds, payload.cleanedAt);
    });
    socket.on('group:created', (group) => upsertGroup(group));
    // Ad degisti ya da uye eklendi: kenar cubugu ve acik sohbet basligi hemen guncellenir.
    socket.on('group:removed', (payload) => {
      if (live() && payload && Number.isInteger(payload.groupId)) useStore.getState().removeGroup(payload.groupId);
    });
    socket.on('group:updated', (payload) => {
      const group = groupFromUpdate(payload);
      if (group) upsertGroup(group);
    });

    api
      .listUsers()
      .then((users) => {
        if (live()) setContacts(users);
      })
      .catch(() => {});
    // Kendi durumum (sunucu /api/me yanitinda statusKey varsa; eski sunucuda yok, varsayilan kalir).
    api
      .me()
      .then((me) => {
        if (live() && me && 'statusKey' in me) useStore.getState().setMyStatus(me);
      })
      .catch(() => {});
    api
      .listGroups()
      .then((groups) => {
        if (live()) setGroups(groups);
      })
      .catch(() => {});
    // Kapali/silinmis hesaplar: eski mesajlarin gonderen adi ("Silinmis kullanici") buradan cozulur.
    api
      .listPeople()
      .then((people) => {
        if (live()) setPeople(people);
      })
      .catch(() => {});

    const stopContacts = startPoller(async (isStopped) => {
      const users = await api.listUsers();
      if (isStopped() || !live()) return;
      setContacts(mergeContacts(users, useStore.getState().presence));
      clearPresence();
      const counts = await api.listUnread();
      if (isStopped() || !live()) return;
      useStore.getState().setUnread(counts);
      reflectUnread(counts);
    });

    const stopOpenConversation = window.ipchat?.onOpenConversation?.(({ type, id }) => {
      const { contacts, groups } = useStore.getState();
      const found = type === 'group' ? groups.find((g) => g.id === id) : contacts.find((c) => c.id === id);
      const name = (type === 'group' ? found?.name : displayNameOf(found)) || 'Sohbet';
      useStore.getState().setActiveConversation({ type, id, name });
      useStore.getState().requestComposerFocus(); // imlec yazi kutusuna (kullanici istegi, 2 Aralik)
      setShowAdmin(false); // bildirime tiklamak Hesaplar'i kapatir (tasarim §7.9)
      setShowFolders(false);
    });

    let stopPending = null;
    if (currentUser?.isAdmin) {
      let seen = new Set();
      let first = true;
      stopPending = startPoller(async (isStopped) => {
        const { count, latest } = await api.adminPendingCount();
        if (isStopped() || !live()) return;
        setPendingCount(count);
        const result = trackPending(seen, latest, first);
        seen = result.seen;
        first = false;
        if (result.fresh.length > 0) window.ipchat?.notify?.(notificationText(result.fresh));
        window.ipchat?.setBadge?.(count);
      });
      window.ipchat?.onOpenAdmin?.(() => {
        setShowAdmin(true);
        setShowFolders(false);
      });
    }

    return () => {
      window.removeEventListener('focus', markActiveRead);
      document.removeEventListener('visibilitychange', markActiveRead);
      stopContacts();
      if (typeof stopOpenConversation === 'function') stopOpenConversation();
      if (stopPending) stopPending();
      window.ipchat?.setBadge?.(0);
      window.ipchat?.setUnread?.(0);
      document.title = 'Ipchat';
      disconnectSocket();
    };
  }, []);

  return (
    <div className="chat-app">
      <aside className="sidebar">
        <div className="sidebar-header">
          <button
            type="button"
            className="self-btn"
            aria-label={`Profilim: ${displayNameOf(currentUser)}`}
            title={`Profilim (giriş adın: ${currentUser?.username})`}
            onClick={(e) => setProfileDialog({ trigger: e.currentTarget })}
          >
            <Avatar person={currentUser} size="small" />
            <strong>{displayNameOf(currentUser)}</strong>
          </button>
          <span className="sidebar-actions">
            {currentUser?.isAdmin && (
              <button className="link" title="Hesaplar: kayıt onayı ve yönetim" onClick={() => { setShowAdmin(!showAdmin); setShowFolders(false); }}>
                Hesaplar
                {pendingCount > 0 && <span className="badge">{pendingCount}</span>}
              </button>
            )}
            <StatusMenu />
            <ThemeMenu />
            <button
              type="button"
              className="link help-btn"
              aria-label="Yardım"
              title="Yardım: kullanım bilgileri"
              onClick={(e) => setHelpDialog({ trigger: e.currentTarget })}
            >
              ?
            </button>
            <button className="link" title="Çıkış yap" onClick={() => {
                api.logout();
                logout();
              }}>
              Çıkış
            </button>
          </span>
        </div>
        <button
          type="button"
          className="sidebar-nav"
          title={foldersOn === null ? 'Ortak klasörler: paylaşılan dosyalar' : foldersOn ? 'Klasörler penceresini kapat' : 'Klasörler penceresini aç (ayrı pencerede)'}
          aria-pressed={foldersOn ?? showFolders}
          onClick={async () => {
            if (foldersOn !== null) {
              const r = await window.ipchat.setFoldersOn(!foldersOn);
              if (typeof r === 'boolean') setFoldersOn(r);
              return;
            }
            setShowFolders(!showFolders);
            setShowAdmin(false);
          }}
        >
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false">
            <path d="M2.5 5.5a1.5 1.5 0 0 1 1.5-1.5h3.6l1.7 2H16a1.5 1.5 0 0 1 1.5 1.5v7A1.5 1.5 0 0 1 16 16H4a1.5 1.5 0 0 1-1.5-1.5z" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
          </svg>
          Klasörler
        </button>
        {calendarOn !== null && (
          <button
            type="button"
            className="sidebar-nav sidebar-calendar"
            role="switch"
            aria-checked={calendarOn}
            title={calendarOn ? 'Takvimi kapat (hatırlatıcılar da durur)' : 'Takvimi aç'}
            onClick={async () => {
              const r = await window.ipchat.setCalendarOn(!calendarOn);
              if (typeof r === 'boolean') setCalendarOn(r);
            }}
          >
            <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false">
              <rect x="2.5" y="4" width="15" height="13" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" />
              <path d="M2.5 8h15M6.5 2.5v3M13.5 2.5v3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            <span className="sidebar-calendar-label">Takvim</span>
            <span className="switch" aria-hidden="true" />
          </button>
        )}
        <ContactList onPick={() => { setShowAdmin(false); setShowFolders(false); }} />
        {APP_VERSION_LABEL && (
          <div className="version-tag" title="Bu arayüz sunucudan gelir; sürüm sunucu bilgisayarındaki sürümdür">
            {APP_VERSION_LABEL}
          </div>
        )}
      </aside>
      <main className="main">
        {showAdmin ? (
          <AdminPanel />
        ) : showFolders ? (
          <FoldersPanel dragActive={dragActive} dropHandlerRef={dropHandlerRef} />
        ) : activeConversation ? (
          <ChatWindow dragActive={dragActive} dropHandlerRef={dropHandlerRef} />
        ) : (
          <div className="empty-state">Sohbet başlatmak için soldan birini seç</div>
        )}
        {appNotices.map((n) => (
          <div key={n.id} className="chat-notice chat-notice-info" role="status">
            {n.text}
          </div>
        ))}
      </main>
      {helpDialog && <HelpDialog returnFocusTo={helpDialog.trigger} onClose={() => setHelpDialog(null)} />}
      {profileDialog && currentUser && (
        <ProfileDialog
          mode="self"
          person={{
            id: currentUser.id,
            username: currentUser.username,
            displayName: currentUser.displayName,
            title: currentUser.title,
            avatarUrl: currentUser.avatarUrl,
          }}
          returnFocusTo={profileDialog.trigger}
          onClose={() => setProfileDialog(null)}
        />
      )}
    </div>
  );
}
