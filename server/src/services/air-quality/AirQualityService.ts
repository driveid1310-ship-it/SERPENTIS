import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import AirQualityObservation from '../../models/AirQualityObservation.js';
import EnvironmentalMetricHistory from '../../models/EnvironmentalMetricHistory.js';
import MonitoringStation from '../../models/MonitoringStation.js';
import { AppError, sanitizeErrorMessage } from '../../middleware/errorMiddleware.js';
import {
  WeatherProviderError,
  type WeatherProviderErrorCategory,
} from '../data-providers/OpenMeteoWeatherProvider.js';
import type {
  AirQualityDataResult,
  AirQualityProvider,
  LocationContext,
} from '../data-providers/types.js';
import {
  EnvironmentalCacheService,
  environmentalCache,
} from '../environmental/EnvironmentalCacheService.js';
import type { ProviderHealthStatus } from '../weather/WeatherService.js';
import { calculateCpcbNaqi } from './CpcbAqiCalculator.js';
import { CpcbDataGovProvider } from './CpcbDataGovProvider.js';
import { OpenAqAirQualityProvider } from './OpenAqAirQualityProvider.js';
import { OpenMeteoAirQualityProvider } from './OpenMeteoAirQualityProvider.js';

const AQI_CACHE_TTL_MS = 20 * 60 * 1000; // 20 minutes
const AQI_STALE_FALLBACK_MAX_AGE_MS = 6 * 60 * 60 * 1000; // 6 hours
const MAX_STALE_AQI_ENTRIES = 500;
const DEFAULT_AUTH_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const DEFAULT_QUOTA_COOLDOWN_MS = 6 * 60 * 60 * 1000;
const DEFAULT_RATE_LIMIT_BASE_COOLDOWN_MS = 60 * 1000;
const DEFAULT_RATE_LIMIT_MAX_COOLDOWN_MS = 15 * 60 * 1000;

type AqiProviderKey = 'cpcb' | 'openAq' | 'openMeteoAq';

interface AqiProviderFailureRecord {
  category: WeatherProviderErrorCategory | 'unknown';
  reason: string;
  cooldownUntilMs: number;
  consecutiveFailures: number;
  configFingerprint: string;
  lastError: unknown;
}

interface StaleAqiEntry {
  data: AirQualityDataResult;
  cachedAtMs: number;
}

export interface AirQualityProviderStatus {
  cpcbConfigured: boolean;
  openAqConfigured: boolean;
  openMeteoAqAvailable: boolean;
  providers: {
    cpcb: ProviderHealthStatus;
    openAq: ProviderHealthStatus;
    openMeteoAq: ProviderHealthStatus;
  };
}

export interface AirQualityResponse extends AirQualityDataResult {
  cacheHit: boolean;
  providerStatus: AirQualityProviderStatus;
}

export interface AirQualityStatusSummary {
  available: boolean;
  status: 'live' | 'cached' | 'mock_fallback' | 'unavailable';
  reason?: string | undefined;
}

export interface AirQualityOptionalOutcome {
  airQuality: AirQualityDataResult;
  airQualityAvailable: boolean;
  airQualityStatus: AirQualityStatusSummary;
}

export interface AirQualityServiceOptions {
  cpcb?: AirQualityProvider | undefined;
  openAq?: AirQualityProvider | undefined;
  openMeteoAq?: AirQualityProvider | undefined;
  cache?: EnvironmentalCacheService | undefined;
  staleMaxAgeMs?: number | undefined;
  authCooldownMs?: number | undefined;
  quotaCooldownMs?: number | undefined;
  rateLimitBaseCooldownMs?: number | undefined;
  maxRateLimitCooldownMs?: number | undefined;
  nowFn?: (() => number) | undefined;
}

export class AirQualityUnavailableError extends AppError {
  public readonly location: LocationContext;
  public readonly reason: string;

  constructor(
    location: LocationContext,
    reason: string,
    category: string,
    providerStatus: AirQualityProviderStatus,
  ) {
    super(
      `Air quality data is temporarily unavailable for ${location.name}. Please retry shortly.`,
      {
        statusCode: 503,
        isOperational: true,
        code: 'AQI_UNAVAILABLE',
        category,
        data: {
          available: false,
          status: 'unavailable',
          location,
          reason,
          providerStatus,
        },
      },
    );
    this.name = 'AirQualityUnavailableError';
    this.location = location;
    this.reason = reason;
  }
}

export function isAqiMockFallbackEnabled(): boolean {
  // Never synthesize mock AQI data unless explicitly opted in.
  return process.env.ENVIRONMENTAL_ALLOW_MOCK_FALLBACK === 'true';
}

function isValidPersistedAqiPayload(raw: unknown): raw is AirQualityDataResult {
  if (!raw || typeof raw !== 'object') return false;
  const candidate = raw as Partial<AirQualityDataResult>;
  return Boolean(candidate.pollutants && !candidate.isMockFallback && candidate.provider);
}

export class AirQualityService {
  private readonly cpcb: AirQualityProvider;
  private readonly openAq: AirQualityProvider;
  private readonly openMeteoAq: AirQualityProvider;
  private readonly cache: EnvironmentalCacheService;
  private readonly staleMaxAgeMs: number;
  private readonly authCooldownMs: number;
  private readonly quotaCooldownMs: number;
  private readonly rateLimitBaseCooldownMs: number;
  private readonly maxRateLimitCooldownMs: number;
  private readonly nowFn: () => number;
  private readonly staleStore = new Map<string, StaleAqiEntry>();
  private readonly inflightLive = new Map<string, Promise<AirQualityDataResult>>();
  private readonly providerFailures = new Map<AqiProviderKey, AqiProviderFailureRecord>();

  constructor(options?: AirQualityServiceOptions) {
    this.cpcb = options?.cpcb ?? new CpcbDataGovProvider();
    this.openAq = options?.openAq ?? new OpenAqAirQualityProvider();
    this.openMeteoAq = options?.openMeteoAq ?? new OpenMeteoAirQualityProvider();
    this.cache = options?.cache ?? environmentalCache;
    this.staleMaxAgeMs = options?.staleMaxAgeMs ?? AQI_STALE_FALLBACK_MAX_AGE_MS;
    this.authCooldownMs = options?.authCooldownMs ?? DEFAULT_AUTH_COOLDOWN_MS;
    this.quotaCooldownMs = options?.quotaCooldownMs ?? DEFAULT_QUOTA_COOLDOWN_MS;
    this.rateLimitBaseCooldownMs =
      options?.rateLimitBaseCooldownMs ?? DEFAULT_RATE_LIMIT_BASE_COOLDOWN_MS;
    this.maxRateLimitCooldownMs =
      options?.maxRateLimitCooldownMs ?? DEFAULT_RATE_LIMIT_MAX_COOLDOWN_MS;
    this.nowFn = options?.nowFn ?? (() => Date.now());
  }

  private getProvider(key: AqiProviderKey): AirQualityProvider {
    if (key === 'cpcb') return this.cpcb;
    if (key === 'openAq') return this.openAq;
    return this.openMeteoAq;
  }

  private getProviderConfigFingerprint(key: AqiProviderKey): string {
    if (key === 'cpcb') {
      return createHash('sha256')
        .update(
          `${process.env.DATA_GOV_IN_API_KEY?.trim() ?? ''}\0${process.env.DATA_GOV_IN_AQI_RESOURCE_ID?.trim() ?? ''}`,
        )
        .digest('hex')
        .slice(0, 12);
    }
    if (key === 'openAq') {
      return createHash('sha256')
        .update(
          `${process.env.OPENAQ_API_KEY?.trim() ?? ''}\0${process.env.OPENAQ_API_BASE_URL?.trim() ?? ''}`,
        )
        .digest('hex')
        .slice(0, 12);
    }
    return createHash('sha256')
      .update(process.env.OPEN_METEO_AQ_BASE_URL?.trim() ?? '')
      .digest('hex')
      .slice(0, 12);
  }

  private getActiveCooldown(key: AqiProviderKey): AqiProviderFailureRecord | null {
    const record = this.providerFailures.get(key);
    if (!record) return null;

    const currentFingerprint = this.getProviderConfigFingerprint(key);
    if (record.configFingerprint !== currentFingerprint) {
      this.providerFailures.delete(key);
      return null;
    }

    if (record.cooldownUntilMs > 0 && this.nowFn() < record.cooldownUntilMs) {
      return record;
    }

    return null;
  }

  private clearProviderFailure(key: AqiProviderKey): void {
    this.providerFailures.delete(key);
  }

  private recordProviderFailure(key: AqiProviderKey, err: unknown): void {
    const category: WeatherProviderErrorCategory | 'unknown' =
      err instanceof WeatherProviderError ? err.category : 'unknown';
    const reason = sanitizeErrorMessage(err);
    const fingerprint = this.getProviderConfigFingerprint(key);
    const prev = this.providerFailures.get(key);
    const sameConfig = prev?.configFingerprint === fingerprint;
    const consecutiveFailures = sameConfig ? prev.consecutiveFailures + 1 : 1;
    const now = this.nowFn();

    let cooldownUntilMs = 0;
    if (category === 'auth') {
      cooldownUntilMs = now + this.authCooldownMs;
    } else if (category === 'quota_exceeded') {
      cooldownUntilMs = now + this.quotaCooldownMs;
    } else if (category === 'rate_limited') {
      const delayMs = Math.min(
        this.maxRateLimitCooldownMs,
        this.rateLimitBaseCooldownMs * Math.pow(2, consecutiveFailures - 1),
      );
      cooldownUntilMs = now + delayMs;
    }

    this.providerFailures.set(key, {
      category,
      reason,
      cooldownUntilMs,
      consecutiveFailures,
      configFingerprint: fingerprint,
      lastError: err,
    });
  }

  private buildSingleProviderHealth(key: AqiProviderKey): ProviderHealthStatus {
    const configured = this.getProvider(key).isConfigured();
    const activeCooldown = this.getActiveCooldown(key);
    if (!activeCooldown) {
      return { configured, degraded: false };
    }
    return {
      configured,
      degraded: true,
      category: activeCooldown.category,
      reason: activeCooldown.reason,
      cooldownUntil: new Date(activeCooldown.cooldownUntilMs).toISOString(),
    };
  }

  getProviderStatus(): AirQualityProviderStatus {
    return {
      cpcbConfigured: this.cpcb.isConfigured(),
      openAqConfigured: this.openAq.isConfigured(),
      openMeteoAqAvailable: this.openMeteoAq.isConfigured(),
      providers: {
        cpcb: this.buildSingleProviderHealth('cpcb'),
        openAq: this.buildSingleProviderHealth('openAq'),
        openMeteoAq: this.buildSingleProviderHealth('openMeteoAq'),
      },
    };
  }

  private buildCacheKey(location: LocationContext): string {
    return `aqi:${location.latitude.toFixed(2)}:${location.longitude.toFixed(2)}`;
  }

  private saveStaleEntry(cacheKey: string, data: AirQualityDataResult): void {
    if (data.isMockFallback) return;
    if (this.staleStore.size >= MAX_STALE_AQI_ENTRIES) {
      const oldestKey = this.staleStore.keys().next().value;
      if (oldestKey !== undefined) {
        this.staleStore.delete(oldestKey);
      }
    }
    this.staleStore.set(cacheKey, { data, cachedAtMs: Date.now() });
  }

  private getStaleEntry(cacheKey: string): AirQualityDataResult | null {
    const entry = this.staleStore.get(cacheKey);
    if (!entry) return null;
    if (Date.now() - entry.cachedAtMs > this.staleMaxAgeMs) {
      this.staleStore.delete(cacheKey);
      return null;
    }
    return entry.data;
  }

  async getAirQuality(
    location: LocationContext,
    options?: { forceRefresh?: boolean | undefined },
  ): Promise<AirQualityResponse> {
    const cacheKey = this.buildCacheKey(location);
    if (options?.forceRefresh) {
      this.cache.invalidate(cacheKey);
    }

    const cached = this.cache.get<AirQualityDataResult>(cacheKey);
    if (cached && !cached.isMockFallback) {
      return {
        ...cached,
        cacheHit: true,
        providerStatus: this.getProviderStatus(),
      };
    }

    const resolved = await this.resolveWithFallbacks(cacheKey, location);
    return {
      ...resolved.data,
      cacheHit: resolved.cacheHit,
      providerStatus: this.getProviderStatus(),
    };
  }

  /**
   * Non-throwing variant for multi-signal endpoints (overview, alerts, scores, assistant, map layers)
   * so an air quality outage never breaks the rest of the Smart City payload.
   */
  async getAirQualityOptional(
    location: LocationContext,
    options?: { forceRefresh?: boolean | undefined },
  ): Promise<AirQualityOptionalOutcome> {
    try {
      const aq = await this.getAirQuality(location, options);
      const status: AirQualityStatusSummary['status'] = aq.isMockFallback
        ? 'mock_fallback'
        : aq.isStale
          ? 'cached'
          : 'live';
      return {
        airQuality: aq,
        airQualityAvailable: true,
        airQualityStatus: {
          available: true,
          status,
          ...(aq.insufficientReason && aq.isStale ? { reason: aq.insufficientReason } : {}),
        },
      };
    } catch (err) {
      if (err instanceof AirQualityUnavailableError) {
        const unavailable = this.buildUnavailableAirQualityPayload(location, err.reason);
        return {
          airQuality: unavailable,
          airQualityAvailable: false,
          airQualityStatus: {
            available: false,
            status: 'unavailable',
            reason: err.reason,
          },
        };
      }
      throw err;
    }
  }

  buildUnavailableAirQualityPayload(
    location: LocationContext,
    reason?: string,
  ): AirQualityDataResult {
    const nowIso = new Date().toISOString();
    const emptyCalc = calculateCpcbNaqi({
      values: {},
      isOfficialStationMeasurement: false,
    });
    return {
      location,
      provider: 'Air Quality Feed Temporarily Unavailable',
      attribution: 'Live upstream air quality feeds are currently unavailable.',
      methodology: 'CPCB_INDIA_NAQI',
      dataType: 'modeled',
      dataQualityStatus: 'insufficient',
      isOfficialAqi: false,
      insufficientReason:
        reason ?? 'Live air quality data is temporarily unavailable. Please retry shortly.',
      isStale: true,
      isMockFallback: false,
      observationTimestamp: nowIso,
      retrievalTimestamp: nowIso,
      overallAqi: null,
      aqiCategory: 'Air Quality Unavailable',
      aqiColorHex: '#64748B',
      dominantPollutant: null,
      healthAdvisory: 'Live AQI data could not be retrieved from monitoring providers.',
      reliabilityNote: 'No live or cached AQI snapshot available.',
      station: null,
      pollutants: emptyCalc.pollutants,
      hourlyTrend: [],
    };
  }

  private async resolveWithFallbacks(
    cacheKey: string,
    location: LocationContext,
  ): Promise<{ data: AirQualityDataResult; cacheHit: boolean }> {
    const existingInflight = this.inflightLive.get(cacheKey);
    if (existingInflight) {
      try {
        const data = await existingInflight;
        return { data, cacheHit: true };
      } catch (err) {
        return this.handleLiveFailure(cacheKey, location, err);
      }
    }

    const fetchPromise = this.fetchFromProvidersWithFallback(location)
      .then((liveResult) => {
        if (!liveResult.isMockFallback) {
          this.cache.set(cacheKey, liveResult, AQI_CACHE_TTL_MS);
          this.saveStaleEntry(cacheKey, liveResult);
          this.persistAirQualitySnapshot(location, liveResult).catch(() => {});
        }
        return liveResult;
      })
      .finally(() => {
        this.inflightLive.delete(cacheKey);
      });

    this.inflightLive.set(cacheKey, fetchPromise);

    try {
      const liveData = await fetchPromise;
      return { data: liveData, cacheHit: false };
    } catch (err) {
      return this.handleLiveFailure(cacheKey, location, err);
    }
  }

  private async fetchFromProvidersWithFallback(
    location: LocationContext,
  ): Promise<AirQualityDataResult> {
    const orderedKeys: AqiProviderKey[] = [];
    if (this.cpcb.isConfigured()) {
      orderedKeys.push('cpcb');
    }
    if (this.openAq.isConfigured()) {
      orderedKeys.push('openAq');
    }
    orderedKeys.push('openMeteoAq');

    let lastErr: unknown;
    for (let i = 0; i < orderedKeys.length; i++) {
      const key = orderedKeys[i]!;
      const provider = this.getProvider(key);
      const cooldown = this.getActiveCooldown(key);
      if (cooldown) {
        lastErr = cooldown.lastError;
        continue;
      }

      try {
        const result = await provider.fetchAirQuality(location);
        this.clearProviderFailure(key);
        return result;
      } catch (err) {
        this.recordProviderFailure(key, err);
        lastErr = err;
        const nextKey = orderedKeys.slice(i + 1).find((k) => !this.getActiveCooldown(k));
        if (nextKey) {
          console.warn(
            `[AirQualityService] ${provider.name} failed for ${location.slug}, falling back to ${this.getProvider(nextKey).name}: ${sanitizeErrorMessage(err)}`,
          );
        }
      }
    }

    throw lastErr ?? new Error('All air quality providers failed.');
  }

  private async handleLiveFailure(
    cacheKey: string,
    location: LocationContext,
    err: unknown,
  ): Promise<{ data: AirQualityDataResult; cacheHit: boolean }> {
    const reason = sanitizeErrorMessage(err);
    const category =
      err instanceof WeatherProviderError ? err.category : 'aqi_unavailable';

    console.warn(
      `[AirQualityService] Live AQI failed for ${location.slug} (${category}): ${reason}`,
    );

    const inMemoryFallback =
      this.cache.get<AirQualityDataResult>(cacheKey) ?? this.getStaleEntry(cacheKey);
    if (inMemoryFallback) {
      return {
        data: {
          ...inMemoryFallback,
          isStale: true,
          dataQualityStatus: 'stale',
          isMockFallback: false,
          insufficientReason: `Serving cached AQI snapshot because upstream provider failed (${reason}).`,
        },
        cacheHit: true,
      };
    }

    const persisted = await this.loadRecentPersistedAqi(location, reason);
    if (persisted) {
      this.saveStaleEntry(cacheKey, persisted);
      return { data: persisted, cacheHit: true };
    }

    if (isAqiMockFallbackEnabled()) {
      return {
        data: this.buildDegradedMockFallback(location, reason),
        cacheHit: false,
      };
    }

    throw new AirQualityUnavailableError(
      location,
      reason,
      category,
      this.getProviderStatus(),
    );
  }

  private async loadRecentPersistedAqi(
    location: LocationContext,
    reason: string,
  ): Promise<AirQualityDataResult | null> {
    if (mongoose.connection.readyState !== 1) {
      return null;
    }

    try {
      const doc = await AirQualityObservation.findOne({
        locationKey: location.slug,
        expiresAt: { $gt: new Date() },
      })
        .sort({ retrievalTimestamp: -1 })
        .maxTimeMS(2000)
        .lean();

      if (!doc || !isValidPersistedAqiPayload(doc.payload)) {
        return null;
      }

      return {
        ...doc.payload,
        location,
        isStale: true,
        dataQualityStatus: 'stale',
        isMockFallback: false,
        insufficientReason: `Serving recent stored AQI observation because upstream provider failed (${reason}).`,
      };
    } catch {
      return null;
    }
  }

  private async persistAirQualitySnapshot(
    location: LocationContext,
    result: AirQualityDataResult,
  ): Promise<void> {
    if (result.isMockFallback) return;

    const now = new Date();
    const expiresAt = new Date(now.getTime() + 2 * 60 * 60 * 1000);

    await AirQualityObservation.create({
      locationKey: location.slug,
      city: location.city,
      district: location.district,
      state: location.state,
      location: {
        type: 'Point',
        coordinates: [location.longitude, location.latitude],
      },
      provider: result.provider,
      dataType: result.dataType === 'observed' ? 'observed' : 'modeled',
      methodology: result.methodology,
      overallAqi: result.overallAqi,
      aqiCategory: result.aqiCategory,
      isOfficialAqi: result.isOfficialAqi,
      dominantPollutant: result.dominantPollutant,
      observationTimestamp: new Date(result.observationTimestamp),
      retrievalTimestamp: new Date(result.retrievalTimestamp),
      payload: result as unknown as Record<string, unknown>,
      expiresAt,
    });

    if (result.station && result.station.coordinates) {
      await MonitoringStation.findOneAndUpdate(
        { stationCode: result.station.stationId },
        {
          $set: {
            name: result.station.stationName,
            provider: result.station.provider,
            stationType: result.station.isOfficialStation ? 'cpcb' : 'modeled-grid',
            reliabilityTier: result.station.isOfficialStation
              ? 'official-reference'
              : 'modeled-estimate',
            location: {
              type: 'Point',
              coordinates: result.station.coordinates,
            },
            city: location.city,
            district: location.district,
            state: location.state,
            locality: location.locality || '',
            supportedParameters: Object.entries(result.pollutants)
              .filter(([, p]) => p.status === 'valid')
              .map(([k]) => k),
            isActive: true,
            lastReportedAt: new Date(result.observationTimestamp),
          },
        },
        { upsert: true },
      );
    }

    if (result.overallAqi !== null) {
      const periodStart = new Date(now);
      periodStart.setUTCHours(0, 0, 0, 0);

      await EnvironmentalMetricHistory.findOneAndUpdate(
        {
          locationSlug: location.slug,
          granularity: 'daily',
          periodStart,
          dataType: result.dataType === 'observed' ? 'observed' : 'modeled',
        },
        {
          $set: {
            city: location.city,
            district: location.district,
            state: location.state,
            provider: result.provider,
            aqiAvg: result.overallAqi,
            pm25Avg: result.pollutants.pm25.value ?? undefined,
            pm10Avg: result.pollutants.pm10.value ?? undefined,
            dominantPollutant: result.dominantPollutant ?? undefined,
          },
          $max: { aqiMax: result.overallAqi },
          $inc: { sampleCount: 1 },
        },
        { upsert: true },
      );
    }
  }

  private buildDegradedMockFallback(
    location: LocationContext,
    reason: string,
  ): AirQualityDataResult {
    const now = new Date();
    const calc = calculateCpcbNaqi({
      values: { pm25: 42, pm10: 78, no2: 28, so2: 11, co: 0.7, o3: 45 },
      isOfficialStationMeasurement: false,
    });

    return {
      location,
      provider: 'SERPENTIS Demo Fallback (Offline)',
      attribution: 'Offline fallback placeholder — upstream air quality provider unavailable',
      methodology: 'CPCB_INDIA_NAQI',
      dataType: 'modeled',
      dataQualityStatus: 'insufficient',
      isOfficialAqi: false,
      insufficientReason: `Upstream unavailable: ${reason}`,
      isStale: true,
      isMockFallback: true,
      observationTimestamp: now.toISOString(),
      retrievalTimestamp: now.toISOString(),
      overallAqi: calc.overallAqi,
      aqiCategory: 'Demo Fallback (Live Data Unavailable)',
      aqiColorHex: calc.aqiColorHex,
      dominantPollutant: calc.dominantPollutant,
      healthAdvisory: calc.healthAdvisory,
      reliabilityNote: 'Demo fallback values shown because external providers were unreachable.',
      station: null,
      pollutants: calc.pollutants,
      hourlyTrend: [],
    };
  }
}

export const airQualityService = new AirQualityService();
