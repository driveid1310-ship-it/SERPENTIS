# SERPENTIS — Final Technical Audit & Evidence Report

- **Reconciled Date:** December 26, 2026
- **GitHub Origin (`main`):** `https://github.com/driveid1310-ship-it/SERPENTIS`
- **Live Backend URL:** `https://serpentis-api.onrender.com`
- **Audit Scope:** Full repository reconciliation after Phases 1–8 (PRs #4–#14), live Render `/health` + `/ready` + `/weather` verification, Android R8/ProGuard `assembleRelease` & `bundleRelease` builds, GitHub Actions CI (`Android Release Build (R8)` + `server` + `mobile` + `repository-hygiene`), and Maestro Android E2E smoke suite.

---

## 1. Project Overview

SERPENTIS is a Smart City, Civic Grievance, Emergency SOS, and Climate Intelligence mobile platform targeting Indian cities with an active pilot zone in **Badlapur, Maharashtra** (Central, East Katrap/Kulgaon/Shirgaon, West Belavali/Manjarli).

- **Core Value:** Unifies citizen issue reporting, community organizing/chat, public services & heritage discovery, and SOS emergency dispatch with an official **CPCB NAQI** air quality computation engine (`Minimum-Three` pollutant & PM rule, strict separation between official station telemetry vs `Modeled Estimate`), WeatherAPI.com + Open-Meteo weather intelligence, interactive 10-layer MapLibre GIS with marker clustering, and multimodal city intelligence assistance.
- **Development Stage:** MVP Phases 1–9 complete (`main` verified locally & in CI) with live Render backend connected to MongoDB Atlas, WeatherAPI, SMTP, and Cloudinary; Android distribution awaits owner upload keystore signing and Firebase client/server credentials (`google-services.json`, `FIREBASE_*`), and Milestones 15–18 remain on the post-MVP roadmap.

---

## 2. Architecture Summary

- **Mobile Client (`mobile/`):** React Native `0.86.0`, React `19.2.3`, TypeScript `5.8.3`, React Navigation `7.x`, `37` screens, `@maplibre/maplibre-react-native` `11.4.1` (clustered 10-layer GIS), `@react-native-community/geolocation` `3.4.0`, `react-native-image-picker` `8.2.1`, `react-native-keychain` `10.0.0`, `socket.io-client` `4.8.4`, Axios (`getApiErrorMessage`), Kotlin native bridges (`SerpentisConfigModule.kt`, `SerpentisNotificationModule.kt`).
- **Backend API (`server/`):** Node.js `>=22.11.0`, Express `5.2.1`, TypeScript `5.9.3`, Mongoose `9.7.4` (`22` models, compound `2dsphere` GeoJSON indexes & TTL caches), Socket.IO `4.8.4` (`JWT` + `tokenVersion` handshake & room membership checks), `jsonwebtoken` + `bcrypt`, `multer` + Cloudinary streaming, `nodemailer` SMTP OTP reset, native RS256 OAuth2 FCM HTTP v1 push dispatcher (`FcmPushService.ts`), proxy-safe rate limiting (`TRUST_PROXY`), structured `X-Request-Id` logs, and graceful `SIGTERM`/`SIGINT` shutdown.

---

## 3. Verified Codebase Counts & Stack

- **`37` Mobile Screen Files** (`mobile/src/screens/`)
- **`22` Mongoose Models** (`server/src/models/` — added `DeviceToken.ts` alongside the `13` civic/auth and `8` environmental models)
- **`11` Express Route Modules** (`server/src/routes/`) defining **`105` route endpoints**, plus `GET /`, `GET /health`, `GET /ready`, and the Socket.IO server (`setupSocket`).

| Check | Command | Verified Result |
|---|---|---|
| **Backend Build** | `npm run build` (`tsc`) | **PASS** |
| **Backend Test Suite** | `npm test` (`tsx --test`) | **PASS (`95/95` passing tests across `16` suites / `18` files)** |
| **Mobile TypeScript** | `npm run typecheck` (`tsc --noEmit`) | **PASS (`0` errors)** |
| **Mobile ESLint** | `npm run lint` (`eslint src`) | **PASS (`0` errors)** |
| **Mobile Jest Suite** | `npm test -- --watchAll=false` | **PASS (`70/70` tests across `12` suites)** |
| **Android R8 APK (Local & GitHub Actions)** | `./gradlew assembleRelease -PENABLE_PROGUARD=true -PSERPENTIS_API_URL=https://serpentis-api.onrender.com/api --no-daemon` | **PASS (`app-release-unsigned.apk`, `131,237,394` bytes local; `17m20s` Ubuntu CI job)** |
| **Android R8 AAB (Local)** | `.\gradlew.bat bundleRelease -PENABLE_PROGUARD=true -PSERPENTIS_API_URL=https://serpentis-api.onrender.com/api --no-daemon` | **PASS (`app-release.aab`, `78,977,826` bytes; unsigned verified via `jarsigner`)** |
| **Maestro E2E Smoke Suite** | `maestro test mobile/.maestro/` | Flows & screen-copy assertions verified in Jest; requires booted Android device/emulator to execute live UI pass |

---

## 4. Live Render Production Verification (December 26, 2026)

Direct `GET` verification against `https://serpentis-api.onrender.com`:
- `GET /health` -> **`200 OK`**: `database.state: "connected"`, `providers.weather.primaryProvider: "WeatherAPI.com"`, `providers.imageUpload.configured: true`, `providers.email.ready: true`, `providers.push.configured: false`.
- `GET /ready` -> **`200 OK`**: `status: "ready"`.
- `GET /api/environment/weather?slug=badlapur-maharashtra` -> **`200 OK`**: Live `WeatherAPI.com` response (`23.3°C` observed during probe).

---

## 5. Phase 1–8 Improvements Landed in `main`

- **Phase 1 (PR #7):** Civic report lifecycle RBAC, idempotent `reputationPoints` + bounded `trustScore`, canonical badge awards, honest `EnvironmentalAlertsScreen` error/stale/retry states, error recovery on `ContributionHistoryScreen`/`LeaderboardScreen`/`CitySelectorScreen`, and city-scoped analytics/AI aggregations.
- **Phase 2 (PR #8):** Authenticated `GET /api/groups/:id/members`, consistent `ObjectId` checks, login/reset brute-force rate limits, JWT `tokenVersion` revocation (`/logout`, `/change-password`, reset, Socket.IO), `GET /api/auth/me/export`, cascading `DELETE /api/auth/me` & `deleteReport`, bounded pagination, structured `X-Request-Id` logs, `GET /ready`, and graceful shutdown.
- **Phase 3 (PR #9):** Notification deep links (`reportId`, `commentId`, `badgeName`, `verified`), ContributionHistory -> ReportDetails routing, live search (Dashboard/Heritage/Places), report edit/delete, comment/notification delete, SOS resolution UI, `EnvironmentalPreference` backend sync + `km/h`/`m/s` toggle + alert subscriptions UI, multi-turn AI `history`, `GroupChatScreen` pagination, clustered MapLibre `SerpentisMap`, and Android `tel:` `<queries>`.
- **Phase 4 (PR #10):** Strict `ImdWeatherProvider` parsing without fabricated defaults, `AirQualityService` cooldowns + production mock-fallback lock (`503` when disabled), nullable telemetry gating, malformed JSON `400` fix, native FCM HTTP v1 push service + Android O+ notification channels.
- **Phase 5 (PR #11):** Compound `2dsphere` spatial indexes (`Place`, `PublicService`, `MonitoringStation`, `Report`), `$geoWithin` spatial queries with `.maxTimeMS(4000)`, duplicate alert severity escalation, `city`/`priority` admin filters, and `MapScreen` Smart City layer retry recovery.
- **Phase 6 (PR #12):** Exponential-backoff MongoDB reconnects, sanitized error telemetry & webhook (`ERROR_REPORTING_WEBHOOK_URL`), HSTS, Render ALB keep-alive timeouts, and [OPERATIONS_RUNBOOK.md](deployment/OPERATIONS_RUNBOOK.md).
- **Phase 7 (PR #13):** Hardened `proguard-rules.pro` (`SerpentisNotificationModule`, Socket.IO, Conceal, GestureHandler, Screens, SVG, etc.), R8 `assembleRelease` & `bundleRelease` verification, and [ANDROID_RELEASE_GUIDE.md](deployment/ANDROID_RELEASE_GUIDE.md).
- **Phase 8 (PR #14):** Engine.IO v4 Socket.IO + multipart upload integration tests, `socket.ts` invalid-group fix, Maestro E2E smoke suite (`mobile/.maestro/`), Jest navigation/flow suite, and GitHub Actions `Android Release Build (R8)` CI job.

---

## 6. Remaining Operational Blockers & Post-MVP Roadmap

1. **Owner Upload Keystore:** Unsigned `.apk` and `.aab` pass R8 cleanly; Play Store distribution requires owner-provided `keystore.properties` / `SERPENTIS_UPLOAD_*`.
2. **Firebase Credentials (`FIREBASE_*` + `google-services.json`):** Server push service and Android notification channels are built; live push tokens require Firebase Console project files/secrets.
3. **Render Hosting Tier & Commercial Data Licenses:** Render Free spins down after ~15m idle and Open-Meteo's free tier is non-commercial CC BY 4.0 only; upgrade Render tier & acquire commercial licenses + optional gov telemetry/AI keys (`DATA_GOV_IN_API_KEY`, `OPENAQ_API_KEY`, `IMD_*`, `OPENAI_API_KEY`/`GEMINI_API_KEY`) before commercial release.
4. **In-Memory Rate Limits & Caches:** Requires Redis adapter before horizontal multi-instance scaling.
5. **Post-MVP Roadmap (`Milestones 15–18`):** Municipal Web Console (`M15`), Offline MBTiles (`M16`), IoT MQTT telemetry (`M17`), and Indian regional language localization (`M18`).

---

## 7. AI-Assisted Development Disclosure
AI coding agents assisted in implementing features, security hardening, test automation, and documentation reconciliation alongside human project planning, architectural direction, requirements review, credential setup, and production verification.
