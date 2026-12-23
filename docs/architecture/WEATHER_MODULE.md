# SERPENTIS — Weather Module

## 1. Capabilities
- **Current Weather:** Temperature, feels-like temperature, WMO-normalized weather condition label, humidity, wind speed, wind direction, wind gusts, MSL atmospheric pressure, visibility, cloud cover, precipitation, and optional shortwave solar radiation.
- **Provider Priority & Failover (`WeatherService.ts`):**
  - Default (`WEATHER_PRIMARY_PROVIDER=auto`): prioritizes `IMD` (when configured) -> `WeatherAPI.com` (when `WEATHERAPI_KEY` is valid) -> `Open-Meteo`.
  - Setting `WEATHER_PRIMARY_PROVIDER=weatherapi` or `openmeteo` selects WeatherAPI or Open-Meteo explicitly while keeping fallback support when available.
  - Tracks per-provider failure cooldowns safely without exposing secrets in `GET /health` (`providers.weather`): invalid auth (`24h`, cleared automatically if key/config changes), monthly quota exhaustion (`6h`), and HTTP `429` exponential backoff (`1m` base up to `15m` max).
- **Scientific Indicators (`EnvironmentalValidationService`):**
  - **Heat Index** (Rothfusz equation, computed when T ≥ 27°C and RH ≥ 40%).
  - **Dew Point** (Magnus-Tetens approximation).
  - **Wind Chill** (computed when T ≤ 10°C and wind > 4.8 km/h).
  - **Daylight Duration** (hours between timezone-normalized sunrise and sunset).
- **Forecasts:** 24-hour hourly forecast and daily forecast (3-day forecast on WeatherAPI.com free tier; up to 7-day forecast on Open-Meteo), including min/max temperature, rainfall sum, rain probability, UV max, and wind max.
- **Units & Preferences:** Supports °C / °F and km/h / m/s via `CityContext` and `WeatherService`.

## 2. Caching & Freshness
- `WeatherService` caches responses per `(lat, lon)` grid cell (2 decimal places) for 15 minutes with in-flight deduplication (`EnvironmentalCacheService`), and retains stale cache fallback up to 6 hours if upstream providers fail.
- Persists `WeatherObservation` snapshots (2h TTL) and `EnvironmentalMetricHistory` daily rollups in MongoDB.
- Stale readings (> 120 minutes old) are flagged `isStale: true`.

## 3. Mobile Screen & Attribution
- `mobile/src/screens/WeatherScreen.tsx`: City selector trigger, °C/°F unit toggle, manual refresh, current hero card, 6-tile scientific metrics grid, 24h temperature bar chart (`MiniBarChart`), horizontal hourly cards, and dynamically titled daily forecast list (`3-Day Forecast` when 3 days are returned, `7-Day Forecast` when 7 days are returned, or hidden/unavailable notice when empty).
- **Clickable Provider Attribution:** Displays clickable `"Powered by WeatherAPI.com"` (`https://www.weatherapi.com/`) on `WeatherScreen` and `DashboardScreen`, and maps condition labels and WMO codes (`CloudFog` for haze/smog/smoke/mist/dust, `CloudLightning` for thunderstorms) consistently.
