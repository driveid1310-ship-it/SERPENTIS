import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import app from '../src/app.js';
import {
  createRateLimiter,
  extractClientIp,
  parseTrustProxySetting,
} from '../src/middleware/rateLimitMiddleware.js';
import {
  BADGE_DEFINITIONS,
  buildUserBadgeList,
  updateUserBadges,
} from '../src/utils/badgeUtils.js';
import { getMyBadges } from '../src/controllers/userController.js';
import User from '../src/models/User.js';
import Notification from '../src/models/Notification.js';
import {
  cityIntelligenceAIService,
  validateVisionImageUrl,
} from '../src/services/ai/CityIntelligenceAIService.js';
import { indiaLocationService } from '../src/services/location/IndiaLocationService.js';
import { BADLAPUR_PILOT_BBOX } from '../src/scripts/seedBadlapur.js';
import { setupSocket } from '../src/socket.js';
import { GroupMember } from '../src/models/GroupMember.js';
import { isCloudinaryConfigured } from '../src/config/cloudinary.js';
import Report from '../src/models/Report.js';
import jwt from 'jsonwebtoken';

function startTestServer(handler: http.RequestListener) {
  return new Promise<{ server: http.Server; baseUrl: string }>((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

describe('SERPENTIS Rate Limit Spoofing & Endpoint Protection', () => {
  it('parseTrustProxySetting disables trust proxy by default and parses explicit hop counts', () => {
    assert.equal(parseTrustProxySetting(undefined), false);
    assert.equal(parseTrustProxySetting('false'), false);
    assert.equal(parseTrustProxySetting('0'), false);
    assert.equal(parseTrustProxySetting('true'), 1);
    assert.equal(parseTrustProxySetting('1'), 1);
    assert.equal(parseTrustProxySetting('2'), 2);
  });

  it('prevents X-Forwarded-For spoofing when trust proxy is disabled', async () => {
    const express = (await import('express')).default;
    const miniApp = express();
    miniApp.set('trust proxy', false);
    miniApp.use(
      createRateLimiter({
        windowMs: 60_000,
        maxRequests: 2,
        keyPrefix: 'spoof-test',
      }),
    );
    miniApp.get('/ping', (req, res) => {
      res.status(200).json({ ip: extractClientIp(req) });
    });

    const { server, baseUrl } = await startTestServer(miniApp);
    try {
      const r1 = await fetch(`${baseUrl}/ping`, {
        headers: { 'X-Forwarded-For': '198.51.100.1' },
      });
      const r2 = await fetch(`${baseUrl}/ping`, {
        headers: { 'X-Forwarded-For': '203.0.113.9' },
      });
      const r3 = await fetch(`${baseUrl}/ping`, {
        headers: { 'X-Forwarded-For': '192.0.2.77' },
      });

      assert.equal(r1.status, 200);
      assert.equal(r2.status, 200);
      // Same peer socket with different forged XFF headers MUST hit the same bucket -> 429
      assert.equal(r3.status, 429);
      assert.ok(r3.headers.get('retry-after'));
    } finally {
      server.close();
    }
  });

  it('applies rate-limit headers across reports, groups, places, comments, and users routes', async () => {
    const { server, baseUrl } = await startTestServer(app);
    try {
      const endpoints = [
        { method: 'POST', path: '/api/reports' },
        { method: 'POST', path: '/api/groups' },
        { method: 'POST', path: '/api/places' },
        { method: 'POST', path: '/api/comments/nonexistent-report' },
        { method: 'GET', path: '/api/users/me/badges' },
      ];

      for (const ep of endpoints) {
        const res = await fetch(`${baseUrl}${ep.path}`, {
          method: ep.method,
          headers: {
            'Content-Type': 'application/json',
            'X-Forwarded-For': '203.0.113.200',
          },
          body: ep.method === 'POST' ? '{}' : undefined,
        });
        assert.ok(
          res.headers.get('x-ratelimit-limit'),
          `Expected X-RateLimit-Limit header on ${ep.method} ${ep.path}`,
        );
        assert.ok(
          res.headers.get('x-ratelimit-remaining') !== null,
          `Expected X-RateLimit-Remaining header on ${ep.method} ${ep.path}`,
        );
      }
    } finally {
      server.close();
    }
  });
});

describe('SERPENTIS Canonical Badges & Consistency', () => {
  const originalFindById = User.findById;
  const originalNotificationCreate = Notification.create;

  afterEach(() => {
    User.findById = originalFindById;
    Notification.create = originalNotificationCreate;
  });

  it('evaluates all badge thresholds consistently and avoids duplicate unlocks', () => {
    const zero = buildUserBadgeList(
      { totalReports: 0, resolvedReports: 0, reputationPoints: 0 },
      [],
    );
    assert.equal(zero.badges.length, BADGE_DEFINITIONS.length);
    assert.equal(zero.badges.filter((b) => b.earned).length, 0);

    const tenReports = buildUserBadgeList(
      { totalReports: 10, resolvedReports: 10, reputationPoints: 100 },
      ['New Contributor'],
    );
    assert.deepEqual(
      tenReports.badges.map((b) => [b.name, b.earned]),
      [
        ['New Contributor', true],
        ['Active Reporter', true],
        ['City Guardian', true],
        ['Community Champion', true],
      ],
    );
    assert.deepEqual(tenReports.newlyEarnedNames, [
      'Active Reporter',
      'City Guardian',
      'Community Champion',
    ]);
  });

  it('synchronizes updateUserBadges persistence and getMyBadges response seamlessly', async () => {
    const notificationsCreated: string[] = [];
    const mockUserDoc: any = {
      _id: 'user-1',
      totalReports: 10,
      resolvedReports: 1,
      reputationPoints: 45,
      trustScore: 45,
      badges: [] as string[],
      save: async function () {
        return this;
      },
    };

    User.findById = ((() => ({
      select: async () => mockUserDoc,
      then: (resolve: (v: unknown) => void) => resolve(mockUserDoc),
    })) as unknown) as typeof User.findById;

    Notification.create = ((async (payload: any) => {
      notificationsCreated.push(payload.message);
      return payload;
    }) as unknown) as typeof Notification.create;

    const unlocked = await updateUserBadges('user-1');
    assert.deepEqual(unlocked, ['New Contributor', 'Active Reporter']);
    assert.deepEqual(mockUserDoc.badges, ['New Contributor', 'Active Reporter']);
    assert.equal(notificationsCreated.length, 2);

    let jsonBody: any = null;
    const resMock: any = {
      statusCode: 200,
      status(code: number) {
        this.statusCode = code;
        return this;
      },
      json(body: any) {
        jsonBody = body;
      },
    };

    await getMyBadges(
      { userId: 'user-1' } as any,
      resMock,
      (() => undefined) as any,
    );

    assert.equal(resMock.statusCode, 200);
    assert.equal(jsonBody.success, true);
    const earnedNames = jsonBody.data.badges
      .filter((b: any) => b.earned)
      .map((b: any) => b.name);
    assert.deepEqual(earnedNames, mockUserDoc.badges);
  });
});

describe('SERPENTIS Multimodal AI Vision & SSRF Guards', () => {
  const originalFetch = globalThis.fetch;
  const origProvider = process.env.AI_PROVIDER;
  const origGeminiKey = process.env.GEMINI_API_KEY;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (origProvider === undefined) delete process.env.AI_PROVIDER;
    else process.env.AI_PROVIDER = origProvider;
    if (origGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = origGeminiKey;
  });

  it('rejects private/loopback/invalid URLs to prevent SSRF', () => {
    assert.throws(() => validateVisionImageUrl(''));
    assert.throws(() => validateVisionImageUrl('file:///etc/passwd'));
    assert.throws(() => validateVisionImageUrl('http://localhost:5000/img.png'));
    assert.throws(() => validateVisionImageUrl('http://127.0.0.1/img.png'));
    assert.throws(() => validateVisionImageUrl('http://169.254.169.254/latest'));
    assert.throws(() => validateVisionImageUrl('http://192.168.1.5/test.jpg'));
    const valid = validateVisionImageUrl('https://res.cloudinary.com/demo/image/upload/sample.jpg');
    assert.equal(valid.hostname, 'res.cloudinary.com');
  });

  it('never fakes image recognition from description text when vision provider is unconfigured', async () => {
    delete process.env.AI_PROVIDER;
    delete process.env.GEMINI_API_KEY;
    const res = await cityIntelligenceAIService.analyzeImage(
      'https://res.cloudinary.com/demo/image/upload/sample.jpg',
      'huge pile of garbage smoke burning',
    );
    assert.equal(res.isAiGenerated, false);
    assert.equal(res.isVerifiedEvidence, false);
    assert.equal(res.analysisAvailable, false);
    assert.deepEqual(res.detectedIssues, []);
    assert.equal(res.suggestedCategory, null);
  });

  it('forwards actual base64 inline_data bytes to Gemini generateContent API', async () => {
    process.env.AI_PROVIDER = 'gemini';
    process.env.GEMINI_API_KEY = 'unit-test-dummy-key';

    const fakePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    let geminiPayload: any = null;

    globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
      const target = String(input);
      if (target.startsWith('https://res.cloudinary.com/')) {
        return new Response(fakePng, {
          status: 200,
          headers: { 'content-type': 'image/png', 'content-length': String(fakePng.length) },
        });
      }
      if (target.includes('generativelanguage.googleapis.com')) {
        geminiPayload = JSON.parse(String(init?.body || '{}'));
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        detectedIssues: ['Roadside solid waste accumulation'],
                        suggestedCategory: 'garbage',
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      throw new Error(`Unexpected fetch URL: ${target}`);
    }) as typeof fetch;

    const result = await cityIntelligenceAIService.analyzeImage(
      'https://res.cloudinary.com/demo/image/upload/waste.png',
      'near katrap',
    );

    assert.equal(result.isAiGenerated, true);
    assert.equal(result.isVerifiedEvidence, false);
    assert.equal(result.analysisAvailable, true);
    assert.deepEqual(result.detectedIssues, ['Roadside solid waste accumulation']);
    assert.equal(result.suggestedCategory, 'garbage');
    const parts = geminiPayload?.contents?.[0]?.parts ?? [];
    assert.equal(parts[1]?.inline_data?.mime_type, 'image/png');
    assert.equal(parts[1]?.inline_data?.data, fakePng.toString('base64'));
  });

  it('returns explicit unavailable state without falling back to keyword guesses on Gemini failure', async () => {
    process.env.AI_PROVIDER = 'gemini';
    process.env.GEMINI_API_KEY = 'unit-test-dummy-key';

    globalThis.fetch = (async () =>
      new Response('bad content', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      })) as typeof fetch;

    const result = await cityIntelligenceAIService.analyzeImage(
      'https://res.cloudinary.com/demo/not-an-image.html',
      'smoke burning garbage flood',
    );
    assert.equal(result.analysisAvailable, false);
    assert.equal(result.isAiGenerated, false);
    assert.deepEqual(result.detectedIssues, []);
    assert.equal(result.suggestedCategory, null);
    assert.match(String(result.unavailableReason), /Unsupported image MIME/);
  });
});

describe('SERPENTIS Badlapur-First Pilot Integrity', () => {
  it('resolves Badlapur East, West, and Central aliases honestly without fabricating stations', async () => {
    const central = await indiaLocationService.resolveLocation({
      slug: 'badlapur-maharashtra',
    });
    const east = await indiaLocationService.resolveLocation({ city: 'katrap' });
    const west = await indiaLocationService.resolveLocation({ city: 'belavali' });

    assert.equal(central.city, 'Badlapur');
    assert.equal(east.slug, 'badlapur-east-maharashtra');
    assert.equal(west.slug, 'badlapur-west-maharashtra');

    const badlapurCatalog = indiaLocationService.listCities({ q: 'badlapur' });
    assert.ok(badlapurCatalog.length >= 3);
    assert.equal(badlapurCatalog[0]?.coverage.airQualityStations, false);
    assert.match(BADLAPUR_PILOT_BBOX, /^19\.\d+,73\.\d+,19\.\d+,73\.\d+$/);
  });
});

describe('SERPENTIS Socket.IO Handshake & Room Authorization', () => {
  const originalUserFindById = User.findById;
  const originalGroupExists = GroupMember.exists;

  afterEach(() => {
    User.findById = originalUserFindById;
    GroupMember.exists = originalGroupExists;
  });

  it('enforces JWT authentication and GroupMember room authorization over Engine.IO/Socket.IO', async () => {
    process.env.JWT_SECRET =
      process.env.JWT_SECRET || 'unit_test_secret_key_for_socket_io_checks_123456';
    const rawServer = http.createServer();
    const io = setupSocket(rawServer);
    await new Promise<void>((resolve) => rawServer.listen(0, '127.0.0.1', resolve));
    const addr = rawServer.address() as AddressInfo;
    const sioUrl = `http://127.0.0.1:${addr.port}/socket.io/?EIO=4&transport=polling`;

    try {
      // 1. Unauthenticated Socket.IO CONNECT packet ("40") must be rejected with "44" error
      const openUnauth = await fetch(sioUrl);
      const openUnauthText = await openUnauth.text();
      const unauthSid = JSON.parse(openUnauthText.slice(1)).sid as string;

      await fetch(`${sioUrl}&sid=${encodeURIComponent(unauthSid)}`, {
        method: 'POST',
        body: '40',
      });
      const pollUnauth = await fetch(`${sioUrl}&sid=${encodeURIComponent(unauthSid)}`);
      const pollUnauthText = await pollUnauth.text();
      assert.match(pollUnauthText, /^44\{.*Authentication error: No token/);

      // 2. Valid JWT authenticates middleware and allows socket connection
      const mockUser = { _id: 'socket-user-1', fullName: 'Pilot Citizen' };
      User.findById = ((() => ({
        select: async () => mockUser,
      })) as unknown) as typeof User.findById;
      GroupMember.exists = (async () => null) as unknown as typeof GroupMember.exists;

      const token = jwt.sign({ userId: 'socket-user-1' }, process.env.JWT_SECRET);
      const openAuth = await fetch(sioUrl);
      const openAuthText = await openAuth.text();
      const authSid = JSON.parse(openAuthText.slice(1)).sid as string;

      await fetch(`${sioUrl}&sid=${encodeURIComponent(authSid)}`, {
        method: 'POST',
        body: `40${JSON.stringify({ token })}`,
      });
      const pollAuth = await fetch(`${sioUrl}&sid=${encodeURIComponent(authSid)}`);
      const pollAuthText = await pollAuth.text();
      assert.match(pollAuthText, /^40\{.*"sid"/);

      // 3. Attempting joinGroup without GroupMember row emits authorization error
      await fetch(`${sioUrl}&sid=${encodeURIComponent(authSid)}`, {
        method: 'POST',
        body: '42["joinGroup","group-999"]',
      });
      const pollJoinErr = await fetch(`${sioUrl}&sid=${encodeURIComponent(authSid)}`);
      const pollJoinErrText = await pollJoinErr.text();
      assert.match(pollJoinErrText, /Not authorized to join this group chat/);
    } finally {
      await io.close();
      rawServer.close();
    }
  });
});

describe('SERPENTIS Cloudinary Configuration & Image URL Validation', () => {
  const prevCloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const prevApiKey = process.env.CLOUDINARY_API_KEY;
  const prevApiSecret = process.env.CLOUDINARY_API_SECRET;
  const prevJwtSecret = process.env.JWT_SECRET;
  const originalReportFindOne = Report.findOne;

  afterEach(() => {
    if (prevCloudName === undefined) delete process.env.CLOUDINARY_CLOUD_NAME;
    else process.env.CLOUDINARY_CLOUD_NAME = prevCloudName;
    if (prevApiKey === undefined) delete process.env.CLOUDINARY_API_KEY;
    else process.env.CLOUDINARY_API_KEY = prevApiKey;
    if (prevApiSecret === undefined) delete process.env.CLOUDINARY_API_SECRET;
    else process.env.CLOUDINARY_API_SECRET = prevApiSecret;
    if (prevJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevJwtSecret;
    Report.findOne = originalReportFindOne;
  });

  it('treats missing or template placeholder Cloudinary credentials as unconfigured and returns 503', async () => {
    process.env.JWT_SECRET =
      process.env.JWT_SECRET || 'unit_test_secret_key_for_cloudinary_checks_123';
    process.env.CLOUDINARY_CLOUD_NAME = 'your_cloudinary_cloud_name';
    process.env.CLOUDINARY_API_KEY = 'your_cloudinary_api_key';
    process.env.CLOUDINARY_API_SECRET = 'your_cloudinary_api_secret';

    assert.equal(isCloudinaryConfigured(), false);

    const { server, baseUrl } = await startTestServer(app);
    try {
      const healthRes = await fetch(`${baseUrl}/health`);
      assert.equal(healthRes.status, 200);
      const healthJson = (await healthRes.json()) as any;
      assert.equal(healthJson.providers.imageUpload.provider, 'cloudinary');
      assert.equal(healthJson.providers.imageUpload.configured, false);

      const token = jwt.sign(
        { userId: '000000000000000000000001' },
        process.env.JWT_SECRET,
        { expiresIn: '5m' },
      );

      // Valid PNG magic bytes should pass Multer/MIME check and hit honest 503 unavailable
      const pngBytes = new Uint8Array([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
      ]);
      const form = new FormData();
      form.append('image', new Blob([pngBytes], { type: 'image/png' }), 'photo.png');

      const uploadRes = await fetch(`${baseUrl}/api/reports/upload-image`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
      assert.equal(uploadRes.status, 503);
      const uploadJson = (await uploadRes.json()) as any;
      assert.equal(uploadJson.success, false);
      assert.equal(uploadJson.code, 'IMAGE_UPLOAD_UNCONFIGURED');
      assert.match(uploadJson.message, /Cloudinary/i);
    } finally {
      server.close();
    }
  });

  it('rejects non-HTTP(S) image URLs in report creation payload', async () => {
    process.env.JWT_SECRET =
      process.env.JWT_SECRET || 'unit_test_secret_key_for_cloudinary_checks_123';
    const token = jwt.sign(
      { userId: '000000000000000000000001' },
      process.env.JWT_SECRET,
      { expiresIn: '5m' },
    );

    const { server, baseUrl } = await startTestServer(app);
    try {
      const res = await fetch(`${baseUrl}/api/reports`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: 'Broken street drain',
          description: 'Drainage cover broken near central chowk.',
          category: 'drainage-blockage',
          location: { type: 'Point', coordinates: [73.2355, 19.1668] },
          images: ['file:///etc/passwd'],
        }),
      });
      assert.equal(res.status, 400);
      const json = (await res.json()) as any;
      assert.equal(json.success, false);
    } finally {
      server.close();
    }
  });
});


