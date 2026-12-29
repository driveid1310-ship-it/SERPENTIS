import axios, {
  type AxiosError,
  type AxiosInstance,
  type InternalAxiosRequestConfig,
} from 'axios';
import { API_BASE_URL, ENV_CONFIG_ERROR } from './env';
import { getToken } from '../utils/storage';

/**
 * Reusable Axios singleton for all API calls in the app.
 *
 * 401 handling is done via a registrable callback (setUnauthorizedHandler)
 * rather than importing AuthContext directly, to avoid a circular
 * dependency between config/axios.ts and context/AuthContext.tsx.
 * AuthContext registers its own logout handler on mount.
 */

const axiosInstance: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});
type UnauthorizedHandler = () => void;

let unauthorizedHandler: UnauthorizedHandler | null = null;

export function setUnauthorizedHandler(
  handler: UnauthorizedHandler | null,
): void {
  unauthorizedHandler = handler;
}

export function triggerUnauthorizedHandler(): void {
  if (unauthorizedHandler) {
    unauthorizedHandler();
  }
}

axiosInstance.interceptors.request.use(
  async (config: InternalAxiosRequestConfig) => {
    if (ENV_CONFIG_ERROR) {
      throw new Error(ENV_CONFIG_ERROR);
    }

    const token = await getToken();

    if (token) {
      config.headers.set('Authorization', `Bearer ${token}`);
    }

    const isFormDataPayload =
      (typeof FormData !== 'undefined' && config.data instanceof FormData) ||
      Boolean(
        config.data &&
          typeof config.data === 'object' &&
          typeof (config.data as { getParts?: unknown }).getParts === 'function',
      );

    if (isFormDataPayload) {
      // Remove any preset Content-Type (including application/json or boundary-less
      // multipart/form-data) so React Native / OkHttp generates the exact boundary.
      config.headers.delete('Content-Type');
      config.transformRequest = [(data: unknown) => data];
    }

    return config;
  },
  (error: AxiosError) => Promise.reject(error),
);

export function getApiErrorMessage(
  error: unknown,
  fallback = 'Unable to connect to the SERPENTIS server. Please try again.',
): string {
  if (!error || typeof error !== 'object') {
    return fallback;
  }

  const errObj = error as AxiosError<{ message?: string }> & {
    userMessage?: string;
  };
  if (typeof errObj.userMessage === 'string' && errObj.userMessage.trim()) {
    return errObj.userMessage;
  }

  const status = errObj.response?.status;
  const headers = (errObj.response?.headers ?? {}) as Record<string, unknown>;
  const renderRouting = String(headers['x-render-routing'] ?? '').toLowerCase();
  const cfMitigated = String(headers['cf-mitigated'] ?? '').toLowerCase();
  const rawBody =
    typeof errObj.response?.data === 'string' ? errObj.response.data : '';

  if (
    status === 429 ||
    renderRouting.includes('hibernate') ||
    cfMitigated.includes('challenge')
  ) {
    return 'Server is waking from hibernation or temporarily rate-limited (HTTP 429). Wait 15–30 seconds and retry, or point debug builds to your local server.';
  }

  if (status === 503 && errObj.response?.data?.message) {
    return errObj.response.data.message;
  }

  if (rawBody.includes('<!DOCTYPE html') || rawBody.includes('challenges.cloudflare.com')) {
    return 'Remote host returned an upstream security challenge instead of API JSON. Verify backend hosting status or switch debug target to local server.';
  }

  if (errObj.code === 'ECONNABORTED' || errObj.code === 'ETIMEDOUT') {
    return 'Connection timed out while waiting for the server. If Render is cold-starting, wait a moment and tap Retry.';
  }

  const serverMsg =
    typeof errObj.response?.data === 'object' && errObj.response?.data
      ? errObj.response.data.message
      : undefined;
  if (typeof serverMsg === 'string' && serverMsg.trim()) {
    return serverMsg;
  }

  if (errObj.isAxiosError && !errObj.response) {
    return 'Network error: could not reach the SERPENTIS backend. Check your connection or local dev server URL.';
  }

  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }

  return fallback;
}

axiosInstance.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => {
    if (error.response?.status === 401 && unauthorizedHandler) {
      unauthorizedHandler();
    }

    (error as AxiosError & { userMessage?: string }).userMessage =
      getApiErrorMessage(error);

    return Promise.reject(error);
  },
);

export default axiosInstance;
