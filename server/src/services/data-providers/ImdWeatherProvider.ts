import {
  isPlaceholderSecret,
  validateWeatherApiBaseUrl,
} from '../../config/envValidation.js';
import {
  computeDaylightDurationHours,
  computeDewPointC,
  computeHeatIndexC,
  computeWindChillC,
  isReadingStale,
} from '../environmental/EnvironmentalValidationService.js';
import { WeatherProviderError } from './OpenMeteoWeatherProvider.js';
import type {
  LocationContext,
  WeatherDataResult,
  WeatherProvider,
} from './types.js';

const DEFAULT_IMD_BASE_URL = 'https://api.imd.gov.in';

function pickFirstFiniteNumber(
  record: Record<string, unknown>,
  keys: readonly string[],
): number | null {
  for (const key of keys) {
    const raw = record[key];
    if (raw === undefined || raw === null || raw === '') continue;
    const cleaned = typeof raw === 'string' ? raw.trim() : raw;
    if (typeof cleaned === 'string' && /^(na|n\/a|nil|null|--)$/i.test(cleaned)) {
      continue;
    }
    const parsed = Number(cleaned);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return null;
}

function pickFirstNonEmptyString(
  record: Record<string, unknown>,
  keys: readonly string[],
): string | null {
  for (const key of keys) {
    const raw = record[key];
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (trimmed && !/^(na|n\/a|nil|null|--)$/i.test(trimmed)) {
      return trimmed;
    }
  }
  return null;
}

function normalizeImdRecord(payload: unknown): Record<string, unknown> {
  if (Array.isArray(payload)) {
    const first = payload[0];
    if (first && typeof first === 'object' && !Array.isArray(first)) {
      return first as Record<string, unknown>;
    }
    throw new WeatherProviderError({
      provider: 'IMD (India Meteorological Department)',
      category: 'invalid_response',
      message: 'IMD returned an empty observation list.',
      retryable: false,
    });
  }

  if (!payload || typeof payload !== 'object') {
    throw new WeatherProviderError({
      provider: 'IMD (India Meteorological Department)',
      category: 'invalid_response',
      message: 'IMD returned a malformed JSON payload.',
      retryable: false,
    });
  }

  const obj = payload as Record<string, unknown>;
  if (Array.isArray(obj.data) && obj.data.length > 0) {
    const first = obj.data[0];
    if (first && typeof first === 'object' && !Array.isArray(first)) {
      return first as Record<string, unknown>;
    }
  }
  if (obj.current && typeof obj.current === 'object' && !Array.isArray(obj.current)) {
    return obj.current as Record<string, unknown>;
  }
  return obj;
}

function parseOptionalIsoTimestamp(rawValue: string | null): string | null {
  if (!rawValue) return null;
  const trimmed = rawValue.trim();
  if (!trimmed) return null;

  // Handle "HH:mm" or "HH:mm:ss" IST wall-clock strings if IMD provides time-of-day only
  if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(trimmed)) {
    const [hhRaw, mmRaw] = trimmed.split(':');
    const hh = Number(hhRaw);
    const mm = Number(mmRaw);
    if (Number.isInteger(hh) && Number.isInteger(mm) && hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      const todayUtc = new Date().toISOString().slice(0, 10);
      const parsed = new Date(
        `${todayUtc}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00+05:30`,
      );
      if (Number.isFinite(parsed.getTime())) {
        return parsed.toISOString();
      }
    }
  }

  const parsed = new Date(trimmed);
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : null;
}

/**
 * Pure parser for IMD JSON responses. Never invents default measurements
 * (temperature, humidity, wind, or rainfall) when fields are absent.
 */
export function parseImdWeatherResponse(
  payload: unknown,
  location: LocationContext,
  now = new Date(),
): WeatherDataResult {
  const providerName = 'IMD (India Meteorological Department)';
  const rec = normalizeImdRecord(payload);

  const temperatureC = pickFirstFiniteNumber(rec, [
    'Curr_Temp',
    'curr_temp',
    'Temperature',
    'temperature',
    'temp',
    'Today_Max_temp',
    'Todays_Forecast_Max_Temp',
  ]);
  const humidityPct = pickFirstFiniteNumber(rec, [
    'Relative_Humidity_at_0830',
    'Relative_Humidity_at_1730',
    'Relative_Humidity',
    'relative_humidity',
    'humidity',
  ]);

  if (
    temperatureC === null ||
    humidityPct === null ||
    temperatureC < -30 ||
    temperatureC > 65 ||
    humidityPct < 0 ||
    humidityPct > 100
  ) {
    throw new WeatherProviderError({
      provider: providerName,
      category: 'invalid_response',
      message:
        'IMD response is missing valid observed temperature or relative humidity fields.',
      retryable: false,
    });
  }

  let windSpeedKmh = pickFirstFiniteNumber(rec, [
    'Wind_Speed_Kmph',
    'wind_speed_kmph',
    'Wind_Speed',
    'wind_speed',
    'windSpeed',
  ]);
  if (windSpeedKmh === null) {
    const mps = pickFirstFiniteNumber(rec, ['Wind_Speed_Mps', 'wind_speed_mps']);
    if (mps !== null && mps >= 0) {
      windSpeedKmh = Number((mps * 3.6).toFixed(1));
    }
  }
  if (windSpeedKmh !== null && (windSpeedKmh < 0 || windSpeedKmh > 300)) {
    windSpeedKmh = null;
  }

  const windDirectionRaw = pickFirstFiniteNumber(rec, [
    'Wind_Direction',
    'wind_direction',
    'windDirectionDeg',
    'windDirection',
  ]);
  const windDirectionDeg =
    windDirectionRaw !== null && windDirectionRaw >= 0 && windDirectionRaw <= 360
      ? windDirectionRaw
      : null;

  const precipitationRaw = pickFirstFiniteNumber(rec, [
    'Rainfall',
    'rainfall',
    'Precipitation',
    'precipitation',
    'precipitationMm',
  ]);
  const precipitationMm =
    precipitationRaw !== null && precipitationRaw >= 0 ? precipitationRaw : null;

  const pressureRaw = pickFirstFiniteNumber(rec, [
    'Pressure',
    'pressure',
    'Mean_Sea_Level_Pressure',
    'pressureHpa',
  ]);
  const pressureHpa =
    pressureRaw !== null && pressureRaw >= 800 && pressureRaw <= 1100
      ? pressureRaw
      : null;

  const weatherCodeRaw = pickFirstFiniteNumber(rec, ['Weather_Code', 'weatherCode']);
  const weatherCode =
    weatherCodeRaw !== null && Number.isInteger(weatherCodeRaw) ? weatherCodeRaw : null;

  const feelsLikeRaw = pickFirstFiniteNumber(rec, ['Feels_Like', 'feelsLike', 'feelsLikeC']);
  const feelsLikeC = feelsLikeRaw ?? temperatureC;

  const condition =
    pickFirstNonEmptyString(rec, [
      'Weather_Phenomenon',
      'Todays_Forecast',
      'weather',
      'condition',
    ]) ?? 'Observed (IMD)';

  const obsTimestamp =
    parseOptionalIsoTimestamp(
      pickFirstNonEmptyString(rec, ['Obs_Time', 'observationTimestamp', 'Date', 'date']),
    ) ?? now.toISOString();

  const sunrise = parseOptionalIsoTimestamp(
    pickFirstNonEmptyString(rec, ['Sunrise_Time', 'sunrise']),
  );
  const sunset = parseOptionalIsoTimestamp(
    pickFirstNonEmptyString(rec, ['Sunset_Time', 'sunset']),
  );

  const stale = isReadingStale(obsTimestamp, 180);

  return {
    location,
    provider: providerName,
    attribution: 'India Meteorological Department (IMD)',
    dataType: 'observed',
    dataQualityStatus: stale ? 'stale' : 'valid',
    isStale: stale,
    isMockFallback: false,
    observationTimestamp: obsTimestamp,
    retrievalTimestamp: now.toISOString(),
    current: {
      temperatureC,
      feelsLikeC,
      condition,
      weatherCode,
      humidityPct,
      windSpeedKmh,
      windDirectionDeg,
      windGustsKmh: null,
      pressureHpa,
      visibilityMeters: null,
      cloudCoverPct: null,
      precipitationMm,
      uvIndex: null,
      heatIndexC: computeHeatIndexC(temperatureC, humidityPct),
      dewPointC: computeDewPointC(temperatureC, humidityPct),
      windChillC:
        windSpeedKmh !== null ? computeWindChillC(temperatureC, windSpeedKmh) : null,
      sunrise,
      sunset,
      daylightDurationHours: computeDaylightDurationHours(sunrise, sunset),
      solarRadiationWm2: null,
      soilMoistureM3M3: null,
    },
    hourly24h: [],
    daily7d: [],
  };
}

/**
 * India Meteorological Department (IMD) API Adapter.
 * Requires registered static server IP + IMD_API_KEY + IMD_JWT_TOKEN from https://api.imd.gov.in/.
 */
export class ImdWeatherProvider implements WeatherProvider {
  public readonly name = 'IMD (India Meteorological Department)';

  isConfigured(): boolean {
    const apiKey = process.env.IMD_API_KEY?.trim();
    const jwtToken = process.env.IMD_JWT_TOKEN?.trim();
    return Boolean(
      apiKey &&
        jwtToken &&
        !isPlaceholderSecret(apiKey) &&
        !isPlaceholderSecret(jwtToken),
    );
  }

  private resolveBaseUrl(): string {
    const base = (process.env.IMD_API_BASE_URL || DEFAULT_IMD_BASE_URL)
      .trim()
      .replace(/\/+$/, '');
    const check = validateWeatherApiBaseUrl(base);
    if (!check.valid) {
      throw new WeatherProviderError({
        provider: this.name,
        category: 'auth',
        message: 'IMD_API_BASE_URL must use https:// to protect credentials.',
        retryable: false,
      });
    }
    return base;
  }

  async fetchWeather(location: LocationContext): Promise<WeatherDataResult> {
    if (!this.isConfigured()) {
      throw new WeatherProviderError({
        provider: this.name,
        category: 'auth',
        message: 'IMD API credentials (IMD_API_KEY, IMD_JWT_TOKEN) are not configured.',
        retryable: false,
      });
    }

    const baseUrl = this.resolveBaseUrl();
    const url = `${baseUrl}/api/weather/forecast?lat=${location.latitude}&lon=${location.longitude}`;

    let response: Response;
    try {
      response = await fetch(url, {
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${process.env.IMD_JWT_TOKEN!.trim()}`,
          'x-api-key': process.env.IMD_API_KEY!.trim(),
        },
        signal: AbortSignal.timeout(10000),
      });
    } catch (error) {
      const isTimeout =
        error instanceof Error &&
        (error.name === 'TimeoutError' || error.name === 'AbortError');
      throw new WeatherProviderError({
        provider: this.name,
        category: isTimeout ? 'timeout' : 'network',
        message: isTimeout ? 'IMD API request timed out.' : 'IMD API network request failed.',
        retryable: true,
      });
    }

    if (!response.ok) {
      const category =
        response.status === 401 || response.status === 403
          ? 'auth'
          : response.status === 429
            ? 'rate_limited'
            : 'upstream_http';
      throw new WeatherProviderError({
        provider: this.name,
        category,
        statusCode: response.status,
        message: `IMD API HTTP ${response.status}`,
        retryable: response.status === 429 || response.status >= 500,
      });
    }

    let raw: unknown;
    try {
      raw = await response.json();
    } catch {
      throw new WeatherProviderError({
        provider: this.name,
        category: 'invalid_response',
        message: 'IMD API returned non-JSON content.',
        retryable: false,
      });
    }

    return parseImdWeatherResponse(raw, location);
  }
}
