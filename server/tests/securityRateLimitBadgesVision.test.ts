import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import https from 'node:https';
import type { AddressInfo } from 'node:net';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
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
  isPublicIpAddress,
  setVisionNetworkHooksForTests,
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

interface MockVisionHttpExchange {
  statusCode: number;
  headers?: http.IncomingHttpHeaders;
  bodyChunks?: Buffer[];
  error?: Error;
  onOptions?: (info: {
    url: string;
    pinnedAddress?: string;
    pinnedFamily?: number;
    agent: unknown;
    autoSelectFamily: unknown;
  }) => void;
}

function createMockVisionRequestFn(
  handler: (url: string, options: https.RequestOptions) => MockVisionHttpExchange,
): typeof https.request {
  return ((
    optionsOrUrl: string | URL | https.RequestOptions,
    cbOrOptions?:
      | https.RequestOptions
      | ((res: http.IncomingMessage) => void),
    maybeCb?: (res: http.IncomingMessage) => void,
  ) => {
    const options =
      typeof optionsOrUrl === 'object' && !(optionsOrUrl instanceof URL)
        ? optionsOrUrl
        : {};
    const cb =
      typeof cbOrOptions === 'function' ? cbOrOptions : maybeCb;

    const req = new EventEmitter() as http.ClientRequest & EventEmitter;
    req.setTimeout = (() => req) as unknown as typeof req.setTimeout;
    req.destroy = ((err?: Error) => {
      if (err) req.emit('error', err);
      return req;
    }) as unknown as typeof req.destroy;
    req.end = (() => {
      queueMicrotask(() => {
        const protocol = options.protocol || 'https:';
        const hostHeader =
          (options.headers as Record<string, string> | undefined)?.Host ||
          options.hostname ||
          '';
        const targetUrl = `${protocol}//${hostHeader}${options.path || '/'}`;

        const finishWithLookup = (
          pinnedAddress?: string,
          pinnedFamily?: number,
        ) => {
          const exchange = handler(targetUrl, options);
          exchange.onOptions?.({
            url: targetUrl,
            pinnedAddress,
            pinnedFamily,
            agent: options.agent,
            autoSelectFamily: options.autoSelectFamily,
          });

          if (exchange.error) {
            req.emit('error', exchange.error);
            return;
          }

          const res = new PassThrough() as unknown as http.IncomingMessage;
          res.statusCode = exchange.statusCode;
          res.headers = exchange.headers || {};
          cb?.(res);

          queueMicrotask(() => {
            for (const chunk of exchange.bodyChunks || []) {
              (res as unknown as PassThrough).write(chunk);
            }
            (res as unknown as PassThrough).end();
          });
        };

        if (typeof options.lookup === 'function') {
          options.lookup(
            options.hostname || '',
            { all: false } as any,
            (err: NodeJS.ErrnoException | null, address: string | any[], family?: number) => {
              if (err) {
                req.emit('error', err);
                return;
              }
              finishWithLookup(
                typeof address === 'string' ? address : address?.[0]?.address,
                family,
              );
            },
          );
        } else {
          finishWithLookup();
        }
      });
      return req;
    }) as unknown as typeof req.end;

    return req as unknown as http.ClientRequest;
  }) as unknown as typeof https.request;
}

describe('SERPENTIS Multimodal AI Vision & SSRF Guards', () => {
  const originalFetch = globalThis.fetch;
  const origProvider = process.env.AI_PROVIDER;
  const origGeminiKey = process.env.GEMINI_API_KEY;
  const origOpenAiKey = process.env.OPENAI_API_KEY;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    setVisionNetworkHooksForTests(null);
    if (origProvider === undefined) delete process.env.AI_PROVIDER;
    else process.env.AI_PROVIDER = origProvider;
    if (origGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = origGeminiKey;
    if (origOpenAiKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = origOpenAiKey;
  });

  it('rejects private, loopback, link-local, unique-local, IPv4-mapped IPv6, and invalid URLs', () => {
    const blockedUrls = [
      '',
      'not-a-url',
      'file:///etc/passwd',
      'ftp://res.cloudinary.com/demo/sample.jpg',
      'javascript:alert(1)',
      'data:image/png;base64,iVBORw0KGgo=',
      'https://user:secret@res.cloudinary.com/demo/sample.jpg',
      'http://localhost:5000/img.png',
      'http://sub.localhost/img.png',
      'http://service.internal/img.png',
      'http://printer.local/img.png',
      'http://127.0.0.1/img.png',
      'http://2130706433/img.png',
      'http://0.0.0.0/img.png',
      'http://10.0.0.1/img.png',
      'http://172.16.0.1/img.png',
      'http://192.168.1.1/img.png',
      'http://169.254.169.254/latest/meta-data/',
      'http://100.64.0.1/img.png',
      'http://224.0.0.1/img.png',
      'http://255.255.255.255/img.png',
      'http://[::1]/img.png',
      'http://[::]/img.png',
      'http://[fc00::1]/img.png',
      'http://[fd00::1]/img.png',
      'http://[fe80::1]/img.png',
      'http://[::ffff:127.0.0.1]/img.png',
      'http://[::ffff:10.0.0.1]/img.png',
      'http://[::ffff:169.254.169.254]/latest',
      'http://[::ffff:192.168.1.1]/img.png',
    ];

    for (const candidate of blockedUrls) {
      assert.throws(
        () => validateVisionImageUrl(candidate),
        `Expected blocked URL to throw: ${candidate}`,
      );
    }

    // Direct numeric IP guard checks including zone IDs and IPv4-mapped IPv6
    assert.equal(isPublicIpAddress('127.0.0.1'), false);
    assert.equal(isPublicIpAddress('10.0.0.1'), false);
    assert.equal(isPublicIpAddress('192.168.1.1'), false);
    assert.equal(isPublicIpAddress('169.254.169.254'), false);
    assert.equal(isPublicIpAddress('::1'), false);
    assert.equal(isPublicIpAddress('fc00::1'), false);
    assert.equal(isPublicIpAddress('fd00::1'), false);
    assert.equal(isPublicIpAddress('fe80::1'), false);
    assert.equal(isPublicIpAddress('fe80::1%eth0'), false);
    assert.equal(isPublicIpAddress('::ffff:127.0.0.1'), false);
    assert.equal(isPublicIpAddress('::ffff:7f00:1'), false);
    assert.equal(isPublicIpAddress('93.184.216.34'), true);
    assert.equal(isPublicIpAddress('2606:4700:4700::1111'), true);

    const validV4 = validateVisionImageUrl(
      'https://res.cloudinary.com/demo/image/upload/sample.jpg',
    );
    assert.equal(validV4.hostname, 'res.cloudinary.com');

    const validV6 = validateVisionImageUrl(
      'https://[2606:4700:4700::1111]/sample.png',
    );
    assert.equal(validV6.hostname, '[2606:4700:4700::1111]');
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

  it('forwards actual base64 inline_data bytes via DNS-pinned socket and x-goog-api-key header', async () => {
    process.env.AI_PROVIDER = 'gemini';
    process.env.GEMINI_API_KEY = 'unit-test-dummy-key';

    const fakePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    let geminiPayload: any = null;
    let geminiUrlSeen = '';
    let geminiApiKeyHeader = '';
    let dnsLookupCalls = 0;
    let capturedPinInfo: {
      pinnedAddress?: string;
      pinnedFamily?: number;
      agent: unknown;
      autoSelectFamily: unknown;
    } | null = null;

    setVisionNetworkHooksForTests({
      dnsLookup: async () => {
        dnsLookupCalls += 1;
        // Return private IP on hypothetical second call to prove single lookup pinning prevents rebinding
        if (dnsLookupCalls === 1) {
          return [{ address: '93.184.216.34', family: 4 }];
        }
        return [{ address: '127.0.0.1', family: 4 }];
      },
      httpsRequest: createMockVisionRequestFn(() => ({
        statusCode: 200,
        headers: {
          'content-type': 'image/png',
          'content-length': String(fakePng.length),
        },
        bodyChunks: [fakePng],
        onOptions: (info) => {
          capturedPinInfo = info;
        },
      })),
    });

    globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
      const target = String(input);
      if (target.includes('generativelanguage.googleapis.com')) {
        geminiUrlSeen = target;
        const hdrs = (init?.headers || {}) as Record<string, string>;
        geminiApiKeyHeader = hdrs['x-goog-api-key'] || '';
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
    assert.equal(dnsLookupCalls, 1);
    assert.equal(capturedPinInfo?.pinnedAddress, '93.184.216.34');
    assert.equal(capturedPinInfo?.pinnedFamily, 4);
    assert.equal(capturedPinInfo?.agent, false);
    assert.equal(capturedPinInfo?.autoSelectFamily, false);
    assert.equal(geminiUrlSeen.includes('unit-test-dummy-key'), false);
    assert.equal(geminiApiKeyHeader, 'unit-test-dummy-key');
    const parts = geminiPayload?.contents?.[0]?.parts ?? [];
    assert.equal(parts[1]?.inline_data?.mime_type, 'image/png');
    assert.equal(parts[1]?.inline_data?.data, fakePng.toString('base64'));
  });

  it('blocks DNS resolving to a private IP before making an outbound image request', async () => {
    process.env.AI_PROVIDER = 'gemini';
    process.env.GEMINI_API_KEY = 'unit-test-dummy-key';
    let transportCalled = false;

    setVisionNetworkHooksForTests({
      dnsLookup: async () => [
        { address: '93.184.216.34', family: 4 },
        { address: '10.0.0.1', family: 4 },
      ],
      httpsRequest: createMockVisionRequestFn(() => {
        transportCalled = true;
        return { statusCode: 200, headers: { 'content-type': 'image/png' } };
      }),
    });

    const result = await cityIntelligenceAIService.analyzeImage(
      'https://rebind-attacker.example.com/photo.png',
    );

    assert.equal(transportCalled, false);
    assert.equal(result.analysisAvailable, false);
    assert.match(String(result.unavailableReason), /blocked for security/i);
    assert.equal(String(result.unavailableReason).includes('10.0.0.1'), false);
    assert.equal(String(result.confidenceNote).includes('10.0.0.1'), false);
  });

  it('blocks real unmocked socket/request attempts against loopback hosts fail-closed', async () => {
    process.env.AI_PROVIDER = 'gemini';
    process.env.GEMINI_API_KEY = 'unit-test-dummy-key';

    let hitServer = false;
    const { server, baseUrl } = await startTestServer((_req, res) => {
      hitServer = true;
      res.writeHead(200, { 'content-type': 'image/png' });
      res.end(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    });

    try {
      const result = await cityIntelligenceAIService.analyzeImage(`${baseUrl}/secret.png`);
      assert.equal(hitServer, false);
      assert.equal(result.analysisAvailable, false);
      assert.match(String(result.unavailableReason), /blocked for security/i);
      assert.equal(String(result.unavailableReason).includes('127.0.0.1'), false);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('blocks public URLs that redirect to private or metadata destinations', async () => {
    process.env.AI_PROVIDER = 'gemini';
    process.env.GEMINI_API_KEY = 'unit-test-dummy-key';

    const visitedUrls: string[] = [];
    setVisionNetworkHooksForTests({
      dnsLookup: async () => [{ address: '93.184.216.34', family: 4 }],
      httpsRequest: createMockVisionRequestFn((url) => {
        visitedUrls.push(url);
        return {
          statusCode: 302,
          headers: {
            location: 'http://169.254.169.254/latest/meta-data/iam',
          },
        };
      }),
      httpRequest: createMockVisionRequestFn((url) => {
        visitedUrls.push(url);
        return { statusCode: 200, headers: { 'content-type': 'image/png' } };
      }),
    });

    const result = await cityIntelligenceAIService.analyzeImage(
      'https://public-cdn.example.com/redirect.jpg',
    );

    assert.deepEqual(visitedUrls, ['https://public-cdn.example.com/redirect.jpg']);
    assert.equal(result.analysisAvailable, false);
    assert.match(String(result.unavailableReason), /blocked for security/i);
    assert.equal(
      String(result.unavailableReason).includes('169.254.169.254'),
      false,
    );

    // Public URL redirecting to a hostname whose DNS resolves to private IP must also fail closed
    const hopUrls: string[] = [];
    setVisionNetworkHooksForTests({
      dnsLookup: async (hostname) => {
        if (hostname === 'rebind-redirect.example.com') {
          return [{ address: '127.0.0.1', family: 4 }];
        }
        return [{ address: '93.184.216.34', family: 4 }];
      },
      httpsRequest: createMockVisionRequestFn((url) => {
        hopUrls.push(url);
        return {
          statusCode: 302,
          headers: {
            location: 'https://rebind-redirect.example.com/internal.png',
          },
        };
      }),
    });

    const dnsRedirectResult = await cityIntelligenceAIService.analyzeImage(
      'https://public-cdn.example.com/redirect-dns.jpg',
    );
    assert.deepEqual(hopUrls, ['https://public-cdn.example.com/redirect-dns.jpg']);
    assert.equal(dnsRedirectResult.analysisAvailable, false);
    assert.match(String(dnsRedirectResult.unavailableReason), /blocked for security/i);
  });

  it('allows valid public-to-public redirect within hop limit', async () => {
    process.env.AI_PROVIDER = 'gemini';
    process.env.GEMINI_API_KEY = 'unit-test-dummy-key';

    const fakePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    setVisionNetworkHooksForTests({
      dnsLookup: async () => [{ address: '93.184.216.34', family: 4 }],
      httpsRequest: createMockVisionRequestFn((url) => {
        if (url === 'https://cdn-entry.example.com/start.png') {
          return {
            statusCode: 302,
            headers: { location: 'https://res.cloudinary.com/demo/final.png' },
          };
        }
        return {
          statusCode: 200,
          headers: {
            'content-type': 'image/png',
            'content-length': String(fakePng.length),
          },
          bodyChunks: [fakePng],
        };
      }),
    });

    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      detectedIssues: ['Waterlogging on street'],
                      suggestedCategory: 'waterlogging',
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )) as typeof fetch;

    const result = await cityIntelligenceAIService.analyzeImage(
      'https://cdn-entry.example.com/start.png',
    );
    assert.equal(result.analysisAvailable, true);
    assert.equal(result.suggestedCategory, 'waterlogging');
  });

  it('enforces maximum redirect count on redirect chains', async () => {
    process.env.AI_PROVIDER = 'gemini';
    process.env.GEMINI_API_KEY = 'unit-test-dummy-key';

    let hopCount = 0;
    setVisionNetworkHooksForTests({
      dnsLookup: async () => [{ address: '93.184.216.34', family: 4 }],
      httpsRequest: createMockVisionRequestFn(() => {
        hopCount += 1;
        return {
          statusCode: 302,
          headers: {
            location: `https://public-cdn.example.com/hop-${hopCount}.jpg`,
          },
        };
      }),
    });

    const result = await cityIntelligenceAIService.analyzeImage(
      'https://public-cdn.example.com/hop-0.jpg',
    );

    assert.equal(hopCount, 4); // initial request + 3 allowed hops, 4th redirect aborted
    assert.equal(result.analysisAvailable, false);
    assert.match(String(result.unavailableReason), /maximum allowed redirects/i);
  });

  it('rejects unsupported image MIME types, oversize streams, and sanitizes low-level network errors', async () => {
    process.env.AI_PROVIDER = 'gemini';
    process.env.GEMINI_API_KEY = 'unit-test-dummy-key';

    setVisionNetworkHooksForTests({
      dnsLookup: async () => [{ address: '93.184.216.34', family: 4 }],
      httpsRequest: createMockVisionRequestFn(() => ({
        statusCode: 200,
        headers: { 'content-type': 'text/html' },
        bodyChunks: [Buffer.from('bad content')],
      })),
    });

    const badMimeResult = await cityIntelligenceAIService.analyzeImage(
      'https://res.cloudinary.com/demo/not-an-image.html',
      'smoke burning garbage flood',
    );
    assert.equal(badMimeResult.analysisAvailable, false);
    assert.equal(badMimeResult.isAiGenerated, false);
    assert.deepEqual(badMimeResult.detectedIssues, []);
    assert.equal(badMimeResult.suggestedCategory, null);
    assert.match(String(badMimeResult.unavailableReason), /Unsupported image MIME/);

    // Oversized streamed image without content-length header must still be aborted at > 5 MB
    const threeMbChunk = Buffer.alloc(3 * 1024 * 1024, 0x61);
    setVisionNetworkHooksForTests({
      dnsLookup: async () => [{ address: '93.184.216.34', family: 4 }],
      httpsRequest: createMockVisionRequestFn(() => ({
        statusCode: 200,
        headers: { 'content-type': 'image/jpeg' },
        bodyChunks: [threeMbChunk, threeMbChunk],
      })),
    });

    const oversizeResult = await cityIntelligenceAIService.analyzeImage(
      'https://res.cloudinary.com/demo/huge.jpg',
    );
    assert.equal(oversizeResult.analysisAvailable, false);
    assert.match(String(oversizeResult.unavailableReason), /5 MB limit/i);

    // Raw internal socket error must never leak internal IPs or secrets to clients
    setVisionNetworkHooksForTests({
      dnsLookup: async () => [{ address: '93.184.216.34', family: 4 }],
      httpsRequest: createMockVisionRequestFn(() => ({
        statusCode: 200,
        error: new Error('connect ECONNREFUSED 10.240.0.12:8080 with secret=topsecret'),
      })),
    });

    const socketErrResult = await cityIntelligenceAIService.analyzeImage(
      'https://res.cloudinary.com/demo/socket-fail.jpg',
    );
    assert.equal(socketErrResult.analysisAvailable, false);
    assert.equal(String(socketErrResult.unavailableReason).includes('10.240.0.12'), false);
    assert.equal(String(socketErrResult.unavailableReason).includes('topsecret'), false);
    assert.equal(String(socketErrResult.confidenceNote).includes('10.240.0.12'), false);
  });

  it('validates, resolves DNS, and canonicalizes imageUrl in OpenAIProvider', async () => {
    process.env.AI_PROVIDER = 'openai';
    process.env.OPENAI_API_KEY = 'openai-unit-test-key';

    let sentUrlToOpenAi = '';
    setVisionNetworkHooksForTests({
      dnsLookup: async () => [{ address: '93.184.216.34', family: 4 }],
    });

    globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
      assert.equal(String(input), 'https://api.openai.com/v1/chat/completions');
      const body = JSON.parse(String(init?.body || '{}'));
      sentUrlToOpenAi = body.messages?.[0]?.content?.[1]?.image_url?.url || '';
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  detectedIssues: ['Drainage overflow'],
                  suggestedCategory: 'drainage',
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as typeof fetch;

    const okResult = await cityIntelligenceAIService.analyzeImage(
      '  https://Res.Cloudinary.Com:443/demo/photo.jpg#fragment  ',
    );
    assert.equal(okResult.analysisAvailable, true);
    assert.equal(
      sentUrlToOpenAi,
      'https://res.cloudinary.com/demo/photo.jpg',
    );

    // DNS pointing to private IP must block OpenAI forwarding as well
    let fetchCalledOnBlockedDns = false;
    setVisionNetworkHooksForTests({
      dnsLookup: async () => [{ address: '192.168.1.1', family: 4 }],
    });
    globalThis.fetch = (async () => {
      fetchCalledOnBlockedDns = true;
      return new Response('{}', { status: 200 });
    }) as typeof fetch;

    const blockedResult = await cityIntelligenceAIService.analyzeImage(
      'https://internal-alias.example.com/photo.jpg',
    );
    assert.equal(fetchCalledOnBlockedDns, false);
    assert.equal(blockedResult.analysisAvailable, false);
    assert.match(String(blockedResult.unavailableReason), /blocked for security/i);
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


