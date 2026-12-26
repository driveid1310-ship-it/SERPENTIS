# SERPENTIS — Production Operations, Scaling & Backup Runbook

This runbook documents production runtime behavior, database connection recovery, health vs. readiness checks, multi-instance scaling constraints, and MongoDB Atlas backup/restoration procedures for `https://serpentis-api.onrender.com`.

---

## 1. Health vs. Readiness Probes (`server/src/app.ts`)

| Endpoint | HTTP Behavior | Intended Consumer | Payload Highlights |
| :--- | :--- | :--- | :--- |
| **`GET /health`** | Always `200 OK` when Express process is alive | External uptime monitors & Render liveness | `uptimeSeconds`, `database` (`state`, `reconnectCount`, `lastConnectedAt`, sanitized `lastErrorMessage`), `providers` (`weather`, `airQuality`, `ai`, `imageUpload`, `email`, `push`), `operations` (`errorMonitoring`, `rateLimitStore`, `cacheStore`), `cache` stats |
| **`GET /ready`** | `200 OK` if `mongoose.connection.readyState === 1`, else `503 Service Unavailable` | Render readiness check / zero-downtime deploy gates | `status` (`"ready"` \| `"not_ready"`), `database` health summary |

> **Design rule:** Temporary external provider outages (WeatherAPI, Open-Meteo, SMTP, Cloudinary, FCM) NEVER mark `/health` down or expose upstream secrets in responses.

---

## 2. Database Connection Recovery & Shutdown (`server/src/config/database.ts`, `server/src/server.ts`)

- **Startup Exponential Backoff:** `connectDB()` retries transient MongoDB Atlas DNS/network failures up to **4 attempts** (`1.5s`, `3s`, `6s`) with `serverSelectionTimeoutMS: 8000`, `socketTimeoutMS: 45000`, `maxPoolSize: 20`, and `minPoolSize: 2`.
- **Credential Hygiene:** Mongoose lifecycle events (`connected`, `reconnected`, `disconnected`, `error`) sanitize messages via `sanitizeErrorMessage()` so `mongodb+srv://` credentials never appear in logs or `/health`.
- **Render Reverse-Proxy Keep-Alive:** `server/src/server.ts` configures `server.keepAliveTimeout = 65_000` and `server.headersTimeout = 66_000` (>60s) to avoid Cloudflare/Render load balancer `502 Bad Gateway` keep-alive races.
- **Graceful Shutdown (`SIGTERM` / `SIGINT`):** Stops accepting new HTTP sockets, closes Socket.IO connections, disconnects Mongoose cleanly, and forces exit only after a `10s` drain guard.

---

## 3. Security Headers, Proxy Trust & Error Monitoring

- **HTTP Security Headers (`server/src/app.ts`):** Sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `X-DNS-Prefetch-Control: off`, `X-Permitted-Cross-Domain-Policies: none`, and `Strict-Transport-Security: max-age=31536000; includeSubDomains` when `NODE_ENV=production`.
- **Reverse Proxy IP Trust (`TRUST_PROXY`):** Must be set to `1` on Render so `rateLimitMiddleware.ts` uses Render's verified `X-Forwarded-For` hop via `req.ip` (leave `false` locally to prevent header spoofing).
- **Error Telemetry Hook (`errorMiddleware.ts`):** Unexpected `5xx` errors, `unhandledRejection`, and `uncaughtException` emit sanitized `[SERPENTIS Error]` structured JSON logs and forward events to either `registerErrorTracker(...)` or an optional HTTPS `ERROR_REPORTING_WEBHOOK_URL`.

---

## 4. Scaling & Multi-Instance State Assumptions

The current Render deployment runs as a **single Node.js instance**:

- **In-memory Rate Limiter (`rateLimitMiddleware.ts`):** Sliding-window counters live in a per-process `Map<string, Bucket>`.
- **In-memory Weather/AQI Cache (`EnvironmentalCacheService.ts`) & Cooldown Maps (`WeatherService.ts`, `AirQualityService.ts`):** Live per-process with MongoDB `WeatherObservation` / `AirQualityObservation` acting as shared stale fallback across restarts.
- **Socket.IO Rooms (`socket.ts`):** Group chat rooms broadcast within the active Node process.

### Before Enabling Horizontal Multi-Instance Scaling (`instances > 1`)
1. Replace or back `createRateLimiter` buckets with a shared store (e.g., Redis `INCR`/`EXPIRE`) so brute-force limits apply globally across all replicas.
2. Attach `@socket.io/redis-adapter` (or sticky sessions at the load balancer + Redis pub/sub) in `setupSocket()`.
3. Share provider rate-limit cooldown markers in Redis or MongoDB so one instance's HTTP 429 cooldown protects all sibling instances.
4. *(Note: Provisioning managed Redis or upgrading Render/Atlas tiers incurs billing and requires explicit owner approval.)*

---

## 5. MongoDB Atlas Backup & Restoration Procedures

### Option A — Free Tier / Manual Scheduled Logical Backups (`M0` Cluster)
Because Atlas `M0` Free clusters do not include Continuous Cloud Backups:
```bash
# Export gzipped BSON snapshot (store securely outside Git; never commit dumps)
mongodump --uri="$MONGO_URI" --archive="./serpentis-backup-$(date +%F).archive.gz" --gzip

# Restore into target/staging cluster
mongorestore --uri="$TARGET_MONGO_URI" --archive="./serpentis-backup-YYYY-MM-DD.archive.gz" --gzip --drop
```
- **Index Verification after Restore:** Always verify `2dsphere` geospatial and compound indexes rebuild (`Report`, `Place`, `PublicService`, `MonitoringStation`, `EnvironmentalLocation`, `EnvironmentalAlert`, `DeviceToken`) or run `syncIndexes()` during staging validation.

### Option B — Dedicated Atlas Snapshots (`M10+` Paid Clusters)
If upgraded with owner approval:
1. Enable **Cloud Backup** snapshots (6h/daily/weekly retention) and **Point-in-Time Restore** (oplog window) in Atlas.
2. Test restoration quarterly by restoring the latest snapshot into an isolated staging cluster and running read-only API `/ready` and geospatial checks.
