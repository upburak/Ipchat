import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  canManageGroup,
  addCandidates,
  validateGroupName,
  cleanGroupName,
  summarizeAdded,
  memberRows,
  groupFromUpdate,
  requestAck,
  GROUP_NAME_MAX,
  NO_SOCKET,
  NO_REPLY,
  UNEXPECTED_REPLY,
} from '../src/lib/group-admin.js';

const me = { id: 1, username: 'burki', isAdmin: false };
const admin = { id: 9, username: 'mudur', isAdmin: true };

test('canManageGroup: olusturan ya da yonetici; digerleri hayir', () => {
  assert.equal(canManageGroup({ id: 3, created_by: 1 }, me), true);
  assert.equal(canManageGroup({ id: 3, created_by: 2 }, me), false);
  assert.equal(canManageGroup({ id: 3, created_by: 2 }, admin), true);
  assert.equal(canManageGroup({ id: 3 }, admin), true); // eski sunucu created_by vermese de yonetici
  assert.equal(canManageGroup({ id: 3 }, me), false); // created_by yoksa olusturan sayilmaz
  assert.equal(canManageGroup(null, me), false);
  assert.equal(canManageGroup({ id: 3, created_by: 1 }, null), false);
  assert.equal(canManageGroup({ id: 3, created_by: '1' }, me), false); // tur karisikligi yetki vermez
  assert.equal(canManageGroup({ id: 3, created_by: 2 }, { id: 1, isAdmin: 'true' }), false);
});

const contacts = [
  { id: 2, username: 'Ali' },
  { id: 3, username: 'İpek' },
  { id: 4, username: 'Işıl' },
  { id: 5, username: 'Zeynep', status: 'pending' },
  { id: 1, username: 'burki' },
  { id: 6, username: 'irem' },
  null,
  { id: 'x', username: 'bozuk' },
];
const members = [{ id: 1, username: 'burki' }, { id: 2, username: 'Ali' }];

test('addCandidates: uye olmayan, kendin olmayan, onayli kisiler', () => {
  assert.deepEqual(
    addCandidates(contacts, members, '', 1).map((c) => c.id),
    [3, 4, 6],
  );
});

test('addCandidates: Turkce arama (İ→i, I→ı)', () => {
  assert.deepEqual(addCandidates(contacts, members, 'ipek', 1).map((c) => c.id), [3]);
  assert.deepEqual(addCandidates(contacts, members, 'İ', 1).map((c) => c.id), [3, 6]);
  assert.deepEqual(addCandidates(contacts, members, 'ışı', 1).map((c) => c.id), [4]);
  assert.deepEqual(addCandidates(contacts, members, 'yok', 1), []);
});

test('addCandidates: bozuk girdi bos liste', () => {
  assert.deepEqual(addCandidates(null, null, null, null), []);
  assert.deepEqual(addCandidates(contacts, 'x', '', 1).map((c) => c.id), [2, 3, 4, 6]);
});

test('cleanGroupName: gorunmez ve denetim karakterleri atilir, kirpilir', () => {
  assert.equal(cleanGroupName('  9-A​ Sınıfı ‮'), '9-A Sınıfı');
  assert.equal(cleanGroupName('a\u0000b\u0007c⁦d⁩﻿'), 'abcd');
  // Sunucuyla ayni sinif: Cc, Cf (yumusak tire, Arapca harf isareti dahil), satir/paragraf ayiricisi
  assert.equal(cleanGroupName('a\u00ADb\u061Cc\u2028d\u2029e'), 'abcde');
  assert.equal(cleanGroupName('\u2028 Ad \u2029'), 'Ad');
  assert.equal(cleanGroupName(42), '');
  assert.equal(cleanGroupName(null), '');
});

test('validateGroupName: bos, uzun, gecerli', () => {
  assert.equal(GROUP_NAME_MAX, 60);
  assert.deepEqual(validateGroupName('   '), { ok: false, error: 'Grup adı boş olamaz' });
  assert.deepEqual(validateGroupName('​‌'), { ok: false, error: 'Grup adı boş olamaz' });
  assert.deepEqual(validateGroupName(undefined), { ok: false, error: 'Grup adı boş olamaz' });
  assert.deepEqual(validateGroupName('a'.repeat(61)), { ok: false, error: 'Grup adı en çok 60 karakter olabilir' });
  assert.deepEqual(validateGroupName(` ${'ş'.repeat(60)} `), { ok: true, name: 'ş'.repeat(60) });
  // Emoji kod noktasi olarak sayilir (sunucudaki [...name].length ile ayni)
  assert.deepEqual(validateGroupName('😀'.repeat(60)), { ok: true, name: '😀'.repeat(60) });
  assert.equal(validateGroupName('😀'.repeat(61)).ok, false);
  assert.deepEqual(validateGroupName(' Matematik​ 9A '), { ok: true, name: 'Matematik 9A' });
});

test('summarizeAdded: adlar virgulle, sonra "eklendi"; bos liste icin zaten grupta', () => {
  assert.equal(summarizeAdded([{ id: 2, username: 'Ali' }]), 'Ali eklendi');
  assert.equal(summarizeAdded([{ id: 2, username: 'Ali' }, { id: 3, username: 'İpek' }]), 'Ali, İpek eklendi');
  assert.equal(summarizeAdded([]), 'Seçilen kişiler zaten grupta');
  assert.equal(summarizeAdded(null), 'Seçilen kişiler zaten grupta');
  assert.equal(summarizeAdded([{ id: 2 }, { id: 3, username: 'İpek' }]), 'İpek eklendi');
});

test('memberRows: kurucu ve sen isaretli, kurucu once, sonra ada gore', () => {
  const rows = memberRows(
    { created_by: 2, members: [{ id: 3, username: 'zeki' }, { id: 1, username: 'burki' }, { id: 2, username: 'Ali' }, null] },
    me,
  );
  assert.deepEqual(
    rows.map(({ person, ...r }) => r),
    [
      { id: 2, name: 'Ali', title: '', creator: true, self: false },
      { id: 1, name: 'burki', title: '', creator: false, self: true },
      { id: 3, name: 'zeki', title: '', creator: false, self: false },
    ],
  );
  assert.deepEqual(memberRows(null, me), []);
  assert.deepEqual(memberRows({ members: 'x' }, me), []);
});

test('groupFromUpdate: {group, members} -> {...group, members}; bozuk girdi null', () => {
  assert.deepEqual(groupFromUpdate({ group: { id: 3, name: 'A', created_by: 1 }, members: [{ id: 1, username: 'b' }] }), {
    id: 3,
    name: 'A',
    created_by: 1,
    members: [{ id: 1, username: 'b' }],
  });
  assert.deepEqual(groupFromUpdate({ group: { id: 3, name: 'A' } }), { id: 3, name: 'A', members: [] });
  assert.equal(groupFromUpdate(null), null);
  assert.equal(groupFromUpdate({ group: { id: 'x', name: 'A' } }), null);
  assert.equal(groupFromUpdate({ group: { id: 3 } }), null);
});

function fakeSocket({ connected = true, reply, err } = {}) {
  const calls = [];
  return {
    connected,
    calls,
    timeout(ms) {
      return {
        emit(event, payload, cb) {
          calls.push({ ms, event, payload });
          if (reply !== undefined || err) setTimeout(() => cb(err || null, reply), 0);
        },
      };
    },
  };
}

test('requestAck: soket yok ya da bagli degil -> NO_SOCKET, hicbir sey gonderilmez', async () => {
  await assert.rejects(requestAck(null, 'group:rename', {}), (e) => e.message === NO_SOCKET);
  const s = fakeSocket({ connected: false, reply: { ok: true } });
  await assert.rejects(requestAck(s, 'group:rename', {}), (e) => e.message === NO_SOCKET);
  assert.equal(s.calls.length, 0);
});

test('requestAck: zaman asimi -> NO_REPLY, 10 sn ile cagrilir', async () => {
  const s = fakeSocket({ err: new Error('operation has timed out') });
  await assert.rejects(requestAck(s, 'group:rename', { groupId: 3 }), (e) => e.message === NO_REPLY);
  assert.deepEqual(s.calls, [{ ms: 10000, event: 'group:rename', payload: { groupId: 3 } }]);
});

test('requestAck: sunucu hatasi aynen, basari yanit', async () => {
  await assert.rejects(
    requestAck(fakeSocket({ reply: { error: 'Bunun için yetkin yok' } }), 'group:rename', {}),
    (e) => e.message === 'Bunun için yetkin yok',
  );
  const ok = await requestAck(fakeSocket({ reply: { ok: true, group: { id: 1 } } }), 'group:addMembers', {});
  assert.deepEqual(ok, { ok: true, group: { id: 1 } });
  // Nesne olmayan yanit zaman asimi degildir: ayri, genel metin (eski sunucu notu yalnizca 10 sn icin)
  await assert.rejects(requestAck(fakeSocket({ reply: null }), 'x', {}), (e) => e.message === UNEXPECTED_REPLY);
  await assert.rejects(
    requestAck(fakeSocket({ reply: 'tamam' }), 'x', {}, undefined, 'Sunucu yanıt vermedi. Sunucu eski sürümdeyse güncellenmesi gerekir.'),
    (e) => e.message === UNEXPECTED_REPLY,
  );
  assert.equal(UNEXPECTED_REPLY, 'Beklenmeyen yanıt, tekrar dene.');
});

import { remainingSelection, mergeGroups, NO_REPLY_GROUP } from '../src/lib/group-admin.js';

test('requestAck: zaman asimi metni secilebilir (eski sunucu notu)', async () => {
  assert.equal(NO_REPLY_GROUP, 'Sunucu yanıt vermedi. Sunucu eski sürümdeyse güncellenmesi gerekir.');
  const s = fakeSocket({ err: new Error('operation has timed out') });
  await assert.rejects(requestAck(s, 'group:rename', {}, undefined, NO_REPLY_GROUP), (e) => e.message === NO_REPLY_GROUP);
  // sunucu hatasi ve baglanti yok metni degismez
  await assert.rejects(requestAck(null, 'x', {}, undefined, NO_REPLY_GROUP), (e) => e.message === NO_SOCKET);
  await assert.rejects(
    requestAck(fakeSocket({ reply: { error: 'Grup bulunamadı' } }), 'x', {}, undefined, NO_REPLY_GROUP),
    (e) => e.message === 'Grup bulunamadı',
  );
});

test('remainingSelection: yalnizca eklenenler ve artik uye olanlar secimden cikar', () => {
  // 2 eklendi, 3 zaten uyeydi (sunucu atladi), 5 istek surerken isaretlendi
  assert.deepEqual(
    remainingSelection([2, 3, 5], [{ id: 2, username: 'Ali' }], [{ id: 1 }, { id: 2 }, { id: 3 }]),
    [5],
  );
  assert.deepEqual(remainingSelection([4], [], []), [4]);
  assert.deepEqual(remainingSelection(null, null, null), []);
});

test('mergeGroups: gelenler guncellenir/eklenir, listede olmayanlar korunur', () => {
  const existing = [{ id: 1, name: 'Eski ad', members: [] }, { id: 2, name: 'Yalniz yerelde' }];
  const fetched = [{ id: 1, name: 'Yeni ad', members: [{ id: 9, username: 'x' }] }, { id: 3, name: 'Yeni grup', members: [] }];
  assert.deepEqual(mergeGroups(existing, fetched), [
    { id: 1, name: 'Yeni ad', members: [{ id: 9, username: 'x' }] },
    { id: 2, name: 'Yalniz yerelde' },
    { id: 3, name: 'Yeni grup', members: [] },
  ]);
  assert.deepEqual(mergeGroups(existing, null), existing);
  assert.deepEqual(mergeGroups(null, [{ id: 'x' }, { id: 4, name: 'A' }]), [{ id: 4, name: 'A' }]);
});

test('profil: addCandidates gorunen ad ve giris adiyla arar', () => {
  const list = [
    { id: 2, username: 'ali22', displayName: 'Veli Bey' },
    { id: 3, username: 'zeynep', displayName: null },
  ];
  assert.deepEqual(addCandidates(list, [], 'veli', 1).map((c) => c.id), [2]);
  assert.deepEqual(addCandidates(list, [], 'ali22', 1).map((c) => c.id), [2]);
  assert.deepEqual(addCandidates(list, [], 'zey', 1).map((c) => c.id), [3]);
});

test('profil: summarizeAdded gorunen adlari yazar', () => {
  assert.equal(summarizeAdded([{ username: 'ali22', displayName: 'Veli Bey' }, { username: 'zeynep' }]), 'Veli Bey, zeynep eklendi');
});

test('profil: memberRows gorunen ad, unvan ve kisiyi tasir; silinmis uye adi sabit', () => {
  const group = {
    created_by: 1,
    members: [
      { id: 2, username: 'ali22', displayName: 'Veli Bey', title: 'Şef', avatarUrl: null },
      { id: 1, username: 'burki' },
    ],
  };
  const rows = memberRows(group, { id: 1 });
  assert.equal(rows[0].name, 'burki');
  assert.equal(rows[1].name, 'Veli Bey');
  assert.equal(rows[1].title, 'Şef');
  assert.equal(rows[1].person.username, 'ali22');
  assert.equal(rows[0].title, '');
});
