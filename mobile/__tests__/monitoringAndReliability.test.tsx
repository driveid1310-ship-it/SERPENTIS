import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { Alert } from 'react-native';
import { ThemeProvider } from '../src/context/ThemeContext';
import { CityProvider } from '../src/context/CityContext';
import EnvironmentalMonitoringScreen from '../src/screens/EnvironmentalMonitoringScreen';
import ThemeScreen from '../src/screens/ThemeScreen';
import BadgesScreen from '../src/screens/BadgesScreen';
import { getApiErrorMessage } from '../src/config/axios';
import * as envApi from '../src/api/environment';
import * as usersApi from '../src/api/users';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
}));

const mockUseLocation = jest.fn();
jest.mock('../src/hooks/useLocation', () => ({
  useLocation: () => mockUseLocation(),
}));

jest.mock('../src/api/environment', () => ({
  getMonitoringOverviewRequest: jest.fn(),
  submitEnvironmentalReadingRequest: jest.fn(),
}));

jest.mock('../src/api/users', () => ({
  getMyBadgesRequest: jest.fn(),
}));

const SAMPLE_MONITORING_DATA = {
  noise: {
    dataNote: 'Community estimates separated from CPCB sensors',
    avgCalibratedDb: null,
    citizenEstimateCount: 2,
    avgCitizenEstimateDb: 68,
    noiseComplaintsCount: 1,
  },
  waterQuality: {
    dataNote: 'Citizen field pH/TDS logs',
    readingsCount: 3,
    suspectedContaminationReportsCount: 1,
  },
  greenCover: {
    spacesCount: 1,
    spaces: [{ _id: 'g1', name: 'Badlapur Hill Park', category: 'park' }],
  },
  wasteMonitoring: {
    totalReports: 4,
    unresolvedHotspots: 2,
    cleanupResolvedCount: 2,
  },
  waterlogging: {
    reportsCount: 1,
  },
};

const flushMicrotasks = async (cycles = 8) => {
  for (let i = 0; i < cycles; i += 1) {
    await Promise.resolve();
  }
};

describe('SERPENTIS Monitoring GPS, Reliability & Navigation Integration', () => {
  const mockNav = { goBack: jest.fn(), navigate: jest.fn() } as any;
  const mockRoute = { key: 't', name: 'EnvironmentalMonitoring' } as any;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    (envApi.getMonitoringOverviewRequest as jest.Mock).mockResolvedValue({
      success: true,
      data: SAMPLE_MONITORING_DATA,
    });
    (envApi.submitEnvironmentalReadingRequest as jest.Mock).mockResolvedValue({
      success: true,
      data: {},
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('requests GPS on mount and submits exact device coordinates when granted', async () => {
    const requestLocation = jest.fn();
    mockUseLocation.mockReturnValue({
      location: { type: 'Point', coordinates: [73.24123, 19.17123] },
      status: 'available',
      errorType: null,
      message: null,
      isWatching: false,
      canOpenSettings: false,
      requestLocation,
      clearLocation: jest.fn(),
      openLocationSettings: jest.fn(),
    });

    let tree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <ThemeProvider>
          <CityProvider>
            <EnvironmentalMonitoringScreen navigation={mockNav} route={mockRoute} />
          </CityProvider>
        </ThemeProvider>,
      );
      await flushMicrotasks();
    });

    expect(requestLocation).toHaveBeenCalled();
    const json = JSON.stringify(tree!.toJSON());
    expect(json).toContain('19.17123');
    expect(json).toContain('73.24123');

    const input = tree!.root.findByProps({ label: 'Measured / Estimated Value' });
    await act(async () => {
      input.props.onChangeText('72');
      await flushMicrotasks();
    });

    const submitBtn = tree!.root.findByProps({ label: 'Submit Citizen Observation' });
    await act(async () => {
      await submitBtn.props.onPress();
      await flushMicrotasks();
    });

    expect(envApi.submitEnvironmentalReadingRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        metricName: 'noise-db',
        numericValue: 72,
        latitude: 19.17123,
        longitude: 73.24123,
      }),
    );
  });

  it.each([
    {
      caseName: 'permission_denied',
      errorType: 'permission_denied',
      message: 'Location permission was denied. Allow location access or retry.',
      canOpenSettings: false,
    },
    {
      caseName: 'permission_blocked',
      errorType: 'permission_blocked',
      message: 'Location permission is blocked in Android Settings.',
      canOpenSettings: true,
    },
    {
      caseName: 'services_disabled',
      errorType: 'services_disabled',
      message: 'Device GPS is turned off. Turn on Location services.',
      canOpenSettings: true,
    },
    {
      caseName: 'timeout',
      errorType: 'timeout',
      message: 'GPS request timed out. Move to clearer sky and retry.',
      canOpenSettings: false,
    },
    {
      caseName: 'unavailable',
      errorType: 'unavailable',
      message: 'GPS coordinates unavailable right now.',
      canOpenSettings: false,
    },
  ])(
    'refuses silent city-center fallback and supports Retry/Settings for $caseName',
    async ({ errorType, message, canOpenSettings }) => {
      const requestLocation = jest.fn();
      const openLocationSettings = jest.fn();
      mockUseLocation.mockReturnValue({
        location: null,
        status: 'unavailable',
        errorType,
        message,
        isWatching: false,
        canOpenSettings,
        requestLocation,
        clearLocation: jest.fn(),
        openLocationSettings,
      });

      let tree: ReactTestRenderer.ReactTestRenderer;
      await act(async () => {
        tree = ReactTestRenderer.create(
          <ThemeProvider>
            <CityProvider>
              <EnvironmentalMonitoringScreen navigation={mockNav} route={mockRoute} />
            </CityProvider>
          </ThemeProvider>,
        );
        await flushMicrotasks();
      });

      const rendered = JSON.stringify(tree!.toJSON());
      expect(rendered).toContain(message);

      // Retry button triggers requestLocation again
      const retryBtn = tree!.root.findByProps({ label: 'Use Current Location' });
      await act(async () => {
        retryBtn.props.onPress();
      });
      expect(requestLocation).toHaveBeenCalledTimes(2);

      // Settings button present iff canOpenSettings
      if (canOpenSettings) {
        const settingsBtn = tree!.root.findByProps({ label: 'Settings' });
        act(() => {
          settingsBtn.props.onPress();
        });
        expect(openLocationSettings).toHaveBeenCalled();
      }

      // Entering value without GPS MUST NOT submit city-center coordinates
      const input = tree!.root.findByProps({ label: 'Measured / Estimated Value' });
      await act(async () => {
        input.props.onChangeText('65');
      });
      const submitBtn = tree!.root.findByProps({ label: 'Submit Citizen Observation' });
      await act(async () => {
        await submitBtn.props.onPress();
      });
      expect(envApi.submitEnvironmentalReadingRequest).not.toHaveBeenCalled();
      expect(Alert.alert).toHaveBeenCalledWith(
        'GPS Location Required',
        expect.stringContaining(message),
      );
    },
  );

  it('normalizes Render 429 hibernation, Cloudflare HTML challenge, and timeouts cleanly', () => {
    const render429Msg = getApiErrorMessage({
      isAxiosError: true,
      response: {
        status: 429,
        headers: { 'x-render-routing': 'hibernate-rate-limited' },
        data: 'Too Many Requests',
      },
    });
    expect(render429Msg).toContain('HTTP 429');

    const cfMsg = getApiErrorMessage({
      isAxiosError: true,
      response: {
        status: 403,
        headers: {},
        data: '<!DOCTYPE html><html><script src="https://challenges.cloudflare.com"></script></html>',
      },
    });
    expect(cfMsg).not.toContain('<!DOCTYPE html');
    expect(cfMsg).toContain('security challenge');

    const timeoutMsg = getApiErrorMessage({
      isAxiosError: true,
      code: 'ECONNABORTED',
    });
    expect(timeoutMsg).toContain('timed out');
  });

  it('exposes DesignShowcaseScreen cleanly from ThemeScreen', async () => {
    let tree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <ThemeProvider>
          <ThemeScreen
            navigation={mockNav}
            route={{ key: 'theme', name: 'Theme' } as any}
          />
        </ThemeProvider>,
      );
      await flushMicrotasks();
    });

    const showcaseBtn = tree!.root.findByProps({ label: 'Open Design Showcase' });
    act(() => {
      showcaseBtn.props.onPress();
    });
    expect(mockNav.navigate).toHaveBeenCalledWith('DesignShowcase');
  });

  it('renders ErrorState with retry on BadgesScreen when backend request fails', async () => {
    (usersApi.getMyBadgesRequest as jest.Mock).mockRejectedValueOnce(
      new Error('Network offline'),
    );

    let tree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <ThemeProvider>
          <BadgesScreen
            navigation={mockNav}
            route={{ key: 'badges', name: 'Badges' } as any}
          />
        </ThemeProvider>,
      );
      await flushMicrotasks();
    });

    const json = JSON.stringify(tree!.toJSON());
    expect(json).toContain("Couldn't load badges");
    expect(json).not.toContain('No badges available yet');
  });
});
