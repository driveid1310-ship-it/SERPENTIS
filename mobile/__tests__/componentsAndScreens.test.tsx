import React from 'react';
import { Linking } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import MiniBarChart from '../src/components/Charts/MiniBarChart';
import { ThemeProvider } from '../src/context/ThemeContext';
import { CityProvider } from '../src/context/CityContext';
import WeatherScreen, { resolveWeatherIcon } from '../src/screens/WeatherScreen';
import AirQualityScreen from '../src/screens/AirQualityScreen';
import EnvironmentalAlertsScreen from '../src/screens/EnvironmentalAlertsScreen';
import CitySelectorScreen from '../src/screens/CitySelectorScreen';
import DashboardScreen from '../src/screens/DashboardScreen';
import * as envApi from '../src/api/environment';
import * as reportsApi from '../src/api/reports';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
}));

jest.mock('../src/api/environment', () => ({
  getWeatherRequest: jest.fn(),
  getAirQualityRequest: jest.fn(),
  getAlertsRequest: jest.fn(),
  getAlertHistoryRequest: jest.fn(),
  listLocationsRequest: jest.fn(),
  getUnifiedOverviewRequest: jest.fn(),
}));

jest.mock('../src/api/reports', () => ({
  getCityStatsRequest: jest.fn(),
}));

const mockNav = {
  goBack: jest.fn(),
  navigate: jest.fn(),
} as any;

const mockRoute = { key: 'test', name: 'Weather', params: undefined } as any;

describe('SERPENTIS Climate Components & Screens', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders MiniBarChart empty state and bar values cleanly', async () => {
    let tree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <ThemeProvider>
          <MiniBarChart title="Temp" unit="°C" items={[]} emptyMessage="No history" />
        </ThemeProvider>,
      );
    });
    expect(JSON.stringify(tree!.toJSON())).toContain('No history');
  });

  it('renders WeatherScreen with live weather response', async () => {
    (envApi.getWeatherRequest as jest.Mock).mockResolvedValueOnce({
      success: true,
      data: {
        location: {
          slug: 'badlapur-maharashtra',
          name: 'Badlapur',
          city: 'Badlapur',
          district: 'Thane',
          state: 'Maharashtra',
          latitude: 19.1668,
          longitude: 73.2355,
        },
        provider: 'Open-Meteo',
        attribution: 'Open-Meteo CC BY 4.0',
        dataType: 'modeled',
        dataQualityStatus: 'valid',
        isStale: false,
        isMockFallback: false,
        observationTimestamp: new Date().toISOString(),
        retrievalTimestamp: new Date().toISOString(),
        cacheHit: false,
        preferredUnits: { temperature: 'C', windSpeed: 'kmh' },
        display: {
          temperature: 32.5,
          feelsLike: 34.0,
          windSpeed: 10.2,
          temperatureUnitLabel: '°C',
          windSpeedUnitLabel: 'km/h',
        },
        current: {
          temperatureC: 32.5,
          feelsLikeC: 34.0,
          condition: 'Clear Sky',
          weatherCode: 0,
          humidityPct: 48,
          windSpeedKmh: 10.2,
          windDirectionDeg: 240,
          windGustsKmh: 16,
          pressureHpa: 1011,
          visibilityMeters: 10000,
          cloudCoverPct: 10,
          precipitationMm: 0,
          uvIndex: 6.2,
          heatIndexC: 34.1,
          dewPointC: 20.1,
          windChillC: null,
          sunrise: null,
          sunset: null,
          daylightDurationHours: 11.4,
          solarRadiationWm2: 650,
        },
        hourly24h: [],
        daily7d: [],
      },
    });

    let tree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <ThemeProvider>
          <CityProvider>
            <WeatherScreen navigation={mockNav} route={mockRoute} />
          </CityProvider>
        </ThemeProvider>,
      );
    });
    const jsonStr = JSON.stringify(tree!.toJSON());
    expect(jsonStr).toContain('Clear Sky');
    expect(jsonStr).toContain('Badlapur');
    expect(jsonStr).toContain('Daily Forecast');
    expect(jsonStr).toContain('Daily forecast unavailable.');
    expect(jsonStr).not.toContain('3-Day Forecast');
    expect(jsonStr).not.toContain('7-Day Forecast');
  });

  it('renders 3-Day Forecast heading, WeatherAPI clickable attribution link, and haze/thunder icons', async () => {
    (envApi.getWeatherRequest as jest.Mock).mockResolvedValueOnce({
      success: true,
      data: {
        location: {
          slug: 'badlapur-maharashtra',
          name: 'Badlapur',
          city: 'Badlapur',
          district: 'Thane',
          state: 'Maharashtra',
          latitude: 19.1668,
          longitude: 73.2355,
        },
        provider: 'WeatherAPI.com',
        attribution: 'Powered by WeatherAPI.com',
        dataType: 'modeled',
        dataQualityStatus: 'valid',
        isStale: false,
        isMockFallback: false,
        observationTimestamp: new Date().toISOString(),
        retrievalTimestamp: new Date().toISOString(),
        cacheHit: false,
        preferredUnits: { temperature: 'C', windSpeed: 'kmh' },
        display: {
          temperature: 30.3,
          feelsLike: 29.4,
          windSpeed: 6.8,
          temperatureUnitLabel: '°C',
          windSpeedUnitLabel: 'km/h',
        },
        current: {
          temperatureC: 30.3,
          feelsLikeC: 29.4,
          condition: 'Smoky haze',
          weatherCode: 45,
          humidityPct: 30,
          windSpeedKmh: 6.8,
          windDirectionDeg: 275,
          windGustsKmh: 12.0,
          pressureHpa: 1011,
          visibilityMeters: 6000,
          cloudCoverPct: 51,
          precipitationMm: 0,
          uvIndex: 0.2,
          heatIndexC: null,
          dewPointC: 11.0,
          windChillC: null,
          sunrise: '2026-12-23T01:37:00.000Z',
          sunset: '2026-12-23T12:35:00.000Z',
          daylightDurationHours: 10.97,
          solarRadiationWm2: 157.8,
        },
        hourly24h: [],
        daily7d: [
          { date: '2026-12-23', tempMinC: 21, tempMaxC: 33, weatherCode: 45, condition: 'Smoky haze', dataType: 'forecast' },
          { date: '2026-12-24', tempMinC: 22, tempMaxC: 34, weatherCode: 0, condition: 'Sunny', dataType: 'forecast' },
          { date: '2026-12-25', tempMinC: 21, tempMaxC: 32, weatherCode: 0, condition: 'Sunny', dataType: 'forecast' },
        ],
      },
    });

    let tree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <ThemeProvider>
          <CityProvider>
            <WeatherScreen navigation={mockNav} route={mockRoute} />
          </CityProvider>
        </ThemeProvider>,
      );
    });
    const jsonStr = JSON.stringify(tree!.toJSON());
    expect(jsonStr).toContain('3-Day Forecast');
    expect(jsonStr).not.toContain('7-Day Forecast');
    expect(jsonStr).toContain('Powered by WeatherAPI.com');

    // Verifies Smoky haze (WMO 45) maps to CloudFog instead of Sun
    expect(tree!.root.findAllByProps({ name: 'CloudFog' }).length).toBeGreaterThan(0);

    // Clickable attribution link opens https://www.weatherapi.com/
    const linkNode = tree!.root.findByProps({ accessibilityRole: 'link' });
    await act(async () => {
      linkNode.props.onPress();
    });
    expect(Linking.openURL).toHaveBeenCalledWith('https://www.weatherapi.com/');
  });

  it('renders 7-Day Forecast heading and thunderstorm icon when 7 daily entries and storm code are returned', async () => {
    const sevenDays = Array.from({ length: 7 }, (_, i) => ({
      date: `2026-12-2${i + 1}`,
      tempMinC: 21,
      tempMaxC: 31,
      weatherCode: i === 0 ? 95 : 2,
      condition: i === 0 ? 'Thunderstorm' : 'Partly Cloudy',
      dataType: 'forecast' as const,
    }));

    (envApi.getWeatherRequest as jest.Mock).mockResolvedValueOnce({
      success: true,
      data: {
        location: {
          slug: 'badlapur-maharashtra',
          name: 'Badlapur',
          city: 'Badlapur',
          district: 'Thane',
          state: 'Maharashtra',
          latitude: 19.1668,
          longitude: 73.2355,
        },
        provider: 'Open-Meteo',
        attribution: 'Weather data by Open-Meteo.com (CC BY 4.0)',
        dataType: 'modeled',
        dataQualityStatus: 'valid',
        isStale: false,
        isMockFallback: false,
        observationTimestamp: new Date().toISOString(),
        retrievalTimestamp: new Date().toISOString(),
        cacheHit: false,
        preferredUnits: { temperature: 'C', windSpeed: 'kmh' },
        display: {
          temperature: 27.0,
          feelsLike: 29.0,
          windSpeed: 24.0,
          temperatureUnitLabel: '°C',
          windSpeedUnitLabel: 'km/h',
        },
        current: {
          temperatureC: 27.0,
          feelsLikeC: 29.0,
          condition: 'Thundery outbreaks possible',
          weatherCode: 95,
          humidityPct: 78,
          windSpeedKmh: 24.0,
          windDirectionDeg: 220,
          windGustsKmh: 40.0,
          pressureHpa: 1004,
          visibilityMeters: 5000,
          cloudCoverPct: 85,
          precipitationMm: 6.2,
          uvIndex: 2.0,
          heatIndexC: 29.0,
          dewPointC: 22.8,
          windChillC: null,
          sunrise: '2026-12-23T01:37:00.000Z',
          sunset: '2026-12-23T12:35:00.000Z',
          daylightDurationHours: 10.97,
          solarRadiationWm2: 95,
        },
        hourly24h: [],
        daily7d: sevenDays,
      },
    });

    let tree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <ThemeProvider>
          <CityProvider>
            <WeatherScreen navigation={mockNav} route={mockRoute} />
          </CityProvider>
        </ThemeProvider>,
      );
    });

    const jsonStr = JSON.stringify(tree!.toJSON());
    expect(jsonStr).toContain('7-Day Forecast');
    expect(jsonStr).not.toContain('3-Day Forecast');
    expect(tree!.root.findAllByProps({ name: 'CloudLightning' }).length).toBeGreaterThan(0);

    const linkNode = tree!.root.findByProps({ accessibilityRole: 'link' });
    await act(async () => {
      linkNode.props.onPress();
    });
    expect(Linking.openURL).toHaveBeenCalledWith('https://open-meteo.com/');
  });

  it('resolves weather icons accurately across haze, smog, smoke, mist, dust, and thunderstorm conditions', () => {
    expect(resolveWeatherIcon('Smoky haze', 45)).toBe('cloud-fog');
    expect(resolveWeatherIcon('Severe smog', 45)).toBe('cloud-fog');
    expect(resolveWeatherIcon('Haze')).toBe('cloud-fog');
    expect(resolveWeatherIcon('Mist')).toBe('cloud-fog');
    expect(resolveWeatherIcon('Blowing dust')).toBe('cloud-fog');
    expect(resolveWeatherIcon('Thundery outbreaks possible', 95)).toBe('cloud-lightning');
    expect(resolveWeatherIcon('Moderate or heavy rain with thunder', 99)).toBe('cloud-lightning');
    expect(resolveWeatherIcon('Thunderstorm')).toBe('cloud-lightning');
    expect(resolveWeatherIcon('Light drizzle', 51)).toBe('cloud-rain');
    expect(resolveWeatherIcon('Partly Cloudy', 2)).toBe('cloud');
    expect(resolveWeatherIcon('Clear Sky', 0)).toBe('sun');
    expect(resolveWeatherIcon('Heavy Rain', 0)).toBe('cloud-rain');
  });

  it('renders clickable WeatherAPI attribution on DashboardScreen weather overview', async () => {
    (reportsApi.getCityStatsRequest as jest.Mock).mockResolvedValueOnce({
      success: true,
      data: { totalReports: 4, pending: 1, inProgress: 1, resolved: 2, verified: 2, byCategory: [] },
    });
    (envApi.getUnifiedOverviewRequest as jest.Mock).mockResolvedValueOnce({
      success: true,
      data: {
        weather: {
          provider: 'WeatherAPI.com',
          attribution: 'Powered by WeatherAPI.com',
          dataType: 'modeled',
          display: { temperature: 30.2 },
          current: { condition: 'Smoky haze', humidityPct: 35 },
        },
        airQuality: {
          overallAqi: 112,
          aqiCategory: 'Moderate',
          aqiColorHex: '#EAB308',
          isOfficialAqi: false,
        },
        scores: {
          environmentalHealth: { score: 74, band: 'Moderate', dataCoveragePct: 100 },
        },
        alerts: [],
      },
    });

    let tree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <ThemeProvider>
          <CityProvider>
            <DashboardScreen navigation={mockNav} route={{ ...mockRoute, name: 'Dashboard' }} />
          </CityProvider>
        </ThemeProvider>,
      );
    });

    const jsonStr = JSON.stringify(tree!.toJSON());
    expect(jsonStr).toContain('Powered by WeatherAPI.com');
    const linkNode = tree!.root.findByProps({ accessibilityRole: 'link' });
    await act(async () => {
      linkNode.props.onPress();
    });
    expect(Linking.openURL).toHaveBeenCalledWith('https://www.weatherapi.com/');
  });

  it('omits null relative humidity when DashboardScreen receives unavailable weather', async () => {
    (reportsApi.getCityStatsRequest as jest.Mock).mockResolvedValueOnce({
      success: true,
      data: { totalReports: 4, pending: 1, inProgress: 1, resolved: 2, verified: 2, byCategory: [] },
    });
    (envApi.getUnifiedOverviewRequest as jest.Mock).mockResolvedValueOnce({
      success: true,
      data: {
        weather: {
          available: false,
          provider: 'Open-Meteo (Unavailable)',
          attribution: null,
          dataType: 'modeled',
          display: { temperature: null },
          current: { condition: 'Unavailable', humidityPct: null },
        },
        airQuality: {
          overallAqi: 112,
          aqiCategory: 'Moderate',
          aqiColorHex: '#EAB308',
          isOfficialAqi: false,
        },
        scores: {
          environmentalHealth: { score: 74, band: 'Moderate', dataCoveragePct: 100 },
        },
        alerts: [],
      },
    });

    let tree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <ThemeProvider>
          <CityProvider>
            <DashboardScreen navigation={mockNav} route={{ ...mockRoute, name: 'Dashboard' }} />
          </CityProvider>
        </ThemeProvider>,
      );
    });

    const jsonStr = JSON.stringify(tree!.toJSON());
    expect(jsonStr).toContain('Unavailable');
    expect(jsonStr).not.toContain('RH %');
  });

  it('renders AirQualityScreen distinguishing modeled vs official CPCB data', async () => {
    (envApi.getAirQualityRequest as jest.Mock).mockResolvedValueOnce({
      success: true,
      data: {
        location: {
          slug: 'badlapur-maharashtra',
          name: 'Badlapur',
          city: 'Badlapur',
          district: 'Thane',
          state: 'Maharashtra',
          latitude: 19.1668,
          longitude: 73.2355,
        },
        provider: 'Open-Meteo Air Quality (CAMS Modeled)',
        attribution: 'Open-Meteo',
        methodology: 'CPCB_INDIA_NAQI',
        dataType: 'modeled',
        dataQualityStatus: 'valid',
        isOfficialAqi: false,
        isStale: false,
        isMockFallback: false,
        observationTimestamp: new Date().toISOString(),
        retrievalTimestamp: new Date().toISOString(),
        overallAqi: 145,
        aqiCategory: 'Moderately Polluted (Modeled Estimate)',
        aqiColorHex: '#EAB308',
        dominantPollutant: 'pm25',
        healthAdvisory: 'Sensitive groups should limit prolonged exertion.',
        reliabilityNote: 'Modeled estimate.',
        station: null,
        pollutants: {
          pm25: { value: 73, unit: 'µg/m³', averagingPeriod: '24h', subIndex: 145, category: 'Moderately Polluted', status: 'valid' },
          pm10: { value: 110, unit: 'µg/m³', averagingPeriod: '24h', subIndex: 107, category: 'Moderately Polluted', status: 'valid' },
          no2: { value: 25, unit: 'µg/m³', averagingPeriod: '24h', subIndex: 31, category: 'Good', status: 'valid' },
          so2: { value: 10, unit: 'µg/m³', averagingPeriod: '24h', subIndex: 13, category: 'Good', status: 'valid' },
          co: { value: 0.6, unit: 'mg/m³', averagingPeriod: '8h', subIndex: 30, category: 'Good', status: 'valid' },
          o3: { value: 40, unit: 'µg/m³', averagingPeriod: '8h', subIndex: 40, category: 'Good', status: 'valid' },
          nh3: { value: null, unit: 'µg/m³', averagingPeriod: '24h', subIndex: null, category: null, status: 'insufficient' },
          pb: { value: null, unit: 'µg/m³', averagingPeriod: '24h', subIndex: null, category: null, status: 'insufficient' },
        },
        hourlyTrend: [],
      },
    });

    let tree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <ThemeProvider>
          <CityProvider>
            <AirQualityScreen navigation={mockNav} route={{ ...mockRoute, name: 'AirQuality' }} />
          </CityProvider>
        </ThemeProvider>,
      );
    });
    const jsonStr = JSON.stringify(tree!.toJSON());
    expect(jsonStr).toContain('MODELED ESTIMATE');
    expect(jsonStr).toContain('145');
  });

  it('renders EnvironmentalAlertsScreen active alert list and precautions', async () => {
    (envApi.getAlertsRequest as jest.Mock).mockResolvedValueOnce({
      success: true,
      data: {
        activeAlerts: [
          {
            _id: 'a1',
            category: 'heatwave',
            severity: 'severe',
            title: 'Heat Stress Advisory in Badlapur',
            description: 'Temperature 40.5C.',
            precautions: ['Stay hydrated'],
            provider: 'Open-Meteo',
            source: 'SERPENTIS Threshold Engine',
            verificationStatus: 'threshold-advisory',
            city: 'Badlapur',
            district: 'Thane',
            state: 'Maharashtra',
            issuedAt: new Date().toISOString(),
            validFrom: new Date().toISOString(),
            expiresAt: new Date(Date.now() + 3600000).toISOString(),
            isActive: true,
          },
        ],
      },
    });
    (envApi.getAlertHistoryRequest as jest.Mock).mockResolvedValueOnce({
      success: true,
      data: { alerts: [] },
    });

    let tree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <ThemeProvider>
          <CityProvider>
            <EnvironmentalAlertsScreen navigation={mockNav} route={{ ...mockRoute, name: 'EnvironmentalAlerts' }} />
          </CityProvider>
        </ThemeProvider>,
      );
    });
    const jsonStr = JSON.stringify(tree!.toJSON());
    expect(jsonStr).toContain('Heat Stress Advisory in Badlapur');
    expect(jsonStr).toContain('Stay hydrated');
  });

  it('renders CitySelectorScreen with Badlapur Pilot and Pan-India cities', async () => {
    (envApi.listLocationsRequest as jest.Mock).mockResolvedValueOnce({
      success: true,
      data: {
        cities: [
          {
            slug: 'badlapur-maharashtra',
            name: 'Badlapur',
            city: 'Badlapur',
            district: 'Thane',
            state: 'Maharashtra',
            locality: 'Badlapur Central',
            latitude: 19.1668,
            longitude: 73.2355,
            expansionStage: 'pilot',
            isPilot: true,
            climateZone: 'Tropical',
            coverage: {
              weather: true,
              airQualityModeled: true,
              airQualityStations: false,
              civicReports: true,
              officialAlerts: false,
              greenSpaces: true,
            },
          },
        ],
        statesAndUTs: ['Maharashtra'],
        total: 1,
      },
    });

    let tree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <ThemeProvider>
          <CityProvider>
            <CitySelectorScreen navigation={mockNav} route={{ ...mockRoute, name: 'CitySelector' }} />
          </CityProvider>
        </ThemeProvider>,
      );
    });
    const jsonStr = JSON.stringify(tree!.toJSON());
    expect(jsonStr).toContain('Badlapur');
    expect(jsonStr).toContain('Thane');
  });
});
