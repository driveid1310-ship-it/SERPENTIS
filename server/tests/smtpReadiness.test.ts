import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import User from '../src/models/User.js';
import PasswordReset from '../src/models/PasswordReset.js';
import {
  getMissingOrInvalidSmtpVariables,
  validateServerEnvironment,
} from '../src/config/envValidation.js';
import {
  EmailConfigurationError,
  assertEmailConfiguration,
  getEmailConfigurationStatus,
  isEmailConfigured,
  sendPasswordResetEmail,
  setEmailTransportFactoryForTests,
  verifyEmailTransport,
} from '../src/services/emailService.js';

const SMTP_ENV_KEYS = [
  'NODE_ENV',
  'MONGO_URI',
  'JWT_SECRET',
  'CORS_ORIGIN',
  'CLOUDINARY_CLOUD_NAME',
  'CLOUDINARY_API_KEY',
  'CLOUDINARY_API_SECRET',
  'SMTP_HOST',
  'SMTP_PORT',
  'SMTP_SECURE',
  'SMTP_USER',
  'SMTP_PASSWORD',
  'SMTP_FROM',
  'PASSWORD_RESET_SECRET',
] as const;

function startTestServer(): Promise<{ server: http.Server; baseUrl: string }> {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

function setValidSmtpEnv(): void {
  process.env.SMTP_HOST = 'smtp.gmail.com';
  process.env.SMTP_PORT = '465';
  process.env.SMTP_SECURE = 'true';
  process.env.SMTP_USER = 'alerts@serpentis.example';
  process.env.SMTP_PASSWORD = 'dummy-app-pass-for-unit-test';
  process.env.SMTP_FROM = '"SERPENTIS" <alerts@serpentis.example>';
  process.env.PASSWORD_RESET_SECRET = '0a1b2c3d4e5f60718293a4b5c6d7e8f9a0b1c2d3e4f5';
}

describe('SERPENTIS Production SMTP Readiness & Diagnostics', () => {
  const prevEnv: Partial<Record<(typeof SMTP_ENV_KEYS)[number], string | undefined>> = {};
  for (const key of SMTP_ENV_KEYS) {
    prevEnv[key] = process.env[key];
  }

  const originalUserFindById = User.findById;
  const originalUserFindOne = User.findOne;
  const originalResetUpdateOne = PasswordReset.updateOne;
  const originalResetFindOneAndUpdate = PasswordReset.findOneAndUpdate;

  afterEach(() => {
    setEmailTransportFactoryForTests(null);
    User.findById = originalUserFindById;
    User.findOne = originalUserFindOne;
    PasswordReset.updateOne = originalResetUpdateOne;
    PasswordReset.findOneAndUpdate = originalResetFindOneAndUpdate;

    for (const key of SMTP_ENV_KEYS) {
      const original = prevEnv[key];
      if (original === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = original;
      }
    }
  });

  it('validates all six SMTP variables and PASSWORD_RESET_SECRET without exposing secrets', () => {
    process.env.NODE_ENV = 'production';
    process.env.MONGO_URI = 'mongodb+srv://cluster.example/serpentis';
    process.env.JWT_SECRET = '9f8e7d6c5b4a392817263544536271809a8b7c6d';
    process.env.CORS_ORIGIN = 'https://app.serpentis.example';
    process.env.CLOUDINARY_CLOUD_NAME = 'serpentis-cloud';
    process.env.CLOUDINARY_API_KEY = 'cloudinary-key';
    process.env.CLOUDINARY_API_SECRET = 'cloudinary-secret';

    delete process.env.SMTP_HOST;
    delete process.env.SMTP_PORT;
    delete process.env.SMTP_SECURE;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASSWORD;
    delete process.env.SMTP_FROM;
    process.env.PASSWORD_RESET_SECRET = '<replace-with-random-secret>';

    const missing = getMissingOrInvalidSmtpVariables();
    assert.deepEqual(missing, [
      'SMTP_HOST',
      'SMTP_PORT',
      'SMTP_SECURE',
      'SMTP_USER',
      'SMTP_PASSWORD',
      'SMTP_FROM',
    ]);

    const incompleteValidation = validateServerEnvironment();
    assert.equal(incompleteValidation.valid, true);
    assert.ok(
      incompleteValidation.warnings.some((w) =>
        ['SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM'].every(
          (name) => w.includes(name),
        ),
      ),
    );
    assert.ok(
      incompleteValidation.warnings.some((w) => w.includes('PASSWORD_RESET_SECRET')),
    );
    assert.equal(
      incompleteValidation.warnings.some((w) => w.includes('<replace-with-random-secret>')),
      false,
    );

    setValidSmtpEnv();
    assert.deepEqual(getMissingOrInvalidSmtpVariables(), []);

    const fullValidation = validateServerEnvironment();
    assert.equal(fullValidation.valid, true);
    assert.deepEqual(fullValidation.warnings, []);
  });

  it('rejects incomplete or malformed SMTP configurations and hides sensitive details', () => {
    setValidSmtpEnv();
    assert.equal(isEmailConfigured(), true);
    assert.doesNotThrow(() => assertEmailConfiguration());

    const status = getEmailConfigurationStatus();
    assert.deepEqual(status, {
      provider: 'smtp',
      configured: true,
      passwordResetSecretConfigured: true,
      ready: true,
      liveConnectivityVerified: false,
      verificationMode: 'configuration-only',
    });

    const invalidCases: Array<() => void> = [
      () => { delete process.env.SMTP_HOST; },
      () => { process.env.SMTP_PORT = '0'; },
      () => { process.env.SMTP_PORT = '70000'; },
      () => { process.env.SMTP_PORT = 'abc'; },
      () => { process.env.SMTP_SECURE = 'yes'; },
      () => { delete process.env.SMTP_USER; },
      () => { process.env.SMTP_PASSWORD = '   '; },
      () => { delete process.env.SMTP_FROM; },
    ];

    for (const mutate of invalidCases) {
      setValidSmtpEnv();
      mutate();
      assert.equal(isEmailConfigured(), false);
      assert.throws(() => assertEmailConfiguration(), EmailConfigurationError);
    }

    setValidSmtpEnv();
    process.env.SMTP_PORT = '587';
    process.env.SMTP_SECURE = 'false';
    assert.equal(isEmailConfigured(), true);
  });

  it('returns unconfigured immediately from verifyEmailTransport when SMTP env is incomplete', async () => {
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_PASSWORD;

    let transportCreated = false;
    setEmailTransportFactoryForTests(() => {
      transportCreated = true;
      return {
        verify: async () => true,
        sendMail: async () => ({}),
      };
    });

    const res = await verifyEmailTransport();
    assert.equal(transportCreated, false);
    assert.equal(res.configured, false);
    assert.equal(res.verified, false);
    assert.equal(res.status, 'unconfigured');
  });

  it('verifies SMTP transport cleanly via mocked transporter.verify() without sending mail and closes transport', async () => {
    setValidSmtpEnv();
    let verifyCalled = false;
    let sendMailCalled = false;
    let closeCalled = false;

    setEmailTransportFactoryForTests((options) => {
      assert.equal(options.host, 'smtp.gmail.com');
      assert.equal(options.port, 465);
      assert.equal(options.secure, true);
      return {
        verify: async () => {
          verifyCalled = true;
          return true;
        },
        sendMail: async () => {
          sendMailCalled = true;
          return {};
        },
        close: () => {
          closeCalled = true;
        },
      };
    });

    const res = await verifyEmailTransport();
    assert.equal(verifyCalled, true);
    assert.equal(sendMailCalled, false);
    assert.equal(closeCalled, true);
    assert.equal(res.configured, true);
    assert.equal(res.verified, true);
    assert.equal(res.passwordResetSecretConfigured, true);
    assert.equal(res.status, 'verified');
    assert.equal(JSON.stringify(res).includes('dummy-app-pass-for-unit-test'), false);
    assert.equal(JSON.stringify(res).includes('alerts@serpentis.example'), false);
  });

  it('sanitizes SMTP auth failures, connection errors, and timeouts without leaking secrets', async () => {
    setValidSmtpEnv();

    // 1. Auth failure
    let closedOnAuthFail = false;
    setEmailTransportFactoryForTests(() => ({
      verify: async () => {
        const err = Object.assign(
          new Error(
            '535-5.7.8 Invalid credentials for alerts@serpentis.example password=dummy-app-pass-for-unit-test',
          ),
          { code: 'EAUTH', responseCode: 535 },
        );
        throw err;
      },
      sendMail: async () => ({}),
      close: () => {
        closedOnAuthFail = true;
      },
    }));

    const authResult = await verifyEmailTransport();
    assert.equal(closedOnAuthFail, true);
    assert.equal(authResult.configured, true);
    assert.equal(authResult.verified, false);
    assert.equal(authResult.status, 'auth_failed');
    assert.equal(authResult.errorCode, 'EAUTH');
    assert.equal(JSON.stringify(authResult).includes('dummy-app-pass-for-unit-test'), false);
    assert.equal(JSON.stringify(authResult).includes('alerts@serpentis.example'), false);

    // 2. Timeout
    let closedOnTimeout = false;
    setEmailTransportFactoryForTests(() => ({
      verify: () => new Promise(() => {}),
      sendMail: async () => ({}),
      close: () => {
        closedOnTimeout = true;
      },
    }));

    const timeoutResult = await verifyEmailTransport({ timeoutMs: 25 });
    assert.equal(closedOnTimeout, true);
    assert.equal(timeoutResult.configured, true);
    assert.equal(timeoutResult.verified, false);
    assert.equal(timeoutResult.status, 'timeout');
    assert.equal(timeoutResult.errorCode, 'ETIMEDOUT');

    // 3. Low-level socket/connection error
    let closedOnConnFail = false;
    setEmailTransportFactoryForTests(() => ({
      verify: async () => {
        const err = Object.assign(
          new Error('connect ECONNREFUSED 10.0.0.9:465 secret=dummy-app-pass-for-unit-test'),
          { code: 'ECONNREFUSED' },
        );
        throw err;
      },
      sendMail: async () => ({}),
      close: () => {
        closedOnConnFail = true;
      },
    }));

    const connResult = await verifyEmailTransport();
    assert.equal(closedOnConnFail, true);
    assert.equal(connResult.configured, true);
    assert.equal(connResult.verified, false);
    assert.equal(connResult.status, 'connection_failed');
    assert.equal(connResult.errorCode, 'ECONNREFUSED');
    assert.equal(JSON.stringify(connResult).includes('10.0.0.9'), false);
    assert.equal(JSON.stringify(connResult).includes('dummy-app-pass-for-unit-test'), false);
  });

  it('reports config-only email readiness on /health and restricts SMTP verification strictly to admins', async () => {
    process.env.JWT_SECRET = 'test-release-hardening-secret-32-bytes-minimum';
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_PASSWORD;

    let transportInstantiations = 0;
    setEmailTransportFactoryForTests(() => {
      transportInstantiations += 1;
      return {
        verify: async () => true,
        sendMail: async () => ({}),
        close: () => {},
      };
    });

    const { server, baseUrl } = await startTestServer();
    try {
      // Public /health succeeds (200) even when SMTP is unconfigured and never opens SMTP connections
      const healthRes = await fetch(`${baseUrl}/health`);
      assert.equal(healthRes.status, 200);
      assert.equal(transportInstantiations, 0);
      const healthJson = (await healthRes.json()) as any;
      assert.equal(healthJson.status, 'ok');
      assert.equal(healthJson.providers.email.provider, 'smtp');
      assert.equal(healthJson.providers.email.configured, false);
      assert.equal(healthJson.providers.email.liveConnectivityVerified, false);
      assert.equal(healthJson.providers.email.verificationMode, 'configuration-only');

      // Configure valid SMTP env and confirm /health still never triggers live verify()
      setValidSmtpEnv();
      const healthConfiguredRes = await fetch(`${baseUrl}/health`);
      assert.equal(healthConfiguredRes.status, 200);
      assert.equal(transportInstantiations, 0);
      const healthConfiguredJson = (await healthConfiguredRes.json()) as any;
      assert.equal(healthConfiguredJson.providers.email.configured, true);
      assert.equal(healthConfiguredJson.providers.email.ready, true);
      assert.equal(JSON.stringify(healthConfiguredJson).includes('smtp.gmail.com'), false);
      assert.equal(JSON.stringify(healthConfiguredJson).includes('alerts@serpentis.example'), false);
      assert.equal(JSON.stringify(healthConfiguredJson).includes('dummy-app-pass-for-unit-test'), false);

      // Unauthenticated request -> 401 and 0 SMTP transports
      const unauthRes = await fetch(`${baseUrl}/api/admin/diagnostics/smtp/verify`, {
        method: 'POST',
      });
      assert.equal(unauthRes.status, 401);
      assert.equal(transportInstantiations, 0);

      // Citizen user -> 403 and 0 SMTP transports
      const citizenToken = jwt.sign(
        { userId: '507f1f77bcf86cd799439011' },
        process.env.JWT_SECRET,
        { expiresIn: '5m' },
      );
      (User as any).findById = async () => ({
        _id: '507f1f77bcf86cd799439011',
        role: 'citizen',
      });
      const citizenRes = await fetch(`${baseUrl}/api/admin/diagnostics/smtp/verify`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${citizenToken}` },
      });
      assert.equal(citizenRes.status, 403);
      assert.equal(transportInstantiations, 0);

      // Moderator user -> 403 (strictly admin-only diagnostics) and 0 SMTP transports
      const moderatorToken = jwt.sign(
        { userId: '507f1f77bcf86cd799439013' },
        process.env.JWT_SECRET,
        { expiresIn: '5m' },
      );
      (User as any).findById = async () => ({
        _id: '507f1f77bcf86cd799439013',
        role: 'moderator',
      });
      const moderatorRes = await fetch(`${baseUrl}/api/admin/diagnostics/smtp/verify`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${moderatorToken}` },
      });
      assert.equal(moderatorRes.status, 403);
      assert.equal(transportInstantiations, 0);

      // Admin user -> 200 with rate-limit headers intact and zero secret leakage
      const adminToken = jwt.sign(
        { userId: '507f1f77bcf86cd799439012' },
        process.env.JWT_SECRET,
        { expiresIn: '5m' },
      );
      (User as any).findById = async () => ({
        _id: '507f1f77bcf86cd799439012',
        role: 'admin',
      });
      const adminOkRes = await fetch(`${baseUrl}/api/admin/diagnostics/smtp/verify`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(adminOkRes.status, 200);
      assert.equal(adminOkRes.headers.get('x-ratelimit-limit'), '10');
      assert.equal(transportInstantiations, 1);
      const adminOkJson = (await adminOkRes.json()) as any;
      assert.equal(adminOkJson.success, true);
      assert.equal(adminOkJson.data.verified, true);
      assert.equal(adminOkJson.data.status, 'verified');

      // Admin diagnostic failure returns 503 safely without affecting /health
      setEmailTransportFactoryForTests(() => {
        transportInstantiations += 1;
        return {
          verify: async () => {
            throw Object.assign(new Error('535 bad auth'), { code: 'EAUTH', responseCode: 535 });
          },
          sendMail: async () => ({}),
          close: () => {},
        };
      });
      const adminFailRes = await fetch(`${baseUrl}/api/admin/diagnostics/smtp/verify`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(adminFailRes.status, 503);
      const adminFailJson = (await adminFailRes.json()) as any;
      assert.equal(adminFailJson.success, false);
      assert.equal(adminFailJson.data.status, 'auth_failed');

      // Public /health still returns 200 ok
      const healthAfterFailure = await fetch(`${baseUrl}/health`);
      assert.equal(healthAfterFailure.status, 200);

      // Rate limiter enforces 10-request cap per window on diagnostic endpoint
      let limitedStatus = 200;
      for (let i = 0; i < 9; i++) {
        const probeRes = await fetch(`${baseUrl}/api/admin/diagnostics/smtp/verify`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${adminToken}` },
        });
        limitedStatus = probeRes.status;
        if (limitedStatus === 429) {
          break;
        }
      }
      assert.equal(limitedStatus, 429);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('preserves password-reset email flow behaviour and closes transport in regression tests', async () => {
    setValidSmtpEnv();

    let sentPayload: any = null;
    let sendClosed = false;
    setEmailTransportFactoryForTests(() => ({
      verify: async () => true,
      sendMail: async (mail) => {
        sentPayload = mail;
        return { messageId: 'mock-msg-id' };
      },
      close: () => {
        sendClosed = true;
      },
    }));

    await sendPasswordResetEmail('citizen@example.com', '123456');
    assert.equal(sendClosed, true);
    assert.equal(sentPayload.from, '"SERPENTIS" <alerts@serpentis.example>');
    assert.equal(sentPayload.to, 'citizen@example.com');
    assert.match(sentPayload.text, /123456/);

    // Verify full requestPasswordReset controller integration with mocked models and transport
    sentPayload = null;
    sendClosed = false;
    (PasswordReset as any).updateOne = async () => ({ matchedCount: 1 });
    (PasswordReset as any).findOneAndUpdate = async () => ({ _id: 'slot-1' });
    (User as any).findOne = async () => ({
      _id: '507f1f77bcf86cd799439099',
      email: 'citizen@example.com',
    });

    const { server, baseUrl } = await startTestServer();
    try {
      const resetRes = await fetch(`${baseUrl}/api/auth/request-password-reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'citizen@example.com' }),
      });
      assert.equal(resetRes.status, 202);
      const resetJson = (await resetRes.json()) as any;
      assert.equal(resetJson.success, true);
      assert.equal(resetJson.data.accepted, true);
      assert.equal(resetJson.data.expiresInSeconds, 600);
      assert.equal(resetJson.data.resendAfterSeconds, 60);

      // Flush setImmediate dispatch scheduled by requestPasswordReset
      await new Promise<void>((resolve) => setImmediate(() => resolve()));
      await new Promise<void>((resolve) => setImmediate(() => resolve()));

      assert.ok(sentPayload);
      assert.equal(sentPayload.to, 'citizen@example.com');
      assert.match(sentPayload.text, /\b\d{6}\b/);
      assert.equal(sendClosed, true);

      // Missing SMTP returns 503 cleanly
      delete process.env.SMTP_HOST;
      const unavailableRes = await fetch(`${baseUrl}/api/auth/request-password-reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'citizen@example.com' }),
      });
      assert.equal(unavailableRes.status, 503);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
