import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import mongoose from 'mongoose';

import authRoutes from './routes/authRoutes.js';
import reportRoutes from './routes/reportRoutes.js';
import commentRoutes from './routes/commentRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import sosRoutes from './routes/sosRoutes.js';
import userRoutes from './routes/userRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import placeRoutes from './routes/placeRoutes.js';
import publicServiceRoutes from './routes/publicServiceRoutes.js';
import groupRoutes from './routes/groupRoutes.js';
import environmentalRoutes from './routes/environmentalRoutes.js';
import { errorMiddleware, getErrorMonitoringStatus, notFoundHandler } from './middleware/errorMiddleware.js';
import { requestLoggerMiddleware } from './middleware/requestLogger.js';
import {
  createRateLimiter,
  parseTrustProxySetting,
} from './middleware/rateLimitMiddleware.js';
import { getDatabaseHealthSummary } from './config/database.js';
import { getCorsOrigins } from './config/envValidation.js';
import { isCloudinaryConfigured } from './config/cloudinary.js';
import { getEmailConfigurationStatus } from './services/emailService.js';
import { weatherService } from './services/weather/WeatherService.js';
import { airQualityService } from './services/air-quality/AirQualityService.js';
import { cityIntelligenceAIService } from './services/ai/CityIntelligenceAIService.js';
import { environmentalCache } from './services/environmental/EnvironmentalCacheService.js';
import { fcmPushService } from './services/push/FcmPushService.js';

const app = express();

// Trust proxy ONLY when explicitly configured via TRUST_PROXY (e.g. TRUST_PROXY=1 behind Render/Cloudflare)
app.set('trust proxy', parseTrustProxySetting(process.env.TRUST_PROXY));

const corsOrigins = getCorsOrigins();

app.use(
  cors({
    origin: corsOrigins,
  }),
);
app.use(express.json({ limit: '1mb' }));

// Security headers & structured request logging
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});
app.use(requestLoggerMiddleware);

const WRITE_METHODS = ['POST', 'PUT', 'PATCH', 'DELETE'] as const;

const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 100,
  keyPrefix: 'auth',
  message: 'Too many authentication attempts. Please try again later.',
});

const reportsReadLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 180,
  keyPrefix: 'reports',
});
const reportsWriteLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 40,
  methods: WRITE_METHODS,
  keyPrefix: 'reports-write',
  message: 'Too many report submissions or updates. Please wait before trying again.',
});

const commentsLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 160,
  keyPrefix: 'comments',
});
const commentsWriteLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 50,
  methods: WRITE_METHODS,
  keyPrefix: 'comments-write',
  message: 'Too many comment actions. Please slow down and try again shortly.',
});

const groupsLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 150,
  keyPrefix: 'groups',
});
const groupsWriteLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 45,
  methods: WRITE_METHODS,
  keyPrefix: 'groups-write',
  message: 'Too many community group actions. Please wait before trying again.',
});

const placesLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 180,
  keyPrefix: 'places',
});
const placesWriteLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 40,
  methods: WRITE_METHODS,
  keyPrefix: 'places-write',
  message: 'Too many place review or update requests. Please try again later.',
});

const usersLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 150,
  keyPrefix: 'users',
});
const usersWriteLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 50,
  methods: WRITE_METHODS,
  keyPrefix: 'users-write',
  message: 'Too many profile or user update requests. Please try again later.',
});

const generalApiLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 180,
  keyPrefix: 'api-general',
});

app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/admin', generalApiLimiter, adminRoutes);
app.use('/api/reports', reportsReadLimiter, reportsWriteLimiter, reportRoutes);
app.use('/api/comments', commentsLimiter, commentsWriteLimiter, commentRoutes);
app.use('/api/sos', generalApiLimiter, sosRoutes);
app.use('/api/users', usersLimiter, usersWriteLimiter, userRoutes);
app.use('/api/notifications', generalApiLimiter, notificationRoutes);
app.use('/api/places', placesLimiter, placesWriteLimiter, placeRoutes);
app.use('/api/public-services', placesLimiter, publicServiceRoutes);
app.use('/api/groups', groupsLimiter, groupsWriteLimiter, groupRoutes);
app.use('/api/environment', environmentalRoutes);

app.get('/health', (_req: Request, res: Response) => {
  const dbHealth = getDatabaseHealthSummary();

  res.status(200).json({
    success: true,
    service: 'SERPENTIS API',
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    database: dbHealth,
    providers: {
      weather: weatherService.getProviderStatus(),
      airQuality: airQualityService.getProviderStatus(),
      ai: cityIntelligenceAIService.getProviderStatus(),
      imageUpload: {
        provider: 'cloudinary',
        configured: isCloudinaryConfigured(),
      },
      email: getEmailConfigurationStatus(),
      push: fcmPushService.getConfigurationStatus(),
    },
    operations: {
      errorMonitoring: getErrorMonitoringStatus(),
      rateLimitStore: 'in-memory',
      cacheStore: 'in-memory',
    },
    cache: environmentalCache.getStats(),
  });
});

app.get('/ready', (_req: Request, res: Response) => {
  const dbHealth = getDatabaseHealthSummary();
  const isReady = mongoose.connection.readyState === 1;

  res.status(isReady ? 200 : 503).json({
    success: isReady,
    service: 'SERPENTIS API',
    status: isReady ? 'ready' : 'not_ready',
    timestamp: new Date().toISOString(),
    database: dbHealth,
  });
});

app.get('/', (_req: Request, res: Response) => {
  res.json({
    success: true,
    message: 'Welcome to the SERPENTIS API 🚀',
  });
});

app.use(notFoundHandler);
app.use(errorMiddleware);

export default app;
