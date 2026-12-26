# SERPENTIS — Database Architecture

MongoDB via Mongoose 9 (`22` models under `server/src/models/`). All civic collections and relationships preserve backward compatibility while incorporating compound `2dsphere` geospatial indexes, session revocation (`tokenVersion`), cascade account cleanup, and device push token persistence.

## 1. Civic, Auth & Notification Models (`14`)
- `User`: Account credentials, `role` (`user` | `moderator` | `admin`), `tokenVersion` (session invalidation across REST + Socket.IO), bounded `trustScore` (`0–100` for normal range preserving legacy outliers), cumulative `reputationPoints`, and canonical `badges`.
- `DeviceToken`: Authenticated FCM device token registry (`token` unique, `user` ref, `platform`, `deviceId`, `isActive`, `lastSeenAt`) indexed on `{ user: 1, isActive: 1 }`.
- `PasswordReset`: Short-lived HMAC-SHA256 6-digit OTP hashes & expiration timestamps.
- `Report`: Extended `category` enum across civic, food-safety, and 9 environmental categories; optional `environmentalDetails` (`isCitizenEstimate: true`) & `locationMeta` (`city`, `district`, `state`, `locality`), indexed on `{ location: '2dsphere' }`, compound `{ location: '2dsphere', status: 1, category: 1 }`, and `{ 'locationMeta.city': 1, category: 1 }`.
- `Comment`, `Group`, `GroupMember`, `GroupMessage`, `PlaceFavorite`, `PlaceReview`.
- `Place` & `PublicService`: Compound `{ location: '2dsphere', category: 1 }` and GeoJSON proximity indexes (`$geoWithin`).
- `SOS`: Emergency dispatch records (`location` `2dsphere`, status/city filters, resolution tracking).
- `Notification`: Deep-linking metadata (`reportId`, `commentId`, `badgeName`, `verified`), `'environmental-alert'` category, and user pagination indexes.

## 2. Environmental & Smart City Models (`8`)
| Model | Purpose | Key Indexes |
|---|---|---|
| `EnvironmentalLocation` | Pan-India geographic hierarchy (`India -> State -> District -> City -> Locality`) with coverage flags & expansion stage. | `slug` (unique), `location` (`2dsphere`), `{ state, district, city }`, `{ expansionStage, isActive }` |
| `MonitoringStation` | Official CPCB/MPCB/OpenAQ/IMD reference stations vs community/modeled grid nodes. | `stationCode` (unique), `location` (`2dsphere`), `{ location: '2dsphere', isActive: 1 }`, `{ city, stationType }` |
| `EnvironmentalReading` | Standardized reading (`metricName`, `numericValue`, `unit`, timestamps, `provider`, `dataQualityStatus`, `dataType`, `classification`, `confidence`). | `location` (`2dsphere`), `{ metricName, city, observationTimestamp }`, `{ dataType, observationTimestamp }` |
| `WeatherObservation` | TTL-cached normalized weather snapshots (`windSpeedKmh` / `precipitationMm` / `weatherCode` nullable when omitted by upstream providers). | `location` (`2dsphere`), `expiresAt` (TTL `0`), `{ locationKey, retrievalTimestamp }` |
| `AirQualityObservation` | TTL-cached normalized CPCB NAQI snapshots & pollutant breakdowns. | `location` (`2dsphere`), `expiresAt` (TTL `0`), `{ locationKey, retrievalTimestamp }` |
| `EnvironmentalAlert` | Weather/AQI/waterlogging alerts with `fingerprint` duplicate suppression, same-day severity escalation, & expiry timestamps. | `fingerprint` (unique), `location` (`2dsphere`), `{ city, isActive, expiresAt }` |
| `EnvironmentalMetricHistory` | City-scoped daily/hourly aggregated metrics for Climate Analytics. | `{ locationSlug, granularity, periodStart, dataType }` (unique), `{ city, periodStart }` |
| `EnvironmentalPreference` | User saved locations, `°C`/`°F` temperature unit, `km/h`/`m/s` wind unit, subscribed alert categories, `aqiThreshold`, and location consent flag. | `user` (unique) |
