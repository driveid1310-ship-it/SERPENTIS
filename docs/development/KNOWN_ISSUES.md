# SERPENTIS — Known Issues & Operational Limitations

---

## 1. Active Production & Operational Limitations

1. **Live Render Hosting Throttling & Edge Challenge (`https://serpentis-api.onrender.com`):**
   - Observed December 19, 2026: `GET /health` returned `HTTP 429` with `x-render-routing: hibernate-rate-limited`, and `GET /` returned `HTTP 429` with `Cf-Mitigated: challenge` from Cloudflare.
   - Root cause is upstream Render hibernation throttling + Cloudflare WAF challenge, not Express application rate limiting. Upgrading Render from Free hibernation or tuning Cloudflare API rules is required for reliable remote mobile connectivity (Axios default client timeout is `30000` ms in `mobile/src/config/axios.ts`).
2. **SMTP Not Configured in Live Production:**
   - Password-reset OTP emails (`server/src/services/emailService.ts`) require `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_FROM`; requests fail closed with HTTP `503` until provisioned.
3. **Cloudinary Not Configured in Live Production:**
   - Civic report image streaming (`reportImageController.ts`) requires real (non-placeholder) `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` credentials. Missing or placeholder configurations fail honestly with `HTTP 503` (`IMAGE_UPLOAD_UNCONFIGURED`, surfaced cleanly on mobile and in `GET /health` `providers.imageUpload.configured`), while text-only reports continue working normally.
4. **External Environmental & AI Credentials Optional:**
   - Without `DATA_GOV_IN_API_KEY`, `OPENAQ_API_KEY`, `IMD_API_KEY` + `IMD_JWT_TOKEN`, or `OPENAI_API_KEY` / `GEMINI_API_KEY`, weather/AQI use Open-Meteo modeled feeds (`isOfficialAqi: false`), assistant chat uses deterministic retrieval, and photo vision analysis explicitly reports unavailable instead of guessing from text.
5. **Android Push Notifications & Signing Keystore:**
   - `AndroidManifest.xml` declares Android 13+ `POST_NOTIFICATIONS`, while FCM remote background push delivery is not yet wired (notifications poll/fetch via REST API); production release keystores (`mobile/android/keystore.properties`, `*.keystore`) remain excluded from version control (`assembleRelease` emits `app-release-unsigned.apk` until signed locally or via CI secrets; see [ANDROID_RELEASE_GUIDE.md](../deployment/ANDROID_RELEASE_GUIDE.md)).
6. **In-Memory Backend Rate Limit Buckets:**
   - `rateLimitMiddleware.ts` uses per-process memory buckets; scale-out beyond one Node instance requires Redis or upstream proxy limiting alongside `TRUST_PROXY=1`.
7. **Offline GIS Region Downloads:**
   - MapLibre caches viewed tiles via HTTP; bundled offline MBTiles regions remain planned for Milestone 16.

---

## 2. Resolved Baseline & Audit Defects

The following issues from the initial Phase 0 baseline audit and December 19 audit have been resolved:
- **Automated Tests:** Implemented across `server/tests/` (`tsx --test`) and `mobile/__tests__/` (Jest).
- **Backend Hardening & Health Check:** Implemented `GET /health`, `errorMiddleware`, `notFoundHandler`, rate limiting (`rateLimitMiddleware`), and explicit production CORS/env checks (`envValidation.ts`).
- **Default Pilot Coordinates:** Updated to Badlapur (`DEFAULT_PILOT_CITY`) with explicit city hierarchy support in `IndiaLocationService`.
- **Environmental & Climate Domain:** Implemented Weather, CPCB NAQI, Monitoring, Climate Alerts, Analytics, City Intelligence Score, and City Assistant modules.
- **GPS Consistency (`EnvironmentalMonitoringScreen.tsx`):** Now invokes `requestLocation()` via `useLocation`, exposes Retry & Settings actions, and refuses silent fallback to city-center coordinates when GPS is unavailable.
- **Anti-Spoof Rate Limiting (`rateLimitMiddleware.ts`, `app.ts`):** Removed blind `X-Forwarded-For` trust (`TRUST_PROXY=false` default, `1` only behind trusted proxies) and mounted rate limiters across `/api/reports`, `/api/groups`, `/api/places`, `/api/comments`, `/api/users`, `/api/notifications`, and `/api/admin` (alongside `/api/auth`, `/api/sos`, `/api/environment`).
- **Canonical Badges (`badgeUtils.ts`, `userController.ts`):** Unified badge names (`New Contributor`, `Active Reporter`, `City Guardian`, `Community Champion`), criteria, persistence, notifications, and API output.
- **Gemini Multimodal Vision (`CityIntelligenceAIService.ts`):** Implemented real image download + SSRF/MIME/5MB validation + Gemini `inline_data` base64 submission, and removed keyword-text spoofing from `DeterministicFallbackAIProvider`.
- **Debug Build Target (`env.ts`, `build.gradle`):** Debug builds default explicitly to `http://10.0.2.2:5000/api` with friendly `axios.ts` cold-start/429 error messaging (`getApiErrorMessage`).
- **Orphan Files & `DesignShowcase` Link:** Removed 4 unused zero-byte mobile placeholder files and linked `DesignShowcaseScreen` cleanly from `ThemeScreen.tsx`.
- **Badlapur Pilot Seeding (`seedBadlapur.ts`):** Added dedicated OpenStreetMap Overpass importer scoped to Badlapur Central/East/West (`19.120,73.190,19.210,73.285`) without fabricating unverified stations or places.
- **Location Reliability (`useLocation.ts`, `MapScreen.tsx`, `PlacesScreen.tsx`, `useNearbyReports.ts`):** Added automatic `playServices` -> `android` native provider fallback, tighter timeouts, accurate error vs permission classification, `AppState` resume auto-retry after Settings, stale coordinate clearing on revoked permission/services, `targetPlace` sync, coordinate bounds checks, and preservation of existing markers during background refreshes.
- **Image Pipeline & Fallbacks (`cloudinary.ts`, `reportImageController.ts`, `reportController.ts`, `authController.ts`, `imageUrl.ts`, `SafeImage.tsx`, `axios.ts`, `reportService.ts`, `EditProfileScreen.tsx`):** Returned honest `HTTP 503` (`IMAGE_UPLOAD_UNCONFIGURED`) + `/health` `providers.imageUpload.configured` on missing/placeholder Cloudinary keys, enforced `http:`/`https:` image URL validation, normalized `http://res.cloudinary.com/` to `https://`, fixed React Native `FormData` Content-Type & `image/jpg` MIME handling, added Android `CAMERA` runtime permission checks, and wired `SafeImage` loading/retry/URI-reset UI across report cards, avatars, and previews.
