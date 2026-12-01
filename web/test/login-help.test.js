import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LOGIN_HELP, REGISTER_HELP, WAITING_HELP, PIN_HELP } from '../src/lib/loginHelp.js';

test('LOGIN_HELP PIN\'i ve kayit dugmesinin adini anar', () => {
  assert.match(LOGIN_HELP, /PIN/);
  assert.ok(LOGIN_HELP.includes('Hesabım yok, kayıt olmak istiyorum'));
});

test('REGISTER_HELP yonetici onayini ve ilk hesabin yonetici olacagini soyler', () => {
  assert.match(REGISTER_HELP, /yönetici onaylayınca/);
  assert.match(REGISTER_HELP, /ilk kayıt olan kişi yönetici olur/);
});

test('WAITING_HELP yoneticiye haber vermeyi soyler ve mevcut cumleleri korur', () => {
  assert.ok(WAITING_HELP.includes('Yöneticinin seni onaylaması gerekiyor; gecikirse yöneticiye haber ver.'));
  assert.ok(WAITING_HELP.includes('Hesabın oluşturuldu ve yönetici onayı bekliyor.'));
  assert.ok(WAITING_HELP.includes('Onaylandığında şifrenle giriş yapabilirsin.'));
});

test('PIN_HELP "Farklı hesapla giriş yap" dugmesine yonlendirir', () => {
  assert.ok(PIN_HELP.includes('"Farklı hesapla giriş yap"'));
});

test('yardim metinleri bos olmayan ve isaretleme karakteri icermeyen dizelerdir', () => {
  for (const t of [LOGIN_HELP, REGISTER_HELP, WAITING_HELP, PIN_HELP]) {
    assert.equal(typeof t, 'string');
    assert.ok(t.trim().length > 0);
    assert.ok(!/[<>]/.test(t));
  }
});
