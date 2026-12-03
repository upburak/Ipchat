import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DELETED_NAME,
  PROFILE_TEXT_MAX,
  displayNameOf,
  titleOf,
  isAvatarUrl,
  avatarOf,
  cleanProfileText,
  validateProfile,
  avatarCrop,
  AVATAR_SIZE,
  checkAvatarFile,
  findPerson,
  senderLabel,
  applyProfileUpdate,
  matchesPerson,
  deleteConfirmText,
  flattenAlpha,
} from '../src/lib/profile.js';

const URL_OK = `/uploads/avatars/${'a'.repeat(32)}.jpg`;

test('displayNameOf: displayName, yoksa username; silinmis kisi sabit ad', () => {
  assert.equal(displayNameOf({ username: 'ali', displayName: 'Ali Veli' }), 'Ali Veli');
  assert.equal(displayNameOf({ username: 'ali', displayName: null }), 'ali');
  assert.equal(displayNameOf({ username: 'ali', displayName: '   ' }), 'ali');
  assert.equal(displayNameOf({ username: 'ali' }), 'ali');
  assert.equal(displayNameOf({ id: 3, deleted: true, username: null, displayName: null }), DELETED_NAME);
  assert.equal(DELETED_NAME, 'Silinmiş kullanıcı');
  assert.equal(displayNameOf(null), '');
  assert.equal(displayNameOf(undefined), '');
  assert.equal(displayNameOf({ username: 5, displayName: {} }), '');
});

test('titleOf: bos ya da turu bozuk unvan bos doner', () => {
  assert.equal(titleOf({ title: 'Müdür' }), 'Müdür');
  assert.equal(titleOf({ title: '  ' }), '');
  assert.equal(titleOf({ title: null }), '');
  assert.equal(titleOf({ deleted: true, title: 'x' }), '');
  assert.equal(titleOf(null), '');
});

test('isAvatarUrl: yalnizca sunucunun avatar adresi', () => {
  assert.equal(isAvatarUrl(URL_OK), true);
  assert.equal(isAvatarUrl(`/uploads/avatars/${'0f'.repeat(16)}.png`), true);
  assert.equal(isAvatarUrl(`/uploads/avatars/${'0f'.repeat(16)}.webp`), true);
  for (const bad of [
    '', null, undefined, 5,
    `https://evil.example/uploads/avatars/${'a'.repeat(32)}.jpg`,
    `//evil.example/uploads/avatars/${'a'.repeat(32)}.jpg`,
    `/uploads/${'a'.repeat(32)}.jpg`,
    `/uploads/avatars/${'a'.repeat(31)}.jpg`,
    `/uploads/avatars/${'A'.repeat(32)}.jpg`,
    `/uploads/avatars/${'a'.repeat(32)}.gif`,
    `/uploads/avatars/../${'a'.repeat(32)}.jpg`,
    `/uploads/avatars/${'a'.repeat(32)}.jpg?x=1`,
    'javascript:alert(1)',
  ]) {
    assert.equal(isAvatarUrl(bad), false, String(bad));
  }
});

test('avatarOf: resim varsa url, yoksa harf ve renk; silinmiste ? ve soluk', () => {
  const withImg = avatarOf({ username: 'ali', displayName: 'Veli', avatarUrl: URL_OK });
  assert.equal(withImg.url, URL_OK);
  assert.equal(withImg.letter, 'V');
  assert.equal(withImg.deleted, false);

  const letter = avatarOf({ username: 'ali', displayName: null, avatarUrl: null });
  assert.equal(letter.url, '');
  assert.equal(letter.letter, 'A');
  assert.ok(letter.color.startsWith('#'));

  // gecersiz adres resim sayilmaz
  assert.equal(avatarOf({ username: 'ali', avatarUrl: 'https://evil.example/x.jpg' }).url, '');

  const gone = avatarOf({ id: 4, deleted: true, username: null });
  assert.equal(gone.letter, '?');
  assert.equal(gone.url, '');
  assert.equal(gone.deleted, true);
  assert.equal(gone.color, '');

  // renk giris adina degil gosterilen ada baglidir ama kararlidir
  assert.equal(avatarOf({ username: 'ali' }).color, avatarOf({ username: 'ali' }).color);
  assert.equal(avatarOf(null).letter, '?');
});

test('cleanProfileText: gorunmez karakterleri atar, kirpar', () => {
  assert.equal(cleanProfileText('  Ali​ Veli ‮ '), 'Ali Veli');
  assert.equal(cleanProfileText('a\nb'), 'ab');
  assert.equal(cleanProfileText(null), '');
  assert.equal(cleanProfileText(5), '');
});

test('validateProfile: 40 kod noktasi siniri, bos ad serbest (giris adina doner)', () => {
  assert.deepEqual(validateProfile({ displayName: ' Ali ', title: ' Müdür ' }), {
    ok: true,
    displayName: 'Ali',
    title: 'Müdür',
  });
  assert.deepEqual(validateProfile({ displayName: '', title: '' }), { ok: true, displayName: '', title: '' });
  assert.equal(PROFILE_TEXT_MAX, 40);
  assert.equal(validateProfile({ displayName: 'a'.repeat(40), title: '' }).ok, true);
  const long = validateProfile({ displayName: 'a'.repeat(41), title: '' });
  assert.equal(long.ok, false);
  assert.match(long.error, /40/);
  assert.match(long.error, /Görünen ad/);
  const longTitle = validateProfile({ displayName: '', title: 'b'.repeat(41) });
  assert.equal(longTitle.ok, false);
  assert.match(longTitle.error, /Ünvan/);
  // emoji tek kod noktasi sayilir (UTF-16 degil)
  assert.equal(validateProfile({ displayName: '😀'.repeat(40), title: '' }).ok, true);
  assert.equal(validateProfile({ displayName: '😀'.repeat(41), title: '' }).ok, false);
  // bozuk girdi sessizce bos
  assert.deepEqual(validateProfile({}), { ok: true, displayName: '', title: '' });
  assert.deepEqual(validateProfile(null), { ok: true, displayName: '', title: '' });
});

test('avatarCrop: merkez kare kirpma, 256x256 hedef', () => {
  assert.equal(AVATAR_SIZE, 256);
  assert.deepEqual(avatarCrop(1000, 500), { sx: 250, sy: 0, side: 500, size: 256 });
  assert.deepEqual(avatarCrop(500, 1000), { sx: 0, sy: 250, side: 500, size: 256 });
  assert.deepEqual(avatarCrop(300, 300), { sx: 0, sy: 0, side: 300, size: 256 });
  assert.deepEqual(avatarCrop(1001, 500), { sx: 250, sy: 0, side: 500, size: 256 }); // tek fark asagi yuvarlanir
  assert.deepEqual(avatarCrop(100, 40), { sx: 30, sy: 0, side: 40, size: 256 });
  assert.equal(avatarCrop(0, 10), null);
  assert.equal(avatarCrop(10, -1), null);
  assert.equal(avatarCrop(NaN, 10), null);
  assert.equal(avatarCrop('a', 10), null);
});

test('checkAvatarFile: tur ve kaynak boyut denetimi', () => {
  assert.equal(checkAvatarFile({ type: 'image/jpeg', size: 1000, name: 'a.jpg' }).ok, true);
  assert.equal(checkAvatarFile({ type: 'image/png', size: 1000, name: 'a.png' }).ok, true);
  assert.equal(checkAvatarFile({ type: 'image/webp', size: 1000, name: 'a.webp' }).ok, true);
  const gif = checkAvatarFile({ type: 'image/gif', size: 1000, name: 'a.gif' });
  assert.equal(gif.ok, false);
  assert.match(gif.error, /JPEG|PNG|WebP/);
  assert.equal(checkAvatarFile({ type: 'application/pdf', size: 1, name: 'a.pdf' }).ok, false);
  const big = checkAvatarFile({ type: 'image/jpeg', size: 40 * 1024 * 1024, name: 'a.jpg' });
  assert.equal(big.ok, false);
  assert.equal(checkAvatarFile({ type: 'image/jpeg', size: 0, name: 'a.jpg' }).ok, false);
  assert.equal(checkAvatarFile(null).ok, false);
});

const contacts = [
  { id: 2, username: 'ali', displayName: 'Ali Veli', title: 'Müdür', avatarUrl: null },
  { id: 3, username: 'zeynep', displayName: null, title: null, avatarUrl: null },
];
const people = [
  { id: 4, username: 'kapali', displayName: null, title: null, avatarUrl: null, deleted: false },
  { id: 5, username: null, displayName: null, title: null, avatarUrl: null, deleted: true },
];

test('findPerson / senderLabel: kisi listesi once, sonra people; silinmis ve bilinmeyen', () => {
  assert.equal(findPerson(2, contacts, people).username, 'ali');
  assert.equal(findPerson(4, contacts, people).username, 'kapali');
  assert.equal(findPerson(99, contacts, people), null);
  assert.equal(senderLabel(2, contacts, people), 'Ali Veli');
  assert.equal(senderLabel(3, contacts, people), 'zeynep');
  assert.equal(senderLabel(4, contacts, people), 'kapali');
  assert.equal(senderLabel(5, contacts, people), DELETED_NAME);
  assert.equal(senderLabel(99, contacts, people), '');
  assert.equal(senderLabel(99, contacts, people, 'Üye'), 'Üye');
  assert.equal(senderLabel(2, null, null), '');
});

test('matchesPerson: gorunen ada, giris adina ve unvana gore (Turkce)', () => {
  const p = { username: 'ali', displayName: 'Ayşe Hanım', title: 'Müdür' };
  assert.equal(matchesPerson(p, 'ayş'), true);
  assert.equal(matchesPerson(p, 'ALİ'), true);
  assert.equal(matchesPerson(p, 'müd'), true);
  assert.equal(matchesPerson(p, 'xyz'), false);
  assert.equal(matchesPerson(p, ''), true);
});

test('applyProfileUpdate: kisi listesi, grup uyeleri, kendi profil, people, acik sohbet', () => {
  const state = {
    contacts: contacts.map((c) => ({ ...c })),
    groups: [{ id: 1, name: 'G', members: [{ id: 2, username: 'ali', displayName: null }, { id: 7, username: 'x' }] }],
    people: people.map((p) => ({ ...p })),
    currentUser: { id: 7, username: 'x', isAdmin: false, displayName: null, title: null, avatarUrl: null },
    activeConversation: { type: 'user', id: 2, name: 'ali' },
  };
  const p = { id: 2, displayName: 'Ali Bey', title: 'Şef', avatarUrl: URL_OK };
  const out = applyProfileUpdate(state, p);
  assert.equal(out.contacts.find((c) => c.id === 2).displayName, 'Ali Bey');
  assert.equal(out.contacts.find((c) => c.id === 2).username, 'ali'); // giris adi korunur
  assert.equal(out.contacts.find((c) => c.id === 2).avatarUrl, URL_OK);
  assert.equal(out.contacts.find((c) => c.id === 3).displayName, null); // digerleri ayni
  assert.equal(out.groups[0].members[0].displayName, 'Ali Bey');
  assert.equal(out.groups[0].members[1].displayName, undefined);
  assert.equal(out.activeConversation.name, 'Ali Bey');
  assert.equal(out.currentUser, state.currentUser); // baskasi: kendi profilim degismez
  // girdi degismez
  assert.equal(state.contacts[0].displayName, 'Ali Veli');

  // kendi profilim
  const own = applyProfileUpdate(state, { id: 7, displayName: 'Ben', title: null, avatarUrl: null });
  assert.equal(own.currentUser.displayName, 'Ben');
  assert.equal(own.currentUser.username, 'x');
  assert.equal(own.currentUser.isAdmin, false);

  // people'da olan guncellenir, olmayan eklenmez
  const pp = applyProfileUpdate(state, { id: 4, displayName: 'Kapalı Kişi', title: null, avatarUrl: null });
  assert.equal(pp.people.find((x) => x.id === 4).displayName, 'Kapalı Kişi');
  assert.equal(applyProfileUpdate(state, { id: 3, displayName: 'Z', title: null, avatarUrl: null }).people.length, 2);
});

test('applyProfileUpdate: silme kisiyi listeden ve uyelerden kaldirir, people silinmis olur, sohbet kapanir', () => {
  const state = {
    contacts: contacts.map((c) => ({ ...c })),
    groups: [{ id: 1, name: 'G', members: [{ id: 2, username: 'ali' }, { id: 7, username: 'x' }] }],
    people: [],
    currentUser: { id: 7, username: 'x' },
    activeConversation: { type: 'user', id: 2, name: 'Ali Veli' },
  };
  const out = applyProfileUpdate(state, { id: 2, displayName: null, title: null, avatarUrl: null, deleted: true });
  assert.deepEqual(out.contacts.map((c) => c.id), [3]);
  assert.deepEqual(out.groups[0].members.map((m) => m.id), [7]);
  assert.deepEqual(out.people, [{ id: 2, username: null, displayName: null, title: null, avatarUrl: null, deleted: true }]);
  assert.equal(out.activeConversation, null);
  assert.equal(senderLabel(2, out.contacts, out.people), DELETED_NAME);

  // baska sohbet aciksa dokunulmaz
  const other = applyProfileUpdate({ ...state, activeConversation: { type: 'user', id: 3, name: 'zeynep' } }, { id: 2, deleted: true });
  assert.equal('activeConversation' in other, false); // dokunulmaz (desende yok)
  const grp = applyProfileUpdate({ ...state, activeConversation: { type: 'group', id: 2, name: 'G' } }, { id: 2, deleted: true });
  assert.equal('activeConversation' in grp, false); // grup id'si kisi id'si degildir

  // ayni olay iki kez gelirse sonuc ayni
  const twice = applyProfileUpdate({ ...state, ...out }, { id: 2, deleted: true });
  assert.deepEqual(twice.people, out.people);
});

test('applyProfileUpdate: bozuk olay hicbir seyi degistirmez', () => {
  const state = { contacts, groups: [], people: [], currentUser: { id: 1 }, activeConversation: null };
  for (const bad of [null, undefined, 5, {}, { id: 'x' }, { id: 1.5 }]) {
    assert.deepEqual(applyProfileUpdate(state, bad), {}, JSON.stringify(bad));
  }
});

test('deleteConfirmText: gorunen ad ve giris adi, geri alinamaz uyarisi', () => {
  const t = deleteConfirmText({ username: 'ali', displayName: 'Ali Veli' });
  assert.match(t, /Ali Veli/);
  assert.match(t, /giriş adı: ali/);
  assert.match(t, /Hesap, giriş ve profil silinir; mesajları kalır, "Silinmiş kullanıcı" görünür\. Geri alınamaz\./);
  const same = deleteConfirmText({ username: 'ali', displayName: null });
  assert.match(same, /ali/);
  assert.match(same, /Geri alınamaz/);
});

test('flattenAlpha: saydam pikseller beyaza yayilir, opaklar degismez', () => {
  const px = new Uint8ClampedArray([10, 20, 30, 255, 0, 0, 0, 0, 100, 100, 100, 128]);
  flattenAlpha(px);
  assert.deepEqual([...px.slice(0, 4)], [10, 20, 30, 255]);
  assert.deepEqual([...px.slice(4, 8)], [255, 255, 255, 255]); // tam saydam -> beyaz
  assert.deepEqual([...px.slice(8, 12)], [177, 177, 177, 255]); // yarim saydam
  assert.deepEqual([...flattenAlpha([1, 2, 3])], [1, 2, 3]); // eksik uc dokunulmaz
});

test('loginNameOf: görünen ad giriş adından farklıysa giriş adı, değilse boş', async () => {
  const { loginNameOf, loginNameTitle } = await import('../src/lib/profile.js');
  assert.equal(loginNameOf({ username: 'ali', displayName: 'Ali Hoca' }), 'ali');
  assert.equal(loginNameOf({ username: 'ali', displayName: 'ali' }), '');
  assert.equal(loginNameOf({ username: 'ali', displayName: ' ALİ ' }), '');
  assert.equal(loginNameOf({ username: 'ali', displayName: null }), '');
  assert.equal(loginNameOf({ username: 'ali' }), '');
  assert.equal(loginNameOf({ username: 'ali', displayName: 'X', deleted: true }), '');
  assert.equal(loginNameOf(null), '');
  assert.equal(loginNameOf({ displayName: 'X' }), '');
  assert.equal(loginNameTitle({ username: 'ali', displayName: 'Ali Hoca' }), 'Ali Hoca (giriş adı: ali)');
  assert.equal(loginNameTitle({ username: 'ali', displayName: 'ali' }), 'ali');
  assert.equal(loginNameTitle(null), '');
});

test('cleanProfileText: boş görünen dolgu karakterlerini atar (sunucuyla aynı)', () => {
  assert.equal(cleanProfileText('ㅤ⠀ᅟᅠﾠ'), '');
  assert.equal(cleanProfileText('Aㅤli'), 'Ali');
});

test('canDeleteUser: kendin ve yönetici hesabı silinemez', async () => {
  const { canDeleteUser } = await import('../src/lib/profile.js');
  assert.equal(canDeleteUser({ id: 2, isAdmin: false }, 1), true);
  assert.equal(canDeleteUser({ id: 2, isAdmin: true }, 1), false);
  assert.equal(canDeleteUser({ id: 1, isAdmin: false }, 1), false);
  assert.equal(canDeleteUser(null, 1), false);
});
