# SERPENTIS — Testing & Quality Assurance

Verified across automated backend unit/integration tests, mobile Jest component/flow suites, GitHub Actions Linux builds (`Android Release Build (R8)` + JS/Node checks), and Maestro Android smoke workflows.

---

## 1. Automated Test Suites Implemented

### Backend (`server/tests/` — `18` test files; `95` passing tests across `16` top-level TAP suites via `npm test`)
1. `alertsAndCache.test.ts`: Concurrent in-flight request deduplication, TTL cache invalidation, and heatwave / poor AQI / extreme UV / waterlogging alert evaluation.
2. `apiIntegration.test.ts`: Live Express HTTP integration tests for `/health`, `/api/environment/locations`, `/api/environment/carbon-estimate`, `401` auth enforcement, and structured `404` handling.
3. `cpcbAqi.test.ts`: Official CPCB breakpoints interpolation, max sub-index (never averaged), dominant pollutant identification, Minimum-Three Rule rejection (`< 3` pollutants or missing PM), `isOfficialAqi` provenance tagging, and all 6 CPCB AQI categories.
4. `environmentalValidation.test.ts`: Temperature/wind unit conversions, Rothfusz heat index, Magnus-Tetens dew point, wind chill, daylight duration, coordinate validation, stale-reading checks, and Haversine distance.
5. `indiaLocationAndSmartCity.test.ts`: Badlapur East/West pilot, Maharashtra cities, Pan-India 36 states/UTs resolution, coordinate nearest-city resolution, and educational carbon footprint estimation.
6. `phase1LifecycleAndCityScope.test.ts`: Report owner/moderator RBAC boundaries, status transitions, idempotent trust-score awards (`trustScore` 0–100 bounded alongside `reputationPoints`), badge unlocking consistency, and city-scoped analytics/AI filtering across multiple cities.
7. `phase2SecurityAndReliability.test.ts`: `GET /api/groups/:id/members` membership guard, tightened login/reset brute-force rate limits, `tokenVersion` revocation across HTTP & Socket.IO, `GET /ready` & graceful shutdown handlers, structured HTTP request IDs, cascade deletion (`deleteReport` / `DELETE /api/auth/me`), and data export (`GET /api/auth/me/export`).
8. `phase3MobileIntegrationSupport.test.ts`: Notification deep-link metadata, report/comment/notification deletion endpoints, `EnvironmentalPreference` sync (`windSpeedUnit`, alert categories, thresholds), multi-turn City Assistant `history` context, and group message pagination.
9. `phase4Integrations.test.ts`: Strict `parseImdWeatherResponse` parsing (no fabricated default weather values), malformed JSON `400` handling, `AirQualityService` per-provider failure cooldowns & production mock-fallback lock (`503` when disabled), optional weather/AQI partial overview resilience, and FCM HTTP v1 RS256 OAuth2 token + `/api/notifications/devices*` routes.
10. `phase5MapsAndIntelligence.test.ts`: Compound `2dsphere` geospatial index definitions, `$geoWithin` spatial query bounds with `.maxTimeMS(4000)`, same-day duplicate alert severity escalation, and `GET /api/admin/reports` `city`/`priority` filter queries.
11. `phase6ProductionOps.test.ts`: Exponential-backoff MongoDB connection retries, sanitized error tracker & HTTPS webhook telemetry, HSTS/security headers, Render ALB keep-alive timeouts, and `/health` + `/ready` operational summaries.
12. `phase8SocketUploadAndAuth.test.ts`: Real TCP Engine.IO v4 polling Socket.IO tests (missing-token `44` error, revoked `tokenVersion` rejection, `joinGroup` membership + safe invalid-ObjectId handling, `sendMessage` broadcast + ack, clean reconnect) and `POST /api/reports/upload-image` multipart `FormData` upload tests (401 auth, 400 missing file, 415 spoofed JPEG magic bytes, `503` unconfigured Cloudinary, `502` sanitized upstream failure, `201` Cloudinary URL & public ID parsing).
13. `securityAndEnv.test.ts`: Production startup validation (`MONGO_URI`, `JWT_SECRET` strength/placeholders, `CORS_ORIGIN`), password-reset config checks, `escapeRegex` ReDoS neutralization, auth/MIME limits, and security headers.
14. `securityRateLimitBadgesVision.test.ts`: Anti-spoof `TRUST_PROXY` verification, route rate-limit headers, canonical badge sync, Gemini multimodal `inline_data` forwarding & SSRF guards, Cloudinary `503` + HTTP(S) report URL validation, and Badlapur OSM boundaries.
15. `sharedTypesAndContracts.test.ts`: Shared API envelope contracts, civic/environmental categories, DTO shapes, and Badlapur pilot metadata.
16. `smtpReadiness.test.ts`: All six `SMTP_*` variables + `PASSWORD_RESET_SECRET`, mocked Nodemailer `verifyEmailTransport()`, config-only `/health` email readiness, and admin-only RBAC + rate limiting on `POST /api/admin/diagnostics/smtp/verify`.
17. `weatherApiProvider.test.ts`: WeatherAPI.com response mapping, WMO condition/alert codes, timezone sunrise/sunset normalization, error classification (`2007` quota, `429`), attribution checks, and cooldown recovery.
18. `weatherReliability.test.ts`: Open-Meteo parsing, upstream retry classification, stale-cache & DB observation fallback, WeatherAPI/IMD/Open-Meteo failover precedence, and `getWeatherOptional` error propagation.

### Mobile (`mobile/__tests__/` — `12` test files / suites; `70` passing tests via Jest)
1. `componentsAndScreens.test.tsx`: `MiniBarChart`, `WeatherScreen` (3d vs 7d headings, attribution link, icons), `AirQualityScreen`, `EnvironmentalAlertsScreen`, and `CitySelectorScreen`.
2. `designSystem.test.tsx`: Theme switching, design tokens, and `ThemeScreen` transitions.
3. `environment.test.ts`: Badlapur pilot defaults, `resolveEnvironmentConfig` debug/release isolation, `validateProductionApiUrl`, report category sets, and notification permissions.
4. `imageHandling.test.tsx`: `normalizeImageUri` scheme/Cloudinary HTTPS normalization, `image/jpg` MIME normalization, `SafeImage` broken-image recovery, and `ReportDetailsScreen` / `ProfileScreen` image UI.
5. `locationAndNearby.test.tsx`: `useLocation` provider fallback (`playServices` -> `android`), timeouts, `AppState` resume auto-retry, coordinate bounds, and `PlacesScreen`.
6. `monitoringAndReliability.test.tsx`: `EnvironmentalMonitoringScreen` GPS gating (no silent city-center substitution), Axios `429`/Cloudflare/timeout normalization, `ThemeScreen` -> `DesignShowcase`, and `BadgesScreen` retry states.
7. `phase1Reliability.test.tsx`: Report moderator-control visibility RBAC, `EnvironmentalAlertsScreen` explicit error vs honest empty states, `ContributionHistoryScreen`/`LeaderboardScreen` error handling, and `/100` bounded `trustScore` display.
8. `phase3MobileFeatures.test.tsx`: Notification deep-linking metadata navigation, comment/notification delete, SOS resolution UI, wind unit toggle (`km/h`/`m/s`), alert subscription preferences sync, multi-turn AI chat history, `GroupChatScreen` pagination, and clustered `SerpentisMap` markers.
9. `phase4Integrations.test.tsx`: Null telemetry exclusion when optional weather fields are unavailable, Android channel & honest FCM unavailability messaging in `NotificationsScreen`, and device token helper guards.
10. `phase5MapsAndIntelligence.test.tsx`: `MapScreen` Smart City layer error recovery retry banner and coordinate dependency stability.
11. `phase7ReleaseReadiness.test.ts`: Gradle `buildTypes.release` `usesCleartextTraffic: "false"`, `minifyEnabled`, exclusion of `signingConfigs.debug`, `proguard-rules.pro` native-module coverage, and HTTPS production URL validation.
12. `phase8NavigationAndFlows.test.tsx`: `LoginScreen` empty/API failure error banners + navigation flows (`ForgotPassword`, `Signup`, `Home`), `ReportIssueScreen` gallery preview/removal & Cloudinary upload error surfacing, and Maestro `.maestro/*.yaml` screen-copy contract checks.

### Maestro End-to-End Smoke Suite (`mobile/.maestro/`)
Device/emulator flows targeting verified screen copy (`config.yaml`, `01-auth-and-onboarding.yaml`, `02-environment-and-map.yaml`, `03-report-and-sos-flow.yaml`; see `mobile/.maestro/README.md`).

---

## 2. Verification Commands & CI Jobs

```powershell
# Unified root check (server build + tests, mobile tsc + eslint + jest)
npm run check:all

# Backend build & tests
cd server
npm run build
npm test

# Mobile typecheck, ESLint & Jest
cd mobile
npm run typecheck
npm run lint
npm test -- --watchAll=false

# Android R8 Release Verification (Windows short path or Linux)
cd mobile\android
.\gradlew.bat assembleRelease bundleRelease -PENABLE_PROGUARD=true -PSERPENTIS_API_URL=https://serpentis-api.onrender.com/api --no-daemon

# Maestro Android Device/Emulator Smoke Suite
maestro test mobile/.maestro/
```

**GitHub Actions (`.github/workflows/ci.yml`):**
Runs `Backend Build & Tests`, `Mobile TypeScript, ESLint & Jest`, `Git Hygiene & Secret Checks`, and `Android Release Build (R8)` (`./gradlew assembleRelease -PENABLE_PROGUARD=true`).
