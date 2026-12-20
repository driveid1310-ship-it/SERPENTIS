import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { AppState, Linking, PermissionsAndroid, Platform } from 'react-native';

const mockSetRNConfiguration = jest.fn();
const mockRequestAuthorization = jest.fn();
const mockGetCurrentPosition = jest.fn();
const mockWatchPosition = jest.fn();
const mockClearWatch = jest.fn();

jest.mock('@react-native-community/geolocation', () => ({
  __esModule: true,
  default: {
    setRNConfiguration: (...args: unknown[]) => mockSetRNConfiguration(...args),
    requestAuthorization: (...args: unknown[]) => mockRequestAuthorization(...args),
    getCurrentPosition: (...args: unknown[]) => mockGetCurrentPosition(...args),
    watchPosition: (...args: unknown[]) => mockWatchPosition(...args),
    clearWatch: (...args: unknown[]) => mockClearWatch(...args),
  },
}));

const mockGetNearbyPublicServicesRequest = jest.fn();
const mockGetAllPublicServicesRequest = jest.fn();
const mockGetPublicServicesByCategoryRequest = jest.fn();

jest.mock('../src/api/publicServices', () => ({
  getNearbyPublicServicesRequest: (...args: unknown[]) =>
    mockGetNearbyPublicServicesRequest(...args),
  getAllPublicServicesRequest: (...args: unknown[]) =>
    mockGetAllPublicServicesRequest(...args),
  getPublicServicesByCategoryRequest: (...args: unknown[]) =>
    mockGetPublicServicesByCategoryRequest(...args),
}));

const mockGetNearbyReportsRequest = jest.fn();

jest.mock('../src/api/reports', () => ({
  getNearbyReportsRequest: (...args: unknown[]) =>
    mockGetNearbyReportsRequest(...args),
}));

import {
  isValidCoordinatePair,
  resetLocationProviderStateForTests,
  useLocation,
  type UseLocationResult,
} from '../src/hooks/useLocation';
import { usePlaces } from '../src/hooks/usePlaces';
import { useNearbyReports } from '../src/hooks/useNearbyReports';
import { fetchNearbyReports } from '../src/services/reportService';
import type { GeoJSONPoint } from '../src/types/report';

function renderHook<T>(useHook: () => T) {
  let latestValue!: T;
  function Harness() {
    latestValue = useHook();
    return null;
  }

  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(<Harness />);
  });

  return {
    get current() {
      return latestValue;
    },
    rerender(nextUseHook: () => T) {
      function NextHarness() {
        latestValue = nextUseHook();
        return null;
      }
      act(() => {
        renderer.update(<NextHarness />);
      });
    },
    unmount() {
      act(() => {
        renderer.unmount();
      });
    },
  };
}

function makePosition(latitude: number, longitude: number) {
  return {
    coords: {
      latitude,
      longitude,
      altitude: null,
      accuracy: 15,
      altitudeAccuracy: null,
      heading: null,
      speed: null,
    },
    timestamp: Date.now(),
  };
}

function makeError(code: number, message: string) {
  return {
    code,
    message,
    PERMISSION_DENIED: 1,
    POSITION_UNAVAILABLE: 2,
    TIMEOUT: 3,
  };
}

async function flushMicrotasks(ticks = 6) {
  for (let i = 0; i < ticks; i += 1) {
    await Promise.resolve();
  }
}

describe('Android Location Hook & Nearby Places Integration', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetLocationProviderStateForTests();
    (Platform as { OS: string }).OS = 'android';
    (PermissionsAndroid.check as jest.Mock).mockResolvedValue(false);
    (PermissionsAndroid.requestMultiple as jest.Mock).mockResolvedValue({
      [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION]:
        PermissionsAndroid.RESULTS.GRANTED,
      [PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION]:
        PermissionsAndroid.RESULTS.GRANTED,
    });
    mockWatchPosition.mockReturnValue(42);
  });

  it('validates finite coordinate ranges cleanly', () => {
    expect(isValidCoordinatePair(72.8777, 19.076)).toBe(true);
    expect(isValidCoordinatePair(-180, -90)).toBe(true);
    expect(isValidCoordinatePair(180, 90)).toBe(true);
    expect(isValidCoordinatePair(NaN, 19.076)).toBe(false);
    expect(isValidCoordinatePair(72.8777, Infinity)).toBe(false);
    expect(isValidCoordinatePair(181, 19.076)).toBe(false);
    expect(isValidCoordinatePair(72.8777, -91)).toBe(false);
    expect(isValidCoordinatePair('72.87', 19.07)).toBe(false);
  });

  it('handles permission denied without calling geolocation or fabricating coordinates', async () => {
    (PermissionsAndroid.requestMultiple as jest.Mock).mockResolvedValue({
      [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION]:
        PermissionsAndroid.RESULTS.DENIED,
      [PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION]:
        PermissionsAndroid.RESULTS.DENIED,
    });

    const hook = renderHook<UseLocationResult>(() => useLocation());
    await act(async () => {
      hook.current.requestLocation();
      await flushMicrotasks();
    });

    expect(hook.current.status).toBe('unavailable');
    expect(hook.current.errorType).toBe('permission_denied');
    expect(hook.current.canOpenSettings).toBe(false);
    expect(hook.current.location).toBeNull();
    expect(mockGetCurrentPosition).not.toHaveBeenCalled();
    hook.unmount();
  });

  it('handles permanently denied permission (NEVER_ASK_AGAIN) and opens settings', async () => {
    (PermissionsAndroid.requestMultiple as jest.Mock).mockResolvedValue({
      [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION]:
        PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN,
      [PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION]:
        PermissionsAndroid.RESULTS.DENIED,
    });

    const hook = renderHook<UseLocationResult>(() => useLocation());
    await act(async () => {
      hook.current.requestLocation();
      await flushMicrotasks();
    });

    expect(hook.current.status).toBe('unavailable');
    expect(hook.current.errorType).toBe('permission_blocked');
    expect(hook.current.canOpenSettings).toBe(true);
    expect(hook.current.location).toBeNull();

    act(() => {
      hook.current.openLocationSettings();
    });
    expect(Linking.openSettings).toHaveBeenCalled();
    hook.unmount();
  });

  it('succeeds when permission is granted via fast cached location first', async () => {
    (PermissionsAndroid.check as jest.Mock).mockResolvedValue(true);
    mockGetCurrentPosition.mockImplementationOnce((success, _err, opts) => {
      expect(opts.maximumAge).toBe(120000);
      expect(opts.enableHighAccuracy).toBe(false);
      success(makePosition(19.076, 72.8777));
    });

    const hook = renderHook<UseLocationResult>(() => useLocation());
    await act(async () => {
      hook.current.requestLocation();
      await flushMicrotasks();
    });

    expect(hook.current.status).toBe('available');
    expect(hook.current.errorType).toBeNull();
    expect(hook.current.message).toBeNull();
    expect(hook.current.location).toEqual({
      type: 'Point',
      coordinates: [72.8777, 19.076],
    });
    expect(mockGetCurrentPosition).toHaveBeenCalledTimes(1);
    hook.unmount();
  });

  it('falls back to network/cached location when high-accuracy GPS times out', async () => {
    (PermissionsAndroid.check as jest.Mock).mockResolvedValue(true);

    mockGetCurrentPosition
      // Step 1: fast recent cache miss
      .mockImplementationOnce((_s, error) => {
        error(makeError(2, 'No cached fix'));
      })
      // Step 2: high-accuracy GPS timeout indoors
      .mockImplementationOnce((_s, error, opts) => {
        expect(opts.enableHighAccuracy).toBe(true);
        error(makeError(3, 'Location request timed out'));
      })
      // Step 3: network/balanced fallback succeeds
      .mockImplementationOnce((success, _e, opts) => {
        expect(opts.enableHighAccuracy).toBe(false);
        expect(opts.maximumAge).toBe(300000);
        success(makePosition(18.5204, 73.8567));
      });

    const hook = renderHook<UseLocationResult>(() => useLocation());
    await act(async () => {
      hook.current.requestLocation();
      await flushMicrotasks(10);
    });

    expect(mockGetCurrentPosition).toHaveBeenCalledTimes(3);
    expect(hook.current.status).toBe('available');
    expect(hook.current.location).toEqual({
      type: 'Point',
      coordinates: [73.8567, 18.5204],
    });
    hook.unmount();
  });

  it('supports approximate (COARSE-only) grant cleanly without requiring fine GPS', async () => {
    (PermissionsAndroid.requestMultiple as jest.Mock).mockResolvedValue({
      [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION]:
        PermissionsAndroid.RESULTS.DENIED,
      [PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION]:
        PermissionsAndroid.RESULTS.GRANTED,
    });

    mockGetCurrentPosition
      .mockImplementationOnce((_s, error) => {
        error(makeError(2, 'No cached fix'));
      })
      .mockImplementationOnce((success, _e, opts) => {
        expect(opts.enableHighAccuracy).toBe(false);
        success(makePosition(12.9716, 77.5946));
      });

    const hook = renderHook<UseLocationResult>(() => useLocation());
    await act(async () => {
      hook.current.requestLocation();
      await flushMicrotasks(10);
    });

    expect(mockGetCurrentPosition).toHaveBeenCalledTimes(2);
    expect(hook.current.status).toBe('available');
    expect(hook.current.location).toEqual({
      type: 'Point',
      coordinates: [77.5946, 12.9716],
    });
    hook.unmount();
  });

  it('reports timeout error state cleanly when all location attempts time out', async () => {
    (PermissionsAndroid.check as jest.Mock).mockResolvedValue(true);
    mockGetCurrentPosition.mockImplementation((_s, error) => {
      error(makeError(3, 'Location request timed out'));
    });

    const hook = renderHook<UseLocationResult>(() => useLocation());
    await act(async () => {
      hook.current.requestLocation();
      await flushMicrotasks(10);
    });

    expect(hook.current.status).toBe('unavailable');
    expect(hook.current.errorType).toBe('timeout');
    expect(hook.current.message).toContain('timed out');
    expect(hook.current.location).toBeNull();
    hook.unmount();
  });

  it('reports services_disabled when device GPS and network providers are off', async () => {
    (PermissionsAndroid.check as jest.Mock).mockResolvedValue(true);
    mockGetCurrentPosition.mockImplementation((_s, error) => {
      error(makeError(2, 'No location provider available.'));
    });

    const hook = renderHook<UseLocationResult>(() => useLocation());
    await act(async () => {
      hook.current.requestLocation();
      await flushMicrotasks(10);
    });

    expect(hook.current.status).toBe('unavailable');
    expect(hook.current.errorType).toBe('services_disabled');
    expect(hook.current.canOpenSettings).toBe(true);
    expect(hook.current.location).toBeNull();
    hook.unmount();
  });

  it('rejects invalid NaN or out-of-range coordinates returned by device', async () => {
    (PermissionsAndroid.check as jest.Mock).mockResolvedValue(true);
    mockGetCurrentPosition.mockImplementation((success) => {
      success(makePosition(95.5, 220));
    });

    const hook = renderHook<UseLocationResult>(() => useLocation());
    await act(async () => {
      hook.current.requestLocation();
      await flushMicrotasks(10);
    });

    expect(hook.current.status).toBe('unavailable');
    expect(hook.current.errorType).toBe('invalid_coordinates');
    expect(hook.current.location).toBeNull();
    hook.unmount();
  });

  it('watches live location updates when watch=true and clears watch on unmount', async () => {
    (PermissionsAndroid.check as jest.Mock).mockResolvedValue(true);
    mockGetCurrentPosition.mockImplementationOnce((success) => {
      success(makePosition(19.076, 72.8777));
    });

    let watchCallback: ((pos: ReturnType<typeof makePosition>) => void) | null =
      null;
    mockWatchPosition.mockImplementationOnce((success) => {
      watchCallback = success;
      return 99;
    });

    const hook = renderHook<UseLocationResult>(() =>
      useLocation({ watch: true }),
    );
    await act(async () => {
      hook.current.requestLocation();
      await flushMicrotasks(8);
    });

    expect(hook.current.isWatching).toBe(true);
    expect(mockWatchPosition).toHaveBeenCalledTimes(1);

    act(() => {
      watchCallback?.(makePosition(19.082, 72.885));
    });

    expect(hook.current.location).toEqual({
      type: 'Point',
      coordinates: [72.885, 19.082],
    });

    hook.unmount();
    expect(mockClearWatch).toHaveBeenCalledWith(99);
  });

  it('triggers nearby-place and nearby-report API requests only after valid coordinates arrive', async () => {
    mockGetNearbyPublicServicesRequest.mockResolvedValue({
      success: true,
      data: {
        services: [
          {
            _id: 'svc-1',
            name: 'City Civil Hospital',
            category: 'hospital',
            address: 'Station Road',
            location: { type: 'Point', coordinates: [72.88, 19.08] },
            isEmergency: true,
          },
        ],
        pagination: { page: 1, limit: 50, total: 1, totalPages: 1 },
      },
    });
    mockGetNearbyReportsRequest.mockResolvedValue({
      success: true,
      data: { reports: [] },
    });

    let currentLoc: GeoJSONPoint | null = null;
    const placesHook = renderHook(() =>
      usePlaces(null, { location: currentLoc, nearbyOnly: true }),
    );
    const reportsHook = renderHook(() => useNearbyReports(currentLoc));

    await act(async () => {
      await flushMicrotasks();
    });

    expect(placesHook.current.status).toBe('idle');
    expect(mockGetNearbyPublicServicesRequest).not.toHaveBeenCalled();
    expect(mockGetAllPublicServicesRequest).not.toHaveBeenCalled();
    expect(mockGetNearbyReportsRequest).not.toHaveBeenCalled();

    currentLoc = { type: 'Point', coordinates: [72.8777, 19.076] };
    await act(async () => {
      placesHook.rerender(() =>
        usePlaces(null, { location: currentLoc, nearbyOnly: true }),
      );
      reportsHook.rerender(() => useNearbyReports(currentLoc));
      await flushMicrotasks();
    });

    expect(mockGetNearbyPublicServicesRequest).toHaveBeenCalledWith({
      lng: 72.8777,
      lat: 19.076,
      distance: 5000,
      limit: 50,
    });
    expect(mockGetNearbyReportsRequest).toHaveBeenCalledWith({
      lng: 72.8777,
      lat: 19.076,
      distance: 5000,
    });
    expect(placesHook.current.status).toBe('success');
    expect(placesHook.current.services).toHaveLength(1);
    expect(reportsHook.current.status).toBe('empty');

    placesHook.unmount();
    reportsHook.unmount();
  });

  it('falls back to native Android LocationManager when Play Services times out or fails', async () => {
    (PermissionsAndroid.check as jest.Mock).mockResolvedValue(true);

    mockGetCurrentPosition
      // Play Services Step 1 (cached) fails transiently
      .mockImplementationOnce((_s, error) => {
        error(makeError(2, 'Location not available (FusedLocationProvider/lastLocation).'));
      })
      // Play Services Step 2 (high accuracy) times out
      .mockImplementationOnce((_s, error) => {
        error(makeError(3, 'Location request timed out'));
      })
      // Play Services Step 3 (network) times out
      .mockImplementationOnce((_s, error) => {
        error(makeError(3, 'Location request timed out'));
      })
      // Native Android LocationManager fallback succeeds immediately
      .mockImplementationOnce((success) => {
        success(makePosition(19.1668, 73.2355));
      });

    const hook = renderHook<UseLocationResult>(() => useLocation({ watch: true }));
    await act(async () => {
      hook.current.requestLocation();
      await flushMicrotasks(14);
    });

    expect(mockSetRNConfiguration).toHaveBeenCalledWith({
      skipPermissionRequests: true,
      locationProvider: 'playServices',
    });
    expect(mockSetRNConfiguration).toHaveBeenCalledWith({
      skipPermissionRequests: true,
      locationProvider: 'android',
    });
    expect(hook.current.status).toBe('available');
    expect(hook.current.location).toEqual({
      type: 'Point',
      coordinates: [73.2355, 19.1668],
    });
    expect(mockWatchPosition).toHaveBeenCalledTimes(1);
    hook.unmount();
  });

  it('prevents indefinite loading via safety timeout when native geolocation never responds', async () => {
    jest.useFakeTimers();
    try {
      (PermissionsAndroid.check as jest.Mock).mockResolvedValue(true);
      // Simulate native module silently hanging without invoking success or error
      mockGetCurrentPosition.mockImplementation(() => undefined);

      const hook = renderHook<UseLocationResult>(() => useLocation());
      act(() => {
        hook.current.requestLocation();
      });

      expect(hook.current.status).toBe('checking');

      // Advance past all bounded attempt timeouts + safety buffers
      for (let i = 0; i < 6; i += 1) {
        await act(async () => {
          jest.advanceTimersByTime(15000);
          await flushMicrotasks();
        });
      }

      expect(hook.current.status).toBe('unavailable');
      expect(hook.current.errorType).toBe('timeout');
      expect(hook.current.location).toBeNull();
      hook.unmount();
    } finally {
      jest.useRealTimers();
    }
  });

  it('automatically retries location when returning from Android Settings and clears stale coordinates on denial', async () => {
    let appStateListener: ((state: string) => void) | null = null;
    (AppState.addEventListener as jest.Mock).mockImplementation((_ev, cb) => {
      appStateListener = cb;
      return { remove: jest.fn() };
    });

    // First acquire a valid location
    (PermissionsAndroid.check as jest.Mock).mockResolvedValue(true);
    mockGetCurrentPosition.mockImplementationOnce((success) => {
      success(makePosition(19.1668, 73.2355));
    });

    const hook = renderHook<UseLocationResult>(() => useLocation());
    await act(async () => {
      hook.current.requestLocation();
      await flushMicrotasks();
    });
    expect(hook.current.location).not.toBeNull();

    // Simulate permission revoked before user retries -> stale location cleared
    (PermissionsAndroid.check as jest.Mock).mockResolvedValue(false);
    (PermissionsAndroid.requestMultiple as jest.Mock).mockResolvedValue({
      [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION]:
        PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN,
      [PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION]:
        PermissionsAndroid.RESULTS.DENIED,
    });

    await act(async () => {
      hook.current.requestLocation();
      await flushMicrotasks();
    });
    expect(hook.current.status).toBe('unavailable');
    expect(hook.current.errorType).toBe('permission_blocked');
    expect(hook.current.location).toBeNull();

    // User opens Settings, grants permission, and returns to foreground
    act(() => {
      hook.current.openLocationSettings();
    });
    (PermissionsAndroid.check as jest.Mock).mockResolvedValue(true);
    mockGetCurrentPosition.mockImplementationOnce((success) => {
      success(makePosition(19.17, 73.24));
    });

    await act(async () => {
      appStateListener?.('active');
      await flushMicrotasks();
    });

    expect(hook.current.status).toBe('available');
    expect(hook.current.location).toEqual({
      type: 'Point',
      coordinates: [73.24, 19.17],
    });
    hook.unmount();
  });

  it('rejects out-of-range coordinates in fetchNearbyReports before making API requests', async () => {
    await expect(fetchNearbyReports(250, 19.1, 5000)).rejects.toThrow(
      'Valid GPS coordinates are required.',
    );
    await expect(fetchNearbyReports(73.2, Number.NaN, 5000)).rejects.toThrow(
      'Valid GPS coordinates are required.',
    );
    expect(mockGetNearbyReportsRequest).not.toHaveBeenCalled();
  });
});
