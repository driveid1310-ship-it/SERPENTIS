import { createSign } from 'node:crypto';
import mongoose from 'mongoose';
import DeviceToken from '../../models/DeviceToken.js';
import { isPlaceholderSecret } from '../../config/envValidation.js';
import { sanitizeErrorMessage } from '../../middleware/errorMiddleware.js';

export type FcmChannelId =
  | 'serpentis_sos'
  | 'serpentis_alerts'
  | 'serpentis_community'
  | 'serpentis_general';

export interface FcmNotificationPayload {
  title: string;
  body: string;
  channelId: FcmChannelId;
  priority?: 'high' | 'normal';
  data?: Record<string, string>;
}

export interface FcmServiceAccountCredentials {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

export interface FcmConfigurationStatus {
  provider: 'fcm-http-v1';
  configured: boolean;
  projectIdConfigured: boolean;
  partialConfiguration: boolean;
  missingVariables: string[];
}

export interface FcmDispatchSummary {
  configured: boolean;
  attempted: number;
  sent: number;
  failed: number;
  invalidatedTokens: number;
}

interface PushTransportHooks {
  fetchFn?: typeof fetch;
  nowFn?: () => number;
  deviceLookupFn?: (userIds: string[]) => Promise<Array<{ _id: unknown; token: string }>>;
  deviceInvalidateFn?: (token: string, reason: string) => Promise<void>;
}

function base64UrlEncode(input: string | Buffer): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function extractFcmErrorCode(payload: unknown): string | undefined {
  if (!payload || typeof payload !== 'object') return undefined;
  const errObj = (payload as { error?: unknown }).error;
  if (!errObj || typeof errObj !== 'object') return undefined;
  const details = (errObj as { details?: unknown }).details;
  if (Array.isArray(details)) {
    for (const d of details) {
      if (d && typeof d === 'object' && typeof (d as { errorCode?: unknown }).errorCode === 'string') {
        return (d as { errorCode: string }).errorCode;
      }
    }
  }
  const status = (errObj as { status?: unknown }).status;
  return typeof status === 'string' ? status : undefined;
}

export function resolveFirebaseServiceAccountCredentials(): {
  credentials: FcmServiceAccountCredentials | null;
  status: FcmConfigurationStatus;
} {
  const jsonRaw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (jsonRaw && !isPlaceholderSecret(jsonRaw)) {
    try {
      const parsed = JSON.parse(jsonRaw) as {
        project_id?: string;
        client_email?: string;
        private_key?: string;
      };
      const projectId = parsed.project_id?.trim() ?? '';
      const clientEmail = parsed.client_email?.trim() ?? '';
      const privateKey = (parsed.private_key ?? '').replace(/\\n/g, '\n').trim();
      if (projectId && clientEmail && privateKey.includes('PRIVATE KEY')) {
        return {
          credentials: { projectId, clientEmail, privateKey },
          status: {
            provider: 'fcm-http-v1',
            configured: true,
            projectIdConfigured: true,
            partialConfiguration: false,
            missingVariables: [],
          },
        };
      }
    } catch {
      // Fall through to individual env vars / partial reporting
    }
  }

  const projectId = process.env.FIREBASE_PROJECT_ID?.trim() ?? '';
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim() ?? '';
  const rawPrivateKey = process.env.FIREBASE_PRIVATE_KEY ?? '';
  const privateKey = rawPrivateKey.replace(/\\n/g, '\n').trim();

  const validProject = Boolean(projectId && !isPlaceholderSecret(projectId));
  const validEmail = Boolean(clientEmail && !isPlaceholderSecret(clientEmail));
  const validKey = Boolean(
    privateKey &&
      !isPlaceholderSecret(privateKey) &&
      privateKey.includes('PRIVATE KEY'),
  );

  const missing: string[] = [];
  if (!validProject) missing.push('FIREBASE_PROJECT_ID');
  if (!validEmail) missing.push('FIREBASE_CLIENT_EMAIL');
  if (!validKey) missing.push('FIREBASE_PRIVATE_KEY');

  const anySet = Boolean(projectId || clientEmail || rawPrivateKey.trim() || jsonRaw);
  const configured = missing.length === 0;

  return {
    credentials: configured ? { projectId, clientEmail, privateKey } : null,
    status: {
      provider: 'fcm-http-v1',
      configured,
      projectIdConfigured: validProject,
      partialConfiguration: anySet && !configured,
      missingVariables: configured ? [] : missing,
    },
  };
}

export class FcmPushService {
  private fetchFn: typeof fetch;
  private nowFn: () => number;
  private deviceLookupFn: (
    userIds: string[],
  ) => Promise<Array<{ _id: unknown; token: string }>>;
  private deviceInvalidateFn: (token: string, reason: string) => Promise<void>;
  private cachedAccessToken: { token: string; expiresAtMs: number; clientEmail: string } | null =
    null;

  constructor(hooks?: PushTransportHooks) {
    this.fetchFn = hooks?.fetchFn ?? fetch;
    this.nowFn = hooks?.nowFn ?? (() => Date.now());
    this.deviceLookupFn =
      hooks?.deviceLookupFn ??
      (async (userIds: string[]) => {
        if (mongoose.connection.readyState !== 1 || userIds.length === 0) return [];
        const rows = await DeviceToken.find({
          user: { $in: userIds },
          isActive: true,
        })
          .select('_id token')
          .limit(500)
          .lean();
        return rows.map((r) => ({ _id: r._id, token: r.token }));
      });
    this.deviceInvalidateFn =
      hooks?.deviceInvalidateFn ??
      (async (token: string, reason: string) => {
        if (mongoose.connection.readyState !== 1) return;
        await DeviceToken.updateOne(
          { token },
          {
            $set: {
              isActive: false,
              invalidatedAt: new Date(this.nowFn()),
              invalidationReason: reason.slice(0, 200),
            },
          },
        );
      });
  }

  setHooksForTests(hooks: PushTransportHooks | null): void {
    this.fetchFn = hooks?.fetchFn ?? fetch;
    this.nowFn = hooks?.nowFn ?? (() => Date.now());
    if (hooks?.deviceLookupFn) {
      this.deviceLookupFn = hooks.deviceLookupFn;
    }
    if (hooks?.deviceInvalidateFn) {
      this.deviceInvalidateFn = hooks.deviceInvalidateFn;
    }
    this.cachedAccessToken = null;
  }

  getConfigurationStatus(): FcmConfigurationStatus {
    return resolveFirebaseServiceAccountCredentials().status;
  }

  private createServiceAccountJwt(creds: FcmServiceAccountCredentials): string {
    const iat = Math.floor(this.nowFn() / 1000);
    const exp = iat + 3600;
    const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const payload = base64UrlEncode(
      JSON.stringify({
        iss: creds.clientEmail,
        scope: 'https://www.googleapis.com/auth/firebase.messaging',
        aud: 'https://oauth2.googleapis.com/token',
        iat,
        exp,
      }),
    );
    const signingInput = `${header}.${payload}`;
    const signer = createSign('RSA-SHA256');
    signer.update(signingInput);
    signer.end();
    const signature = signer.sign(creds.privateKey);
    return `${signingInput}.${base64UrlEncode(signature)}`;
  }

  private async getAccessToken(creds: FcmServiceAccountCredentials): Promise<string> {
    const now = this.nowFn();
    if (
      this.cachedAccessToken &&
      this.cachedAccessToken.clientEmail === creds.clientEmail &&
      now < this.cachedAccessToken.expiresAtMs - 5 * 60 * 1000
    ) {
      return this.cachedAccessToken.token;
    }

    const assertion = this.createServiceAccountJwt(creds);
    const res = await this.fetchFn('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }).toString(),
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      throw new Error(`OAuth2 token exchange HTTP ${res.status}`);
    }

    const data = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!data.access_token) {
      throw new Error('OAuth2 response omitted access_token');
    }

    const expiresInSec =
      typeof data.expires_in === 'number' && Number.isFinite(data.expires_in)
        ? data.expires_in
        : 3600;
    this.cachedAccessToken = {
      token: data.access_token,
      expiresAtMs: now + expiresInSec * 1000,
      clientEmail: creds.clientEmail,
    };
    return data.access_token;
  }

  async sendToUsers(
    userIds: string[],
    notification: FcmNotificationPayload,
  ): Promise<FcmDispatchSummary> {
    const { credentials } = resolveFirebaseServiceAccountCredentials();
    if (!credentials) {
      return {
        configured: false,
        attempted: 0,
        sent: 0,
        failed: 0,
        invalidatedTokens: 0,
      };
    }

    const uniqueUsers = Array.from(new Set(userIds.filter(Boolean)));
    if (uniqueUsers.length === 0) {
      return {
        configured: true,
        attempted: 0,
        sent: 0,
        failed: 0,
        invalidatedTokens: 0,
      };
    }

    const devices = await this.deviceLookupFn(uniqueUsers);
    if (devices.length === 0) {
      return {
        configured: true,
        attempted: 0,
        sent: 0,
        failed: 0,
        invalidatedTokens: 0,
      };
    }

    let accessToken: string;
    try {
      accessToken = await this.getAccessToken(credentials);
    } catch (err) {
      console.warn('[FcmPushService] Unable to obtain FCM access token:', sanitizeErrorMessage(err));
      return {
        configured: true,
        attempted: devices.length,
        sent: 0,
        failed: devices.length,
        invalidatedTokens: 0,
      };
    }

    const endpoint = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(
      credentials.projectId,
    )}/messages:send`;

    let sent = 0;
    let failed = 0;
    let invalidatedTokens = 0;

    for (const device of devices) {
      try {
        const res = await this.fetchFn(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            message: {
              token: device.token,
              notification: {
                title: notification.title.slice(0, 100),
                body: notification.body.slice(0, 240),
              },
              data: notification.data ?? {},
              android: {
                priority: notification.priority === 'high' ? 'HIGH' : 'NORMAL',
                notification: {
                  channel_id: notification.channelId,
                },
              },
            },
          }),
          signal: AbortSignal.timeout(8000),
        });

        if (res.ok) {
          sent++;
          continue;
        }

        failed++;
        let errJson: unknown;
        try {
          errJson = await res.json();
        } catch {
          errJson = undefined;
        }
        const fcmCode = extractFcmErrorCode(errJson);
        if (
          res.status === 404 ||
          fcmCode === 'UNREGISTERED' ||
          fcmCode === 'SENDER_ID_MISMATCH' ||
          (res.status === 400 && fcmCode === 'INVALID_ARGUMENT')
        ) {
          invalidatedTokens++;
          await this.deviceInvalidateFn(
            device.token,
            `FCM ${fcmCode || `HTTP_${res.status}`}`,
          ).catch(() => {});
        }
      } catch (err) {
        failed++;
        console.warn('[FcmPushService] Push dispatch error:', sanitizeErrorMessage(err));
      }
    }

    return {
      configured: true,
      attempted: devices.length,
      sent,
      failed,
      invalidatedTokens,
    };
  }
}

export const fcmPushService = new FcmPushService();
