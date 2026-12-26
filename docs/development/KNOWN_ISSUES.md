# SERPENTIS — Known Issues & Operational Limitations

---

## 1. Remaining External, Infrastructure & Release Limitations

1. **Render Free Instance Spin-Down & Non-Commercial Upstream Quotas (`https://serpentis-api.onrender.com`):**
   - Verified December 26, 2026: `GET /health` (`200 OK`, `database.state: "connected"`, `WeatherAPI.com` active, `SMTP` ready, `Cloudinary` configured) and `GET /ready` (`200 OK`, `status: "ready"`) are operational when awake.
   - However, Render Free tier instances spin down after ~15 minutes of inactivity (causing ~15–30s cold-start delay; mobile Axios default timeout is `30000` ms) and can hit upstream edge throttling during prolonged hibernation.
   - WeatherAPI.com (`WEATHERAPI_KEY`) provides live weather with 3-day forecasts (`3-Day Forecast`), falling back automatically to Open-Meteo (non-commercial CC BY 4.0 only unless commercially licensed). Upgrading Render to Always-On and procuring commercial licenses is required before commercial distribution.
2. **Firebase Cloud Messaging External Credentials (`FIREBASE_*` & `google-services.json`):**
   - Server-side native RS256 HTTP v1 dispatch (`FcmPushService.ts`), `/api/notifications/devices*` routes, SOS/severe alert triggers, Android O+ channels (`SerpentisNotificationModule.kt`), and client `NotificationsScreen` UI are implemented.
   - Live device push delivery stays cleanly disabled (`GET /health` reports `providers.push.configured: false`) until the project owner supplies Firebase service account credentials (`FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` or `FIREBASE_SERVICE_ACCOUNT_JSON`) on Render and adds `mobile/android/app/google-services.json` + Firebase Messaging SDK token forwarding locally.
3. **Production Android Upload Keystore (Owner Signing Required):**
   - R8/ProGuard `assembleRelease` and `bundleRelease` (`-PENABLE_PROGUARD=true`) succeed both locally (`C:\projects\p7`) and on GitHub Actions CI (`Android Release Build (R8)`), producing unsigned artifacts (`app-release-unsigned.apk` and `app-release.aab` verified unsigned via `jarsigner`).
   - Play Store submission remains blocked solely on owner-supplied release signing credentials (`keystore.properties` or `SERPENTIS_UPLOAD_*`; excluded from Git).
4. **Windows Nested Worktree CMake `MAX_PATH` Limitation:**
   - Building Android NDK/CMake targets (`react-native-reanimated` prefab inputs) inside deeply nested Windows paths (`> ~35` chars such as `SERPENTIS.worktrees/...`) exceeds Ninja 1.10.2's 260-character Windows `MAX_PATH` limit (`build.ninja still dirty after 100 tries`). Build Windows release binaries from a short path root (e.g., `C:\projects\p7`) or run on Linux CI.
5. **Single-Process In-Memory Rate Limit & Environmental Caches:**
   - `rateLimitMiddleware.ts` and `EnvironmentalCacheService.ts` store state in-process (`/health` reports `operations.rateLimitStore: "in-memory"`, `cacheStore: "in-memory"`). Horizontal multi-instance scaling will require a shared Redis store alongside `TRUST_PROXY=1`.
6. **Optional Telemetry & AI Credentials:**
   - Without `DATA_GOV_IN_API_KEY`, `OPENAQ_API_KEY`, `IMD_API_KEY` + `IMD_JWT_TOKEN`, or `OPENAI_API_KEY` / `GEMINI_API_KEY`, AQI continues via Open-Meteo modeled feeds (`isOfficialAqi: false`, `Modeled Estimate`; synthetic mock fallback disabled in production by default) and the City Assistant operates via its deterministic retrieval engine.
7. **Post-MVP Platform Roadmap (`Milestones 15–18`):**
   - Municipal Web Moderation Console (`M15`), bundled offline MBTiles GIS packs (`M16`), IoT MQTT telemetry ingestion (`M17`), and Indian regional language localization (`M18`) remain future roadmap phases beyond the Phase 1–9 mobile/API MVP.

---

## 2. Resolved Defects Across Phases 1–8

All critical MVP functional, security, and CI gaps from earlier audits have been resolved and merged into `main`:
- **Phase 1 (PR #7 — `8df9d97`):** Citizen report lifecycle RBAC & moderation isolation, idempotent `reputationPoints` + bounded `[0, 100]` `trustScore` preserving legacy outliers, canonical badge unlocking, honest `EnvironmentalAlertsScreen` error/stale/retry states, `ContributionHistoryScreen`/`LeaderboardScreen`/`CitySelectorScreen` error recovery, and city-scoped `ClimateAnalyticsService` & `CityIntelligenceAIService` aggregations.
- **Phase 2 (PR #8 — `01ad191`):** Authenticated `GET /api/groups/:id/members` membership guard, consistent `isValidObjectId` checks, tightened login/reset brute-force rate limiters, JWT `tokenVersion` revocation (`POST /api/auth/logout`, `/change-password`, reset, Socket.IO handshake), `GET /api/auth/me/export` & cascading `DELETE /api/auth/me`, bounded pagination (`admin`, `sos`, `notifications`, `places`, `public-services`), cascading `Comment` + Cloudinary asset deletion on `deleteReport`, structured `X-Request-Id` logging, `GET /ready`, and graceful `SIGTERM`/`SIGINT` shutdown.
- **Phase 3 (PR #9 — `fa72d25`):** Notification deep links (`reportId`, `commentId`, `badgeName`, `verified`), ContributionHistory -> ReportDetails routing, live search (Dashboard/Heritage/Places), report edit/delete, comment/notification delete, SOS resolution UI, backend-synced `EnvironmentalPreference` + `km/h`/`m/s` wind toggle + alert subscriptions UI, multi-turn AI chat history + image analysis wiring, `GroupChatScreen` pagination, clustered MapLibre `SerpentisMap`, and Android `tel:` `<queries>`.
- **Phase 4 (PR #10 — `699e1d0`):** Strict `ImdWeatherProvider` parsing without fabricated fallback weather, typed `AirQualityService` per-provider cooldowns & production mock-fallback lock (`ENVIRONMENTAL_ALLOW_MOCK_FALLBACK=false`), malformed JSON `400` handling, nullable telemetry UI gating, and full server/Android FCM HTTP v1 notification architecture without fake tokens.
- **Phase 5 (PR #11 — `f91c6d4`):** Compound `2dsphere` spatial indexes (`Place`, `PublicService`, `MonitoringStation`, `Report`), `$geoWithin` (`$centerSphere`) queries with `.maxTimeMS(4000)`, deduplicated same-day alert severity escalation, `city`/`priority` admin moderation filtering, and `MapScreen` Smart City layer error recovery.
- **Phase 6 (PR #12 — `fb59aec`):** Exponential-backoff MongoDB reconnects (`database.ts`), sanitized error tracker + HTTPS webhook (`errorMiddleware.ts`), HSTS + ALB keep-alive timeouts, `/health` & `/ready` ops telemetry, and [OPERATIONS_RUNBOOK.md](../deployment/OPERATIONS_RUNBOOK.md).
- **Phase 7 (PR #13 — `9f7f587`):** Hardened `proguard-rules.pro` (`SerpentisNotificationModule`, Socket.IO, Conceal, GestureHandler, Screens, SVG, etc.), R8 `assembleRelease` + `bundleRelease` verification, and [ANDROID_RELEASE_GUIDE.md](../deployment/ANDROID_RELEASE_GUIDE.md).
- **Phase 8 (PR #14 — `be51cd2`):** Live Engine.IO Socket.IO + multipart JPEG/spoof/Cloudinary server tests (`95/95` backend tests), hardened `socket.ts` `joinGroup` ObjectId guard, Maestro Android smoke suite (`mobile/.maestro/`), Jest navigation/flow suite (`70/70` mobile tests), and GitHub Actions `Android Release Build (R8)` CI job.
