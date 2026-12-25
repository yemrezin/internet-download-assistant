# macOS ve iOS (iPhone/iPad) Kurulum ve Uyumluluk Rehberi

Bu rehber, **Internet Video Download Assistant** projesini Apple ekosisteminde (**Mac**, **iPhone** ve **iPad**) sorunsuz bir şekilde kurup kullanmanız için hazırlanmıştır.

---

## 📱 Desteklenen Apple Platformları ve Tarayıcılar

| Platform | Tarayıcı | Destek Durumu | Çalışma Yöntemi |
|---|---|---|---|
| **Mac (macOS)** | Safari (15.4+) | ✅ Tam Uyumlu | Xcode Safari Web Extension veya Geliştirici Modu |
| **Mac (macOS)** | Chrome, Edge, Brave, Arc, Opera | ✅ %100 Uyumlu | Paketlenmemiş eklenti yükleme (Load Unpacked) |
| **iOS (iPhone/iPad)** | Safari (iOS 15+) | ✅ Tam Uyumlu | Xcode ile cihaza yükleme veya TestFlight / App Store |
| **iOS (iPhone/iPad)** | Orion Browser | ✅ %100 Uyumlu | Doğrudan Chrome eklentisi olarak yükleme (Kodsuz) |

---

## 🛠️ macOS (Mac) Üzerinde Kullanım

### Seçenek 1: Mac Safari İçin Kurulum (Geliştirici Modu ile Doğrudan)

1. **Mac'inizde Safari'yi açın.**
2. Üst menüden **Safari > Ayarlar (Settings) > İleri Düzey (Advanced)** sekmesine gidin.
3. En alttaki **"Web geliştiricileri için özellikleri göster"** (Show features for web developers) seçeneğini işaretleyin.
4. Safari üst menüsünde beliren **Geliştirici (Develop)** menüsünü açın ve **"İmzasız Uzantılara İzin Ver" (Allow Unsigned Extensions)** seçeneğini etkinleştirin (Mac şifrenizi isteyebilir).
5. Projeyi Xcode ile derleyin (Aşağıdaki Xcode adımlarına bakın) veya `safari-web-extension-converter` ile dönüştürün:
   ```bash
   xcrun safari-web-extension-converter ./internet-download-assistant
   ```
6. **Safari > Ayarlar > Uzantılar** sekmesine gidin ve **Internet Video Download Assistant** kutucuğunu işaretleyin.

### Seçenek 2: Mac'te Chrome / Brave / Edge / Arc Kullanımı
Mac bilgisayarınızda Chrome, Edge, Brave veya Arc kullanıyorsanız:
1. `chrome://extensions` sayfasına gidin.
2. Sağ üstten **Geliştirici Modu**'nu açın.
3. **Paketlenmemiş Öğe Yükle** butonuna basarak proje klasörünü seçin. Eklenti anında çalışır.

---

## 📲 iOS (iPhone & iPad) Üzerinde Kullanım

### Yöntem A: Orion Browser ile Anında Kurulum (Mac veya Xcode Gerekmez!)
iOS üzerinde Chrome Web Store eklentilerini doğrudan destekleyen en popüler tarayıcı **Orion**'dur:
1. iPhone veya iPad'inizde App Store'dan **Orion Browser by Kagi** uygulamasını indirin (Ücretsizdir).
2. Orion'da proje klasörünü veya zip dosyasını açıp eklentiyi yükleyin.
3. Eklenti simgesi Orion araç çubuğunda görünecektir; IDM butonu ve indirme motoru dokunmatik ekranla tam uyumlu çalışır.

---

### Yöntem B: Xcode ile iPhone/iPad Safari'ye Yükleme (Resmi Yöntem)

Projeye önceden yapılandırılmış hazır **Multiplatform Xcode Projesi** (`safari/Internet Download Assistant.xcodeproj`) dahil edilmiştir:

1. Proje klasöründeki dosyaları Safari paketine eşitleyin:
   ```bash
   npm run build:safari
   ```
2. Mac'inizde `safari/Internet Download Assistant.xcodeproj` dosyasını **Xcode** ile açın.
3. Hedef cihaz olarak bağlı olan iPhone/iPad'inizi veya bir iOS Simülatörünü seçin.
4. **Signing & Capabilities** sekmesinde ücretsiz Apple ID geliştirici hesabınızı (Personal Team) seçin.
5. **Run (▶)** butonuna basarak uygulamayı iPhone/iPad'inize yükleyin.
6. Cihazınızda:
   - **Ayarlar > Safari > Uzantılar** bölümüne gidin.
   - **Video Download Assistant** seçeneğini etkinleştirin.
   - **Tüm Web Siteleri** için izin düzeyini **"Her Zaman İzin Ver" (Always Allow)** olarak ayarlayın.
7. Safari'de herhangi bir video oynatın; sağ üstteki yüzen indirme butonu veya Safari araç çubuğundaki eklenti simgesinden videoyu doğrudan iOS **Dosyalar (Files)** uygulamasına indirin!

---

## ⚙️ Yapılan Teknik Uyumluluk İyileştirmeleri

1. **Mobil Dokunmatik (Touch Event) Desteği:**
   - Yüzen video indirme butonu mobil ekranlarda parmakla taşınabilmesi için `touchstart`, `touchmove` ve `touchend` desteğine kavuşturuldu.
   - Sayfa kaydırma ile buton sürükleme çakışmasını önleyen `touch-action: none` optimizasyonu eklendi.

2. **iOS `chrome.downloads` Eksikliği için Güvenli İstemci İndirme:**
   - iOS Safari WebExtensions mimarisinde yerel `chrome.downloads` API'si bulunmaz.
   - Sistem bunu otomatik algılar ve dosyaları doğrudan iOS'un yerel indirme istemcisine (`<a download>` / iOS Files paylaşım akışı) iletir.

3. **Safari Offscreen & Progressive MP4/M4A Birleştirme Uyumluluğu:**
   - Safari `chrome.offscreen` dokümanlarını desteklemez.
   - HLS/M3U8 ve YouTube ses+görüntü birleştirme (`Mp4Muxer`) işlemlerinde eklenti Safari ortamını otomatik tanır; indirme ve standart Progressive Fast-Start `.mp4` / `.m4a` üretimini doğrudan popup içerisindeki yerel `StreamDownloadEngine` ile kesintisiz yürütür (QuickTime ve iOS Dosyalar uygulamasıyla %100 uyumludur).

4. **Mobil Uyumlu Açılır Pencere (Responsive Popup):**
   - iPhone ekranlarına (375px - 430px) sığmayan sabit 400px genişlik esnekleştirildi (`max-width: 100vw; min-width: 320px;`).
   - iPhone çentiği ve alt ev çubuğu için güvenli alan (`env(safe-area-inset-bottom)`) boşlukları uygulandı.
   - Dokunmatik için optimize edilmiş 44px minimum tıklama alanları (Apple Human Interface Guidelines) sağlandı.
