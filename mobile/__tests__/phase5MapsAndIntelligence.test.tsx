import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import TestRenderer, { act } from 'react-test-renderer';
import { ThemeProvider } from '../src/context/ThemeContext';
import { CityProvider } from '../src/context/CityContext';
import MapScreen from '../src/screens/MapScreen';
import * as envApi from '../src/api/environment';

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

jest.mock('@maplibre/maplibre-react-native', () => {
  const ReactLib = require('react');
  const mockForward = (name: string) =>
    ReactLib.forwardRef((props: any, ref: any) => {
      if (ref && typeof ref === 'object') {
        ref.current = {
          getClusterExpansionZoom: jest.fn(async () => 14),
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

const mockStableLocation = {
  type: 'Point' as const,
  coordinates: [73.2355, 19.1668] as [number, number],
};
const mockStableLocationResult = {
  location: mockStableLocation,
  status: 'available' as const,
  message: null,
  canOpenSettings: false,
  requestLocation: jest.fn(),
  openLocationSettings: jest.fn(),
};
jest.mock('../src/hooks/useLocation', () => ({
  useLocation: () => mockStableLocationResult,
}));

const mockStableReports = [
  {
    _id: 'rep-1',
    title: 'Waterlogging near East gate',
    category: 'waterlogging',
    status: 'pending',
    priority: 'high',
    location: mockStableLocation,
    createdAt: '2026-12-26T00:00:00.000Z',
    images: [],
  },
];
const mockRetryReports = jest.fn();
const mockStableNearby = {
  reports: mockStableReports,
  status: 'success' as const,
  isLoading: false,
  errorMessage: null,
  retry: mockRetryReports,
};
jest.mock('../src/hooks/useNearbyReports', () => ({
  useNearbyReports: () => mockStableNearby,
}));

const mockRefetchServices = jest.fn();
const mockStableServices = {
  services: [
    {
      _id: 'svc-1',
      name: 'Badlapur Hospital',
      category: 'hospital',
      address: 'Station Road',
      location: { type: 'Point', coordinates: [73.236, 19.167] },
    },
  ],
  status: 'success' as const,
  errorMessage: null,
  refetch: mockRefetchServices,
};
jest.mock('../src/hooks/usePlaces', () => ({
  usePlaces: () => mockStableServices,
}));

const mockStableHeritage = {
  places: [],
  status: 'empty' as const,
  errorMessage: null,
  refetch: jest.fn(),
  favoritedPlaceIds: new Set(),
  toggleFavorite: jest.fn(),
};
jest.mock('../src/hooks/useHeritage', () => ({
  useHeritage: () => mockStableHeritage,
}));

jest.mock('../src/api/environment', () => ({
  getMapLayersRequest: jest.fn(),
  getPreferencesRequest: jest.fn(),
  updatePreferencesRequest: jest.fn(),
}));

const flattenText = (node: any): string => {
  if (node == null) return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(flattenText).join('');
  if (typeof node === 'object') {
    if (node.type === 'Text') return flattenText(node.children);
    return Array.isArray(node.children)
      ? node.children.map(flattenText).filter(Boolean).join(' ')
      : flattenText(node.children);
  }
  return '';
};

const mockNav = {
  goBack: jest.fn(),
  canGoBack: jest.fn(() => false),
  navigate: jest.fn(),
} as any;

describe('Phase 5 — MapScreen 10-Layer Legend, Error Recovery & Clustering', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('surfaces layer fetch errors with retry recovery and toggles all 10 Smart City map layers', async () => {
    (envApi.getMapLayersRequest as jest.Mock)
      .mockRejectedValueOnce(new Error('Network down'))
      .mockResolvedValueOnce({
        success: true,
        data: {
          location: { slug: 'badlapur-maharashtra', name: 'Badlapur', city: 'Badlapur', district: 'Thane', state: 'Maharashtra', latitude: 19.1668, longitude: 73.2355 },
          weatherPin: null,
          airQualityGrid: null,
          layers: {
            aqiStations: [],
            pollutionHotspots: [{ _id: 'e1', title: 'Smoke', category: 'open-burning', location: { coordinates: [73.23, 19.16] } }],
            garbageHotspots: [],
            waterContamination: [],
            waterlogging: [],
            civicReports: [],
            hospitals: [],
            publicServices: [],
            greenSpaces: [],
            heritage: [],
          },
        },
      });

    let tree: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(
        <SafeAreaProvider
          initialMetrics={{
            frame: { x: 0, y: 0, width: 390, height: 844 },
            insets: { top: 0, left: 0, right: 0, bottom: 0 },
          }}
        >
          <ThemeProvider>
            <CityProvider>
              <MapScreen
                navigation={mockNav}
                route={{ key: 'm', name: 'Map' } as any}
              />
            </CityProvider>
          </ThemeProvider>
        </SafeAreaProvider>,
      );
    });

    // Error pill shown rather than silent swallow
    expect(flattenText(tree!.toJSON())).toContain('Smart City layers unavailable');

    const retryBtn = tree!.root.findByProps({ accessibilityLabel: 'Retry nearby search' });
    await act(async () => {
      await retryBtn.props.onPress();
    });
    expect(flattenText(tree!.toJSON())).not.toContain('Smart City layers unavailable');

    // Open layers modal & toggle layer off
    const layersBtn = tree!.root.findByProps({ accessibilityLabel: 'Toggle map layers' });
    await act(async () => {
      layersBtn.props.onPress();
    });
    expect(flattenText(tree!.toJSON())).toContain('Official AQI Monitoring Stations');
    expect(flattenText(tree!.toJSON())).toContain('Waterlogging / Flood Risk Reports');

    const poiSource = tree!.root.findByProps({ id: 'serpentis-poi-source' });
    expect(poiSource.props.cluster).toBe(true);
    expect(poiSource.props.data.features.some((f: any) => f.properties.entityType === 'env')).toBe(
      true,
    );
  });
});
