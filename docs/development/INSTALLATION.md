# SERPENTIS — Installation & Local Startup Guide

## Prerequisites
- **Node.js:** ≥ 22.11.0 (verified on `v22.17.0`)
- **MongoDB:** Running locally (`mongodb://localhost:27017/serpentis`) or MongoDB Atlas URI
- **Android / Mobile Tooling:** Android Studio / JDK 17 + Android SDK (for Android native build)

## 1. Backend Setup (`server/`)
```powershell
cd server
npm ci
# Copy server/.env.example to server/.env and fill in MONGO_URI, JWT_SECRET, etc.
npm run build
npm test
npm run dev
```
Verify server health at `http://localhost:5000/health` (live Render host `https://serpentis-api.onrender.com/health` may return `429` during free-tier hibernation/Cloudflare challenges).
Optionally seed real Badlapur public services & heritage places from OpenStreetMap via `npm run seed:badlapur`.

## 2. Mobile Setup (`mobile/`)
```powershell
cd mobile
npm ci
# Default Android emulator target resolves to http://10.0.2.2:5000/api (`DEV_TARGET = 'emulator'`).
# For a physical device, run `adb reverse tcp:5000 tcp:5000` with
# -PSERPENTIS_API_URL=http://localhost:5000/api, or pass -PSERPENTIS_API_URL=http://<LAN_IP>:5000/api.
npm start
# In another terminal:
npm run android
```

## 3. Environment Configuration (`server/.env`)
See `server/.env.example`, [ENVIRONMENT_CONFIGURATION.md](ENVIRONMENT_CONFIGURATION.md), and [DEPLOYMENT.md](../deployment/DEPLOYMENT.md) for all keys:
- **Required:** `PORT`, `MONGO_URI`, `JWT_SECRET`, `PASSWORD_RESET_SECRET`, `CORS_ORIGIN` (`*` in dev only), `TRUST_PROXY` (`false` locally; `1` on Render)
- **Optional Media/Email:** `CLOUDINARY_*`, `SMTP_*`
- **Live Out-of-the-Box Weather & Modeled AQI:** `OPEN_METEO_BASE_URL`, `OPEN_METEO_AQ_BASE_URL` (no API key needed)
- **Optional Official/AI Credentials:** `IMD_API_KEY` + `IMD_JWT_TOKEN`, `OPENAQ_API_KEY`, `DATA_GOV_IN_API_KEY`, `AI_PROVIDER` (`openai` or `gemini`) + `OPENAI_API_KEY` / `GEMINI_API_KEY`.
