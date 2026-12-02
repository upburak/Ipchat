import { test } from 'node:test';
import assert from 'node:assert/strict';
import { identityOf, shouldSendAfterUpload, isUploadBusy, noticeFor } from '../src/lib/upload-guard.js';

const A = { token: 'tA', currentUser: { id: 1, username: 'a' } };
const B = { token: 'tB', currentUser: { id: 2, username: 'b' } };

test('identityOf: oturumdan belirteç ve kullanıcı no; bozuk girdide boş kimlik', () => {
  assert.deepEqual(identityOf(A), { token: 'tA', userId: 1 });
  assert.deepEqual(identityOf({ token: 'x' }), { token: 'x', userId: null });
  for (const bad of [null, undefined, 5, 'x', {}, { token: 5, currentUser: 'y' }]) {
    assert.deepEqual(identityOf(bad), { token: '', userId: null }, JSON.stringify(bad));
  }
});

test('shouldSendAfterUpload: yalnızca aynı oturum hâlâ açıksa gönderilir', () => {
  assert.equal(shouldSendAfterUpload(identityOf(A), identityOf(A)), true);
  assert.equal(shouldSendAfterUpload(identityOf(A), identityOf(B)), false, 'başka hesap');
  assert.equal(shouldSendAfterUpload(identityOf(A), identityOf({ token: '', currentUser: null })), false, 'çıkış yapıldı');
  assert.equal(shouldSendAfterUpload(identityOf(A), identityOf({ token: 'tA2', currentUser: { id: 1 } })), false, 'aynı kişi yeniden girdi: yeni oturum');
  assert.equal(shouldSendAfterUpload(identityOf({ token: 'tA', currentUser: { id: 1 } }), identityOf({ token: 'tA', currentUser: { id: 2 } })), false);
  assert.equal(shouldSendAfterUpload(identityOf({}), identityOf({})), false, 'boş kimlik asla');
  for (const bad of [null, undefined, 5, {}]) {
    assert.equal(shouldSendAfterUpload(bad, identityOf(A)), false);
    assert.equal(shouldSendAfterUpload(identityOf(A), bad), false);
  }
});

test('isUploadBusy: süren yükleme yalnızca başlatan oturum için meşgul sayılır', () => {
  const inFlight = { id: 3, ...identityOf(A) };
  assert.equal(isUploadBusy(inFlight, identityOf(A)), true);
  assert.equal(isUploadBusy(inFlight, identityOf(B)), false, 'başka hesap takılı kalmaz');
  assert.equal(isUploadBusy(inFlight, identityOf({})), false);
  assert.equal(isUploadBusy(null, identityOf(A)), false);
  assert.equal(isUploadBusy(undefined, identityOf(A)), false);
});

test('noticeFor: bekleyen bildirim yalnızca sahibine gösterilir', () => {
  const n = { type: 'error', text: 'x', ...identityOf(A) };
  assert.equal(noticeFor(n, identityOf(A)), n);
  assert.equal(noticeFor(n, identityOf(B)), null);
  assert.equal(noticeFor(n, identityOf({})), null);
  assert.equal(noticeFor(null, identityOf(A)), null);
  assert.equal(noticeFor({ type: 'error', text: 'x' }, identityOf({})), null, 'sahipsiz bildirim boş kimliğe de gösterilmez');
});
