import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import http from 'node:http';
import { afterEach, describe, it } from 'node:test';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { validateServerEnvironment } from '../src/config/envValidation.js';
import DeviceToken from '../src/models/DeviceToken.js';
import { setAuthUserLookupForTests } from '../src/middleware/authMiddleware.js';
import { AirQualityService, AirQualityUnavailableError, isAqiMockFallbackEnabled } from '../src/services/air-quality/AirQualityService.js';
import { parseImdWeatherResponse } from '../src/services/data-providers/ImdWeatherProvider.js';
import { WeatherProviderError } from '../src/services/data-providers/OpenMeteoWeatherProvider.js';
import type { AirQualityDataResult, AirQualityProvider, LocationContext } from '../src/services/data-providers/types.js';
import { EnvironmentalCacheService } from '../src/services/environmental/EnvironmentalCacheService.js';
import { FcmPushService, resolveFirebaseServiceAccountCredentials } from '../src/services/push/FcmPushService.js';
import { calculateCpcbNaqi } from '../src/services/air-quality/CpcbAqiCalculator.js';

const PILOT_LOC: LocationContext = {
  slug: 'badlapur-maharashtra',
  name: 'Badlapur',
  city: 'Badlapur',
  district: 'Thane',
  state: 'Maharashtra',
  latitude: 19.1668,
  longitude: 73.2355,
};

const ENV_KEYS = [
  'ENVIRONMENTAL_ALLOW_MOCK_FALLBACK',
  'FIREBASE_PROJECT_ID',
  'FIREBASE_CLIENT_EMAIL',
  'FIREBASE_PRIVATE_KEY',
  'FIREBASE_SERVICE_ACCOUNT_JSON',
  'DATA_GOV_IN_API_KEY',
  'OPENAQ_API_KEY',
  'NODE_ENV',
  'MONGO_URI',
  'JWT_SECRET',
  'CORS_ORIGIN',
] as const;

const savedEnv: Record<string, string | undefined> = Object.fromEntries(
  ENV_KEYS.map((k) => [k, process.env[k]]),
);

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
});

function buildSampleAqiResult(providerName: string, isOfficial: boolean): AirQualityDataResult {
  const calc = calculateCpcbNaqi({
    values: { pm25: 38, pm10: 74, no2: 24, so2: 9, o3: 40 },
    isOfficialStationMeasurement: isOfficial,
  });
  const nowIso = new Date().toISOString();
  return {
    location: PILOT_LOC,
    provider: providerName,
    attribution: `${providerName} attribution`,
    methodology: 'CPCB_INDIA_NAQI',
    dataType: isOfficial ? 'observed' : 'modeled',
    dataQualityStatus: 'valid',
    isOfficialAqi: calc.isOfficialAqi,
    isStale: false,
    isMockFallback: false,
    observationTimestamp: nowIso,
    retrievalTimestamp: nowIso,
    overallAqi: calc.overallAqi,
    aqiCategory: calc.aqiCategory,
    aqiColorHex: calc.aqiColorHex,
    dominantPollutant: calc.dominantPollutant,
    healthAdvisory: calc.healthAdvisory,
    reliabilityNote: 'Test AQI snapshot',
    station: null,
    pollutants: calc.pollutants,
    hourlyTrend: [],
  };
}

describe('Phase 4 — External Integrations, IMD Parsing, AQI Failover & FCM HTTP v1', () => {
  it('parses valid IMD nested payloads without inventing missing optional measurements', () => {
    const now = new Date('2026-12-26T10:00:00.000Z');
    const result = parseImdWeatherResponse(
      {
        data: [
          {
            Curr_Temp: '31.4',
            Relative_Humidity_at_0830: '64',
            Wind_Speed_Mps: '4.5',
            Weather_Phenomenon: 'Partly Cloudy',
            Obs_Time: '2026-12-26T09:30:00.000Z',
          },
        ],
      },
      PILOT_LOC,
      now,
    );

    assert.equal(result.dataType, 'observed');
    assert.equal(result.isMockFallback, false);
    assert.equal(result.current.temperatureC, 31.4);
    assert.equal(result.current.humidityPct, 64);
    assert.equal(result.current.windSpeedKmh, 16.2);
    assert.equal(result.current.condition, 'Partly Cloudy');
    assert.equal(result.current.windDirectionDeg, null);
    assert.equal(result.current.precipitationMm, null);
    assert.equal(result.current.weatherCode, null);
  });

  it('rejects IMD payloads missing temperature or humidity instead of fabricating defaults', () => {
    assert.throws(
      () =>
        parseImdWeatherResponse(
          {
            Curr_Temp: 'NA',
            Relative_Humidity: '65',
          },
          PILOT_LOC,
        ),
      (err: unknown) =>
        err instanceof WeatherProviderError && err.category === 'invalid_response',
    );

    assert.throws(
      () => parseImdWeatherResponse({ data: [] }, PILOT_LOC),
      (err: unknown) =>
        err instanceof WeatherProviderError && err.category === 'invalid_response',
    );
  });

  it('disables AQI mock fallback by default and tracks provider cooldowns & recovery cleanly', async () => {
    delete process.env.ENVIRONMENTAL_ALLOW_MOCK_FALLBACK;
    assert.equal(isAqiMockFallbackEnabled(), false);

    let nowMs = 1_700_000_000_000;
    let cpcbCalls = 0;
    let openAqCalls = 0;
    let openMeteoCalls = 0;
    let failOpenMeteo = false;

    const cpcbProvider: AirQualityProvider = {
      name: 'CPCB (data.gov.in)',
      isConfigured: () => true,
      fetchAirQuality: async () => {
        cpcbCalls++;
        throw new WeatherProviderError({
          provider: 'CPCB (data.gov.in)',
          category: 'auth',
          statusCode: 403,
          message: 'CPCB data.gov.in HTTP 403',
          retryable: false,
        });
      },
    };

    const openAqProvider: AirQualityProvider = {
      name: 'OpenAQ v3',
      isConfigured: () => true,
      fetchAirQuality: async () => {
        openAqCalls++;
        if (openAqCalls === 1) {
          throw new WeatherProviderError({
            provider: 'OpenAQ v3',
            category: 'rate_limited',
            statusCode: 429,
            message: 'OpenAQ HTTP 429',
            retryable: true,
          });
        }
        return buildSampleAqiResult('OpenAQ v3', true);
      },
    };

    const openMeteoAqProvider: AirQualityProvider = {
      name: 'Open-Meteo Air Quality (CAMS Modeled)',
      isConfigured: () => true,
      fetchAirQuality: async () => {
        openMeteoCalls++;
        if (failOpenMeteo) {
          throw new WeatherProviderError({
            provider: 'Open-Meteo Air Quality (CAMS Modeled)',
            category: 'upstream_http',
            statusCode: 503,
            message: 'Open-Meteo AQ HTTP 503',
            retryable: true,
          });
        }
        return buildSampleAqiResult('Open-Meteo Air Quality (CAMS Modeled)', false);
      },
    };

    const svc = new AirQualityService({
      cpcb: cpcbProvider,
      openAq: openAqProvider,
      openMeteoAq: openMeteoAqProvider,
      cache: new EnvironmentalCacheService(),
      nowFn: () => nowMs,
      rateLimitBaseCooldownMs: 30_000,
    });

    // 1. CPCB auth fails -> OpenAQ 429 rate-limited -> Open-Meteo succeeds
    const first = await svc.getAirQuality(PILOT_LOC, { forceRefresh: true });
    assert.equal(first.provider, 'Open-Meteo Air Quality (CAMS Modeled)');
    assert.equal(first.isOfficialAqi, false);
    assert.equal(cpcbCalls, 1);
    assert.equal(openAqCalls, 1);
    assert.equal(openMeteoCalls, 1);

    const status = svc.getProviderStatus();
    assert.equal(status.providers.cpcb.degraded, true);
    assert.equal(status.providers.cpcb.category, 'auth');
    assert.equal(status.providers.openAq.degraded, true);
    assert.equal(status.providers.openAq.category, 'rate_limited');

    // 2. Subsequent uncached fetch during cooldown skips both CPCB and OpenAQ
    await svc.getAirQuality(PILOT_LOC, { forceRefresh: true });
    assert.equal(cpcbCalls, 1);
    assert.equal(openAqCalls, 1);
    assert.equal(openMeteoCalls, 2);

    // 3. Advance clock past rate-limit cooldown -> OpenAQ recovers (CPCB still in 24h auth cooldown)
    nowMs += 31_000;
    const recovered = await svc.getAirQuality(PILOT_LOC, { forceRefresh: true });
    assert.equal(recovered.provider, 'OpenAQ v3');
    assert.equal(recovered.isOfficialAqi, true);
    assert.equal(cpcbCalls, 1);
    assert.equal(openAqCalls, 2);

    // 4. All providers fail on fresh service with mock disabled -> throws AirQualityUnavailableError
    failOpenMeteo = true;
    const coldSvc = new AirQualityService({
      cpcb: cpcbProvider,
      openAq: {
        name: 'OpenAQ v3',
        isConfigured: () => false,
        fetchAirQuality: openAqProvider.fetchAirQuality,
      },
      openMeteoAq: openMeteoAqProvider,
      cache: new EnvironmentalCacheService(),
    });
    await assert.rejects(
      () => coldSvc.getAirQuality(PILOT_LOC, { forceRefresh: true }),
      (err: unknown) => err instanceof AirQualityUnavailableError && err.statusCode === 503,
    );

    const optionalOutcome = await coldSvc.getAirQualityOptional(PILOT_LOC, {
      forceRefresh: true,
    });
    assert.equal(optionalOutcome.airQualityAvailable, false);
    assert.equal(optionalOutcome.airQualityStatus.status, 'unavailable');
    assert.equal(optionalOutcome.airQuality.overallAqi, null);
    assert.equal(optionalOutcome.airQuality.isMockFallback, false);
  });

  it('signs FCM HTTP v1 OAuth2 assertions, dispatches alerts, and deactivates UNREGISTERED tokens', async () => {
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const pemKey = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

    process.env.FIREBASE_PROJECT_ID = 'serpentis-test-project';
    process.env.FIREBASE_CLIENT_EMAIL = 'firebase-admin@serpentis-test-project.iam.gserviceaccount.com';
    process.env.FIREBASE_PRIVATE_KEY = pemKey.replace(/\n/g, '\\n');

    const credCheck = resolveFirebaseServiceAccountCredentials();
    assert.equal(credCheck.status.configured, true);
    assert.equal(credCheck.status.partialConfiguration, false);

    // Partial env warning check
    delete process.env.FIREBASE_PRIVATE_KEY;
    process.env.NODE_ENV = 'test';
    process.env.MONGO_URI = 'mongodb://localhost:27017/serpentis-test';
    process.env.JWT_SECRET = 'a'.repeat(40);
    process.env.CORS_ORIGIN = 'https://serpentis.example';
    const envReport = validateServerEnvironment();
    assert.ok(
      envReport.warnings.some((w) => w.includes('Firebase Cloud Messaging is partially configured')),
    );
    process.env.FIREBASE_PRIVATE_KEY = pemKey.replace(/\n/g, '\\n');

    const invalidated: Array<{ token: string; reason: string }> = [];
    const sentMessages: Array<{ url: string; body: any }> = [];
    let tokenExchangeCount = 0;

    const pushService = new FcmPushService({
      deviceLookupFn: async () => [
        { _id: 'd1', token: 'valid-device-token-12345678901234567890' },
        { _id: 'd2', token: 'expired-device-token-12345678901234567890' },
      ],
      deviceInvalidateFn: async (token, reason) => {
        invalidated.push({ token, reason });
      },
      fetchFn: (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === 'https://oauth2.googleapis.com/token') {
          tokenExchangeCount++;
          return new Response(
            JSON.stringify({ access_token: 'mock-oauth-access-token', expires_in: 3600 }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }

        const parsedBody = JSON.parse(String(init?.body ?? '{}'));
        sentMessages.push({ url, body: parsedBody });
        if (parsedBody.message?.token?.startsWith('expired-')) {
          return new Response(
            JSON.stringify({
              error: {
                code: 404,
                status: 'NOT_FOUND',
                details: [{ errorCode: 'UNREGISTERED' }],
              },
            }),
            { status: 404, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(JSON.stringify({ name: 'projects/serpentis-test-project/messages/1' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }) as typeof fetch,
    });

    const summary = await pushService.sendToUsers(['user-1'], {
      title: 'Emergency SOS',
      body: 'Assist requested near Station Road',
      channelId: 'serpentis_sos',
      priority: 'high',
      data: { type: 'sos', sosId: 'sos-99' },
    });

    assert.equal(summary.configured, true);
    assert.equal(summary.attempted, 2);
    assert.equal(summary.sent, 1);
    assert.equal(summary.failed, 1);
    assert.equal(summary.invalidatedTokens, 1);
    assert.equal(tokenExchangeCount, 1);
    assert.equal(sentMessages[0]?.body?.message?.android?.notification?.channel_id, 'serpentis_sos');
    assert.equal(sentMessages[0]?.body?.message?.android?.priority, 'HIGH');
    assert.equal(invalidated[0]?.token, 'expired-device-token-12345678901234567890');
    assert.equal(invalidated[0]?.reason, 'FCM UNREGISTERED');

    // Access token is reused from cache on second dispatch
    await pushService.sendToUsers(['user-1'], {
      title: 'Second Alert',
      body: 'High AQI',
      channelId: 'serpentis_alerts',
      priority: 'high',
    });
    assert.equal(tokenExchangeCount, 1);
  });

  it('validates push device endpoints and returns 400 on malformed JSON bodies', async () => {
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    const origFindOneAndUpdate = DeviceToken.findOneAndUpdate;
    const origUpdateOne = DeviceToken.updateOne;
    const origFind = DeviceToken.find;

    try {
      const secret = process.env.JWT_SECRET || 'phase4_test_secret_key_for_device_routes';
      process.env.JWT_SECRET = secret;
      const token = jwt.sign({ userId: '507f1f77bcf86cd799439011', tokenVersion: 0 }, secret);

      // Auth middleware user lookup uses authMiddleware helper? Check whether unmocked DB is skipped in route tests
      // First verify malformed JSON returns 400 instead of 500
      const badJsonRes = await fetch(`${baseUrl}/api/environment/assistant/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{invalid-json',
      });
      assert.equal(badJsonRes.status, 400);

      // Unauthenticated device status returns 401
      const unauthRes = await fetch(`${baseUrl}/api/notifications/devices/status`);
      assert.equal(unauthRes.status, 401);

      // Authenticated device token validation + registration + status masking + unregister
      setAuthUserLookupForTests(async (id) =>
        id === '507f1f77bcf86cd799439011' ? { role: 'citizen', tokenVersion: 0 } : null,
      );
      let registeredToken = '';
      DeviceToken.findOneAndUpdate = ((_q: any, update: any) => ({
        lean: async () => {
          registeredToken = 'fcm-token-abcdefghijklmnopqrstuvwxyz123456';
          return {
            platform: update.$set.platform,
            deviceName: update.$set.deviceName,
            isActive: true,
          };
        },
      })) as any;
      DeviceToken.updateOne = (async () => ({ modifiedCount: 1 }) as any);
      DeviceToken.find = (() => ({
        select: () => ({
          sort: () => ({
            limit: () => ({
              lean: async () => [
                {
                  platform: 'android',
                  deviceName: 'Pixel',
                  lastSeenAt: new Date(),
                  token: registeredToken || 'fcm-token-abcdefghijklmnopqrstuvwxyz123456',
                },
              ],
            }),
          }),
        }),
      })) as any;

      const invalidTokRes = await fetch(`${baseUrl}/api/notifications/devices`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ token: 'short', platform: 'android' }),
      });
      assert.equal(invalidTokRes.status, 400);

      const regRes = await fetch(`${baseUrl}/api/notifications/devices`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          token: 'fcm-token-abcdefghijklmnopqrstuvwxyz123456',
          platform: 'android',
          deviceName: 'Pixel',
        }),
      });
      assert.equal(regRes.status, 200);
      const regJson = (await regRes.json()) as any;
      assert.equal(regJson.data.registered, true);

      const statusRes = await fetch(`${baseUrl}/api/notifications/devices/status`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(statusRes.status, 200);
      const statusJson = (await statusRes.json()) as any;
      assert.equal(statusJson.data.activeDeviceCount, 1);
      assert.equal(statusJson.data.devices[0].tokenSuffix, '123456');
      assert.equal(statusJson.data.devices[0].token, undefined);

      const unregRes = await fetch(`${baseUrl}/api/notifications/devices/unregister`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ token: 'fcm-token-abcdefghijklmnopqrstuvwxyz123456' }),
      });
      assert.equal(unregRes.status, 200);
    } finally {
      setAuthUserLookupForTests(null);
      DeviceToken.findOneAndUpdate = origFindOneAndUpdate;
      DeviceToken.updateOne = origUpdateOne;
      DeviceToken.find = origFind;
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
