import { create } from 'zustand';
import { bumpUnread as bumpCount, clearUnread as clearCount } from '../lib/unread.js';
import { appendUnique, mergeHistory, emptySessionState } from '../lib/messages.js';
import { mergeGroups } from '../lib/group-admin.js';
import { applyProfileUpdate } from '../lib/profile.js';
import { applyUserStatus, normalizeStatus } from '../lib/status.js';
import { upsertProposal, markCleaned, mergeSnapshot, noticeForUpdate } from '../lib/cleanup.js';

const LS_SERVER_URL = 'ipchat.serverUrl';
const LS_DEVICE_TOKEN = 'ipchat.deviceToken';
const LS_USERNAME = 'ipchat.username';

// localStorage'a erisim bile atabilir (gizli pencere, engellenmis site verisi): bellek durumu yine calisir
const lsGet = (key) => {
  try {
    return localStorage.getItem(key) || '';
  } catch {
    return '';
  }
};
const lsSet = (key, value) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* kalici olmaz, oturum suresince bellekte kalir */
  }
};
const lsRemove = (key) => {
  try {
    localStorage.removeItem(key);
  } catch {
    /* yok say */
  }
};

export const useStore = create((set, get) => ({
  serverUrl: lsGet(LS_SERVER_URL),
  deviceToken: lsGet(LS_DEVICE_TOKEN),
  rememberedUsername: lsGet(LS_USERNAME),

  token: '',
  notice: '',
  pendingCount: 0,
  currentUser: null, // { id, username, isAdmin, displayName, title, avatarUrl }
  myStatus: null, // kendi durumum { key, text }; null = varsayilan (Cevrimici)
  uploadInFlight: null, // { id, token, userId }: sohbet penceresi kapansa da suren dosya yuklemesi

  contacts: [], // [{id, username, online}]
  groups: [], // [{id, name, members}]
  people: [], // [{id, username, displayName, title, avatarUrl, deleted}]: kapali/silinmis gondericiler
  presence: {}, // { [userId]: boolean }
  cleanupProposals: [], // acik dosya temizligi teklifleri (sunucu cleanup:list / cleanup:updated)

  activeConversation: null, // { type: 'user'|'group', id, name }
  messages: {}, // { 'user:5': [...], 'group:2': [...] }
  unread: {}, // { 'user:5': 2, 'group:1': 5 }
  // Kisiye/gruba tiklaninca yazi kutusuna odak istegi (sayac). ChatWindow istek ile islenen
  // degeri karsilastirir: istek yalnizca bir kez ve yalnizca kullanici eylemiyle islenir.
  composerFocusRequest: 0,
  composerFocusHandled: 0,

  setServerUrl: (url) => {
    lsSet(LS_SERVER_URL, url);
    set({ serverUrl: url });
  },

  setSession: ({ userId, username, isAdmin, token, displayName, title, avatarUrl }) => {
    // Yeni oturum bos baslar: onceki oturumdan gec gelen gecmis/grup yaniti burada kalmasin.
    set({
      ...emptySessionState(),
      currentUser: {
        id: userId,
        username,
        isAdmin: Boolean(isAdmin),
        displayName: displayName ?? null,
        title: title ?? null,
        avatarUrl: avatarUrl ?? null,
      },
      token,
    });
  },

  setAuthPending: ({ token }) => {
    set({ token });
  },

  setDeviceToken: (deviceToken, username) => {
    lsSet(LS_DEVICE_TOKEN, deviceToken);
    lsSet(LS_USERNAME, username);
    set({ deviceToken, rememberedUsername: username });
  },

  clearDevice: () => {
    lsRemove(LS_DEVICE_TOKEN);
    lsRemove(LS_USERNAME);
    set({ deviceToken: '', rememberedUsername: '' });
  },

  setUploadInFlight: (uploadInFlight) => set({ uploadInFlight }),

  logout: (notice) => set({ ...emptySessionState(), notice: typeof notice === 'string' ? notice : '', token: '', currentUser: null }),

  setContacts: (contacts) => set({ contacts }),
  setPendingCount: (pendingCount) => set({ pendingCount }),
  clearPresence: () => set({ presence: {} }),
  setGroups: (groups) => set({ groups }),
  setPeople: (people) => set({ people: Array.isArray(people) ? people : [] }),

  // 'profile:updated' olayi ya da kendi profil yanitim: kisi listesi, grup uyeleri, people, kendi
  // profilim ve acik sohbet basligi yerinde guncellenir (saf mantik: lib/profile.js).
  applyProfile: (payload) => set((state) => applyProfileUpdate(state, payload)),

  // Dosya temizligi: teklif listesi (cleanup:list), tek teklif guncellemesi (cleanup:updated; kapanan listeden cikar)
  // ve temizlenen mesajlarin isaretlenmesi (cleanup:done). Bildirim/okunmamis/rozet ile ilgisi yoktur.
  // startSeq: cleanup:list istegi gonderilirken cleanupSeq degeri; ondan sonra gelen guncellemeler listeyi yener.
  setCleanupProposals: (list, startSeq = Number.POSITIVE_INFINITY) =>
    set((state) => ({ cleanupProposals: mergeSnapshot(state.cleanupProposals, list, state.cleanupLast, startSeq) })),
  applyCleanupUpdate: (view) =>
    set((state) => {
      const seq = state.cleanupSeq + 1;
      const id = view && Number.isInteger(view.id) ? view.id : null;
      return {
        cleanupProposals: upsertProposal(state.cleanupProposals, view),
        cleanupSeq: seq,
        cleanupLast: id === null ? state.cleanupLast : { ...state.cleanupLast, [id]: seq },
        cleanupNotice: noticeForUpdate(view) || state.cleanupNotice,
      };
    }),
  clearCleanupNotice: () => set({ cleanupNotice: null }),
  applyCleaned: (ids, at) =>
    set((state) => {
      const messages = markCleaned(state.messages, ids, at);
      return messages === state.messages ? {} : { messages };
    }),

  // 'user:status' olayi / kendi PUT yanitim: kisi satiri ve (kendimse) myStatus guncellenir.
  setUserStatus: (payload) =>
    set((state) => {
      const contacts = applyUserStatus(state.contacts, payload);
      const mine = payload && payload.userId === state.currentUser?.id;
      return { ...(contacts !== state.contacts ? { contacts } : {}), ...(mine ? { myStatus: normalizeStatus(payload) } : {}) };
    }),
  setMyStatus: (payload) => set({ myStatus: normalizeStatus(payload) }),

  setPresence: (userId, online) =>
    set((state) => ({
      presence: { ...state.presence, [userId]: online },
      contacts: state.contacts.map((c) => (c.id === userId ? { ...c, online } : c)),
    })),

  setUnread: (unread) => set({ unread }),
  markConversationRead: (key) => set((s) => ({ unread: clearCount(s.unread, key) })),
  bumpUnread: (key) => set((s) => ({ unread: bumpCount(s.unread, key) })),

  setActiveConversation: (conversation) => set({ activeConversation: conversation }),
  requestComposerFocus: () => set((s) => ({ composerFocusRequest: s.composerFocusRequest + 1 })),
  markComposerFocusHandled: (value) => set({ composerFocusHandled: value }),

  conversationKey: (conversation) => `${conversation.type}:${conversation.id}`,

  // Gecmis yuklenirken soketten gelen (daha yeni) mesajlar kaybolmaz ve tekrarlanmaz.
  setMessages: (key, msgs) =>
    set((state) => ({ messages: { ...state.messages, [key]: mergeHistory(msgs, state.messages[key]) } })),

  appendMessage: (message) =>
    set((state) => {
      const key =
        message.recipient_type === 'user'
          ? `user:${message.sender_id === get().currentUser?.id ? message.recipient_id : message.sender_id}`
          : `group:${message.recipient_id}`;
      const existing = state.messages[key] || [];
      const next = appendUnique(existing, message);
      if (next === existing) return {}; // ayni satir (gecmis + canli olay) iki kez gorunmez
      return { messages: { ...state.messages, [key]: next } };
    }),

  // Yeniden baglaninca gelen grup listesi: gelenler guncellenir/eklenir, digerleri kalir; acik
  // sohbet bu gruplardan biriyse basliktaki ad da guncellenir.
  mergeGroupList: (fetched) =>
    set((state) => {
      const groups = mergeGroups(state.groups, fetched);
      const active = state.activeConversation;
      const g = active && active.type === 'group' ? groups.find((x) => x.id === active.id) : null;
      return g && g.name !== active.name ? { groups, activeConversation: { ...active, name: g.name } } : { groups };
    }),

  // Gruptan cikarildin ya da grup silindi (group:removed): listeden duser, acik sohbet bu grupsa kapanir.
  removeGroup: (groupId) =>
    set((state) => {
      const active = state.activeConversation;
      const closes = active && active.type === 'group' && active.id === groupId;
      return { groups: state.groups.filter((g) => g.id !== groupId), ...(closes ? { activeConversation: null } : {}) };
    }),

  // Grup eklenir ya da guncellenir (group:created, group:updated, ayarlar penceresi yaniti; ayni
  // durum iki kez gelse de sonuc ayni). Acik sohbet bu grupsa basliktaki ad da guncellenir.
  upsertGroup: (group) =>
    set((state) => {
      if (!group || !Number.isInteger(group.id)) return {};
      const idx = state.groups.findIndex((g) => g.id === group.id);
      const groups = [...state.groups];
      if (idx === -1) groups.push(group);
      else groups[idx] = { ...groups[idx], ...group };
      const active = state.activeConversation;
      const rename =
        active && active.type === 'group' && active.id === group.id && typeof group.name === 'string' && active.name !== group.name;
      return rename ? { groups, activeConversation: { ...active, name: group.name } } : { groups };
    }),
}));
