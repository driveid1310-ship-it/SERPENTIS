import { isCloudinaryConfigured } from './cloudinary.js';

const KNOWN_PLACEHOLDER_SECRETS = new Set([
  'replace_with_a_secure_random_jwt_secret_key',
  'replace_with_a_secure_random_reset_secret',
  'your_jwt_secret',
  'changeme',
  'secret',
  'serpentis-secret',
]);

export interface EnvValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  nodeEnv: string;
}

export function getCorsOrigins(): string[] | '*' {
  const raw = process.env.CORS_ORIGIN?.trim();
  if (!raw || raw === '*') {
    return '*';
  }
  const list = raw
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  return list.length > 0 ? list : '*';
}

export function isPlaceholderSecret(value: string | undefined): boolean {
  if (!value) return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (KNOWN_PLACEHOLDER_SECRETS.has(trimmed.toLowerCase())) return true;
  if (trimmed.toLowerCase().startsWith('replace_with_')) return true;
  if (/^<.*>$/.test(trimmed)) return true;
  return false;
}

export function isPasswordResetSecretConfigured(): boolean {
  const resetSecret = process.env.PASSWORD_RESET_SECRET;
  if (!resetSecret) return false;
  if (isPlaceholderSecret(resetSecret)) return false;
  return Buffer.byteLength(resetSecret, 'utf8') >= 32;
}

export function getMissingOrInvalidSmtpVariables(): string[] {
  const invalid: string[] = [];
  const host = process.env.SMTP_HOST?.trim();
  const rawPort = process.env.SMTP_PORT?.trim();
  const port = Number(rawPort);
  const secure = process.env.SMTP_SECURE?.trim();
  const user = process.env.SMTP_USER?.trim();
  const password = process.env.SMTP_PASSWORD;
  const from = process.env.SMTP_FROM?.trim();

  if (!host) invalid.push('SMTP_HOST');
  if (!rawPort || !Number.isInteger(port) || port < 1 || port > 65535) {
    invalid.push('SMTP_PORT');
  }
  if (secure !== 'true' && secure !== 'false') {
    invalid.push('SMTP_SECURE');
  }
  if (!user) invalid.push('SMTP_USER');
  if (!password || !password.trim()) invalid.push('SMTP_PASSWORD');
  if (!from) invalid.push('SMTP_FROM');

  return invalid;
}

const VALID_WEATHER_PRIMARY_PROVIDERS = new Set(['auto', 'weatherapi', 'openmeteo']);

export function getWeatherPrimaryProviderPreference(): 'auto' | 'weatherapi' | 'openmeteo' {
  const raw = process.env.WEATHER_PRIMARY_PROVIDER?.trim().toLowerCase();
  if (raw === 'weatherapi' || raw === 'openmeteo' || raw === 'auto') {
    return raw;
  }
  return 'auto';
}

export function isWeatherApiConfigured(): boolean {
  const raw = process.env.WEATHERAPI_KEY?.trim();
  return Boolean(raw && !isPlaceholderSecret(raw));
}

export function isLoopbackHostname(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  return normalized === 'localhost' || normalized === '127.0.0.1' || normalized === '::1';
}

export interface WeatherApiUrlValidationResult {
  valid: boolean;
  isHttps: boolean;
  isLoopbackHttp: boolean;
  reason?: string | undefined;
}

export function validateWeatherApiBaseUrl(rawUrl: string): WeatherApiUrlValidationResult {
  const trimmed = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      isHttps: false,
      isLoopbackHttp: false,
      reason: 'WEATHERAPI_BASE_URL is not a valid URL.',
    };
  }

  if (parsed.protocol === 'https:') {
    return { valid: true, isHttps: true, isLoopbackHttp: false };
  }

  if (parsed.protocol === 'http:') {
    if (isLoopbackHostname(parsed.hostname)) {
      return { valid: true, isHttps: false, isLoopbackHttp: true };
    }
    return {
      valid: false,
      isHttps: false,
      isLoopbackHttp: false,
      reason: 'WEATHERAPI_BASE_URL must use https:// for non-localhost hosts to protect API keys.',
    };
  }

  return {
    valid: false,
    isHttps: false,
    isLoopbackHttp: false,
    reason: 'WEATHERAPI_BASE_URL must use https:// (or http:// on localhost for local testing).',
  };
}

export function validateServerEnvironment(): EnvValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const nodeEnv = (process.env.NODE_ENV || 'development').trim().toLowerCase();
  const isProd = nodeEnv === 'production';

  const mongoUri = process.env.MONGO_URI?.trim();
  if (!mongoUri) {
    errors.push('MONGO_URI is required.');
  } else if (isProd && /localhost|127\.0\.0\.1/.test(mongoUri)) {
    warnings.push('MONGO_URI points to localhost/127.0.0.1 while NODE_ENV=production.');
  }

  const jwtSecret = process.env.JWT_SECRET?.trim();
  if (!jwtSecret) {
    errors.push('JWT_SECRET is required.');
  } else if (isProd) {
    if (isPlaceholderSecret(jwtSecret) || Buffer.byteLength(jwtSecret, 'utf8') < 32) {
      errors.push(
        'JWT_SECRET in production must be a non-placeholder secret of at least 32 bytes.',
      );
    }
  }

  const corsOrigins = getCorsOrigins();
  if (isProd) {
    if (corsOrigins === '*') {
      errors.push(
        'CORS_ORIGIN must not be "*" or unset in production; provide an explicit comma-separated origin list.',
      );
    } else if (corsOrigins.some((o) => /localhost|127\.0\.0\.1|10\.0\.2\.2/.test(o))) {
      warnings.push('CORS_ORIGIN includes a local development host in production.');
    }
  }

  if (!isPasswordResetSecretConfigured()) {
    const msg =
      'PASSWORD_RESET_SECRET is missing, placeholder, or <32 bytes (password reset OTP flows will return 503).';
    if (isProd) {
      warnings.push(msg);
    }
  }

  if (isProd && process.env.ENVIRONMENTAL_ALLOW_MOCK_FALLBACK === 'true') {
    warnings.push(
      'ENVIRONMENTAL_ALLOW_MOCK_FALLBACK=true is set in production; failed upstream feeds may serve synthetic fallback markers.',
    );
  }

  const rawWeatherPrimary = process.env.WEATHER_PRIMARY_PROVIDER?.trim().toLowerCase();
  if (rawWeatherPrimary && !VALID_WEATHER_PRIMARY_PROVIDERS.has(rawWeatherPrimary)) {
    warnings.push(
      `WEATHER_PRIMARY_PROVIDER="${rawWeatherPrimary}" is invalid (expected auto, weatherapi, or openmeteo); defaulting to auto.`,
    );
  } else if (rawWeatherPrimary === 'weatherapi' && !isWeatherApiConfigured()) {
    warnings.push(
      'WEATHER_PRIMARY_PROVIDER="weatherapi" is configured without a valid WEATHERAPI_KEY; falling back to Open-Meteo until configured.',
    );
  }

  const rawWeatherApiKey = process.env.WEATHERAPI_KEY?.trim();
  if (rawWeatherApiKey && isPlaceholderSecret(rawWeatherApiKey)) {
    warnings.push('WEATHERAPI_KEY appears to be a placeholder; WeatherAPI provider remains disabled.');
  }

  const rawWeatherApiBase = process.env.WEATHERAPI_BASE_URL?.trim();
  if (rawWeatherApiBase) {
    const baseCheck = validateWeatherApiBaseUrl(rawWeatherApiBase);
    if (!baseCheck.valid) {
      const reason = baseCheck.reason ?? 'WEATHERAPI_BASE_URL is invalid.';
      if (isProd) {
        errors.push(reason);
      } else {
        warnings.push(reason);
      }
    } else if (baseCheck.isLoopbackHttp && isProd) {
      warnings.push(
        'WEATHERAPI_BASE_URL uses non-HTTPS http://localhost while NODE_ENV=production; use https:// for production endpoints.',
      );
    }
  }

  if (isProd) {
    const invalidSmtpVars = getMissingOrInvalidSmtpVariables();
    if (invalidSmtpVars.length > 0) {
      warnings.push(
        `SMTP configuration is missing or invalid (${invalidSmtpVars.join(', ')}); password reset emails will fail with 503.`,
      );
    }

    const hasCloudinary = isCloudinaryConfigured();
    if (!hasCloudinary) {
      warnings.push('Cloudinary credentials are not configured; image uploads will be unavailable.');
    }
  }

  const firebaseVarsSet = [
    process.env.FIREBASE_PROJECT_ID,
    process.env.FIREBASE_CLIENT_EMAIL,
    process.env.FIREBASE_PRIVATE_KEY,
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON,
  ].some((val) => Boolean(val && val.trim() && !isPlaceholderSecret(val)));
  const hasFullJson = Boolean(
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim() &&
      !isPlaceholderSecret(process.env.FIREBASE_SERVICE_ACCOUNT_JSON),
  );
  const missingFirebase = [
    !process.env.FIREBASE_PROJECT_ID?.trim() || isPlaceholderSecret(process.env.FIREBASE_PROJECT_ID)
      ? 'FIREBASE_PROJECT_ID'
      : null,
    !process.env.FIREBASE_CLIENT_EMAIL?.trim() || isPlaceholderSecret(process.env.FIREBASE_CLIENT_EMAIL)
      ? 'FIREBASE_CLIENT_EMAIL'
      : null,
    !process.env.FIREBASE_PRIVATE_KEY?.trim() || isPlaceholderSecret(process.env.FIREBASE_PRIVATE_KEY)
      ? 'FIREBASE_PRIVATE_KEY'
      : null,
  ].filter(Boolean);
  if (firebaseVarsSet && !hasFullJson && missingFirebase.length > 0) {
    warnings.push(
      `Firebase Cloud Messaging is partially configured (missing ${missingFirebase.join(', ')}); remote push delivery remains disabled.`,
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    nodeEnv,
  };
}

export function assertValidServerEnvironment(): void {
  const result = validateServerEnvironment();
  for (const warning of result.warnings) {
    console.warn(`[SERPENTIS Config Warning] ${warning}`);
  }
  if (!result.valid) {
    throw new Error(
      `Invalid SERPENTIS server configuration (${result.nodeEnv}): ${result.errors.join(' ')}`,
    );
  }
}
