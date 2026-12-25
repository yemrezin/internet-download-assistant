# Chrome Web Store & Edge Add-ons Listing — Internet Video Download Assistant

> Last Updated: 2026-12-25

## Store Listing

**Extension Name** [REQUIRED]
Internet Video Download Assistant

**Short Description** [REQUIRED]
IDM tarzı yüzen buton ve açılır pencere ile web sayfalarındaki videoları, sesleri ve altyazıları yüksek kalitede tek tıkla indirin.

**Detailed Description** [REQUIRED]
Internet Video Download Assistant, web sayfalarında izlediğiniz videoları Internet Download Manager (IDM) tarzında otomatik olarak tespit eden ve tek tıkla cihazınıza kaydetmenizi sağlayan hızlı, sade ve güvenli bir tarayıcı eklentisidir.

ÖNE ÇIKAN ÖZELLİKLER:
• IDM Tarzı Yüzen İndirme Butonu: Sayfada bir video oynatıldığında oynatıcının sağ üst köşesinde "Videoyu İndir" butonu belirir; tek tıkla indirmeyi başlatır ve canlı ilerleme yüzdesini gösterir.
• Çoklu Kalite, Ses ve Altyazı Seçimi: Mevcut tüm çözünürlükleri (1080p Full HD, 720p HD, 480p, 360p vb.), yalnızca ses (M4A / MP3) ve altyazı (VTT / SRT) seçeneklerini kesin dosya boyutlarıyla listeler.
• Standart MP4 ve Parçalı Yayın Desteği: Ayrı ses ve görüntü akışlarını veya parçalı yayınları (HLS / M3U8) ek bir programa ihtiyaç duymadan tüm medya oynatıcılarla uyumlu tek bir video dosyası olarak kaydeder.
• Kesintisiz Arka Plan İndirmesi: İndirmeyi başlattıktan sonra açılır pencereyi kapatsanız veya başka sekmeye geçseniz bile indirme arka planda devam eder; dilediğiniz an tek tıkla iptal edebilirsiniz.
• Mini Sesli Önizleme: İndirmeden önce doğru medyayı seçtiğinizden emin olmak için açılır pencere içinde anında önizleme yapabilirsiniz.
• Hızlı Kontrol Anahtarları: Eklentiyi veya video üzerindeki yüzen butonu dilediğiniz zaman tek tıkla kapatıp açabilirsiniz.
• %100 Yerel ve Gizlilik Odaklı: Hiçbir gezinme veriniz üçüncü taraf sunuculara gönderilmez; tüm işlemler doğrudan tarayıcınız içinde yerel olarak gerçekleşir.

NASIL KULLANILIR?
1. İzlemek istediğiniz videonun bulunduğu web sayfasını açın.
2. Videonun sağ üst köşesinde beliren "Videoyu İndir" butonuna tıklayarak anında indirin veya araç çubuğundaki eklenti simgesine tıklayarak istediğiniz kaliteyi seçin.
3. İndirme tamamlandığında dosya otomatik olarak tarayıcınızın varsayılan indirme klasörüne kaydedilir.

**Category** [REQUIRED]
Productivity

**Single Purpose** [REQUIRED]
Web sayfalarında oynatılan video, ses ve altyazı akışlarını tespit ederek kullanıcının seçtiği kalitede yerel cihazına indirmesini sağlar.

**Primary Language** [REQUIRED]
Turkish

## Graphics & Assets

| Asset | Dimensions | Status | Filename |
|---|---|---|---|
| Store Icon [REQUIRED] | 128×128 PNG | ✅ Ready | `icons/icon-128.png` |
| Small Icon | 48×48 PNG | ✅ Ready | `icons/icon-48.png` |
| Action Icon | 32×32 PNG | ✅ Ready | `icons/icon-32.png` |
| Mini Icon | 16×16 PNG | ✅ Ready | `icons/icon-16.png` |

## Permissions Justification

| Permission | Type | Justification |
|---|---|---|
| `downloads` | permissions | Kullanıcının seçtiği video, ses ve altyazı dosyalarını tarayıcının yerel indirme yöneticisi aracılığıyla diske kaydetmek için gereklidir. |
| `storage` | permissions | Sekme bazlı tespit edilen medya listesini geçici oturum belleğinde tutmak ve kullanıcının eklenti/yüzen buton tercihlerini kaydetmek için gereklidir. |
| `tabs` | permissions | Aktif sekmenin adresini ve başlığını okuyarak doğru medya listesini göstermek ve sekme geçişlerinde araç çubuğu rozet sayacını güncellemek için gereklidir. |
| `webRequest` | permissions | Sayfada yüklenen video, ses ve HLS/M3U8 yayın akışlarını ağ yanıt başlıkları üzerinden pasif olarak tespit etmek için gereklidir. |
| `webRequestExtraHeaders` | permissions | Bazı medya sunucularının indirme sırasında doğruladığı Referer ve Origin başlıklarını doğru şekilde okuyabilmek için gereklidir. |
| `scripting` | permissions | Kullanıcı sayfayı taradığında veya dinamik video oynatıcılarında mevcut kalite ve altyazı seçeneklerini çözümlemek için gereklidir. |
| `declarativeNetRequest` | permissions | Hotlink korumalı harici medya CDN sunucularından parçalı video indirilirken yalnızca hedef CDN alan adına geçerli Referer başlığını eklemek için gereklidir. |
| `offscreen` | permissions | Kullanıcı eklenti penceresini kapattığında dahi parçalı video indirme ve ses-görüntü birleştirme işleminin arka planda kesintisiz tamamlanması için gereklidir. |
| `<all_urls>` | host_permissions | Kullanıcının ziyaret ettiği herhangi bir haber, eğitim veya video sitesindeki medya akışlarını tespit edip indirebilmesi için gereklidir. |

## Privacy & Data Use

### Data Collection

**Does the extension collect user data?** No.

### Data Use Certification
- [x] Data is NOT sold to third parties
- [x] Data is NOT used for purposes unrelated to the extension's core functionality
- [x] Data is NOT used for creditworthiness or lending purposes

## Distribution

**Visibility**: Public  
**Regions**: All regions  
**Pricing**: Free  

## Version History

| Version | Date | Changes | Status |
|---|---|---|---|
| 2.1.0 | 2026-12-25 | YouTube tam kalite (1080p60/1080p/720p/480p/360p), M4A ses ve VTT altyazı desteği; tüm oynatıcılarla uyumlu Progressive Fast-Start MP4/M4A birleştirici; fMP4 HLS otomatik MP4 kaydı; macOS/iOS Safari uyumluluğu ve güç/yüzen buton kontrolleri. | Ready |
| 2.0.0 | 2026-09-08 | Modüler SOLID mimari, arka plan kesintisiz Offscreen indirme motoru, anlık iptal seçeneği, güvenli CDN DNR kalkanı ve koyu monokrom arayüz. | Released |
| 1.0.0 | 2026-09-07 | İlk kararlı sürüm: Ağ ve DOM medya tespiti, IDM yüzen buton, HLS/M3U8 indirici, modern açılır pencere. | Released |
