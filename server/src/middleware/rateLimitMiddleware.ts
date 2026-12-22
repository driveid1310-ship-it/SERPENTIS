import type { Request, Response, NextFunction } from 'express';

interface Bucket {
  count: number;
  resetAt: number;
}

export interface RateLimitOptions {
  windowMs: number;
  maxRequests: number;
  keyPrefix?: string | undefined;
  message?: string | undefined;
  /**
   * Optional HTTP method allowlist for this limiter (e.g. ['POST', 'PATCH', 'DELETE']).
   * Requests with other methods pass straight through without consuming this bucket.
   */
  methods?: readonly string[] | undefined;
}

/**
 * Parse TRUST_PROXY env configuration safely.
 * Defaults to false so arbitrary clients cannot spoof X-Forwarded-For directly.
 * Set TRUST_PROXY=1 (or true) only when deployed behind a trusted reverse proxy hop.
 */
export function parseTrustProxySetting(
  raw: string | undefined,
): boolean | number | string {
  const value = (raw ?? '').trim().toLowerCase();
  if (!value || value === 'false' || value === '0' || value === 'off') {
    return false;
  }
  if (value === 'true' || value === 'on') {
    return 1;
  }
  if (/^\d+$/.test(value)) {
    const hops = Number(value);
    return hops > 0 ? hops : false;
  }
  return raw!.trim();
}

/**
 * Extract the client IP using Express's trust-proxy-aware `req.ip` rather than
 * blindly reading user-controlled `x-forwarded-for` headers.
 */
export function extractClientIp(req: Request): string {
  const candidate = req.ip || req.socket?.remoteAddress || 'unknown';
  return candidate.startsWith('::ffff:') ? candidate.slice(7) : candidate;
}

/**
 * Lightweight in-memory sliding-window rate limiter middleware.
 * Protects auth, reporting, community, place, user, AI, and environmental endpoints
 * from burst abuse without blindly trusting spoofable proxy headers.
 */
export function createRateLimiter(options: RateLimitOptions) {
  const buckets = new Map<string, Bucket>();
  const prefix = options.keyPrefix || 'global';
  const message =
    options.message || 'Too many requests. Please slow down and try again shortly.';
  const restrictedMethods = options.methods
    ? new Set(options.methods.map((m) => m.toUpperCase()))
    : null;

  return (req: Request, res: Response, next: NextFunction): void => {
    if (restrictedMethods && !restrictedMethods.has(req.method.toUpperCase())) {
      next();
      return;
    }

    const ip = extractClientIp(req);
    const key = `${prefix}:${ip}`;
    const now = Date.now();

    // Periodic cleanup if map grows
    if (buckets.size > 5000) {
      for (const [bKey, b] of buckets.entries()) {
        if (now > b.resetAt) buckets.delete(bKey);
      }
    }

    const existing = buckets.get(key);
    if (!existing || now > existing.resetAt) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
      res.setHeader('X-RateLimit-Remaining', String(Math.max(0, options.maxRequests - 1)));
      next();
      return;
    }

    existing.count += 1;
    const remaining = Math.max(0, options.maxRequests - existing.count);
    res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (existing.count > options.maxRequests) {
      const retryAfterSec = Math.ceil((existing.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(Math.max(1, retryAfterSec)));
      res.status(429).json({
        success: false,
        message,
      });
      return;
    }

    next();
  };
}
