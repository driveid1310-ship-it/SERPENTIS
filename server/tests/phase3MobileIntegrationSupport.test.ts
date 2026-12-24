import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import Report from '../src/models/Report.js';
import Comment from '../src/models/Comment.js';
import Notification from '../src/models/Notification.js';
import User from '../src/models/User.js';
import EnvironmentalPreference from '../src/models/EnvironmentalPreference.js';
import EnvironmentalAlert from '../src/models/EnvironmentalAlert.js';
import { setAuthUserLookupForTests } from '../src/middleware/authMiddleware.js';
import { updateUserBadges } from '../src/utils/badgeUtils.js';
import { cityIntelligenceAIService } from '../src/services/ai/CityIntelligenceAIService.js';

const orig = {
  ReportFindById: Report.findById,
  ReportFind: Report.find,
  ReportCountDocuments: Report.countDocuments,
  ReportAggregate: Report.aggregate,
  CommentCreate: Comment.create,
  CommentFindById: Comment.findById,
  CommentFind: Comment.find,
  NotificationCreate: Notification.create,
  UserFindById: User.findById,
  EnvPrefFindOneAndUpdate: EnvironmentalPreference.findOneAndUpdate,
  AlertFind: EnvironmentalAlert.find,
  Fetch: globalThis.fetch,
  JwtSecret: process.env.JWT_SECRET,
  AiProvider: process.env.AI_PROVIDER,
  OpenAiKey: process.env.OPENAI_API_KEY,
};

function restoreAll() {
  setAuthUserLookupForTests(null);
  Report.findById = orig.ReportFindById;
  Report.find = orig.ReportFind;
  Report.countDocuments = orig.ReportCountDocuments;
  Report.aggregate = orig.ReportAggregate;
  Comment.create = orig.CommentCreate;
  Comment.findById = orig.CommentFindById;
  Comment.find = orig.CommentFind;
  Notification.create = orig.NotificationCreate;
  User.findById = orig.UserFindById;
  EnvironmentalPreference.findOneAndUpdate = orig.EnvPrefFindOneAndUpdate;
  EnvironmentalAlert.find = orig.AlertFind;
  globalThis.fetch = orig.Fetch;

  if (orig.JwtSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = orig.JwtSecret;
  if (orig.AiProvider === undefined) delete process.env.AI_PROVIDER;
  else process.env.AI_PROVIDER = orig.AiProvider;
  if (orig.OpenAiKey === undefined) delete process.env.OPENAI_API_KEY;
  else process.env.OPENAI_API_KEY = orig.OpenAiKey;
}

function makeChain<T>(value: T) {
  const chain: any = {
    select: () => chain,
    populate: () => chain,
    sort: () => chain,
    limit: () => chain,
    lean: async () => value,
    then: (resolve: (v: T) => void, reject?: (e: unknown) => void) =>
      Promise.resolve(value).then(resolve, reject),
  };
  return chain;
}

async function startTestServer(): Promise<{ server: http.Server; baseUrl: string }> {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  return { server, baseUrl: `http://127.0.0.1:${addr.port}` };
}

describe('Phase 3: Backend Notification Metadata, Comment RBAC, Contributions & AI History', () => {
  afterEach(() => {
    restoreAll();
  });

  it('includes metadata on comment notifications and enforces owner/staff RBAC on deleteComment', async () => {
    process.env.JWT_SECRET = 'phase3-test-secret-32-characters-min';
    const authorId = '507f1f77bcf86cd799439111';
    const commenterId = '507f1f77bcf86cd799439112';
    const outsiderId = '507f1f77bcf86cd799439113';
    const modId = '507f1f77bcf86cd799439114';
    const reportId = '507f1f77bcf86cd799439199';
    const commentId = '507f1f77bcf86cd799439188';

    setAuthUserLookupForTests(async (id) => ({
      role: id === modId ? 'moderator' : 'citizen',
      tokenVersion: 0,
    }));

    const createdNotifications: any[] = [];
    Notification.create = (async (payload: any) => {
      createdNotifications.push(payload);
      return payload;
    }) as any;

    Report.findById = (() =>
      makeChain({
        _id: reportId,
        reportedBy: authorId,
      })) as any;

    Comment.create = (async (payload: any) => ({
      _id: commentId,
      ...payload,
      async populate() {
        return this;
      },
    })) as any;

    let deletedCommentCount = 0;
    Comment.findById = (() =>
      makeChain({
        _id: commentId,
        user: commenterId,
        async deleteOne() {
          deletedCommentCount += 1;
        },
      })) as any;

    const commenterToken = jwt.sign({ userId: commenterId, tokenVersion: 0 }, process.env.JWT_SECRET);
    const outsiderToken = jwt.sign({ userId: outsiderId, tokenVersion: 0 }, process.env.JWT_SECRET);
    const modToken = jwt.sign({ userId: modId, tokenVersion: 0 }, process.env.JWT_SECRET);

    const { server, baseUrl } = await startTestServer();
    try {
      const postRes = await fetch(`${baseUrl}/api/comments/${reportId}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${commenterToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ content: 'Drain cover still missing.' }),
      });
      assert.equal(postRes.status, 201);
      assert.equal(createdNotifications.length, 1);
      assert.equal(createdNotifications[0].metadata.reportId, reportId);
      assert.equal(createdNotifications[0].metadata.commentId, commentId);

      // Outsider citizen cannot delete comment -> 403
      const outsiderDel = await fetch(`${baseUrl}/api/comments/${commentId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${outsiderToken}` },
      });
      assert.equal(outsiderDel.status, 403);
      assert.equal(deletedCommentCount, 0);

      // Moderator can delete comment -> 200
      const modDel = await fetch(`${baseUrl}/api/comments/${commentId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${modToken}` },
      });
      assert.equal(modDel.status, 200);
      assert.equal(deletedCommentCount, 1);

      // Badge notifications carry badgeName metadata
      User.findById = (() =>
        makeChain({
          _id: authorId,
          totalReports: 1,
          resolvedReports: 1,
          reputationPoints: 25,
          trustScore: 25,
          badges: [],
          async save() {
            return this;
          },
        })) as any;
      await updateUserBadges(authorId);
      const badgeNotif = createdNotifications.find((n) => n.type === 'badge');
      assert.ok(badgeNotif);
      assert.ok(badgeNotif.metadata?.badgeName);
    } finally {
      server.close();
    }
  });

  it('includes reportId on BOTH REPORT and COMMENT items in /api/users/me/contributions', async () => {
    process.env.JWT_SECRET = 'phase3-test-secret-32-characters-min';
    const userId = '507f1f77bcf86cd799439121';
    setAuthUserLookupForTests(async () => ({ role: 'citizen', tokenVersion: 0 }));

    Report.find = (() =>
      makeChain([
        {
          _id: 'rep-1',
          category: 'garbage',
          status: 'pending',
          createdAt: '2026-12-20T10:00:00.000Z',
        },
      ])) as any;
    Comment.find = (() =>
      makeChain([
        {
          _id: 'com-1',
          report: { _id: 'rep-9', category: 'drainage-blockage' },
          createdAt: '2026-12-21T10:00:00.000Z',
        },
      ])) as any;

    const token = jwt.sign({ userId, tokenVersion: 0 }, process.env.JWT_SECRET);
    const { server, baseUrl } = await startTestServer();
    try {
      const res = await fetch(`${baseUrl}/api/users/me/contributions`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(res.status, 200);
      const json = (await res.json()) as any;
      const commentContrib = json.data.contributions.find((c: any) => c.type === 'COMMENT');
      const reportContrib = json.data.contributions.find((c: any) => c.type === 'REPORT');
      assert.equal(commentContrib.reportId, 'rep-9');
      assert.equal(reportContrib.reportId, 'rep-1');
    } finally {
      server.close();
    }
  });

  it('supports multi-turn conversation history in CityIntelligenceAIService and sanitizes alertPreferences', async () => {
    process.env.JWT_SECRET = 'phase3-test-secret-32-characters-min';
    process.env.AI_PROVIDER = 'none';
    const userId = '507f1f77bcf86cd799439131';
    setAuthUserLookupForTests(async () => ({ role: 'citizen', tokenVersion: 0 }));

    Report.countDocuments = (async () => 0) as any;
    Report.aggregate = (async () => []) as any;

    const location = {
      slug: 'badlapur-maharashtra',
      name: 'Badlapur',
      city: 'Badlapur',
      district: 'Thane',
      state: 'Maharashtra',
      locality: 'Badlapur Central',
      latitude: 19.1668,
      longitude: 73.2355,
    };

    const reply = await cityIntelligenceAIService.answerQuestion(
      'What about tomorrow?',
      location,
      null,
      {
        location,
        provider: 'CAMS Modeled',
        attribution: 'Open-Meteo',
        methodology: 'CPCB_INDIA_NAQI',
        dataType: 'modeled',
        dataQualityStatus: 'valid',
        isOfficialAqi: false,
        isStale: false,
        isMockFallback: false,
        observationTimestamp: new Date().toISOString(),
        retrievalTimestamp: new Date().toISOString(),
        overallAqi: 130,
        aqiCategory: 'Moderately Polluted (Modeled Estimate)',
        aqiColorHex: '#EAB308',
        dominantPollutant: 'pm25',
        healthAdvisory: 'Reduce prolonged outdoor exertion.',
        reliabilityNote: 'Modeled estimate.',
        station: null,
        pollutants: {} as any,
        hourlyTrend: [],
      },
      [],
      [{ role: 'user', text: 'Is the air quality safe today?' }],
    );
    assert.match(reply.answer, /AQI is 130/i);

    let capturedUpdate: any = null;
    EnvironmentalPreference.findOneAndUpdate = ((_filter: any, update: any) => {
      capturedUpdate = update;
      return makeChain({
        user: userId,
        temperatureUnit: 'F',
        windSpeedUnit: 'ms',
        alertPreferences: { heatwave: false, aqiThreshold: 450 },
      });
    }) as any;

    const token = jwt.sign({ userId, tokenVersion: 0 }, process.env.JWT_SECRET);
    const { server, baseUrl } = await startTestServer();
    try {
      const prefRes = await fetch(`${baseUrl}/api/environment/preferences`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          temperatureUnit: 'F',
          windSpeedUnit: 'ms',
          alertPreferences: {
            heatwave: false,
            aqiThreshold: 9999,
            unexpectedField: 'ignored',
          },
        }),
      });
      assert.equal(prefRes.status, 200);
      assert.equal(capturedUpdate.$set.windSpeedUnit, 'ms');
      assert.equal(capturedUpdate.$set['alertPreferences.heatwave'], false);
      assert.equal(capturedUpdate.$set['alertPreferences.aqiThreshold'], 450);
      assert.equal(capturedUpdate.$set['alertPreferences.unexpectedField'], undefined);
    } finally {
      server.close();
    }
  });
});
