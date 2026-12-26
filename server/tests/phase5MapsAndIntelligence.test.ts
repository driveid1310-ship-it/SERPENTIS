import assert from 'node:assert/strict';
import http from 'node:http';
import { afterEach, describe, it } from 'node:test';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { setAuthUserLookupForTests } from '../src/middleware/authMiddleware.js';
import EnvironmentalAlert from '../src/models/EnvironmentalAlert.js';
import EnvironmentalPreference from '../src/models/EnvironmentalPreference.js';
import MonitoringStation from '../src/models/MonitoringStation.js';
import Notification from '../src/models/Notification.js';
import Place from '../src/models/Place.js';
import PublicService from '../src/models/PublicService.js';
import Report from '../src/models/Report.js';
import User from '../src/models/User.js';
import { calculateCpcbNaqi } from '../src/services/air-quality/CpcbAqiCalculator.js';
import { airQualityService } from '../src/services/air-quality/AirQualityService.js';
import type { AirQualityDataResult, LocationContext } from '../src/services/data-providers/types.js';
import { EnvironmentalAlertService } from '../src/services/environmental/EnvironmentalAlertService.js';
import { weatherService } from '../src/services/weather/WeatherService.js';

const PILOT: LocationContext = {
  slug: 'badlapur-maharashtra',
  name: 'Badlapur',
  city: 'Badlapur',
  district: 'Thane',
  state: 'Maharashtra',
  latitude: 19.1668,
  longitude: 73.2355,
};

function makeChain(value: any) {
  return {
    select() { return this; },
    sort() { return this; },
    limit() { return this; },
    skip() { return this; },
    populate() { return this; },
    maxTimeMS() { return this; },
    lean: async () => value,
    then(onfulfilled: any, onrejected: any) {
      return Promise.resolve(value).then(onfulfilled, onrejected);
    },
  };
}

const orig = {
  UserFindById: User.findById,
  ReportFind: Report.find,
  ReportCountDocuments: Report.countDocuments,
  PlaceFind: Place.find,
  PublicServiceFind: PublicService.find,
  StationFind: MonitoringStation.find,
  AlertUpdateMany: EnvironmentalAlert.updateMany,
  AlertFindOne: EnvironmentalAlert.findOne,
  AlertCreate: EnvironmentalAlert.create,
  AlertFind: EnvironmentalAlert.find,
  PrefFind: EnvironmentalPreference.find,
  NotifInsertMany: Notification.insertMany,
  GetWeatherOptional: weatherService.getWeatherOptional.bind(weatherService),
  GetAqOptional: airQualityService.getAirQualityOptional.bind(airQualityService),
  JwtSecret: process.env.JWT_SECRET,
};

afterEach(() => {
  setAuthUserLookupForTests(null);
  User.findById = orig.UserFindById;
  Report.find = orig.ReportFind;
  Report.countDocuments = orig.ReportCountDocuments;
  Place.find = orig.PlaceFind;
  PublicService.find = orig.PublicServiceFind;
  MonitoringStation.find = orig.StationFind;
  EnvironmentalAlert.updateMany = orig.AlertUpdateMany;
  EnvironmentalAlert.findOne = orig.AlertFindOne;
  EnvironmentalAlert.create = orig.AlertCreate;
  EnvironmentalAlert.find = orig.AlertFind;
  EnvironmentalPreference.find = orig.PrefFind;
  Notification.insertMany = orig.NotifInsertMany;
  weatherService.getWeatherOptional = orig.GetWeatherOptional;
  airQualityService.getAirQualityOptional = orig.GetAqOptional;
  if (orig.JwtSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = orig.JwtSecret;
});

function buildAqi(overallAqi: number, isOfficial = true): AirQualityDataResult {
  const calc = calculateCpcbNaqi({
    values: { pm25: 140, pm10: 220, no2: 40 },
    isOfficialStationMeasurement: isOfficial,
  });
  return {
    location: PILOT,
    provider: 'Test Provider',
    attribution: 'Test',
    methodology: 'CPCB_INDIA_NAQI',
    dataType: isOfficial ? 'observed' : 'modeled',
    dataQualityStatus: 'valid',
    isOfficialAqi: calc.isOfficialAqi,
    isStale: false,
    isMockFallback: false,
    observationTimestamp: new Date().toISOString(),
    retrievalTimestamp: new Date().toISOString(),
    overallAqi,
    aqiCategory: 'Poor',
    aqiColorHex: '#EF4444',
    dominantPollutant: 'pm25',
    healthAdvisory: 'Avoid exertion.',
    reliabilityNote: 'Test',
    station: null,
    pollutants: calc.pollutants,
    hourlyTrend: [],
  };
}

describe('Phase 5 — Maps, Geospatial Queries, NAQI Rules & Alert Deduplication', () => {
  it('verifies compound geospatial indexes and returns all 10 categorized map layers cleanly', async () => {
    const reportGeoIndexes = Report.schema.indexes().map((pair) => pair[0]);
    const placeGeoIndexes = Place.schema.indexes().map((pair) => pair[0]);
    const serviceGeoIndexes = PublicService.schema.indexes().map((pair) => pair[0]);
    const stationGeoIndexes = MonitoringStation.schema.indexes().map((pair) => pair[0]);

    assert.ok(reportGeoIndexes.some((idx) => idx.location === '2dsphere' && idx.status === 1));
    assert.ok(placeGeoIndexes.some((idx) => idx.category === 1 && idx.location === '2dsphere'));
    assert.ok(serviceGeoIndexes.some((idx) => idx.category === 1 && idx.location === '2dsphere'));
    assert.ok(stationGeoIndexes.some((idx) => idx.isActive === 1 && idx.location === '2dsphere'));

    let capturedReportQuery: any;
    Report.find = ((query: any) => {
      capturedReportQuery = query;
      return makeChain([
        { _id: 'r1', category: 'open-burning', title: 'Smoke', location: { coordinates: [73.23, 19.16] } },
        { _id: 'r2', category: 'garbage', title: 'Dumping', location: { coordinates: [73.24, 19.17] } },
        { _id: 'r3', category: 'water-contamination', title: 'Oil sheen', location: { coordinates: [73.22, 19.16] } },
        { _id: 'r4', category: 'waterlogging', title: 'Underpass flooded', location: { coordinates: [73.23, 19.15] } },
      ]);
    }) as any;
    PublicService.find = (() =>
      makeChain([
        { _id: 's1', category: 'hospital', name: 'Central Hospital', location: { coordinates: [73.23, 19.16] } },
      ])) as any;
    Place.find = (() =>
      makeChain([
        { _id: 'p1', category: 'park', name: 'River Park', location: { coordinates: [73.23, 19.16] } },
        { _id: 'p2', category: 'fort', name: 'Malanggad', location: { coordinates: [73.25, 19.18] } },
      ])) as any;
    MonitoringStation.find = (() =>
      makeChain([
        { _id: 'st1', name: 'CPCB Badlapur', provider: 'CPCB', location: { coordinates: [73.23, 19.16] } },
      ])) as any;

    weatherService.getWeatherOptional = async () => ({
      weatherAvailable: true,
      weatherStatus: { available: true, status: 'live' },
      weather: {
        location: PILOT,
        provider: 'WeatherAPI.com',
        attribution: 'WeatherAPI',
        dataType: 'modeled',
        dataQualityStatus: 'valid',
        isStale: false,
        isMockFallback: false,
        observationTimestamp: new Date().toISOString(),
        retrievalTimestamp: new Date().toISOString(),
        current: {
          temperatureC: 31,
          feelsLikeC: 33,
          condition: 'Sunny',
          weatherCode: 0,
          humidityPct: 50,
          windSpeedKmh: 12,
          windDirectionDeg: 180,
          windGustsKmh: null,
          pressureHpa: null,
          visibilityMeters: null,
          cloudCoverPct: null,
          precipitationMm: 0,
          uvIndex: 6,
          heatIndexC: 33,
          dewPointC: 19,
          windChillC: null,
          sunrise: null,
          sunset: null,
          daylightDurationHours: null,
          solarRadiationWm2: null,
          soilMoistureM3M3: null,
        },
        hourly24h: [],
        daily7d: [],
      },
    });
    airQualityService.getAirQualityOptional = async () => ({
      airQuality: buildAqi(110, false),
      airQualityAvailable: true,
      airQualityStatus: { available: true, status: 'live' },
    });

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address() as { port: number };
    try {
      const res = await fetch(`http://127.0.0.1:${addr.port}/api/environment/map-layers?slug=badlapur-maharashtra`);
      assert.equal(res.status, 200);
      const json = (await res.json()) as any;
      assert.ok(capturedReportQuery?.location?.$geoWithin?.$centerSphere);
      const layers = json.data.layers;
      assert.equal(layers.aqiStations.length, 1);
      assert.equal(layers.pollutionHotspots.length, 1);
      assert.equal(layers.garbageHotspots.length, 1);
      assert.equal(layers.waterContamination.length, 1);
      assert.equal(layers.waterlogging.length, 1);
      assert.equal(layers.civicReports.length, 4);
      assert.equal(layers.hospitals.length, 1);
      assert.equal(layers.publicServices.length, 1);
      assert.equal(layers.greenSpaces.length, 1);
      assert.equal(layers.heritage.length, 1);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('deduplicates same-day alerts and escalates existing alert when severity increases', async () => {
    const svc = new EnvironmentalAlertService();
    const storedByFingerprint = new Map<string, any>();
    let createCalls = 0;
    let saveCalls = 0;
    let notifyCalls = 0;

    EnvironmentalAlert.updateMany = (async () => ({ modifiedCount: 0 }) as any);
    EnvironmentalAlert.findOne = (async ({ fingerprint }: any) =>
      storedByFingerprint.get(fingerprint) ?? null) as any;
    EnvironmentalAlert.create = (async (doc: any) => {
      createCalls++;
      const record = {
        ...doc,
        _id: `alert-${createCalls}`,
        async save() {
          saveCalls++;
          storedByFingerprint.set(this.fingerprint, this);
          return this;
        },
      };
      storedByFingerprint.set(doc.fingerprint, record);
      return record;
    }) as any;
    EnvironmentalAlert.find = (() =>
      makeChain(Array.from(storedByFingerprint.values()))) as any;
    EnvironmentalPreference.find = (() => makeChain([{ user: 'u-1' }])) as any;
    Notification.insertMany = (async () => {
      notifyCalls++;
      return [] as any;
    }) as any;

    // 1. Moderate AQI alert (220) -> created + notified once
    await svc.syncAndGetActiveAlerts({
      location: PILOT,
      weather: null,
      airQuality: buildAqi(220, true),
      recentWaterloggingCount: 0,
    });
    assert.equal(createCalls, 1);
    assert.equal(notifyCalls, 1);

    // 2. Repeated moderate evaluation (235) -> duplicate suppressed, no extra save/notify
    await svc.syncAndGetActiveAlerts({
      location: PILOT,
      weather: null,
      airQuality: buildAqi(235, true),
      recentWaterloggingCount: 0,
    });
    assert.equal(createCalls, 1);
    assert.equal(saveCalls, 0);
    assert.equal(notifyCalls, 1);

    // 3. Escalation to Extreme AQI (425) -> escalates existing record rather than duplicating row
    await svc.syncAndGetActiveAlerts({
      location: PILOT,
      weather: null,
      airQuality: buildAqi(425, true),
      recentWaterloggingCount: 0,
    });
    assert.equal(createCalls, 1);
    assert.equal(saveCalls, 1);
    assert.equal(notifyCalls, 2);
    const onlyAlert = Array.from(storedByFingerprint.values())[0];
    assert.equal(onlyAlert.severity, 'extreme');
  });

  it('enforces CPCB NAQI minimum-3 pollutant rule and supports city/priority admin report filtering', async () => {
    const missingPm = calculateCpcbNaqi({
      values: { no2: 40, so2: 20, o3: 55 },
      isOfficialStationMeasurement: true,
    });
    assert.equal(missingPm.isOfficialAqi, false);

    const onlyTwo = calculateCpcbNaqi({
      values: { pm25: 35, o3: 45 },
      isOfficialStationMeasurement: true,
    });
    assert.equal(onlyTwo.isOfficialAqi, false);

    const validThree = calculateCpcbNaqi({
      values: { pm25: 45, pm10: 80, no2: 30 },
      isOfficialStationMeasurement: true,
    });
    assert.equal(validThree.isOfficialAqi, true);
    assert.equal(validThree.overallAqi, 80);

    // City + priority filter on GET /api/admin/reports
    process.env.JWT_SECRET = 'phase5_admin_filter_test_secret_key';
    setAuthUserLookupForTests(async () => ({ role: 'moderator', tokenVersion: 0 }));
    User.findById = (async () => ({ _id: '507f1f77bcf86cd799439022', role: 'moderator' })) as any;

    let capturedFilter: any;
    Report.countDocuments = (async (f: any) => {
      capturedFilter = f;
      return 1;
    }) as any;
    Report.find = ((f: any) => {
      capturedFilter = f;
      return makeChain([{ _id: 'rep-badlapur-1', title: 'Drain blocked' }]);
    }) as any;

    const token = jwt.sign(
      { userId: '507f1f77bcf86cd799439022', role: 'moderator', tokenVersion: 0 },
      process.env.JWT_SECRET,
    );

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address() as { port: number };
    try {
      const res = await fetch(
        `http://127.0.0.1:${addr.port}/api/admin/reports?city=Badlapur&priority=high&status=pending`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      assert.equal(res.status, 200);
      assert.equal(capturedFilter.status, 'pending');
      assert.equal(capturedFilter.priority, 'high');
      assert.ok(capturedFilter['locationMeta.city']);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
