# Internet Video Download Assistant v2.1 (IDM Tarzı Tarayıcı Video İndiricisi)

**Internet Video Download Assistant**, web sayfalarında ve video platformlarında izlediğiniz videoları **Internet Download Manager (IDM)** benzeri bir deneyimle otomatik olarak tespit eden, yüksek hızda ve tek tıkla indirmenizi sağlayan modern bir **Manifest V3** tarayıcı eklentisidir.

Google Chrome, Microsoft Edge, Brave, Opera, Vivaldi ve Arc dahil tüm **Chromium tabanlı tarayıcılarda** ve **Apple Safari (macOS & iOS/iPadOS)** üzerinde harici hiçbir yazılıma (`ffmpeg` vb.) ihtiyaç duymadan %100 yerel olarak çalışır.

---

## 🆕 Sürüm 2.1 ile Gelen Yenilikler

- **🎬 Tam Kapsamlı YouTube İndirme Desteği (`YouTubeService`):**
  - Standart videolar (`watch`), **YouTube Shorts**, gömülü oynatıcılar (`embed`), canlı yayınlar (`live`) ve sayfa yenilenmeden yapılan geçişlerde (`SPA`) tüm kalite seçeneklerini (**1080p60, 1080p Full HD, 720p60, 720p HD, 480p, 360p, 240p**) otomatik yakalar.
  - Yalnızca ses indirmek isteyenler için doğrudan **M4A (`128 kbps AAC`)** ses seçeneği ve çok dilli **WebVTT (`.vtt`) altyazı** indirme desteği sunar.
  - Paralel `Range` parça indirme mimarisiyle tek bağlantılı hız kısıtlamalarına ve `HTTP 403` kesintilerine takılmadan tam hızda indirir.
- **🧩 Tarayıcı İçi Standart MP4 & M4A Birleştirici (`Mp4Muxer`):**
  - Harici hiçbir programa gerek duymadan, ayrı gelen görüntü (`video/mp4`) ve ses (`audio/mp4`) akışlarını tarayıcı belleğinde birleştirir.
  - Parçalı DASH (`fMP4`) akışlarını tam standart **Progressive Fast-Start `.mp4` (`isom`)** ve **`.m4a`** konteynerine (`stts`, `ctts`, `stss`, `stsc`, `stsz`, `stco`/`co64` örnek tablolarıyla) dönüştürür; Windows Media Player, Filmler ve TV, QuickTime, VLC, iOS/macOS ve kurgu yazılımlarında ileri-geri sarma ve ses sorunu olmadan doğrudan oynatılır.
  - `#EXT-X-MAP` (`CMAF / fMP4`) tabanlı modern HLS yayınlarını otomatik algılayarak `.ts` yerine standart `.mp4` olarak kaydeder.
- **🍎 macOS ve iOS (iPhone / iPad) Safari Desteği:**
  - Hazır Multiplatform Xcode projesi (`safari/`), dokunmatik sürüklenebilir yüzen buton, çentik uyumlu (`safe-area`) mobil arayüz ve iOS yerel indirme geri dönüşü eklendi.
- **⚡ Hızlı Güç ve Yüzen Buton Kontrolleri:**
  - Açılır penceredeki güç düğmesiyle eklentiyi tek tıkla duraklatıp etkinleştirme ve video üzerindeki yüzen indirme butonunu kalıcı olarak gizleyip açabilme desteği.

---

## 🚀 Sürüm 2.0 Temel Mimari Özellikleri

- **🏗️ SOLID Prensiplerine Dayalı Modüler Mimari:** `MediaClassifier`, `MediaSnifferService`, `YouTubeService`, `DownloadService`, `HeaderRuleService`, `StorageService`, `StreamDownloadEngine` ve `Mp4Muxer` katmanları.
- **🔄 Arka Planda Kesintisiz İndirme (Offscreen Engine):** İndirmeyi başlattıktan sonra popup kapatılsa veya başka sekmeye geçilse bile indirme arka planda devam eder; eklenti rozetinde ve video üzerindeki butonda canlı yüzde (`%0 -> %100`) gösterilir.
- **✕ Anlık İndirme İptali:** Devam eden indirmeleri `AbortController` desteğiyle tek tıkla anında durdurma ve temizleme.
- **🛡️ Güvenli Ağ Koruma Kalkanı:** YouTube, Google, Netflix gibi servislerin bağlantısına müdahale etmeyen, yalnızca gerekli harici medya CDN alan adlarına özel çalışan akıllı `Declarative Net Request` (DNR) motoru.
- **🎬 Sesli Mini Önizleme Oynatıcısı:** İndirmeden önce videoyu (YouTube'da ayrı ses kanalını eşzamanlı senkronize ederek) açılır pencere içinde anında izleme imkanı.
- **🔒 %100 Yerel ve Gizlilik Odaklı:** Hiçbir veri üçüncü taraf sunuculara gönderilmez; tüm akış analizi ve MP4 birleştirme işlemleri doğrudan tarayıcınızda gerçekleşir.

---

## 🌐 Desteklenen Tarayıcılar ve Platformlar

| Tarayıcı / Platform | Uyumluluk | Kurulum / Ortam |
|---|---|---|
| **Google Chrome (Windows, Mac, Linux)** | ✅ %100 Uyumlu | `chrome://extensions` |
| **Microsoft Edge (Windows, Mac)** | ✅ %100 Uyumlu | `edge://extensions` |
| **Brave Browser (Windows, Mac, Linux)** | ✅ %100 Uyumlu | `brave://extensions` |
| **Opera / Opera GX / Vivaldi / Arc** | ✅ %100 Uyumlu | Uzantılar menüsü |
| **Apple Safari (macOS 15.4+)** | ✅ %100 Uyumlu | Safari Web Extension (`safari/`) |
| **Apple Safari (iOS / iPadOS 15+)** | ✅ %100 Uyumlu | iOS Safari Uzantısı (iPhone / iPad) |
| **Orion Browser (iOS / iPadOS)** | ✅ %100 Uyumlu | Doğrudan Chrome uzantı modu |

> 🍎 **Mac ve iOS Cihazlar İçin:** Detaylı kurulum ve Xcode derleme adımları için [SAFARI_MAC_IOS_GUIDE.md](SAFARI_MAC_IOS_GUIDE.md) rehberini inceleyebilirsiniz.

---

## 🛠️ Kurulum Kılavuzu (Adım Adım)

Eklenti standart Manifest V3 yapısında olduğu için Chromium tarayıcılarda herhangi bir derleme (`build`) adımı gerektirmeden doğrudan klasör olarak yüklenebilir:

### 1. Google Chrome / Brave / Opera İçin Kurulum
1. Tarayıcınızın adres çubuğuna `chrome://extensions` (Brave için `brave://extensions`) yazıp Enter'a basın.
2. Sağ üst köşedeki **"Geliştirici modu" (Developer mode)** anahtarını açın.
3. Sol üstteki **"Paketlenmemiş öğe yükle" (Load unpacked)** butonuna tıklayın.
4. Bu projenin bulunduğu klasörü (`internet-download-assistant`) seçin.
5. Eklenti simgesini araç çubuğuna sabitleyerek hemen kullanmaya başlayabilirsiniz.

### 2. Microsoft Edge İçin Kurulum
1. Adres çubuğuna `edge://extensions` yazın.
2. Sol menüden **"Geliştirici Modu"** anahtarını etkinleştirin.
3. **"Paketlenmemiş öğeyi yükle"** butonuna tıklayıp proje klasörünü seçin.

---

## 📖 Kullanım Rehberi

1. **Yüzen IDM Butonu ile Tek Tıkla İndirme:**
   - Herhangi bir web sitesinde veya YouTube'da video oynatmaya başladığınızda oynatıcının sağ üst köşesinde **[ ⬇ Videoyu İndir ]** butonu belirir.
   - Tıkladığınızda en uygun yüksek kalite (örneğin YouTube'da **1080p Full HD Ses + Görüntü MP4**) arka planda otomatik indirilir ve ilerleme yüzdesi canlı olarak gösterilir.
2. **Açılır Pencere (Popup) ile Kalite ve Format Seçimi:**
   - Araç çubuğundaki eklenti simgesine tıkladığınızda mevcut tüm çözünürlükler, kesin dosya boyutları, ses (`M4A`) ve altyazı (`VTT` / `SRT`) seçenekleri listelenir.
   - Tekil olarak **İndir** butonuna basabilir veya birden fazla öğeyi işaretleyip **Seçilenleri İndir** ile toplu indirebilirsiniz.
   - **Önizle (▶)** ile videoyu indirmeden kontrol edebilir, **Kopyala** ile doğrudan akış adresini panoya alabilirsiniz.
3. **Hızlı Kontroller ve Ayarlar:**
   - Popup üst çubuğundaki **Güç** düğmesinden eklentiyi geçici olarak kapatabilir, **Ekran** düğmesinden video üzerindeki yüzen butonu gizleyip açabilirsiniz.

---

## 🧪 Geliştirme ve Test Komutları

Birim testlerini çalıştırmak ve Safari Xcode kaynak paketini senkronize etmek için Node.js (v18+) ile aşağıdaki komutları kullanabilirsiniz:

```bash
# Tüm birim testlerini çalıştır (YouTube, Mp4Muxer, HLS, Sniffer, DNR kuralları)
npm test

# Web uzantısı dosyalarını Safari Xcode projesine senkronize et
npm run build:safari
```

---

## 📁 Proje Dosya Yapısı

```text
internet-download-assistant/
├── manifest.json                         # Manifest V3 yapılandırması (v2.1.0)
├── package.json                          # Test ve Safari senkronizasyon betikleri
├── background/
│   ├── service-worker.js                 # Arka plan orkestrasyonu ve mesajlaşma
│   └── services/
│       ├── DownloadService.js            # İndirme yönlendirme ve aktif medya çözümleyici
│       ├── HeaderRuleService.js          # Hedef CDN odaklı güvenli DNR başlık motoru
│       ├── MediaClassifier.js            # Format, MIME, boyut ve dosya adı sınıflandırıcı
│       ├── MediaSnifferService.js        # Pasif ağ medya ve HLS yakalayıcı
│       ├── StorageService.js             # Sekme bazlı oturum önbelleği ve rozet yönetimi
│       └── YouTubeService.js             # YouTube video, ses, canlı yayın ve altyazı çıkarıcı
├── content/
│   ├── content.js                        # Sayfa içi giriş noktası ve YouTube SPA dinleyicisi
│   ├── modules/
│   │   ├── DomMediaScanner.js            # HTML5 <video>, <audio>, <track> tarayıcı
│   │   ├── PlayerLocator.js              # Evrensel video oynatıcı konumlandırıcı
│   │   └── VideoOverlayPresenter.js      # Sürüklenebilir IDM yüzen indirme butonu
│   └── styles/
│       └── video-overlay.css             # Yüzen buton ve bildirim (toast) stilleri
├── offscreen/
│   ├── offscreen.html                    # Kalıcı arka plan akış birleştirme dökümanı
│   └── offscreen.js                      # Offscreen indirme görev yöneticisi
├── popup/
│   ├── popup.html                        # Açılır pencere arayüzü
│   ├── popup.css                         # Minimalist koyu tema ve mobil uyumlu stiller
│   ├── popup.js                          # Medya kartları, sesli önizleme ve durum yönetimi
│   └── services/
│       ├── Mp4Muxer.js                   # Tarayıcı içi Progressive Fast-Start MP4/M4A birleştirici
│       └── StreamDownloadEngine.js       # Paralel Range ve HLS/M3U8 parça indirme motoru
├── hls-downloader/                       # Tam ekran HLS / M3U8 akış konsolu
├── options/                              # Eklenti ayarlar sayfası
├── safari/                               # macOS ve iOS için hazır Multiplatform Xcode projesi
├── scripts/
│   └── sync-safari.js                    # Safari kaynak senkronizasyon aracı
├── tests/                                # Node.js otomatik birim testleri (33 test)
├── icons/                                # 16, 32, 48, 128 px uzantı ikonları
├── CHROMEWEBSTORE.md                     # Mağaza yayınlama, izin gerekçeleri ve sürüm geçmişi
├── SAFARI_MAC_IOS_GUIDE.md               # macOS ve iOS kurulum kılavuzu
└── README.md                             # Proje dokümantasyonu
```

---

## 🛡️ Yasal ve Teknik Not

- Bu eklenti yalnızca kullanıcının erişim izni bulunan açık web akışlarını, eğitim materyallerini ve standart HTML5 medya içeriklerini kişisel kullanım amacıyla çevrimdışı kaydetmesine yardımcı olur.
- DRM (Widevine / FairPlay / PlayReady EME) ile şifrelenmiş abonelik platformu içerikleri (Netflix, Disney+, Spotify vb.) tarayıcı güvenlik standartları gereği şifreli iletildiği için indirilemez.
