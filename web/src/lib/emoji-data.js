// Emoji secicinin sabit listesi (bagimlilik ve internet yok). Her satir: emoji|Turkce ad|anahtar kelimeler.
// Kurallar: Unicode 12 ve oncesi (Windows 10'da cizilsin), bayrak yok, ten rengi cesidi yok.
// Yazi varsayilanli simgeler U+FE0F ile biter (renkli cizilsin; test denetler). ZWJ dizileri
// (ogretmen, ogrenci, bilgisayar basindaki kisi) kaynak bozulmasin diye kacis koduyla yazildi.

const ZWJ = '\u200D';
const MAN = '\u{1F468}';
const WOMAN = '\u{1F469}';
const SCHOOL = '\u{1F3EB}';
const CAP = '\u{1F393}';
const LAPTOP = '\u{1F4BB}';

const FACES = `
😀|Sırıtan yüz|gülen mutlu sırıtma
😃|Kocaman gülen yüz|gülen mutlu neşeli
😄|Gözleri gülen yüz|gülen mutlu neşeli
😁|Dişlerini göstererek gülen yüz|gülen sırıtma
😆|Gözlerini kısarak gülen yüz|gülen kahkaha
😅|Terleyerek gülen yüz|gülen ter rahatlama
🤣|Yerlere yatarak gülme|gülen kahkaha komik
😂|Sevinç gözyaşları|gülen kahkaha komik ağlama
🙂|Hafif gülümseyen yüz|gülümseme gülen
🙃|Ters yüz|şaka ters
😉|Göz kırpan yüz|göz kırpma şaka
😊|Utangaç gülümseme|gülen mutlu utangaç
😇|Melek yüz|melek masum hale
🥰|Kalplerle gülümseyen yüz|aşk sevgi kalp
😍|Kalp gözlü yüz|aşk kalp hayran
🤩|Yıldız gözlü yüz|hayran harika yıldız
😘|Öpücük atan yüz|öpücük aşk kalp
☺️|Gülümseyen yüz|gülümseme mutlu
😋|Dudaklarını yalayan yüz|lezzetli yemek nefis
😛|Dil çıkaran yüz|dil şaka
😜|Göz kırpıp dil çıkaran yüz|şaka dil çılgın
🤪|Çılgın yüz|deli şaka
😝|Gözlerini kısıp dil çıkaran yüz|dil şaka
🤑|Para ağızlı yüz|para zengin
🤗|Sarılan yüz|sarılma kucaklama
🤭|Elini ağzına kapatan yüz|kıkırdama sır
🤫|Sus işareti yapan yüz|sus sessiz sır
🤔|Düşünen yüz|düşünme acaba
🤐|Ağzı fermuarlı yüz|sus sır sessiz
🤨|Kaşını kaldıran yüz|şüphe
😐|Nötr yüz|ifadesiz
😑|İfadesiz yüz|ifadesiz sıkılmış
😶|Ağzı olmayan yüz|sessiz
😏|Sinsice gülümseyen yüz|sırıtma alaycı
😒|Hoşnutsuz yüz|memnuniyetsiz sıkılmış
🙄|Gözlerini deviren yüz|bıkkın sıkılmış
😬|Dişlerini sıkan yüz|gergin
😌|Rahatlamış yüz|rahat huzur
😔|Hüzünlü yüz|üzgün hüzün
😪|Uykulu yüz|uyku yorgun
🤤|Salyası akan yüz|iştah
😴|Uyuyan yüz|uyku
😷|Tıbbi maskeli yüz|hasta maske
🤒|Ateşi olan yüz|hasta ateş termometre
🤕|Başı sargılı yüz|yaralı
🤢|Midesi bulanan yüz|hasta mide
🤮|Kusan yüz|hasta
🤧|Hapşıran yüz|hasta nezle
🥵|Sıcaktan bunalan yüz|sıcak ter
🥶|Üşüyen yüz|soğuk kış
🥴|Sersemlemiş yüz|baş dönmesi
😵|Başı dönen yüz|şaşkın
🤯|Kafası patlayan yüz|şok şaşkın
🤠|Kovboy şapkalı yüz|kovboy
🥳|Parti yapan yüz|kutlama doğum günü parti
😎|Güneş gözlüklü yüz|havalı gözlük
🤓|Gözlüklü çalışkan yüz|inek gözlük ders
🧐|Monokllü yüz|inceleme
😕|Kafası karışmış yüz|kararsız
😟|Endişeli yüz|endişe kaygı
🙁|Hafif somurtan yüz|üzgün
☹️|Somurtan yüz|üzgün
😮|Ağzı açık yüz|şaşkın
😲|Hayretler içindeki yüz|şaşkın şok
😳|Kızaran yüz|utanma mahcup
🥺|Yalvaran yüz|rica lütfen
😨|Korkmuş yüz|korku
😰|Terleyen endişeli yüz|endişe ter
😥|Üzgün ama rahatlamış yüz|üzgün ter
😢|Ağlayan yüz|üzgün gözyaşı ağlama
😭|Hüngür hüngür ağlayan yüz|ağlama üzgün
😱|Korkudan çığlık atan yüz|korku çığlık
😞|Hayal kırıklığına uğramış yüz|üzgün
😩|Bitkin yüz|yorgun
😫|Yorgun yüz|yorgun
🥱|Esneyen yüz|uyku sıkılmış
😤|Burnundan soluyan yüz|sinirli
😡|Kızgın kırmızı yüz|öfke sinir
😠|Kızgın yüz|öfke sinir
🤬|Küfreden yüz|öfke
😈|Gülen şeytan|şeytan
👿|Kızgın şeytan|şeytan
💀|Kurukafa|ölüm iskelet
💩|Kaka|şaka
🤡|Palyaço yüzü|palyaço
👻|Hayalet|cadılar bayramı
👽|Uzaylı|uzay
🤖|Robot|robot
😺|Gülen kedi|kedi
😸|Gözleri gülen kedi|kedi
😹|Sevinç gözyaşı döken kedi|kedi gülen
😻|Kalp gözlü kedi|kedi aşk
🙈|Görmeyen maymun|maymun utanma
🙉|Duymayan maymun|maymun
🙊|Konuşmayan maymun|maymun sus
`;

const PEOPLE = `
👋|El sallama|selam merhaba hoşça kal
✋|Kaldırılmış el|dur beşlik el
🖐️|Parmakları açık el|el beş
👌|Tamam işareti|tamam güzel
🤏|Çimdikleyen el|az biraz
✌️|Zafer işareti|barış zafer
🤞|Çapraz parmaklar|şans umut
🤟|Seni seviyorum işareti|sevgi
🤘|Boynuz işareti|rock
🤙|Beni ara işareti|telefon ara
👈|Sola işaret eden el|sol
👉|Sağa işaret eden el|sağ
👆|Yukarı işaret eden el|yukarı
👇|Aşağı işaret eden el|aşağı
☝️|Yukarı işaret eden işaret parmağı|dikkat bir
👍|Başparmak yukarı|tamam beğen onay
👎|Başparmak aşağı|beğenmedim hayır
✊|Kaldırılmış yumruk|yumruk
👊|Yumruk|tokuş
👏|Alkışlayan eller|alkış tebrik bravo
🙌|Havaya kaldırılmış eller|kutlama yaşasın
👐|Açık eller|el
🤲|Yukarı açık avuçlar|dua
🤝|El sıkışma|anlaşma
🙏|Birleştirilmiş eller|lütfen teşekkür dua rica
✍️|Yazan el|yazı yazmak
🤳|Özçekim|selfie fotoğraf
💪|Kol kası|güç kuvvet güçlü
👂|Kulak|duymak
👃|Burun|koku
🧠|Beyin|akıl zeka
👀|Gözler|bakmak
👁️|Göz|bakmak
👄|Ağız|dudak öpücük
👶|Bebek|
🧒|Çocuk|
👦|Erkek çocuk|oğlan
👧|Kız çocuk|kız
🧑|Kişi|insan
👨|Adam|erkek
👩|Kadın|
🧓|Yaşlı kişi|
👴|Yaşlı adam|dede
👵|Yaşlı kadın|nine babaanne anneanne
${MAN}${ZWJ}${SCHOOL}|Erkek öğretmen|öğretmen okul ders
${WOMAN}${ZWJ}${SCHOOL}|Kadın öğretmen|öğretmen okul ders
${MAN}${ZWJ}${CAP}|Erkek öğrenci|öğrenci mezun okul
${WOMAN}${ZWJ}${CAP}|Kadın öğrenci|öğrenci mezun okul
${MAN}${ZWJ}${LAPTOP}|Bilgisayar başındaki adam|bilgisayar yazılım
${WOMAN}${ZWJ}${LAPTOP}|Bilgisayar başındaki kadın|bilgisayar yazılım
👮|Polis memuru|polis
🕵️|Dedektif|
👷|İnşaat işçisi|işçi
🤴|Prens|
👸|Prenses|
🎅|Noel Baba|yılbaşı
🙋|El kaldıran kişi|soru söz
🙆|Tamam işareti yapan kişi|tamam
🙅|Hayır işareti yapan kişi|hayır
🤷|Omuz silken kişi|bilmiyorum
🤦|Elini yüzüne kapatan kişi|eyvah
🙇|Eğilen kişi|özür
🚶|Yürüyen kişi|yürümek
🏃|Koşan kişi|koşmak
💃|Dans eden kadın|dans
🕺|Dans eden adam|dans
👪|Aile|
👫|El ele tutuşan kadın ve erkek|çift
`;

const NATURE = `
🐶|Köpek yüzü|köpek
🐱|Kedi yüzü|kedi
🐭|Fare yüzü|fare
🐰|Tavşan yüzü|tavşan
🦊|Tilki|
🐻|Ayı|
🐼|Panda|
🐨|Koala|
🐯|Kaplan yüzü|kaplan
🦁|Aslan|
🐮|İnek yüzü|inek
🐷|Domuz yüzü|domuz
🐸|Kurbağa|
🐵|Maymun yüzü|maymun
🐔|Tavuk|
🐧|Penguen|
🐦|Kuş|
🐤|Civciv|
🦆|Ördek|
🦅|Kartal|
🦉|Baykuş|
🐺|Kurt|
🐴|At yüzü|at
🦄|Tek boynuzlu at|
🐝|Arı|bal
🐛|Tırtıl|böcek
🦋|Kelebek|
🐌|Salyangoz|
🐞|Uğur böceği|böcek
🐜|Karınca|böcek
🕷️|Örümcek|böcek
🐢|Kaplumbağa|
🐍|Yılan|
🐙|Ahtapot|
🐠|Tropik balık|balık
🐟|Balık|
🐬|Yunus|
🐳|Su püskürten balina|balina
🦈|Köpek balığı|
🐊|Timsah|
🦒|Zürafa|
🐘|Fil|
🐑|Koyun|
🐈|Kedi|
🐿️|Sincap|
🦔|Kirpi|
🐾|Pati izleri|pati
🌵|Kaktüs|
🎄|Yılbaşı ağacı|noel çam
🌳|Ağaç|
🌴|Palmiye|ağaç
🌱|Filiz|bitki fide
🍀|Dört yapraklı yonca|şans
🍁|Akçaağaç yaprağı|sonbahar yaprak
🍂|Dökülen yapraklar|sonbahar yaprak
🌷|Lale|çiçek
🌹|Gül|çiçek aşk
🌻|Ayçiçeği|çiçek
🌼|Papatya benzeri çiçek|çiçek
🌸|Kiraz çiçeği|çiçek bahar
💐|Çiçek buketi|buket
🌍|Dünya|küre avrupa afrika
🌙|Hilal|ay gece
⭐|Yıldız|
🌟|Parlayan yıldız|yıldız
✨|Pırıltılar|parıltı
⚡|Yıldırım|elektrik
🔥|Ateş|alev yangın sıcak
🌈|Gökkuşağı|
☀️|Güneş|hava güneşli
⛅|Bulut arkasında güneş|hava
☁️|Bulut|hava
🌧️|Yağmurlu bulut|yağmur hava
⛈️|Fırtına bulutu|şimşek yağmur
❄️|Kar tanesi|kar kış soğuk
⛄|Kardan adam|kar kış
💧|Damla|su
🌊|Dalga|deniz su
`;

const FOOD = `
🍏|Yeşil elma|elma meyve
🍎|Kırmızı elma|elma meyve
🍐|Armut|meyve
🍊|Mandalina|portakal meyve
🍋|Limon|meyve
🍌|Muz|meyve
🍉|Karpuz|meyve yaz
🍇|Üzüm|meyve
🍓|Çilek|meyve
🍒|Kiraz|meyve
🍑|Şeftali|meyve
🥭|Mango|meyve
🍍|Ananas|meyve
🥝|Kivi|meyve
🍅|Domates|sebze
🍆|Patlıcan|sebze
🥦|Brokoli|sebze
🥒|Salatalık|sebze hıyar
🌶️|Acı biber|biber
🌽|Mısır|
🥕|Havuç|sebze
🧄|Sarımsak|
🧅|Soğan|
🥔|Patates|
🍞|Ekmek|
🧀|Peynir|kahvaltı
🥚|Yumurta|kahvaltı
🍳|Tavada yumurta|kahvaltı
🥞|Pankek|krep kahvaltı
🍗|Tavuk budu|tavuk et
🍖|Kemikli et|et
🌭|Sosisli sandviç|sosis
🍔|Hamburger|
🍟|Patates kızartması|
🍕|Pizza|
🥪|Sandviç|
🥙|Dürüm|döner
🥗|Salata|
🍝|Spagetti|makarna
🍜|Çorba kasesi|çorba erişte
🍲|Tencere yemeği|yemek
🍛|Pilav ve köri|pilav
🍚|Pilav|
🍦|Külah dondurma|dondurma
🍨|Kasede dondurma|dondurma
🍩|Halka tatlı|donut
🍪|Kurabiye|
🎂|Doğum günü pastası|pasta doğum günü
🍰|Dilim pasta|pasta tatlı
🧁|Kek|tatlı
🍫|Çikolata|tatlı
🍬|Şeker|tatlı
🍭|Lolipop|şeker
🍯|Bal kavanozu|bal
🍼|Biberon|bebek süt
🥛|Bir bardak süt|süt
☕|Sıcak içecek|kahve çay
🍵|Çay fincanı|çay
🧃|Meyve suyu kutusu|meyve suyu
🥤|Pipetli bardak|içecek kola
🍽️|Çatal bıçak ve tabak|yemek
🍴|Çatal ve bıçak|yemek
🥄|Kaşık|
`;

const OBJECTS = `
⚽|Futbol topu|futbol maç top
🏀|Basketbol|top
🎾|Tenis|top
🏐|Voleybol|top
🏓|Masa tenisi|ping pong
🏆|Kupa|ödül şampiyon
🥇|Birincilik madalyası|altın birinci
🥈|İkincilik madalyası|gümüş ikinci
🥉|Üçüncülük madalyası|bronz üçüncü
🏅|Spor madalyası|madalya
🎯|Tam isabet|hedef
🎮|Oyun kumandası|oyun
🎲|Zar|oyun
🧩|Yapboz parçası|bulmaca
♟️|Satranç piyonu|satranç
🎨|Ressam paleti|resim sanat
🎭|Sahne sanatları|tiyatro
🎤|Mikrofon|şarkı
🎧|Kulaklık|müzik
🎵|Müzik notası|müzik
🎶|Müzik notaları|müzik şarkı
🎹|Piyano tuşları|müzik piyano
🎸|Gitar|müzik
🥁|Davul|müzik
🎬|Klaket|film
🎉|Parti konfetisi|kutlama tebrik parti
🎊|Konfeti topu|kutlama
🎈|Balon|parti
🎁|Paketlenmiş hediye|hediye
🎓|Mezuniyet kepi|mezun okul
📚|Kitaplar|ders kitap okul
📖|Açık kitap|kitap okumak
📝|Not|yazı ödev
✏️|Kurşun kalem|kalem
🖊️|Tükenmez kalem|kalem
🖍️|Pastel boya|boya
📏|Cetvel|
✂️|Makas|
📌|Raptiye|
📎|Ataç|
📅|Takvim|tarih
📋|Pano|liste
📁|Dosya klasörü|klasör
📊|Çubuk grafik|grafik
📈|Yükselen grafik|grafik artış
💻|Dizüstü bilgisayar|bilgisayar
🖥️|Masaüstü bilgisayar|bilgisayar
⌨️|Klavye|bilgisayar
🖱️|Bilgisayar faresi|fare
📱|Cep telefonu|telefon
☎️|Telefon|
📞|Telefon ahizesi|telefon ara
📷|Fotoğraf makinesi|kamera fotoğraf
📺|Televizyon|
🔋|Pil|batarya
🔌|Elektrik fişi|priz
💡|Ampul|fikir
⏰|Çalar saat|alarm saat
⌛|Kum saati|zaman
⏳|Akan kum saati|zaman bekle
⌚|Kol saati|saat
🔑|Anahtar|
🔒|Kilit|kilitli
🔓|Açık kilit|kilit
🔔|Zil|bildirim
🔕|Üstü çizili zil|sessiz
📣|Megafon|duyuru
✉️|Zarf|mektup posta
📧|E-posta|posta
📦|Paket|kargo kutu
🏠|Ev|
🏫|Okul|
🏥|Hastane|
🚗|Otomobil|araba
🚌|Otobüs|servis
🚲|Bisiklet|
✈️|Uçak|yolculuk
🚀|Roket|uzay
⛵|Yelkenli|tekne
💰|Para torbası|para
💳|Kredi kartı|kart
🛒|Alışveriş arabası|alışveriş
🧸|Oyuncak ayı|oyuncak
⚙️|Dişli|ayar
🔧|İngiliz anahtarı|tamir
🔨|Çekiç|tamir
🧪|Deney tüpü|deney kimya
🔬|Mikroskop|bilim
💊|İlaç|hap
🩹|Yara bandı|
🧹|Süpürge|temizlik
`;

const SYMBOLS = `
❤️|Kırmızı kalp|kalp aşk sevgi
🧡|Turuncu kalp|kalp
💛|Sarı kalp|kalp
💚|Yeşil kalp|kalp
💙|Mavi kalp|kalp
💜|Mor kalp|kalp
🖤|Siyah kalp|kalp
🤍|Beyaz kalp|kalp
🤎|Kahverengi kalp|kalp
💔|Kırık kalp|kalp üzgün ayrılık
❣️|Ünlem kalp|kalp
💕|İki kalp|kalp aşk
💞|Dönen kalpler|kalp aşk
💓|Atan kalp|kalp
💗|Büyüyen kalp|kalp
💖|Parlayan kalp|kalp
💘|Oklu kalp|kalp aşk
💝|Kurdeleli kalp|kalp hediye
💯|Yüz puan|tam mükemmel
💢|Öfke sembolü|öfke
💥|Çarpışma|patlama
💫|Baş döndüren yıldız|yıldız
💦|Ter damlaları|su
💨|Toz bulutu|hız
💬|Konuşma balonu|mesaj sohbet
💭|Düşünce balonu|düşünme
💤|Uyku sembolü|uyku zzz
✅|Yeşil onay kutusu|tamam onay doğru evet
✔️|Onay işareti|tamam doğru
❌|Çarpı işareti|hayır yanlış iptal
➕|Artı|ekle topla
➖|Eksi|çıkar
❓|Kırmızı soru işareti|soru
❗|Kırmızı ünlem işareti|ünlem dikkat önemli
‼️|Çift ünlem işareti|ünlem
⁉️|Ünlem ve soru işareti|ünlem soru
⚠️|Uyarı|dikkat tehlike
⛔|Giriş yasak|yasak dur
🚫|Yasak|
♻️|Geri dönüşüm|
🔴|Kırmızı daire|
🟠|Turuncu daire|
🟡|Sarı daire|
🟢|Yeşil daire|
🔵|Mavi daire|
🟣|Mor daire|
⚫|Siyah daire|
⚪|Beyaz daire|
⬆️|Yukarı ok|ok
⬇️|Aşağı ok|ok
⬅️|Sola ok|ok
➡️|Sağa ok|ok
🔄|Yenileme okları|yenile tekrar
🆗|OK düğmesi|tamam
🆘|SOS düğmesi|yardım imdat
ℹ️|Bilgi|
🔊|Yüksek sesli hoparlör|ses
🔇|Kapalı hoparlör|sessiz ses
📍|Konum iğnesi|konum yer
☮️|Barış simgesi|barış
`;

function parse(block) {
  return block
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [char, name, keywords = ''] = line.split('|');
      return { char, name, keywords: keywords.split(/\s+/).filter(Boolean) };
    });
}

function category(id, name, icon, block) {
  return { id, name, icon, emojis: parse(block) };
}

export const CATEGORIES = [
  category('yuzler', 'Yüzler', '😀', FACES),
  category('insanlar', 'Eller ve insanlar', '👋', PEOPLE),
  category('doga', 'Hayvanlar ve doğa', '🐶', NATURE),
  category('yiyecek', 'Yiyecek ve içecek', '🍎', FOOD),
  category('nesneler', 'Etkinlik ve nesneler', '⚽', OBJECTS),
  category('semboller', 'Semboller', '❤️', SYMBOLS),
];

export const ALL_EMOJI = CATEGORIES.flatMap((c) => c.emojis);
