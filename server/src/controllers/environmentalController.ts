import type { Request, Response, NextFunction } from 'express';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.js';
import type { ExpansionStage } from '../models/EnvironmentalLocation.js';
import EnvironmentalPreference from '../models/EnvironmentalPreference.js';
import MonitoringStation from '../models/MonitoringStation.js';
import Place from '../models/Place.js';
import PublicService from '../models/PublicService.js';
import Report from '../models/Report.js';
import {
  cityIntelligenceAIService,
  validateVisionImageUrl,
} from '../services/ai/CityIntelligenceAIService.js';
import { airQualityService } from '../services/air-quality/AirQualityService.js';
import { climateAnalyticsService } from '../services/analytics/ClimateAnalyticsService.js';
import { environmentalAlertService } from '../services/environmental/EnvironmentalAlertService.js';
import { environmentalMonitoringService } from '../services/environmental/EnvironmentalMonitoringService.js';
import { cityIntelligenceScoreService } from '../services/intelligence/CityIntelligenceScoreService.js';
import {
  INDIA_STATES_AND_UTS,
  indiaLocationService,
} from '../services/location/IndiaLocationService.js';
import { buildCityReportFilter } from '../utils/locationFilter.js';
import { smartCityCapabilitiesService } from '../services/smartcity/SmartCityCapabilitiesService.js';
import { weatherService } from '../services/weather/WeatherService.js';

function parseOptionalNumber(val: unknown): number | undefined {
  if (val === undefined || val === null || val === '') return undefined;
  const num = Number(val);
  return Number.isFinite(num) ? num : undefined;
}

async function resolveTargetLocation(req: Request) {
  await indiaLocationService.ensureSeeded();
  const q = req.query;
  return indiaLocationService.resolveLocation({
    slug: typeof q.slug === 'string' ? q.slug : undefined,
    city: typeof q.city === 'string' ? q.city : undefined,
    lat: parseOptionalNumber(q.lat ?? q.latitude),
    lon: parseOptionalNumber(q.lon ?? q.lng ?? q.longitude),
  });
}

export async function listLocations(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    await indiaLocationService.ensureSeeded();
    const state = typeof req.query.state === 'string' ? req.query.state : undefined;
    const district = typeof req.query.district === 'string' ? req.query.district : undefined;
    const stageRaw = typeof req.query.stage === 'string' ? req.query.stage : undefined;
    const stage: ExpansionStage | undefined =
      stageRaw === 'pilot' || stageRaw === 'state' || stageRaw === 'national'
        ? stageRaw
        : undefined;
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;

    const cities = indiaLocationService.listCities({ state, district, stage, q });
    res.status(200).json({
      success: true,
      data: {
        cities,
        statesAndUTs: INDIA_STATES_AND_UTS,
        total: cities.length,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function resolveLocationEndpoint(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const location = await resolveTargetLocation(req);
    res.status(200).json({
      success: true,
      data: { location },
    });
  } catch (error) {
    next(error);
  }
}

export async function getWeather(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const location = await resolveTargetLocation(req);
    const forceRefresh = req.query.refresh === 'true';
    const temperatureUnit = req.query.unit === 'F' ? 'F' : 'C';
    const windSpeedUnit = req.query.windUnit === 'ms' ? 'ms' : 'kmh';

    const weather = await weatherService.getWeather(location, {
      forceRefresh,
      temperatureUnit,
      windSpeedUnit,
    });

    res.status(200).json({
      success: true,
      data: weather,
    });
  } catch (error) {
    next(error);
  }
}

export async function getAirQuality(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const location = await resolveTargetLocation(req);
    const forceRefresh = req.query.refresh === 'true';
    const airQuality = await airQualityService.getAirQuality(location, { forceRefresh });

    res.status(200).json({
      success: true,
      data: airQuality,
    });
  } catch (error) {
    next(error);
  }
}

export async function getUnifiedOverview(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const location = await resolveTargetLocation(req);
    const forceRefresh = req.query.refresh === 'true';
    const temperatureUnit = req.query.unit === 'F' ? 'F' : 'C';

    const [weatherOutcome, aqOutcome] = await Promise.all([
      weatherService.getWeatherOptional(location, { forceRefresh, temperatureUnit }),
      airQualityService.getAirQualityOptional(location, { forceRefresh }),
    ]);
    const airQuality = aqOutcome.airQuality;

    const cityReportFilter = buildCityReportFilter(location);
    const [alerts, scores, civicTotals] = await Promise.all([
      environmentalAlertService.syncAndGetActiveAlerts({
        location,
        weather: weatherOutcome.weather,
        airQuality,
      }),
      cityIntelligenceScoreService.computeCityIntelligenceOverview(
        location,
        weatherOutcome.weather,
        airQuality,
      ),
      Promise.all([
        Report.countDocuments(cityReportFilter),
        Report.countDocuments({ ...cityReportFilter, status: 'pending' }),
        Report.countDocuments({ ...cityReportFilter, status: 'in-progress' }),
        Report.countDocuments({ ...cityReportFilter, status: 'resolved' }),
        PublicService.countDocuments({
          location: {
            $near: {
              $geometry: {
                type: 'Point',
                coordinates: [location.longitude, location.latitude],
              },
              $maxDistance: 25000,
            },
          },
        }),
      ]).catch(() => [0, 0, 0, 0, 0] as [number, number, number, number, number]),
    ]);

    const [totalReports, pendingReports, inProgressReports, resolvedReports, nearbyServices] =
      civicTotals;

    const weatherPayload =
      weatherOutcome.weather ??
      weatherService.buildUnavailableWeatherPayload(
        location,
        weatherOutcome.weatherStatus.reason,
        { temperatureUnit },
      );

    res.status(200).json({
      success: true,
      data: {
        location,
        weather: weatherPayload,
        weatherAvailable: weatherOutcome.weatherAvailable,
        weatherStatus: weatherOutcome.weatherStatus,
        airQuality,
        airQualityAvailable: aqOutcome.airQualityAvailable,
        airQualityStatus: aqOutcome.airQualityStatus,
        alerts,
        scores,
        civicSummary: {
          totalReports,
          activeReports: pendingReports + inProgressReports,
          pendingReports,
          inProgressReports,
          resolvedReports,
          nearbyPublicServices: nearbyServices,
        },
        generatedAt: new Date().toISOString(),
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function getMonitoringOverview(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const location = await resolveTargetLocation(req);
    const radiusMeters = Math.min(
      Math.max(parseOptionalNumber(req.query.radiusMeters) ?? 15000, 1000),
      50000,
    );
    const data = await environmentalMonitoringService.getMonitoringOverview(
      location,
      radiusMeters,
    );
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function submitEnvironmentalReading(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.userId) {
      res.status(401).json({ success: false, message: 'Not authenticated.' });
      return;
    }

    const { metricName, numericValue, unit, latitude, longitude, notes, isCalibratedSensor, citySlug } =
      req.body ?? {};

    if (typeof metricName !== 'string' || typeof numericValue !== 'number') {
      res.status(400).json({
        success: false,
        message: 'metricName (string) and numericValue (number) are required.',
      });
      return;
    }

    const location = await indiaLocationService.resolveLocation({
      slug: typeof citySlug === 'string' ? citySlug : undefined,
      lat: typeof latitude === 'number' ? latitude : undefined,
      lon: typeof longitude === 'number' ? longitude : undefined,
    });

    const reading = await environmentalMonitoringService.submitCitizenReading({
      metricName,
      numericValue,
      unit: typeof unit === 'string' ? unit : '',
      latitude: typeof latitude === 'number' ? latitude : location.latitude,
      longitude: typeof longitude === 'number' ? longitude : location.longitude,
      location,
      userId: req.userId,
      notes: typeof notes === 'string' ? notes : undefined,
      isCalibratedSensor: Boolean(isCalibratedSensor),
    });

    res.status(201).json({
      success: true,
      message: 'Environmental observation recorded.',
      data: { reading },
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Unsupported environmental metric')) {
      res.status(400).json({ success: false, message: error.message });
      return;
    }
    if (error instanceof Error && error.message.includes('must be between')) {
      res.status(400).json({ success: false, message: error.message });
      return;
    }
    next(error);
  }
}

export async function getAlerts(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const location = await resolveTargetLocation(req);
    const [weatherOutcome, aqOutcome] = await Promise.all([
      weatherService.getWeatherOptional(location),
      airQualityService.getAirQualityOptional(location),
    ]);
    const airQuality = aqOutcome.airQuality;
    const activeAlerts = await environmentalAlertService.syncAndGetActiveAlerts({
      location,
      weather: weatherOutcome.weather,
      airQuality,
    });

    res.status(200).json({
      success: true,
      data: {
        location,
        activeAlerts,
        count: activeAlerts.length,
        weatherAvailable: weatherOutcome.weatherAvailable,
        weatherStatus: weatherOutcome.weatherStatus,
        weatherProvider: weatherOutcome.weather?.provider ?? null,
        weatherDataType: weatherOutcome.weather?.dataType ?? 'unavailable',
        weatherIsStale: weatherOutcome.weather?.isStale ?? true,
        airQualityAvailable: aqOutcome.airQualityAvailable,
        airQualityStatus: aqOutcome.airQualityStatus,
        airQualityProvider: airQuality.provider,
        airQualityDataType: airQuality.dataType,
        airQualityIsOfficial: airQuality.isOfficialAqi,
        airQualityIsMockFallback: airQuality.isMockFallback,
        airQualityIsStale: airQuality.isStale,
        retrievedAt: new Date().toISOString(),
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function getAlertHistory(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const location = await resolveTargetLocation(req);
    const limit = parseOptionalNumber(req.query.limit) ?? 30;
    const history = await environmentalAlertService.getAlertHistory(location.city, limit);
    res.status(200).json({
      success: true,
      data: { location, alerts: history },
    });
  } catch (error) {
    next(error);
  }
}

export async function getAnalytics(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const location = await resolveTargetLocation(req);
    const days = parseOptionalNumber(req.query.days) ?? 14;
    const analytics = await climateAnalyticsService.getCityAnalytics(location, days);
    res.status(200).json({
      success: true,
      data: analytics,
    });
  } catch (error) {
    next(error);
  }
}

export async function getMapLayers(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const location = await resolveTargetLocation(req);
    const radiusMeters = Math.min(
      Math.max(parseOptionalNumber(req.query.radiusMeters) ?? 15000, 1000),
      50000,
    );
    const centerCoordinates: [number, number] = [location.longitude, location.latitude];
    const centerPoint = {
      type: 'Point' as const,
      coordinates: centerCoordinates,
    };
    const radiusRadians = radiusMeters / 6378100;

    const [weatherOutcome, aqOutcome, reports, services, places, stations] = await Promise.all([
      weatherService.getWeatherOptional(location),
      airQualityService.getAirQualityOptional(location),
      Report.find({
        location: { $geoWithin: { $centerSphere: [centerCoordinates, radiusRadians] } },
      })
        .sort({ createdAt: -1 })
        .limit(120)
        .select('title description category status priority location verified createdAt isAnonymous')
        .maxTimeMS(4000)
        .lean(),
      PublicService.find({
        location: { $near: { $geometry: centerPoint, $maxDistance: radiusMeters } },
      })
        .limit(100)
        .select('name category address phone location isEmergency')
        .maxTimeMS(4000)
        .lean(),
      Place.find({
        location: { $near: { $geometry: centerPoint, $maxDistance: radiusMeters } },
      })
        .limit(100)
        .select('name category address location averageRating visitingHours')
        .maxTimeMS(4000)
        .lean(),
      MonitoringStation.find({
        location: { $near: { $geometry: centerPoint, $maxDistance: 40000 } },
        isActive: true,
      })
        .limit(20)
        .maxTimeMS(4000)
        .lean(),
    ]);

    const weather = weatherOutcome.weather;
    const airQuality = aqOutcome.airQuality;
    const pollutionCategories = new Set(['pollution', 'air-pollution', 'industrial-pollution', 'open-burning']);
    const waterCategories = new Set(['water-contamination', 'water-leakage']);
    const waterloggingCategories = new Set(['waterlogging', 'drainage-blockage']);

    res.status(200).json({
      success: true,
      data: {
        location,
        weatherPin: weather
          ? {
              coordinates: [location.longitude, location.latitude],
              temperatureC: weather.current.temperatureC,
              condition: weather.current.condition,
              humidityPct: weather.current.humidityPct,
              dataType: weather.dataType,
              provider: weather.provider,
              attribution: weather.attribution,
            }
          : null,
        weatherAvailable: weatherOutcome.weatherAvailable,
        weatherStatus: weatherOutcome.weatherStatus,
        airQualityAvailable: aqOutcome.airQualityAvailable,
        airQualityStatus: aqOutcome.airQualityStatus,
        airQualityGrid: {
          coordinates: [location.longitude, location.latitude],
          overallAqi: airQuality.overallAqi,
          aqiCategory: airQuality.aqiCategory,
          aqiColorHex: airQuality.aqiColorHex,
          isOfficialAqi: airQuality.isOfficialAqi,
          dataType: airQuality.dataType,
          provider: airQuality.provider,
        },
        layers: {
          aqiStations: stations,
          pollutionHotspots: reports.filter((r) => pollutionCategories.has(r.category)),
          garbageHotspots: reports.filter((r) => r.category === 'garbage'),
          waterContamination: reports.filter((r) => waterCategories.has(r.category)),
          waterlogging: reports.filter((r) => waterloggingCategories.has(r.category)),
          civicReports: reports,
          hospitals: services.filter((s) => s.category === 'hospital'),
          publicServices: services,
          greenSpaces: places.filter((p) =>
            ['park', 'lake', 'waterfall', 'viewpoint'].includes(p.category),
          ),
          heritage: places.filter((p) =>
            ['fort', 'temple', 'museum'].includes(p.category),
          ),
        },
        retrievedAt: new Date().toISOString(),
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function askAssistant(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const question =
      typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    if (!question || question.length < 3 || question.length > 500) {
      res.status(400).json({
        success: false,
        message: 'Question must be between 3 and 500 characters.',
      });
      return;
    }

    const location = await indiaLocationService.resolveLocation({
      slug: typeof req.body?.slug === 'string' ? req.body.slug : undefined,
      city: typeof req.body?.city === 'string' ? req.body.city : undefined,
      lat: parseOptionalNumber(req.body?.lat),
      lon: parseOptionalNumber(req.body?.lon),
    });

    const [weatherOutcome, aqOutcome] = await Promise.all([
      weatherService.getWeatherOptional(location),
      airQualityService.getAirQualityOptional(location),
    ]);
    const airQuality = aqOutcome.airQuality;
    const alerts = await environmentalAlertService.syncAndGetActiveAlerts({
      location,
      weather: weatherOutcome.weather,
      airQuality,
    });

    const rawHistory = Array.isArray(req.body?.history) ? req.body.history : [];
    const history = rawHistory
      .filter(
        (turn: any) =>
          turn &&
          (turn.role === 'user' || turn.role === 'assistant') &&
          typeof turn.text === 'string' &&
          turn.text.trim().length > 0,
      )
      .slice(-8)
      .map((turn: { role: 'user' | 'assistant'; text: string }) => ({
        role: turn.role,
        text: turn.text.trim().slice(0, 400),
      }));

    const response = await cityIntelligenceAIService.answerQuestion(
      question,
      location,
      weatherOutcome.weather,
      airQuality,
      alerts,
      history,
    );

    res.status(200).json({
      success: true,
      data: {
        location,
        ...response,
        weatherAvailable: weatherOutcome.weatherAvailable,
        weatherStatus: weatherOutcome.weatherStatus,
        airQualityAvailable: aqOutcome.airQualityAvailable,
        airQualityStatus: aqOutcome.airQualityStatus,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function getAssistantSummary(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const location = await resolveTargetLocation(req);
    const [weatherOutcome, aqOutcome] = await Promise.all([
      weatherService.getWeatherOptional(location),
      airQualityService.getAirQualityOptional(location),
    ]);
    const airQuality = aqOutcome.airQuality;
    const alerts = await environmentalAlertService.syncAndGetActiveAlerts({
      location,
      weather: weatherOutcome.weather,
      airQuality,
    });
    const summary = await cityIntelligenceAIService.detectPatternsAndSummarize(
      location,
      weatherOutcome.weather,
      airQuality,
      alerts,
    );
    res.status(200).json({
      success: true,
      data: {
        ...summary,
        weatherAvailable: weatherOutcome.weatherAvailable,
        weatherStatus: weatherOutcome.weatherStatus,
        airQualityAvailable: aqOutcome.airQualityAvailable,
        airQualityStatus: aqOutcome.airQualityStatus,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function analyzeEnvironmentalImage(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.userId) {
      res.status(401).json({ success: false, message: 'Not authenticated.' });
      return;
    }
    const imageUrl = typeof req.body?.imageUrl === 'string' ? req.body.imageUrl.trim() : '';
    const description =
      typeof req.body?.description === 'string' ? req.body.description.trim() : undefined;

    if (!imageUrl) {
      res.status(400).json({ success: false, message: 'imageUrl is required.' });
      return;
    }

    try {
      validateVisionImageUrl(imageUrl);
    } catch (error: unknown) {
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Invalid imageUrl.',
      });
      return;
    }

    const result = await cityIntelligenceAIService.analyzeImage(imageUrl, description);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function getScores(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const location = await resolveTargetLocation(req);
    const [weatherOutcome, aqOutcome] = await Promise.all([
      weatherService.getWeatherOptional(location),
      airQualityService.getAirQualityOptional(location),
    ]);
    const scores = await cityIntelligenceScoreService.computeCityIntelligenceOverview(
      location,
      weatherOutcome.weather,
      aqOutcome.airQuality,
    );
    res.status(200).json({
      success: true,
      data: {
        ...scores,
        weatherAvailable: weatherOutcome.weatherAvailable,
        weatherStatus: weatherOutcome.weatherStatus,
        airQualityAvailable: aqOutcome.airQualityAvailable,
        airQualityStatus: aqOutcome.airQualityStatus,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function getSmartCityCapabilities(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const location = await resolveTargetLocation(req);
    const [weatherOutcome, disasterPreparedness, mobilityAndGreen] = await Promise.all([
      weatherService.getWeatherOptional(location),
      smartCityCapabilitiesService.getDisasterPreparedness(location),
      smartCityCapabilitiesService.getMobilityAndGreenSpaces(location),
    ]);

    const solarPotential = smartCityCapabilitiesService.getSolarPotential(
      location,
      weatherOutcome.weather,
    );
    const challenges = smartCityCapabilitiesService.getCitizenChallenges(location);

    res.status(200).json({
      success: true,
      data: {
        location,
        disasterPreparedness,
        solarPotential,
        mobilityAndGreen,
        challenges,
        weatherAvailable: weatherOutcome.weatherAvailable,
        weatherStatus: weatherOutcome.weatherStatus,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function estimateCarbonFootprint(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const body = req.body ?? {};
    const result = smartCityCapabilitiesService.calculateEducationalCarbonFootprint({
      carKmPerWeek: parseOptionalNumber(body.carKmPerWeek),
      twoWheelerKmPerWeek: parseOptionalNumber(body.twoWheelerKmPerWeek),
      busTrainKmPerWeek: parseOptionalNumber(body.busTrainKmPerWeek),
      monthlyElectricityKwh: parseOptionalNumber(body.monthlyElectricityKwh),
      lpgCylindersPerMonth: parseOptionalNumber(body.lpgCylindersPerMonth),
    });
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function getPreferences(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.userId) {
      res.status(401).json({ success: false, message: 'Not authenticated.' });
      return;
    }

    let pref = await EnvironmentalPreference.findOne({ user: req.userId }).lean();
    if (!pref) {
      pref = await EnvironmentalPreference.create({ user: req.userId });
    }
    res.status(200).json({ success: true, data: { preferences: pref } });
  } catch (error) {
    next(error);
  }
}

export async function updatePreferences(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.userId) {
      res.status(401).json({ success: false, message: 'Not authenticated.' });
      return;
    }

    const update: Record<string, unknown> = {};
    const body = req.body ?? {};

    if (body.temperatureUnit === 'C' || body.temperatureUnit === 'F') {
      update.temperatureUnit = body.temperatureUnit;
    }
    if (body.windSpeedUnit === 'kmh' || body.windSpeedUnit === 'ms') {
      update.windSpeedUnit = body.windSpeedUnit;
    }
    if (typeof body.primaryLocationSlug === 'string' && body.primaryLocationSlug.trim()) {
      update.primaryLocationSlug = body.primaryLocationSlug.trim().toLowerCase();
    }
    if (typeof body.locationConsentGranted === 'boolean') {
      update.locationConsentGranted = body.locationConsentGranted;
    }
    if (body.alertPreferences && typeof body.alertPreferences === 'object') {
      const incoming = body.alertPreferences as Record<string, unknown>;
      const alertBoolFields = [
        'heatwave',
        'heavyRainfall',
        'poorAqi',
        'extremeUv',
        'waterlogging',
        'thunderstorm',
      ] as const;
      for (const key of alertBoolFields) {
        if (typeof incoming[key] === 'boolean') {
          update[`alertPreferences.${key}`] = incoming[key];
        }
      }
      if (typeof incoming.aqiThreshold === 'number' && Number.isFinite(incoming.aqiThreshold)) {
        update['alertPreferences.aqiThreshold'] = Math.min(
          450,
          Math.max(50, Math.round(incoming.aqiThreshold)),
        );
      }
    }
    if (Array.isArray(body.savedLocations)) {
      update.savedLocations = body.savedLocations.slice(0, 10);
    }

    const preferences = await EnvironmentalPreference.findOneAndUpdate(
      { user: req.userId },
      { $set: update },
      { returnDocument: 'after', upsert: true },
    ).lean();

    res.status(200).json({
      success: true,
      message: 'Environmental preferences updated.',
      data: { preferences },
    });
  } catch (error) {
    next(error);
  }
}
