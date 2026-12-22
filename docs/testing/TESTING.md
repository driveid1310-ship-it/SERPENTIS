# SERPENTIS — Testing & Quality Assurance

## 1. Test Suites Implemented

### Backend (`server/tests/`) — Executed via `npm test` (`tsx --test`)
1. `cpcbAqi.test.ts`: Official CPCB breakpoints interpolation, max sub-index (never averaged), dominant pollutant identification, Minimum-Three Rule rejection (< 3 pollutants or missing PM2.5/PM10), modeled vs official flag (`isOfficialAqi`), invalid/negative value rejection, and all 6 CPCB AQI category bounds.
2. `environmentalValidation.test.ts`: °C/°F and km/h↔m/s conversions, Rothfusz heat index, Magnus-Tetens dew point, wind chill, daylight duration, coordinate validation, stale-reading checks, and Haversine distance.
3. `alertsAndCache.test.ts`: Concurrent in-flight request deduplication, TTL cache invalidation, and heatwave / poor AQI / extreme UV / waterlogging alert evaluation.
4. `indiaLocationAndSmartCity.test.ts`: Badlapur East/West pilot, Maharashtra cities, Pan-India 36 states/UTs resolution, coordinate nearest-city resolution, and educational carbon footprint calculator.
5. `apiIntegration.test.ts`: Live Express HTTP integration tests for `/health`, `/api/environment/locations`, `/api/environment/carbon-estimate`, `401` auth enforcement, and structured `404` handling.
6. `securityAndEnv.test.ts`: Server environment validation rules (`MONGO_URI`, `JWT_SECRET` strength/placeholders, production `CORS_ORIGIN`), password-reset config safety, `escapeRegex` ReDoS neutralization, auth/MIME limits, and security headers.
7. `sharedTypesAndContracts.test.ts`: Shared API envelope contracts, civic/environmental categories, DTO shapes, and Badlapur pilot metadata.
8. `securityRateLimitBadgesVision.test.ts`: Anti-spoof `X-Forwarded-For` / `TRUST_PROXY` verification, route rate-limit headers across reports/groups/places/comments/users, canonical badge synchronization (`updateUserBadges` <-> `getMyBadges`), Gemini multimodal `inline_data` forwarding & SSRF guards, Cloudinary placeholder `503` + `/health` `imageUpload.configured` + non-HTTP(S) report URL rejection, Socket.IO Engine.IO v4 JWT handshake & `GroupMember` room authorization, and Badlapur pilot OSM bounds.
9. `smtpReadiness.test.ts`: Full validation of all six `SMTP_*` variables and `PASSWORD_RESET_SECRET`, `verifyEmailTransport()` with mocked Nodemailer transport (success, `EAUTH`, timeout, socket errors, transport cleanup, secret sanitization), config-only `GET /health` `providers.email` status, admin-only RBAC + rate limits on `POST /api/admin/diagnostics/smtp/verify` (`401` unauthenticated, `403` citizen & moderator, `429` rate limit, `200`/`503` admin), and password-reset email flow regression checks.

### Mobile (`mobile/__tests__/`) — Executed via `npm test -- --watchAll=false` (Jest)
1. `environment.test.ts`: Badlapur pilot coordinates (`DEFAULT_PILOT_CITY`, `MAP_TEST_INITIAL_COORDINATE`), release/dev `resolveEnvironmentConfig` (default dev `emulator` target + explicit `remote` opt-in) and `validateProductionApiUrl` HTTPS enforcement, combined civic + environmental report category coverage, and notification permission tests.
2. `componentsAndScreens.test.tsx`: `MiniBarChart` empty state, `WeatherScreen` live data rendering, `AirQualityScreen` modeled vs official badge & CPCB NAQI display, `EnvironmentalAlertsScreen` alerts & precautions, and `CitySelectorScreen` city list.
3. `designSystem.test.tsx`: Theme switching, design tokens, and `ThemeScreen` state transitions.
4. `locationAndNearby.test.tsx`: `useLocation` permission granted/denied/blocked/disabled/timeout/watch lifecycle, `playServices` -> `android` fallback, fake-timer hang guard, `AppState` resume auto-retry & stale coordinate clear, invalid coordinate guards on `fetchNearbyReports`, and `PlacesScreen` nearby search.
5. `monitoringAndReliability.test.tsx`: `EnvironmentalMonitoringScreen` GPS invocation/retry/settings and refusal of silent city-center coordinate fallback, Axios 429/Cloudflare/timeout normalization, `ThemeScreen` -> `DesignShowcase`, and `BadgesScreen` error/retry states.
6. `imageHandling.test.tsx`: `normalizeImageUri` scheme + HTTPS Cloudinary upgrades, `image/jpg` upload MIME normalization & 503 `ReportImageUploadError` propagation, `SafeImage` broken-image fallback/Retry/URI-change reset, and `ReportDetailsScreen` + `ProfileScreen` image failure/recovery states.

## 2. Verification Commands
```powershell
# Unified root workspace pipeline (server build + tests, mobile tsc + eslint + jest)
npm run check:all

# Backend build & tests
cd server
npm run build
npm test

# Mobile type-check, lint & tests
cd mobile
npx tsc --noEmit
npx eslint src
npm test -- --watchAll=false
```
