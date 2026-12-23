import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  convertAstroTimeToIso,
  mapWeatherApiCodeToWmo,
  WeatherApiWeatherProvider,
} from '../src/services/data-providers/WeatherApiWeatherProvider.js';
import { WeatherProviderError } from '../src/services/data-providers/OpenMeteoWeatherProvider.js';
import {
  WeatherService,
  WeatherUnavailableError,
} from '../src/services/weather/WeatherService.js';
import { EnvironmentalCacheService } from '../src/services/environmental/EnvironmentalCacheService.js';
import { EnvironmentalAlertService } from '../src/services/environmental/EnvironmentalAlertService.js';
import { validateServerEnvironment } from '../src/config/envValidation.js';
import type {
  AirQualityDataResult,
  LocationContext,
  WeatherDataResult,
} from '../src/services/data-providers/types.js';

const BADLAPUR: LocationContext = {
  slug: 'badlapur-maharashtra',
  name: 'Badlapur',
  city: 'Badlapur',
  district: 'Thane',
  state: 'Maharashtra',
  locality: 'Badlapur Central',
  latitude: 19.1668,
  longitude: 73.2355,
};

function makeWeatherApiPayload(overrides?: Record<string, unknown>) {
  const nowSec = Math.floor(Date.now() / 1000);
  const nextHourSec = nowSec + 3600;
  const today = new Date().toISOString().slice(0, 10);
  const day2 = new Date(Date.now() + 86400_000).toISOString().slice(0, 10);
  const day3 = new Date(Date.now() + 2 * 86400_000).toISOString().slice(0, 10);

  return {
    location: {
      name: 'Badlapur',
      region: 'Maharashtra',
      country: 'India',
      lat: 19.17,
      lon: 73.24,
      tz_id: 'Asia/Kolkata',
      localtime_epoch: nowSec,
      localtime: `${today} 17:45`,
    },
    current: {
      last_updated_epoch: nowSec,
      last_updated: `${today} 17:45`,
      temp_c: 31.2,
      condition: {
        text: 'Partly cloudy',
        code: 1003,
      },
      wind_kph: 11.5,
      wind_degree: 270,
      pressure_mb: 1011.0,
      precip_mm: 0.0,
      humidity: 52,
      cloud: 25,
      feelslike_c: 32.8,
      dewpoint_c: 20.1,
      vis_km: 10.0,
      uv: 5.0,
      gust_kph: 16.2,
    },
    forecast: {
      forecastday: [
        {
          date: today,
          day: {
            maxtemp_c: 33.4,
            mintemp_c: 22.1,
            maxwind_kph: 17.5,
            totalprecip_mm: 0.4,
            daily_chance_of_rain: 15,
            uv: 7.0,
            condition: { text: 'Partly cloudy', code: 1003 },
          },
          astro: { sunrise: '07:07 AM', sunset: '06:05 PM' },
          hour: [
            {
              time_epoch: nextHourSec,
              temp_c: 30.1,
              feelslike_c: 31.2,
              condition: { text: 'Sunny', code: 1000 },
              wind_kph: 10.4,
              precip_mm: 0.0,
              humidity: 55,
              chance_of_rain: 10,
              uv: 4.0,
            },
          ],
        },
        {
          date: day2,
          day: {
            maxtemp_c: 34.0,
            mintemp_c: 22.5,
            maxwind_kph: 18.0,
            totalprecip_mm: 2.2,
            daily_chance_of_rain: 45,
            uv: 7.2,
            condition: { text: 'Patchy light rain with thunder', code: 1273 },
          },
          astro: { sunrise: '07:08 AM', sunset: '06:06 PM' },
          hour: [],
        },
        {
          date: day3,
          day: {
            maxtemp_c: 32.8,
            mintemp_c: 21.8,
            maxwind_kph: 14.5,
            totalprecip_mm: 0.0,
            daily_chance_of_rain: 5,
            uv: 6.8,
            condition: { text: 'Sunny', code: 1000 },
          },
          astro: { sunrise: '07:08 AM', sunset: '06:06 PM' },
          hour: [],
        },
      ],
    },
    ...overrides,
  };
}

function makeSampleWeather(providerName: string, attribution: string): WeatherDataResult {
  const now = new Date().toISOString();
  return {
    location: BADLAPUR,
    provider: providerName,
    attribution,
    dataType: 'modeled',
    dataQualityStatus: 'valid',
    isStale: false,
    isMockFallback: false,
    observationTimestamp: now,
    retrievalTimestamp: now,
    current: {
      temperatureC: 31,
      feelsLikeC: 33,
      condition: 'Clear',
      weatherCode: 0,
      humidityPct: 50,
      windSpeedKmh: 10,
      windDirectionDeg: 250,
      windGustsKmh: 15,
      pressureHpa: 1012,
      visibilityMeters: 10000,
      cloudCoverPct: 10,
      precipitationMm: 0,
      uvIndex: 5,
      heatIndexC: 33.2,
      dewPointC: 19.3,
      windChillC: null,
      sunrise: null,
      sunset: null,
      daylightDurationHours: 11,
      solarRadiationWm2: null,
      soilMoistureM3M3: null,
    },
    hourly24h: [],
    daily7d: [],
  };
}

const originalFetch = globalThis.fetch;
const originalKey = process.env.WEATHERAPI_KEY;
const originalBase = process.env.WEATHERAPI_BASE_URL;
const originalPrimary = process.env.WEATHER_PRIMARY_PROVIDER;
const originalAllowMock = process.env.ENVIRONMENTAL_ALLOW_MOCK_FALLBACK;
const originalNodeEnv = process.env.NODE_ENV;
const originalMongoUri = process.env.MONGO_URI;
const originalJwtSecret = process.env.JWT_SECRET;
const originalCors = process.env.CORS_ORIGIN;

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalKey === undefined) delete process.env.WEATHERAPI_KEY;
  else process.env.WEATHERAPI_KEY = originalKey;
  if (originalBase === undefined) delete process.env.WEATHERAPI_BASE_URL;
  else process.env.WEATHERAPI_BASE_URL = originalBase;
  if (originalPrimary === undefined) delete process.env.WEATHER_PRIMARY_PROVIDER;
  else process.env.WEATHER_PRIMARY_PROVIDER = originalPrimary;
  if (originalAllowMock === undefined) delete process.env.ENVIRONMENTAL_ALLOW_MOCK_FALLBACK;
  else process.env.ENVIRONMENTAL_ALLOW_MOCK_FALLBACK = originalAllowMock;
  if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = originalNodeEnv;
  if (originalMongoUri === undefined) delete process.env.MONGO_URI;
  else process.env.MONGO_URI = originalMongoUri;
  if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = originalJwtSecret;
  if (originalCors === undefined) delete process.env.CORS_ORIGIN;
  else process.env.CORS_ORIGIN = originalCors;
});

describe('SERPENTIS WeatherAPI Integration & Fallback', () => {
  it('maps WeatherAPI condition codes to WMO alert codes and converts astro times using city timezone', () => {
    assert.equal(mapWeatherApiCodeToWmo(1000), 0);
    assert.equal(mapWeatherApiCodeToWmo(1003), 2);
    assert.equal(mapWeatherApiCodeToWmo(1087), 95);
    assert.equal(mapWeatherApiCodeToWmo(1273), 95);
    assert.equal(mapWeatherApiCodeToWmo(1276), 99);
    assert.equal(mapWeatherApiCodeToWmo(1282), 96);

    // Asia/Kolkata is UTC+05:30 -> 07:07 AM = 01:37 UTC; 06:05 PM = 12:35 UTC
    assert.equal(
      convertAstroTimeToIso('2026-12-23', '07:07 AM', 'Asia/Kolkata'),
      '2026-12-23T01:37:00.000Z',
    );
    assert.equal(
      convertAstroTimeToIso('2026-12-23', '06:05 PM', 'Asia/Kolkata'),
      '2026-12-23T12:35:00.000Z',
    );
    // America/New_York winter is UTC-05:00 -> 07:00 AM = 12:00 UTC
    assert.equal(
      convertAstroTimeToIso('2026-12-23', '07:00 AM', 'America/New_York'),
      '2026-12-23T12:00:00.000Z',
    );
    assert.equal(convertAstroTimeToIso('2026-12-23', 'No sunrise', 'Asia/Kolkata'), null);
  });

  it('normalizes WeatherAPI forecast.json into WeatherDataResult with 3-day forecast and attribution', async () => {
    let capturedUrl = '';
    globalThis.fetch = (async (input: string | URL) => {
      capturedUrl = String(input);
      return new Response(JSON.stringify(makeWeatherApiPayload()), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const provider = new WeatherApiWeatherProvider({
      apiKey: 'dummy_test_weatherapi_key_value',
      baseUrl: 'https://api.weatherapi.com/v1/forecast.json',
    });

    assert.equal(provider.isConfigured(), true);
    const res = await provider.fetchWeather(BADLAPUR);

    assert.match(capturedUrl, /^https:\/\/api\.weatherapi\.com\/v1\/forecast\.json\?/);
    assert.match(capturedUrl, /days=3/);
    assert.equal(res.provider, 'WeatherAPI.com');
    assert.equal(res.attribution, 'Powered by WeatherAPI.com');
    assert.equal(res.current.temperatureC, 31.2);
    assert.equal(res.current.weatherCode, 2); // 1003 -> WMO 2
    assert.equal(res.current.visibilityMeters, 10000);
    assert.equal(res.current.pressureHpa, 1011);
    assert.equal(res.current.windGustsKmh, 16.2);
    assert.equal(res.current.solarRadiationWm2, null);
    assert.ok(res.current.sunrise?.endsWith('Z'));
    assert.ok(res.current.sunset?.endsWith('Z'));
    assert.ok((res.current.daylightDurationHours ?? 0) > 10);
    assert.equal(res.hourly24h.length, 1);
    assert.equal(res.daily7d.length, 3);
    assert.equal(res.daily7d[1]!.weatherCode, 95); // 1273 thunder -> WMO 95
  });

  it('handles invalid keys, quota exhaustion, HTTP 429, timeouts, and malformed payloads without leaking keys', async () => {
    const dummySecret = 'secret_weatherapi_key_never_leak_9988';

    // 1. 401 invalid key
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ error: { code: 2006, message: 'API key is invalid.' } }), {
        status: 401,
      })) as typeof fetch;

    const p = new WeatherApiWeatherProvider({ apiKey: dummySecret, retryDelayMs: 0, maxAttempts: 2 });
    await assert.rejects(
      () => p.fetchWeather(BADLAPUR),
      (err: unknown) =>
        err instanceof WeatherProviderError &&
        err.category === 'auth' &&
        !err.retryable &&
        !err.message.includes(dummySecret),
    );

    // 2. 403 quota exceeded (code 2007) AND 401 with code 2007 -> always quota_exceeded
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ error: { code: 2007, message: 'Quota exceeded.' } }), {
        status: 403,
      })) as typeof fetch;

    await assert.rejects(
      () => p.fetchWeather(BADLAPUR),
      (err: unknown) =>
        err instanceof WeatherProviderError &&
        err.category === 'quota_exceeded' &&
        !err.retryable,
    );

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ error: { code: 2007, message: 'Quota exceeded.' } }), {
        status: 401,
      })) as typeof fetch;

    await assert.rejects(
      () => p.fetchWeather(BADLAPUR),
      (err: unknown) =>
        err instanceof WeatherProviderError &&
        err.category === 'quota_exceeded' &&
        !err.retryable,
    );

    // 3. 429 retries then succeeds
    let calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      if (calls === 1) {
        return new Response(JSON.stringify({ error: { code: 9999, message: 'Rate limited' } }), {
          status: 429,
        });
      }
      return new Response(JSON.stringify(makeWeatherApiPayload()), { status: 200 });
    }) as typeof fetch;

    const okAfterRetry = await p.fetchWeather(BADLAPUR);
    assert.equal(calls, 2);
    assert.equal(okAfterRetry.provider, 'WeatherAPI.com');

    // 4. Timeout
    globalThis.fetch = (async () => {
      const err = new Error('Timed out');
      err.name = 'TimeoutError';
      throw err;
    }) as typeof fetch;

    await assert.rejects(
      () => p.fetchWeather(BADLAPUR),
      (err: unknown) =>
        err instanceof WeatherProviderError &&
        err.category === 'timeout' &&
        err.retryable,
    );

    // 5. Malformed non-JSON
    globalThis.fetch = (async () => new Response('<html>502 Bad Gateway</html>', { status: 200 })) as typeof fetch;
    await assert.rejects(
      () => p.fetchWeather(BADLAPUR),
      (err: unknown) =>
        err instanceof WeatherProviderError &&
        err.category === 'invalid_response',
    );
  });

  it('uses WeatherAPI as primary when configured and falls back cleanly to Open-Meteo or 503', async () => {
    delete process.env.WEATHER_PRIMARY_PROVIDER;
    process.env.ENVIRONMENTAL_ALLOW_MOCK_FALLBACK = 'false';

    // 1. WeatherAPI primary succeeds even when Open-Meteo returns 429
    const servicePrimary = new WeatherService({
      cache: new EnvironmentalCacheService(),
      imd: { name: 'IMD', isConfigured: () => false, fetchWeather: async () => { throw new Error('unused'); } },
      weatherApi: {
        name: 'WeatherAPI.com',
        isConfigured: () => true,
        fetchWeather: async () => makeSampleWeather('WeatherAPI.com', 'Powered by WeatherAPI.com'),
      },
      openMeteo: {
        name: 'Open-Meteo',
        isConfigured: () => true,
        fetchWeather: async () => {
          throw new WeatherProviderError({
            provider: 'Open-Meteo',
            category: 'rate_limited',
            statusCode: 429,
            message: 'Open-Meteo HTTP 429 (rate limited)',
            retryable: true,
          });
        },
      },
    });

    const primaryResult = await servicePrimary.getWeather(BADLAPUR);
    assert.equal(primaryResult.provider, 'WeatherAPI.com');
    assert.equal(primaryResult.attribution, 'Powered by WeatherAPI.com');
    assert.equal(primaryResult.providerStatus.weatherApiConfigured, true);
    assert.equal(primaryResult.providerStatus.primaryProvider, 'WeatherAPI.com');

    // 2. WeatherAPI fails -> falls back to Open-Meteo cleanly
    const serviceFallback = new WeatherService({
      cache: new EnvironmentalCacheService(),
      imd: { name: 'IMD', isConfigured: () => false, fetchWeather: async () => { throw new Error('unused'); } },
      weatherApi: {
        name: 'WeatherAPI.com',
        isConfigured: () => true,
        fetchWeather: async () => {
          throw new WeatherProviderError({
            provider: 'WeatherAPI.com',
            category: 'quota_exceeded',
            statusCode: 403,
            message: 'WeatherAPI monthly call quota exceeded.',
            retryable: false,
          });
        },
      },
      openMeteo: {
        name: 'Open-Meteo',
        isConfigured: () => true,
        fetchWeather: async () => makeSampleWeather('Open-Meteo', 'Weather data by Open-Meteo.com (CC BY 4.0)'),
      },
    });

    const fallbackResult = await serviceFallback.getWeather(BADLAPUR);
    assert.equal(fallbackResult.provider, 'Open-Meteo');
    assert.equal(fallbackResult.isMockFallback, false);

    // 3. Both fail -> throws WeatherUnavailableError (never synthetic mock)
    const serviceDown = new WeatherService({
      cache: new EnvironmentalCacheService(),
      imd: { name: 'IMD', isConfigured: () => false, fetchWeather: async () => { throw new Error('unused'); } },
      weatherApi: {
        name: 'WeatherAPI.com',
        isConfigured: () => true,
        fetchWeather: async () => {
          throw new WeatherProviderError({
            provider: 'WeatherAPI.com',
            category: 'timeout',
            message: 'WeatherAPI request timed out.',
            retryable: true,
          });
        },
      },
      openMeteo: {
        name: 'Open-Meteo',
        isConfigured: () => true,
        fetchWeather: async () => {
          throw new WeatherProviderError({
            provider: 'Open-Meteo',
            category: 'rate_limited',
            statusCode: 429,
            message: 'Open-Meteo HTTP 429 (rate limited)',
            retryable: true,
          });
        },
      },
    });

    await assert.rejects(
      () => serviceDown.getWeather(BADLAPUR),
      (err: unknown) => err instanceof WeatherUnavailableError && err.statusCode === 503,
    );
  });

  it('validates optional WEATHERAPI_KEY, WEATHERAPI_BASE_URL, and WEATHER_PRIMARY_PROVIDER safely', () => {
    process.env.MONGO_URI = 'mongodb://localhost:27017/serpentis';
    process.env.JWT_SECRET = 'test_valid_jwt_secret_minimum_32_bytes_long';
    process.env.NODE_ENV = 'development';
    process.env.WEATHERAPI_KEY = 'replace_with_your_key';
    process.env.WEATHERAPI_BASE_URL = 'not-a-valid-url';
    process.env.WEATHER_PRIMARY_PROVIDER = 'invalid_choice';

    const check = validateServerEnvironment();
    assert.equal(check.valid, true);
    assert.ok(check.warnings.some((w) => w.includes('WEATHERAPI_KEY')));
    assert.ok(check.warnings.some((w) => w.includes('WEATHERAPI_BASE_URL')));
    assert.ok(check.warnings.some((w) => w.includes('WEATHER_PRIMARY_PROVIDER')));

    // Primary=weatherapi without key warns
    process.env.WEATHER_PRIMARY_PROVIDER = 'weatherapi';
    const warnNoKey = validateServerEnvironment();
    assert.ok(
      warnNoKey.warnings.some((w) => w.includes('WEATHER_PRIMARY_PROVIDER="weatherapi"')),
    );
  });

  it('enforces WeatherAPI authentication cooldown until key changes or cooldown expires', async () => {
    delete process.env.WEATHER_PRIMARY_PROVIDER;
    process.env.WEATHERAPI_KEY = 'dummy_invalid_weatherapi_key_value';

    let nowMs = 1_000_000;
    let weatherApiCalls = 0;
    let shouldFailAuth = true;

    const service = new WeatherService({
      cache: new EnvironmentalCacheService(),
      authCooldownMs: 60_000,
      nowFn: () => nowMs,
      imd: { name: 'IMD', isConfigured: () => false, fetchWeather: async () => { throw new Error('unused'); } },
      weatherApi: {
        name: 'WeatherAPI.com',
        isConfigured: () => true,
        fetchWeather: async () => {
          weatherApiCalls += 1;
          if (shouldFailAuth) {
            throw new WeatherProviderError({
              provider: 'WeatherAPI.com',
              category: 'auth',
              statusCode: 401,
              message: 'WeatherAPI authentication failed (invalid or missing API key).',
              retryable: false,
            });
          }
          return makeSampleWeather('WeatherAPI.com', 'Powered by WeatherAPI.com');
        },
      },
      openMeteo: {
        name: 'Open-Meteo',
        isConfigured: () => true,
        fetchWeather: async () => makeSampleWeather('Open-Meteo', 'Weather data by Open-Meteo.com (CC BY 4.0)'),
      },
    });

    // 1. First request hits WeatherAPI, fails auth, and falls back to Open-Meteo
    const r1 = await service.getWeather(BADLAPUR, { forceRefresh: true });
    assert.equal(r1.provider, 'Open-Meteo');
    assert.equal(weatherApiCalls, 1);
    assert.equal(r1.providerStatus.providers.weatherApi.degraded, true);
    assert.equal(r1.providerStatus.providers.weatherApi.category, 'auth');
    assert.equal(r1.providerStatus.primaryProvider, 'Open-Meteo');
    assert.equal(JSON.stringify(r1.providerStatus).includes('dummy_invalid_weatherapi_key_value'), false);

    // 2. Subsequent uncached/refresh requests skip failing WeatherAPI completely
    const r2 = await service.getWeather(BADLAPUR, { forceRefresh: true });
    assert.equal(r2.provider, 'Open-Meteo');
    assert.equal(weatherApiCalls, 1);

    // 3. Updating WEATHERAPI_KEY clears auth cooldown immediately and allows recovery
    shouldFailAuth = false;
    process.env.WEATHERAPI_KEY = 'dummy_rotated_valid_weatherapi_key';
    const r3 = await service.getWeather(BADLAPUR, { forceRefresh: true });
    assert.equal(r3.provider, 'WeatherAPI.com');
    assert.equal(weatherApiCalls, 2);
    assert.equal(r3.providerStatus.providers.weatherApi.degraded, false);

    // 4. Cooldown also auto-expires cleanly when bounded duration elapses (never permanent lockout)
    shouldFailAuth = true;
    await service.getWeather(BADLAPUR, { forceRefresh: true });
    assert.equal(weatherApiCalls, 3);
    assert.equal(service.getProviderStatus().providers.weatherApi.degraded, true);

    nowMs += 60_001;
    shouldFailAuth = false;
    const r4 = await service.getWeather(BADLAPUR, { forceRefresh: true });
    assert.equal(r4.provider, 'WeatherAPI.com');
    assert.equal(weatherApiCalls, 4);
  });

  it('triggers long cooldown on WeatherAPI quota exhaustion (2007) without repeatedly calling WeatherAPI', async () => {
    delete process.env.WEATHER_PRIMARY_PROVIDER;
    process.env.WEATHERAPI_KEY = 'dummy_quota_key';
    let nowMs = 5_000_000;
    let weatherApiCalls = 0;

    const service = new WeatherService({
      cache: new EnvironmentalCacheService(),
      quotaCooldownMs: 6 * 60 * 60 * 1000,
      nowFn: () => nowMs,
      imd: { name: 'IMD', isConfigured: () => false, fetchWeather: async () => { throw new Error('unused'); } },
      weatherApi: {
        name: 'WeatherAPI.com',
        isConfigured: () => true,
        fetchWeather: async () => {
          weatherApiCalls += 1;
          throw new WeatherProviderError({
            provider: 'WeatherAPI.com',
            category: 'quota_exceeded',
            statusCode: 403,
            message: 'WeatherAPI monthly call quota exceeded.',
            retryable: false,
          });
        },
      },
      openMeteo: {
        name: 'Open-Meteo',
        isConfigured: () => true,
        fetchWeather: async () => makeSampleWeather('Open-Meteo', 'Weather data by Open-Meteo.com (CC BY 4.0)'),
      },
    });

    const first = await service.getWeather(BADLAPUR, { forceRefresh: true });
    assert.equal(first.provider, 'Open-Meteo');
    assert.equal(weatherApiCalls, 1);
    assert.equal(first.providerStatus.providers.weatherApi.degraded, true);
    assert.equal(first.providerStatus.providers.weatherApi.category, 'quota_exceeded');

    nowMs += 60 * 60 * 1000; // +1 hour: still within 6-hour quota cooldown
    const second = await service.getWeather(BADLAPUR, { forceRefresh: true });
    assert.equal(second.provider, 'Open-Meteo');
    assert.equal(weatherApiCalls, 1);
  });

  it('applies bounded exponential backoff cooldown on HTTP 429 and recovers cleanly', async () => {
    delete process.env.WEATHER_PRIMARY_PROVIDER;
    process.env.WEATHERAPI_KEY = 'dummy_rate_limit_key';
    let nowMs = 10_000_000;
    let weatherApiCalls = 0;
    let return429 = true;

    const service = new WeatherService({
      cache: new EnvironmentalCacheService(),
      rateLimitBaseCooldownMs: 60_000,
      maxRateLimitCooldownMs: 180_000,
      nowFn: () => nowMs,
      imd: { name: 'IMD', isConfigured: () => false, fetchWeather: async () => { throw new Error('unused'); } },
      weatherApi: {
        name: 'WeatherAPI.com',
        isConfigured: () => true,
        fetchWeather: async () => {
          weatherApiCalls += 1;
          if (return429) {
            throw new WeatherProviderError({
              provider: 'WeatherAPI.com',
              category: 'rate_limited',
              statusCode: 429,
              message: 'WeatherAPI HTTP 429 (rate limited).',
              retryable: true,
            });
          }
          return makeSampleWeather('WeatherAPI.com', 'Powered by WeatherAPI.com');
        },
      },
      openMeteo: {
        name: 'Open-Meteo',
        isConfigured: () => true,
        fetchWeather: async () => makeSampleWeather('Open-Meteo', 'Weather data by Open-Meteo.com (CC BY 4.0)'),
      },
    });

    // 1st 429 -> 60s cooldown
    await service.getWeather(BADLAPUR, { forceRefresh: true });
    assert.equal(weatherApiCalls, 1);

    nowMs += 30_000; // within 60s cooldown -> skipped
    await service.getWeather(BADLAPUR, { forceRefresh: true });
    assert.equal(weatherApiCalls, 1);

    // After 60s -> probed again, still 429 -> backs off to 120s
    nowMs += 31_000;
    await service.getWeather(BADLAPUR, { forceRefresh: true });
    assert.equal(weatherApiCalls, 2);

    nowMs += 90_000; // within 120s backoff -> still skipped
    await service.getWeather(BADLAPUR, { forceRefresh: true });
    assert.equal(weatherApiCalls, 2);

    // After 120s total from 2nd failure -> recovers when upstream returns 200
    nowMs += 35_000;
    return429 = false;
    const recovered = await service.getWeather(BADLAPUR, { forceRefresh: true });
    assert.equal(weatherApiCalls, 3);
    assert.equal(recovered.provider, 'WeatherAPI.com');
    assert.equal(recovered.providerStatus.providers.weatherApi.degraded, false);
  });

  it('supports Open-Meteo primary failing over to WeatherAPI and IMD failing over to WeatherAPI', async () => {
    // 1. WEATHER_PRIMARY_PROVIDER=openmeteo -> Open-Meteo tried first -> fails -> falls back to WeatherAPI
    process.env.WEATHER_PRIMARY_PROVIDER = 'openmeteo';
    const order1: string[] = [];
    const omFirstService = new WeatherService({
      cache: new EnvironmentalCacheService(),
      imd: { name: 'IMD', isConfigured: () => false, fetchWeather: async () => { throw new Error('unused'); } },
      openMeteo: {
        name: 'Open-Meteo',
        isConfigured: () => true,
        fetchWeather: async () => {
          order1.push('Open-Meteo');
          throw new WeatherProviderError({
            provider: 'Open-Meteo',
            category: 'rate_limited',
            statusCode: 429,
            message: 'Open-Meteo HTTP 429 (rate limited)',
            retryable: true,
          });
        },
      },
      weatherApi: {
        name: 'WeatherAPI.com',
        isConfigured: () => true,
        fetchWeather: async () => {
          order1.push('WeatherAPI.com');
          return makeSampleWeather('WeatherAPI.com', 'Powered by WeatherAPI.com');
        },
      },
    });

    assert.equal(omFirstService.getProviderStatus().primaryProvider, 'Open-Meteo');
    const omFallbackRes = await omFirstService.getWeather(BADLAPUR);
    assert.deepEqual(order1, ['Open-Meteo', 'WeatherAPI.com']);
    assert.equal(omFallbackRes.provider, 'WeatherAPI.com');

    // 2. IMD configured -> fails -> falls back to WeatherAPI (ahead of Open-Meteo in auto mode)
    process.env.WEATHER_PRIMARY_PROVIDER = 'auto';
    const order2: string[] = [];
    const imdFallbackService = new WeatherService({
      cache: new EnvironmentalCacheService(),
      imd: {
        name: 'IMD (India Meteorological Department)',
        isConfigured: () => true,
        fetchWeather: async () => {
          order2.push('IMD');
          throw new Error('IMD API HTTP 503');
        },
      },
      weatherApi: {
        name: 'WeatherAPI.com',
        isConfigured: () => true,
        fetchWeather: async () => {
          order2.push('WeatherAPI.com');
          return makeSampleWeather('WeatherAPI.com', 'Powered by WeatherAPI.com');
        },
      },
      openMeteo: {
        name: 'Open-Meteo',
        isConfigured: () => true,
        fetchWeather: async () => {
          order2.push('Open-Meteo');
          return makeSampleWeather('Open-Meteo', 'Weather data by Open-Meteo.com (CC BY 4.0)');
        },
      },
    });

    assert.equal(
      imdFallbackService.getProviderStatus().primaryProvider,
      'IMD (India Meteorological Department)',
    );
    const imdFallbackRes = await imdFallbackService.getWeather(BADLAPUR);
    assert.deepEqual(order2, ['IMD', 'WeatherAPI.com']);
    assert.equal(imdFallbackRes.provider, 'WeatherAPI.com');
  });

  it('integrates WeatherAPI thunderstorm codes (1273 moderate, 1276 severe) with EnvironmentalAlertService', async () => {
    const alertService = new EnvironmentalAlertService();
    const dummyAq: AirQualityDataResult = {
      location: BADLAPUR,
      provider: 'Open-Meteo Air Quality (CAMS Modeled)',
      attribution: 'Open-Meteo',
      methodology: 'CPCB_INDIA_NAQI',
      dataType: 'modeled',
      dataQualityStatus: 'valid',
      isOfficialAqi: false,
      isStale: false,
      isMockFallback: false,
      observationTimestamp: new Date().toISOString(),
      retrievalTimestamp: new Date().toISOString(),
      overallAqi: 80,
      aqiCategory: 'Satisfactory',
      aqiColorHex: '#84CC16',
      dominantPollutant: 'pm25',
      healthAdvisory: 'Minimal impact.',
      reliabilityNote: 'Modeled estimate.',
      station: null,
      pollutants: {} as AirQualityDataResult['pollutants'],
      hourlyTrend: [],
    };

    const payload1273 = makeWeatherApiPayload({
      current: {
        ...makeWeatherApiPayload().current,
        condition: { text: 'Patchy light rain with thunder', code: 1273 },
      },
    });
    const payload1276 = makeWeatherApiPayload({
      current: {
        ...makeWeatherApiPayload().current,
        condition: { text: 'Moderate or heavy rain with thunder', code: 1276 },
      },
    });

    let activePayload = payload1273;
    globalThis.fetch = (async () =>
      new Response(JSON.stringify(activePayload), { status: 200 })) as typeof fetch;

    const provider = new WeatherApiWeatherProvider({ apiKey: 'dummy_thunder_key' });
    const weather1273 = await provider.fetchWeather(BADLAPUR);
    const alerts1273 = alertService.evaluateConditionAlerts({
      location: BADLAPUR,
      weather: weather1273,
      airQuality: dummyAq,
    });
    const thunder1273 = alerts1273.find((a) => a.category === 'thunderstorm');
    assert.ok(thunder1273);
    assert.equal(thunder1273.severity, 'moderate');

    activePayload = payload1276;
    const weather1276 = await provider.fetchWeather(BADLAPUR);
    const alerts1276 = alertService.evaluateConditionAlerts({
      location: BADLAPUR,
      weather: weather1276,
      airQuality: dummyAq,
    });
    const thunder1276 = alerts1276.find((a) => a.category === 'thunderstorm');
    assert.ok(thunder1276);
    assert.equal(thunder1276.severity, 'severe');
  });

  it('rejects insecure external HTTP WEATHERAPI_BASE_URL while permitting localhost HTTP only for local testing', async () => {
    process.env.MONGO_URI = 'mongodb+srv://user:pass@cluster.example.net/serpentis';
    process.env.JWT_SECRET = 'prod_valid_jwt_secret_minimum_32_bytes_long';
    process.env.CORS_ORIGIN = 'https://app.serpentis.in';
    process.env.NODE_ENV = 'production';
    process.env.WEATHERAPI_BASE_URL = 'http://api.weatherapi.com/v1';

    const prodInsecure = validateServerEnvironment();
    assert.equal(prodInsecure.valid, false);
    assert.ok(prodInsecure.errors.some((e) => e.includes('https://')));

    process.env.NODE_ENV = 'development';
    process.env.WEATHERAPI_BASE_URL = 'http://localhost:8080/v1';
    const devLocalhost = validateServerEnvironment();
    assert.equal(devLocalhost.valid, true);
    assert.equal(
      devLocalhost.warnings.some((w) => w.includes('WEATHERAPI_BASE_URL')),
      false,
    );

    let fetchCalled = false;
    globalThis.fetch = (async () => {
      fetchCalled = true;
      return new Response(JSON.stringify(makeWeatherApiPayload()), { status: 200 });
    }) as typeof fetch;

    const insecureProvider = new WeatherApiWeatherProvider({
      apiKey: 'dummy_key_must_not_leak_over_http',
      baseUrl: 'http://api.weatherapi.com/v1',
    });
    await assert.rejects(
      () => insecureProvider.fetchWeather(BADLAPUR),
      (err: unknown) =>
        err instanceof WeatherProviderError &&
        err.category === 'invalid_response' &&
        !err.retryable,
    );
    assert.equal(fetchCalled, false);

    // Local loopback HTTP works when NODE_ENV !== production
    const localProvider = new WeatherApiWeatherProvider({
      apiKey: 'dummy_local_key',
      baseUrl: 'http://127.0.0.1:8080/v1',
    });
    const localRes = await localProvider.fetchWeather(BADLAPUR);
    assert.equal(fetchCalled, true);
    assert.equal(localRes.provider, 'WeatherAPI.com');
  });

  it('keeps WeatherService tests deterministic when isolated and restores WEATHERAPI_KEY afterwards', async () => {
    process.env.WEATHERAPI_KEY = 'temporary_isolated_test_key';
    process.env.WEATHER_PRIMARY_PROVIDER = 'openmeteo';

    const requestedHosts: string[] = [];
    globalThis.fetch = (async (input: string | URL) => {
      const host = new URL(String(input)).hostname;
      requestedHosts.push(host);
      if (host === 'api.open-meteo.com') {
        return new Response(
          JSON.stringify({
            current: { temperature_2m: 30, relative_humidity_2m: 50, wind_speed_10m: 8, weather_code: 0 },
            hourly: { time: [] },
            daily: { time: [] },
          }),
          { status: 200 },
        );
      }
      throw new Error(`Unexpected host called: ${host}`);
    }) as typeof fetch;

    const svc = new WeatherService({
      cache: new EnvironmentalCacheService(),
      imd: { name: 'IMD', isConfigured: () => false, fetchWeather: async () => { throw new Error('unused'); } },
    });

    const res = await svc.getWeather(BADLAPUR);
    assert.equal(res.provider, 'Open-Meteo');
    assert.deepEqual(requestedHosts, ['api.open-meteo.com']);
    assert.equal(requestedHosts.includes('api.weatherapi.com'), false);
  });

  it('confirms afterEach restored WEATHERAPI_KEY and WEATHER_PRIMARY_PROVIDER from previous test', () => {
    assert.equal(process.env.WEATHERAPI_KEY, originalKey);
    assert.equal(process.env.WEATHER_PRIMARY_PROVIDER, originalPrimary);
  });
});
