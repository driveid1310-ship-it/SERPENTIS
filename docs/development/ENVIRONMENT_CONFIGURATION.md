# SERPENTIS — Environment & Configuration Strategy

**Applies to:** Mobile App (`mobile/`) & Backend Server (`server/`)  
**Live Backend URL:** `https://serpentis-api.onrender.com` (see [DEPLOYMENT.md](../deployment/DEPLOYMENT.md))

---

## 1. Configuration Targets & Behavior

| Mode | API Base URL Resolution | Cleartext HTTP | Security / Startup Validation |
| :--- | :--- | :--- | :--- |
| **Android Emulator (`__DEV__`)** | `http://10.0.2.2:5000/api` (default `DEV_TARGET = 'emulator'` in `mobile/src/config/env.ts`) or `http://localhost:5000/api` via `adb reverse` + `-PSERPENTIS_API_URL` | Allowed (`debug` manifest placeholder `usesCleartextTraffic="true"`) | Resolves cleanly without touching developer LAN IP |
| **Physical Android Device (`__DEV__`)** | Local build override `-PSERPENTIS_API_URL=http://<LAN_IP>:5000/api` (preferred) or temporary `DEV_TARGET = 'physical_device'` + local `DEV_LAN_HOST` | Allowed in `debug` build type only | Rejects placeholder `'YOUR_LOCAL_LAN_IP'` with an explicit `ENV_CONFIG_ERROR` |
| **Production Android (`release`)** | Gradle build-time `SERPENTIS_API_URL` / `SERPENTIS_API_BASE_URL` -> `BuildConfig.API_BASE_URL` -> bridged via `SerpentisConfigModule` | Blocked (`release` manifest placeholder `usesCleartextTraffic="false"`) | Rejects empty URL, `http://`, `localhost`, `10.0.2.2`, `127.0.0.1`, `192.168.*`, `10.*`, `172.16-31.*` |
| **Local Backend (`NODE_ENV=development`)** | `server/.env` (`PORT`, `MONGO_URI`, `JWT_SECRET`, `CORS_ORIGIN=*`) | HTTP on `localhost` | Requires `MONGO_URI` and `JWT_SECRET`; logs config warnings cleanly |
| **Production Backend (`NODE_ENV=production`)** | Host/container environment variables (no `.env` committed) | Behind HTTPS reverse proxy/TLS termination | `assertValidServerEnvironment()` refuses missing `MONGO_URI`, weak/placeholder/short (<32 byte) `JWT_SECRET`, or `CORS_ORIGIN=*`/empty |

---

## 2. Mobile Build-Time Configuration Bridge

Previously, `mobile/src/config/env.ts` hardcoded `DEV_LAN_IP = '192.168.0.103'` and assigned `ENV.production.API_BASE_URL = DEV_API_URL`.

Phase 2 replaces this with a zero-dependency native configuration bridge:
1. **`mobile/android/app/build.gradle`**:
   - Enables `buildFeatures { buildConfig true }`.
   - Reads explicit `SERPENTIS_API_URL` / `SERPENTIS_API_BASE_URL` for Debug builds (defaulting to `""` so JS `DEV_TARGET = 'emulator'` resolves cleanly to `http://10.0.2.2:5000/api` instead of silently contacting Render) and defaults Release builds to `https://serpentis-api.onrender.com/api` unless overridden.
   - Enforces `usesCleartextTraffic: "false"` in `buildTypes.release`.
2. **`SerpentisConfigModule.kt` & `SerpentisConfigPackage.kt`**:
   - Exposes `NativeModules.SerpentisConfig` (`API_BASE_URL`, `BUILD_TYPE`, `IS_DEBUG`) synchronously via `getConstants()`.
3. **`mobile/src/config/env.ts` + `mobile/src/config/axios.ts` + `mobile/App.tsx`**:
   - `validateProductionApiUrl()` enforces `https:` and blocks private/local hosts when `!__DEV__`.
   - If a release build lacks a valid HTTPS `API_BASE_URL`, `ENV_CONFIG_ERROR` is set, Axios rejects requests before sending network traffic, and `App.tsx` displays `"SERPENTIS Configuration Required"` rather than silently calling a developer machine.

### Supplying Production URL at Release Build Time
```powershell
cd mobile\android
.\gradlew.bat assembleRelease -PSERPENTIS_API_URL=https://serpentis-api.onrender.com/api
```

---

## 3. Server Startup Environment Validation (`server/src/config/envValidation.ts`)

Called via `assertValidServerEnvironment()` in `server/src/server.ts` before `connectDB()`:
- **Hard failures (throw at startup):**
  - Missing `MONGO_URI`
  - Missing `JWT_SECRET`
  - In `NODE_ENV=production`: `JWT_SECRET` shorter than 32 bytes or matching known placeholders (`replace_with_*`, `changeme`, `secret`, `your_jwt_secret`, `serpentis-secret`)
  - In `NODE_ENV=production`: `CORS_ORIGIN` empty or `'*'` (applied uniformly to both Express in `app.ts` and Socket.IO in `socket.ts` via `getCorsOrigins()`)
  - In `NODE_ENV=production`: invalid or non-HTTPS `WEATHERAPI_BASE_URL` (prevents leaking `WEATHERAPI_KEY` over cleartext external HTTP; `http://localhost` / `127.0.0.1` loopback is warned in production and intended only for local testing)
- **Non-fatal warnings:**
  - Missing/short/placeholder `PASSWORD_RESET_SECRET` (OTP password reset endpoints fail closed with HTTP `503`, reflected cleanly in `/health` `providers.email.passwordResetSecretConfigured`)
  - Missing or invalid SMTP settings (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`) or Cloudinary credentials in production (reflected safely without secrets in `/health` `providers.email` and `providers.imageUpload`, while active SMTP connectivity checks require admin `POST /api/admin/diagnostics/smtp/verify`)
  - `WEATHER_PRIMARY_PROVIDER` set to an unrecognized value (defaults to `auto`), or `WEATHER_PRIMARY_PROVIDER=weatherapi` set without a valid `WEATHERAPI_KEY` (falls back to Open-Meteo), or placeholder `WEATHERAPI_KEY`
  - `ENVIRONMENTAL_ALLOW_MOCK_FALLBACK=true` enabled in production
  - Production `MONGO_URI` pointing to `localhost` / `127.0.0.1`

---

## 4. Credential Inventory for Live Production (Never Bundled in Mobile)

All external API keys reside strictly on the Node.js server (`server/.env` locally or platform secret manager on Render):
- **Core Auth, Proxy & DB:** `NODE_ENV`, `PORT`, `MONGO_URI`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `PASSWORD_RESET_SECRET`, `CORS_ORIGIN`, `TRUST_PROXY` (`false` locally; `1` behind Render/Cloudflare)
- **SMTP Email:** `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`
- **Cloudinary Media:** `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
- **Environmental Feeds:** `WEATHERAPI_KEY`, `WEATHERAPI_BASE_URL`, `WEATHER_PRIMARY_PROVIDER`, `OPEN_METEO_BASE_URL`, `OPEN_METEO_AQ_BASE_URL`, `ENVIRONMENTAL_ALLOW_MOCK_FALLBACK`, `DATA_GOV_IN_API_KEY`, `DATA_GOV_IN_AQI_RESOURCE_ID`, `OPENAQ_API_BASE_URL`, `OPENAQ_API_KEY`, `IMD_API_BASE_URL`, `IMD_API_KEY`, `IMD_JWT_TOKEN`
- **AI Assistant (optional):** `AI_PROVIDER` (`none` | `openai` | `gemini`), `OPENAI_API_KEY`, `OPENAI_MODEL`, `GEMINI_API_KEY`, `GEMINI_MODEL`
