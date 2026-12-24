### Kurulum

1. DMG dosyasını aç ve RemakeVideo’yu Uygulamalar klasörüne sürükle.
2. Uygulama Apple’a onaylatılmadığı için macOS ilk açılışta engeller. Terminal’i açıp şu satırı bir kez çalıştır:

   ```bash
   xattr -dr com.apple.quarantine /Applications/RemakeVideo.app
   ```

   Terminal kullanmak istemezsen uygulamayı açmayı dene, sonra Sistem Ayarları → Gizlilik ve Güvenlik bölümünde “Yine de Aç” düğmesine bas.

Sonraki sürümler uygulamanın içinden tek tıkla kurulur, bu adım gerekmez.
