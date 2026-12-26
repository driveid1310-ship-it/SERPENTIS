# SERPENTIS — API Documentation

- **Base URL (Local):** `http://localhost:5000`
- **Base URL (Production Render):** `https://serpentis-api.onrender.com`
All routes under `/api/auth`, `/api/admin`, `/api/reports`, `/api/comments`, `/api/sos`, `/api/users`, `/api/notifications`, `/api/places`, `/api/public-services`, `/api/groups`, and `/api/environment` share consistent error envelopes and security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, plus `Strict-Transport-Security` in production).

---

## 1. Health, Readiness & Infrastructure Endpoints

| Method | Route | Auth | Description |
|---|---|---|---|
| `GET` | `/` | Public | Service identity banner (`SERPENTIS Backend API Running`). |
| `GET` | `/health` | Public | Liveness & safe config telemetry: `uptimeSeconds`, MongoDB connection state (`reconnectCount`, `lastConnectedAt`, `lastErrorAt`), sanitized provider status (`weather`, `airQuality`, `ai`, `imageUpload` Cloudinary, `email` SMTP, `push` FCM), `operations` store metadata, and `EnvironmentalCacheService` stats. Never leaks secrets or opens SMTP sockets. |
| `GET` | `/ready` | Public | Kubernetes/Render readiness probe: returns `200` (`status: "ready"`) only when Mongoose `readyState === 1` (`connected`); returns `503` when DB is disconnected. |

### Cross-Cutting Security, Proxy Trust & Rate Limiting
- **Proxy Trust:** Express configures `app.set('trust proxy', parseTrustProxySetting(process.env.TRUST_PROXY))` (`false` by default locally to prevent `X-Forwarded-For` spoofing; `1` on Render).
- **Brute-Force & Abuse Guards:** Sliding-window rate limiters guard credential endpoints (`/api/auth/register`, `/login` at `15 / 15m`; `/request-password-reset`, `/verify-reset-otp`, `/reset-password` at `10 / 15m`), SOS creation (`10 / 15m`), admin SMTP diagnostics (`10 / 15m`), AI queries (`20 / min`), and all civic read/write routers (`/api/reports`, `/comments`, `/groups`, `/places`, `/public-services`, `/users`, `/notifications`, `/admin`, `/environment`).
- **Session Revocation (`tokenVersion`):** Protected REST routes (`authMiddleware`) and Socket.IO handshakes (`server/src/socket.ts`) reject revoked JWTs whose `tokenVersion` no longer matches `User.tokenVersion`.

---

## 2. Authentication, Profile, Privacy & Push Devices

| Method | Route | Auth | Description |
|---|---|---|---|
| `POST` | `/api/auth/register` | Public | Create user account (`15 / 15m` limit) and issue JWT. |
| `POST` | `/api/auth/login` | Public | Authenticate user (`15 / 15m` limit) and issue JWT (`tokenVersion`-scoped). |
| `POST` | `/api/auth/logout` | Bearer JWT | Increment `User.tokenVersion`, revoking existing HTTP and Socket.IO tokens immediately. |
| `POST` | `/api/auth/request-password-reset` | Public | Generate HMAC-SHA256 6-digit OTP & dispatch via SMTP (`10 / 15m`; `503` if SMTP / `PASSWORD_RESET_SECRET` unconfigured). |
| `POST` | `/api/auth/verify-reset-otp` | Public | Validate OTP and issue short-lived reset token. |
| `POST` | `/api/auth/reset-password` | Public | Update password and increment `tokenVersion` to invalidate prior sessions. |
| `GET` | `/api/auth/me` | Bearer JWT | Return current user profile, bounded `trustScore` (0–100), and `reputationPoints`. |
| `PATCH` | `/api/auth/me` | Bearer JWT | Update profile fields and HTTPS-validated avatar URL. |
| `POST` | `/api/auth/change-password` | Bearer JWT | Verify current password, update hash, increment `tokenVersion`, and return fresh token. |
| `GET` | `/api/auth/me/export` | Bearer JWT | Export user profile, authored reports, and group memberships as JSON. |
| `DELETE` | `/api/auth/me` | Bearer JWT | Cascade-delete account, comments, notifications, device push tokens, and anonymize/remove personal references cleanly. |
| `GET` | `/api/notifications` | Bearer JWT | Paginated user notifications (`?limit=&page=`). |
| `PATCH` | `/api/notifications/read-all` | Bearer JWT | Mark all notifications read. |
| `PATCH` | `/api/notifications/:id/read` | Bearer JWT | Mark single notification read. |
| `DELETE` | `/api/notifications/:id` | Bearer JWT | Delete a user notification. |
| `GET` | `/api/notifications/devices/status` | Bearer JWT | Report FCM HTTP v1 server readiness and active device registrations for current user (zero secrets exposed). |
| `POST` | `/api/notifications/devices` | Bearer JWT | Upsert/associate an FCM registration token (`token`, `platform`, optional `deviceId`) with authenticated user. |
| `POST` | `/api/notifications/devices/unregister` | Bearer JWT | Deactivate/remove a registered push device token. |
| `DELETE` | `/api/notifications/devices/:token` | Bearer JWT | Deactivate/remove a registered push device token by URL parameter. |

---

## 3. Civic Reports, Comments, SOS, Community & Moderation

| Method | Route | Auth | Description |
|---|---|---|---|
| `POST` | `/api/reports/upload-image` | Bearer JWT | Multer memory upload (`<= 5 MB`, magic-byte validated JPEG/PNG/WebP) streamed to Cloudinary (`201`, `413` oversized, `415` unsupported/spoofed MIME, `503` `IMAGE_UPLOAD_UNCONFIGURED`, `502` sanitized upstream error). |
| `POST` | `/api/reports` | Bearer JWT | Submit civic/environmental report with strict GeoJSON `[lon, lat]` coordinates and optional Cloudinary `http(s)://` image URLs. |
| `GET` | `/api/reports` / `/near` / `/search` / `/stats` | Public | Filter, search, geospatial query (`$geoWithin` with `.maxTimeMS(4000)`), and city-scoped report stats. |
| `GET` / `PUT` / `DELETE` | `/api/reports/:id` | Public (GET) / Owner+Admin (PUT/DELETE) | Fetch report details, edit report by owner/admin, or delete report with orphaned `Comment` and Cloudinary asset cleanup. |
| `PATCH` | `/api/reports/:id/status` \| `/verify` \| `/priority` | Moderator / Admin | Transition report status (`pending`, `in-progress`, `resolved`, `rejected`), verify report, or adjust priority with idempotent `trustScore` / badge awards. |
| `POST` / `DELETE` | `/api/reports/:id/upvote` | Bearer JWT | Upvote or remove upvote (`observe` toggle also on `POST /api/reports/:id/observe`). |
| `POST` / `GET` / `DELETE` | `/api/comments/:reportId` / `/:commentId` | Bearer JWT (write/delete) / Public (GET) | Create, list, or owner-delete comments. |
| `GET` / `POST` / `PATCH` | `/api/sos` (`/` \| `/near` \| `/:id`) | Bearer JWT (resolve: Moderator/Admin) | List active/paginated SOS alerts, create geotagged SOS (`10 / 15m` + FCM `serpentis_sos` dispatch), or mark SOS resolved. |
| `GET` / `POST` | `/api/groups` (`/:id/members`, `/messages`, `/join`, `/leave`) | Bearer JWT (private lists/writes) | Create/join/leave community groups, paginate messages, and inspect member roster (`GET /api/groups/:id/members` enforces authentication & group membership or admin/moderator role). |
| `GET` | `/api/admin/dashboard` / `/users` / `/reports` | Moderator / Admin | Bounded admin dashboard metrics, paginated user directory, and city/priority-filtered moderation report queue (`?city=&priority=&status=`). |
| `POST` | `/api/admin/diagnostics/smtp/verify` | **Admin Only** | Live `nodemailer` `transporter.verify()` check (`10 / 15m`; moderators receive `403`). |

---

## 4. Environmental Intelligence Endpoints (`/api/environment`)
Rate limit: `60 req/min` (`assistant/ask`: `20 req/min`). Location params: `?slug=badlapur-maharashtra` OR `?city=Badlapur` OR `?lat=19.1668&lon=73.2355`.

| Method | Route | Auth | Description |
|---|---|---|---|
| `GET` | `/api/environment/locations` | Public | List/search India cities (`?state=&district=&stage=pilot\|state\|national&q=`). |
| `GET` | `/api/environment/locations/resolve` | Public | Normalize city name, slug, or GPS coordinates to an India `LocationContext`. |
| `GET` | `/api/environment/weather` | Public | Current weather + 24h hourly + 3-day (`WeatherAPI`) or 7-day (`Open-Meteo`) forecast (`?unit=C\|F&windUnit=kmh\|ms&refresh=true`). Never fabricates values when upstream fails cleanly (`503`). |
| `GET` | `/api/environment/aqi` | Public | CPCB National AQI + 8 pollutants + station metadata + hourly trend (`?refresh=true`). Mock fallback disabled in production (`503` if upstream & cache fail). |
| `GET` | `/api/environment/overview` | Public | Unified Weather + AQI + Alerts + Scores + Civic Summary (`getWeatherOptional` & `getAirQualityOptional` keep partial overview working cleanly). |
| `GET` | `/api/environment/monitoring` | Public | Noise (calibrated vs citizen), water quality, green spaces, waste & waterlogging hotspots (`?radiusMeters=15000`). |
| `POST` | `/api/environment/readings` | Bearer JWT | Submit citizen/sensor reading (`metricName`, `numericValue`, `latitude`, `longitude`, optional `notes`). |
| `GET` | `/api/environment/alerts` | Public | Evaluate & return active climate/AQI/waterlogging alerts with fingerprint deduplication and severity escalation. |
| `GET` | `/api/environment/alerts/history` | Public | Historical alerts for city (`?limit=30`). |
| `GET` | `/api/environment/analytics` | Public | City-scoped historical weather/AQI trends + civic resolution metrics (`?days=14`). |
| `GET` | `/api/environment/map-layers` | Public | Smart City Map spatial layer payload using `$geoWithin` (`weatherPin`, `airQualityGrid`, `aqiStations`, `pollutionHotspots`, `garbageHotspots`, `waterContamination`, `waterlogging`, `civicReports`, `hospitals`, `publicServices`, `greenSpaces`, `heritage`). |
| `POST` | `/api/environment/assistant/ask` | Public | Multi-turn natural-language Q&A grounded in live city metrics (`{ question, history?, slug?, lat?, lon? }`). |
| `GET` | `/api/environment/assistant/summary` | Public | Daily city summary & city-scoped recurring hotspot detection. |
| `POST` | `/api/environment/assistant/analyze-image` | Bearer JWT | Assistive environmental photo check (`{ imageUrl, description? }`). Always returns `isVerifiedEvidence: false` and explicit unavailable state without an AI vision key. |
| `GET` | `/api/environment/scores` | Public | Environmental Health Score & Civic Health Score with transparent provenance and null-telemetry weight renormalization. |
| `GET` | `/api/environment/smart-city` | Public | Disaster helplines/hospitals, solar potential, sustainable mobility, green spaces, citizen challenges. |
| `POST` | `/api/environment/carbon-estimate` | Public | Educational carbon footprint estimator (`carKmPerWeek`, `monthlyElectricityKwh`, etc.). |
| `GET` / `PUT` | `/api/environment/preferences` | Bearer JWT | Fetch/sync saved location, temperature unit (`C`/`F`), wind unit (`kmh`/`ms`), alert category subscriptions, and `aqiThreshold`. |

---

## 5. Standard HTTP Error Responses
- `400 Bad Request`: Validation error or malformed JSON body (`{ "success": false, "message": "..." }`)
- `401 Unauthorized`: Missing, expired, or `tokenVersion`-revoked JWT (`{ "success": false, "message": "..." }`)
- `403 Forbidden`: Insufficient RBAC role or non-member access
- `404 Not Found`: Unknown route or resource (`{ "success": false, "message": "..." }`)
- `413 Payload Too Large`: Uploaded report image > 5 MB
- `415 Unsupported Media Type`: Disallowed MIME or magic-byte mismatch on image upload
- `429 Too Many Requests`: Sliding-window rate limit exceeded (includes `Retry-After` & `X-RateLimit-*`)
- `502 Bad Gateway`: Sanitized upstream provider/CDN failure (never leaks credentials)
- `503 Service Unavailable`: Unconfigured optional service (`IMAGE_UPLOAD_UNCONFIGURED`, SMTP/reset unconfigured) or unrecovered weather/AQI feed failure (`WeatherUnavailableError`, `AirQualityUnavailableError`)
