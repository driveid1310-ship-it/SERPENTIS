# SERPENTIS — System Architecture

## 1. Platform Overview
SERPENTIS integrates **Civic Intelligence** (citizen issue reporting, duplicate detection, MapLibre civic pins, SOS emergency dispatch, community groups, Socket.IO real-time chat, heritage/public services, canonical badges, bounded trust scores) with **Environmental & Climate Intelligence** (multi-provider weather, CPCB National AQI, monitoring, severity-escalating risk alerts, city-scoped analytics, multi-turn AI city assistant, and city intelligence scores) in one unified platform.

## 2. Layered Backend Architecture (`server/src/`)
- **HTTP & Realtime Layer:** `app.ts`, `server.ts` (Render ALB keep-alive timeouts & graceful `SIGTERM`/`SIGINT` drain), `socket.ts` (JWT + `tokenVersion` revocation handshake & `GroupMember` room guards), `middleware/` (`authMiddleware`, `roleMiddleware`, `adminMiddleware`, `uploadMiddleware`, `rateLimitMiddleware`, `requestLogger` `X-Request-Id`, `errorMiddleware` sanitized error telemetry), and `config/` (`database.ts` exponential-backoff Atlas connection recovery, `cloudinary.ts`, `envValidation.ts`).
- **Route & Controller Layer:** `11` mounted API route modules (`105` route endpoints across `/api/auth`, `/api/admin`, `/api/reports`, `/api/comments`, `/api/sos`, `/api/users`, `/api/notifications`, `/api/places`, `/api/public-services`, `/api/groups`, `/api/environment`), alongside `GET /health`, `GET /ready`, and `GET /`.
- **Domain Service Layer (`server/src/services/`):**
  - `data-providers/`: `types.ts` interfaces (`WeatherProvider`, `AirQualityProvider`, `AlertProvider`, `AIProvider`), `WeatherApiWeatherProvider`, `OpenMeteoWeatherProvider`, strict `ImdWeatherProvider`.
  - `weather/`: `WeatherService` (provider failover cooldowns, caching, scientific indices, snapshot persistence).
  - `air-quality/`: `CpcbAqiCalculator`, `CpcbDataGovProvider`, `OpenAqAirQualityProvider`, `OpenMeteoAirQualityProvider`, `AirQualityService` (provider cooldowns & production mock-fallback lock).
  - `environmental/`: `EnvironmentalCacheService` (TTL + in-flight deduplication), `EnvironmentalValidationService`, `EnvironmentalMonitoringService`, `EnvironmentalAlertService` (fingerprint deduplication & severity escalation).
  - `analytics/`: `ClimateAnalyticsService` (city-scoped aggregation).
  - `ai/`: `CityIntelligenceAIService` (`OpenAIProvider`, `GeminiAIProvider`, `DeterministicFallbackAIProvider`, multi-turn `history`, city-scoped hotspots).
  - `intelligence/`: `CityIntelligenceScoreService` (transparent provenance & null-telemetry exclusion).
  - `smartcity/`: `SmartCityCapabilitiesService`.
  - `location/`: `IndiaLocationService` (Badlapur East/West pilot -> Maharashtra -> Pan-India hierarchy).
  - `push/`: `FcmPushService` (native RS256 Google OAuth2 HTTP v1 notification dispatch + stale `UNREGISTERED` token cleanup).
  - `auth/`: `accountLifecycleService` (cascade cleanup + JSON export + `tokenVersion` revocation).

## 3. Mobile Architecture (`mobile/src/`)
- **Providers (`AppProvider.tsx`):** `ThemeProvider` -> `CityProvider` (selected city, °C/°F unit, `km/h`/`m/s` wind unit) -> `AuthProvider` (Keychain session + optional push token registration).
- **Navigation (`AppNavigator.tsx`):** `MainTabs` (`HomeTab`, `Map`, `ReportIssue`, `Community`, `Profile`) + `RootStackParamList` covering auth/recovery, civic/SOS flows, deep-linked notifications, and all environmental/smart-city screens (`37` screen files).
- **Native Bridges (`mobile/android/...`):** `SerpentisConfigModule.kt` (`API_BASE_URL`, debug/release isolation) and `SerpentisNotificationModule.kt` (Android O+ channels `serpentis_sos`, `serpentis_alerts`, `serpentis_general`).
- **Environment & Networking (`mobile/src/config/env.ts`, `axios.ts`, `socket.ts`):** Debug builds default to `http://10.0.2.2:5000/api`; release builds enforce HTTPS-only validation (`validateProductionApiUrl`) and R8 minification (`-PENABLE_PROGUARD=true`).
- **Data Integrity Rule:** Observed measurements, modeled estimates, forecasts, citizen-submitted estimates, and unavailable telemetry (`null`) are explicitly typed and visually distinguished across backend payloads and mobile UI.

## 4. Production Deployment Architecture
- **Live Backend Target:** Deployed on Render at `https://serpentis-api.onrender.com` (REST base `/api`, Socket.IO at root, `GET /health` and `GET /ready` verified `200 OK` on Dec 26, 2026 with `WeatherAPI.com`, `SMTP`, and `Cloudinary` active — see [DEPLOYMENT.md](../deployment/DEPLOYMENT.md)).
- **Database:** MongoDB Atlas (`mongodb+srv://...` over TLS) with `22` Mongoose models, TTL observation caches, and compound `2dsphere` geospatial indexes.
