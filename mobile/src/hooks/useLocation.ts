import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, PermissionsAndroid, Platform } from 'react-native';
import Geolocation from '@react-native-community/geolocation';
import type {
  GeolocationError,
  GeolocationOptions,
  GeolocationResponse,
} from '@react-native-community/geolocation';
import type { GeoJSONPoint } from '../types/report';

export type LocationStatus = 'idle' | 'checking' | 'available' | 'unavailable';

export type LocationErrorType =
  | 'permission_denied'
  | 'permission_blocked'
  | 'services_disabled'
  | 'timeout'
  | 'invalid_coordinates'
  | 'unavailable';

export interface UseLocationOptions {
  watch?: boolean;
}

export interface UseLocationResult {
  location: GeoJSONPoint | null;
  status: LocationStatus;
  errorType: LocationErrorType | null;
  message: string | null;
  isWatching: boolean;
  canOpenSettings: boolean;
  requestLocation: () => void;
  clearLocation: () => void;
  openLocationSettings: () => void;
}

const PERMISSION_DENIED_MESSAGE =
  'Location permission was denied. Allow location access and tap Retry.';
const PERMISSION_BLOCKED_MESSAGE =
  'Location permission is disabled in Android settings. Open Settings to allow location access.';
const SERVICES_DISABLED_MESSAGE =
  'Device location services are off or unavailable. Turn on GPS/Location in Settings and try again.';
const TIMEOUT_MESSAGE =
  'Location request timed out. Move near a window or enable Wi-Fi/GPS location and try again.';
const INVALID_COORDINATES_MESSAGE =
  'Device returned invalid GPS coordinates. Please retry location lookup.';
const POSITION_UNAVAILABLE_MESSAGE =
  'Your current location could not be determined. Check that GPS/location services are enabled and try again.';

const ANDROID_COARSE_PERMISSION =
  PermissionsAndroid?.PERMISSIONS?.ACCESS_COARSE_LOCATION ??
  'android.permission.ACCESS_COARSE_LOCATION';
const ANDROID_FINE_PERMISSION =
  PermissionsAndroid?.PERMISSIONS?.ACCESS_FINE_LOCATION ??
  'android.permission.ACCESS_FINE_LOCATION';

const CACHED_POSITION_OPTIONS: GeolocationOptions = {
  enableHighAccuracy: false,
  timeout: 2500,
  maximumAge: 120000,
};

const HIGH_ACCURACY_POSITION_OPTIONS: GeolocationOptions = {
  enableHighAccuracy: true,
  timeout: 10000,
  maximumAge: 15000,
};

const NETWORK_FALLBACK_POSITION_OPTIONS: GeolocationOptions = {
  enableHighAccuracy: false,
  timeout: 7000,
  maximumAge: 300000,
};

const ANDROID_GPS_FALLBACK_OPTIONS: GeolocationOptions = {
  enableHighAccuracy: true,
  timeout: 4500,
  maximumAge: 300000,
};

const ANDROID_NETWORK_FALLBACK_OPTIONS: GeolocationOptions = {
  enableHighAccuracy: false,
  timeout: 4500,
  maximumAge: 300000,
};

const WATCH_POSITION_OPTIONS: GeolocationOptions = {
  enableHighAccuracy: true,
  distanceFilter: 25,
  interval: 10000,
  fastestInterval: 5000,
  maximumAge: 30000,
};

const ERROR_CODE_PERMISSION_DENIED = 1;
const ERROR_CODE_POSITION_UNAVAILABLE = 2;
const ERROR_CODE_TIMEOUT = 3;

type AndroidLocationProvider = 'playServices' | 'android';

let currentAndroidProvider: AndroidLocationProvider | null = null;

function setAndroidLocationProvider(provider: AndroidLocationProvider): void {
  if (Platform.OS !== 'android') {
    return;
  }

  if (currentAndroidProvider === provider) {
    return;
  }

  currentAndroidProvider = provider;
  if (typeof Geolocation.setRNConfiguration === 'function') {
    Geolocation.setRNConfiguration({
      skipPermissionRequests: true,
      locationProvider: provider,
    });
  }
}

export function resetLocationProviderStateForTests(): void {
  currentAndroidProvider = null;
}

export function isValidCoordinatePair(
  longitude: unknown,
  latitude: unknown,
): boolean {
  return (
    typeof longitude === 'number' &&
    typeof latitude === 'number' &&
    Number.isFinite(longitude) &&
    Number.isFinite(latitude) &&
    longitude >= -180 &&
    longitude <= 180 &&
    latitude >= -90 &&
    latitude <= 90
  );
}

export function toGeoJSONPoint(position: GeolocationResponse): GeoJSONPoint | null {
  const { latitude, longitude } = position.coords ?? {};
  if (!isValidCoordinatePair(longitude, latitude)) {
    return null;
  }
  return {
    type: 'Point',
    // GeoJSON coordinate order is [longitude, latitude].
    coordinates: [longitude, latitude],
  };
}

interface PermissionOutcome {
  granted: boolean;
  hasFine: boolean;
  blocked: boolean;
}

async function requestPlatformLocationPermission(): Promise<PermissionOutcome> {
  if (Platform.OS !== 'android') {
    return new Promise((resolve) => {
      Geolocation.requestAuthorization(
        () => resolve({ granted: true, hasFine: true, blocked: false }),
        (err) => {
          const msg = (err?.message ?? '').toLowerCase();
          const blocked = msg.includes('restricted') || msg.includes('never');
          resolve({ granted: false, hasFine: false, blocked });
        },
      );
    });
  }

  const checkFine = async () => {
    try {
      return await PermissionsAndroid.check(ANDROID_FINE_PERMISSION);
    } catch {
      return false;
    }
  };
  const checkCoarse = async () => {
    try {
      return await PermissionsAndroid.check(ANDROID_COARSE_PERMISSION);
    } catch {
      return false;
    }
  };

  if (await checkFine()) {
    return { granted: true, hasFine: true, blocked: false };
  }

  if (await checkCoarse()) {
    return { granted: true, hasFine: false, blocked: false };
  }

  const resultsGranted = PermissionsAndroid.RESULTS?.GRANTED ?? 'granted';
  const resultsNeverAskAgain =
    PermissionsAndroid.RESULTS?.NEVER_ASK_AGAIN ?? 'never_ask_again';

  if (typeof PermissionsAndroid.requestMultiple === 'function') {
    const statuses = await PermissionsAndroid.requestMultiple([
      ANDROID_FINE_PERMISSION,
      ANDROID_COARSE_PERMISSION,
    ]);
    const fineStatus = statuses?.[ANDROID_FINE_PERMISSION];
    const coarseStatus = statuses?.[ANDROID_COARSE_PERMISSION];

    if (fineStatus === resultsGranted) {
      return { granted: true, hasFine: true, blocked: false };
    }
    if (coarseStatus === resultsGranted) {
      return { granted: true, hasFine: false, blocked: false };
    }

    const blocked =
      fineStatus === resultsNeverAskAgain ||
      coarseStatus === resultsNeverAskAgain;
    return { granted: false, hasFine: false, blocked };
  }

  const fineResult = await PermissionsAndroid.request(ANDROID_FINE_PERMISSION);
  if (fineResult === resultsGranted) {
    return { granted: true, hasFine: true, blocked: false };
  }
  return {
    granted: false,
    hasFine: false,
    blocked: fineResult === resultsNeverAskAgain,
  };
}

function classifyPositionError(
  error: GeolocationError | null,
): { errorType: LocationErrorType; message: string } {
  if (!error) {
    return {
      errorType: 'unavailable',
      message: POSITION_UNAVAILABLE_MESSAGE,
    };
  }

  if (error.code === ERROR_CODE_PERMISSION_DENIED) {
    const lower = (error.message ?? '').toLowerCase();
    if (lower.includes('restricted') || lower.includes('never')) {
      return {
        errorType: 'permission_blocked',
        message: PERMISSION_BLOCKED_MESSAGE,
      };
    }
    return {
      errorType: 'permission_denied',
      message: PERMISSION_DENIED_MESSAGE,
    };
  }

  if (error.code === ERROR_CODE_POSITION_UNAVAILABLE) {
    const lower = (error.message ?? '').toLowerCase();
    // PlayServicesLocationManager emits "lastLocation" unavailability transiently when
    // FusedLocationProvider has no cached fix yet, even while GPS/Location services are ON.
    if (
      lower.includes('lastlocation') &&
      !lower.includes('settings') &&
      !lower.includes('no location provider')
    ) {
      return {
        errorType: 'unavailable',
        message: POSITION_UNAVAILABLE_MESSAGE,
      };
    }

    return {
      errorType: 'services_disabled',
      message: SERVICES_DISABLED_MESSAGE,
    };
  }

  if (error.code === ERROR_CODE_TIMEOUT) {
    return {
      errorType: 'timeout',
      message: TIMEOUT_MESSAGE,
    };
  }

  return {
    errorType: 'unavailable',
    message: error.message || POSITION_UNAVAILABLE_MESSAGE,
  };
}

function makeSyntheticError(
  code: number,
  message: string,
): GeolocationError {
  return {
    code,
    message,
    PERMISSION_DENIED: ERROR_CODE_PERMISSION_DENIED,
    POSITION_UNAVAILABLE: ERROR_CODE_POSITION_UNAVAILABLE,
    TIMEOUT: ERROR_CODE_TIMEOUT,
  };
}

export function useLocation(
  options: UseLocationOptions = {},
): UseLocationResult {
  const { watch = false } = options;

  const [location, setLocation] = useState<GeoJSONPoint | null>(null);
  const [status, setStatus] = useState<LocationStatus>('idle');
  const [errorType, setErrorType] = useState<LocationErrorType | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [isWatching, setIsWatching] = useState(false);

  const isMountedRef = useRef(true);
  const inFlightRef = useRef(false);
  const requestSeqRef = useRef(0);
  const watchIdRef = useRef<number | null>(null);
  const activeTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const shouldRetryOnForegroundRef = useRef(false);
  const requestLocationRef = useRef<() => void>(() => {});

  const clearTimers = useCallback(() => {
    activeTimersRef.current.forEach((timerId) => clearTimeout(timerId));
    activeTimersRef.current.clear();
  }, []);

  const stopWatching = useCallback(() => {
    if (watchIdRef.current !== null) {
      if (typeof Geolocation.clearWatch === 'function') {
        Geolocation.clearWatch(watchIdRef.current);
      }
      watchIdRef.current = null;
    }
    if (isMountedRef.current) {
      setIsWatching(false);
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    setAndroidLocationProvider('playServices');
    return () => {
      isMountedRef.current = false;
      requestSeqRef.current += 1;
      inFlightRef.current = false;
      shouldRetryOnForegroundRef.current = false;
      clearTimers();
      if (watchIdRef.current !== null) {
        if (typeof Geolocation.clearWatch === 'function') {
          Geolocation.clearWatch(watchIdRef.current);
        }
        watchIdRef.current = null;
      }
    };
  }, [clearTimers]);

  useEffect(() => {
    if (typeof AppState?.addEventListener !== 'function') {
      return;
    }

    const subscription = AppState.addEventListener('change', (nextState) => {
      if (
        nextState === 'active' &&
        shouldRetryOnForegroundRef.current &&
        !inFlightRef.current &&
        isMountedRef.current
      ) {
        shouldRetryOnForegroundRef.current = false;
        requestLocationRef.current();
      }
    });

    return () => {
      subscription?.remove?.();
    };
  }, []);

  const getSinglePosition = useCallback(
    (
      positionOptions: GeolocationOptions,
      seq: number,
    ): Promise<
      | { ok: true; point: GeoJSONPoint }
      | { ok: false; invalidCoordinates?: boolean; error: GeolocationError }
    > => {
      return new Promise((resolve) => {
        let settled = false;
        const safetyMs = (positionOptions.timeout ?? 15000) + 1500;

        const finish = (
          outcome:
            | { ok: true; point: GeoJSONPoint }
            | {
                ok: false;
                invalidCoordinates?: boolean;
                error: GeolocationError;
              },
        ) => {
          if (settled) {
            return;
          }
          settled = true;
          clearTimeout(timerId);
          activeTimersRef.current.delete(timerId);
          resolve(outcome);
        };

        // Guard against PlayServicesLocationManager ignoring native timeout on idle devices.
        const timerId = setTimeout(() => {
          finish({
            ok: false,
            error: makeSyntheticError(
              ERROR_CODE_TIMEOUT,
              'Location request timed out.',
            ),
          });
        }, safetyMs);
        activeTimersRef.current.add(timerId);

        try {
          Geolocation.getCurrentPosition(
            (position: GeolocationResponse) => {
              if (!isMountedRef.current || requestSeqRef.current !== seq) {
                finish({
                  ok: false,
                  error: makeSyntheticError(
                    ERROR_CODE_POSITION_UNAVAILABLE,
                    'Location request superseded.',
                  ),
                });
                return;
              }
              const point = toGeoJSONPoint(position);
              if (!point) {
                finish({
                  ok: false,
                  invalidCoordinates: true,
                  error: makeSyntheticError(
                    ERROR_CODE_POSITION_UNAVAILABLE,
                    INVALID_COORDINATES_MESSAGE,
                  ),
                });
                return;
              }
              finish({ ok: true, point });
            },
            (err: GeolocationError) => {
              finish({ ok: false, error: err });
            },
            positionOptions,
          );
        } catch {
          finish({
            ok: false,
            error: makeSyntheticError(
              ERROR_CODE_POSITION_UNAVAILABLE,
              POSITION_UNAVAILABLE_MESSAGE,
            ),
          });
        }
      });
    },
    [],
  );

  const startWatching = useCallback(
    (hasFine: boolean, seq: number) => {
      if (
        !watch ||
        !isMountedRef.current ||
        requestSeqRef.current !== seq ||
        typeof Geolocation.watchPosition !== 'function'
      ) {
        return;
      }

      stopWatching();
      const watchOptions: GeolocationOptions = {
        ...WATCH_POSITION_OPTIONS,
        enableHighAccuracy: hasFine,
      };

      const id = Geolocation.watchPosition(
        (position: GeolocationResponse) => {
          if (!isMountedRef.current || requestSeqRef.current !== seq) {
            return;
          }
          const point = toGeoJSONPoint(position);
          if (!point) {
            return;
          }
          setLocation(point);
          setStatus('available');
          setErrorType(null);
          setMessage(null);
        },
        () => {
          // Keep existing valid location marker on transient watcher glitches.
        },
        watchOptions,
      );

      watchIdRef.current = id;
      setIsWatching(true);
    },
    [stopWatching, watch],
  );

  const requestLocation = useCallback(() => {
    if (inFlightRef.current) {
      return;
    }

    inFlightRef.current = true;
    const seq = requestSeqRef.current + 1;
    requestSeqRef.current = seq;
    clearTimers();
    stopWatching();

    setStatus('checking');
    setErrorType(null);
    setMessage(null);

    const runPipeline = async () => {
      try {
        let permission: PermissionOutcome;
        try {
          permission = await requestPlatformLocationPermission();
        } catch {
          if (!isMountedRef.current || requestSeqRef.current !== seq) {
            return;
          }
          setLocation(null);
          setStatus('unavailable');
          setErrorType('permission_denied');
          setMessage(PERMISSION_DENIED_MESSAGE);
          return;
        }

        if (!isMountedRef.current || requestSeqRef.current !== seq) {
          return;
        }

        if (!permission.granted) {
          setLocation(null);
          setStatus('unavailable');
          setErrorType(
            permission.blocked ? 'permission_blocked' : 'permission_denied',
          );
          setMessage(
            permission.blocked
              ? PERMISSION_BLOCKED_MESSAGE
              : PERMISSION_DENIED_MESSAGE,
          );
          return;
        }

        setAndroidLocationProvider('playServices');

        // Step 1: Try recent cached / fused network fix immediately.
        const cachedAttempt = await getSinglePosition(
          CACHED_POSITION_OPTIONS,
          seq,
        );
        if (!isMountedRef.current || requestSeqRef.current !== seq) {
          return;
        }
        if (cachedAttempt.ok) {
          setLocation(cachedAttempt.point);
          setStatus('available');
          setErrorType(null);
          setMessage(null);
          startWatching(permission.hasFine, seq);
          return;
        }

        if (cachedAttempt.error.code === ERROR_CODE_PERMISSION_DENIED) {
          const classified = classifyPositionError(cachedAttempt.error);
          setLocation(null);
          setStatus('unavailable');
          setErrorType(classified.errorType);
          setMessage(classified.message);
          return;
        }

        let lastAttempt = cachedAttempt;
        let sawInvalidCoordinates = Boolean(cachedAttempt.invalidCoordinates);

        // Step 2: Try high-accuracy GPS when fine permission is granted.
        if (permission.hasFine) {
          const highAccuracyAttempt = await getSinglePosition(
            HIGH_ACCURACY_POSITION_OPTIONS,
            seq,
          );
          if (!isMountedRef.current || requestSeqRef.current !== seq) {
            return;
          }
          if (highAccuracyAttempt.ok) {
            setLocation(highAccuracyAttempt.point);
            setStatus('available');
            setErrorType(null);
            setMessage(null);
            startWatching(permission.hasFine, seq);
            return;
          }

          lastAttempt = highAccuracyAttempt;
          sawInvalidCoordinates =
            sawInvalidCoordinates ||
            Boolean(highAccuracyAttempt.invalidCoordinates);
          if (highAccuracyAttempt.error.code === ERROR_CODE_PERMISSION_DENIED) {
            const classified = classifyPositionError(highAccuracyAttempt.error);
            setLocation(null);
            setStatus('unavailable');
            setErrorType(classified.errorType);
            setMessage(classified.message);
            return;
          }
        }

        // Step 3: Network / balanced fallback & broader cached window.
        const fallbackAttempt = await getSinglePosition(
          NETWORK_FALLBACK_POSITION_OPTIONS,
          seq,
        );
        if (!isMountedRef.current || requestSeqRef.current !== seq) {
          return;
        }
        if (fallbackAttempt.ok) {
          setLocation(fallbackAttempt.point);
          setStatus('available');
          setErrorType(null);
          setMessage(null);
          startWatching(permission.hasFine, seq);
          return;
        }

        sawInvalidCoordinates =
          sawInvalidCoordinates || Boolean(fallbackAttempt.invalidCoordinates);
        if (fallbackAttempt.error.code === ERROR_CODE_PERMISSION_DENIED) {
          const classified = classifyPositionError(fallbackAttempt.error);
          setLocation(null);
          setStatus('unavailable');
          setErrorType(classified.errorType);
          setMessage(classified.message);
          return;
        }

        let finalError =
          fallbackAttempt.error.code === ERROR_CODE_TIMEOUT ||
          lastAttempt.error.code !== ERROR_CODE_TIMEOUT
            ? fallbackAttempt.error
            : lastAttempt.error;

        // Step 4: On Android, fall back from Play Services FusedLocationProvider to
        // native LocationManager ("android") if Play Services timed out or failed.
        // This rescues emulators without warmed Play Services and devices with
        // Google Location Accuracy disabled.
        if (Platform.OS === 'android') {
          setAndroidLocationProvider('android');

          if (permission.hasFine) {
            const androidGpsAttempt = await getSinglePosition(
              ANDROID_GPS_FALLBACK_OPTIONS,
              seq,
            );
            if (!isMountedRef.current || requestSeqRef.current !== seq) {
              return;
            }
            if (androidGpsAttempt.ok) {
              setLocation(androidGpsAttempt.point);
              setStatus('available');
              setErrorType(null);
              setMessage(null);
              startWatching(permission.hasFine, seq);
              return;
            }
            sawInvalidCoordinates =
              sawInvalidCoordinates ||
              Boolean(androidGpsAttempt.invalidCoordinates);
            if (androidGpsAttempt.error.code === ERROR_CODE_PERMISSION_DENIED) {
              const classified = classifyPositionError(androidGpsAttempt.error);
              setLocation(null);
              setStatus('unavailable');
              setErrorType(classified.errorType);
              setMessage(classified.message);
              return;
            }
            finalError = androidGpsAttempt.error;
          }

          const androidNetAttempt = await getSinglePosition(
            ANDROID_NETWORK_FALLBACK_OPTIONS,
            seq,
          );
          if (!isMountedRef.current || requestSeqRef.current !== seq) {
            return;
          }
          if (androidNetAttempt.ok) {
            setLocation(androidNetAttempt.point);
            setStatus('available');
            setErrorType(null);
            setMessage(null);
            startWatching(permission.hasFine, seq);
            return;
          }
          sawInvalidCoordinates =
            sawInvalidCoordinates ||
            Boolean(androidNetAttempt.invalidCoordinates);
          if (androidNetAttempt.error.code === ERROR_CODE_PERMISSION_DENIED) {
            const classified = classifyPositionError(androidNetAttempt.error);
            setLocation(null);
            setStatus('unavailable');
            setErrorType(classified.errorType);
            setMessage(classified.message);
            return;
          }

          finalError =
            androidNetAttempt.error.code === ERROR_CODE_TIMEOUT ||
            finalError.code !== ERROR_CODE_TIMEOUT
              ? androidNetAttempt.error
              : finalError;
        }

        if (sawInvalidCoordinates) {
          setLocation(null);
          setStatus('unavailable');
          setErrorType('invalid_coordinates');
          setMessage(INVALID_COORDINATES_MESSAGE);
          return;
        }

        const classified = classifyPositionError(finalError);
        if (
          classified.errorType === 'services_disabled' ||
          classified.errorType === 'permission_denied' ||
          classified.errorType === 'permission_blocked'
        ) {
          setLocation(null);
        }
        setStatus('unavailable');
        setErrorType(classified.errorType);
        setMessage(classified.message);
      } catch {
        if (!isMountedRef.current || requestSeqRef.current !== seq) {
          return;
        }
        setStatus('unavailable');
        setErrorType('unavailable');
        setMessage(POSITION_UNAVAILABLE_MESSAGE);
      } finally {
        if (requestSeqRef.current === seq) {
          inFlightRef.current = false;
        }
      }
    };

    runPipeline();
  }, [clearTimers, getSinglePosition, startWatching, stopWatching]);

  requestLocationRef.current = requestLocation;

  const clearLocation = useCallback(() => {
    requestSeqRef.current += 1;
    inFlightRef.current = false;
    shouldRetryOnForegroundRef.current = false;
    clearTimers();
    stopWatching();
    setLocation(null);
    setStatus('idle');
    setErrorType(null);
    setMessage(null);
  }, [clearTimers, stopWatching]);

  const openLocationSettings = useCallback(() => {
    shouldRetryOnForegroundRef.current = true;
    if (typeof Linking.openSettings === 'function') {
      Linking.openSettings().catch(() => {});
      return;
    }
    Linking.openURL('app-settings:').catch(() => {});
  }, []);

  const canOpenSettings =
    errorType === 'permission_blocked' || errorType === 'services_disabled';

  return {
    location,
    status,
    errorType,
    message,
    isWatching,
    canOpenSettings,
    requestLocation,
    clearLocation,
    openLocationSettings,
  };
}

export default useLocation;
