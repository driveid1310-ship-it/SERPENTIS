import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import User from '../src/models/User.js';
import Report from '../src/models/Report.js';
import Comment from '../src/models/Comment.js';
import Notification from '../src/models/Notification.js';
import PublicService from '../src/models/PublicService.js';
import EnvironmentalReading from '../src/models/EnvironmentalReading.js';
import EnvironmentalMetricHistory from '../src/models/EnvironmentalMetricHistory.js';
import EnvironmentalAlert from '../src/models/EnvironmentalAlert.js';
import {
  applyUserScoreDeltas,
  clampTrustScore,
} from '../src/utils/trustScoreUtils.js';
import {
  buildCityReportFilter,
  doesReportMatchCity,
} from '../src/utils/locationFilter.js';
import { climateAnalyticsService } from '../src/services/analytics/ClimateAnalyticsService.js';
import { cityIntelligenceScoreService } from '../src/services/intelligence/CityIntelligenceScoreService.js';
import { cityIntelligenceAIService } from '../src/services/ai/CityIntelligenceAIService.js';

const origUserFindById = User.findById;
const origUserFindByIdAndUpdate = User.findByIdAndUpdate;
const origReportFindById = Report.findById;
const origReportFindOne = Report.findOne;
const origReportCreate = Report.create;
const origReportAggregate = Report.aggregate;
const origReportCountDocuments = Report.countDocuments;
const origCommentDeleteMany = Comment.deleteMany;
const origNotificationCreate = Notification.create;
const origPublicServiceCountDocuments = PublicService.countDocuments;
const origReadingFind = EnvironmentalReading.find;
const origHistoryFind = EnvironmentalMetricHistory.find;
const origAlertFind = EnvironmentalAlert.find;
const origJwtSecret = process.env.JWT_SECRET;

function restoreAll() {
  User.findById = origUserFindById;
  User.findByIdAndUpdate = origUserFindByIdAndUpdate;
  Report.findById = origReportFindById;
  Report.findOne = origReportFindOne;
  Report.create = origReportCreate;
  Report.aggregate = origReportAggregate;
  Report.countDocuments = origReportCountDocuments;
  Comment.deleteMany = origCommentDeleteMany;
  Notification.create = origNotificationCreate;
  PublicService.countDocuments = origPublicServiceCountDocuments;
  EnvironmentalReading.find = origReadingFind;
  EnvironmentalMetricHistory.find = origHistoryFind;
  EnvironmentalAlert.find = origAlertFind;
  if (origJwtSecret === undefined) {
    delete process.env.JWT_SECRET;
  } else {
    process.env.JWT_SECRET = origJwtSecret;
  }
}

async function startTestServer(): Promise<{ server: http.Server; baseUrl: string }> {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address() as { port: number };
  return { server, baseUrl: `http://127.0.0.1:${addr.port}` };
}

function makeQueryMock<T>(value: T) {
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

describe('Phase 1: Citizen Report Lifecycle, Trust Score & City-Scoped Analytics', () => {
  afterEach(() => {
    restoreAll();
  });

  it('bounds normal trustScore within [0, 100], keeps reputationPoints >= 0, and preserves legacy >100 outliers', () => {
    assert.equal(clampTrustScore(-5), 0);
    assert.equal(clampTrustScore(42.6), 43);
    assert.equal(clampTrustScore(180), 100);

    const cappedAt100 = applyUserScoreDeltas(
      { trustScore: 98, reputationPoints: 80, totalReports: 5, resolvedReports: 2 },
      { trustDelta: 5, reputationDelta: 20, resolvedReportsDelta: 1 },
    );
    assert.deepEqual(cappedAt100, {
      trustScore: 100,
      reputationPoints: 100,
      totalReports: 5,
      resolvedReports: 3,
    });

    const flooredAtZero = applyUserScoreDeltas(
      { trustScore: 1, reputationPoints: 5, totalReports: 1, resolvedReports: 0 },
      { trustDelta: -3, reputationDelta: -10 },
    );
    assert.deepEqual(flooredAtZero, {
      trustScore: 0,
      reputationPoints: 0,
      totalReports: 1,
      resolvedReports: 0,
    });

    const legacyPreserved = applyUserScoreDeltas(
      { trustScore: 145, reputationPoints: 400, totalReports: 20, resolvedReports: 10 },
      { trustDelta: 2, reputationDelta: 10, totalReportsDelta: 1 },
    );
    assert.equal(legacyPreserved.trustScore, 145);
    assert.equal(legacyPreserved.reputationPoints, 410);
  });

  it('enforces report update/status RBAC, prevents duplicate resolution rewards, and cleans comments on delete', async () => {
    process.env.JWT_SECRET = 'test_jwt_secret_for_phase1_lifecycle_32bytes';

    const users: Record<string, any> = {
      '507f1f77bcf86cd799439011': {
        _id: '507f1f77bcf86cd799439011',
        fullName: 'Owner Citizen',
        email: 'owner@example.com',
        role: 'citizen',
        trustScore: 10,
        reputationPoints: 20,
        totalReports: 1,
        resolvedReports: 0,
        badges: [],
        async save() {
          return this;
        },
      },
      '507f1f77bcf86cd799439012': {
        _id: '507f1f77bcf86cd799439012',
        fullName: 'Other Citizen',
        email: 'other@example.com',
        role: 'citizen',
        trustScore: 0,
        reputationPoints: 0,
        totalReports: 0,
        resolvedReports: 0,
        badges: [],
        async save() {
          return this;
        },
      },
      '507f1f77bcf86cd799439013': {
        _id: '507f1f77bcf86cd799439013',
        fullName: 'Staff Moderator',
        email: 'mod@example.com',
        role: 'moderator',
        trustScore: 50,
        reputationPoints: 100,
        totalReports: 2,
        resolvedReports: 2,
        badges: [],
        async save() {
          return this;
        },
      },
    };

    const reportId = '507f1f77bcf86cd799439099';
    const reportState: any = {
      _id: reportId,
      title: 'Overflowing drain near station',
      description: 'Stormwater drain blocked with plastic waste for two days.',
      category: 'drainage-blockage',
      status: 'pending',
      priority: 'medium',
      verified: false,
      isDuplicate: false,
      isAnonymous: false,
      images: [],
      location: { type: 'Point', coordinates: [73.2355, 19.1668] },
      reportedBy: '507f1f77bcf86cd799439011',
      resolvedRewardAwarded: false,
      rejectionPenaltyApplied: false,
      async save() {
        return this;
      },
      async populate() {
        return {
          ...this,
          reportedBy: {
            _id: '507f1f77bcf86cd799439011',
            fullName: users['507f1f77bcf86cd799439011'].fullName,
            email: users['507f1f77bcf86cd799439011'].email,
          },
        };
      },
      async deleteOne() {
        deletedReports.push(this._id);
      },
    };

    const notifications: any[] = [];
    const deletedCommentFilters: any[] = [];
    const deletedReports: string[] = [];

    User.findById = ((id: string) =>
      makeQueryMock(users[id] ?? null)) as unknown as typeof User.findById;
    User.findByIdAndUpdate = (async (id: string, update: any) => {
      if (users[id] && update?.$set) {
        Object.assign(users[id], update.$set);
      }
      return users[id] ?? null;
    }) as unknown as typeof User.findByIdAndUpdate;
    Report.findById = ((id: string) =>
      makeQueryMock(id === reportId ? reportState : null)) as unknown as typeof Report.findById;
    Comment.deleteMany = (async (filter: any) => {
      deletedCommentFilters.push(filter);
      return { deletedCount: 2 } as any;
    }) as unknown as typeof Comment.deleteMany;
    Notification.create = (async (payload: any) => {
      notifications.push(payload);
      return payload as any;
    }) as unknown as typeof Notification.create;

    const ownerToken = jwt.sign(
      { userId: '507f1f77bcf86cd799439011' },
      process.env.JWT_SECRET,
    );
    const otherToken = jwt.sign(
      { userId: '507f1f77bcf86cd799439012' },
      process.env.JWT_SECRET,
    );
    const modToken = jwt.sign(
      { userId: '507f1f77bcf86cd799439013' },
      process.env.JWT_SECRET,
    );

    const { server, baseUrl } = await startTestServer();
    try {
      // 1. Creator CANNOT set status, priority, verified, or isDuplicate via PUT /reports/:id
      for (const forbiddenBody of [
        { status: 'in-progress' },
        { status: 'resolved' },
        { status: 'rejected' },
        { priority: 'high' },
        { verified: true },
        { isDuplicate: true },
      ]) {
        const res = await fetch(`${baseUrl}/api/reports/${reportId}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${ownerToken}`,
          },
          body: JSON.stringify(forbiddenBody),
        });
        assert.equal(res.status, 403);
      }

      // 2. Creator CAN edit title and description cleanly
      const editRes = await fetch(`${baseUrl}/api/reports/${reportId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ownerToken}`,
        },
        body: JSON.stringify({
          title: 'Severe blocked stormwater drain near Badlapur station',
          description: 'Drain remains clogged with plastic bags and silt after rain.',
        }),
      });
      assert.equal(editRes.status, 200);
      assert.equal(
        reportState.title,
        'Severe blocked stormwater drain near Badlapur station',
      );

      // 3. Non-owner citizen CANNOT edit report or call moderator status route
      const nonOwnerEdit = await fetch(`${baseUrl}/api/reports/${reportId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${otherToken}`,
        },
        body: JSON.stringify({ title: 'Tampered title' }),
      });
      assert.equal(nonOwnerEdit.status, 403);

      const ownerModAttempt = await fetch(
        `${baseUrl}/api/reports/${reportId}/status`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${ownerToken}`,
          },
          body: JSON.stringify({ status: 'resolved' }),
        },
      );
      assert.equal(ownerModAttempt.status, 403);

      // 4. Moderator transitions pending -> resolved (awards once) -> in-progress -> resolved (NO duplicate award)
      const modResolve1 = await fetch(
        `${baseUrl}/api/reports/${reportId}/status`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${modToken}`,
          },
          body: JSON.stringify({ status: 'resolved' }),
        },
      );
      assert.equal(modResolve1.status, 200);
      assert.equal(reportState.resolvedRewardAwarded, true);
      assert.equal(users['507f1f77bcf86cd799439011'].reputationPoints, 40);
      assert.equal(users['507f1f77bcf86cd799439011'].trustScore, 15);
      assert.equal(users['507f1f77bcf86cd799439011'].resolvedReports, 1);
      const resolvedNotif = notifications.find((n) => n.title === 'Report Resolved');
      assert.equal(resolvedNotif?.metadata?.reportId, reportId);
      assert.ok(notifications.some((n) => n.type === 'badge'));

      // Reopen to in-progress, then re-resolve
      const modReopen = await fetch(
        `${baseUrl}/api/reports/${reportId}/status`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${modToken}`,
          },
          body: JSON.stringify({ status: 'in-progress' }),
        },
      );
      assert.equal(modReopen.status, 200);

      const modResolve2 = await fetch(
        `${baseUrl}/api/reports/${reportId}/status`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${modToken}`,
          },
          body: JSON.stringify({ status: 'resolved' }),
        },
      );
      assert.equal(modResolve2.status, 200);
      assert.equal(users['507f1f77bcf86cd799439011'].reputationPoints, 40);
      assert.equal(users['507f1f77bcf86cd799439011'].trustScore, 15);
      assert.equal(users['507f1f77bcf86cd799439011'].resolvedReports, 1);

      // 5. Non-owner citizen CANNOT delete; owner CAN delete and comments are cascaded
      const nonOwnerDelete = await fetch(`${baseUrl}/api/reports/${reportId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${otherToken}` },
      });
      assert.equal(nonOwnerDelete.status, 403);

      const ownerDelete = await fetch(`${baseUrl}/api/reports/${reportId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${ownerToken}` },
      });
      assert.equal(ownerDelete.status, 200);
      assert.equal(deletedReports.length, 1);
      assert.deepEqual(deletedCommentFilters, [{ report: reportId }]);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('scopes ClimateAnalyticsService, CityIntelligenceScoreService, and CityIntelligenceAIService strictly to the selected city', async () => {
    const badlapurLoc = {
      slug: 'badlapur-maharashtra',
      name: 'Badlapur',
      city: 'Badlapur',
      district: 'Thane',
      state: 'Maharashtra',
      locality: 'Badlapur Central',
      latitude: 19.1668,
      longitude: 73.2355,
    };
    const puneLoc = {
      slug: 'pune-maharashtra',
      name: 'Pune',
      city: 'Pune',
      district: 'Pune',
      state: 'Maharashtra',
      locality: 'Pune Central',
      latitude: 18.5204,
      longitude: 73.8567,
    };

    const multiCityReports = [
      {
        _id: 'r-badlapur-1',
        category: 'waterlogging',
        status: 'resolved',
        locationMeta: { city: 'Badlapur' },
        location: { type: 'Point', coordinates: [73.2355, 19.1668] },
        createdAt: new Date(Date.now() - 4 * 3600 * 1000),
        updatedAt: new Date(),
      },
      {
        _id: 'r-pune-1',
        category: 'air-pollution',
        status: 'pending',
        locationMeta: { city: 'Pune' },
        location: { type: 'Point', coordinates: [73.8567, 18.5204] },
        createdAt: new Date(Date.now() - 3 * 3600 * 1000),
        updatedAt: new Date(),
      },
      {
        _id: 'r-pune-2',
        category: 'air-pollution',
        status: 'pending',
        locationMeta: { city: 'Pune' },
        location: { type: 'Point', coordinates: [73.8567, 18.5204] },
        createdAt: new Date(Date.now() - 2 * 3600 * 1000),
        updatedAt: new Date(),
      },
      {
        _id: 'r-legacy-pune',
        category: 'garbage',
        status: 'pending',
        location: { type: 'Point', coordinates: [73.8567, 18.5204] },
        createdAt: new Date(Date.now() - 1 * 3600 * 1000),
        updatedAt: new Date(),
      },
    ];

    assert.equal(doesReportMatchCity(multiCityReports[0]!, badlapurLoc), true);
    assert.equal(doesReportMatchCity(multiCityReports[1]!, badlapurLoc), false);
    assert.equal(doesReportMatchCity(multiCityReports[3]!, badlapurLoc), false);
    assert.equal(doesReportMatchCity(multiCityReports[3]!, puneLoc), true);

    const observedAggMatches: any[] = [];
    const observedCountFilters: any[] = [];

    EnvironmentalMetricHistory.find = (() =>
      makeQueryMock([])) as unknown as typeof EnvironmentalMetricHistory.find;
    EnvironmentalReading.find = (() =>
      makeQueryMock([])) as unknown as typeof EnvironmentalReading.find;
    PublicService.countDocuments = (async () =>
      2) as unknown as typeof PublicService.countDocuments;

    const stringifyWithRegex = (obj: unknown) =>
      JSON.stringify(obj, (_k, v) => (v instanceof RegExp ? v.source : v));

    Report.aggregate = (async (pipeline: any[]) => {
      const matchStage = pipeline?.[0]?.$match ?? {};
      observedAggMatches.push(matchStage);

      // Simulate filtering using city match if present
      const filterStr = stringifyWithRegex(matchStage);
      const targetLoc = filterStr.includes('Pune') ? puneLoc : badlapurLoc;
      const scoped = multiCityReports.filter((r) => doesReportMatchCity(r, targetLoc));

      if (pipeline[1]?.$group?._id === '$status') {
        const counts: Record<string, number> = {};
        for (const r of scoped) counts[r.status] = (counts[r.status] ?? 0) + 1;
        return Object.entries(counts).map(([k, v]) => ({ _id: k, count: v }));
      }
      if (pipeline[1]?.$group?._id === '$category') {
        const byCat: Record<string, { total: number; resolved: number; count: number; unresolved: number }> = {};
        for (const r of scoped) {
          const cur = byCat[r.category] ?? { total: 0, resolved: 0, count: 0, unresolved: 0 };
          cur.total += 1;
          cur.count += 1;
          if (r.status === 'resolved') cur.resolved += 1;
          else cur.unresolved += 1;
          byCat[r.category] = cur;
        }
        return Object.entries(byCat).map(([k, v]) => ({ _id: k, ...v }));
      }
      return [];
    }) as unknown as typeof Report.aggregate;

    Report.countDocuments = (async (filter: any = {}) => {
      observedCountFilters.push(filter);
      const filterStr = stringifyWithRegex(filter);
      if (filterStr.includes('Pune')) {
        return multiCityReports.filter((r) => doesReportMatchCity(r, puneLoc)).length;
      }
      if (filterStr.includes('Badlapur')) {
        return multiCityReports.filter((r) => doesReportMatchCity(r, badlapurLoc)).length;
      }
      return multiCityReports.length;
    }) as unknown as typeof Report.countDocuments;

    const badlapurAnalytics = await climateAnalyticsService.getCityAnalytics(
      badlapurLoc,
      14,
    );
    assert.equal(badlapurAnalytics.civicAnalytics.totalReports, 1);
    assert.equal(badlapurAnalytics.civicAnalytics.resolved, 1);
    assert.equal(badlapurAnalytics.civicAnalytics.resolutionRatePct, 100);
    assert.equal(badlapurAnalytics.civicAnalytics.byCategory[0]?.category, 'waterlogging');

    // Verify every ClimateAnalyticsService Report.aggregate call contained the Badlapur filter
    assert.equal(observedAggMatches.length, 4);
    for (const m of observedAggMatches) {
      assert.ok(
        stringifyWithRegex(m).includes('Badlapur'),
        'Expected Report.aggregate $match to include target city filter',
      );
    }

    const puneAnalytics = await climateAnalyticsService.getCityAnalytics(puneLoc, 14);
    assert.equal(puneAnalytics.civicAnalytics.totalReports, 3);
    assert.equal(puneAnalytics.civicAnalytics.pending, 3);

    // Verify CityIntelligenceScoreService scopes countDocuments to Pune
    observedCountFilters.length = 0;
    const fakeAir: any = {
      overallAqi: 100,
      aqiCategory: 'Moderate',
      isOfficialAqi: false,
      provider: 'Open-Meteo Air Quality',
      dataType: 'modeled',
      observationTimestamp: new Date().toISOString(),
    };
    await cityIntelligenceScoreService.computeCityIntelligenceOverview(
      puneLoc,
      null,
      fakeAir,
    );
    assert.equal(observedCountFilters.length, 3);
    for (const f of observedCountFilters) {
      assert.ok(stringifyWithRegex(f).includes('Pune'));
    }

    // Verify CityIntelligenceAIService.detectPatternsAndSummarize scopes hotspots to Badlapur
    observedAggMatches.length = 0;
    await cityIntelligenceAIService.detectPatternsAndSummarize(
      badlapurLoc,
      null,
      fakeAir,
      [],
    );
    assert.equal(observedAggMatches.length, 1);
    assert.ok(stringifyWithRegex(observedAggMatches[0]).includes('Badlapur'));

    // Verify helper filter syntax directly
    const badFilter = buildCityReportFilter(badlapurLoc);
    assert.ok(Array.isArray((badFilter as any).$or));
  });
});
