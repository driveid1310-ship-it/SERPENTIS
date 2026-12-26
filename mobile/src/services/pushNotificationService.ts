import AsyncStorage from '@react-native-async-storage/async-storage';
import { NativeModules, Platform } from 'react-native';
import {
  registerDeviceTokenRequest,
  unregisterDeviceTokenRequest,
} from '../api/notifications';
import {
  ensureNotificationPermissionOnce,
  getNotificationPermissionStatus,
} from '../utils/notificationPermission';

const PUSH_TOKEN_STORAGE_KEY = '@serpentis/push_token_v1';

export interface NativePushCapabilities {
  hasGoogleServicesConfig: boolean;
  channelsInitialized: boolean;
  sdkInt?: number;
}

export interface FirebaseMessagingLike {
  getToken(): Promise<string>;
  onTokenRefresh?(callback: (token: string) => void): () => void;
  deleteToken?(): Promise<void>;
}

export interface PushSyncOutcome {
  status: 'registered' | 'permission_denied' | 'unavailable' | 'failed';
  channelsInitialized: boolean;
  hasGoogleServicesConfig: boolean;
  tokenSuffix?: string;
  reason?: string;
}

let messagingFactoryOverride: (() => FirebaseMessagingLike | null) | null = null;

/**
 * Allows Jest tests to inject a deterministic Firebase Messaging adapter
 * without compiling native Firebase SDKs or inventing fake tokens in production.
 */
export function setFirebaseMessagingFactoryForTests(
  factory: (() => FirebaseMessagingLike | null) | null,
): void {
  messagingFactoryOverride = factory;
}

function getSerpentisNotificationModule():
  | {
      ensureNotificationChannels(): Promise<boolean>;
      getPushCapabilities(): Promise<NativePushCapabilities>;
    }
  | undefined {
  return NativeModules?.SerpentisNotification;
}

function resolveOptionalFirebaseMessaging(): FirebaseMessagingLike | null {
  if (messagingFactoryOverride) {
    return messagingFactoryOverride();
  }
  return null;
}

export async function initializeAndroidPushChannels(): Promise<boolean> {
  const nativeMod = getSerpentisNotificationModule();
  if (!nativeMod || typeof nativeMod.ensureNotificationChannels !== 'function') {
    return false;
  }
  try {
    return await nativeMod.ensureNotificationChannels();
  } catch {
    return false;
  }
}

export async function getNativePushCapabilities(): Promise<NativePushCapabilities> {
  const nativeMod = getSerpentisNotificationModule();
  if (!nativeMod || typeof nativeMod.getPushCapabilities !== 'function') {
    return {
      hasGoogleServicesConfig: false,
      channelsInitialized: false,
    };
  }
  try {
    return await nativeMod.getPushCapabilities();
  } catch {
    return {
      hasGoogleServicesConfig: false,
      channelsInitialized: false,
    };
  }
}

export async function getStoredPushToken(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(PUSH_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

/**
 * Registers the current device's real FCM token with POST /api/notifications/devices
 * ONLY when Android notification permission is granted and Firebase native config
 * + messaging runtime are genuinely available. Never invents fake push tokens.
 */
export async function syncDevicePushRegistration(options?: {
  promptPermission?: boolean;
  appVersion?: string;
}): Promise<PushSyncOutcome> {
  const channelsInitialized = await initializeAndroidPushChannels();
  const capabilities = await getNativePushCapabilities();

  const permission = options?.promptPermission
    ? await ensureNotificationPermissionOnce()
    : await getNotificationPermissionStatus();

  if (permission === 'denied') {
    return {
      status: 'permission_denied',
      channelsInitialized,
      hasGoogleServicesConfig: capabilities.hasGoogleServicesConfig,
      reason: 'Notification permission is denied in Android settings.',
    };
  }

  const messaging = resolveOptionalFirebaseMessaging();
  if (!messaging || (!capabilities.hasGoogleServicesConfig && !messagingFactoryOverride)) {
    return {
      status: 'unavailable',
      channelsInitialized,
      hasGoogleServicesConfig: capabilities.hasGoogleServicesConfig,
      reason:
        'Remote push notifications are unavailable until Firebase credentials (google-services.json) and FCM messaging SDK are configured in this build.',
    };
  }

  try {
    const fcmToken = (await messaging.getToken())?.trim();
    if (!fcmToken || fcmToken.length < 20) {
      return {
        status: 'unavailable',
        channelsInitialized,
        hasGoogleServicesConfig: capabilities.hasGoogleServicesConfig,
        reason: 'Device did not return a valid FCM registration token.',
      };
    }

    const platform = Platform.OS === 'ios' ? 'ios' : 'android';
    await registerDeviceTokenRequest({
      token: fcmToken,
      platform,
      appVersion: options?.appVersion,
    });
    await AsyncStorage.setItem(PUSH_TOKEN_STORAGE_KEY, fcmToken).catch(() => undefined);

    return {
      status: 'registered',
      channelsInitialized,
      hasGoogleServicesConfig: capabilities.hasGoogleServicesConfig,
      tokenSuffix: fcmToken.slice(-6),
    };
  } catch (err) {
    return {
      status: 'failed',
      channelsInitialized,
      hasGoogleServicesConfig: capabilities.hasGoogleServicesConfig,
      reason:
        err instanceof Error
          ? err.message
          : 'Unable to register device token for push notifications.',
    };
  }
}

export async function unregisterDevicePushRegistration(): Promise<void> {
  const storedToken = await getStoredPushToken();
  if (!storedToken) return;

  try {
    await unregisterDeviceTokenRequest(storedToken);
  } catch {
    // Best-effort cleanup during logout
  } finally {
    await AsyncStorage.removeItem(PUSH_TOKEN_STORAGE_KEY).catch(() => undefined);
  }
}
