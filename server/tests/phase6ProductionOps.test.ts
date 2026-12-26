import assert from 'node:assert/strict';
import http from 'node:http';
import { afterEach, describe, it } from 'node:test';
import mongoose from 'mongoose';
import app from '../src/app.js';
import connectDB, {
  getDatabaseHealthSummary,
  resetDatabaseHealthForTests,
} from '../src/config/database.js';
import {
  errorMiddleware,
  registerErrorTracker,
  type ErrorTelemetryEvent,
} from '../src/middleware/errorMiddleware.js';

const origNodeEnv = process.env.NODE_ENV;
const origWebhook = process.env.ERROR_REPORTING_WEBHOOK_URL;

afterEach(() => {
  registerErrorTracker(null);
  resetDatabaseHealthForTests();
  if (origNodeEnv === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = origNodeEnv;
  if (origWebhook === undefined) delete process.env.ERROR_REPORTING_WEBHOOK_URL;
  else process.env.ERROR_REPORTING_WEBHOOK_URL = origWebhook;
});

describe('Phase 6 — Production Operations, DB Recovery & Telemetry', () => {
  it('retries transient MongoDB startup failures and sanitizes credentials in health summary', async () => {
    let attempts = 0;
    const connected = await connectDB({
      uri: 'mongodb+srv://admin:SuperSecretPass@cluster0.mongodb.net/serpentis',
      maxAttempts: 3,
      baseDelayMs: 5,
      exitOnFailure: false,
      connectFn: async () => {
        attempts++;
        if (attempts < 3) {
          throw new Error(
            'connect failed mongodb+srv://admin:SuperSecretPass@cluster0.mongodb.net/serpentis',
          );
        }
        return {};
      },
    });

    assert.equal(connected, true);
    assert.equal(attempts, 3);
    const summary = getDatabaseHealthSummary();
    assert.equal(summary.reconnectCount, 1);
    assert.ok(summary.lastConnectedAt);
    assert.equal(summary.lastErrorMessage, null);

    // Exhausted retries reject without leaking credentials
    await assert.rejects(
      () =>
        connectDB({
          uri: 'mongodb+srv://u:p@host/db',
          maxAttempts: 2,
          baseDelayMs: 5,
          exitOnFailure: false,
          connectFn: async () => {
            throw new Error('auth error mongodb+srv://u:SecretToken@host/db');
          },
        }),
      /auth error/,
    );
    const failedSummary = getDatabaseHealthSummary();
    assert.ok(failedSummary.lastErrorMessage);
    assert.equal(failedSummary.lastErrorMessage?.includes('SecretToken'), false);
    assert.ok(failedSummary.lastErrorMessage?.includes('[REDACTED]'));
  });

  it('forwards sanitized 5xx errors to registered error tracker and omits secrets', async () => {
    const captured: ErrorTelemetryEvent[] = [];
    registerErrorTracker((event) => {
      captured.push(event);
    });

    const fakeReq = {
      method: 'GET',
      baseUrl: '/api/reports',
      path: '/crash',
      originalUrl: '/api/reports/crash?token=leakme',
    } as any;
    let statusCode = 0;
    let body: any;
    const fakeRes = {
      status(code: number) {
        statusCode = code;
        return this;
      },
      json(payload: unknown) {
        body = payload;
        return this;
      },
    } as any;

    process.env.NODE_ENV = 'production';
    errorMiddleware(
      new Error('Failed with bearer abcdefghijkl12345 and sk-supersecretapikey123456'),
      fakeReq,
      fakeRes,
      () => {},
    );

    assert.equal(statusCode, 500);
    assert.equal(body.message, 'An unexpected server error occurred.');
    assert.equal(captured.length, 1);
    assert.equal(captured[0]?.status, 500);
    assert.equal(captured[0]?.message.includes('abcdefghijkl12345'), false);
    assert.equal(captured[0]?.message.includes('sk-supersecretapikey123456'), false);
    assert.ok(captured[0]?.message.includes('[REDACTED]'));
  });

  it('exposes operational telemetry on /health, readiness state on /ready, and HSTS in production', async () => {
    process.env.NODE_ENV = 'production';
    const origDescriptor = Object.getOwnPropertyDescriptor(mongoose.connection, 'readyState');

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      const healthRes = await fetch(`${baseUrl}/health`);
      assert.equal(healthRes.status, 200);
      assert.ok(
        healthRes.headers.get('strict-transport-security')?.includes('max-age=31536000'),
      );
      assert.equal(healthRes.headers.get('x-dns-prefetch-control'), 'off');
      const healthJson = (await healthRes.json()) as any;
      assert.equal(typeof healthJson.uptimeSeconds, 'number');
      assert.equal(healthJson.operations.rateLimitStore, 'in-memory');
      assert.equal(healthJson.operations.cacheStore, 'in-memory');

      Object.defineProperty(mongoose.connection, 'readyState', {
        configurable: true,
        get: () => 0,
      });
      const notReadyRes = await fetch(`${baseUrl}/ready`);
      assert.equal(notReadyRes.status, 503);

      Object.defineProperty(mongoose.connection, 'readyState', {
        configurable: true,
        get: () => 1,
      });
      const readyRes = await fetch(`${baseUrl}/ready`);
      assert.equal(readyRes.status, 200);
      const readyJson = (await readyRes.json()) as any;
      assert.equal(readyJson.status, 'ready');
    } finally {
      if (origDescriptor) {
        Object.defineProperty(mongoose.connection, 'readyState', origDescriptor);
      }
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
