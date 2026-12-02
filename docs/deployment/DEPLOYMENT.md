# SERPENTIS — Production Deployment & Architecture Guide

This guide covers backend deployment on **Render**, database integration with **MongoDB Atlas**, **React Native (Android)** production configuration, environment variable requirements, current platform limitations, and troubleshooting.

---

## 1. Live Backend Deployment (Render)

The SERPENTIS Express + Socket.IO backend is deployed on Render:

- **Base Service URL:** `https://serpentis-api.onrender.com`
- **REST API Base URL:** `https://serpentis-api.onrender.com/api`
- **Socket.IO Server URL:** `https://serpentis-api.onrender.com` (HTTPS/WSS transport at `/socket.io/`)
- **Health Check Endpoint:** `GET https://serpentis-api.onrender.com/health`

### Verifying Live Backend Health

```powershell
# PowerShell verification
Invoke-RestMethod -Uri "https://serpentis-api.onrender.com/health" | ConvertTo-Json -Depth 4
```

Expected `200 OK` JSON fields from `/health` (`server/src/app.ts`):
- `success`: `true`
- `service`: `"SERPENTIS API"`
- `status`: `"ok"`
- `timestamp`: ISO-8601 server timestamp
- `database.state`: `"connected"` when Mongoose has an active MongoDB Atlas connection
- `providers`: availability status for `weather`, `airQuality`, and `ai`
- `cache`: in-memory TTL cache statistics from `EnvironmentalCacheService`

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
              | - TLS (mongodb+srv://)       |                          | - Open-Meteo (zero-key)       |   | - Cloudinary (media) |
              | - 2dsphere GeoJSON indexes   |                          | - OpenAQ / CPCB / IMD (keys)  |   | - SMTP (OTP emails)  |
              +------------------------------+                          +-------------------------------+   +----------------------+
```

- **Authentication & Realtime:** REST requests carry `Authorization: Bearer <jwt>` headers; Socket.IO connections pass the JWT token in `socket.handshake.auth.token` (see `mobile/src/services/socket.ts` and `server/src/socket.ts`).
- **CORS Enforcement:** Both Express HTTP (`server/src/app.ts`) and Socket.IO (`server/src/socket.ts`) read `getCorsOrigins()` from `server/src/config/envValidation.ts` using `CORS_ORIGIN`.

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

Before starting the HTTP server, `server/src/server.ts` executes `assertValidServerEnvironment()` and then `await connectDB()`. Startup aborts immediately if `MONGO_URI` or `JWT_SECRET` fails production validation.

### Required & Optional Backend Environment Variables

Configure all backend secrets exclusively in the host's environment variables / secret manager (never commit `server/.env`).

| Variable | Required in Production | Purpose & Validation Rules (`server/.env.example` / `envValidation.ts`) |
| :--- | :---: | :--- |
| `NODE_ENV` | Yes (`production`) | Enables strict production environment validation rules. |
| `PORT` | Platform-managed | Port bound by `http.createServer` (Render injects `PORT`; defaults to `5000` locally). |
| `MONGO_URI` | **Yes** | MongoDB connection URI. Startup fails if unset; warns if `localhost`/`127.0.0.1` is used when `NODE_ENV=production`. |
| `JWT_SECRET` | **Yes** | HMAC signing key for user session JWTs. In production, must be non-placeholder and **>= 32 bytes**. |
| `JWT_EXPIRES_IN` | Optional | JWT lifetime expression (defaults to `7d`). |
| `CORS_ORIGIN` | **Yes** | Comma-separated allowed origins. Wildcard `*` or empty value is **rejected** when `NODE_ENV=production`. |
| `PASSWORD_RESET_SECRET` | Recommended | HMAC secret (`>= 32` bytes, non-placeholder) for password reset OTP digests. If missing/weak, password reset routes return `503`. |
| `SMTP_HOST` | Optional | SMTP server hostname for `nodemailer` OTP delivery (`503` if SMTP is incomplete). |
| `SMTP_PORT` | Optional | SMTP port (`1`–`65535`, e.g., `587`). |
| `SMTP_SECURE` | Optional | Must be literal `"true"` or `"false"`. |
| `SMTP_USER` | Optional | SMTP username. |
| `SMTP_PASSWORD` | Optional | SMTP password / app password. |
| `SMTP_FROM` | Optional | Sender identity header (e.g., `"SERPENTIS <no-reply@example.com>"`). |
| `CLOUDINARY_CLOUD_NAME` | Optional | Cloudinary account cloud name (`server/src/config/cloudinary.ts`). |
| `CLOUDINARY_API_KEY` | Optional | Cloudinary API key for `POST` report photo streaming. |
| `CLOUDINARY_API_SECRET` | Optional | Cloudinary API secret. If any `CLOUDINARY_*` key is unset, image uploads return HTTP `502`. |
| `OPEN_METEO_BASE_URL` | Optional | Override for Open-Meteo weather base URL (defaults to `https://api.open-meteo.com/v1`, no API key required). |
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
   - When initializing a fresh database, seed pilot location data from `server/` (`npx tsx src/scripts/seedMumbai.ts`) or verify database connectivity with `npx tsx src/scripts/checkDB.ts`.

---

## 5. Mobile Client Production Build (Android)

`mobile/src/config/env.ts` resolves `API_BASE_URL` dynamically instead of reading hardcoded URLs for release builds:

1. At Gradle build time (`mobile/android/app/build.gradle`), `SERPENTIS_API_URL` (Gradle `-P` property) or `SERPENTIS_API_BASE_URL` / `SERPENTIS_API_URL` (shell environment variable) is written into `BuildConfig.API_BASE_URL`.
2. `SerpentisConfigModule` exposes `BuildConfig.API_BASE_URL` synchronously to JS via `NativeModules.SerpentisConfig`.
3. In release builds (`__DEV__ === false`), `validateProductionApiUrl()` enforces `https://` and blocks empty values, `http://`, `localhost`, `127.0.0.1`, `10.0.2.2`, and private RFC1918 LAN IP ranges. If invalid or omitted, `App.tsx` renders `"SERPENTIS Configuration Required"` and Axios rejects requests before sending traffic.
4. `buildTypes.release` sets `manifestPlaceholders = [usesCleartextTraffic: "false"]`.

### Building Against the Live Render Backend

1. Configure production upload signing via `mobile/android/keystore.properties` (never commit `.keystore` or `keystore.properties` files; copy `mobile/android/keystore.properties.example`). See [ANDROID_RELEASE_GUIDE.md](ANDROID_RELEASE_GUIDE.md) for `keytool` and CI environment variable options.
2. Build an APK or Play Store App Bundle (`.aab`) pointing to Render:

```powershell
cd mobile\android

# Release APK connected to the live Render backend
.\gradlew.bat assembleRelease -PSERPENTIS_API_URL=https://serpentis-api.onrender.com/api

# Or Google Play Store Android App Bundle (.aab)
.\gradlew.bat bundleRelease -PSERPENTIS_API_URL=https://serpentis-api.onrender.com/api
```

`mobile/src/services/socket.ts` automatically strips the trailing `/api` path from `API_BASE_URL` so Socket.IO connects to `https://serpentis-api.onrender.com`.

---

## 6. Current Operational Limitations

Be aware of the following active deployment limitations:

1. **SMTP Is Not Configured:**
   - `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_FROM` are not yet provisioned on the live deployment.
   - As a result, password-reset email delivery is unavailable and reset requests fail closed with HTTP `503` (`EmailConfigurationError` in `server/src/services/emailService.ts`).
2. **Cloudinary Is Not Configured:**
   - `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` are not yet provisioned on the live deployment.
   - Uploading new report photos (`server/src/controllers/reportImageController.ts`) fails with HTTP `502` (`"Image upload failed. Please try again."`), while text-only civic reports and existing records continue working normally.
3. **Render Free Instances Sleep After Inactivity:**
   - On Render's Free tier, web services spin down after inactivity. The first HTTP or Socket.IO request after an idle period can take tens of seconds (cold start) before responding, which may exceed Axios's `15000` ms (`15s`) default request timeout in `mobile/src/config/axios.ts` if the instance is waking up.
   - Calling `GET https://serpentis-api.onrender.com/health` wakes the service before interactive mobile testing or release verification.
4. **Optional Environmental & AI Keys:**
   - Without `DATA_GOV_IN_API_KEY`, `OPENAQ_API_KEY`, or `IMD_API_KEY`, weather and AQI views operate using zero-key Open-Meteo feeds (`isOfficialAqi: false`, labeled as modeled estimates).
   - Without `OPENAI_API_KEY` or `GEMINI_API_KEY` (`AI_PROVIDER=none`), the City Intelligence Assistant uses its deterministic fallback engine.

---

## 7. Deployment & Connectivity Troubleshooting

| Symptom / Error | Likely Cause | Resolution |
| :--- | :--- | :--- |
| **First mobile request times out (`15000ms` exceeded)** | Render Free instance is waking from idle sleep (cold start). | Hit `GET https://serpentis-api.onrender.com/health` until `status: "ok"` returns, then retry the mobile action. |
| **Render startup fails with `CORS_ORIGIN must not be "*"` or `JWT_SECRET` error** | `NODE_ENV=production` triggers strict validation in `envValidation.ts`. | Set `JWT_SECRET` and `PASSWORD_RESET_SECRET` to non-placeholder strings `>= 32` bytes, and set `CORS_ORIGIN` to explicit comma-separated origins instead of `*`. |
| **`MongoServerSelectionError` / startup exit code `1`** | Invalid `MONGO_URI` or MongoDB Atlas Network Access blocking Render egress. | Verify `MONGO_URI` syntax (`mongodb+srv://...`), database user permissions, and Atlas Network Access rules. |
| **Mobile app shows `"SERPENTIS Configuration Required"`** | Release APK/AAB built without `-PSERPENTIS_API_URL`, or supplied with `http://` / localhost / private LAN IP. | Rebuild release with `-PSERPENTIS_API_URL=https://serpentis-api.onrender.com/api` (must be public `https://`). |
| **Password reset returns HTTP `503`** | Missing/short `PASSWORD_RESET_SECRET` or unconfigured `SMTP_*` variables (`emailService.ts`). | Provision valid `SMTP_*` credentials and a 32+ byte `PASSWORD_RESET_SECRET` on the backend host. |
| **Report photo upload returns HTTP `502`** | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, or `CLOUDINARY_API_SECRET` not set (`cloudinary.ts`). | Configure Cloudinary credentials in backend environment variables (note: MIME types accepted are JPEG, PNG, and WebP). |
| **Socket.IO chat fails to connect** | Missing JWT token or `CORS_ORIGIN` mismatch (`server/src/socket.ts`). | Confirm user is authenticated (`socket.handshake.auth.token` present) and `API_BASE_URL` uses `https://` without an extra trailing slash after `/api`. |
