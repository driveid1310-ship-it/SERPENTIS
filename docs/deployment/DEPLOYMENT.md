# SERPENTIS — Production Deployment & Architecture Guide

This guide documents backend deployment on **Render**, **MongoDB Atlas** database configuration, **React Native (Android)** R8 release builds, full environment variable requirements, verified live production status, and operational troubleshooting.

---

## 1. Live Backend Deployment (Render) & Verified Status

The SERPENTIS Express 5 + Socket.IO 4 backend runs on Render:

- **Base Service URL:** `https://serpentis-api.onrender.com`
- **REST API Base URL:** `https://serpentis-api.onrender.com/api`
- **Socket.IO Server URL:** `https://serpentis-api.onrender.com` (HTTPS/WSS transport at `/socket.io/`)
- **Liveness Probe:** `GET https://serpentis-api.onrender.com/health`
- **Readiness Probe:** `GET https://serpentis-api.onrender.com/ready`

### Verified Live Service Status (December 26, 2026)

Direct live GET checks against `https://serpentis-api.onrender.com` confirmed:
- `GET /health` -> **`200 OK`**:
  - `database.state: "connected"` (MongoDB Atlas connected, `reconnectCount: 0`)
  - `providers.weather.primaryProvider: "WeatherAPI.com"` (`weatherApiConfigured: true`, `openMeteoAvailable: true`)
  - `providers.airQuality.openMeteoAqAvailable: true` (`cpcbConfigured: false`, `openAqConfigured: false`)
  - `providers.imageUpload: { provider: "cloudinary", configured: true }`
  - `providers.email: { provider: "smtp", configured: true, passwordResetSecretConfigured: true, ready: true, verificationMode: "configuration-only" }`
  - `providers.push: { provider: "fcm-http-v1", configured: false }` (awaiting Firebase service account env vars + Android `google-services.json`)
  - `operations: { errorMonitoring: { enabled: true, mode: "structured-console" }, rateLimitStore: "in-memory", cacheStore: "in-memory" }`
- `GET /ready` -> **`200 OK`** (`status: "ready"`, `database.state: "connected"`)
- `GET /api/environment/weather?slug=badlapur-maharashtra` -> **`200 OK`** (`provider: "WeatherAPI.com"`)

### Verifying Backend Health & Readiness

```powershell
Invoke-RestMethod -Uri "https://serpentis-api.onrender.com/health" | ConvertTo-Json -Depth 4
Invoke-RestMethod -Uri "https://serpentis-api.onrender.com/ready" | ConvertTo-Json -Depth 4
```

### Operational Hardening (Phase 6) & Runbook
- **Startup & Reconnection (`server/src/config/database.ts`):** `connectDB()` runs exponential-backoff retries (4 attempts) with `serverSelectionTimeoutMS: 8000`, `socketTimeoutMS: 45000`, and `maxPoolSize: 20`.
- **Keep-Alive & Graceful Shutdown (`server/src/server.ts`):** `keepAliveTimeout` (`65000` ms) and `headersTimeout` (`66000` ms) exceed Render's reverse-proxy idle timeout; `SIGTERM`/`SIGINT` triggers clean HTTP + Socket.IO + MongoDB drain.
- **Error Telemetry (`server/src/middleware/errorMiddleware.ts`):** Reports sanitized 5xx and process exception payloads without secrets (forwarding optionally to HTTPS `ERROR_REPORTING_WEBHOOK_URL`).
- **Admin SMTP Live Probe (`POST /api/admin/diagnostics/smtp/verify`):** Restricted to `admin` role (`10 / 15m`; `403` for citizens/moderators) to run live `nodemailer` `transporter.verify()` without keeping sockets open on `/health`.
- See [OPERATIONS_RUNBOOK.md](OPERATIONS_RUNBOOK.md) for backup, restore, alert triage, and scaling guidance.

---

## 2. Deployment Architecture Overview

```text
+-----------------------------------+        HTTPS REST (/api/*)        +-----------------------------------+
|  React Native Android App         | --------------------------------> |  Render Web Service               |
|  - BuildConfig.API_BASE_URL       | <-------------------------------- |  - Node.js >= 22.11 / Express 5   |
|  - SerpentisConfigModule (Kotlin) |        WSS Socket.IO (/)          |  - Socket.IO 4 (JWT + tokenVer)   |
|  - Axios + react-native-keychain  | <===============================> |  - HSTS, X-Request-Id, shutdown   |
+-----------------------------------+                                   +-----------------+-----------------+
                                                                                          |
                             +------------------------------------------------------------+---------------------------+
                             |                                                            |                           |
                             v                                                            v                           v
              +------------------------------+                          +-------------------------------+   +----------------------+
              | MongoDB Atlas                |                          | Environmental Gateways        |   | External Integrations|
              | - 22 Mongoose models         |                          | - WeatherAPI / Open-Meteo     |   | - Cloudinary (media) |
              | - Compound 2dsphere indexes  |                          | - OpenAQ / CPCB / IMD (keys)  |   | - SMTP / FCM / AI    |
              +------------------------------+                          +-------------------------------+   +----------------------+
```

---

## 3. Deploying the Backend Service on Render

### Render Service Settings

| Setting | Recommended Value | Notes |
| :--- | :--- | :--- |
| **Environment** | `Node` (`>= 22.11.0`) | Matches `server/package.json` & `.github/workflows/ci.yml` |
| **Root Directory** | `server` | Isolates backend dependencies and TypeScript build |
| **Build Command** | `npm ci && npm run build` | Installs lockfile deps and compiles `src/` to `dist/` (`tsc`) |
| **Start Command** | `npm start` | Runs `node dist/server.js` |
| **Health / Ready Path** | `/health` or `/ready` | `/ready` enforces live MongoDB `readyState === 1` |

### Required & Optional Backend Environment Variables

Configure secrets strictly in the host secret manager (never commit `server/.env`).

| Variable | Required in Production | Purpose & Validation Rules (`server/.env.example` / `envValidation.ts`) |
| :--- | :---: | :--- |
| `NODE_ENV` | **Yes** (`production`) | Enables strict production validation and HSTS response header. |
| `PORT` | Platform-managed | Bound by `http.createServer` (Render injects `PORT`; defaults to `5000` locally). |
| `MONGO_URI` | **Yes** | MongoDB Atlas `mongodb+srv://...` URI. Startup aborts if unset. |
| `JWT_SECRET` | **Yes** | HMAC signing key for JWTs (must be non-placeholder and **>= 32 bytes** in prod). |
| `JWT_EXPIRES_IN` | Optional | Token expiry duration (default `7d`). |
| `CORS_ORIGIN` | **Yes** | Comma-separated explicit origins (`*` or empty is **rejected** in production). |
| `TRUST_PROXY` | Recommended (`1`) | Reverse-proxy hop trust (`false` locally; `1` on Render/Cloudflare). |
| `PASSWORD_RESET_SECRET` | Required for Reset | HMAC secret (`>= 32` bytes, non-placeholder; `503` on reset routes if unset). |
| `SMTP_HOST` / `PORT` / `SECURE` / `USER` / `PASSWORD` / `FROM` | Required for Reset | Complete SMTP settings (`SMTP_SECURE`: `"true"` \| `"false"`). Verified active on Render (`/health`). |
| `CLOUDINARY_CLOUD_NAME` / `API_KEY` / `API_SECRET` | Required for Photos | Cloudinary CDN credentials (`503` `IMAGE_UPLOAD_UNCONFIGURED` if omitted). Verified active on Render. |
| `WEATHERAPI_KEY` / `BASE_URL` / `WEATHER_PRIMARY_PROVIDER` | Recommended | WeatherAPI.com key (`https://` enforced on `WEATHERAPI_BASE_URL` in prod; `auto` prioritizes IMD -> WeatherAPI -> Open-Meteo). |
| `OPEN_METEO_BASE_URL` / `OPEN_METEO_AQ_BASE_URL` | Optional | Open-Meteo endpoints (automatic weather fallback + CAMS modeled AQI). |
| `ENVIRONMENTAL_ALLOW_MOCK_FALLBACK` | Recommended `false` | Must remain `false` in production so synthetic AQI/weather fallbacks are disabled. |
| `DATA_GOV_IN_API_KEY` / `DATA_GOV_IN_AQI_RESOURCE_ID` | Optional | Official CPCB station telemetry feed. |
| `OPENAQ_API_BASE_URL` / `OPENAQ_API_KEY` | Optional | OpenAQ v3 ground stations. |
| `IMD_API_BASE_URL` / `IMD_API_KEY` / `IMD_JWT_TOKEN` | Optional | India Meteorological Department portal credentials + static IP. |
| `AI_PROVIDER` / `OPENAI_API_KEY` / `GEMINI_API_KEY` | Optional | Optional LLM backend (`none` deterministic fallback \| `openai` \| `gemini`). |
| `FIREBASE_PROJECT_ID` / `CLIENT_EMAIL` / `PRIVATE_KEY` or `SERVICE_ACCOUNT_JSON` | Optional (Push) | Service account for FCM HTTP v1 RS256 push dispatch (`GET /health` reports missing vars safely). |
| `ERROR_REPORTING_WEBHOOK_URL` | Optional | HTTPS endpoint receiving sanitized 5xx/unhandled exception JSON payloads. |

---

## 4. MongoDB Atlas Integration

1. Store `mongodb+srv://...` in `MONGO_URI` with TLS enabled and least-privilege DB credentials.
2. Configure Atlas Network Access for Render outbound egress IPs (or static outbound IPs on paid Render tiers).
3. Ensure compound `2dsphere` geospatial indexes on `Report`, `Place`, `PublicService`, `MonitoringStation`, `EnvironmentalLocation`, and `SOS` are synced, and seed pilot data (`npm run seed:badlapur` or `npx tsx src/scripts/seedMumbai.ts`).

---

## 5. Mobile Client Production Build (Android)

See [ANDROID_RELEASE_GUIDE.md](ANDROID_RELEASE_GUIDE.md) for verified Phase 7 R8/ProGuard `assembleRelease` & `bundleRelease` instructions, checksums, Windows `MAX_PATH` build path requirements, owner keystore setup, and remaining `google-services.json` FCM client setup.

---

## 6. Operational Limitations & Troubleshooting Summary

- **Render Free Sleep-on-Idle:** Free instances sleep after ~15m idle causing ~15–30s wakeup latency (`axios.ts` timeout `30000` ms). Always-On Render plan is recommended for public launch.
- **Commercial Licensing:** Open-Meteo's free tier is non-commercial CC BY 4.0 only; WeatherAPI free tier caps at 100k calls/month with attribution link required.
- **Password Reset `503` / Photo Upload `503`:** Check `/health` `providers.email.ready` and `providers.imageUpload.configured` on target environment, then run `POST /api/admin/diagnostics/smtp/verify` as admin if email credentials fail.
