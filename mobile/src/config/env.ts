import { NativeModules } from 'react-native';

export interface EnvConfig {
  API_BASE_URL: string;
  BUILD_TARGET: 'remote' | 'emulator' | 'physical_device' | 'custom_dev' | 'production';
  IS_PRODUCTION: boolean;
  CONFIG_ERROR: string | null;
}

/**
 * SERPENTIS API Environment Configuration
 *
 * Deployed Production Backend:
 *   API Base URL: https://serpentis-api.onrender.com/api
 *   Socket.IO URL: https://serpentis-api.onrender.com
 *
 * Override at build time via Gradle property or environment variable:
 *   -PSERPENTIS_API_URL=https://<host>/api or SERPENTIS_API_BASE_URL
 *
 * Development builds (`__DEV__ === true`):
 * - Default to explicit local Android emulator host (`http://10.0.2.2:5000/api`)
 *   so debug builds do not silently hit hibernated/rate-limited remote Render infra.
 * - Opt into remote Render in dev explicitly with `devTarget: 'remote'` or
 *   `-PSERPENTIS_API_URL=https://serpentis-api.onrender.com/api`.
 *
 * Production builds (`__DEV__ === false`):
 * - Require a valid HTTPS URL (never falls back to localhost, 10.0.2.2, or LAN IPs).
 */

type DevTarget = 'remote' | 'emulator' | 'physical_device';

export const DEFAULT_PRODUCTION_API_URL = 'https://serpentis-api.onrender.com/api';

const DEV_TARGET: DevTarget = 'emulator';
const DEV_LAN_HOST = 'YOUR_LOCAL_LAN_IP';

const DEFAULT_EMULATOR_API_URL = 'http://10.0.2.2:5000/api';
const UNCONFIGURED_PRODUCTION_SENTINEL = 'https://unconfigured-production-api.invalid/api';

const PRIVATE_OR_LOCAL_HOST_REGEX =
  /^(localhost|127\.0\.0\.1|10\.0\.2\.2|0\.0\.0\.0|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3})$/i;

export function getSocketUrl(apiBaseUrl: string): string {
  return apiBaseUrl.trim().replace(/\/+$/, '').replace(/\/api$/, '');
}

export function validateProductionApiUrl(rawUrl: string | undefined | null): {
  valid: boolean;
  normalizedUrl: string | null;
  error: string | null;
} {
  const trimmed = (rawUrl ?? '').trim().replace(/\/+$/, '');
  if (!trimmed) {
    return {
      valid: false,
      normalizedUrl: null,
      error:
        'Production API_BASE_URL is not configured. Rebuild release with -PSERPENTIS_API_URL=https://<your-api-host>/api.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      normalizedUrl: null,
      error: `Invalid production API_BASE_URL "${trimmed}". A valid https:// URL is required.`,
    };
  }

  if (parsed.protocol !== 'https:') {
    return {
      valid: false,
      normalizedUrl: null,
      error: `Insecure production API_BASE_URL "${trimmed}". Production builds require HTTPS.`,
    };
  }

  if (
    PRIVATE_OR_LOCAL_HOST_REGEX.test(parsed.hostname) ||
    parsed.hostname.includes('YOUR_LOCAL_LAN_IP')
  ) {
    return {
      valid: false,
      normalizedUrl: null,
      error: `Invalid production host "${parsed.hostname}". Production builds cannot point to local or LAN developer addresses.`,
    };
  }

  return {
    valid: true,
    normalizedUrl: trimmed,
    error: null,
  };
}

export function resolveEnvironmentConfig(options: {
  isDev: boolean;
  nativeApiBaseUrl?: string | null;
  devTarget?: DevTarget;
  devLanHost?: string;
}): EnvConfig {
  const nativeUrl = (options.nativeApiBaseUrl ?? '').trim().replace(/\/+$/, '');

  if (!options.isDev) {
    const check = validateProductionApiUrl(nativeUrl);
    if (!check.valid || !check.normalizedUrl) {
      return {
        API_BASE_URL: UNCONFIGURED_PRODUCTION_SENTINEL,
        BUILD_TARGET: 'production',
        IS_PRODUCTION: true,
        CONFIG_ERROR: check.error,
      };
    }

    return {
      API_BASE_URL: check.normalizedUrl,
      BUILD_TARGET: 'production',
      IS_PRODUCTION: true,
      CONFIG_ERROR: null,
    };
  }

  if (nativeUrl) {
    return {
      API_BASE_URL: nativeUrl,
      BUILD_TARGET: 'custom_dev',
      IS_PRODUCTION: false,
      CONFIG_ERROR: null,
    };
  }

  const devTarget = options.devTarget ?? DEV_TARGET;
  const devLanHost = (options.devLanHost ?? DEV_LAN_HOST).trim();

  if (devTarget === 'physical_device') {
    if (!devLanHost || devLanHost === 'YOUR_LOCAL_LAN_IP') {
      return {
        API_BASE_URL: DEFAULT_PRODUCTION_API_URL,
        BUILD_TARGET: 'physical_device',
        IS_PRODUCTION: false,
        CONFIG_ERROR:
          'Physical device DEV_LAN_HOST is not set. Pass -PSERPENTIS_API_URL=http://<LAN_IP>:5000/api or set DEV_LAN_HOST in src/config/env.ts.',
      };
    }
    return {
      API_BASE_URL: `http://${devLanHost}:5000/api`,
      BUILD_TARGET: 'physical_device',
      IS_PRODUCTION: false,
      CONFIG_ERROR: null,
    };
  }

  if (devTarget === 'emulator') {
    return {
      API_BASE_URL: DEFAULT_EMULATOR_API_URL,
      BUILD_TARGET: 'emulator',
      IS_PRODUCTION: false,
      CONFIG_ERROR: null,
    };
  }

  return {
    API_BASE_URL: DEFAULT_PRODUCTION_API_URL,
    BUILD_TARGET: 'remote',
    IS_PRODUCTION: false,
    CONFIG_ERROR: null,
  };
}

const nativeConfig = NativeModules?.SerpentisConfig as
  | { API_BASE_URL?: string; BUILD_TYPE?: string; IS_DEBUG?: boolean }
  | undefined;

const isDevRuntime = typeof __DEV__ !== 'undefined' ? __DEV__ : false;

const currentEnv: EnvConfig = resolveEnvironmentConfig({
  isDev: isDevRuntime,
  nativeApiBaseUrl: nativeConfig?.API_BASE_URL,
});

export const API_BASE_URL = currentEnv.API_BASE_URL;
export const BUILD_TARGET = currentEnv.BUILD_TARGET;
export const SOCKET_URL = getSocketUrl(currentEnv.API_BASE_URL);
export const ENV_CONFIG_ERROR = currentEnv.CONFIG_ERROR;
export const IS_PRODUCTION_BUILD = currentEnv.IS_PRODUCTION;

export default currentEnv;
