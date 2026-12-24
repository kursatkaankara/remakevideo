# RemakeVideo

Ders videosunun bağlantısını yapıştırırsın, uygulama aynı konuyu öğrenmesi daha kolay yeni bir video olarak baştan anlatır. macOS 13 ve sonrası, Apple silicon ve Intel.

**İndir:** [Releases](https://github.com/kursatkaankara/remakevideo/releases) sayfasında Mac’ine uygun DMG dosyası bulunur. Her sürümde o sürümün ürettiği örnek ders de vardır (`Ornek-ders.mp4`).

## Kurulum

1. DMG’yi aç, RemakeVideo’yu Uygulamalar klasörüne sürükle.
2. Uygulama Apple’a onaylatılmadığı için macOS ilk açılışta engeller. Terminal’de bir kez şunu çalıştır:

   ```bash
   xattr -dr com.apple.quarantine /Applications/RemakeVideo.app
   ```

   Terminal yerine Sistem Ayarları → Gizlilik ve Güvenlik bölümündeki “Yine de Aç” düğmesi de olur.
3. Uygulamanın ilk ekranında **Claude Code’u kur** düğmesine, ardından **Tarayıcıda giriş yap** düğmesine bas ve Claude hesabınla izin ver. Bir kez yeter.

Yeni sürümler uygulamanın içinden tek tıkla kurulur.

## Seçenekler

| Seçenek | Ne yapar |
|---|---|
| Hızlı tekrar | 3–15 dakikada en önemli fikirleri hatırlatır ve yoklar |
| Özlü ders | Tam ama dolgusuz bir ders, orijinalin yaklaşık üçte biri |
| Tam yeniden anlatım | Videodaki her şeyi daha iyi bir sırayla yeniden anlatır |
| Sıfırdan anlat | Ön bilgi varsaymaz, benzetmelerle ve küçük adımlarla ilerler |
| Sınav provası | Soru çözerek öğretir: önce sen dene, sonra çözümü gör |

Seviye, anlatım dili (12 dil), ses, hız ve görünüm ayarlanabilir. Claude’a “şu kısmı biliyorum, buna ağırlık ver” gibi bir not da bırakabilirsin.

## Öğrenmeyi ne artırıyor?

- **Hatırlama:** Video soru sorduğunda durur, sen yanıtlayınca devam eder. Bitince kısa bir sınav çözersin.
- **Aralıklı tekrar:** Kartlar, unutmaya yakın olduğun gün karşına çıkar (FSRS). Anki’ye de aktarılabilir.
- **Çözümlü örnek:** Adımlar teker teker, nedeniyle birlikte açılır.
- **Eş zamanlı anlatım:** Ekranda yalnızca o an söylenen şey belirir ve vurgulanır.
- **Yanılgı çürütme:** Sık yapılan hata açıkça gösterilir ve neden yanlış olduğu anlatılır.
- **Düzeltme:** Orijinal videodaki hatalar bulunur, derste doğrusu anlatılır ve ayrıca listelenir.

Beğenmediğin sahneyi bir cümleyle tarif edip yalnızca onu yeniden yazdırabilirsin.

## Nasıl çalışır?

1. **yt-dlp** videoyu ve altyazıyı alır. Altyazı yoksa konuşma Mac’inde yazıya dökülür.
2. Slayt ve tahta değişimleri bulunur, önemli kareler seçilir.
3. **Claude** ders planını kurar, sahneleri yazar, çizilen sahneye bakıp hatalı olanı düzeltir.
4. Anlatım Mac’inde ya da istersen **ElevenLabs** ile seslendirilir, sahneler çizilir ve **ffmpeg** ile MP4 olur.

Video, ses ve konuşma tanıma Mac’inde işlenir. Claude’a yalnızca konuşma metni ve seçilen kareler gider. Anlatıcı olarak ElevenLabs sesi seçersen anlatım metni ElevenLabs’e de gönderilir.

### ElevenLabs ile seslendirme

Ayarlar → Seslendirme bölümüne ElevenLabs API anahtarını ekle; hesabındaki sesler anlatıcı listesinde görünür. Hazır bir dersi de “Ses ve görünüm” menüsünden yeni sesle yeniden seslendirebilirsin. Kullanım ElevenLabs kredinden düşer; konuşma hızını değiştirmek yeniden kredi harcamaz.

### Claude bağlantısı

Uygulama, Mac’ine kurulu Claude Code programını kullanır. Oturumu o program açar, RemakeVideo hesap bilgini hiç görmez. İstersen bunun yerine bir Claude API anahtarı girebilirsin; anahtar macOS Anahtar Zinciri ile şifrelenir. Uygulamayı başkalarına dağıtacaksan onların kendi API anahtarını kullanması gerekir.

## Geliştirme

```bash
npm ci
npm run vendor   # ffmpeg'i derler, yt-dlp'yi indirir (Xcode araçları; Intel'de nasm gerekir)
npm run dev
```

`npm test` birim testlerini, `npm run dist` paketlemeyi çalıştırır.

Her kod değişikliğinde GitHub Actions uygulamayı iki işlemci türü için de derler, paketlenmiş uygulamayla örnek dersi baştan sona ürettirir, kendi kendini güncellemeyi dener ve yeni sürümü Releases altında yayımlar. Ana dal dışındaki dallar ön sürüm olarak çıkar.

Apple Developer hesabın varsa `CSC_LINK`, `CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` ve `APPLE_TEAM_ID` sırlarını eklemen yeterli: sürümler imzalı ve onaylı çıkar, 2. adım gerekmez.

## Lisans

Kaynak kod MIT. Birlikte gelen yazılımlar için [THIRD-PARTY.md](THIRD-PARTY.md).

İndirdiğin videoların telif hakkı sahiplerine aittir. Oluşturduğun dersleri kişisel çalışman için kullan.
