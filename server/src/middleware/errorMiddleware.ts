import type { Request, Response, NextFunction } from 'express';

export interface AppErrorOptions {
  statusCode?: number | undefined;
  isOperational?: boolean | undefined;
  code?: string | undefined;
  category?: string | undefined;
  data?: unknown;
}

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly isOperational: boolean;
  public readonly code?: string | undefined;
  public readonly category?: string | undefined;
  public readonly data?: unknown;

  constructor(
    message: string,
    statusCodeOrOptions: number | AppErrorOptions = 500,
    isOperational = true,
  ) {
    super(message);
    if (typeof statusCodeOrOptions === 'number') {
      this.statusCode = statusCodeOrOptions;
      this.isOperational = isOperational;
    } else {
      this.statusCode = statusCodeOrOptions.statusCode ?? 500;
      this.isOperational = statusCodeOrOptions.isOperational ?? true;
      this.code = statusCodeOrOptions.code;
      this.category = statusCodeOrOptions.category;
      this.data = statusCodeOrOptions.data;
    }
    this.name = 'AppError';
  }
}

/**
 * Strips credentials, API keys, JWTs, bearer tokens, and sensitive query parameters
 * from error messages before logging.
 */
export function sanitizeErrorMessage(raw: unknown): string {
  const text =
    typeof raw === 'string'
      ? raw
      : raw instanceof Error
        ? raw.message
        : 'Unknown error';

  if (!text.trim()) {
    return 'Unknown error';
  }

  return text
    .replace(/(mongodb(?:\+srv)?:\/\/)[^@\s]+@/gi, '$1[REDACTED]@')
    .replace(
      /(https?:\/\/)[^/\s:@]+:[^/\s@]+@/gi,
      '$1[REDACTED]@',
    )
    .replace(
      /([?&](?:key|api[_-]?key|apikey|token|access[_-]?token|secret|password|auth|signature)=)[^&\s"'<>]+/gi,
      '$1[REDACTED]',
    )
    .replace(/\bbearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
    .replace(
      /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
      '[JWT_REDACTED]',
    )
    .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, '[API_KEY_REDACTED]')
    .replace(/\bsk-[A-Za-z0-9_-]{16,}\b/g, '[API_KEY_REDACTED]')
    .replace(
      /\b(authorization|api[_-]?key|api[_-]?secret|password|passwd|secret|token|jwt)\b\s*[:=]\s*[^\s,;]+/gi,
      '$1=[REDACTED]',
    );
}

function getSafeRouteLabel(req: Request): string {
  const combined = `${req.baseUrl || ''}${req.path || ''}`.trim();
  if (combined) return combined;
  const rawUrl = (req.originalUrl || '/').split('?')[0];
  return rawUrl || '/';
}

function extractErrorCategory(err: unknown): string {
  if (typeof err === 'object' && err !== null) {
    if (
      'category' in err &&
      typeof (err as { category?: unknown }).category === 'string' &&
      (err as { category: string }).category.trim()
    ) {
      return (err as { category: string }).category.trim();
    }
    if (
      'name' in err &&
      typeof (err as { name?: unknown }).name === 'string' &&
      (err as { name: string }).name.trim()
    ) {
      return (err as { name: string }).name.trim();
    }
  }
  return 'unexpected_error';
}

export interface ErrorTelemetryEvent {
  timestamp: string;
  source: 'http' | 'process';
  method?: string;
  route?: string;
  category: string;
  status: number;
  message: string;
}

export type ErrorTrackerFn = (event: ErrorTelemetryEvent) => void | Promise<void>;

let customErrorTracker: ErrorTrackerFn | null = null;

/**
 * Registers an external error tracking sink (e.g., Sentry/OTel/Datadog adapter)
 * receiving already-sanitized ErrorTelemetryEvent records.
 */
export function registerErrorTracker(tracker: ErrorTrackerFn | null): void {
  customErrorTracker = tracker;
}

export function getErrorMonitoringStatus(): {
  enabled: boolean;
  mode: 'custom-hook' | 'webhook' | 'structured-console';
} {
  if (customErrorTracker) {
    return { enabled: true, mode: 'custom-hook' };
  }
  const webhook = process.env.ERROR_REPORTING_WEBHOOK_URL?.trim();
  if (webhook && /^https:\/\//i.test(webhook)) {
    return { enabled: true, mode: 'webhook' };
  }
  return { enabled: true, mode: 'structured-console' };
}

export function emitUnexpectedErrorTelemetry(event: ErrorTelemetryEvent): void {
  if (customErrorTracker) {
    try {
      void Promise.resolve(customErrorTracker(event)).catch(() => {});
    } catch {
      // Never allow telemetry failure to crash request handling
    }
  }

  const webhook = process.env.ERROR_REPORTING_WEBHOOK_URL?.trim();
  if (webhook && /^https:\/\//i.test(webhook)) {
    void fetch(webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(event),
      signal: AbortSignal.timeout(3000),
    }).catch(() => {});
  }
}

function logServerError(
  req: Request,
  status: number,
  category: string,
  err: unknown,
): void {
  const payload: ErrorTelemetryEvent = {
    timestamp: new Date().toISOString(),
    source: 'http',
    method: req.method,
    route: getSafeRouteLabel(req),
    category,
    status,
    message: sanitizeErrorMessage(err),
  };
  console.error('[SERPENTIS Error]', JSON.stringify(payload));
  if (status >= 500) {
    emitUnexpectedErrorTelemetry(payload);
  }
}

export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${getSafeRouteLabel(req)}`,
  });
}

export function errorMiddleware(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const isProd = process.env.NODE_ENV === 'production';

  if (err instanceof AppError) {
    if (err.statusCode >= 500) {
      logServerError(req, err.statusCode, extractErrorCategory(err), err);
    }

    const body: Record<string, unknown> = {
      success: false,
      message: err.message,
    };
    if (err.code) {
      body.code = err.code;
    }
    if (err.data !== undefined) {
      body.data = err.data;
    }
    res.status(err.statusCode).json(body);
    return;
  }

  // Handle malformed JSON request bodies cleanly as HTTP 400
  if (
    typeof err === 'object' &&
    err !== null &&
    (err as { type?: unknown }).type === 'entity.parse.failed'
  ) {
    res.status(400).json({
      success: false,
      message: 'Invalid JSON request body.',
    });
    return;
  }

  // Handle Mongoose validation / cast errors cleanly without leaking internals
  if (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err as { name?: string }).name === 'ValidationError'
  ) {
    res.status(400).json({
      success: false,
      message: (err as { message?: string }).message || 'Validation failed.',
    });
    return;
  }

  if (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err as { name?: string }).name === 'CastError'
  ) {
    res.status(400).json({
      success: false,
      message: 'Invalid identifier format.',
    });
    return;
  }

  if (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: number }).code === 11000
  ) {
    res.status(409).json({
      success: false,
      message: 'Duplicate resource conflict.',
    });
    return;
  }

  const category = extractErrorCategory(err);
  logServerError(req, 500, category, err);

  const clientMessage =
    err instanceof Error && !isProd
      ? err.message
      : 'An unexpected server error occurred.';

  res.status(500).json({
    success: false,
    message: clientMessage,
  });
}
