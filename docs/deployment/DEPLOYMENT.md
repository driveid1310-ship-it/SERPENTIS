# SERPENTIS — Production Deployment & Architecture Guide

This guide covers backend deployment on **Render**, database integration with **MongoDB Atlas**, **React Native (Android)** production configuration, environment variable requirements, observed platform limitations, and troubleshooting.

---

## 1. Live Backend Deployment (Render) & Observed Status

The SERPENTIS Express + Socket.IO backend is deployed on Render:

- **Base Service URL:** `https://serpentis-api.onrender.com`
- **REST API Base URL:** `https://serpentis-api.onrender.com/api`
- **Socket.IO Server URL:** `https://serpentis-api.onrender.com` (HTTPS/WSS transport at `/socket.io/`)
- **Health Check Endpoint:** `GET https://serpentis-api.onrender.com/health`

### Observed Live Service Status (December 19, 2026)

Read-only header diagnostics on `https://serpentis-api.onrender.com` observed:
- `GET /health` returned **HTTP `429 Too Many Requests`** with headers `x-render-routing: hibernate-rate-limited`, `server: cloudflare`, and `rndr-id: ...` (caused by Render Free instance hibernation wakeup throttling at edge routing, not Express `rateLimitMiddleware.ts`).
- `GET /` returned **HTTP `429`** with `cf-mitigated: challenge` (Cloudflare Managed Challenge interstitial).
- Consequently, live Render responses remain externally blocked/unverified until the Render service is awake/upgraded to an always-on instance and Cloudflare challenge policy for API clients is configured appropriately.

### Verifying Backend Health (Local or Awake Host)

```powershell
# PowerShell verification
Invoke-RestMethod -Uri "https://serpentis-api.onrender.com/health" | ConvertTo-Json -Depth 4
```

Expected `200 OK` JSON fields from `/health` (`server/src/app.ts`):
- `success`: `true`
- `service`: `"SERPENTIS API"`
- `status`: `"ok"`
- `timestamp`: ISO-8601 server timestamp
- `database.state`: `"connected"` when Mongoose has an active MongoDB / MongoDB Atlas connection
- `providers`: availability status for `weather`, `airQuality`, `ai`, `imageUpload` (`{ provider: "cloudinary", configured: boolean }`), and `email` (`{ provider: "smtp", configured: boolean, passwordResetSecretConfigured: boolean, ready: boolean, liveConnectivityVerified: false, verificationMode: "configuration-only" }`)
- `cache`: in-memory TTL cache statistics from `EnvironmentalCacheService`

### Configuration Readiness vs. Live SMTP Verification

- **`GET /health` (`providers.email`):** Reports configuration readiness synchronously (`configured`, `passwordResetSecretConfigured`, `ready`) without opening network sockets (`liveConnectivityVerified: false`, `verificationMode: "configuration-only"`). A temporary Gmail outage never marks `/health` unhealthy, and no hostnames, usernames, passwords, or secrets are exposed.
- **`POST /api/admin/diagnostics/smtp/verify`:** Protected diagnostic endpoint restricted strictly to authenticated **`admin`** users (`authMiddleware` + `authorizeRoles("admin")`; unauthenticated calls return `401`, `citizen` and `moderator` roles receive `403`, and rate-limiting enforces `10` checks per 15 minutes). Triggers `verifyEmailTransport()` (`transporter.verify()`) without sending any email or OTP and returns sanitized connectivity/authentication state (`200` with `status: "verified"`, or `503` with `unconfigured`, `auth_failed`, `timeout`, or `connection_failed`).

---

## 2. Deployment Architecture Overview

```text
+-----------------------------------+        HTTPS REST (/api/*)        +-----------------------------------+
|  React Native Android App         | --------------------------------> |  Render Web Service               |
|  - BuildConfig.API_BASE_URL       | <-------------------------------- |  - Node.js >= 22.11 / Express 5   |
|  - SerpentisConfigModule (Kotlin) |        WSS Socket.IO (/)          |  - Socket.IO 4 (JWT handshake)    |
|  - Axios + react-native-keychain  | <===============================> |  - assertValidServerEnvironment() |
+-----------------------------------+                                   +-----------------+-----------------+
                                                                                          |
                             +------------------------------------------------------------+---------------------------+
                             |                                                            |                           |
                             v                                                            v                           v
              +------------------------------+                          +-------------------------------+   +----------------------+
              | MongoDB Atlas                |                          | Environmental Gateways        |   | Optional Services    |
              | - TLS (mongodb+srv://)       |                          | - WeatherAPI / Open-Meteo     |   | - Cloudinary (media) |
              | - 2dsphere GeoJSON indexes   |                          | - OpenAQ / CPCB / IMD (keys)  |   | - SMTP (OTP emails)  |
              +------------------------------+                          +-------------------------------+   +----------------------+
```

- **Authentication & Realtime:** REST requests carry `Authorization: Bearer <jwt>` headers; Socket.IO connections pass the JWT token in `socket.handshake.auth.token` (see `mobile/src/services/socket.ts` and `server/src/socket.ts`).
- **CORS Enforcement:** Both Express HTTP (`server/src/app.ts`) and Socket.IO (`server/src/socket.ts`) read `getCorsOrigins()` from `server/src/config/envValidation.ts` using `CORS_ORIGIN`.
- **Proxy Header Trust (`TRUST_PROXY`):** Express sets `app.set('trust proxy', parseTrustProxySetting(process.env.TRUST_PROXY))`. Leave `TRUST_PROXY=false` locally so arbitrary clients cannot spoof `X-Forwarded-For`; set `TRUST_PROXY=1` on Render so rate limiting extracts the trusted client IP.

---

## 3. Deploying the Backend Service on Render

### Render Service Settings

| Setting | Recommended Value | Notes |
| :--- | :--- | :--- |
| **Environment** | `Node` (`>= 22.11.0`) | Matches `server/package.json` & `.github/workflows/ci.yml` |
| **Root Directory** | `server` | Isolates backend dependencies and TypeScript build |
| **Build Command** | `npm ci && npm run build` | Installs lockfile deps and compiles `src/` to `dist/` (`tsc`) |
| **Start Command** | `npm start` | Runs `node dist/server.js` |
| **Health Check Path** | `/health` | Returns `200 OK` with MongoDB & provider status |

Before starting the HTTP server, `server/src/server.ts` executes `assertValidServerEnvironment()` and then `await connectDB()`. Startup aborts immediately if `MONGO_URI`, `JWT_SECRET`, or `CORS_ORIGIN` fails production validation.

### Required & Optional Backend Environment Variables

Configure all backend secrets exclusively in the host's environment variables / secret manager (never commit `server/.env`).

| Variable | Required in Production | Purpose & Validation Rules (`server/.env.example` / `envValidation.ts`) |
| :--- | :---: | :--- |
| `NODE_ENV` | **Yes** (`production`) | Enables strict production environment validation rules. |
| `PORT` | Platform-managed | Port bound by `http.createServer` (Render injects `PORT`; defaults to `5000` locally). |
| `MONGO_URI` | **Yes** | MongoDB connection URI (`mongodb+srv://...` for Atlas). Startup fails if unset; warns if `localhost`/`127.0.0.1` is used when `NODE_ENV=production`. |
| `JWT_SECRET` | **Yes** | HMAC signing key for user session JWTs. In production, must be non-placeholder and **>= 32 bytes**. |
| `JWT_EXPIRES_IN` | Optional | JWT lifetime expression (defaults to `7d`). |
| `CORS_ORIGIN` | **Yes** | Comma-separated allowed origins. Wildcard `*` or empty value is **rejected** when `NODE_ENV=production`. |
| `TRUST_PROXY` | Recommended (`1`) | Reverse-proxy trust (`false` locally to block `X-Forwarded-For` spoofing; `1` behind Render/Cloudflare). |
| `PASSWORD_RESET_SECRET` | Recommended (`>= 32` bytes) | HMAC secret (non-placeholder) for password reset OTP digests. If missing/weak, password reset routes return `503`. |
| `SMTP_HOST` | Required for Password Reset | SMTP server hostname for `nodemailer` OTP delivery (`503` if SMTP is incomplete). |
| `SMTP_PORT` | Required for Password Reset | SMTP port (`1`–`65535`, e.g., `587`). |
| `SMTP_SECURE` | Required for Password Reset | Must be literal `"true"` or `"false"`. |
| `SMTP_USER` | Required for Password Reset | SMTP username. |
| `SMTP_PASSWORD` | Required for Password Reset | SMTP password / app password. |
| `SMTP_FROM` | Required for Password Reset | Sender identity header (e.g., `"SERPENTIS <no-reply@example.com>"`). |
| `CLOUDINARY_CLOUD_NAME` | Required for Photos | Cloudinary account cloud name (`server/src/config/cloudinary.ts`). |
| `CLOUDINARY_API_KEY` | Required for Photos | Cloudinary API key for `POST /api/reports/upload-image` streaming. |
| `CLOUDINARY_API_SECRET` | Required for Photos | Cloudinary API secret. If missing or a placeholder value, uploads return HTTP `503` (`IMAGE_UPLOAD_UNCONFIGURED`). |
| `WEATHERAPI_KEY` | Recommended | WeatherAPI.com API key (`WeatherApiWeatherProvider.ts`; free tier 100,000 calls/month). When set, WeatherAPI.com serves as the primary weather provider (unless `IMD_*` or `WEATHER_PRIMARY_PROVIDER=openmeteo` overrides it). |
| `WEATHERAPI_BASE_URL` | Optional | Override for WeatherAPI base URL (defaults to `https://api.weatherapi.com/v1`). Must use `https://` in production (`http://localhost` / `127.0.0.1` loopback allowed only for local testing). |
| `WEATHER_PRIMARY_PROVIDER` | Optional | Weather provider selection priority (`auto` \| `weatherapi` \| `openmeteo`; defaults to `auto`, prioritizing IMD -> WeatherAPI -> Open-Meteo). |
| `OPEN_METEO_BASE_URL` | Optional | Override for Open-Meteo weather base URL (defaults to `https://api.open-meteo.com/v1`, zero-key fallback; non-commercial CC BY 4.0 license). |
| `OPEN_METEO_AQ_BASE_URL` | Optional | Override for Open-Meteo air quality base URL (defaults to `https://air-quality-api.open-meteo.com/v1`). |
| `ENVIRONMENTAL_ALLOW_MOCK_FALLBACK` | Optional | If `"true"`, logs a production warning when upstream weather/AQI feeds fail. |
| `DATA_GOV_IN_API_KEY` | Optional | Official CPCB / data.gov.in API key (`CpcbDataGovProvider.ts`). |
| `DATA_GOV_IN_AQI_RESOURCE_ID` | Optional | CPCB dataset resource identifier (example default in `server/.env.example`). |
| `OPENAQ_API_BASE_URL` | Optional | OpenAQ v3 base URL (defaults to `https://api.openaq.org/v3`). |
| `OPENAQ_API_KEY` | Optional | OpenAQ v3 API key for ground station measurements. |
| `IMD_API_BASE_URL` | Optional | India Meteorological Department portal base URL (`https://api.imd.gov.in`). |
| `IMD_API_KEY` | Optional | IMD API key (requires institutional registration + static egress IP). |
| `IMD_JWT_TOKEN` | Optional | IMD authentication JWT token. |
| `AI_PROVIDER` | Optional | City Assistant AI backend: `none` (deterministic fallback), `openai`, or `gemini`. |
| `OPENAI_API_KEY` / `OPENAI_MODEL` | Optional | OpenAI credentials and model ID when `AI_PROVIDER=openai`. |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | Optional | Gemini credentials and model ID when `AI_PROVIDER=gemini`. |

---

## 4. MongoDB Atlas Integration

SERPENTIS uses Mongoose (`server/src/config/database.ts`) to connect directly to `MONGO_URI`.

1. **Provision Cluster & Database User:**
   - Create an Atlas cluster and a dedicated database user with read/write permissions scoped to the SERPENTIS database.
   - Store the `mongodb+srv://...` connection string strictly in Render's `MONGO_URI` environment variable (never commit credentials or paste raw URIs into mobile code).
2. **Network Access & TLS:**
   - Ensure Atlas **Network Access** permits outbound connections from your Render service's egress IPs (or static outbound IPs on paid Render tiers; for dynamic free-tier egress IPs, review Atlas IP access policies carefully alongside strong database credentials and TLS).
3. **Geospatial `2dsphere` Indexes & Seed Data:**
   - Civic reports, public services (`PublicService`), and places (`Place`) rely on MongoDB `2dsphere` geospatial indexes for `/nearby` proximity queries.
   - When initializing a fresh database, seed pilot location data from `server/` (`npm run seed:badlapur` for the Badlapur pilot OSM dataset, or `npx tsx src/scripts/seedMumbai.ts`) and verify database connectivity with `npx tsx src/scripts/checkDB.ts`.

---

## 5. Mobile Client Production Build (Android)

`mobile/src/config/env.ts` resolves `API_BASE_URL` dynamically instead of reading hardcoded LAN URLs:

1. Debug builds (`__DEV__ === true`) leave `BuildConfig.API_BASE_URL` empty by default (`DEV_TARGET = 'emulator'` → `http://10.0.2.2:5000/api`) unless `-PSERPENTIS_API_URL` is supplied.
2. At Gradle build time (`mobile/android/app/build.gradle`), `SERPENTIS_API_URL` (Gradle `-P` property) or `SERPENTIS_API_BASE_URL` / `SERPENTIS_API_URL` (shell environment variable) is written into `BuildConfig.API_BASE_URL` (`SerpentisConfigModule` exposes it synchronously to JS via `NativeModules.SerpentisConfig`). Release builds default to `https://serpentis-api.onrender.com/api` if omitted.
3. In release builds (`__DEV__ === false`), `validateProductionApiUrl()` enforces `https://` and blocks empty values, `http://`, `localhost`, `127.0.0.1`, `10.0.2.2`, and private RFC1918 LAN IP ranges. If invalid or omitted, `App.tsx` renders `"SERPENTIS Configuration Required"` and Axios rejects requests before sending traffic.
4. `buildTypes.release` sets `manifestPlaceholders = [usesCleartextTraffic: "false"]`.

### Building Against the Production Backend

1. Configure production upload signing via `mobile/android/keystore.properties` or `SERPENTIS_UPLOAD_*` env vars (never ship `debug.keystore` or commit `.keystore` / `keystore.properties` files; copy `mobile/android/keystore.properties.example`). See [ANDROID_RELEASE_GUIDE.md](ANDROID_RELEASE_GUIDE.md) for `keytool` and CI environment variable options.
2. Build an APK or Play Store App Bundle (`.aab`) pointing to your HTTPS backend:

```powershell
cd mobile\android

# Release APK connected to the live HTTPS backend
.\gradlew.bat assembleRelease -PSERPENTIS_API_URL=https://serpentis-api.onrender.com/api

# Or Google Play Store Android App Bundle (.aab)
.\gradlew.bat bundleRelease -PSERPENTIS_API_URL=https://serpentis-api.onrender.com/api
```

`mobile/src/services/socket.ts` automatically strips the trailing `/api` path from `API_BASE_URL` so Socket.IO connects to the HTTPS origin (`https://serpentis-api.onrender.com`).

---

## 6. Current Operational Limitations

Be aware of the following active deployment limitations:

1. **Render Free Tier Spin-Down & Shared Egress Rate Limits:**
   - Render Free instances spin down after ~15 minutes of inactivity, causing initial cold-start latency (`~15–30s`), and earlier external probes on December 19, 2026 observed `HTTP 429` (`x-render-routing: hibernate-rate-limited`) / Cloudflare edge challenges during hibernation.
   - Shared egress on Render Free caused Open-Meteo rate limiting (`HTTP 429`), which `WeatherAPI.com` (`WEATHERAPI_KEY`) resolves as the primary weather provider with Open-Meteo retained as automatic fallback. Upgrading to an always-on Render tier is recommended before wide public launch.
2. **SMTP & Password Reset Validation (`GET /health`):**
   - All six SMTP variables (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`) and a `>= 32`-byte `PASSWORD_RESET_SECRET` are checked on startup (`validateServerEnvironment()`) and reflected cleanly in `GET /health` (`providers.email.configured` / `providers.email.ready`) without exposing secrets.
   - When SMTP credentials are omitted on another environment, password-reset requests fail closed with HTTP `503` (`EmailConfigurationError` in `server/src/services/emailService.ts`) until configured and verified via `POST /api/admin/diagnostics/smtp/verify`. Live Render currently reports `providers.email.ready: true`.
3. **Cloudinary Media Uploads (`GET /health`):**
   - Live Render currently reports `providers.imageUpload.configured: true`. When `CLOUDINARY_*` credentials are omitted or placeholder elsewhere, `POST /api/reports/upload-image` fails cleanly with HTTP `503` (`IMAGE_UPLOAD_UNCONFIGURED`), while text-only civic reports and existing records continue working normally.
4. **Optional Environmental, Licensing & AI Keys:**
   - Weather runs live through `WeatherAPI.com` (`WEATHER_PRIMARY_PROVIDER=auto`) when `WEATHERAPI_KEY` is configured (3-day daily forecast + 24h hourly on free tier, requiring clickable attribution to `https://www.weatherapi.com/`). Without `WEATHERAPI_KEY`, or when WeatherAPI is on cooldown, weather falls back to `Open-Meteo` (note Open-Meteo's free tier is restricted to non-commercial use under CC BY 4.0).
   - Without `DATA_GOV_IN_API_KEY`, `OPENAQ_API_KEY`, or `IMD_API_KEY`, air quality continues using modeled `Open-Meteo` feeds (`isOfficialAqi: false`, labeled `Modeled Estimate`).
   - Without `OPENAI_API_KEY` or `GEMINI_API_KEY` (`AI_PROVIDER=none`), the City Intelligence Assistant uses its deterministic fallback engine and image recognition reports unavailable cleanly rather than guessing from text.

---

## 7. Deployment & Connectivity Troubleshooting

| Symptom / Error | Likely Cause | Resolution |
| :--- | :--- | :--- |
| **`HTTP 429` + `x-render-routing: hibernate-rate-limited` or Cloudflare challenge** | Render Free instance sleeping or Cloudflare edge challenge on `.onrender.com` | Wait 15–30s and retry `/health`, upgrade Render tier to always-on, or configure custom domain / Cloudflare WAF rules for API mobile clients |
| **First mobile request times out (`30000ms` exceeded)** | Render Free instance is waking from idle sleep (cold start) | Hit `GET https://serpentis-api.onrender.com/health` until `status: "ok"` returns, then retry the mobile action (or point debug builds to local server) |
| **Render startup fails with `CORS_ORIGIN must not be "*"` or `JWT_SECRET` error** | `NODE_ENV=production` triggers strict validation in `envValidation.ts` | Set `JWT_SECRET` and `PASSWORD_RESET_SECRET` to non-placeholder strings `>= 32` bytes, and set `CORS_ORIGIN` to explicit comma-separated origins instead of `*` |
| **`MongoServerSelectionError` / startup exit code `1`** | Invalid `MONGO_URI` or MongoDB Atlas Network Access blocking Render egress | Verify `MONGO_URI` syntax (`mongodb+srv://...`), database user permissions, and Atlas Network Access rules |
| **Mobile app shows `"SERPENTIS Configuration Required"`** | Release APK/AAB built without valid public `https://` `SERPENTIS_API_URL` | Rebuild release with `-PSERPENTIS_API_URL=https://serpentis-api.onrender.com/api` (must be public `https://`) |
| **Password reset returns HTTP `503`** | Missing/short `PASSWORD_RESET_SECRET` or incomplete/invalid `SMTP_*` variables (`emailService.ts`) | Provision all six valid `SMTP_*` settings and a 32+ byte non-placeholder `PASSWORD_RESET_SECRET` on the backend host, check `/health` `providers.email.ready`, and verify live auth via admin `POST /api/admin/diagnostics/smtp/verify` |
| **Report photo upload returns HTTP `503` (`IMAGE_UPLOAD_UNCONFIGURED`)** | Missing or placeholder `CLOUDINARY_*` credentials (`cloudinary.ts`) | Provision valid `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` on Render (`GET /health` reports `providers.imageUpload.configured`; JPEG/PNG/WebP accepted) |
| **Socket.IO chat fails to connect** | Missing JWT token or `CORS_ORIGIN` mismatch (`server/src/socket.ts`) | Confirm user is authenticated (`socket.handshake.auth.token` present) and `API_BASE_URL` uses `https://` without an extra trailing slash after `/api` |
