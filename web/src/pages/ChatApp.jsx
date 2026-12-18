import { useEffect, useRef, useState } from 'react';
import { useStore } from '../state/store.js';
import { api } from '../lib/api.js';
import { connectSocket, disconnectSocket } from '../lib/socket.js';
import ContactList from '../components/ContactList.jsx';
import ChatWindow from '../components/ChatWindow.jsx';
import AdminPanel from '../components/AdminPanel.jsx';
import FoldersPanel from '../components/FoldersPanel.jsx';
import ThemeMenu from '../components/ThemeMenu.jsx';
import DesignMenu from '../components/DesignMenu.jsx';
import ContextRail from '../components/ContextRail.jsx';
import { useDesign } from '../components/useDesign.js';
import { mainView, serverLabel, unreadBadgeText } from '../lib/design.js';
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
    unread,
  } = useStore();
  const design = useDesign();

  const [showAdmin, setShowAdmin] = useState(false);
  const [helpDialog, setHelpDialog] = useState(null); // {trigger}
  const [calendarOn, setCalendarOn] = useState(null); // null: masaüstü köprüsü yok (tarayıcı)
  const [foldersOn, setFoldersOn] = useState(null); // masaüstü Klasörler penceresi açık mı; null: köprü yok (eski uygulama)
  const [showFolders, setShowFolders] = useState(false); // ortak klasor gezgini; Hesaplar ile birlikte acilmaz
  const [profileDialog, setProfileDialog] = useState(null); // { trigger }: Profilim penceresi
  const [dragActive, setDragActive] = useState(false);
  const [appNotices, setAppNotices] = useState([]); // sohbet penceresi yokken bilgi satiri
  const [drawerOpen, setDrawerOpen] = useState(false); // dar pencerede kayan sohbet listesi
  const [rosterQuery, setRosterQuery] = useState(''); // kisi/grup aramasi (Ferah'ta ust cubukta)
  const [connected, setConnected] = useState(true); // durum seridi ve sag panel icin soket durumu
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
    setConnected(Boolean(socket.connected));
    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));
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

  const view = mainView({ showAdmin, showFolders });
  const unreadAll = totalUnread(unread);
  const unreadText = unreadBadgeText(unreadAll);
  const isAdmin = Boolean(currentUser?.isAdmin);
  const foldersPressed = foldersOn ?? showFolders;
  const closeDrawer = () => setDrawerOpen(false);

  const showChat = () => {
    setShowAdmin(false);
    setShowFolders(false);
  };
  const toggleAdmin = () => {
    setShowAdmin(!showAdmin);
    setShowFolders(false);
    closeDrawer();
  };
  const toggleFolders = async () => {
    if (foldersOn !== null) {
      const r = await window.ipchat.setFoldersOn(!foldersOn);
      if (typeof r === 'boolean') setFoldersOn(r);
      return;
    }
    setShowFolders(!showFolders);
    setShowAdmin(false);
    closeDrawer();
  };
  const toggleCalendar = async () => {
    const r = await window.ipchat.setCalendarOn(!calendarOn);
    if (typeof r === 'boolean') setCalendarOn(r);
  };
  const doLogout = () => {
    api.logout();
    logout();
  };
  const openProfile = (e) => setProfileDialog({ trigger: e.currentTarget });
  const openHelp = (e) => setHelpDialog({ trigger: e.currentTarget });

  const foldersTitle =
    foldersOn === null ? 'Ortak klasörler: paylaşılan dosyalar' : foldersOn ? 'Klasörler penceresini kapat' : 'Klasörler penceresini aç (ayrı pencerede)';
  const calendarTitle = calendarOn ? 'Takvimi kapat (hatırlatıcılar da durur)' : 'Takvimi aç';

  const accountsButton = (extraClass = '') =>
    isAdmin && (
      <button
        type="button"
        className={`tool-btn accounts-btn ${extraClass}`.trim()}
        title="Hesaplar: kayıt onayı ve sunucu yönetimi"
        aria-pressed={view === 'admin'}
        onClick={toggleAdmin}
      >
        <IconAdmin />
        <span className="tool-label">Hesaplar</span>
        {pendingCount > 0 && (
          <span className="badge" aria-label={`${pendingCount} bekleyen hesap`}>
            {pendingCount}
          </span>
        )}
      </button>
    );

  const helpButton = (
    <button type="button" className="tool-btn help-btn" aria-label="Yardım" title="Yardım: kullanım bilgileri" onClick={openHelp}>
      <IconHelp />
    </button>
  );
  const logoutButton = (
    <button type="button" className="tool-btn logout-btn" aria-label="Çıkış yap" title="Çıkış yap" onClick={doLogout}>
      <IconLogout />
      <span className="tool-label">Çıkış</span>
    </button>
  );
  const selfButton = (
    <button
      type="button"
      className="self-btn"
      aria-label={`Profilim: ${displayNameOf(currentUser)}`}
      title={`Profilim (giriş adın: ${currentUser?.username})`}
      onClick={openProfile}
    >
      <Avatar person={currentUser} size="small" />
      <strong>{displayNameOf(currentUser)}</strong>
    </button>
  );

  // Klasorler ve Takvim: Derin Turkuaz'da kutucuk, digerlerinde satir/hap dugmesi (ayni islev).
  const foldersButton = (cls) => (
    <button type="button" className={cls} title={foldersTitle} aria-pressed={foldersPressed} onClick={toggleFolders}>
      <IconFolder />
      <span className="nav-label">Klasörler</span>
      {design === 'turkuaz' && <span className="nav-sub">{foldersOn !== null ? 'Ayrı pencere' : 'Ortak dosyalar'}</span>}
    </button>
  );
  const calendarButton = (cls) =>
    calendarOn !== null && (
      <button type="button" className={`${cls} sidebar-calendar`} role="switch" aria-checked={calendarOn} title={calendarTitle} onClick={toggleCalendar}>
        <IconCalendar />
        <span className="nav-label sidebar-calendar-label">Takvim</span>
        {design === 'turkuaz' && <span className="nav-sub">{calendarOn ? 'Açık' : 'Kapalı'}</span>}
        <span className="switch" aria-hidden="true" />
      </button>
    );

  const contactList = (
    <ContactList
      view={view}
      showFilters={design === 'ferah'}
      query={rosterQuery}
      onQueryChange={setRosterQuery}
      searchHidden={false}
      onPick={() => {
        showChat();
        closeDrawer();
      }}
    />
  );

  return (
    <div
      className={`chat-app design-${design}${drawerOpen ? ' drawer-open' : ''}`}
      data-view={view}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && drawerOpen) {
          e.stopPropagation();
          closeDrawer();
        }
      }}
    >
      {design === 'ferah' && (
        <header className="app-topbar">
          <span className="topbar-brand">
            <span className="topbar-logo" aria-hidden="true">
              <IconChat />
            </span>
            <span className="topbar-brand-text">
              <strong>Ipchat</strong>
              <span className="topbar-sub">{connected ? 'Yerel ağ sohbeti' : 'Bağlantı bekleniyor…'}</span>
            </span>
          </span>
          <label className="topbar-search">
            <IconSearch />
            <input
              type="search"
              aria-label="Kişi veya grup ara"
              placeholder="Kişi veya grup ara…"
              value={rosterQuery}
              onChange={(e) => setRosterQuery(e.target.value)}
            />
          </label>
          <span className="topbar-tools">
            {foldersButton('pill-btn')}
            {calendarButton('pill-btn')}
            {accountsButton('pill-btn')}
            <StatusMenu />
            <ThemeMenu />
            <DesignMenu />
            {helpButton}
            {logoutButton}
            {selfButton}
          </span>
        </header>
      )}
      <div className="app-body">
        {design === 'kompakt' && (
          <nav className="app-dock" aria-label="Hızlı erişim">
            <button
              type="button"
              className="dock-btn"
              title="Sohbetler"
              aria-label={unreadText ? `Sohbetler (${unreadText} okunmamış)` : 'Sohbetler'}
              aria-pressed={view === 'chat'}
              onClick={() => {
                showChat();
                if (window.matchMedia?.('(max-width: 680px)').matches) setDrawerOpen((v) => !v);
              }}
            >
              <IconChat />
              {unreadText && <span className="dock-badge">{unreadText}</span>}
            </button>
            <button type="button" className="dock-btn" title={foldersTitle} aria-label="Klasörler" aria-pressed={foldersPressed} onClick={toggleFolders}>
              <IconFolder />
            </button>
            {calendarOn !== null && (
              <button type="button" className="dock-btn" role="switch" aria-checked={calendarOn} aria-label="Takvim" title={calendarTitle} onClick={toggleCalendar}>
                <IconCalendar />
                <span className={`dock-dot ${calendarOn ? 'on' : 'off'}`} aria-hidden="true" />
              </button>
            )}
            {isAdmin && (
              <button
                type="button"
                className="dock-btn"
                title="Hesaplar: kayıt onayı ve sunucu yönetimi"
                aria-label={pendingCount > 0 ? `Hesaplar (${pendingCount} bekleyen)` : 'Hesaplar'}
                aria-pressed={view === 'admin'}
                onClick={toggleAdmin}
              >
                <IconAdmin />
                {pendingCount > 0 && <span className="dock-badge">{pendingCount}</span>}
              </button>
            )}
            <span className="dock-spacer" />
            <StatusMenu />
            <ThemeMenu />
            <DesignMenu />
            {helpButton}
            {logoutButton}
            <button type="button" className="dock-btn dock-self" aria-label={`Profilim: ${displayNameOf(currentUser)}`} title={`Profilim (giriş adın: ${currentUser?.username})`} onClick={openProfile}>
              <Avatar person={currentUser} size="small" />
            </button>
          </nav>
        )}
        <div className="drawer-backdrop" aria-hidden="true" onClick={closeDrawer} />
        <aside className="sidebar" id="app-sidebar" aria-label="Sohbet listesi">
          {design === 'turkuaz' && (
            <>
              <div className="sidebar-header">
                {selfButton}
                <span className="sidebar-actions">
                  <StatusMenu />
                </span>
              </div>
              <div className="sidebar-tools">
                {accountsButton()}
                <span className="tools-spacer" />
                <ThemeMenu />
                <DesignMenu />
                {helpButton}
                {logoutButton}
              </div>
              <div className="sidebar-tiles">
                {foldersButton('sidebar-nav nav-tile')}
                {calendarButton('sidebar-nav nav-tile')}
              </div>
            </>
          )}
          {design === 'kompakt' && (
            <div className="sidebar-quick">
              {foldersButton('sidebar-nav quick-btn')}
              {calendarButton('sidebar-nav quick-btn')}
            </div>
          )}
          {contactList}
          {design !== 'kompakt' && APP_VERSION_LABEL && (
            <div className="version-tag" title="Bu arayüz sunucudan gelir; sürüm sunucu bilgisayarındaki sürümdür">
              {APP_VERSION_LABEL}
            </div>
          )}
        </aside>
        <main className="main">
          <button
            type="button"
            className="drawer-toggle"
            aria-controls="app-sidebar"
            aria-expanded={drawerOpen}
            aria-label={unreadText ? `Sohbet listesi (${unreadText} okunmamış)` : 'Sohbet listesi'}
            title="Sohbet listesi"
            onClick={() => setDrawerOpen((v) => !v)}
          >
            <IconMenu />
            {unreadText && <span className="dock-badge">{unreadText}</span>}
          </button>
          {showAdmin ? (
            <AdminPanel />
          ) : showFolders ? (
            <FoldersPanel dragActive={dragActive} dropHandlerRef={dropHandlerRef} />
          ) : activeConversation ? (
            <ChatWindow dragActive={dragActive} dropHandlerRef={dropHandlerRef} />
          ) : (
            <div className="empty-state">
              <IconChat />
              <p>Sohbet başlatmak için listeden birini seç</p>
            </div>
          )}
          {appNotices.map((n) => (
            <div key={n.id} className="chat-notice chat-notice-info" role="status">
              {n.text}
            </div>
          ))}
        </main>
        {design === 'turkuaz' && view === 'chat' && activeConversation && (
          <ContextRail calendarOn={calendarOn} onToggleCalendar={toggleCalendar} connected={connected} />
        )}
      </div>
      {design === 'kompakt' && (
        <footer className="app-statusbar" aria-label="Durum şeridi">
          <span className="sb-item">
            <span className={`conn-dot ${connected ? 'on' : 'off'}`} aria-hidden="true" />
            {connected ? 'Bağlı' : 'Bağlantı bekleniyor'}
            {serverLabel(serverUrl) && ` · ${serverLabel(serverUrl)}`}
          </span>
          <span className="sb-item">Okunmamış: {unreadAll}</span>
          {calendarOn !== null && <span className="sb-item">Takvim: {calendarOn ? 'Açık' : 'Kapalı'}</span>}
          {isAdmin && <span className="sb-item">Bekleyen hesap: {pendingCount}</span>}
          <span className="sb-spacer" />
          {APP_VERSION_LABEL && (
            <span className="sb-item" title="Bu arayüz sunucudan gelir; sürüm sunucu bilgisayarındaki sürümdür">
              {APP_VERSION_LABEL}
            </span>
          )}
        </footer>
      )}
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

// Satir ici simgeler (dis kaynak yok); renk currentColor'dan.
const svgProps = { viewBox: '0 0 20 20', width: 18, height: 18, 'aria-hidden': 'true', focusable: 'false' };
const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' };

function IconFolder() {
  return (
    <svg {...svgProps}>
      <path d="M2.5 5.5a1.5 1.5 0 0 1 1.5-1.5h3.6l1.7 2H16a1.5 1.5 0 0 1 1.5 1.5v7A1.5 1.5 0 0 1 16 16H4a1.5 1.5 0 0 1-1.5-1.5z" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}
function IconCalendar() {
  return (
    <svg {...svgProps}>
      <rect x="2.5" y="4" width="15" height="13" rx="2" {...stroke} />
      <path d="M2.5 8h15M6.5 2.5v3M13.5 2.5v3" {...stroke} />
    </svg>
  );
}
function IconAdmin() {
  return (
    <svg {...svgProps}>
      <path d="M10 2.5 16 5v4.5c0 3.6-2.5 6.6-6 8-3.5-1.4-6-4.4-6-8V5z" {...stroke} />
      <path d="m7.4 10 1.8 1.8 3.5-3.6" {...stroke} />
    </svg>
  );
}
function IconChat() {
  return (
    <svg {...svgProps}>
      <path d="M17 12.5a1.5 1.5 0 0 1-1.5 1.5H7l-3.5 3V4.5A1.5 1.5 0 0 1 5 3h10.5A1.5 1.5 0 0 1 17 4.5z" {...stroke} />
      <path d="M7 7.5h6M7 10.5h4" {...stroke} />
    </svg>
  );
}
function IconSearch() {
  return (
    <svg {...svgProps} width={16} height={16}>
      <circle cx="8.5" cy="8.5" r="5.2" {...stroke} />
      <path d="M12.4 12.4 17 17" {...stroke} />
    </svg>
  );
}
function IconHelp() {
  return (
    <svg {...svgProps}>
      <circle cx="10" cy="10" r="7.25" {...stroke} />
      <path d="M7.9 7.6a2.2 2.2 0 0 1 4.2.9c0 1.5-2.1 1.9-2.1 3.1M10 14.4v.1" {...stroke} />
    </svg>
  );
}
function IconLogout() {
  return (
    <svg {...svgProps}>
      <path d="M8 3.5H5A1.5 1.5 0 0 0 3.5 5v10A1.5 1.5 0 0 0 5 16.5h3M12.5 13.5 16 10l-3.5-3.5M16 10H8" {...stroke} />
    </svg>
  );
}
function IconMenu() {
  return (
    <svg {...svgProps}>
      <path d="M3.5 5.5h13M3.5 10h13M3.5 14.5h13" {...stroke} />
    </svg>
  );
}
