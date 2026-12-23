import type {
  DailyWeatherPoint,
  HourlyWeatherPoint,
  LocationContext,
  WeatherDataResult,
  WeatherProvider,
} from './types.js';
import {
  describeWmoWeatherCode,
  WeatherProviderError,
} from './OpenMeteoWeatherProvider.js';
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

const DEFAULT_WEATHERAPI_BASE_URL = 'https://api.weatherapi.com/v1';
const DEFAULT_TIMEZONE = 'Asia/Kolkata';

const WEATHERAPI_TO_WMO: Record<number, number> = {
  1000: 0, // Sunny / Clear
  1003: 2, // Partly cloudy
  1006: 3, // Cloudy
  1009: 3, // Overcast
  1012: 45, // Haze
  1015: 45, // Dust haze
  1018: 45, // Blowing dust
  1021: 45, // Dust storm
  1024: 45, // Sandstorm
  1027: 45, // Severe sandstorm
  1030: 45, // Mist
  1033: 45, // Smoke
  1036: 45, // Smoky haze
  1039: 45, // Smog
  1042: 45, // Severe smog
  1045: 45, // Saharan dust
  1048: 45, // Dust
  1063: 51, // Patchy rain possible
  1066: 71, // Patchy snow possible
  1069: 71, // Patchy sleet possible
  1072: 56, // Patchy freezing drizzle possible
  1087: 95, // Thundery outbreaks possible
  1114: 73, // Blowing snow
  1117: 75, // Blizzard
  1135: 45, // Fog
  1147: 48, // Freezing fog
  1150: 51, // Patchy light drizzle
  1153: 51, // Light drizzle
  1168: 56, // Freezing drizzle
  1171: 57, // Heavy freezing drizzle
  1180: 61, // Patchy light rain
  1183: 61, // Light rain
  1186: 63, // Moderate rain at times
  1189: 63, // Moderate rain
  1192: 65, // Heavy rain at times
  1195: 65, // Heavy rain
  1198: 66, // Light freezing rain
  1201: 67, // Moderate or heavy freezing rain
  1204: 71, // Light sleet
  1207: 73, // Moderate or heavy sleet
  1210: 71, // Patchy light snow
  1213: 71, // Light snow
  1216: 73, // Patchy moderate snow
  1219: 73, // Moderate snow
  1222: 75, // Patchy heavy snow
  1225: 75, // Heavy snow
  1237: 75, // Ice pellets
  1240: 80, // Light rain shower
  1243: 81, // Moderate or heavy rain shower
  1246: 82, // Torrential rain shower
  1249: 80, // Light sleet showers
  1252: 81, // Moderate or heavy sleet showers
  1255: 85, // Light snow showers
  1258: 86, // Moderate or heavy snow showers
  1261: 80, // Light showers of ice pellets
  1264: 82, // Moderate or heavy showers of ice pellets
  1273: 95, // Patchy light rain with thunder
  1276: 99, // Moderate or heavy rain with thunder
  1279: 95, // Patchy light snow with thunder
  1282: 96, // Moderate or heavy snow with thunder
};

export function mapWeatherApiCodeToWmo(code: number | null | undefined): number {
  if (code === null || code === undefined || !Number.isFinite(code)) {
    return 0;
  }
  return WEATHERAPI_TO_WMO[code] ?? 3;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function parseRetryAfterMs(headerVal: string | null, capMs: number): number | null {
  if (!headerVal) return null;
  const seconds = Number(headerVal.trim());
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.min(seconds * 1000, capMs);
  }
  return null;
}

const tzFormatterCache = new Map<string, Intl.DateTimeFormat>();

function getTzFormatter(timeZoneId: string): Intl.DateTimeFormat {
  let formatter = tzFormatterCache.get(timeZoneId);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: timeZoneId,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    tzFormatterCache.set(timeZoneId, formatter);
  }
  return formatter;
}

function getTimeZoneOffsetMs(utcMs: number, timeZoneId: string): number {
  const parts = getTzFormatter(timeZoneId).formatToParts(new Date(utcMs));
  const lookup: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      lookup[part.type] = Number(part.value);
    }
  }
  const asUtc = Date.UTC(
    lookup.year!,
    (lookup.month ?? 1) - 1,
    lookup.day ?? 1,
    lookup.hour === 24 ? 0 : (lookup.hour ?? 0),
    lookup.minute ?? 0,
    lookup.second ?? 0,
  );
  return asUtc - utcMs;
}

function resolveZonedDateTimeMs(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZoneId: string | null | undefined,
): number {
  const guessUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0);
  const candidateTz =
    typeof timeZoneId === 'string' && timeZoneId.trim() ? timeZoneId.trim() : DEFAULT_TIMEZONE;

  try {
    const offset1 = getTimeZoneOffsetMs(guessUtcMs, candidateTz);
    const refinedUtcMs = guessUtcMs - offset1;
    const offset2 = getTimeZoneOffsetMs(refinedUtcMs, candidateTz);
    return guessUtcMs - offset2;
  } catch {
    const fallbackOffset = getTimeZoneOffsetMs(guessUtcMs, DEFAULT_TIMEZONE);
    return guessUtcMs - fallbackOffset;
  }
}

function parseWeatherApiLocalTimeMs(
  dateTimeStr: string | null | undefined,
  timeZoneId: string | null | undefined,
): number {
  if (!dateTimeStr) return NaN;
  const match = /^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})$/.exec(dateTimeStr.trim());
  if (!match) {
    return new Date(dateTimeStr).getTime();
  }
  return resolveZonedDateTimeMs(
    Number(match[1]),
    Number(match[2]),
    Number(match[3]),
    Number(match[4]),
    Number(match[5]),
    timeZoneId,
  );
}

/**
 * Converts WeatherAPI 12-hour astro strings (e.g. "07:07 AM" on "2026-12-23")
 * into exact UTC ISO-8601 timestamps using the city's IANA timezone (tz_id).
 */
export function convertAstroTimeToIso(
  dateStr: string | null | undefined,
  time12h: string | null | undefined,
  timeZoneId: string | null | undefined,
): string | null {
  if (!dateStr || !time12h) return null;
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  const timeMatch = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(time12h.trim());
  if (!dateMatch || !timeMatch) return null;

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  let hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  const meridiem = timeMatch[3]!.toUpperCase();

  if (hour < 1 || hour > 12 || minute < 0 || minute > 59) return null;
  if (meridiem === 'AM') {
    if (hour === 12) hour = 0;
  } else if (hour !== 12) {
    hour += 12;
  }

  return new Date(
    resolveZonedDateTimeMs(year, month, day, hour, minute, timeZoneId),
  ).toISOString();
}

export interface WeatherApiWeatherProviderOptions {
  apiKey?: string | undefined;
  baseUrl?: string | undefined;
  timeoutMs?: number | undefined;
  retryDelayMs?: number | undefined;
  maxAttempts?: number | undefined;
}

export class WeatherApiWeatherProvider implements WeatherProvider {
  public readonly name = 'WeatherAPI.com';
  private readonly explicitApiKey?: string | undefined;
  private readonly explicitBaseUrl?: string | undefined;
  private readonly timeoutMs: number;
  private readonly retryDelayMs: number;
  private readonly maxAttempts: number;

  constructor(options?: WeatherApiWeatherProviderOptions) {
    this.explicitApiKey = options?.apiKey;
    this.explicitBaseUrl = options?.baseUrl;
    this.timeoutMs = options?.timeoutMs ?? 10_000;
    this.retryDelayMs = options?.retryDelayMs ?? 250;
    this.maxAttempts = Math.max(1, options?.maxAttempts ?? 2);
  }

  private getApiKey(): string {
    const raw = (this.explicitApiKey ?? process.env.WEATHERAPI_KEY ?? '').trim();
    if (!raw || isPlaceholderSecret(raw)) return '';
    return raw;
  }

  isConfigured(): boolean {
    return Boolean(this.getApiKey());
  }

  private getBaseUrl(): string {
    const raw = (this.explicitBaseUrl ?? process.env.WEATHERAPI_BASE_URL ?? '').trim();
    if (!raw) return DEFAULT_WEATHERAPI_BASE_URL;
    const normalized = raw.replace(/\/+$/, '').replace(/\/(?:forecast|current)\.json$/i, '');
    return normalized || DEFAULT_WEATHERAPI_BASE_URL;
  }

  private classifyErrorResponse(status: number, body: unknown): WeatherProviderError {
    const errObj =
      body && typeof body === 'object' && 'error' in body
        ? ((body as { error?: unknown }).error as { code?: unknown; message?: unknown } | undefined)
        : undefined;
    const apiCode = typeof errObj?.code === 'number' ? errObj.code : undefined;

    if (apiCode === 2007) {
      return new WeatherProviderError({
        provider: this.name,
        category: 'quota_exceeded',
        statusCode: status,
        message: 'WeatherAPI monthly call quota exceeded.',
        retryable: false,
      });
    }

    if (apiCode === 1002 || apiCode === 2006 || status === 401) {
      return new WeatherProviderError({
        provider: this.name,
        category: 'auth',
        statusCode: status,
        message: 'WeatherAPI authentication failed (invalid or missing API key).',
        retryable: false,
      });
    }

    if (apiCode === 2008 || apiCode === 2009 || status === 403) {
      return new WeatherProviderError({
        provider: this.name,
        category: 'auth',
        statusCode: status,
        message: 'WeatherAPI access forbidden or API key disabled.',
        retryable: false,
      });
    }

    if (status === 429) {
      return new WeatherProviderError({
        provider: this.name,
        category: 'rate_limited',
        statusCode: 429,
        message: 'WeatherAPI HTTP 429 (rate limited).',
        retryable: true,
      });
    }

    if (status === 400 || apiCode === 1006) {
      return new WeatherProviderError({
        provider: this.name,
        category: 'invalid_response',
        statusCode: status,
        message: 'WeatherAPI rejected location query.',
        retryable: false,
      });
    }

    return new WeatherProviderError({
      provider: this.name,
      category: 'upstream_http',
      statusCode: status,
      message: `WeatherAPI HTTP ${status}`,
      retryable: status >= 500,
    });
  }

  private classifyThrownError(error: unknown): WeatherProviderError {
    if (error instanceof WeatherProviderError) {
      return error;
    }

    if (
      typeof error === 'object' &&
      error !== null &&
      'name' in error &&
      ((error as { name?: string }).name === 'TimeoutError' ||
        (error as { name?: string }).name === 'AbortError')
    ) {
      return new WeatherProviderError({
        provider: this.name,
        category: 'timeout',
        message: 'WeatherAPI request timed out.',
        retryable: true,
      });
    }

    return new WeatherProviderError({
      provider: this.name,
      category: 'network',
      message: 'WeatherAPI network request failed.',
      retryable: true,
    });
  }

  private validatePayload(data: unknown): Record<string, any> {
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new WeatherProviderError({
        provider: this.name,
        category: 'invalid_response',
        message: 'WeatherAPI returned a non-object JSON payload.',
        retryable: false,
      });
    }

    const record = data as Record<string, any>;
    if (record.error && typeof record.error === 'object') {
      throw this.classifyErrorResponse(400, record);
    }

    const current = record.current;
    if (
      !current ||
      typeof current !== 'object' ||
      !isFiniteNumber(current.temp_c) ||
      !isFiniteNumber(current.humidity) ||
      !isFiniteNumber(current.wind_kph)
    ) {
      throw new WeatherProviderError({
        provider: this.name,
        category: 'invalid_response',
        message: 'WeatherAPI payload is missing required current weather metrics.',
        retryable: false,
      });
    }

    return record;
  }

  async fetchWeather(location: LocationContext): Promise<WeatherDataResult> {
    const apiKey = this.getApiKey();
    if (!apiKey) {
      throw new WeatherProviderError({
        provider: this.name,
        category: 'auth',
        message: 'WeatherAPI key (WEATHERAPI_KEY) is not configured.',
        retryable: false,
      });
    }

    const params = new URLSearchParams({
      key: apiKey,
      q: `${location.latitude},${location.longitude}`,
      days: '3',
      aqi: 'no',
      alerts: 'no',
    });

    const baseUrl = this.getBaseUrl();
    const baseCheck = validateWeatherApiBaseUrl(baseUrl);
    if (!baseCheck.valid || (baseCheck.isLoopbackHttp && process.env.NODE_ENV === 'production')) {
      throw new WeatherProviderError({
        provider: this.name,
        category: 'invalid_response',
        message:
          baseCheck.reason ??
          'WeatherAPI base URL must use https:// when NODE_ENV=production.',
        retryable: false,
      });
    }

    const url = `${baseUrl}/forecast.json?${params.toString()}`;
    let lastError: WeatherProviderError | null = null;

    for (let attempt = 0; attempt < this.maxAttempts; attempt++) {
      let retryWaitMs = this.retryDelayMs * (attempt + 1);
      try {
        const response = await fetch(url, {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(this.timeoutMs),
        });

        let rawJson: unknown = null;
        try {
          rawJson = await response.json();
        } catch {
          if (!response.ok) {
            throw this.classifyErrorResponse(response.status, null);
          }
          throw new WeatherProviderError({
            provider: this.name,
            category: 'invalid_response',
            message: 'WeatherAPI returned malformed non-JSON response.',
            retryable: false,
          });
        }

        if (!response.ok) {
          const classified = this.classifyErrorResponse(response.status, rawJson);
          if (response.status === 429 && this.retryDelayMs > 0) {
            retryWaitMs =
              parseRetryAfterMs(response.headers?.get?.('retry-after') ?? null, 2000) ??
              retryWaitMs;
          }
          throw classified;
        }

        const validated = this.validatePayload(rawJson);
        return this.mapResponse(location, validated);
      } catch (error) {
        const classified = this.classifyThrownError(error);
        lastError = classified;

        const hasNextAttempt = attempt + 1 < this.maxAttempts;
        if (!classified.retryable || !hasNextAttempt) {
          throw classified;
        }

        if (retryWaitMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, retryWaitMs));
        }
      }
    }

    throw (
      lastError ??
      new WeatherProviderError({
        provider: this.name,
        category: 'network',
        message: 'WeatherAPI weather fetch failed.',
        retryable: false,
      })
    );
  }

  private mapResponse(
    location: LocationContext,
    data: Record<string, any>,
  ): WeatherDataResult {
    const locMeta = (data.location || {}) as Record<string, any>;
    const current = (data.current || {}) as Record<string, any>;
    const forecastDays: Record<string, any>[] = Array.isArray(data.forecast?.forecastday)
      ? data.forecast.forecastday
      : [];

    const tzId = typeof locMeta.tz_id === 'string' && locMeta.tz_id.trim()
      ? locMeta.tz_id.trim()
      : DEFAULT_TIMEZONE;

    const tempC = Number(current.temp_c);
    const humidityPct = Number(current.humidity);
    const windSpeedKmh = Number(current.wind_kph);
    const rawCode = isFiniteNumber(current.condition?.code)
      ? Number(current.condition.code)
      : null;
    const wmoCode = mapWeatherApiCodeToWmo(rawCode);
    const conditionText =
      typeof current.condition?.text === 'string' && current.condition.text.trim()
        ? current.condition.text.trim()
        : describeWmoWeatherCode(wmoCode);

    const todayForecast = forecastDays[0];
    const sunriseToday = convertAstroTimeToIso(
      todayForecast?.date,
      todayForecast?.astro?.sunrise,
      tzId,
    );
    const sunsetToday = convertAstroTimeToIso(
      todayForecast?.date,
      todayForecast?.astro?.sunset,
      tzId,
    );

    const observationTimestamp = isFiniteNumber(current.last_updated_epoch)
      ? new Date(current.last_updated_epoch * 1000).toISOString()
      : isFiniteNumber(locMeta.localtime_epoch)
        ? new Date(locMeta.localtime_epoch * 1000).toISOString()
        : new Date().toISOString();

    const nowMs = Date.now();
    const hourly24h: HourlyWeatherPoint[] = [];

    for (const dayEntry of forecastDays) {
      const hours: Record<string, any>[] = Array.isArray(dayEntry?.hour) ? dayEntry.hour : [];
      for (const h of hours) {
        if (hourly24h.length >= 24) break;
        const epochMs = isFiniteNumber(h?.time_epoch)
          ? h.time_epoch * 1000
          : typeof h?.time === 'string'
            ? parseWeatherApiLocalTimeMs(h.time, tzId)
            : NaN;

        if (!Number.isFinite(epochMs) || epochMs < nowMs - 60 * 60 * 1000) {
          continue;
        }

        const hRawCode = isFiniteNumber(h?.condition?.code) ? Number(h.condition.code) : null;
        const hWmo = mapWeatherApiCodeToWmo(hRawCode);
        const hText =
          typeof h?.condition?.text === 'string' && h.condition.text.trim()
            ? h.condition.text.trim()
            : describeWmoWeatherCode(hWmo);

        hourly24h.push({
          time: new Date(epochMs).toISOString(),
          temperatureC: isFiniteNumber(h?.temp_c) ? Number(h.temp_c) : tempC,
          apparentTemperatureC: isFiniteNumber(h?.feelslike_c)
            ? Number(h.feelslike_c)
            : undefined,
          humidityPct: isFiniteNumber(h?.humidity) ? Number(h.humidity) : undefined,
          precipitationMm: isFiniteNumber(h?.precip_mm) ? Number(h.precip_mm) : undefined,
          precipitationProbabilityPct: isFiniteNumber(h?.chance_of_rain)
            ? Number(h.chance_of_rain)
            : undefined,
          weatherCode: hWmo,
          condition: hText,
          windSpeedKmh: isFiniteNumber(h?.wind_kph) ? Number(h.wind_kph) : undefined,
          uvIndex: isFiniteNumber(h?.uv) ? Number(h.uv) : undefined,
          dataType: 'forecast',
        });
      }
      if (hourly24h.length >= 24) break;
    }

    const daily7d: DailyWeatherPoint[] = forecastDays.slice(0, 3).map((d) => {
      const dayStats = (d?.day || {}) as Record<string, any>;
      const astro = (d?.astro || {}) as Record<string, any>;
      const dRawCode = isFiniteNumber(dayStats.condition?.code)
        ? Number(dayStats.condition.code)
        : null;
      const dWmo = mapWeatherApiCodeToWmo(dRawCode);
      const dText =
        typeof dayStats.condition?.text === 'string' && dayStats.condition.text.trim()
          ? dayStats.condition.text.trim()
          : describeWmoWeatherCode(dWmo);
      const sr = convertAstroTimeToIso(d?.date, astro.sunrise, tzId);
      const ss = convertAstroTimeToIso(d?.date, astro.sunset, tzId);
      const dl = computeDaylightDurationHours(sr, ss);

      return {
        date: String(d?.date ?? ''),
        tempMinC: isFiniteNumber(dayStats.mintemp_c) ? Number(dayStats.mintemp_c) : tempC,
        tempMaxC: isFiniteNumber(dayStats.maxtemp_c) ? Number(dayStats.maxtemp_c) : tempC,
        precipitationSumMm: isFiniteNumber(dayStats.totalprecip_mm)
          ? Number(dayStats.totalprecip_mm)
          : undefined,
        precipitationProbabilityMaxPct: isFiniteNumber(dayStats.daily_chance_of_rain)
          ? Number(dayStats.daily_chance_of_rain)
          : undefined,
        weatherCode: dWmo,
        condition: dText,
        sunrise: sr ?? undefined,
        sunset: ss ?? undefined,
        daylightDurationHours: dl ?? undefined,
        uvIndexMax: isFiniteNumber(dayStats.uv) ? Number(dayStats.uv) : undefined,
        windSpeedMaxKmh: isFiniteNumber(dayStats.maxwind_kph)
          ? Number(dayStats.maxwind_kph)
          : undefined,
        dataType: 'forecast',
      };
    });

    const stale = isReadingStale(observationTimestamp, 120);

    return {
      location,
      provider: this.name,
      attribution: 'Powered by WeatherAPI.com',
      dataType: 'modeled',
      dataQualityStatus: stale ? 'stale' : 'valid',
      isStale: stale,
      isMockFallback: false,
      observationTimestamp,
      retrievalTimestamp: new Date().toISOString(),
      current: {
        temperatureC: tempC,
        feelsLikeC: isFiniteNumber(current.feelslike_c) ? Number(current.feelslike_c) : tempC,
        condition: conditionText,
        weatherCode: wmoCode,
        humidityPct,
        windSpeedKmh,
        windDirectionDeg: isFiniteNumber(current.wind_degree) ? Number(current.wind_degree) : 0,
        windGustsKmh: isFiniteNumber(current.gust_kph) ? Number(current.gust_kph) : null,
        pressureHpa: isFiniteNumber(current.pressure_mb) ? Number(current.pressure_mb) : null,
        visibilityMeters: isFiniteNumber(current.vis_km)
          ? Math.round(Number(current.vis_km) * 1000)
          : null,
        cloudCoverPct: isFiniteNumber(current.cloud) ? Number(current.cloud) : null,
        precipitationMm: isFiniteNumber(current.precip_mm) ? Number(current.precip_mm) : 0,
        uvIndex: isFiniteNumber(current.uv) ? Number(current.uv) : null,
        heatIndexC: computeHeatIndexC(tempC, humidityPct),
        dewPointC: isFiniteNumber(current.dewpoint_c)
          ? Number(Number(current.dewpoint_c).toFixed(1))
          : computeDewPointC(tempC, humidityPct),
        windChillC: computeWindChillC(tempC, windSpeedKmh),
        sunrise: sunriseToday,
        sunset: sunsetToday,
        daylightDurationHours: computeDaylightDurationHours(sunriseToday, sunsetToday),
        solarRadiationWm2: isFiniteNumber(current.short_rad)
          ? Number(current.short_rad)
          : null,
        soilMoistureM3M3: null,
      },
      hourly24h,
      daily7d,
    };
  }
}
