// Giriş ekranlarının açıklama metinleri (tasarım: 2026-11-27-ilk-baglanti-bilgisi-ve-giris-aciklamalari-design.md §6.2).
export const LOGIN_HELP =
  'Hesabın varsa kullanıcı adın ve şifrenle gir. İlk girişte bu bilgisayar için 4 haneli bir PIN belirlersin; sonra yalnızca PIN ile girersin. Hesabın yoksa aşağıdaki "Hesabım yok, kayıt olmak istiyorum"a bas.';

export const REGISTER_HELP =
  'Kullanıcı adını ve şifreni yaz. Hesabın, yönetici onaylayınca açılır; o zamana kadar giriş yapamazsın. Onaylandığında aynı kullanıcı adı ve şifrenle giriş yap. (Bu sunucuya ilk kayıt olan kişi yönetici olur ve onay beklemeden girer.)';

// Onay bekleme ekranı: mevcut iki cümle (ekranda alt başlık olarak durur) + eklenen cümle.
export const WAITING_SUBTITLES = [
  'Hesabın oluşturuldu ve yönetici onayı bekliyor.',
  'Onaylandığında şifrenle giriş yapabilirsin.',
];
export const WAITING_EXTRA = 'Yöneticinin seni onaylaması gerekiyor; gecikirse yöneticiye haber ver.';
export const WAITING_HELP = [...WAITING_SUBTITLES, WAITING_EXTRA].join(' ');

export const PIN_HELP = 'PIN\'ini unuttuysan "Farklı hesapla giriş yap"a basıp şifrenle gir.';
