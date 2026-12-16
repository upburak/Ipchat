import test from 'node:test';
import assert from 'node:assert/strict';
import { activeAdminCount, adminActionsFor, adminNoteFor } from '../src/lib/admin-actions.js';

const actions = (u, ctx) => adminActionsFor(u, ctx).map(([a]) => a);

test('bekleyen ve kapali hesap: eski dugmeler aynen', () => {
  assert.deepEqual(actions({ id: 5, status: 'pending' }, { myId: 1, adminCount: 1 }), ['approve', 'reject']);
  assert.deepEqual(actions({ id: 5, status: 'disabled' }, { myId: 1, adminCount: 1 }), ['enable']);
  assert.deepEqual(actions({ id: 5, status: 'rejected' }, { myId: 1, adminCount: 1 }), []);
  assert.deepEqual(actions(null), []);
});

test('baska bir onayli kullanici: Kapat + Yonetici yap', () => {
  assert.deepEqual(actions({ id: 5, status: 'active', isAdmin: false }, { myId: 1, adminCount: 1 }), ['disable', 'promote']);
});

test('baska bir yonetici (birden cok yonetici varken): Kapat + Yoneticiligi al', () => {
  assert.deepEqual(actions({ id: 5, status: 'active', isAdmin: true }, { myId: 1, adminCount: 2 }), ['disable', 'demote']);
});

test('kendi hesabim: kendini kapatma ve yoneticiligini birakma yok (sunucu kendini kapatmayi zaten reddeder)', () => {
  assert.deepEqual(actions({ id: 1, status: 'active', isAdmin: true }, { myId: 1, adminCount: 3 }), []);
  assert.match(adminNoteFor({ id: 1, status: 'active', isAdmin: true }, { myId: 1, adminCount: 3 }), /senin hesabın/);
  assert.match(adminNoteFor({ id: 1, status: 'active', isAdmin: true }, { myId: 1, adminCount: 1 }), /tek yönetici/);
});

test('son etkin yonetici: Kapat ve Yoneticiligi al gizli (sunucu reddeder), not var', () => {
  assert.deepEqual(actions({ id: 5, status: 'active', isAdmin: true }, { myId: 1, adminCount: 1 }), []);
  assert.match(adminNoteFor({ id: 5, status: 'active', isAdmin: true }, { myId: 1, adminCount: 1 }), /Tek yönetici/);
  assert.equal(adminNoteFor({ id: 5, status: 'active', isAdmin: false }, { myId: 1, adminCount: 1 }), '');
  assert.equal(adminNoteFor({ id: 5, status: 'pending' }, { myId: 1, adminCount: 1 }), '');
});

test('activeAdminCount yalnizca etkin yoneticileri sayar', () => {
  assert.equal(
    activeAdminCount([
      { isAdmin: true, status: 'active' },
      { isAdmin: true, status: 'disabled' },
      { isAdmin: false, status: 'active' },
      null,
    ]),
    1
  );
  assert.equal(activeAdminCount(undefined), 0);
});
