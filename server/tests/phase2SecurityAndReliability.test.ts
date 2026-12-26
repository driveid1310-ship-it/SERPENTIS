import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import app from '../src/app.js';
import User from '../src/models/User.js';
import Report from '../src/models/Report.js';
import Comment from '../src/models/Comment.js';
import Notification from '../src/models/Notification.js';
import DeviceToken from '../src/models/DeviceToken.js';
import SOS from '../src/models/SOS.js';
import EnvironmentalPreference from '../src/models/EnvironmentalPreference.js';
import PlaceFavorite from '../src/models/PlaceFavorite.js';
import PlaceReview from '../src/models/PlaceReview.js';
import Place from '../src/models/Place.js';
import PasswordReset from '../src/models/PasswordReset.js';
import { Group } from '../src/models/Group.js';
import { GroupMember } from '../src/models/GroupMember.js';
import { GroupMessage } from '../src/models/GroupMessage.js';
import { setAuthUserLookupForTests } from '../src/middleware/authMiddleware.js';
import { setupSocket } from '../src/socket.js';
import { buildPaginationMeta, parsePagination } from '../src/utils/pagination.js';
import cloudinary, {
  deleteCloudinaryAssets,
  extractCloudinaryPublicId,
} from '../src/config/cloudinary.js';
import { resetUserPassword } from '../src/services/passwordResetService.js';

const originals = {
  UserFindById: User.findById,
  UserFindByIdAndUpdate: User.findByIdAndUpdate,
  UserFind: User.find,
  UserFindOne: User.findOne,
  UserCountDocuments: User.countDocuments,
  ReportFind: Report.find,
  ReportFindById: Report.findById,
  ReportCountDocuments: Report.countDocuments,
  ReportDeleteMany: Report.deleteMany,
  CommentFind: Comment.find,
  CommentDeleteMany: Comment.deleteMany,
  NotificationFind: Notification.find,
  NotificationCountDocuments: Notification.countDocuments,
  NotificationDeleteMany: Notification.deleteMany,
  DeviceTokenDeleteMany: DeviceToken.deleteMany,
  SOSFind: SOS.find,
  SOSCountDocuments: SOS.countDocuments,
  SOSDeleteMany: SOS.deleteMany,
  EnvPrefFindOne: EnvironmentalPreference.findOne,
  EnvPrefDeleteOne: EnvironmentalPreference.deleteOne,
  PlaceFavDeleteMany: PlaceFavorite.deleteMany,
  PlaceRevFind: PlaceReview.find,
  PlaceRevDeleteMany: PlaceReview.deleteMany,
  PlaceFindByIdAndUpdate: Place.findByIdAndUpdate,
  PlaceFind: Place.find,
  PlaceCountDocuments: Place.countDocuments,
  GroupExists: Group.exists,
  GroupFindById: Group.findById,
  GroupUpdateMany: Group.updateMany,
  GroupMemberExists: GroupMember.exists,
  GroupMemberFind: GroupMember.find,
  GroupMemberDeleteMany: GroupMember.deleteMany,
  GroupMessageFind: GroupMessage.find,
  PasswordResetFindOneAndUpdate: PasswordReset.findOneAndUpdate,
  CloudinaryDestroy: cloudinary.uploader.destroy,
  JwtSecret: process.env.JWT_SECRET,
  ResetSecret: process.env.PASSWORD_RESET_SECRET,
  CloudName: process.env.CLOUDINARY_CLOUD_NAME,
  CloudKey: process.env.CLOUDINARY_API_KEY,
  CloudSecret: process.env.CLOUDINARY_API_SECRET,
};

function restoreAll() {
  setAuthUserLookupForTests(null);
  User.findById = originals.UserFindById;
  User.findByIdAndUpdate = originals.UserFindByIdAndUpdate;
  User.find = originals.UserFind;
  User.findOne = originals.UserFindOne;
  User.countDocuments = originals.UserCountDocuments;
  Report.find = originals.ReportFind;
  Report.findById = originals.ReportFindById;
  Report.countDocuments = originals.ReportCountDocuments;
  Report.deleteMany = originals.ReportDeleteMany;
  Comment.find = originals.CommentFind;
  Comment.deleteMany = originals.CommentDeleteMany;
  Notification.find = originals.NotificationFind;
  Notification.countDocuments = originals.NotificationCountDocuments;
  Notification.deleteMany = originals.NotificationDeleteMany;
  DeviceToken.deleteMany = originals.DeviceTokenDeleteMany;
  SOS.find = originals.SOSFind;
  SOS.countDocuments = originals.SOSCountDocuments;
  SOS.deleteMany = originals.SOSDeleteMany;
  EnvironmentalPreference.findOne = originals.EnvPrefFindOne;
  EnvironmentalPreference.deleteOne = originals.EnvPrefDeleteOne;
  PlaceFavorite.deleteMany = originals.PlaceFavDeleteMany;
  PlaceReview.find = originals.PlaceRevFind;
  PlaceReview.deleteMany = originals.PlaceRevDeleteMany;
  Place.findByIdAndUpdate = originals.PlaceFindByIdAndUpdate;
  Place.find = originals.PlaceFind;
  Place.countDocuments = originals.PlaceCountDocuments;
  Group.exists = originals.GroupExists;
  Group.findById = originals.GroupFindById;
  Group.updateMany = originals.GroupUpdateMany;
  GroupMember.exists = originals.GroupMemberExists;
  GroupMember.find = originals.GroupMemberFind;
  GroupMember.deleteMany = originals.GroupMemberDeleteMany;
  GroupMessage.find = originals.GroupMessageFind;
  PasswordReset.findOneAndUpdate = originals.PasswordResetFindOneAndUpdate;
  cloudinary.uploader.destroy = originals.CloudinaryDestroy;

  const restoreEnv = (key: string, val: string | undefined) => {
    if (val === undefined) delete process.env[key];
    else process.env[key] = val;
  };
  restoreEnv('JWT_SECRET', originals.JwtSecret);
  restoreEnv('PASSWORD_RESET_SECRET', originals.ResetSecret);
  restoreEnv('CLOUDINARY_CLOUD_NAME', originals.CloudName);
  restoreEnv('CLOUDINARY_API_KEY', originals.CloudKey);
  restoreEnv('CLOUDINARY_API_SECRET', originals.CloudSecret);
}

function makeChain<T>(value: T) {
  const chain: any = {
    select: () => chain,
    populate: () => chain,
    sort: () => chain,
    skip: () => chain,
    limit: () => chain,
    lean: async () => value,
    then: (resolve: (v: T) => void, reject?: (e: unknown) => void) =>
      Promise.resolve(value).then(resolve, reject),
  };
  return chain;
}

async function startServer(): Promise<{ server: http.Server; baseUrl: string }> {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  return { server, baseUrl: `http://127.0.0.1:${addr.port}` };
}

describe('Phase 2: Backend Security, Revocation, Pagination, Cleanup & Readiness', () => {
  afterEach(() => {
    restoreAll();
  });

  it('clamps pagination bounds safely and builds accurate metadata', () => {
    assert.deepEqual(parsePagination({ page: '-4', limit: '9999' }), {
      page: 1,
      limit: 100,
      skip: 0,
    });
    assert.deepEqual(parsePagination({ page: '3', limit: '15' }), {
      page: 3,
      limit: 15,
      skip: 30,
    });
    assert.deepEqual(buildPaginationMeta(2, 10, 25), {
      page: 2,
      limit: 10,
      total: 25,
      totalPages: 3,
      hasNextPage: true,
      hasPrevPage: true,
    });
  });

  it('enforces auth, ObjectId validation, and membership on GET /api/groups/:id/members', async () => {
    process.env.JWT_SECRET = 'phase2-test-secret-32-characters-min';
    const memberId = '507f1f77bcf86cd799439021';
    const outsiderId = '507f1f77bcf86cd799439022';
    const modId = '507f1f77bcf86cd799439023';
    const groupId = '507f1f77bcf86cd799439091';

    setAuthUserLookupForTests(async (id) => {
      if (id === modId) return { role: 'moderator', tokenVersion: 0 };
      return { role: 'citizen', tokenVersion: 0 };
    });

    Group.exists = (async (filter: any) =>
      String(filter?._id) === groupId ? { _id: groupId } : null) as any;
    GroupMember.exists = (async (filter: any) =>
      String(filter?.group) === groupId && String(filter?.user) === memberId
        ? { _id: 'gm-1' }
        : null) as any;
    GroupMember.find = (() =>
      makeChain([{ _id: 'gm-1', user: { fullName: 'Member One' }, role: 'member' }])) as any;

    const memberToken = jwt.sign({ userId: memberId, tokenVersion: 0 }, process.env.JWT_SECRET);
    const outsiderToken = jwt.sign({ userId: outsiderId, tokenVersion: 0 }, process.env.JWT_SECRET);
    const modToken = jwt.sign({ userId: modId, tokenVersion: 0 }, process.env.JWT_SECRET);

    const { server, baseUrl } = await startServer();
    try {
      // Unauthenticated -> 401
      const unauthRes = await fetch(`${baseUrl}/api/groups/${groupId}/members`);
      assert.equal(unauthRes.status, 401);

      // Invalid ObjectId -> 400
      const badIdRes = await fetch(`${baseUrl}/api/groups/not-an-id/members`, {
        headers: { Authorization: `Bearer ${memberToken}` },
      });
      assert.equal(badIdRes.status, 400);

      // Non-member outsider -> 403
      const outsiderRes = await fetch(`${baseUrl}/api/groups/${groupId}/members`, {
        headers: { Authorization: `Bearer ${outsiderToken}` },
      });
      assert.equal(outsiderRes.status, 403);

      // Member -> 200
      const memberRes = await fetch(`${baseUrl}/api/groups/${groupId}/members`, {
        headers: { Authorization: `Bearer ${memberToken}` },
      });
      assert.equal(memberRes.status, 200);
      const membersJson = (await memberRes.json()) as any[];
      assert.equal(membersJson.length, 1);

      // Staff moderator -> 200 even without direct GroupMember entry
      const modRes = await fetch(`${baseUrl}/api/groups/${groupId}/members`, {
        headers: { Authorization: `Bearer ${modToken}` },
      });
      assert.equal(modRes.status, 200);
    } finally {
      server.close();
    }
  });

  it('revokes JWT sessions on logout, change-password, and password reset across HTTP & Socket.IO', async () => {
    process.env.JWT_SECRET = 'phase2-test-secret-32-characters-min';
    process.env.PASSWORD_RESET_SECRET = 'phase2-reset-secret-32-bytes-minimum';
    const userId = '507f1f77bcf86cd799439031';
    const currentHash = await bcrypt.hash('OldPassword123', 4);
    const userState: any = {
      _id: userId,
      fullName: 'Civic Tester',
      email: 'civic@example.com',
      password: currentHash,
      role: 'citizen',
      phone: '',
      badges: [],
      trustScore: 30,
      reputationPoints: 40,
      totalReports: 2,
      resolvedReports: 1,
      tokenVersion: 0,
      async save() {
        this.password = await bcrypt.hash(this.password, 4);
        return this;
      },
    };

    setAuthUserLookupForTests(async (id) =>
      id === userId ? { role: userState.role, tokenVersion: userState.tokenVersion } : null,
    );
    User.findById = ((id: string) => makeChain(id === userId ? userState : null)) as any;
    User.findByIdAndUpdate = ((id: string, update: any) => {
      if (id === userId && update?.$inc?.tokenVersion) {
        userState.tokenVersion += update.$inc.tokenVersion;
      }
      return makeChain(id === userId ? userState : null);
    }) as any;

    const { server, baseUrl } = await startServer();
    try {
      const initialToken = jwt.sign(
        { userId, tokenVersion: 0 },
        process.env.JWT_SECRET,
      );

      // 1. Logout increments tokenVersion -> old token is rejected immediately
      const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${initialToken}` },
      });
      assert.equal(logoutRes.status, 200);
      assert.equal(userState.tokenVersion, 1);

      const staleMeRes = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${initialToken}` },
      });
      assert.equal(staleMeRes.status, 401);

      // 2. Active session tokenVersion=1 succeeds; change-password issues tokenVersion=2
      const activeToken = jwt.sign(
        { userId, tokenVersion: 1 },
        process.env.JWT_SECRET,
      );
      const changeRes = await fetch(`${baseUrl}/api/auth/change-password`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${activeToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          currentPassword: 'OldPassword123',
          newPassword: 'NewStrongPassword456',
        }),
      });
      assert.equal(changeRes.status, 200);
      const changeJson = (await changeRes.json()) as any;
      assert.equal(userState.tokenVersion, 2);
      assert.ok(changeJson.data.token);

      // Previous session tokenVersion=1 is now revoked -> 401
      const revokedRes = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${activeToken}` },
      });
      assert.equal(revokedRes.status, 401);

      // New token works on /api/auth/me
      const freshMeRes = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${changeJson.data.token}` },
      });
      assert.equal(freshMeRes.status, 200);

      // 3. Socket.IO handshake rejects revoked tokenVersion=1
      const sioServer = http.createServer();
      const io = setupSocket(sioServer);
      await new Promise<void>((resolve) => sioServer.listen(0, '127.0.0.1', resolve));
      const sioAddr = sioServer.address() as { port: number };
      const sioUrl = `http://127.0.0.1:${sioAddr.port}/socket.io/?EIO=4&transport=polling`;
      try {
        const openRes = await fetch(sioUrl);
        const sid = JSON.parse((await openRes.text()).slice(1)).sid as string;
        await fetch(`${sioUrl}&sid=${encodeURIComponent(sid)}`, {
          method: 'POST',
          body: `40${JSON.stringify({ token: activeToken })}`,
        });
        const pollText = await (await fetch(`${sioUrl}&sid=${encodeURIComponent(sid)}`)).text();
        assert.match(pollText, /Session revoked/);
      } finally {
        await io.close();
        sioServer.close();
      }

      // 4. Password reset increments tokenVersion as well
      PasswordReset.findOneAndUpdate = (async () => ({ userId })) as any;
      const didReset = await resetUserPassword('r'.repeat(40), 'ResetPassword789');
      assert.equal(didReset, true);
      assert.equal(userState.tokenVersion, 3);
    } finally {
      server.close();
    }
  });

  it('supports data export and cascading account deletion while requiring confirmation + password', async () => {
    process.env.JWT_SECRET = 'phase2-test-secret-32-characters-min';
    const userId = '507f1f77bcf86cd799439041';
    const passwordHash = await bcrypt.hash('DeleteSecret123', 4);
    let userDeleted = false;
    const deletedOps: string[] = [];

    const userDoc: any = {
      _id: userId,
      fullName: 'Delete Me',
      email: 'delete@example.com',
      password: passwordHash,
      role: 'citizen',
      badges: ['first-reporter'],
      trustScore: 20,
      reputationPoints: 25,
      totalReports: 1,
      resolvedReports: 0,
      tokenVersion: 0,
      async deleteOne() {
        userDeleted = true;
      },
    };

    setAuthUserLookupForTests(async (id) =>
      id === userId && !userDeleted ? { role: 'citizen', tokenVersion: 0 } : null,
    );
    User.findById = ((id: string) => makeChain(id === userId ? userDoc : null)) as any;
    Report.find = (() =>
      makeChain([
        {
          _id: '507f1f77bcf86cd799439051',
          title: 'Broken bench',
          images: ['https://res.cloudinary.com/demo/image/upload/v1/serpentis/reports/sample.jpg'],
        },
      ])) as any;
    Comment.find = (() => makeChain([{ _id: 'c1', content: 'Checking' }])) as any;
    Notification.find = (() => makeChain([{ _id: 'n1', title: 'Update' }])) as any;
    EnvironmentalPreference.findOne = (() => makeChain(null)) as any;
    GroupMember.find = (() => makeChain([{ group: '507f1f77bcf86cd799439081' }])) as any;

    process.env.CLOUDINARY_CLOUD_NAME = 'demo';
    process.env.CLOUDINARY_API_KEY = 'real-key';
    process.env.CLOUDINARY_API_SECRET = 'real-secret';
    cloudinary.uploader.destroy = (async (publicId: string) => {
      deletedOps.push(`cloudinary:${publicId}`);
      return { result: 'ok' };
    }) as any;

    Comment.deleteMany = (async () => {
      deletedOps.push('comments');
      return { deletedCount: 1 } as any;
    }) as any;
    Report.deleteMany = (async () => {
      deletedOps.push('reports');
      return { deletedCount: 1 } as any;
    }) as any;
    Notification.deleteMany = (async () => {
      deletedOps.push('notifications');
      return { deletedCount: 1 } as any;
    }) as any;
    DeviceToken.deleteMany = (async () => {
      deletedOps.push('deviceTokens');
      return { deletedCount: 1 } as any;
    }) as any;
    SOS.deleteMany = (async () => {
      deletedOps.push('sos');
      return { deletedCount: 0 } as any;
    }) as any;
    EnvironmentalPreference.deleteOne = (async () => {
      deletedOps.push('envPref');
      return { deletedCount: 0 } as any;
    }) as any;
    PlaceFavorite.deleteMany = (async () => ({ deletedCount: 0 }) as any);
    PlaceReview.find = (() => makeChain([])) as any;
    PlaceReview.deleteMany = (async () => ({ deletedCount: 0 }) as any);
    GroupMember.deleteMany = (async () => {
      deletedOps.push('groupMembers');
      return { deletedCount: 1 } as any;
    }) as any;
    Group.updateMany = (async () => {
      deletedOps.push('groupCounts');
      return { modifiedCount: 1 } as any;
    }) as any;

    const token = jwt.sign({ userId, tokenVersion: 0 }, process.env.JWT_SECRET);
    const { server, baseUrl } = await startServer();
    try {
      const exportRes = await fetch(`${baseUrl}/api/auth/me/export`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(exportRes.status, 200);
      const exportJson = (await exportRes.json()) as any;
      assert.equal(exportJson.data.profile.email, 'delete@example.com');
      assert.equal(exportJson.data.profile.password, undefined);
      assert.equal(exportJson.data.reports.length, 1);

      const missingConfirmRes = await fetch(`${baseUrl}/api/auth/me`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ password: 'DeleteSecret123' }),
      });
      assert.equal(missingConfirmRes.status, 400);

      const wrongPassRes = await fetch(`${baseUrl}/api/auth/me`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ password: 'WrongPassword', confirmation: 'DELETE' }),
      });
      assert.equal(wrongPassRes.status, 401);

      const deleteRes = await fetch(`${baseUrl}/api/auth/me`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ password: 'DeleteSecret123', confirmation: 'DELETE' }),
      });
      assert.equal(deleteRes.status, 200);
      assert.equal(userDeleted, true);
      assert.ok(deletedOps.includes('cloudinary:serpentis/reports/sample'));
      assert.ok(deletedOps.includes('reports'));
      assert.ok(deletedOps.includes('deviceTokens'));
      assert.ok(deletedOps.includes('groupCounts'));

      // Subsequent request with same token fails immediately because user is gone
      const postDeleteMe = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(postDeleteMe.status, 401);
    } finally {
      server.close();
    }
  });

  it('extracts Cloudinary public IDs safely and cascades Cloudinary + comments on admin deleteReport', async () => {
    assert.equal(
      extractCloudinaryPublicId(
        'https://res.cloudinary.com/demo/image/upload/v1700000000/serpentis/reports/pothole_1.webp',
      ),
      'serpentis/reports/pothole_1',
    );
    assert.equal(
      extractCloudinaryPublicId('https://example.com/not-cloudinary.jpg'),
      null,
    );

    const destroyedIds: string[] = [];
    process.env.JWT_SECRET = 'phase2-test-secret-32-characters-min';
    process.env.CLOUDINARY_CLOUD_NAME = 'demo';
    process.env.CLOUDINARY_API_KEY = 'real-key';
    process.env.CLOUDINARY_API_SECRET = 'real-secret';
    cloudinary.uploader.destroy = (async (publicId: string) => {
      destroyedIds.push(publicId);
      return { result: 'ok' };
    }) as any;

    const cleanup = await deleteCloudinaryAssets([
      'https://res.cloudinary.com/demo/image/upload/c_fill,w_400/v123/serpentis/reports/img1.png',
      'https://example.com/ignore.png',
    ]);
    assert.deepEqual(cleanup, { deleted: 1, failed: 0 });
    assert.deepEqual(destroyedIds, ['serpentis/reports/img1']);

    const adminId = '507f1f77bcf86cd799439061';
    const reportId = '507f1f77bcf86cd799439071';
    let reportDeleted = false;
    let commentsDeleted = false;

    setAuthUserLookupForTests(async () => ({ role: 'admin', tokenVersion: 0 }));
    User.findById = (() => makeChain({ _id: adminId, role: 'admin' })) as any;
    Report.findById = ((id: string) =>
      makeChain(
        id === reportId
          ? {
              _id: reportId,
              images: ['https://res.cloudinary.com/demo/image/upload/v99/serpentis/reports/adm.jpg'],
              async deleteOne() {
                reportDeleted = true;
              },
            }
          : null,
      )) as any;
    Comment.deleteMany = (async () => {
      commentsDeleted = true;
      return { deletedCount: 3 } as any;
    }) as any;

    const adminToken = jwt.sign({ userId: adminId, tokenVersion: 0 }, process.env.JWT_SECRET);
    const { server, baseUrl } = await startServer();
    try {
      const badIdRes = await fetch(`${baseUrl}/api/admin/reports/bad-id`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(badIdRes.status, 400);

      const delRes = await fetch(`${baseUrl}/api/admin/reports/${reportId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(delRes.status, 200);
      assert.equal(commentsDeleted, true);
      assert.equal(reportDeleted, true);
      assert.ok(destroyedIds.includes('serpentis/reports/adm'));
    } finally {
      server.close();
    }
  });

  it('paginates admin, SOS, notifications, enforces /ready status, and registers indexes', async () => {
    process.env.JWT_SECRET = 'phase2-test-secret-32-characters-min';
    const modId = '507f1f77bcf86cd799439062';

    setAuthUserLookupForTests(async () => ({ role: 'moderator', tokenVersion: 0 }));
    User.findById = (() => makeChain({ _id: modId, role: 'moderator' })) as any;
    User.countDocuments = (async () => 45) as any;
    User.find = (() => makeChain([{ _id: modId, fullName: 'Mod User', role: 'moderator' }])) as any;
    Report.countDocuments = (async () => 12) as any;
    Report.find = (() => makeChain([{ _id: 'r1', title: 'R1' }])) as any;
    SOS.countDocuments = (async () => 8) as any;
    SOS.find = (() => makeChain([{ _id: 's1', emergencyType: 'fire', status: 'active' }])) as any;
    Notification.countDocuments = (async () => 14) as any;
    Notification.find = (() => makeChain([{ _id: 'n1', title: 'Alert' }])) as any;

    const token = jwt.sign({ userId: modId, tokenVersion: 0 }, process.env.JWT_SECRET);
    const { server, baseUrl } = await startServer();
    try {
      const usersRes = await fetch(`${baseUrl}/api/admin/users?page=2&limit=10`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(usersRes.status, 200);
      const usersJson = (await usersRes.json()) as any;
      assert.equal(usersJson.data.pagination.page, 2);
      assert.equal(usersJson.data.pagination.total, 45);
      assert.equal(usersJson.data.pagination.totalPages, 5);

      const reportsRes = await fetch(`${baseUrl}/api/admin/reports?status=pending&limit=200`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(reportsRes.status, 200);
      const reportsJson = (await reportsRes.json()) as any;
      assert.equal(reportsJson.data.pagination.limit, 100);

      const sosRes = await fetch(`${baseUrl}/api/sos?page=1&limit=5`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(sosRes.status, 200);
      const sosJson = (await sosRes.json()) as any;
      assert.equal(sosJson.data.count, 8);
      assert.equal(sosJson.data.pagination.limit, 5);

      const notifRes = await fetch(`${baseUrl}/api/notifications?page=1&limit=5`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(notifRes.status, 200);
      const notifJson = (await notifRes.json()) as any;
      assert.equal(notifJson.data.pagination.total, 14);
      assert.ok(notifRes.headers.get('x-request-id'));

      // /ready returns 503 when MongoDB is disconnected
      const readyRes = await fetch(`${baseUrl}/ready`);
      assert.equal(readyRes.status, 503);
      const readyJson = (await readyRes.json()) as any;
      assert.equal(readyJson.status, 'not_ready');
    } finally {
      server.close();
    }

    // Verify new schema indexes exist
    const groupIndexes = Group.schema.indexes().map(([fields]) => Object.keys(fields).join(','));
    const sosIndexes = SOS.schema.indexes().map(([fields]) => Object.keys(fields).join(','));
    const notifIndexes = Notification.schema.indexes().map(([fields]) => Object.keys(fields).join(','));
    const reportIndexes = Report.schema.indexes().map(([fields]) => Object.keys(fields).join(','));
    assert.ok(groupIndexes.includes('memberCount,createdAt'));
    assert.ok(sosIndexes.includes('status,createdAt'));
    assert.ok(notifIndexes.includes('user,createdAt'));
    assert.ok(reportIndexes.includes('status,createdAt'));
  });

  it('tightens login credential rate limit to 15 attempts per 15 minutes', async () => {
    const { server, baseUrl } = await startServer();
    try {
      let lastRes: globalThis.Response | null = null;
      for (let i = 0; i < 16; i++) {
        lastRes = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'not-an-email', password: 'x' }),
        });
      }
      assert.ok(lastRes);
      assert.equal(lastRes.status, 429);
      assert.equal(lastRes.headers.get('x-ratelimit-limit'), '15');
      assert.ok(lastRes.headers.get('retry-after'));
    } finally {
      server.close();
    }
  });
});
