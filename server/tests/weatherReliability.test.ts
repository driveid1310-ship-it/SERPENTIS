import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import mongoose from 'mongoose';
import app from '../src/app.js';
import {
  errorMiddleware,
  sanitizeErrorMessage,
} from '../src/middleware/errorMiddleware.js';
import {
  OpenMeteoWeatherProvider,
  WeatherProviderError,
} from '../src/services/data-providers/OpenMeteoWeatherProvider.js';
import {
  WeatherService,
  WeatherUnavailableError,
  weatherService,
} from '../src/services/weather/WeatherService.js';
import { EnvironmentalCacheService } from '../src/services/environmental/EnvironmentalCacheService.js';
import { environmentalCache } from '../src/services/environmental/EnvironmentalCacheService.js';
import { indiaLocationService } from '../src/services/location/IndiaLocationService.js';
import type {
  LocationContext,
  WeatherDataResult,
} from '../src/services/data-providers/types.js';
import Report from '../src/models/Report.js';
import PublicService from '../src/models/PublicService.js';
import Place from '../src/models/Place.js';
import MonitoringStation from '../src/models/MonitoringStation.js';
import EnvironmentalAlert from '../src/models/EnvironmentalAlert.js';
import WeatherObservation from '../src/models/WeatherObservation.js';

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

function makeOpenMeteoWeatherPayload(overrides?: Record<string, unknown>) {
  const nowIso = new Date().toISOString();
  const today = nowIso.slice(0, 10);
  const nextHourIso = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  return {
    latitude: 19.1668,
    longitude: 73.2355,
    current: {
      time: nowIso,
      temperature_2m: 31.4,
      relative_humidity_2m: 58,
      apparent_temperature: 33.8,
      precipitation: 0,
      weather_code: 1,
      cloud_cover: 15,
      pressure_msl: 1011,
      wind_speed_10m: 11.2,
      wind_direction_10m: 250,
      wind_gusts_10m: 16.5,
      uv_index: 6.4,
      visibility: 10000,
      shortwave_radiation: 540,
    },
    hourly: {
      time: [nextHourIso],
      temperature_2m: [32.0],
      relative_humidity_2m: [55],
      apparent_temperature: [34.2],
      precipitation_probability: [10],
      precipitation: [0],
      weather_code: [1],
      wind_speed_10m: [12.0],
      uv_index: [6.0],
    },
    daily: {
      time: [today],
      weather_code: [1],
      temperature_2m_max: [34.5],
      temperature_2m_min: [24.2],
      sunrise: [`${today}T06:15`],
      sunset: [`${today}T18:45`],
      uv_index_max: [7.5],
      precipitation_sum: [0.4],
      precipitation_probability_max: [15],
      wind_speed_10m_max: [18.0],
    },
    ...overrides,
  };
}

function makeOpenMeteoAqPayload() {
  const nowIso = new Date().toISOString();
  const nextHourIso = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  return {
    latitude: 19.1668,
    longitude: 73.2355,
    current: {
      time: nowIso,
      pm2_5: 36,
      pm10: 68,
      carbon_monoxide: 520,
      nitrogen_dioxide: 24,
      sulphur_dioxide: 9,
      ozone: 42,
    },
    hourly: {
      time: [nextHourIso],
      pm2_5: [34],
      pm10: [65],
      nitrogen_dioxide: [22],
      ozone: [40],
    },
  };
}

function makeSampleWeatherResult(
  overrides?: Partial<WeatherDataResult>,
): WeatherDataResult {
  const now = new Date().toISOString();
  return {
    location: BADLAPUR,
    provider: 'Open-Meteo',
    attribution: 'Weather data by Open-Meteo.com (CC BY 4.0)',
    dataType: 'modeled',
    dataQualityStatus: 'valid',
    isStale: false,
    isMockFallback: false,
    observationTimestamp: now,
    retrievalTimestamp: now,
    current: {
      temperatureC: 29.5,
      feelsLikeC: 31.2,
      condition: 'Partly Cloudy',
      weatherCode: 2,
      humidityPct: 60,
      windSpeedKmh: 9.8,
      windDirectionDeg: 240,
      windGustsKmh: 14.0,
      pressureHpa: 1012,
      visibilityMeters: 10000,
      cloudCoverPct: 30,
      precipitationMm: 0,
      uvIndex: 5.1,
      heatIndexC: 31.4,
      dewPointC: 20.9,
      windChillC: null,
      sunrise: null,
      sunset: null,
      daylightDurationHours: 11.5,
      solarRadiationWm2: 490,
      soilMoistureM3M3: null,
    },
    hourly24h: [],
    daily7d: [],
    ...overrides,
  };
}

function startServer(
  targetApp: express.Express = app,
): Promise<{ server: http.Server; baseUrl: string }> {
  return new Promise((resolve) => {
    const server = targetApp.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

function makeChainableFindStub<T>(result: T) {
  const chain: any = {
    sort: () => chain,
    limit: () => chain,
    select: () => chain,
    maxTimeMS: () => chain,
    lean: async () => result,
    exec: async () => result,
    then: (resolve: (val: T) => unknown, reject?: (err: unknown) => unknown) =>
      Promise.resolve(result).then(resolve, reject),
  };
  return chain;
}

describe('SERPENTIS Weather Reliability & Production Error Logging', () => {
  const originalFetch = globalThis.fetch;
  const originalEnvAllowMock = process.env.ENVIRONMENTAL_ALLOW_MOCK_FALLBACK;
  const originalOpenMeteoUrl = process.env.OPEN_METEO_BASE_URL;
  const originalWeatherApiKey = process.env.WEATHERAPI_KEY;
  const originalWeatherApiUrl = process.env.WEATHERAPI_BASE_URL;
  const originalWeatherPrimaryProvider = process.env.WEATHER_PRIMARY_PROVIDER;
  const originalNodeEnv = process.env.NODE_ENV;
  const originalEnsureSeeded = indiaLocationService.ensureSeeded;
  const originalConsoleError = console.error;
  const originalConsoleWarn = console.warn;

  const originalReportCount = Report.countDocuments;
  const originalReportFind = Report.find;
  const originalReportAgg = Report.aggregate;
  const originalSvcCount = PublicService.countDocuments;
  const originalSvcFind = PublicService.find;
  const originalPlaceFind = Place.find;
  const originalStationFind = MonitoringStation.find;
  const originalAlertUpdateMany = EnvironmentalAlert.updateMany;
  const originalAlertFind = EnvironmentalAlert.find;
  const originalWeatherObsFindOne = WeatherObservation.findOne;
  const originalReadyStateDescriptor = Object.getOwnPropertyDescriptor(
    mongoose.connection,
    'readyState',
  );

  afterEach(() => {
    globalThis.fetch = originalFetch;
    console.error = originalConsoleError;
    console.warn = originalConsoleWarn;

    if (originalEnvAllowMock === undefined) {
      delete process.env.ENVIRONMENTAL_ALLOW_MOCK_FALLBACK;
    } else {
      process.env.ENVIRONMENTAL_ALLOW_MOCK_FALLBACK = originalEnvAllowMock;
    }

    if (originalOpenMeteoUrl === undefined) {
      delete process.env.OPEN_METEO_BASE_URL;
    } else {
      process.env.OPEN_METEO_BASE_URL = originalOpenMeteoUrl;
    }

    if (originalWeatherApiKey === undefined) {
      delete process.env.WEATHERAPI_KEY;
    } else {
      process.env.WEATHERAPI_KEY = originalWeatherApiKey;
    }

    if (originalWeatherApiUrl === undefined) {
      delete process.env.WEATHERAPI_BASE_URL;
    } else {
      process.env.WEATHERAPI_BASE_URL = originalWeatherApiUrl;
    }

    if (originalWeatherPrimaryProvider === undefined) {
      delete process.env.WEATHER_PRIMARY_PROVIDER;
    } else {
      process.env.WEATHER_PRIMARY_PROVIDER = originalWeatherPrimaryProvider;
    }

    if (originalNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = originalNodeEnv;
    }

    indiaLocationService.ensureSeeded = originalEnsureSeeded;
    Report.countDocuments = originalReportCount;
    Report.find = originalReportFind;
    Report.aggregate = originalReportAgg;
    PublicService.countDocuments = originalSvcCount;
    PublicService.find = originalSvcFind;
    Place.find = originalPlaceFind;
    MonitoringStation.find = originalStationFind;
    EnvironmentalAlert.updateMany = originalAlertUpdateMany;
    EnvironmentalAlert.find = originalAlertFind;
    WeatherObservation.findOne = originalWeatherObsFindOne;

    if (originalReadyStateDescriptor) {
      Object.defineProperty(
        mongoose.connection,
        'readyState',
        originalReadyStateDescriptor,
      );
    } else {
      delete (mongoose.connection as any).readyState;
    }

    weatherService.clearCachesForTests();
    environmentalCache.invalidate();
  });

  function stubOfflineModels(): void {
    indiaLocationService.ensureSeeded = async () => {};
    (Report as any).countDocuments = async () => 0;
    (Report as any).find = () => makeChainableFindStub([]);
    (Report as any).aggregate = async () => [];
    (PublicService as any).countDocuments = async () => 0;
    (PublicService as any).find = () => makeChainableFindStub([]);
    (Place as any).find = () => makeChainableFindStub([]);
    (MonitoringStation as any).find = () => makeChainableFindStub([]);
    (EnvironmentalAlert as any).updateMany = async () => ({ modifiedCount: 0 });
    (EnvironmentalAlert as any).find = () => makeChainableFindStub([]);
  }

  it('parses a valid Open-Meteo response and normalizes OPEN_METEO_BASE_URL', async () => {
    let requestedUrl = '';
    process.env.OPEN_METEO_BASE_URL = ' https://api.open-meteo.com/v1/forecast/ ';

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      requestedUrl = String(input);
      return new Response(JSON.stringify(makeOpenMeteoWeatherPayload()), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const provider = new OpenMeteoWeatherProvider({ retryDelayMs: 0 });
    const result = await provider.fetchWeather(BADLAPUR);

    assert.ok(
      requestedUrl.startsWith('https://api.open-meteo.com/v1/forecast?'),
      `Expected normalized URL, got ${requestedUrl}`,
    );
    assert.equal(result.provider, 'Open-Meteo');
    assert.equal(result.isMockFallback, false);
    assert.equal(result.dataQualityStatus, 'valid');
    assert.equal(result.current.temperatureC, 31.4);
    assert.equal(result.hourly24h.length, 1);
    assert.equal(result.daily7d.length, 1);
  });

  it('classifies upstream timeout, retries retryable errors, and throws WeatherProviderError', async () => {
    let attempts = 0;
    globalThis.fetch = (async () => {
      attempts += 1;
      const err = new Error('The operation timed out');
      err.name = 'TimeoutError';
      throw err;
    }) as typeof fetch;

    const provider = new OpenMeteoWeatherProvider({
      retryDelayMs: 0,
      maxAttempts: 2,
    });

    await assert.rejects(
      () => provider.fetchWeather(BADLAPUR),
      (err: unknown) => {
        assert.ok(err instanceof WeatherProviderError);
        assert.equal(err.category, 'timeout');
        assert.equal(err.retryable, true);
        return true;
      },
    );
    assert.equal(attempts, 2);
  });

  it('classifies upstream HTTP 429 as rate_limited (retryable) and HTTP 400 as non-retryable', async () => {
    let attempts429 = 0;
    globalThis.fetch = (async () => {
      attempts429 += 1;
      return new Response('Too Many Requests', { status: 429 });
    }) as typeof fetch;

    const provider = new OpenMeteoWeatherProvider({
      retryDelayMs: 0,
      maxAttempts: 2,
    });

    await assert.rejects(
      () => provider.fetchWeather(BADLAPUR),
      (err: unknown) => {
        assert.ok(err instanceof WeatherProviderError);
        assert.equal(err.category, 'rate_limited');
        assert.equal(err.statusCode, 429);
        assert.equal(err.retryable, true);
        return true;
      },
    );
    assert.equal(attempts429, 2);

    let attempts400 = 0;
    globalThis.fetch = (async () => {
      attempts400 += 1;
      return new Response('Bad Request', { status: 400 });
    }) as typeof fetch;

    await assert.rejects(
      () => provider.fetchWeather(BADLAPUR),
      (err: unknown) => {
        assert.ok(err instanceof WeatherProviderError);
        assert.equal(err.category, 'upstream_http');
        assert.equal(err.statusCode, 400);
        assert.equal(err.retryable, false);
        return true;
      },
    );
    assert.equal(attempts400, 1);
  });

  it('rejects invalid upstream responses (malformed HTML/JSON, error:true, or missing current metrics)', async () => {
    const provider = new OpenMeteoWeatherProvider({
      retryDelayMs: 0,
      maxAttempts: 2,
    });

    // 1. HTML / non-JSON body with HTTP 200
    globalThis.fetch = (async () =>
      new Response('<html>Challenge</html>', { status: 200 })) as typeof fetch;
    await assert.rejects(
      () => provider.fetchWeather(BADLAPUR),
      (err: unknown) =>
        err instanceof WeatherProviderError && err.category === 'invalid_response',
    );

    // 2. Open-Meteo error: true payload
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({ error: true, reason: 'Invalid coordinate' }),
        { status: 200 },
      )) as typeof fetch;
    await assert.rejects(
      () => provider.fetchWeather(BADLAPUR),
      (err: unknown) =>
        err instanceof WeatherProviderError &&
        err.category === 'invalid_response' &&
        err.message.includes('Invalid coordinate'),
    );

    // 3. Missing current temperature_2m (must not silently emit 0°C)
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ current: {} }), { status: 200 })) as typeof fetch;
    await assert.rejects(
      () => provider.fetchWeather(BADLAPUR),
      (err: unknown) =>
        err instanceof WeatherProviderError && err.category === 'invalid_response',
    );
  });

  it('falls back to valid/stale in-memory cache and persisted DB observation when upstream fails', async () => {
    console.warn = () => {};
    delete process.env.ENVIRONMENTAL_ALLOW_MOCK_FALLBACK;

    let shouldFail = false;
    const cache = new EnvironmentalCacheService();
    const service = new WeatherService({
      cache,
      staleMaxAgeMs: 60_000,
      imd: {
        name: 'IMD',
        isConfigured: () => false,
        fetchWeather: async () => {
          throw new Error('unused');
        },
      },
      openMeteo: {
        name: 'Open-Meteo',
        isConfigured: () => true,
        fetchWeather: async () => {
          if (shouldFail) {
            throw new WeatherProviderError({
              provider: 'Open-Meteo',
              category: 'rate_limited',
              statusCode: 429,
              message: 'Open-Meteo HTTP 429',
              retryable: true,
            });
          }
          return makeSampleWeatherResult();
        },
      },
    });

    // Warm cache with genuine live data
    const live = await service.getWeather(BADLAPUR);
    assert.equal(live.isStale, false);
    assert.equal(live.isMockFallback, false);
    assert.equal(live.current.temperatureC, 29.5);

    // 1. Force refresh while upstream fails -> preserves valid cache as stale fallback
    shouldFail = true;
    const fromFreshCache = await service.getWeather(BADLAPUR, {
      forceRefresh: true,
    });
    assert.equal(fromFreshCache.cacheHit, true);
    assert.equal(fromFreshCache.isStale, true);
    assert.equal(fromFreshCache.dataQualityStatus, 'stale');
    assert.equal(fromFreshCache.isMockFallback, false);
    assert.equal(fromFreshCache.current.temperatureC, 29.5);

    // 2. TTL expires in primary cache -> staleStore still serves genuine cached weather
    cache.invalidate('weather:');
    const fromStaleStore = await service.getWeather(BADLAPUR);
    assert.equal(fromStaleStore.cacheHit, true);
    assert.equal(fromStaleStore.isStale, true);
    assert.equal(fromStaleStore.isMockFallback, false);
    assert.equal(fromStaleStore.current.temperatureC, 29.5);

    // 3. In-memory caches cleared -> recent persisted WeatherObservation serves genuine snapshot
    service.clearCachesForTests();
    Object.defineProperty(mongoose.connection, 'readyState', {
      configurable: true,
      value: 1,
    });
    (WeatherObservation as any).findOne = () =>
      makeChainableFindStub({
        payload: makeSampleWeatherResult({
          current: {
            ...makeSampleWeatherResult().current,
            temperatureC: 28.1,
          },
        }),
      });

    const fromDb = await service.getWeather(BADLAPUR);
    assert.equal(fromDb.cacheHit, true);
    assert.equal(fromDb.isStale, true);
    assert.equal(fromDb.isMockFallback, false);
    assert.equal(fromDb.current.temperatureC, 28.1);
  });

  it('handles no-cache failure: throws WeatherUnavailableError when mock disabled and marks mock when explicitly enabled', async () => {
    console.warn = () => {};
    const service = new WeatherService({
      cache: new EnvironmentalCacheService(),
      imd: {
        name: 'IMD',
        isConfigured: () => false,
        fetchWeather: async () => {
          throw new Error('unused');
        },
      },
      openMeteo: {
        name: 'Open-Meteo',
        isConfigured: () => true,
        fetchWeather: async () => {
          throw new WeatherProviderError({
            provider: 'Open-Meteo',
            category: 'upstream_http',
            statusCode: 503,
            message: 'Open-Meteo HTTP 503',
            retryable: true,
          });
        },
      },
    });

    // 1. Mock disabled explicitly
    process.env.ENVIRONMENTAL_ALLOW_MOCK_FALLBACK = 'false';
    await assert.rejects(
      () => service.getWeather(BADLAPUR),
      (err: unknown) => {
        assert.ok(err instanceof WeatherUnavailableError);
        assert.equal(err.statusCode, 503);
        assert.equal(err.code, 'WEATHER_UNAVAILABLE');
        return true;
      },
    );

    // 2. Mock unset (must NOT fabricate weather silently)
    delete process.env.ENVIRONMENTAL_ALLOW_MOCK_FALLBACK;
    await assert.rejects(
      () => service.getWeather(BADLAPUR),
      (err: unknown) => err instanceof WeatherUnavailableError,
    );

    // 3. Mock fallback explicitly enabled
    process.env.ENVIRONMENTAL_ALLOW_MOCK_FALLBACK = 'true';
    const mockRes = await service.getWeather(BADLAPUR);
    assert.equal(mockRes.isMockFallback, true);
    assert.equal(mockRes.isStale, true);
    assert.equal(mockRes.dataQualityStatus, 'insufficient');
    assert.equal(mockRes.provider, 'SERPENTIS Demo Fallback (Offline)');

    // Ensure synthetic mock is NOT stored as genuine stale cache when mock is later disabled
    process.env.ENVIRONMENTAL_ALLOW_MOCK_FALLBACK = 'false';
    await assert.rejects(
      () => service.getWeather(BADLAPUR),
      (err: unknown) => err instanceof WeatherUnavailableError,
    );
  });

  it('keeps all 6 dependent endpoints + assistant/ask operational (200) and /weather clean (503) when weather is unavailable', async () => {
    console.warn = () => {};
    process.env.ENVIRONMENTAL_ALLOW_MOCK_FALLBACK = 'false';
    delete process.env.WEATHERAPI_KEY;
    delete process.env.WEATHERAPI_BASE_URL;
    process.env.WEATHER_PRIMARY_PROVIDER = 'openmeteo';
    stubOfflineModels();
    weatherService.clearCachesForTests();
    environmentalCache.invalidate();

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith('http://127.0.0.1:')) {
        return originalFetch(input, init);
      }
      const hostname = new URL(url).hostname;
      if (hostname === 'air-quality-api.open-meteo.com') {
        return new Response(JSON.stringify(makeOpenMeteoAqPayload()), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (hostname === 'api.open-meteo.com') {
        return new Response('Rate Limited', { status: 429 });
      }
      throw new Error(`Unexpected external fetch in test: ${url}`);
    }) as typeof fetch;

    const { server, baseUrl } = await startServer(app);
    try {
      // 1. /weather returns 503 unavailable (not 500, no fake weather)
      const weatherRes = await originalFetch(
        `${baseUrl}/api/environment/weather?city=Badlapur`,
      );
      assert.equal(weatherRes.status, 503);
      const weatherJson = (await weatherRes.json()) as any;
      assert.equal(weatherJson.success, false);
      assert.equal(weatherJson.code, 'WEATHER_UNAVAILABLE');
      assert.equal(weatherJson.data.available, false);
      assert.equal(weatherJson.data.status, 'unavailable');

      // 2. /overview returns 200 with real AQI + unavailable weather sentinel
      const overviewRes = await originalFetch(
        `${baseUrl}/api/environment/overview?city=Badlapur`,
      );
      assert.equal(overviewRes.status, 200);
      const overviewJson = (await overviewRes.json()) as any;
      assert.equal(overviewJson.success, true);
      assert.equal(overviewJson.data.weatherAvailable, false);
      assert.equal(overviewJson.data.weatherStatus.status, 'unavailable');
      assert.equal(overviewJson.data.weather.available, false);
      assert.equal(overviewJson.data.weather.isMockFallback, false);
      assert.equal(overviewJson.data.weather.current.temperatureC, null);
      assert.equal(overviewJson.data.weather.display.temperature, '—');
      assert.ok(overviewJson.data.airQuality.overallAqi !== null);

      // 3. /alerts returns 200 cleanly
      const alertsRes = await originalFetch(
        `${baseUrl}/api/environment/alerts?city=Badlapur`,
      );
      assert.equal(alertsRes.status, 200);
      const alertsJson = (await alertsRes.json()) as any;
      assert.equal(alertsJson.success, true);
      assert.equal(alertsJson.data.weatherAvailable, false);
      assert.ok(Array.isArray(alertsJson.data.activeAlerts));

      // 4. /assistant/summary returns 200 cleanly
      const summaryRes = await originalFetch(
        `${baseUrl}/api/environment/assistant/summary?city=Badlapur`,
      );
      assert.equal(summaryRes.status, 200);
      const summaryJson = (await summaryRes.json()) as any;
      assert.equal(summaryJson.success, true);
      assert.equal(summaryJson.data.weatherAvailable, false);
      assert.match(summaryJson.data.dailySummary, /unavailable/i);

      // 5. /scores returns 200 cleanly using AQI component
      const scoresRes = await originalFetch(
        `${baseUrl}/api/environment/scores?city=Badlapur`,
      );
      assert.equal(scoresRes.status, 200);
      const scoresJson = (await scoresRes.json()) as any;
      assert.equal(scoresJson.success, true);
      assert.equal(scoresJson.data.weatherAvailable, false);
      assert.ok(scoresJson.data.environmentalHealth.score !== null);

      // 6. /smart-city returns 200 with Unavailable solarPotential
      const smartCityRes = await originalFetch(
        `${baseUrl}/api/environment/smart-city?city=Badlapur`,
      );
      assert.equal(smartCityRes.status, 200);
      const smartCityJson = (await smartCityRes.json()) as any;
      assert.equal(smartCityJson.success, true);
      assert.equal(smartCityJson.data.weatherAvailable, false);
      assert.equal(smartCityJson.data.solarPotential.currentRating, 'Unavailable');
      assert.equal(smartCityJson.data.solarPotential.currentSolarRadiationWm2, null);

      // 7. /map-layers returns 200 with weatherPin: null and airQualityGrid intact
      const mapRes = await originalFetch(
        `${baseUrl}/api/environment/map-layers?city=Badlapur`,
      );
      assert.equal(mapRes.status, 200);
      const mapJson = (await mapRes.json()) as any;
      assert.equal(mapJson.success, true);
      assert.equal(mapJson.data.weatherAvailable, false);
      assert.equal(mapJson.data.weatherPin, null);
      assert.ok(mapJson.data.airQualityGrid.overallAqi !== null);

      // 8. POST /assistant/ask returns 200 cleanly
      const askRes = await originalFetch(
        `${baseUrl}/api/environment/assistant/ask`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            city: 'Badlapur',
            question: 'Will it rain today and is the air quality safe?',
          }),
        },
      );
      assert.equal(askRes.status, 200);
      const askJson = (await askRes.json()) as any;
      assert.equal(askJson.success, true);
      assert.equal(askJson.data.weatherAvailable, false);
      assert.match(askJson.data.answer, /weather.*unavailable/i);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('never swallows unexpected programming errors in getWeatherOptional and logs sanitized production errors', async () => {
    const buggyService = new WeatherService({
      cache: new EnvironmentalCacheService(),
      imd: {
        name: 'IMD',
        isConfigured: () => false,
        fetchWeather: async () => {
          throw new Error('unused');
        },
      },
      openMeteo: {
        name: 'Open-Meteo',
        isConfigured: () => true,
        fetchWeather: async () => makeSampleWeatherResult(),
      },
    });
    // Force an unexpected programming error outside WeatherUnavailableError
    (buggyService as any).getWeather = async () => {
      throw new TypeError('Unexpected internal programming failure');
    };
    await assert.rejects(
      () => buggyService.getWeatherOptional(BADLAPUR),
      (err: unknown) => err instanceof TypeError,
    );

    // Production errorMiddleware logging + secret redaction check
    process.env.NODE_ENV = 'production';
    const loggedLines: string[] = [];
    console.error = (...args: unknown[]) => {
      loggedLines.push(args.map((a) => String(a)).join(' '));
    };

    const fakeApiKey = 'AIza' + 'DummyTestKey1234567890123';
    const fakeJwt = ['eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9', 'eyJ1c2VySWQiOiIxIn0', 'sig123456'].join('.');
    const fakeMongoUri = 'mongodb+srv://' + 'testuser:superpass@cluster.example.net/db';

    const testApp = express();
    testApp.get('/api/test-boom', (_req, _res, next) => {
      next(
        new Error(
          `Failed fetching https://api.example.com?api_key=${fakeApiKey} with Bearer ${fakeJwt} and ${fakeMongoUri}`,
        ),
      );
    });
    testApp.use(errorMiddleware);

    const { server, baseUrl } = await startServer(testApp);
    try {
      const res = await originalFetch(
        `${baseUrl}/api/test-boom?token=topsecret123`,
      );
      assert.equal(res.status, 500);
      const body = (await res.json()) as any;
      assert.equal(body.success, false);
      assert.equal(body.message, 'An unexpected server error occurred.');

      assert.equal(loggedLines.length, 1);
      const logLine = loggedLines[0]!;
      assert.match(logLine, /"method":"GET"/);
      assert.match(logLine, /"route":"\/api\/test-boom"/);
      assert.match(logLine, /"status":500/);
      assert.match(logLine, /"category":"Error"/);
      assert.match(logLine, /"timestamp":"/);
      assert.equal(logLine.includes(fakeApiKey), false);
      assert.equal(logLine.includes('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9'), false);
      assert.equal(logLine.includes('superpass'), false);
      assert.equal(logLine.includes('topsecret123'), false);

      const sanitized = sanitizeErrorMessage('password=mySecret99 token=abc123');
      assert.equal(sanitized.includes('mySecret99'), false);
      assert.equal(sanitized.includes('abc123'), false);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
