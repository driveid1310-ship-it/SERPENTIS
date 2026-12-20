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

- **Authentication & Realtime:** REST requests carry `Authorization: Bearer <jwt>` headers; Socket.IO connections pass `socket.handshake.auth.token`.
- **CORS Enforcement:** Both Express (`server/src/app.ts`) and Socket.IO (`server/src/socket.ts`) read `getCorsOrigins()` from `server/src/config/envValidation.ts`.
- **Proxy Header Trust (`TRUST_PROXY`):** Express sets `app.set('trust proxy', parseTrustProxySetting(process.env.TRUST_PROXY))`. Leave `TRUST_PROXY=false` locally; set `TRUST_PROXY=1` on Render so rate limiting extracts the trusted client IP without trusting forged `X-Forwarded-For` values.

---

## 3. Deploying the Backend Service on Render

| Setting | Recommended Value | Notes |
| :--- | :--- | :--- |
| **Environment** | `Node` (`>= 22.11.0`) | Matches `server/package.json` & `.github/workflows/ci.yml` |
| **Root Directory** | `server` | Isolates backend dependencies and TypeScript build |
| **Build Command** | `npm ci && npm run build` | Installs lockfile deps and compiles `src/` to `dist/` (`tsc`) |
| **Start Command** | `npm start` | Runs `node dist/server.js` |
| **Health Check Path** | `/health` | Returns `200 OK` with MongoDB & provider status |

### Required & Optional Backend Environment Variables

| Variable | Required in Production | Purpose & Validation Rules |
| :--- | :---: | :--- |
| `NODE_ENV` | **Yes** (`production`) | Enforces strict `envValidation.ts` startup checks |
| `MONGO_URI` | **Yes** | MongoDB Atlas TLS string (`mongodb+srv://...`) |
| `JWT_SECRET` | **Yes** | Random secret `>= 32` bytes (placeholders rejected in production) |
| `PASSWORD_RESET_SECRET` | **Yes** | Random secret `>= 32` bytes (OTP reset fails with `503` if weak/missing) |
| `CORS_ORIGIN` | **Yes** | Comma-separated explicit origins (`*` rejected in production) |
| `TRUST_PROXY` | Recommended (`1`) | Configures single trusted Render/Cloudflare reverse-proxy hop |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | Required for Password Reset | Enables real OTP reset email delivery (currently unconfigured on Render) |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Required for Photos | Enables citizen photo uploads (currently unconfigured on Render) |
| `AI_PROVIDER` (`none` \| `openai` \| `gemini`) + `OPENAI_API_KEY` / `GEMINI_API_KEY` | Optional | Enables live multimodal vision + conversational Q&A (falls back safely when omitted) |
| `DATA_GOV_IN_API_KEY`, `OPENAQ_API_KEY`, `IMD_API_KEY`, `IMD_JWT_TOKEN` | Optional | Enables official station feeds beyond zero-key Open-Meteo |

---

## 4. Mobile Release Build (Android)

1. Debug builds (`__DEV__ === true`) default to `http://10.0.2.2:5000/api` (`DEV_TARGET = 'emulator'` in `mobile/src/config/env.ts`, with empty `BuildConfig.API_BASE_URL` in Debug Gradle builds unless `-PSERPENTIS_API_URL` is supplied).
2. Release builds require an explicit public HTTPS API URL passed at build time:
   ```powershell
   cd mobile\android
   .\gradlew.bat bundleRelease -PSERPENTIS_API_URL=https://serpentis-api.onrender.com/api
   ```
3. Configure production signing via `mobile/android/keystore.properties` or `SERPENTIS_UPLOAD_*` env vars (never ship `debug.keystore` or commit signing keys).

---

## 5. Deployment & Connectivity Troubleshooting

| Symptom / Error | Likely Cause | Resolution |
| :--- | :--- | :--- |
| **`HTTP 429` + `x-render-routing: hibernate-rate-limited` or Cloudflare challenge** | Render Free instance sleeping or Cloudflare edge challenge on `.onrender.com` | Wait 15–30s and retry `/health`, upgrade Render tier to always-on, or configure custom domain / Cloudflare WAF rules for API mobile clients |
| **Password reset returns HTTP `503`** | Missing `SMTP_*` or weak `PASSWORD_RESET_SECRET` | Provision valid SMTP credentials and `>= 32`-byte secret |
| **Report photo upload returns HTTP `503` (`IMAGE_UPLOAD_UNCONFIGURED`)** | Missing or placeholder `CLOUDINARY_*` credentials | Provision valid `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` on Render (`GET /health` reports `providers.imageUpload.configured`) |
| **Mobile app shows `"SERPENTIS Configuration Required"`** | Release APK/AAB built without valid `https://` `SERPENTIS_API_URL` | Rebuild release with `-PSERPENTIS_API_URL=https://...` |
