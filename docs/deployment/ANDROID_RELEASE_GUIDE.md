# SERPENTIS — Android Release Build & Signing Guide (Phase 7 R8 Verified)

**Application ID:** `com.serpentis.app`  
**Version:** `versionCode 1`, `versionName "1.0"`  
**SDK Targets:** `minSdkVersion 24`, `compileSdkVersion 36`, `targetSdkVersion 36`, `buildToolsVersion "36.0.0"`, `ndkVersion "27.1.12297006"`  
**Architecture Flags:** `newArchEnabled=true`, `hermesEnabled=true`, ABIs `armeabi-v7a,arm64-v8a,x86,x86_64`

---

## 1. Release Hardening Summary

1. **Removed Debug Signing Fallback from Release Builds:**
   - `mobile/android/app/build.gradle` no longer uses `signingConfigs.debug` for `buildTypes.release`.
   - When signing properties are absent, `assembleRelease` produces `app-release-unsigned.apk` and `bundleRelease` produces an unsigned `app-release.aab` rather than misleadingly signing release artifacts with `debug.keystore`.
2. **Enforced HTTPS-Only Network Policy in Release:**
   - `buildTypes.release` sets `manifestPlaceholders = [usesCleartextTraffic: "false"]`.
   - `mobile/src/config/env.ts` validates `BuildConfig.API_BASE_URL` at startup (`validateProductionApiUrl`) and refuses HTTP, `localhost`, `10.0.2.2`, RFC1918 LAN IPs, or empty URLs.
3. **Android 13+ Notification Permission & Channels:**
   - `<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />` in `AndroidManifest.xml`, runtime prompt helper `mobile/src/utils/notificationPermission.ts`, and Android O+ channel initialization in `SerpentisNotificationModule.kt` (`serpentis_sos`, `serpentis_alerts`, `serpentis_general`).
4. **ProGuard / R8 Keep Rules (`-PENABLE_PROGUARD=true`):**
   - `mobile/android/app/proguard-rules.pro` protects `SerpentisConfigModule`, `SerpentisNotificationModule`, `SerpentisConfigPackage`, `@ReactMethod` bridges, MapLibre, OkHttp/Okio, `io.socket.**`, Keychain/Conceal (`com.facebook.crypto.**`), Reanimated, Worklets, Gesture Handler, Screens, SVG, AsyncStorage, Geolocation, ImagePicker, and SafeAreaContext.

---

## 2. Verified Phase 7 R8 Release Artifacts (Unsigned)

Built with `-PENABLE_PROGUARD=true -PSERPENTIS_API_URL=https://serpentis-api.onrender.com/api --no-daemon`:

| Build Variant | Output Path | Size (Bytes) | SHA-256 Checksum | Signing Status |
| :--- | :--- | :--- | :--- | :--- |
| **Release APK (R8, Unsigned)** | `mobile/android/app/build/outputs/apk/release/app-release-unsigned.apk` | `131,237,394` | `BA37BF50AF1710D6BE7C5E954061F999BEFC4A7742AF66491DD600EED50E975D` | **Unsigned (requires upload keystore)** |
| **Release AAB (R8, Unsigned)** | `mobile/android/app/build/outputs/bundle/release/app-release.aab` | `78,977,826` | `5FCA7EB81ED4BB862084F34B2AEC7D164F9AFE8ABF2B422CCDF634E1E8415D02` | **Unsigned (`jarsigner -verify`: `jar is unsigned`)** |
| **R8 Mapping File** | `mobile/android/app/build/outputs/mapping/release/mapping.txt` | `23,156,857` | Generated on release build | Retain per Play Console upload |

> **Windows `MAX_PATH` Note:** On Windows hosts, building C++ NDK/Ninja targets from a deeply nested path (e.g., `SERPENTIS.worktrees/...`) can exceed Ninja 1.10.2's 260-character limit on `react-native-reanimated` prefab CMake paths (`build.ninja still dirty after 100 tries`). Build Windows release binaries from a short root directory (e.g., `C:\projects\p7`) or on Linux CI.

---

## 3. Completing Production Signing & Build

### Option A — Generate an Upload Keystore
```powershell
keytool -genkeypair -v -storetype PKCS12 `
  -keystore mobile\android\serpentis-upload-key.keystore `
  -alias serpentis-upload -keyalg RSA -keysize 2048 -validity 10000
```

### Option B — Supply Signing Credentials Securely (Never Commit)
Copy `mobile/android/keystore.properties.example` to `mobile/android/keystore.properties` (excluded via `mobile/android/.gitignore`):
```properties
storeFile=serpentis-upload-key.keystore
storePassword=<YOUR_STORE_PASSWORD>
keyAlias=serpentis-upload
keyPassword=<YOUR_KEY_PASSWORD>
```
Or export `SERPENTIS_UPLOAD_STORE_FILE`, `SERPENTIS_UPLOAD_STORE_PASSWORD`, `SERPENTIS_UPLOAD_KEY_ALIAS`, and `SERPENTIS_UPLOAD_KEY_PASSWORD` in CI/CD environment variables.

### Build Signed Release APK / Play Store AAB with HTTPS Production API URL
```powershell
cd mobile\android
.\gradlew.bat assembleRelease -PENABLE_PROGUARD=true -PSERPENTIS_API_URL=https://serpentis-api.onrender.com/api
# For Google Play Store App Bundle:
.\gradlew.bat bundleRelease -PENABLE_PROGUARD=true -PSERPENTIS_API_URL=https://serpentis-api.onrender.com/api
```

### Verify Signed Release APK / AAB
```powershell
& "$env:LOCALAPPDATA\Android\Sdk\build-tools\36.0.0\apksigner.bat" verify --verbose app\build\outputs\apk\release\app-release.apk
& "$env:JAVA_HOME\bin\jarsigner.exe" -verify -verbose -certs app\build\outputs\bundle\release\app-release.aab
```

---

## 4. Remaining Android Release Blockers
1. **Production Upload Keystore (Owner Action Required):** Both `assembleRelease` and `bundleRelease` succeed cleanly with R8 enabled, producing unsigned release binaries. Play Store readiness cannot be claimed until the project owner supplies a real upload keystore (`keystore.properties` or `SERPENTIS_UPLOAD_*`) and signs/verifies the final `.aab`.
2. **Firebase Cloud Messaging Client Config (`google-services.json`):** Server-side FCM HTTP v1 push dispatch, `/api/notifications/devices*` registration routes, and Android O+ notification channels (`SerpentisNotificationModule`) are implemented. Obtaining real Android registration tokens requires adding the owner's `google-services.json` and wiring Firebase Messaging token acquisition/forwarding into `mobile/src/services/pushNotificationService.ts` (`@react-native-firebase/app` + `@react-native-firebase/messaging`).
