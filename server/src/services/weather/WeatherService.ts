import mongoose from 'mongoose';
import WeatherObservation from '../../models/WeatherObservation.js';
import EnvironmentalMetricHistory from '../../models/EnvironmentalMetricHistory.js';
import { AppError, sanitizeErrorMessage } from '../../middleware/errorMiddleware.js';
import type {
  LocationContext,
  WeatherDataResult,
  WeatherProvider,
} from '../data-providers/types.js';
import {
  OpenMeteoWeatherProvider,
  WeatherProviderError,
} from '../data-providers/OpenMeteoWeatherProvider.js';
import { ImdWeatherProvider } from '../data-providers/ImdWeatherProvider.js';
import {
  EnvironmentalCacheService,
  environmentalCache,
} from '../environmental/EnvironmentalCacheService.js';
import { celsiusToFahrenheit, kmhToMs } from '../environmental/EnvironmentalValidationService.js';

const WEATHER_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
const WEATHER_STALE_FALLBACK_MAX_AGE_MS = 6 * 60 * 60 * 1000; // 6 hours
const MAX_STALE_ENTRIES = 500;

export interface WeatherStatusSummary {
  available: boolean;
  status: 'live' | 'cached' | 'mock_fallback' | 'unavailable';
  reason?: string | undefined;
}

export interface WeatherResponseWithUnits extends WeatherDataResult {
  cacheHit: boolean;
  preferredUnits: {
    temperature: 'C' | 'F';
    windSpeed: 'kmh' | 'ms';
  };
  display: {
    temperature: number;
    feelsLike: number;
    windSpeed: number;
    temperatureUnitLabel: '°C' | '°F';
    windSpeedUnitLabel: 'km/h' | 'm/s';
  };
  providerStatus: {
    imdConfigured: boolean;
    openMeteoAvailable: boolean;
  };
}

export interface UnavailableWeatherPayload {
  available: false;
  status: 'unavailable';
  location: LocationContext;
  provider: string;
  attribution: string;
  dataType: 'unavailable';
  dataQualityStatus: 'insufficient';
  isStale: true;
  isMockFallback: false;
  unavailableReason: string;
  observationTimestamp: null;
  retrievalTimestamp: string;
  cacheHit: false;
  preferredUnits: {
    temperature: 'C' | 'F';
    windSpeed: 'kmh' | 'ms';
  };
  display: {
    temperature: string;
    feelsLike: string;
    windSpeed: string;
    temperatureUnitLabel: '°C' | '°F';
    windSpeedUnitLabel: 'km/h' | 'm/s';
  };
  current: {
    temperatureC: null;
    feelsLikeC: null;
    condition: 'Unavailable';
    weatherCode: null;
    humidityPct: null;
    windSpeedKmh: null;
    windDirectionDeg: null;
    windGustsKmh: null;
    pressureHpa: null;
    visibilityMeters: null;
    cloudCoverPct: null;
    precipitationMm: null;
    uvIndex: null;
    heatIndexC: null;
    dewPointC: null;
    windChillC: null;
    sunrise: null;
    sunset: null;
    daylightDurationHours: null;
    solarRadiationWm2: null;
    soilMoistureM3M3: null;
  };
  hourly24h: [];
  daily7d: [];
  providerStatus: {
    imdConfigured: boolean;
    openMeteoAvailable: boolean;
  };
}

export class WeatherUnavailableError extends AppError {
  public readonly location: LocationContext;
  public readonly reason: string;

  constructor(
    location: LocationContext,
    reason: string,
    category: string,
    providerStatus: { imdConfigured: boolean; openMeteoAvailable: boolean },
  ) {
    super(
      `Weather data is temporarily unavailable for ${location.name}. Please retry shortly.`,
      {
        statusCode: 503,
        isOperational: true,
        code: 'WEATHER_UNAVAILABLE',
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
    this.name = 'WeatherUnavailableError';
    this.location = location;
    this.reason = reason;
  }
}

export interface WeatherServiceOptions {
  openMeteo?: WeatherProvider | undefined;
  imd?: WeatherProvider | undefined;
  cache?: EnvironmentalCacheService | undefined;
  staleMaxAgeMs?: number | undefined;
}

interface StaleWeatherEntry {
  data: WeatherDataResult;
  cachedAtMs: number;
}

function isMockFallbackEnabled(): boolean {
  return process.env.ENVIRONMENTAL_ALLOW_MOCK_FALLBACK === 'true';
}

function isValidPersistedWeatherPayload(raw: unknown): raw is WeatherDataResult {
  if (!raw || typeof raw !== 'object') return false;
  const candidate = raw as Partial<WeatherDataResult>;
  return (
    Boolean(candidate.current) &&
    typeof candidate.current?.temperatureC === 'number' &&
    Number.isFinite(candidate.current.temperatureC) &&
    !candidate.isMockFallback
  );
}

export class WeatherService {
  private readonly openMeteo: WeatherProvider;
  private readonly imd: WeatherProvider;
  private readonly cache: EnvironmentalCacheService;
  private readonly staleMaxAgeMs: number;
  private readonly staleStore = new Map<string, StaleWeatherEntry>();
  private readonly inflightLive = new Map<string, Promise<WeatherDataResult>>();

  constructor(options?: WeatherServiceOptions) {
    this.openMeteo = options?.openMeteo ?? new OpenMeteoWeatherProvider();
    this.imd = options?.imd ?? new ImdWeatherProvider();
    this.cache = options?.cache ?? environmentalCache;
    this.staleMaxAgeMs = options?.staleMaxAgeMs ?? WEATHER_STALE_FALLBACK_MAX_AGE_MS;
  }

  getProviderStatus() {
    return {
      imdConfigured: this.imd.isConfigured(),
      openMeteoAvailable: this.openMeteo.isConfigured(),
    };
  }

  clearCachesForTests(): void {
    this.staleStore.clear();
    this.inflightLive.clear();
    this.cache.invalidate('weather:');
  }

  async getWeather(
    location: LocationContext,
    options?: {
      forceRefresh?: boolean | undefined;
      temperatureUnit?: 'C' | 'F' | undefined;
      windSpeedUnit?: 'kmh' | 'ms' | undefined;
    },
  ): Promise<WeatherResponseWithUnits> {
    const cacheKey = this.buildCacheKey(location);

    if (!options?.forceRefresh) {
      const freshCached = this.cache.get<WeatherDataResult>(cacheKey);
      if (freshCached) {
        return this.formatResponse(freshCached, true, options);
      }
    }

    const { data, cacheHit } = await this.resolveWithFallbacks(cacheKey, location);
    return this.formatResponse(data, cacheHit, options);
  }

  async getWeatherOptional(
    location: LocationContext,
    options?: {
      forceRefresh?: boolean | undefined;
      temperatureUnit?: 'C' | 'F' | undefined;
      windSpeedUnit?: 'kmh' | 'ms' | undefined;
    },
  ): Promise<{
    weather: WeatherResponseWithUnits | null;
    weatherAvailable: boolean;
    weatherStatus: WeatherStatusSummary;
  }> {
    try {
      const weather = await this.getWeather(location, options);
      const status: WeatherStatusSummary['status'] = weather.isMockFallback
        ? 'mock_fallback'
        : weather.isStale
          ? 'cached'
          : 'live';
      return {
        weather,
        weatherAvailable: true,
        weatherStatus: {
          available: true,
          status,
          ...(weather.unavailableReason ? { reason: weather.unavailableReason } : {}),
        },
      };
    } catch (error) {
      if (error instanceof WeatherUnavailableError) {
        return {
          weather: null,
          weatherAvailable: false,
          weatherStatus: {
            available: false,
            status: 'unavailable',
            reason: error.reason,
          },
        };
      }
      throw error;
    }
  }

  buildUnavailableWeatherPayload(
    location: LocationContext,
    reason = 'Upstream weather provider unavailable.',
    options?: {
      temperatureUnit?: 'C' | 'F' | undefined;
      windSpeedUnit?: 'kmh' | 'ms' | undefined;
    },
  ): UnavailableWeatherPayload {
    const tempUnit = options?.temperatureUnit === 'F' ? 'F' : 'C';
    const windUnit = options?.windSpeedUnit === 'ms' ? 'ms' : 'kmh';

    return {
      available: false,
      status: 'unavailable',
      location,
      provider: 'Weather Provider Unavailable',
      attribution: 'Live and cached weather observations are currently unavailable',
      dataType: 'unavailable',
      dataQualityStatus: 'insufficient',
      isStale: true,
      isMockFallback: false,
      unavailableReason: reason,
      observationTimestamp: null,
      retrievalTimestamp: new Date().toISOString(),
      cacheHit: false,
      preferredUnits: {
        temperature: tempUnit,
        windSpeed: windUnit,
      },
      display: {
        temperature: '—',
        feelsLike: '—',
        windSpeed: '—',
        temperatureUnitLabel: tempUnit === 'F' ? '°F' : '°C',
        windSpeedUnitLabel: windUnit === 'ms' ? 'm/s' : 'km/h',
      },
      current: {
        temperatureC: null,
        feelsLikeC: null,
        condition: 'Unavailable',
        weatherCode: null,
        humidityPct: null,
        windSpeedKmh: null,
        windDirectionDeg: null,
        windGustsKmh: null,
        pressureHpa: null,
        visibilityMeters: null,
        cloudCoverPct: null,
        precipitationMm: null,
        uvIndex: null,
        heatIndexC: null,
        dewPointC: null,
        windChillC: null,
        sunrise: null,
        sunset: null,
        daylightDurationHours: null,
        solarRadiationWm2: null,
        soilMoistureM3M3: null,
      },
      hourly24h: [],
      daily7d: [],
      providerStatus: this.getProviderStatus(),
    };
  }

  private buildCacheKey(location: LocationContext): string {
    return `weather:${location.latitude.toFixed(2)}:${location.longitude.toFixed(2)}`;
  }

  private formatResponse(
    data: WeatherDataResult,
    cacheHit: boolean,
    options?: {
      temperatureUnit?: 'C' | 'F' | undefined;
      windSpeedUnit?: 'kmh' | 'ms' | undefined;
    },
  ): WeatherResponseWithUnits {
    const tempUnit = options?.temperatureUnit === 'F' ? 'F' : 'C';
    const windUnit = options?.windSpeedUnit === 'ms' ? 'ms' : 'kmh';

    return {
      ...data,
      cacheHit,
      preferredUnits: {
        temperature: tempUnit,
        windSpeed: windUnit,
      },
      display: {
        temperature:
          tempUnit === 'F'
            ? celsiusToFahrenheit(data.current.temperatureC)
            : data.current.temperatureC,
        feelsLike:
          tempUnit === 'F'
            ? celsiusToFahrenheit(data.current.feelsLikeC)
            : data.current.feelsLikeC,
        windSpeed:
          windUnit === 'ms'
            ? kmhToMs(data.current.windSpeedKmh)
            : data.current.windSpeedKmh,
        temperatureUnitLabel: tempUnit === 'F' ? '°F' : '°C',
        windSpeedUnitLabel: windUnit === 'ms' ? 'm/s' : 'km/h',
      },
      providerStatus: this.getProviderStatus(),
    };
  }

  private saveStaleEntry(cacheKey: string, data: WeatherDataResult): void {
    if (data.isMockFallback) return;
    if (this.staleStore.size >= MAX_STALE_ENTRIES) {
      const oldestKey = this.staleStore.keys().next().value;
      if (oldestKey !== undefined) {
        this.staleStore.delete(oldestKey);
      }
    }
    this.staleStore.set(cacheKey, { data, cachedAtMs: Date.now() });
  }

  private getStaleEntry(cacheKey: string): WeatherDataResult | null {
    const entry = this.staleStore.get(cacheKey);
    if (!entry) return null;
    if (Date.now() - entry.cachedAtMs > this.staleMaxAgeMs) {
      this.staleStore.delete(cacheKey);
      return null;
    }
    return entry.data;
  }

  private async resolveWithFallbacks(
    cacheKey: string,
    location: LocationContext,
  ): Promise<{ data: WeatherDataResult; cacheHit: boolean }> {
    const existingInflight = this.inflightLive.get(cacheKey);
    if (existingInflight) {
      try {
        const data = await existingInflight;
        return { data, cacheHit: true };
      } catch (err) {
        return this.handleLiveFailure(cacheKey, location, err);
      }
    }

    const livePromise = this.fetchLiveFromProviders(location).finally(() => {
      this.inflightLive.delete(cacheKey);
    });
    this.inflightLive.set(cacheKey, livePromise);

    try {
      const fresh = await livePromise;
      this.cache.set(cacheKey, fresh, WEATHER_CACHE_TTL_MS);
      this.saveStaleEntry(cacheKey, fresh);
      this.persistWeatherSnapshot(location, fresh).catch(() => {});
      return { data: fresh, cacheHit: false };
    } catch (err) {
      return this.handleLiveFailure(cacheKey, location, err);
    }
  }

  private async fetchLiveFromProviders(
    location: LocationContext,
  ): Promise<WeatherDataResult> {
    if (this.imd.isConfigured()) {
      try {
        return await this.imd.fetchWeather(location);
      } catch (err) {
        console.warn(
          `[WeatherService] IMD provider failed for ${location.slug}, falling back to Open-Meteo: ${sanitizeErrorMessage(err)}`,
        );
      }
    }

    return this.openMeteo.fetchWeather(location);
  }

  private async handleLiveFailure(
    cacheKey: string,
    location: LocationContext,
    err: unknown,
  ): Promise<{ data: WeatherDataResult; cacheHit: boolean }> {
    const reason = sanitizeErrorMessage(err);
    const category =
      err instanceof WeatherProviderError ? err.category : 'weather_unavailable';

    console.warn(
      `[WeatherService] Live weather failed for ${location.slug} (${category}): ${reason}`,
    );

    // 1. Valid unexpired cache (e.g. if forceRefresh failed) or stale in-memory cache
    const inMemoryFallback =
      this.cache.get<WeatherDataResult>(cacheKey) ?? this.getStaleEntry(cacheKey);
    if (inMemoryFallback) {
      return {
        data: {
          ...inMemoryFallback,
          isStale: true,
          dataQualityStatus: 'stale',
          isMockFallback: false,
          unavailableReason: `Serving cached weather because upstream provider failed (${reason}).`,
        },
        cacheHit: true,
      };
    }

    // 2. Recent persisted MongoDB WeatherObservation snapshot (only when DB is connected)
    const persisted = await this.loadRecentPersistedWeather(location, reason);
    if (persisted) {
      this.saveStaleEntry(cacheKey, persisted);
      return { data: persisted, cacheHit: true };
    }

    // 3. Explicit mock fallback ONLY when ENVIRONMENTAL_ALLOW_MOCK_FALLBACK=true
    if (isMockFallbackEnabled()) {
      return {
        data: this.buildDegradedMockFallback(location, reason),
        cacheHit: false,
      };
    }

    // 4. Fail cleanly with typed operational 503 WeatherUnavailableError
    throw new WeatherUnavailableError(
      location,
      reason,
      category,
      this.getProviderStatus(),
    );
  }

  private async loadRecentPersistedWeather(
    location: LocationContext,
    reason: string,
  ): Promise<WeatherDataResult | null> {
    if (mongoose.connection.readyState !== 1) {
      return null;
    }

    try {
      const doc = await WeatherObservation.findOne({
        locationKey: location.slug,
        expiresAt: { $gt: new Date() },
      })
        .sort({ retrievalTimestamp: -1 })
        .maxTimeMS(2000)
        .lean();

      if (!doc || !isValidPersistedWeatherPayload(doc.payload)) {
        return null;
      }

      return {
        ...doc.payload,
        location,
        isStale: true,
        dataQualityStatus: 'stale',
        isMockFallback: false,
        unavailableReason: `Serving recent stored weather observation because upstream provider failed (${reason}).`,
      };
    } catch {
      return null;
    }
  }

  private async persistWeatherSnapshot(
    location: LocationContext,
    result: WeatherDataResult,
  ): Promise<void> {
    if (result.isMockFallback) return;

    const now = new Date();
    const expiresAt = new Date(now.getTime() + 2 * 60 * 60 * 1000);

    await WeatherObservation.create({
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
      observationTimestamp: new Date(result.observationTimestamp),
      retrievalTimestamp: new Date(result.retrievalTimestamp),
      payload: result as unknown as Record<string, unknown>,
      expiresAt,
    });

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
          temperatureAvgC: result.current.temperatureC,
          temperatureMinC: result.daily7d[0]?.tempMinC ?? result.current.temperatureC,
          temperatureMaxC: result.daily7d[0]?.tempMaxC ?? result.current.temperatureC,
          humidityAvgPct: result.current.humidityPct,
          rainfallTotalMm: result.daily7d[0]?.precipitationSumMm ?? result.current.precipitationMm,
          windSpeedAvgKmh: result.current.windSpeedKmh,
        },
        $inc: { sampleCount: 1 },
      },
      { upsert: true },
    );
  }

  private buildDegradedMockFallback(
    location: LocationContext,
    reason: string,
  ): WeatherDataResult {
    const now = new Date();
    const hourly24h = Array.from({ length: 12 }, (_, idx) => {
      const t = new Date(now.getTime() + idx * 2 * 60 * 60 * 1000);
      return {
        time: t.toISOString(),
        temperatureC: 30,
        humidityPct: 55,
        precipitationMm: 0,
        precipitationProbabilityPct: 10,
        weatherCode: 1,
        condition: 'Demo Fallback (Upstream Unavailable)',
        windSpeedKmh: 8,
        uvIndex: 5,
        dataType: 'modeled' as const,
      };
    });

    return {
      location,
      provider: 'SERPENTIS Demo Fallback (Offline)',
      attribution: 'Fallback placeholder — live provider unreachable',
      dataType: 'modeled',
      dataQualityStatus: 'insufficient',
      isStale: true,
      isMockFallback: true,
      unavailableReason: reason,
      observationTimestamp: now.toISOString(),
      retrievalTimestamp: now.toISOString(),
      current: {
        temperatureC: 30,
        feelsLikeC: 32,
        condition: 'Demo Fallback (Live Data Unavailable)',
        weatherCode: 1,
        humidityPct: 55,
        windSpeedKmh: 8,
        windDirectionDeg: 250,
        windGustsKmh: 12,
        pressureHpa: 1012,
        visibilityMeters: 8000,
        cloudCoverPct: 25,
        precipitationMm: 0,
        uvIndex: 5,
        heatIndexC: 32.1,
        dewPointC: 19.8,
        windChillC: null,
        sunrise: null,
        sunset: null,
        daylightDurationHours: null,
        solarRadiationWm2: null,
        soilMoistureM3M3: null,
      },
      hourly24h,
      daily7d: [],
    };
  }
}

export const weatherService = new WeatherService();
