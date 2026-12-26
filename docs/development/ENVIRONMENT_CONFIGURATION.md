# SERPENTIS — Environment & Configuration Strategy

- **Applies to:** Mobile App (`mobile/`) & Backend Server (`server/`)
- **Live Backend URL:** `https://serpentis-api.onrender.com` (see [DEPLOYMENT.md](../deployment/DEPLOYMENT.md))

---

## 1. Configuration Targets & Behavior

| Mode | API Base URL Resolution | Cleartext HTTP | Security / Startup Validation |
| :--- | :--- | :--- | :--- |
| **Android Emulator (`__DEV__`)** | `http://10.0.2.2:5000/api` (default `DEV_TARGET = 'emulator'` in `mobile/src/config/env.ts`) or `http://localhost:5000/api` via `adb reverse` + `-PSERPENTIS_API_URL` | Allowed (`debug` manifest placeholder `usesCleartextTraffic="true"`) | Resolves cleanly without touching developer LAN IP |
| **Physical Android Device (`__DEV__`)** | Local build override `-PSERPENTIS_API_URL=http://<LAN_IP>:5000/api` (preferred) or temporary `DEV_TARGET = 'physical_device'` + local `DEV_LAN_HOST` | Allowed in `debug` build type only | Rejects placeholder `'YOUR_LOCAL_LAN_IP'` with an explicit `ENV_CONFIG_ERROR` |
| **Production Android (`release`)** | Gradle build-time `SERPENTIS_API_URL` / `SERPENTIS_API_BASE_URL` -> `BuildConfig.API_BASE_URL` -> bridged via `SerpentisConfigModule` | Blocked (`release` manifest placeholder `usesCleartextTraffic="false"`) | Rejects empty URL, `http://`, `localhost`, `10.0.2.2`, `127.0.0.1`, `192.168.*`, `10.*`, `172.16-31.*` |
| **Local Backend (`NODE_ENV=development`)** | `server/.env` (`PORT`, `MONGO_URI`, `JWT_SECRET`, `CORS_ORIGIN=*`) | HTTP on `localhost` | Requires `MONGO_URI` and `JWT_SECRET`; logs config warnings cleanly |
| **Production Backend (`NODE_ENV=production`)** | Host/container environment variables (no `.env` committed) | Behind HTTPS reverse proxy/TLS termination | `assertValidServerEnvironment()` refuses missing `MONGO_URI`, weak/placeholder/short (`<32` byte) `JWT_SECRET`, wildcard `CORS_ORIGIN`, or non-HTTPS `WEATHERAPI_BASE_URL` / `ERROR_REPORTING_WEBHOOK_URL` |

---

## 2. Mobile Build-Time Configuration Bridge

1. **`mobile/android/app/build.gradle`**:
   - Enables `buildFeatures { buildConfig true }`.
   - Reads explicit `SERPENTIS_API_URL` / `SERPENTIS_API_BASE_URL` for Debug builds (`""` default so `DEV_TARGET = 'emulator'` uses `http://10.0.2.2:5000/api`) and defaults Release builds to `https://serpentis-api.onrender.com/api`.
   - Enforces `usesCleartextTraffic: "false"` in `buildTypes.release` and omits `signingConfigs.debug` fallback.
2. **`SerpentisConfigModule.kt`, `SerpentisNotificationModule.kt` & `SerpentisConfigPackage.kt`**:
   - Exposes `NativeModules.SerpentisConfig` (`API_BASE_URL`, `BUILD_TYPE`, `IS_DEBUG`) synchronously and initializes Android O+ notification channels (`serpentis_sos`, `serpentis_alerts`, `serpentis_general`).
3. **`mobile/src/config/env.ts` + `mobile/src/config/axios.ts` + `mobile/App.tsx`**:
   - `validateProductionApiUrl()` enforces `https:` and blocks private/local hosts when `!__DEV__`.
   - Invalid/empty release API config displays `"SERPENTIS Configuration Required"` cleanly without making outbound requests.

### Supplying Production URL & ProGuard R8 Flags
```powershell
cd mobile\android
.\gradlew.bat assembleRelease -PENABLE_PROGUARD=true -PSERPENTIS_API_URL=https://serpentis-api.onrender.com/api
```

---

## 3. Server Startup Environment Validation (`server/src/config/envValidation.ts`)

Called via `assertValidServerEnvironment()` in `server/src/server.ts` before `connectDB()`:
- **Hard failures (abort startup):**
  - Missing `MONGO_URI`
  - Missing `JWT_SECRET`
  - In `NODE_ENV=production`: `JWT_SECRET` shorter than 32 bytes or matching known placeholders
  - In `NODE_ENV=production`: `CORS_ORIGIN` empty or `'*'` (enforced across both Express and Socket.IO)
  - In `NODE_ENV=production`: invalid or non-HTTPS `WEATHERAPI_BASE_URL` (blocks leaking `WEATHERAPI_KEY` over external cleartext HTTP; loopback HTTP allowed for local tests)
- **Non-fatal warnings:**
  - Missing/short/placeholder `PASSWORD_RESET_SECRET` (`503` on password reset routes)
  - Incomplete SMTP settings or Cloudinary credentials (reported synchronously without secrets via `GET /health`)
  - Partial FCM configuration (`FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` or `FIREBASE_SERVICE_ACCOUNT_JSON` — push dispatch stays cleanly disabled unless complete)
  - `WEATHER_PRIMARY_PROVIDER` unknown or `weatherapi` without `WEATHERAPI_KEY`
  - `ENVIRONMENTAL_ALLOW_MOCK_FALLBACK=true` enabled in production (default `false`; mock weather/AQI fallback never runs in production unless explicitly enabled)
  - Production `MONGO_URI` pointing to `localhost` / `127.0.0.1`, or non-HTTPS `ERROR_REPORTING_WEBHOOK_URL`

---

## 4. Credential Inventory for Live Production (Never Bundled in Mobile)

All external API keys reside strictly on the Node.js server (`server/.env` locally or Render environment variables):
- **Core Auth, Proxy & DB:** `NODE_ENV`, `PORT`, `MONGO_URI`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `PASSWORD_RESET_SECRET`, `CORS_ORIGIN`, `TRUST_PROXY` (`false` locally; `1` behind Render/Cloudflare)
- **SMTP Email:** `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`
- **Cloudinary Media:** `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
- **Environmental Feeds:** `WEATHERAPI_KEY`, `WEATHERAPI_BASE_URL`, `WEATHER_PRIMARY_PROVIDER`, `OPEN_METEO_BASE_URL`, `OPEN_METEO_AQ_BASE_URL`, `ENVIRONMENTAL_ALLOW_MOCK_FALLBACK`, `DATA_GOV_IN_API_KEY`, `DATA_GOV_IN_AQI_RESOURCE_ID`, `OPENAQ_API_BASE_URL`, `OPENAQ_API_KEY`, `IMD_API_BASE_URL`, `IMD_API_KEY`, `IMD_JWT_TOKEN`
- **Firebase Cloud Messaging HTTP v1 (optional push):** `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `FIREBASE_SERVICE_ACCOUNT_JSON` (plus owner-supplied `mobile/android/app/google-services.json` when enabling native Firebase SDK registration on Android)
- **AI Assistant (optional):** `AI_PROVIDER` (`none` | `openai` | `gemini`), `OPENAI_API_KEY`, `OPENAI_MODEL`, `GEMINI_API_KEY`, `GEMINI_MODEL`
- **Operational Error Telemetry Hook (optional):** `ERROR_REPORTING_WEBHOOK_URL` (HTTPS endpoint receiving sanitized 5xx/unhandled exception JSON payloads)
