import React from 'react';
import { Linking } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { ThemeProvider } from '../src/context/ThemeContext';
import { CityProvider } from '../src/context/CityContext';
import NotificationsScreen from '../src/screens/NotificationsScreen';
import ContributionHistoryScreen from '../src/screens/ContributionHistoryScreen';
import ReportDetailsScreen from '../src/screens/ReportDetailsScreen';
import SosScreen from '../src/screens/SosScreen';
import CityIntelligenceScreen from '../src/screens/CityIntelligenceScreen';
import WeatherScreen from '../src/screens/WeatherScreen';
import EnvironmentalAlertsScreen from '../src/screens/EnvironmentalAlertsScreen';
import CityAssistantScreen from '../src/screens/CityAssistantScreen';
import PrivacySecurityScreen from '../src/screens/PrivacySecurityScreen';
import GroupChatScreen from '../src/screens/GroupChatScreen';
import DashboardScreen from '../src/screens/DashboardScreen';
import HeritageScreen from '../src/screens/HeritageScreen';
import PlacesScreen from '../src/screens/PlacesScreen';
import SerpentisMap from '../src/components/map/SerpentisMap';
import { formatWindSpeed, convertWindSpeedFromKmh } from '../src/utils/environmentalUnits';
import * as envApi from '../src/api/environment';
import * as usersApi from '../src/api/users';
import * as groupsApi from '../src/api/groups';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
  removeItem: jest.fn(async () => undefined),
}));

jest.mock('react-native-keychain', () => ({
  setGenericPassword: jest.fn(async () => true),
  getGenericPassword: jest.fn(async () => false),
  resetGenericPassword: jest.fn(async () => true),
}));

const mockClusterZoomFn = jest.fn(async () => 15);
jest.mock('@maplibre/maplibre-react-native', () => {
  const ReactLib = require('react');
  const mockForward = (name: string) =>
    ReactLib.forwardRef((props: any, ref: any) => {
      if (ref && typeof ref === 'object') {
        ref.current = {
          getClusterExpansionZoom: mockClusterZoomFn,
          easeTo: jest.fn(),
        };
      }
      return ReactLib.createElement(name, props, props.children);
    });
  return {
    Map: mockForward('MapLibreMap'),
    Camera: mockForward('MapLibreCamera'),
    GeoJSONSource: mockForward('MapLibreGeoJSONSource'),
    Layer: (props: any) => ReactLib.createElement('MapLibreLayer', props, props.children),
    Marker: (props: any) => ReactLib.createElement('MapLibreMarker', props, props.children),
  };
});

jest.mock('react-native-image-picker', () => ({
  launchImageLibrary: jest.fn(async () => ({ didCancel: true })),
}));

const mockAuthState = {
  user: {
    id: 'user-1',
    fullName: 'Asha Citizen',
    email: 'asha@example.com',
    role: 'moderator',
    badges: [],
    trustScore: 70,
    reputationPoints: 120,
    totalReports: 4,
    resolvedReports: 3,
  },
  token: 'jwt-token',
  loading: false,
  isAuthenticated: true,
  login: jest.fn(),
  register: jest.fn(),
  logout: jest.fn(async () => undefined),
  refreshUser: jest.fn(async () => undefined),
  applyAuthenticatedSession: jest.fn(async () => undefined),
};

jest.mock('../src/hooks/useAuth', () => ({
  useAuth: () => mockAuthState,
}));

const mockUseNotifications = jest.fn();
jest.mock('../src/hooks/useNotifications', () => ({
  useNotifications: () => mockUseNotifications(),
}));

const mockUseReportDetails = jest.fn();
jest.mock('../src/hooks/useReportDetails', () => ({
  useReportDetails: (...args: any[]) => mockUseReportDetails(...args),
}));

const mockUseSos = jest.fn();
jest.mock('../src/hooks/useSos', () => ({
  useSos: () => mockUseSos(),
}));

jest.mock('../src/hooks/useLocation', () => ({
  useLocation: () => ({
    location: { type: 'Point', coordinates: [73.2355, 19.1668] },
    status: 'available',
    message: null,
    canOpenSettings: false,
    requestLocation: jest.fn(),
    openLocationSettings: jest.fn(),
  }),
}));

const mockUseHeritage = jest.fn();
jest.mock('../src/hooks/useHeritage', () => ({
  useHeritage: (...args: any[]) => mockUseHeritage(...args),
}));

const mockUsePlaces = jest.fn();
jest.mock('../src/hooks/usePlaces', () => ({
  usePlaces: (...args: any[]) => mockUsePlaces(...args),
}));

jest.mock('../src/api/environment', () => ({
  getWeatherRequest: jest.fn(),
  getAlertsRequest: jest.fn(),
  getAlertHistoryRequest: jest.fn(),
  getScoresRequest: jest.fn(),
  getSmartCityCapabilitiesRequest: jest.fn(),
  askAssistantRequest: jest.fn(),
  getAssistantSummaryRequest: jest.fn(),
  analyzeEnvironmentalImageRequest: jest.fn(),
  getUnifiedOverviewRequest: jest.fn(),
  getPreferencesRequest: jest.fn(),
  updatePreferencesRequest: jest.fn(),
  resolveLocationRequest: jest.fn(),
}));

jest.mock('../src/api/users', () => ({
  getMyContributionsRequest: jest.fn(),
}));

jest.mock('../src/api/groups', () => ({
  getGroupMessagesRequest: jest.fn(),
  getMyGroupsRequest: jest.fn(async () => []),
}));

const mockSearchReportsRequest = jest.fn();
jest.mock('../src/api/reports', () => ({
  getCityStatsRequest: jest.fn(async () => ({
    success: true,
    data: { totalReports: 1, pending: 1, inProgress: 0, resolved: 0, verified: 0, byCategory: [] },
  })),
  searchReportsRequest: (...args: any[]) => mockSearchReportsRequest(...args),
  createReportRequest: jest.fn(),
  getAllReportsRequest: jest.fn(),
  getNearbyReportsRequest: jest.fn(),
  upvoteReportRequest: jest.fn(),
  toggleObservationRequest: jest.fn(),
  removeUpvoteRequest: jest.fn(),
  uploadReportImageRequest: jest.fn(),
  getReportByIdRequest: jest.fn(),
  getCommentsRequest: jest.fn(),
  createCommentRequest: jest.fn(),
  deleteCommentRequest: jest.fn(),
  updateReportRequest: jest.fn(),
  deleteReportRequest: jest.fn(),
  updateReportStatusModeratorRequest: jest.fn(),
  updateReportPriorityModeratorRequest: jest.fn(),
}));

const mockChangePassword = jest.fn();
const mockExportUserData = jest.fn();
const mockDeleteAccount = jest.fn();
jest.mock('../src/services/authService', () => ({
  AuthServiceError: class extends Error {},
  changePassword: (...args: any[]) => mockChangePassword(...args),
  exportUserData: (...args: any[]) => mockExportUserData(...args),
  deleteAccount: (...args: any[]) => mockDeleteAccount(...args),
}));

jest.mock('../src/services/socket', () => ({
  initSocket: jest.fn(async () => ({
    connected: true,
    emit: jest.fn(),
    on: jest.fn(),
    off: jest.fn(),
  })),
  getSocket: jest.fn(() => null),
}));

const mockNav = {
  goBack: jest.fn(),
  navigate: jest.fn(),
  replace: jest.fn(),
  reset: jest.fn(),
} as any;

const flattenText = (node: any): string => {
  if (node == null) return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(flattenText).join('');
  if (typeof node === 'object') {
    if (node.type === 'Text') {
      return flattenText(node.children);
    }
    return Array.isArray(node.children)
      ? node.children.map(flattenText).filter(Boolean).join(' ')
      : flattenText(node.children);
  }
  return '';
};

describe('Phase 3: Complete Mobile Functionality', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuthState.user.role = 'moderator';
  });

  it('converts wind speed units cleanly between km/h and m/s', () => {
    expect(convertWindSpeedFromKmh(36, 'ms')).toBe(10);
    expect(formatWindSpeed(36, 'ms')).toBe('10.0 m/s');
    expect(formatWindSpeed(18, 'kmh')).toBe('18.0 km/h');
    expect(formatWindSpeed(null, 'ms')).toBe('—');
  });

  it('deep-links NotificationsScreen taps and supports deleting notifications', async () => {
    const markAsRead = jest.fn(async () => undefined);
    const deleteNotification = jest.fn(async () => true);
    mockUseNotifications.mockReturnValue({
      status: 'success',
      errorMessage: null,
      actionError: null,
      deletingId: null,
      refetch: jest.fn(),
      markAsRead,
      markAllAsRead: jest.fn(),
      deleteNotification,
      notifications: [
        {
          _id: 'n-rep',
          title: 'Report Resolved',
          message: 'Resolved!',
          type: 'report',
          isRead: false,
          metadata: { reportId: 'rep-77' },
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        {
          _id: 'n-sos',
          title: 'Emergency SOS',
          message: 'Fire reported nearby',
          type: 'sos',
          isRead: true,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
    });

    let tree: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(
        <ThemeProvider>
          <NotificationsScreen
            navigation={mockNav}
            route={{ key: 'n', name: 'Notifications' } as any}
          />
        </ThemeProvider>,
      );
    });

    const delBtn = tree!.root.findByProps({
      accessibilityLabel: 'Delete notification: Report Resolved',
    });
    await act(async () => {
      await delBtn.props.onPress();
    });
    expect(deleteNotification).toHaveBeenCalledWith('n-rep');

    const cards = tree!.root.findAll(
      (node) => typeof node.props.onPress === 'function' && node.props.elevation === 'sm',
    );
    await act(async () => {
      await cards[0]!.props.onPress();
    });
    expect(markAsRead).toHaveBeenCalledWith('n-rep');
    expect(mockNav.navigate).toHaveBeenCalledWith('ReportDetails', { reportId: 'rep-77' });

    await act(async () => {
      await cards[1]!.props.onPress();
    });
    expect(mockNav.navigate).toHaveBeenCalledWith('SOS');
  });

  it('navigates COMMENT entries in ContributionHistoryScreen using reportId', async () => {
    (usersApi.getMyContributionsRequest as jest.Mock).mockResolvedValueOnce({
      success: true,
      data: {
        contributions: [
          {
            id: 'com-123',
            reportId: 'rep-999',
            type: 'COMMENT',
            title: 'Commented on drainage',
            date: '2026-12-20T00:00:00.000Z',
          },
        ],
      },
    });

    let tree: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(
        <ThemeProvider>
          <ContributionHistoryScreen
            navigation={mockNav}
            route={{ key: 'ch', name: 'ContributionHistory' } as any}
          />
        </ThemeProvider>,
      );
    });

    const flatList = tree!.root.findByType('FlatList' as any);
    const renderedItem = flatList.props.renderItem({
      item: {
        id: 'com-123',
        reportId: 'rep-999',
        type: 'COMMENT',
        title: 'Commented on drainage',
        date: '2026-12-20T00:00:00.000Z',
      },
    });
    renderedItem.props.onPress();
    expect(mockNav.navigate).toHaveBeenCalledWith('ReportDetails', {
      reportId: 'rep-999',
    });
  });

  it('renders comment delete button for authorized owner/staff on ReportDetailsScreen', async () => {
    const removeComment = jest.fn(async () => ({ ok: true }));
    mockUseReportDetails.mockReturnValue({
      report: {
        _id: 'rep-1',
        title: 'Pothole',
        description: 'Deep pothole near school gate',
        category: 'road-damage',
        status: 'pending',
        priority: 'high',
        verified: false,
        isDuplicate: false,
        isAnonymous: false,
        images: [],
        upvotes: [],
        personallyObserved: [],
        reportedBy: { _id: 'user-1', fullName: 'Asha Citizen' },
        location: { type: 'Point', coordinates: [73.2355, 19.1668] },
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      comments: [
        {
          _id: 'com-55',
          content: 'Needs repair fast.',
          report: 'rep-1',
          user: { _id: 'user-1', email: 'asha@example.com', fullName: 'Asha Citizen' },
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
      status: 'success',
      errorMessage: null,
      isPostingComment: false,
      commentError: null,
      deletingCommentId: null,
      isUpdatingReport: false,
      actionError: null,
      isUpvoted: false,
      isObserved: false,
      retry: jest.fn(),
      submitComment: jest.fn(),
      removeComment,
      toggleUpvote: jest.fn(),
      toggleObservation: jest.fn(),
      changeStatus: jest.fn(),
      editReport: jest.fn(),
      removeReport: jest.fn(),
    });

    let tree: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(
        <ThemeProvider>
          <ReportDetailsScreen
            navigation={mockNav}
            route={{ key: 'rd', name: 'ReportDetails', params: { reportId: 'rep-1' } } as any}
          />
        </ThemeProvider>,
      );
    });

    const flatList = tree!.root.findByType('FlatList' as any);
    const commentNode = flatList.props.renderItem({
      item: {
        _id: 'com-55',
        content: 'Needs repair fast.',
        report: 'rep-1',
        user: { _id: 'user-1', email: 'asha@example.com', fullName: 'Asha Citizen' },
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });
    let commentTree: TestRenderer.ReactTestRenderer;
    await act(async () => {
      commentTree = TestRenderer.create(
        <ThemeProvider>{commentNode}</ThemeProvider>,
      );
    });
    const delBtn = commentTree!.root.findByProps({ accessibilityLabel: 'Delete comment' });
    await act(async () => {
      delBtn.props.onPress();
    });

    const dialogs = tree!.root.findAllByProps({ confirmLabel: 'Delete Comment' });
    expect(dialogs.length).toBe(1);
    await act(async () => {
      await dialogs[0]!.props.onConfirm();
    });
    expect(removeComment).toHaveBeenCalledWith('com-55');
  });

  it('shows SOS resolution button only for staff and makes CityIntelligence helplines clickable for tel:', async () => {
    const resolveAlert = jest.fn(async () => true);
    mockUseSos.mockReturnValue({
      status: 'success',
      errorMessage: null,
      actionError: null,
      resolvingId: null,
      refetch: jest.fn(),
      resolveAlert,
      alerts: [
        {
          _id: 'sos-1',
          emergencyType: 'fire',
          message: 'Transformer spark near station',
          status: 'active',
          location: { type: 'Point', coordinates: [73.2355, 19.1668] },
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
    });

    let sosTree: TestRenderer.ReactTestRenderer;
    await act(async () => {
      sosTree = TestRenderer.create(
        <ThemeProvider>
          <SosScreen navigation={mockNav} route={{ key: 's', name: 'SOS' } as any} />
        </ThemeProvider>,
      );
    });
    const resolveBtn = sosTree!.root.findByProps({ label: 'Mark Resolved' });
    await act(async () => {
      resolveBtn.props.onPress();
    });
    expect(resolveAlert).toHaveBeenCalledWith('sos-1');

    // Citizen should not see Mark Resolved
    mockAuthState.user.role = 'citizen';
    await act(async () => {
      sosTree = TestRenderer.create(
        <ThemeProvider>
          <SosScreen navigation={mockNav} route={{ key: 's2', name: 'SOS' } as any} />
        </ThemeProvider>,
      );
    });
    expect(sosTree!.root.findAllByProps({ label: 'Mark Resolved' }).length).toBe(0);

    // CityIntelligenceScreen clickable helpline dials tel:112
    (envApi.getScoresRequest as jest.Mock).mockResolvedValueOnce({
      success: true,
      data: {
        environmentalHealth: { score: 78, band: 'Good', dataCoveragePct: 100, components: [], disclaimer: 'Info' },
        civicHealth: {
          score: 65,
          band: 'Moderate',
          metrics: { resolutionRatePct: 50, nearbyPublicServicesMapped: 4 },
        },
      },
    });
    (envApi.getSmartCityCapabilitiesRequest as jest.Mock).mockResolvedValueOnce({
      success: true,
      data: {
        solarPotential: { available: false, currentRating: 'Good', currentSolarRadiationWm2: 500, note: 'Clear', provider: 'Open-Meteo' },
        disasterPreparedness: {
          nationalEmergencyContacts: [{ label: 'National Emergency', number: '112' }],
          nearbyEmergencyServices: { hospitals: [] },
        },
        mobilityAndGreen: { transitStops: [], greenSpaces: [], dataNote: 'Mapped' },
        challenges: { challenges: [] },
      },
    });

    let ciTree: TestRenderer.ReactTestRenderer;
    await act(async () => {
      ciTree = TestRenderer.create(
        <ThemeProvider>
          <CityProvider>
            <CityIntelligenceScreen navigation={mockNav} route={{ key: 'ci', name: 'CityIntelligence' } as any} />
          </CityProvider>
        </ThemeProvider>,
      );
    });
    const helplineBtn = ciTree!.root.findByProps({
      accessibilityLabel: 'Call National Emergency on 112',
    });
    await act(async () => {
      helplineBtn.props.onPress();
    });
    expect(Linking.openURL).toHaveBeenCalledWith('tel:112');
  });

  it('toggles wind speed unit on WeatherScreen and saves alert preferences on EnvironmentalAlertsScreen', async () => {
    (envApi.getWeatherRequest as jest.Mock).mockResolvedValue({
      success: true,
      data: {
        provider: 'WeatherAPI.com',
        dataType: 'modeled',
        isStale: false,
        isMockFallback: false,
        observationTimestamp: new Date().toISOString(),
        current: {
          temperatureC: 30,
          feelsLikeC: 32,
          heatIndexC: null,
          condition: 'Sunny',
          weatherCode: 0,
          humidityPct: 55,
          dewPointC: 20,
          windSpeedKmh: 36,
          windGustsKmh: 54,
          pressureHpa: 1012,
          cloudCoverPct: 10,
          uvIndex: 6,
          visibilityMeters: 10000,
          precipitationMm: 0,
          daylightDurationHours: 11.5,
          sunrise: null,
          sunset: null,
        },
        hourly24h: [],
        daily7d: [],
      },
    });

    let weatherTree: TestRenderer.ReactTestRenderer;
    await act(async () => {
      weatherTree = TestRenderer.create(
        <ThemeProvider>
          <CityProvider>
            <WeatherScreen navigation={mockNav} route={{ key: 'w', name: 'Weather' } as any} />
          </CityProvider>
        </ThemeProvider>,
      );
    });
    expect(flattenText(weatherTree!.toJSON())).toContain('36.0 km/h');

    const windChip = weatherTree!.root.findByProps({
      accessibilityLabel: 'Switch wind speed unit, currently kilometers per hour',
    });
    await act(async () => {
      await windChip.props.onPress();
    });
    expect(flattenText(weatherTree!.toJSON())).toContain('10.0 m/s');

    (envApi.getAlertsRequest as jest.Mock).mockResolvedValueOnce({
      success: true,
      data: { activeAlerts: [], weatherStatus: { status: 'live' } },
    });
    (envApi.getAlertHistoryRequest as jest.Mock).mockResolvedValueOnce({
      success: true,
      data: { alerts: [] },
    });
    let alertTree: TestRenderer.ReactTestRenderer;
    await act(async () => {
      alertTree = TestRenderer.create(
        <ThemeProvider>
          <CityProvider>
            <EnvironmentalAlertsScreen navigation={mockNav} route={{ key: 'ea', name: 'EnvironmentalAlerts' } as any} />
          </CityProvider>
        </ThemeProvider>,
      );
    });
    const prefChip = alertTree!.root.findByProps({ label: 'Preferences' });
    await act(async () => {
      prefChip.props.onPress();
    });
    const saveBtn = alertTree!.root.findByProps({ label: 'Save Preferences' });
    await act(async () => {
      await saveBtn.props.onPress();
    });
    expect(flattenText(alertTree!.toJSON())).toContain('AQI threshold 200');
  });

  it('supports multi-turn history on CityAssistantScreen, PrivacySecurity flows, search, chat pagination, and clustered SerpentisMap', async () => {
    (envApi.getAssistantSummaryRequest as jest.Mock).mockResolvedValueOnce({
      success: true,
      data: { dailySummary: 'Air is moderate today.' },
    });
    (envApi.askAssistantRequest as jest.Mock)
      .mockResolvedValueOnce({
        success: true,
        data: { answer: 'Current AQI is 110.', provider: 'Fallback', sources: ['CAMS'], disclaimer: '' },
      })
      .mockResolvedValueOnce({
        success: true,
        data: { answer: 'Light rain likely tomorrow.', provider: 'Fallback', sources: ['WeatherAPI'], disclaimer: '' },
      });

    let aiTree: TestRenderer.ReactTestRenderer;
    await act(async () => {
      aiTree = TestRenderer.create(
        <ThemeProvider>
          <CityProvider>
            <CityAssistantScreen navigation={mockNav} route={{ key: 'ca', name: 'CityAssistant' } as any} />
          </CityProvider>
        </ThemeProvider>,
      );
    });

    const firstChip = aiTree!.root.findByProps({ label: 'Is the air quality safe today?' });
    await act(async () => {
      await firstChip.props.onPress();
    });
    const secondChip = aiTree!.root.findByProps({ label: 'Will it rain in my area?' });
    await act(async () => {
      await secondChip.props.onPress();
    });

    expect((envApi.askAssistantRequest as jest.Mock).mock.calls[1][0].history).toEqual([
      { role: 'user', text: 'Is the air quality safe today?' },
      { role: 'assistant', text: 'Current AQI is 110.' },
    ]);

    // PrivacySecurityScreen Change Password & Data Export
    mockChangePassword.mockResolvedValueOnce({
      user: mockAuthState.user,
      token: 'rotated-jwt',
    });
    mockExportUserData.mockResolvedValueOnce({
      reports: [{ _id: 'r1' }],
      comments: [],
      notifications: [],
      groupMemberships: [],
    });

    let secTree: TestRenderer.ReactTestRenderer;
    await act(async () => {
      secTree = TestRenderer.create(
        <ThemeProvider>
          <PrivacySecurityScreen navigation={mockNav} route={{ key: 'ps', name: 'PrivacySecurity' } as any} />
        </ThemeProvider>,
      );
    });
    const exportBtn = secTree!.root.findByProps({ label: 'Export My Data' });
    await act(async () => {
      await exportBtn.props.onPress();
    });
    expect(mockExportUserData).toHaveBeenCalledTimes(1);
    expect(flattenText(secTree!.toJSON())).toContain('Reports: 1');

    // Search wiring on Dashboard, Heritage, and Places
    (envApi.getUnifiedOverviewRequest as jest.Mock).mockResolvedValueOnce({
      success: true,
      data: {
        weather: { provider: 'WeatherAPI', display: { temperature: 29 }, current: { condition: 'Clear', humidityPct: 60 } },
        airQuality: { overallAqi: 80, aqiCategory: 'Satisfactory', aqiColorHex: '#22C55E', isOfficialAqi: false },
        scores: { environmentalHealth: { score: 82, band: 'Good', dataCoveragePct: 100 } },
        alerts: [],
      },
    });
    mockSearchReportsRequest.mockResolvedValueOnce({
      success: true,
      data: {
        count: 1,
        reports: [{ _id: 'rep-search-1', title: 'Canal Overflow', category: 'waterlogging', status: 'pending' }],
      },
    });
    let dashTree: TestRenderer.ReactTestRenderer;
    await act(async () => {
      dashTree = TestRenderer.create(
        <ThemeProvider>
          <CityProvider>
            <DashboardScreen navigation={mockNav} route={{ key: 'd', name: 'Dashboard' } as any} />
          </CityProvider>
        </ThemeProvider>,
      );
    });
    const reportInput = dashTree!.root.findByProps({
      placeholder: 'Search reports (e.g., drainage, pothole, smoke)...',
    });
    await act(async () => {
      reportInput.props.onChangeText('canal');
    });
    const searchRepBtn = dashTree!.root.findByProps({ label: 'Search Reports' });
    await act(async () => {
      await searchRepBtn.props.onPress();
    });
    expect(mockSearchReportsRequest).toHaveBeenCalledWith('canal');
    expect(JSON.stringify(dashTree!.toJSON())).toContain('Canal Overflow');

    mockUseHeritage.mockReturnValue({
      status: 'empty',
      places: [],
      errorMessage: null,
      refetch: jest.fn(),
      favoritedPlaceIds: new Set(),
      toggleFavorite: jest.fn(),
    });
    mockUsePlaces.mockReturnValue({
      status: 'empty',
      services: [],
      errorMessage: null,
      refetch: jest.fn(),
    });
    let heritageTree: TestRenderer.ReactTestRenderer;
    let placesTree: TestRenderer.ReactTestRenderer;
    await act(async () => {
      heritageTree = TestRenderer.create(
        <ThemeProvider>
          <HeritageScreen navigation={mockNav} route={{ key: 'h', name: 'Heritage' } as any} />
        </ThemeProvider>,
      );
      placesTree = TestRenderer.create(
        <ThemeProvider>
          <PlacesScreen navigation={mockNav} route={{ key: 'p', name: 'Places' } as any} />
        </ThemeProvider>,
      );
    });
    const hInput = heritageTree!.root.findByProps({ placeholder: 'Search landmarks, forts, parks...' });
    await act(async () => {
      hInput.props.onChangeText('barvi');
    });
    await act(async () => {
      heritageTree!.root
        .findByProps({ placeholder: 'Search landmarks, forts, parks...' })
        .props.onSubmitEditing();
    });
    expect(mockUseHeritage).toHaveBeenLastCalledWith(null, 'barvi');

    const pInput = placesTree!.root.findByProps({ placeholder: 'Search hospitals, fire stations, offices...' });
    await act(async () => {
      pInput.props.onChangeText('hospital');
    });
    await act(async () => {
      placesTree!.root
        .findByProps({ placeholder: 'Search hospitals, fire stations, offices...' })
        .props.onSubmitEditing();
    });
    expect(mockUsePlaces).toHaveBeenLastCalledWith(null, expect.objectContaining({ searchQuery: 'hospital' }));

    // GroupChatScreen older-message pagination
    const page1 = Array.from({ length: 50 }, (_, idx) => ({
      _id: `msg-${idx + 1}`,
      group: 'grp-1',
      sender: { _id: 'user-2', fullName: 'Resident' },
      text: `Msg ${idx + 1}`,
      createdAt: new Date().toISOString(),
    }));
    (groupsApi.getGroupMessagesRequest as jest.Mock)
      .mockResolvedValueOnce(page1)
      .mockResolvedValueOnce([
        {
          _id: 'msg-older-1',
          group: 'grp-1',
          sender: { _id: 'user-2', fullName: 'Resident' },
          text: 'Older history message',
          createdAt: new Date().toISOString(),
        },
      ]);

    let chatTree: TestRenderer.ReactTestRenderer;
    await act(async () => {
      chatTree = TestRenderer.create(
        <ThemeProvider>
          <GroupChatScreen
            navigation={mockNav}
            route={{ key: 'gc', name: 'GroupChat', params: { groupId: 'grp-1', groupName: 'Ward 5' } } as any}
          />
        </ThemeProvider>,
      );
    });
    const chatList = chatTree!.root.findByType('FlatList' as any);
    let footerNode: TestRenderer.ReactTestRenderer;
    await act(async () => {
      footerNode = TestRenderer.create(<ThemeProvider>{chatList.props.ListFooterComponent}</ThemeProvider>);
    });
    const loadOlderBtn = footerNode!.root.findByProps({ label: 'Load Older Messages' });
    await act(async () => {
      await loadOlderBtn.props.onPress();
    });
    expect(groupsApi.getGroupMessagesRequest).toHaveBeenLastCalledWith('grp-1', 2);

    // SerpentisMap clustered GeoJSONSource + leaf / cluster interactions
    const onReportMarkerPress = jest.fn();
    let mapTree: TestRenderer.ReactTestRenderer;
    await act(async () => {
      mapTree = TestRenderer.create(
        <ThemeProvider>
          <SerpentisMap
            reports={[
              {
                _id: 'rep-map-1',
                title: 'Smoke plume',
                description: 'Open burning reported',
                category: 'pollution',
                severity: 'high',
                status: 'pending',
                priority: 'high',
                verified: false,
                isDuplicate: false,
                isAnonymous: false,
                images: [],
                upvotes: [],
                personallyObserved: [],
                reportedBy: 'user-2',
                location: { type: 'Point', coordinates: [73.2355, 19.1668] },
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              } as any,
            ]}
            onReportMarkerPress={onReportMarkerPress}
          />
        </ThemeProvider>,
      );
    });
    const repSource = mapTree!.root.findByProps({ id: 'serpentis-reports-source' });
    expect(repSource.props.cluster).toBe(true);
    await act(async () => {
      await repSource.props.onPress({
        nativeEvent: {
          features: [
            {
              properties: { cluster: true, cluster_id: 99 },
              geometry: { coordinates: [73.2355, 19.1668] },
            },
          ],
        },
      });
    });
    expect(mockClusterZoomFn).toHaveBeenCalledWith(99);

    await act(async () => {
      await repSource.props.onPress({
        nativeEvent: {
          features: [
            {
              properties: { cluster: false, entityType: 'report', entityId: 'rep-map-1' },
              geometry: { coordinates: [73.2355, 19.1668] },
            },
          ],
        },
      });
    });
    expect(onReportMarkerPress).toHaveBeenCalledWith(expect.objectContaining({ _id: 'rep-map-1' }));
  });
});
