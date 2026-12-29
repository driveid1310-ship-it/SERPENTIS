import assert from 'node:assert/strict';
import http from 'node:http';
import { Writable } from 'node:stream';
import { afterEach, describe, it } from 'node:test';
import { v2 as cloudinary } from 'cloudinary';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { extractCloudinaryPublicId } from '../src/config/cloudinary.js';
import { setAuthUserLookupForTests } from '../src/middleware/authMiddleware.js';
import { GroupMember } from '../src/models/GroupMember.js';
import { GroupMessage } from '../src/models/GroupMessage.js';
import User from '../src/models/User.js';
import { setupSocket } from '../src/socket.js';

const ENV_SNAPSHOT = {
  JWT_SECRET: process.env.JWT_SECRET,
  CLOUDINARY_CLOUD_NAME: process.env.CLOUDINARY_CLOUD_NAME,
  CLOUDINARY_API_KEY: process.env.CLOUDINARY_API_KEY,
  CLOUDINARY_API_SECRET: process.env.CLOUDINARY_API_SECRET,
};

const origUserFindById = User.findById;
const origGroupMemberExists = GroupMember.exists;
const origGroupMessageCreate = GroupMessage.create;
const origUploadStream = cloudinary.uploader.upload_stream;

afterEach(() => {
  setAuthUserLookupForTests(null);
  (User as any).findById = origUserFindById;
  (GroupMember as any).exists = origGroupMemberExists;
  (GroupMessage as any).create = origGroupMessageCreate;
  (cloudinary.uploader as any).upload_stream = origUploadStream;

  for (const [key, val] of Object.entries(ENV_SNAPSHOT)) {
    if (val === undefined) delete process.env[key];
    else process.env[key] = val;
  }
});

async function startHttpAndSocketServer(): Promise<{
  httpServer: http.Server;
  io: ReturnType<typeof setupSocket>;
  baseUrl: string;
}> {
  const httpServer = http.createServer(app);
  const io = setupSocket(httpServer);
  await new Promise<void>((resolve) => {
    httpServer.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = httpServer.address() as { port: number };
  return { httpServer, io, baseUrl: `http://127.0.0.1:${addr.port}` };
}

async function openEngineIoPolling(baseUrl: string): Promise<string> {
  const res = await fetch(`${baseUrl}/socket.io/?EIO=4&transport=polling`);
  assert.equal(res.status, 200);
  const body = await res.text();
  assert.ok(body.startsWith('0'), `Expected Engine.IO open packet, got: ${body}`);
  const parsed = JSON.parse(body.slice(1)) as { sid: string };
  assert.ok(parsed.sid);
  return parsed.sid;
}

async function postPolling(baseUrl: string, sid: string, packet: string): Promise<void> {
  const res = await fetch(`${baseUrl}/socket.io/?EIO=4&transport=polling&sid=${encodeURIComponent(sid)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
    body: packet,
  });
  assert.equal(res.status, 200);
}

async function pollPacket(baseUrl: string, sid: string): Promise<string> {
  const res = await fetch(`${baseUrl}/socket.io/?EIO=4&transport=polling&sid=${encodeURIComponent(sid)}`);
  assert.equal(res.status, 200);
  return res.text();
}

describe('Phase 8 Socket.IO, Multipart Upload & Auth Integration Tests', () => {
  it('enforces JWT authentication, tokenVersion revocation, safe invalid-id handling, messaging, and reconnect in Socket.IO', async () => {
    process.env.JWT_SECRET = 'phase8-socket-test-secret-32-chars-minimum';
    const userId = '65f1a2b3c4d5e6f7a8b9c001';
    const memberGroupId = '65f1a2b3c4d5e6f7a8b9c099';
    const outsiderGroupId = '65f1a2b3c4d5e6f7a8b9c0aa';

    (User as any).findById = () => ({
      select: async () => ({
        _id: userId,
        fullName: 'Phase8 Citizen',
        profilePicture: '',
        tokenVersion: 2,
      }),
    });

    (GroupMember as any).exists = async (query: { group: string; user: string }) => {
      if (query.group === memberGroupId && query.user === userId) {
        return { _id: '65f1a2b3c4d5e6f7a8b9c0fe' };
      }
      return null;
    };

    (GroupMessage as any).create = async (doc: any) => ({
      _id: '65f1a2b3c4d5e6f7a8b9c0bb',
      group: doc.group,
      sender: doc.sender,
      text: doc.text,
      sharedReport: doc.sharedReport,
      createdAt: new Date('2026-12-26T12:00:00.000Z'),
    });

    const { httpServer, io, baseUrl } = await startHttpAndSocketServer();
    try {
      // 1. Missing token is rejected cleanly with Engine.IO 44 error
      const sidNoToken = await openEngineIoPolling(baseUrl);
      await postPolling(baseUrl, sidNoToken, '40');
      const noTokenReply = await pollPacket(baseUrl, sidNoToken);
      assert.ok(noTokenReply.includes('44') && noTokenReply.includes('No token'), `Unexpected no-token reply: ${noTokenReply}`);

      // 2. Revoked tokenVersion (1 vs current 2) is rejected cleanly
      const revokedToken = jwt.sign({ userId, tokenVersion: 1 }, process.env.JWT_SECRET);
      const sidRevoked = await openEngineIoPolling(baseUrl);
      await postPolling(baseUrl, sidRevoked, `40${JSON.stringify({ token: revokedToken })}`);
      const revokedReply = await pollPacket(baseUrl, sidRevoked);
      assert.ok(revokedReply.includes('Session revoked'), `Unexpected revoked reply: ${revokedReply}`);

      // 3. Valid tokenVersion 2 connects, authorizes room join/leave, survives invalid groupId safely, and broadcasts message
      const validToken = jwt.sign({ userId, tokenVersion: 2 }, process.env.JWT_SECRET);
      const sidValid = await openEngineIoPolling(baseUrl);
      await postPolling(baseUrl, sidValid, `40${JSON.stringify({ token: validToken })}`);
      const connectAck = await pollPacket(baseUrl, sidValid);
      assert.ok(connectAck.startsWith('40'), `Expected Socket.IO connect ack, got: ${connectAck}`);

      // Invalid non-ObjectId group must emit error safely without crashing process
      await postPolling(baseUrl, sidValid, `42${JSON.stringify(['joinGroup', 'not-an-object-id'])}`);
      const invalidGroupReply = await pollPacket(baseUrl, sidValid);
      assert.ok(invalidGroupReply.includes('Not authorized to join this group chat'));

      // Non-member valid ObjectId group must be refused
      await postPolling(baseUrl, sidValid, `42${JSON.stringify(['joinGroup', outsiderGroupId])}`);
      const outsiderReply = await pollPacket(baseUrl, sidValid);
      assert.ok(outsiderReply.includes('Not authorized to join this group chat'));

      // Member join + sendMessage with ack ID 1
      await postPolling(baseUrl, sidValid, `42${JSON.stringify(['joinGroup', memberGroupId])}`);
      await postPolling(
        baseUrl,
        sidValid,
        `421${JSON.stringify(['sendMessage', { groupId: memberGroupId, text: 'Air quality spike near station' }])}`,
      );
      const msgPackets = await pollPacket(baseUrl, sidValid);
      assert.ok(msgPackets.includes('newMessage'), `Expected broadcast newMessage packet, got: ${msgPackets}`);
      assert.ok(msgPackets.includes('Air quality spike near station'));
      assert.ok(msgPackets.includes('431') && msgPackets.includes('"success":true'));

      // 4. Reconnect with a fresh Engine.IO polling session works identically
      const sidReconnect = await openEngineIoPolling(baseUrl);
      assert.notEqual(sidReconnect, sidValid);
      await postPolling(baseUrl, sidReconnect, `40${JSON.stringify({ token: validToken })}`);
      const reconnectAck = await pollPacket(baseUrl, sidReconnect);
      assert.ok(reconnectAck.startsWith('40'));
    } finally {
      await new Promise<void>((resolve) => io.close(() => resolve()));
      if (httpServer.listening) {
        await new Promise<void>((resolve) => httpServer.close(() => resolve()));
      }
    }
  });

  it('validates multipart image uploads, rejects spoofed headers/MIME types, handles Cloudinary unconfigured/failure cleanly, and parses public IDs', async () => {
    process.env.JWT_SECRET = 'phase8-upload-test-secret-32-chars-minimum';
    const userId = '65f1a2b3c4d5e6f7a8b9c002';
    setAuthUserLookupForTests(async () => ({
      _id: userId,
      role: 'user',
      tokenVersion: 0,
    }));
    const token = jwt.sign({ userId, tokenVersion: 0 }, process.env.JWT_SECRET);

    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    const addr = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      // 1. Unauthenticated upload rejected
      const unauthRes = await fetch(`${baseUrl}/api/reports/upload-image`, { method: 'POST' });
      assert.equal(unauthRes.status, 401);

      // 2. Missing file returns 400
      const emptyForm = new FormData();
      const missingRes = await fetch(`${baseUrl}/api/reports/upload-image`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: emptyForm,
      });
      assert.equal(missingRes.status, 400);

      // 3. Disallowed MIME type returns 415
      const textForm = new FormData();
      textForm.append('image', new Blob(['hello world'], { type: 'text/plain' }), 'notes.txt');
      const textRes = await fetch(`${baseUrl}/api/reports/upload-image`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: textForm,
      });
      assert.equal(textRes.status, 415);

      // 4. Spoofed MIME header without JPEG/PNG/WebP magic bytes returns 415
      const spoofedForm = new FormData();
      spoofedForm.append('image', new Blob(['not-real-jpeg-bytes'], { type: 'image/jpeg' }), 'fake.jpg');
      const spoofedRes = await fetch(`${baseUrl}/api/reports/upload-image`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: spoofedForm,
      });
      assert.equal(spoofedRes.status, 415);

      // 5. Real JPEG magic bytes when Cloudinary is unconfigured returns 503 IMAGE_UPLOAD_UNCONFIGURED
      delete process.env.CLOUDINARY_CLOUD_NAME;
      delete process.env.CLOUDINARY_API_KEY;
      delete process.env.CLOUDINARY_API_SECRET;
      const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
      const unconfigForm = new FormData();
      unconfigForm.append('image', new Blob([jpegBytes], { type: 'image/jpeg' }), 'photo.jpg');
      const unconfigRes = await fetch(`${baseUrl}/api/reports/upload-image`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: unconfigForm,
      });
      assert.equal(unconfigRes.status, 503);
      const unconfigJson = (await unconfigRes.json()) as any;
      assert.equal(unconfigJson.code, 'IMAGE_UPLOAD_UNCONFIGURED');

      // 6. Configured Cloudinary upload failure sanitizes errors and returns 502 without leaking secrets
      process.env.CLOUDINARY_CLOUD_NAME = 'serpentis-test';
      process.env.CLOUDINARY_API_KEY = '1234567890';
      process.env.CLOUDINARY_API_SECRET = 'super-secret-value';

      (cloudinary.uploader as any).upload_stream = (_opts: unknown, cb: (err: any, result?: any) => void) =>
        new Writable({
          write(_chunk, _enc, next) {
            next();
          },
          final(done) {
            cb(new Error('Upstream timeout api_key=1234567890 https://api.cloudinary.com/v1_1/secret'));
            done();
          },
        });

      const failForm = new FormData();
      failForm.append('image', new Blob([jpegBytes], { type: 'image/jpeg' }), 'photo.jpg');
      const failRes = await fetch(`${baseUrl}/api/reports/upload-image`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: failForm,
      });
      assert.equal(failRes.status, 502);
      const failBody = (await failRes.json()) as any;
      assert.equal(failBody.success, false);
      assert.ok(!JSON.stringify(failBody).includes('super-secret-value'));

      // 7. Configured Cloudinary upload succeeds with 201 and returns secure URL
      (cloudinary.uploader as any).upload_stream = (_opts: unknown, cb: (err: any, result?: any) => void) =>
        new Writable({
          write(_chunk, _enc, next) {
            next();
          },
          final(done) {
            cb(null, { secure_url: 'https://res.cloudinary.com/serpentis-test/image/upload/v170000/serpentis/reports/sample.jpg' });
            done();
          },
        });

      const okForm = new FormData();
      okForm.append('image', new Blob([jpegBytes], { type: 'image/jpeg' }), 'photo.jpg');
      const okRes = await fetch(`${baseUrl}/api/reports/upload-image`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: okForm,
      });
      assert.equal(okRes.status, 201);
      const okJson = (await okRes.json()) as any;
      assert.equal(okJson.success, true);
      assert.equal(
        extractCloudinaryPublicId(okJson.data.url),
        'serpentis/reports/sample',
      );

      // 8. Android MIME alias image/jpg with real JPEG bytes succeeds (201)
      const aliasForm = new FormData();
      aliasForm.append('image', new Blob([jpegBytes], { type: 'image/jpg' }), 'photo.jpg');
      const aliasRes = await fetch(`${baseUrl}/api/reports/upload-image`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: aliasForm,
      });
      assert.equal(aliasRes.status, 201);

      // 9. Real PNG bytes labeled as image/jpeg (common Android rename) succeeds (201)
      const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
      const mismatchedForm = new FormData();
      mismatchedForm.append('image', new Blob([pngBytes], { type: 'image/jpeg' }), 'renamed.jpg');
      const mismatchedRes = await fetch(`${baseUrl}/api/reports/upload-image`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: mismatchedForm,
      });
      assert.equal(mismatchedRes.status, 201);

      // 10. Real JPEG bytes sent as application/octet-stream succeed (201)
      const octetForm = new FormData();
      octetForm.append('image', new Blob([jpegBytes], { type: 'application/octet-stream' }), 'content-item');
      const octetRes = await fetch(`${baseUrl}/api/reports/upload-image`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: octetForm,
      });
      assert.equal(octetRes.status, 201);

      // 11. Non-image bytes sent as application/octet-stream are rejected (415)
      const badOctetForm = new FormData();
      badOctetForm.append('image', new Blob(['not-an-image'], { type: 'application/octet-stream' }), 'payload.bin');
      const badOctetRes = await fetch(`${baseUrl}/api/reports/upload-image`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: badOctetForm,
      });
      assert.equal(badOctetRes.status, 415);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
