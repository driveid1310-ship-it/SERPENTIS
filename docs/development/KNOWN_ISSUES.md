# SERPENTIS — Known Issues & Operational Limitations

---

## 1. Active Production & Operational Limitations

1. **SMTP Is Not Configured:**
   - Password reset email delivery (`server/src/services/emailService.ts`) requires `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_FROM`.
   - Until SMTP credentials are configured on the live Render service (`https://serpentis-api.onrender.com`), forgot-password / OTP reset requests fail closed with HTTP `503`.
2. **Cloudinary Is Not Configured:**
   - Civic report image streaming (`server/src/controllers/reportImageController.ts`) requires `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET`.
   - Until Cloudinary credentials are configured, photo upload attempts return HTTP `502` (`"Image upload failed. Please try again."`), though text-only civic reports continue working normally.
3. **Render Free Instance Cold-Start Sleep:**
   - Render Free web services spin down after inactivity. The initial HTTP or Socket.IO connection after an idle period can experience cold-start latency while the Node process and MongoDB Atlas connection initialize, potentially exceeding Axios's `15000` ms default timeout (`mobile/src/config/axios.ts`) on the first attempt.
4. **Unsigned Release APK Baseline:**
   - Production Android keystore files (`mobile/android/keystore.properties`, `*.keystore`) are intentionally excluded from version control; release builds without local signing properties emit `app-release-unsigned.apk` until signed locally or via CI secrets (see [ANDROID_RELEASE_GUIDE.md](../deployment/ANDROID_RELEASE_GUIDE.md)).
5. **External Environmental & AI Credentials Optional:**
   - Without `DATA_GOV_IN_API_KEY`, `OPENAQ_API_KEY`, `IMD_API_KEY` + `IMD_JWT_TOKEN`, `OPENAI_API_KEY`, or `GEMINI_API_KEY`, weather/AQI features use zero-key Open-Meteo feeds (`isOfficialAqi: false`, labeled as modeled estimates) and the City Assistant uses deterministic rule-based responses.
6. **Pre-Existing Mobile Inline-Style ESLint Warnings:**
   - `mobile/src/` contains non-blocking `react-native/no-inline-styles` / hook ESLint warnings that do not block `tsc --noEmit` or runtime behavior.
7. **Offline GIS Region Downloads:**
   - MapLibre uses standard HTTP disk tile caching; pre-downloading offline MBTiles/region bundles is planned for a future milestone.

---

## 2. Historical Phase 0 Audit Items (Resolved)

The following items from the initial Phase 0 baseline audit have been resolved in subsequent releases:
- **Automated Tests:** Implemented across `server/tests/` (`tsx --test`) and `mobile/__tests__/` (Jest).
- **Backend Hardening & Health Check:** Implemented `GET /health`, `errorMiddleware`, `notFoundHandler`, rate limiting (`rateLimitMiddleware`), and explicit production CORS/env checks (`envValidation.ts`).
- **Default Pilot Coordinates:** Updated to Badlapur (`DEFAULT_PILOT_CITY`) with explicit city hierarchy support in `IndiaLocationService`.
- **Environmental & Climate Domain:** Implemented Weather, CPCB NAQI, Monitoring, Climate Alerts, Analytics, City Intelligence Score, and City Assistant modules.
