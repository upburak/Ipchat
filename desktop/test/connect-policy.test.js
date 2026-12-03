import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  connectAction,
  confirmAction,
  ownServerAction,
  isResultCurrent,
  shouldReconnect,
  isIdentityFailure,
  hostFailureMessage,
  shouldShowIdentityNotice,
  IDENTITY_FAILURE_LINE,
  TLS_FAILURE_LINE,
} from '../src/connect-policy.js';
import { IDENTITY_EXIT_CODE, TLS_EXIT_CODE } from '../src/identity.js';
import { shortFingerprint } from '../src/identity.js';

const ID_A = { publicKey: 'QUJD', fingerprint: 'a1b2c3d4e5f6' + '0'.repeat(52) };
const ID_B = { publicKey: 'REVG', fingerprint: 'ffeeddccbbaa' + '1'.repeat(52) };
const SHORT_A = shortFingerprint(ID_A.fingerprint);
const SHORT_B = shortFingerprint(ID_B.fingerprint);
const TLS_FP = 'd7'.repeat(32);

test('connectAction opens for known and new with the identity', () => {
  assert.deepEqual(connectAction({ state: 'known', identity: ID_A, tlsFingerprint: TLS_FP }), { action: 'open', identity: ID_A, tlsFingerprint: TLS_FP });
  assert.deepEqual(connectAction({ state: 'new', identity: ID_A, tlsFingerprint: TLS_FP }), { action: 'open', identity: ID_A, tlsFingerprint: TLS_FP });
});

test('connectAction: TLS parmak izi yoksa ya da bozuksa known/new/changed bağlanmaz (güvenli yön)', () => {
  for (const state of ['known', 'new', 'changed']) {
    for (const tls of [undefined, '', 'abc', 'D7'.repeat(32), 5]) {
      assert.equal(connectAction({ state, identity: ID_A, tlsFingerprint: tls }).action, 'error', `${state} ${tls}`);
    }
  }
});

test('connectAction: şifresiz (eski) sunucu ve kanal uyuşmazlığı için açıklayıcı Türkçe hata', () => {
  assert.deepEqual(connectAction({ state: 'insecure' }), {
    action: 'error',
    message: 'Bu sunucu şifresiz (eski sürüm). Sunucu bilgisayarını da güncelle.',
  });
  assert.deepEqual(connectAction({ state: 'channel' }), {
    action: 'error',
    message: 'Bu sunucunun şifreleme anahtarı kimliğiyle uyuşmuyor; araya biri girmiş olabilir. Bağlanma.',
  });
});

test('connectAction: eski unsupported durumu artık bağlanmaz', () => {
  assert.equal(connectAction({ state: 'unsupported' }).action, 'error');
});

test('connectAction asks for confirmation when changed, with the short fingerprint', () => {
  assert.deepEqual(connectAction({ state: 'changed', identity: ID_B, tlsFingerprint: TLS_FP }), {
    action: 'confirm',
    info: { fingerprint: SHORT_B },
  });
});

test('connectAction returns the Turkish errors for invalid and unreachable', () => {
  assert.deepEqual(connectAction({ state: 'invalid' }), {
    action: 'error',
    message: 'Bu sunucunun kimliği doğrulanamadı',
  });
  assert.deepEqual(connectAction({ state: 'unreachable' }), {
    action: 'error',
    message: 'Bu adreste Ipchat sunucusu bulunamadı',
  });
});

test('connectAction fails closed on unknown or malformed results', () => {
  for (const bad of [undefined, null, {}, { state: 'weird' }, { state: 'known' }, { state: 'new' }]) {
    assert.equal(connectAction(bad).action, 'error', JSON.stringify(bad));
  }
});

test('confirmAction opens when the identity still matches what the user saw', () => {
  assert.deepEqual(confirmAction({ state: 'changed', identity: ID_B, tlsFingerprint: TLS_FP }, SHORT_B), { action: 'open', identity: ID_B, tlsFingerprint: TLS_FP });
});

test('confirmAction errors when the identity differs from what the user saw (TOCTOU)', () => {
  assert.deepEqual(confirmAction({ state: 'changed', identity: ID_B, tlsFingerprint: TLS_FP }, SHORT_A), {
    action: 'error',
    message: 'Sunucu kimliği az önce değişti. Yeniden dene.',
  });
});

test('confirmAction errors when nothing was shown but the server now has an identity', () => {
  assert.equal(confirmAction({ state: 'changed', identity: ID_B, tlsFingerprint: TLS_FP }, '').action, 'error');
  assert.equal(confirmAction({ state: 'known', identity: ID_B, tlsFingerprint: TLS_FP }, '').action, 'error');
  assert.equal(confirmAction({ state: 'new', identity: ID_B, tlsFingerprint: TLS_FP }, '').action, 'error');
});

test('confirmAction: TLS parmak izi okunamayan sonuç onaylanamaz', () => {
  assert.equal(confirmAction({ state: 'changed', identity: ID_B }, SHORT_B).action, 'error');
});

test('confirmAction: kanal uyuşmazlığı ve şifresiz sunucu onaylanamaz', () => {
  for (const state of ['channel', 'insecure']) {
    assert.equal(confirmAction({ state }, SHORT_B).action, 'error', state);
  }
});

test('confirmAction errors when the server is no longer reachable or valid', () => {
  for (const state of ['unreachable', 'invalid', 'unsupported', 'insecure', 'channel']) {
    assert.equal(confirmAction({ state }, SHORT_A).action, 'error', state);
    assert.equal(confirmAction({ state }, '').action, 'error', state);
  }
});

test('confirmAction errors on bad arguments', () => {
  assert.equal(confirmAction(undefined, SHORT_A).action, 'error');
  assert.equal(confirmAction({ state: 'changed', identity: ID_B, tlsFingerprint: TLS_FP }, undefined).action, 'error');
  assert.equal(confirmAction({ state: 'changed', identity: ID_B, tlsFingerprint: TLS_FP }, null).action, 'error');
});

test('ownServerAction opens only for known with a matching local certificate fingerprint', () => {
  assert.deepEqual(ownServerAction({ state: 'known', identity: ID_A, tlsFingerprint: TLS_FP }, TLS_FP), {
    action: 'open',
    identity: ID_A,
    tlsFingerprint: TLS_FP,
  });
  for (const r of [
    { state: 'new', identity: ID_A, tlsFingerprint: TLS_FP },
    { state: 'changed', identity: ID_B, tlsFingerprint: TLS_FP },
    { state: 'unsupported' },
    { state: 'channel' },
    { state: 'insecure' },
    { state: 'invalid' },
    { state: 'unreachable' },
    { state: 'known', identity: ID_A },
    { state: 'known' },
    undefined,
    null,
  ]) {
    assert.deepEqual(ownServerAction(r, TLS_FP), { action: 'fail' }, JSON.stringify(r));
  }
});

test('ownServerAction: ağdan görülen sertifika tls.crt ile uyuşmuyorsa ya da dosya okunamadıysa başarısız', () => {
  const known = { state: 'known', identity: ID_A, tlsFingerprint: TLS_FP };
  for (const local of ['e8'.repeat(32), '', null, undefined, 5]) {
    assert.deepEqual(ownServerAction(known, local), { action: 'fail' }, String(local));
  }
});

// Arka plan sonucu hâlâ geçerli mi (kullanıcı bu arada bağlantıyı değiştirmediyse)
test('isResultCurrent: nesil ayni ve pencere acik -> gecerli', () => {
  assert.equal(isResultCurrent({ startedGeneration: 3, currentGeneration: 3, alive: true }), true);
});

test('isResultCurrent: bu arada kullanici baglanti degistirdi (nesil artti) -> gecersiz', () => {
  assert.equal(isResultCurrent({ startedGeneration: 3, currentGeneration: 4, alive: true }), false);
});

test('isResultCurrent: pencere kapandi -> gecersiz', () => {
  assert.equal(isResultCurrent({ startedGeneration: 3, currentGeneration: 3, alive: false }), false);
});

test('isResultCurrent: baglanti sayfasi gerekiyorsa ve artik orada degilsek -> gecersiz', () => {
  assert.equal(
    isResultCurrent({ startedGeneration: 1, currentGeneration: 1, alive: true, needsConnectPage: true, onConnectPage: false }),
    false,
  );
  assert.equal(
    isResultCurrent({ startedGeneration: 1, currentGeneration: 1, alive: true, needsConnectPage: true, onConnectPage: true }),
    true,
  );
});

test('isResultCurrent: eksik/yanlis turde girdi guvenli yonde gecersiz', () => {
  assert.equal(isResultCurrent({}), false);
  assert.equal(isResultCurrent(undefined), false);
  assert.equal(isResultCurrent({ startedGeneration: '1', currentGeneration: 1, alive: true }), false);
  assert.equal(isResultCurrent({ startedGeneration: 1, currentGeneration: 1, alive: 1 }), false);
});

// Süren bağlanma bitince bekleyen yeniden bağlanma isteği çalıştırılsın mı
test('shouldReconnect: bekleyen istek, pencere acik, cikilmiyor -> calistir', () => {
  assert.equal(shouldReconnect({ pending: true, alive: true, quitting: false }), true);
});

test('shouldReconnect: bekleyen istek yoksa calistirma (sonsuz dongu yok)', () => {
  assert.equal(shouldReconnect({ pending: false, alive: true, quitting: false }), false);
});

test('shouldReconnect: pencere kapali ya da uygulama kapaniyorsa calistirma', () => {
  assert.equal(shouldReconnect({ pending: true, alive: false, quitting: false }), false);
  assert.equal(shouldReconnect({ pending: true, alive: true, quitting: true }), false);
});

test('shouldReconnect: eksik/yanlis turde girdi -> calistirma', () => {
  assert.equal(shouldReconnect(undefined), false);
  assert.equal(shouldReconnect({ pending: 1, alive: true, quitting: false }), false);
  assert.equal(shouldReconnect({ pending: true, alive: true }), false);
});

const identityError = () => Object.assign(new Error('Sunucu başlatılamadı'), { exitCode: IDENTITY_EXIT_CODE });

test('isIdentityFailure is true only for the identity exit code', () => {
  assert.equal(isIdentityFailure(identityError()), true);
  assert.equal(isIdentityFailure(Object.assign(new Error('x'), { exitCode: 1 })), false);
  assert.equal(isIdentityFailure(new Error('zaman asimi')), false);
  assert.equal(isIdentityFailure(undefined), false);
  assert.equal(isIdentityFailure({ exitCode: '78' }), false);
});

test('hostFailureMessage: identity failure points to the dialog, never mentions the port', () => {
  const line = hostFailureMessage(identityError(), 3000);
  assert.equal(line, IDENTITY_FAILURE_LINE);
  assert.match(line, /kimlik dosyası okunamadı/);
  assert.match(line, /açılan pencere/);
  assert.doesNotMatch(line, /port/);
});

test('hostFailureMessage: other failures keep the port message', () => {
  assert.match(hostFailureMessage(new Error('Sunucu başlatılamadı'), 3000), /3000 portu başka bir programda/);
  assert.match(hostFailureMessage(Object.assign(new Error('x'), { exitCode: 1 }), 3000), /3000 portu/);
});

test('shouldShowIdentityNotice: never for other failures', () => {
  for (const userInitiated of [true, false]) {
    assert.equal(
      shouldShowIdentityNotice({ error: new Error('x'), userInitiated, shownThisEpisode: false, open: false }),
      false
    );
  }
});

test('shouldShowIdentityNotice: never while the notice is already open', () => {
  assert.equal(shouldShowIdentityNotice({ error: identityError(), userInitiated: true, shownThisEpisode: false, open: true }), false);
  assert.equal(shouldShowIdentityNotice({ error: identityError(), userInitiated: false, shownThisEpisode: false, open: true }), false);
});

test('shouldShowIdentityNotice: automatic attempts show it once per failure episode', () => {
  assert.equal(shouldShowIdentityNotice({ error: identityError(), userInitiated: false, shownThisEpisode: false, open: false }), true);
  assert.equal(shouldShowIdentityNotice({ error: identityError(), userInitiated: false, shownThisEpisode: true, open: false }), false);
});

test('shouldShowIdentityNotice: a user click always gets an explanation', () => {
  assert.equal(shouldShowIdentityNotice({ error: identityError(), userInitiated: true, shownThisEpisode: true, open: false }), true);
});

test('shouldShowIdentityNotice: missing state is treated safely', () => {
  assert.equal(shouldShowIdentityNotice(undefined), false);
  assert.equal(shouldShowIdentityNotice({ error: identityError() }), true);
});

test('hostFailureMessage: sertifika dosyaları hazırlanamadıysa açıklayıcı satır, port mesajı DEĞİL', () => {
  const line = hostFailureMessage(Object.assign(new Error('x'), { exitCode: TLS_EXIT_CODE }), 3000);
  assert.equal(line, TLS_FAILURE_LINE);
  assert.match(line, /sertifika/i);
  assert.doesNotMatch(line, /port/);
  // kimlik hatası ayrı kalır
  assert.equal(hostFailureMessage(Object.assign(new Error('x'), { exitCode: IDENTITY_EXIT_CODE }), 3000), IDENTITY_FAILURE_LINE);
});
