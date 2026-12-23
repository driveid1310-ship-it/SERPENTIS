import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export interface RequestWithId extends Request {
  requestId?: string | undefined;
}

const SAFE_REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{8,64}$/;

export function resolveRequestId(req: Request): string {
  const header = req.header('x-request-id')?.trim();
  if (header && SAFE_REQUEST_ID_PATTERN.test(header)) {
    return header;
  }
  return randomUUID();
}

/**
 * Emits structured JSON request telemetry while never logging query strings,
 * Authorization headers, cookies, or request bodies.
 */
export function requestLoggerMiddleware(
  req: RequestWithId,
  res: Response,
  next: NextFunction,
): void {
  const requestId = resolveRequestId(req);
  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  const startedAt = process.hrtime.bigint();

  res.on('finish', () => {
    // Avoid noisy health-probe logs in local/test runs unless a failure occurs
    const cleanPath = (req.originalUrl || req.url || '/').split('?')[0] || '/';
    if (
      process.env.NODE_ENV !== 'production' &&
      (cleanPath === '/health' || cleanPath === '/ready') &&
      res.statusCode < 400
    ) {
      return;
    }

    const elapsedMs =
      Math.round(Number(process.hrtime.bigint() - startedAt) / 10_000) / 100;
    const level =
      res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';

    const logEntry = {
      level,
      timestamp: new Date().toISOString(),
      requestId,
      method: req.method,
      path: cleanPath,
      status: res.statusCode,
      durationMs: elapsedMs,
    };

    if (level === 'error') {
      console.error('[SERPENTIS HTTP]', JSON.stringify(logEntry));
    } else if (process.env.ENABLE_STRUCTURED_HTTP_LOGS !== 'false') {
      console.info('[SERPENTIS HTTP]', JSON.stringify(logEntry));
    }
  });

  next();
}
