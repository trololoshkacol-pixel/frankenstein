# ФРЕНКИНШТЕЙН — мобильное приложение ⚡

Нативный Android-приложение-оболочка для лаборатории «Френкинштейн». В отличие от веб-версии, **не требует сервера**: все «органы» вырезаны в Kotlin и общаются с интерфейсом через JavaScript-мост.

## Как устроено

- **WebView + WebViewAssetLoader** — интерфейс лежит в `assets/`, но отдаётся с origin `https://appassets.androidplatform.net`, поэтому нормально работают Chart.js, Tesseract.js и его воркер.
- **`FrankensteinBridge`** — `@JavascriptInterface`, который принимает вызовы из JS и возвращает JSON через `window.FrankensteinCallback`.
- В Kotlin перенесены все методы веб-сервера: `health`, `organs`, `organ/*`, `qr`, `markdown`, `hash`, `creature`.
- **ZXing** генерирует QR-паспорт существа нативно.
- Публичные API опрашиваются параллельно (8 потоков) с таймаутом; упавший донор не ломает монстра.

## Доноры

Open-source: Android SDK / Kotlin, WebViewAssetLoader (AndroidX WebKit), ZXing, Chart.js, Tesseract.js.
Публичные API: The Cat API, XKCD, Chuck Norris API, Advice Slip, Wikipedia REST, Open-Meteo, Frankfurter, Agify.

## Сборка

Локальная сборка на этом устройстве не работает (aapt2 x86_64 под aarch64), поэтому APK собирается в GitHub Actions:

```bash
cd /root/workspace/frankenstein-android
git add -A && git commit -m "Frankenstein mobile"
git push
gh run watch
gh run download <run-id> -p frankenstein-apk -D /tmp/franken-apk
cp /tmp/franken-apk/frankenstein.apk /sdcard/Download/DSH-Go/frankenstein.apk
```

APK доступан в `app/build/outputs/apk/debug/` после `gradle assembleDebug`.

Минимальная версия Android: 29 (Android 10). Разрешение `INTERNET` объявлено в манифесте.
