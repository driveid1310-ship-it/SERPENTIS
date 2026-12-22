# SERPENTIS — Final Independent Technical Audit & CV Evidence Report

**Audit Date:** December 19, 2026  
**Repository Path:** `C:\projects\SERPENTIS`  
**GitHub Origin:** `https://github.com/driveid1310-ship-it/SERPENTIS`  
**Audit Scope:** Post-repair independent audit covering code changes, mobile UI/GPS/network hardening, backend rate limiting, canonical badge sync, Gemini multimodal vision forwarding, Socket.IO auth, Android Debug build, test execution, live Render header diagnostics, and Git branch divergence.

---

## 1. Project Overview

SERPENTIS is a Smart City, Civic Grievance, Emergency SOS, and Climate Intelligence mobile platform targeting Indian cities with an active pilot zone in **Badlapur, Maharashtra** (Badlapur Central, Badlapur East Katrap/Kulgaon/Shirgaon, Badlapur West Belavali/Manjarli).

- **Core Value:** Combines citizen issue reporting, community organizing/chat, public services & heritage discovery, and SOS dispatch with an official **CPCB NAQI** air quality calculation engine (`Minimum-Three` pollutant & PM rule, strict separation between official station telemetry vs `Modeled Estimate`), weather/heat/VPD analytics, interactive 10-layer MapLibre GIS, and multimodal city intelligence assistance.
- **Development Stage:** Advanced pre-release engineering baseline (`v1.0` internal pilot architecture) with passing unit/integration suites and working Android debug compilation, blocked on cloud hosting tier/edge configuration and external credentials for public production launch.

---

## 2. Technical Architecture

- **Mobile Client (`mobile/`):** React Native `0.86.0`, React `19.2.3`, TypeScript `5.8.3`, React Navigation `7.x` (Native Stack + Bottom Tabs), React Context (`ThemeContext`, `CityContext`, `AuthContext`), `@maplibre/maplibre-react-native` `11.4.1`, `@react-native-community/geolocation`, `react-native-image-picker`, `react-native-keychain` hardware-backed token storage, `socket.io-client`, Axios with cold-start/`429` normalization (`getApiErrorMessage`), and Kotlin native build bridge `SerpentisConfigModule.kt`.
- **Backend API (`server/`):** Node.js `>=22.11.0` (ES Modules), Express `5.2.1`, TypeScript `5.9.3`, Mongoose `9.7.4` (`2dsphere` GeoJSON indexes & TTL caches), Socket.IO `4.8.4`, `jsonwebtoken` + `bcrypt`, `multer` + Cloudinary streaming, `nodemailer` SMTP OTP reset, `parseTrustProxySetting`-aware rate limiting, and modular weather/AQI/AI services.

---

## 3. Technology Stack

| Layer | Implemented Technologies | Optional / External / Planned |
|---|---|---|
| **Mobile UI & Nav** | React Native `0.86.0`, React `19.2.3`, TypeScript `5.8.3`, React Navigation `7.x`, `react-native-reanimated`, `lucide-react-native`, `react-test-renderer` | IOS release packaging (Android focus) |
| **Maps & Sensors** | `@maplibre/maplibre-react-native` `11.4.1`, `@react-native-community/geolocation` `3.4.0`, `react-native-image-picker` `8.2.1` | Offline MBTiles bundles (Milestone 16), Android `POST_NOTIFICATIONS` / FCM push |
| **Backend & Realtime** | Express `5.2.1`, Socket.IO `4.8.4`, Node.js `22`, `tsx`, `node:test`, MongoDB / Mongoose `9.7.4` | Redis rate-limit store for horizontal scaling; live MongoDB on local test host |
| **Climate & AI** | Zero-key Open-Meteo Weather & Modeled AQI, CPCB NAQI Engine, Rothfusz/Magnus meteorological indices, Gemini `generateContent` (`inline_data` base64) & OpenAI Vision/Chat adapters, Deterministic Fallback | Keyed APIs (`DATA_GOV_IN_API_KEY`, `OPENAQ_API_KEY`, `IMD_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`) unprovisioned locally |
| **Android Build** | Gradle `9.3.1`, JDK `21`, Android SDK `compileSdk 36` / `targetSdk 36`, Hermes, New Architecture (`newArchEnabled=true`), `SerpentisConfigModule.kt` | Production Play Store release keystore (`keystore.properties` intentionally excluded from Git) |

---

## 4. Implemented Features (`37` Mobile Screen Files)

- **Core App & Dashboard:** `SplashScreen`, `DashboardScreen`, `HomeScreen` (live climate overview, alerts, quick actions).
- **Auth & Profile:** `LoginScreen`, `SignupScreen`, `ForgotPasswordScreen`, `OtpVerificationScreen`, `ResetPasswordScreen`, `PasswordResetSuccessScreen`, `ProfileScreen`, `EditProfileScreen`, `PrivacySecurityScreen`, `NotificationsScreen`, `ThemeScreen` (including link to `DesignShowcaseScreen`), `HelpSupportScreen`.
- **Civic & Emergency:** `ReportIssueScreen` (18 civic/environmental/food-safety categories, photo upload, strict GPS attach), `ReportDetailsScreen`, `PlacesScreen` (public services directory & GPS nearby filter), `HeritageScreen`, `SosScreen` (India official `tel:` helplines `112`/`100`/`101`/`102`/`1091`/`1098` + GPS-required emergency alert broadcast).
- **Community & Gamification:** `CommunityScreen`, `CreateGroupScreen`, `GroupDetailsScreen`, `GroupChatScreen` (Socket.IO), `LeaderboardScreen`, `ContributionHistoryScreen`, `BadgesScreen` (canonical badges synced with `badgeUtils.ts`).
- **Climate & Smart City:** `WeatherScreen`, `AirQualityScreen`, `EnvironmentalMonitoringScreen` (with repaired live GPS integration, Retry/Settings buttons, and strict blocking of silent city-center coordinate fallback), `EnvironmentalAlertsScreen`, `EnvironmentalAnalyticsScreen`, `CityAssistantScreen`, `CityIntelligenceScreen`, `CitySelectorScreen`, `MapScreen` (10 toggleable MapLibre GIS layers).

---

## 5. Verified Integrations

- **Mobile <-> Backend Contracts & Logic:** Verified via `6` Jest suites (`43 passed`) and `8` backend test files (`6` suites / `24` top-level blocks / `35` passing subtests via `tsx --test`) covering `useLocation` provider fallback/timeout/`AppState`/bounds guards, `SafeImage` + upload error handling, Axios `429`/Cloudflare/timeout/`503` normalization, `EnvironmentalMonitoringScreen` GPS gating, `BadgesScreen` error states, `ThemeScreen` -> `DesignShowcase`, Express middleware/routing, anti-spoof rate limiting, Cloudinary placeholder `503` + HTTP(S) URL checks, Gemini `inline_data` mock-fetch payload generation, and Socket.IO Engine.IO v4 JWT + `GroupMember` handshake authorization.
- **Android Debug Compilation:** `.\gradlew.bat assembleDebug --no-daemon` passed (`467` tasks in `49s`, `46` executed / `421` up-to-date), producing/preserving `mobile/android/app/build/outputs/apk/debug/app-debug.apk` (`276,380,041` bytes) with empty Debug `BuildConfig.API_BASE_URL` so debug builds use `DEV_TARGET = 'emulator'` cleanly.
- **Live Render Health Diagnostic (`https://serpentis-api.onrender.com`):** Externally **BLOCKED** — `GET /health` returned `HTTP 429` (`x-render-routing: hibernate-rate-limited`, `server: cloudflare`) and `GET /` returned `HTTP 429` (`cf-mitigated: challenge`). No bypass attempts were performed.

---

## 6. Database Architecture & Actual Schema Counts

Inspected from `server/src/models/*.ts`: **`21` Mongoose Models** (`2dsphere` GeoJSON spatial indexes + TTL caches):
- **Civic & Auth (`13`):** `User`, `PasswordReset`, `Report`, `Comment`, `Place`, `PlaceFavorite`, `PlaceReview`, `PublicService`, `SOS`, `Group`, `GroupMember`, `GroupMessage`, `Notification`.
- **Environmental & Smart City (`8`):** `EnvironmentalLocation`, `MonitoringStation`, `EnvironmentalReading`, `WeatherObservation` (TTL), `AirQualityObservation` (TTL), `EnvironmentalAlert`, `EnvironmentalMetricHistory`, `EnvironmentalPreference`.
- *Live Database Record Counts:* Live MongoDB Atlas query not executed during offline audit (unverified locally; Badlapur OSM seed script `server/src/scripts/seedBadlapur.ts` added for non-fabricated OSM amenity/place seeding).

---

## 7. API Endpoint Counts

Inspected directly across `server/src/routes/*.ts`:
- **`11` Express route modules** defining **`95` route endpoints** (`authRoutes`, `reportRoutes`, `commentRoutes`, `sosRoutes`, `userRoutes`, `notificationRoutes`, `placeRoutes`, `publicServiceRoutes`, `groupRoutes`, `adminRoutes`, `environmentalRoutes`), plus `GET /health` and `GET /` in `server/src/app.ts` and Socket.IO WebSocket/polling gateway (`setupSocket`).

---

## 8. Security Implementation

- **Authentication & Storage:** `jsonwebtoken` (7d expiry) + `bcrypt` (10 rounds); mobile tokens encrypted inside Android Keystore (`react-native-keychain`); `PASSWORD_RESET_SECRET` `>=32` bytes enforced (`503` if unconfigured); `envValidation.ts` aborts production boot on missing `MONGO_URI`, weak/placeholder `JWT_SECRET`, or wildcard `CORS_ORIGIN=*`.
- **Anti-Spoof Rate Limiting (`rateLimitMiddleware.ts`, `app.ts`):** Ignores raw untrusted `X-Forwarded-For` (`TRUST_PROXY=false` default; `TRUST_PROXY=1` on Render) and enforces sliding-window quotas (`X-RateLimit-*`, `429` + `Retry-After`) across `/api/auth`, `/api/reports`, `/api/groups`, `/api/places`, `/api/public-services`, `/api/comments`, `/api/users`, `/api/sos`, `/api/notifications`, `/api/admin`, and `/api/environment`.
- **Socket.IO & Vision SSRF Security:** Socket.IO middleware requires valid JWT and verifies `GroupMember.exists(...)` before `joinGroup` / `sendMessage`; Gemini/OpenAI image analysis blocks private/loopback/metadata (`169.254.*`) URLs, non-image MIME types, and files `> 5 MB`.

---

## 9. Testing Results (Verified Local Post-Fix Run — Dec 20, 2026)

| Check | Command | Result | Notes |
|---|---|---|---|
| **Backend Build** | `npm run build:server` (`tsc`) | **PASS** (`exit 0`) | Clean ES module compilation |
| **Backend Tests** | `npm run test:server` (`tsx --test`) | **PASS** (`35 passed, 0 failed` across `6` suites / `24` top-level blocks / `8` files in `11.85s`) | Covers CPCB NAQI, meteorological math, cache TTL/dedup, alerts, Badlapur hierarchy, security/ReDoS, anti-spoof rate limiting, badges, Cloudinary placeholder `503` + HTTP(S) validation, Gemini `inline_data` + SSRF, and Socket.IO Engine.IO JWT auth *(prior published GitHub CI had `17` backend tests)* |
| **Mobile TypeScript** | `npm run typecheck:mobile` (`tsc --noEmit`) | **PASS** (`exit 0`) | Zero errors |
| **Mobile ESLint** | `npm run lint:mobile` (`eslint src`) | **PASS** (`exit 0`, `0` errors, `0` warnings) | Verified post-redesign and post-Phase-2 fixes |
| **Mobile Jest** | `npm run test:mobile` (`jest --watchAll=false`) | **PASS** (`6` suites passed, `43` tests passed in `1.515s`) | Covers `environment`, `designSystem`, `locationAndNearby` (`15`), `componentsAndScreens` (`5`), `imageHandling` (`5`), and `monitoringAndReliability` (`9`) *(prior published GitHub CI had `10` tests / `2` suites)* |
| **Unified Gate** | `npm run check:all` | **PASS** (`exit 0`) | All 5 checks pass sequentially cleanly |
| **Android Debug APK** | `.\gradlew.bat assembleDebug --no-daemon` | **PASS** (`exit 0`, `49s`, `467` tasks) | Emits/preserves `app-debug.apk` (`276,380,041` bytes); runtime emulator execution not re-run in this headless session |

---

## 10. Deployment Status

- **Backend Target:** `https://serpentis-api.onrender.com` (Render Free web service + MongoDB Atlas). Currently blocked externally by Render hibernation throttling (`HTTP 429` + `x-render-routing: hibernate-rate-limited`) and Cloudflare Managed Challenge (`Cf-Mitigated: challenge`), plus missing `SMTP_*` and `CLOUDINARY_*` env vars.
- **Mobile Release:** Unsigned release APK build supported via `-PSERPENTIS_API_URL=https://...`; Play Store distribution blocked until production keystore signing properties are provided outside version control and Render backend availability is restored.

---

## 11. GitHub Status

- **Current Branch:** `serpentis-autonomous-development`
- **Local HEAD:** `1f696a8bee20cea2f8450c66a4fb09ddeb6701d4` (`feat(mobile): complete UI redesign and GPS integration`)
- **`origin/main`:** `85cf571ecb8d2fd2651b5e9711edf6dbb78d7951` (`docs: update Render deployment, MongoDB Atlas, env config, and architecture guides (#2)`)
- **Divergence:** `2` commits on `origin/main` (`6ff11d3` squash integration + `85cf571` PR #2 docs) vs `14` commits on `serpentis-autonomous-development` (plus working-tree UI redesign and Phase 2 repairs). Wait — **PR #2 doc updates from `origin/main` have now been reconciled manually into working-tree docs** so merging cleanly preserves both!
- **Working Tree:** Contains extensive uncommitted mobile redesign changes (`30+` screens/components modified, `ButtonGroup.tsx`, `ChoiceChip.tsx`, 4 zero-byte placeholder files cleanly removed), Phase 2 backend/mobile fixes + new test suites (`seedBadlapur.ts`, `securityRateLimitBadgesVision.test.ts`, `monitoringAndReliability.test.tsx`), updated docs, and an extraneous root `package-lock.json` (`46,353` bytes). Nothing committed, merged, or pushed without approval.

---

## 12. Remaining Limitations

1. Live Render host returning `HTTP 429` hibernation / Cloudflare Managed Challenge externally.
2. Live `SMTP_*` email dispatch and `CLOUDINARY_*` image upload credentials not yet configured on Render.
3. Live Android emulator UI walk-through (`SERPENTIS_PRES`) not re-run in this repair session (verified previously before UI redesign; verified post-redesign via TypeScript, ESLint, Jest, and native `assembleDebug`).
4. Android 13+ native push notifications (`POST_NOTIFICATIONS` / FCM) not implemented (notifications are in-app REST polling).
5. Extraneous root `package-lock.json` (`serpentis-platform`) and branch divergence require clean commit/reconciliation PR with user approval.
6. In-memory rate-limit store is single-instance only.

---

## 13. Major Engineering Decisions

- **Strict Provenance & GPS Honesty:** Refused both silent city-center GPS substitution in `EnvironmentalMonitoringScreen` and description-keyword spoofing in `DeterministicFallbackAIProvider.analyzeEnvironmentalImage`.
- **Proxy-Safe Rate Limiting (`TRUST_PROXY`):** Replaced blind `X-Forwarded-For` header parsing with Express `req.ip` governed strictly by `parseTrustProxySetting(process.env.TRUST_PROXY)`, blocking client header spoofing by default while supporting single-hop Render reverse proxies.
- **Explicit Debug vs Release Build Isolation:** Stopped Debug Android builds from implicitly baking `BuildConfig.API_BASE_URL = "https://serpentis-api.onrender.com/api"` in `build.gradle`, restoring explicit local `emulator` dev target while strictly validating public `https://` URLs on Release builds.

---

## 14. Exact Measurable Achievements

- Fixed `7` critical engineering gaps: monitoring silent GPS fallback, `useLocation` Play Services/Android fallback + `AppState` resume retries, Cloudinary `503`/URL/MIME/`SafeImage` image resilience, spoofable `X-Forwarded-For` + unthrottled resource routers, mismatched badge criteria/names, non-functional Gemini image forwarding, and silent Debug routing to sleeping Render infra.
- Expanded automated test suite to **`35` passing Node backend tests (`6` suites across `8` files)** including live Engine.IO v4 Socket.IO JWT auth & Cloudinary `503` checks + **`43` passing Mobile Jest tests (`6` suites)** + **`0` ESLint/TypeScript errors** + **`276.4 MB` Android debug APK build**.
- Added dedicated OSM Badlapur Pilot seeder (`seedBadlapur.ts`) scoped strictly to real Badlapur geographic bounds without fabricating facilities or monitoring stations.

---

## 15. Incomplete or Unavailable Features

- Always-on Render tier / Cloudflare API whitelist & verified `/health` `200 OK` response (`BLOCKED` externally).
- Live SMTP OTP reset emails & live Cloudinary uploads (`UNCONFIGURED` externally).
- Signed Play Store `.aab` release & Android FCM push notifications (`UNCONFIGURED` / `PLANNED`).
- Offline MBTiles GIS packs & automated IoT MQTT telemetry (`PLANNED`).

---

## 16. CV Evidence & Attribution Section

### Technologies Genuinely Used
TypeScript (Mobile & Backend), React Native `0.86`, React `19`, React Navigation `7`, MapLibre Native `11.4`, Android Gradle / Kotlin native config bridge, Node.js `22`, Express `5`, MongoDB / Mongoose `9` (`2dsphere`), Socket.IO `4.8`, Axios, `react-native-keychain`, Open-Meteo API, CPCB NAQI specification, Jest, `node:test`.

### Attribution Breakdown
- **Implemented by me (product design, Badlapur domain scope & ownership):** Civic + climate domain vision tailored to Badlapur pilot urban challenges, CPCB NAQI accuracy requirements, multi-screen mobile workflow ownership, Render/MongoDB Atlas deployment setup decisions, and independent testing/audit gating.
- **AI-assisted implementation:** Architectural modules across backend climate/AQI services, mobile UI redesign (`37` screen components & custom design tokens), anti-spoof rate limiter, canonical badge sync, Gemini `inline_data` multimodal vision adapter, Badlapur OSM script, unit/integration test suites (`server/tests` & `mobile/__tests__`), and documentation sync — verified via local compiler, linter, Jest, Node tests, and Gradle builds.
- **Existing library/framework capabilities:** React Native runtime & Hermes JS engine, MapLibre GL vector rendering, Socket.IO Engine.IO transport/rooms, Express 5 routing/JSON middleware, Mongoose geospatial `2dsphere` & TTL index management, Android Gradle/Keystore hardware encryption.
- **Planned / incomplete work:** Production Render Always-On upgrade + Cloudflare WAF tuning, live SMTP/Cloudinary secrets provisioning, signed Play Store release bundle, Android FCM push notifications, and offline MBTiles GIS bundles.

### Role-Tailored CV Summaries (Evidence-Backed)

- **Software Developer Internship:**
  Co-engineered **SERPENTIS**, a Smart City & Climate Intelligence mobile platform (`React Native 0.86`, `TypeScript`, `Express 5`, `MongoDB`, `Socket.IO`) piloted for Badlapur, Maharashtra. Built `95` REST endpoints across `21` Mongoose schemas, official CPCB NAQI pollutant calculations, live GPS-enforced citizen monitoring with resilient image handling, and a verified local test suite (**`35` backend tests**, **`43` mobile Jest tests**, `0` lint/TS errors, Android Debug APK build — updated from the earlier `17` backend / `10` Jest baseline previously published on GitHub Actions).

- **Full-Stack Developer:**
  Delivered end-to-end architecture for **SERPENTIS** spanning a `37`-screen React Native mobile app with MapLibre 10-layer GIS and a `Node.js 22` / `Express 5` / `MongoDB` backend. Implemented JWT + Socket.IO room authorization, anti-spoof sliding-window rate limiting (`TRUST_PROXY`), canonical gamification badges, CPCB NAQI & Rothfusz weather modeling, multimodal Gemini vision forwarding with SSRF protection, and full TypeScript/Jest/Node test automation (**`78` total verified local checks**: `35` server + `43` mobile Jest, up from `27` in prior published GitHub CI runs).

- **Backend Developer:**
  Architected the `Node.js 22` / `Express 5` / `MongoDB` (`21` schemas, `95` route endpoints) API for **SERPENTIS**: enforced startup secret validation, anti-spoof `TRUST_PROXY`-aware rate limiters across all civic and climate routes, Socket.IO JWT + group membership room checks, Cloudinary `503` unconfigured guards + URL validation, SSRF- and MIME-validated Gemini `inline_data` image analysis, and an official CPCB 8-pollutant NAQI computation engine (**`35/35`** backend unit & integration tests passing locally).

- **React Native / Mobile Developer:**
  Built **SERPENTIS**'s `37`-screen `React Native 0.86` (`React 19`, `TypeScript`) Android client featuring React Navigation `7`, MapLibre Native `11.4` 10-layer GIS, hardware-backed Android Keystore token persistence, Kotlin `SerpentisConfigModule` debug/release isolation, permission- & timeout-hardened GPS workflows with provider fallback (`useLocation`), `SafeImage` recovery UI, and normalized Axios cold-start/`429` recovery — passing `tsc`, `eslint` (`0` errors/`0` warnings), **`43/43` Jest tests (`6` suites)** locally, and `gradlew assembleDebug`.

---

## 17. Phase 2 Addendum — Location & Image Pipeline Fixes + Final Verification

- **Location Reliability (`useLocation.ts`, `MapScreen.tsx`, `PlacesScreen.tsx`, `useNearbyReports.ts`):** Added automatic `playServices` -> `android` location provider fallback on Android, tightened acquisition timeouts, mapped transient location errors accurately without mislabeling as permission denied, added `AppState` resume auto-retry when returning from Settings, cleared stale coordinates on denial/disabled state, enforced coordinate bounds in `fetchNearbyReports`, preserved nearby report markers during background watch refreshes, synced `targetPlace` params cleanly, and eliminated map pill truncation & `'idle'` blank state on `PlacesScreen`.
- **Image Pipeline & Fallbacks (`cloudinary.ts`, `reportImageController.ts`, `reportController.ts`, `authController.ts`, `imageUrl.ts`, `SafeImage.tsx`, `axios.ts`, `reportService.ts`, `EditProfileScreen.tsx`):** Added explicit `HTTP 503` (`IMAGE_UPLOAD_UNCONFIGURED`) + `/health` `providers.imageUpload.configured` reporting when Cloudinary keys are missing/placeholder, enforced `http:`/`https:` validation on report images and profile avatars, normalized `http://res.cloudinary.com/` -> `https://` for release compatibility, fixed React Native `FormData` Content-Type & `image/jpg` MIME handling, added Android `CAMERA` runtime permission requests, and introduced `SafeImage` with loading spinner, URI-change error reset, and Retry UI.
- **Updated Verification Counts:** Backend `tsx --test` now passes `35` subtests (`6` suites / `24` top-level tests across `8` files), mobile Jest passes `6` suites / `43` tests (including `imageHandling.test.tsx` and expanded `locationAndNearby.test.tsx`), `tsc --noEmit` & `eslint src` pass with `0` errors/warnings, and Android `assembleDebug --no-daemon` builds cleanly (`BUILD SUCCESSFUL`).
- **AI-Assisted Development Disclosure:** AI coding agents, primarily Antigravity, generated much of the implementation. My contributions included product planning, requirements, technical specifications, architectural direction, development coordination, testing, debugging, code review and functionality verification.
