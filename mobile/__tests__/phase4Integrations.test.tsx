import React from 'react';
import { NativeModules, PermissionsAndroid, Platform } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ThemeProvider } from '../src/context/ThemeContext';
import NotificationsScreen from '../src/screens/NotificationsScreen';
import {
  syncDevicePushRegistration,
  unregisterDevicePushRegistration,
  setFirebaseMessagingFactoryForTests,
} from '../src/services/pushNotificationService';
import * as notificationApi from '../src/api/notifications';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
  removeItem: jest.fn(async () => undefined),
}));

jest.mock('react-native-keychain', () => ({
  setGenericPassword: jest.fn(async () => true),
  getGenericPassword: jest.fn(async () => false),
  resetGenericPassword: jest.fn(async () => true),
}));

const mockUseNotifications = jest.fn();
jest.mock('../src/hooks/useNotifications', () => ({
  useNotifications: () => mockUseNotifications(),
}));

jest.mock('../src/api/notifications', () => ({
  getNotificationsRequest: jest.fn(),
  markNotificationReadRequest: jest.fn(),
  markAllNotificationsReadRequest: jest.fn(),
  deleteNotificationRequest: jest.fn(),
  registerDeviceTokenRequest: jest.fn(async () => ({
    success: true,
    data: { registered: true, pushConfigured: true },
  })),
  unregisterDeviceTokenRequest: jest.fn(async () => ({ success: true })),
  getDevicePushStatusRequest: jest.fn(),
}));

const flattenText = (node: any): string => {
  if (node == null) return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(flattenText).join('');
  if (typeof node === 'object') {
    if (node.type === 'Text') return flattenText(node.children);
    return Array.isArray(node.children)
      ? node.children.map(flattenText).filter(Boolean).join(' ')
      : flattenText(node.children);
  }
  return '';
};

describe('Phase 4 — Mobile Push Notification Readiness & Token Lifecycle', () => {
  const originalSerpentisNotification = NativeModules.SerpentisNotification;
  const originalPlatformOs = Platform.OS;
  const originalPlatformVersion = Platform.Version;

  beforeEach(() => {
    jest.clearAllMocks();
    setFirebaseMessagingFactoryForTests(null);
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    Object.defineProperty(Platform, 'Version', { value: 34, configurable: true });
    jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(true);
    jest.spyOn(PermissionsAndroid, 'request').mockResolvedValue('granted');
  });

  afterEach(() => {
    setFirebaseMessagingFactoryForTests(null);
    NativeModules.SerpentisNotification = originalSerpentisNotification;
    Object.defineProperty(Platform, 'OS', { value: originalPlatformOs, configurable: true });
    Object.defineProperty(Platform, 'Version', {
      value: originalPlatformVersion,
      configurable: true,
    });
    jest.restoreAllMocks();
  });

  it('reports unavailable and never fabricates fake FCM tokens when google-services config is absent', async () => {
    const ensureChannels = jest.fn(async () => true);
    NativeModules.SerpentisNotification = {
      ensureNotificationChannels: ensureChannels,
      getPushCapabilities: jest.fn(async () => ({
        hasGoogleServicesConfig: false,
        channelsInitialized: true,
        sdkInt: 34,
      })),
    };

    const outcome = await syncDevicePushRegistration({ promptPermission: false });
    expect(outcome.status).toBe('unavailable');
    expect(outcome.channelsInitialized).toBe(true);
    expect(outcome.hasGoogleServicesConfig).toBe(false);
    expect(notificationApi.registerDeviceTokenRequest).not.toHaveBeenCalled();
  });

  it('stops gracefully when Android 13+ notification permission is denied', async () => {
    jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(false);
    NativeModules.SerpentisNotification = {
      ensureNotificationChannels: jest.fn(async () => true),
      getPushCapabilities: jest.fn(async () => ({
        hasGoogleServicesConfig: true,
        channelsInitialized: true,
      })),
    };

    const outcome = await syncDevicePushRegistration({ promptPermission: false });
    expect(outcome.status).toBe('permission_denied');
    expect(notificationApi.registerDeviceTokenRequest).not.toHaveBeenCalled();
  });

  it('registers real FCM token with backend and unregisters cleanly on logout', async () => {
    const fcmToken = 'fcm-real-token-abcdef1234567890-token';
    NativeModules.SerpentisNotification = {
      ensureNotificationChannels: jest.fn(async () => true),
      getPushCapabilities: jest.fn(async () => ({
        hasGoogleServicesConfig: true,
        channelsInitialized: true,
      })),
    };
    setFirebaseMessagingFactoryForTests(() => ({
      getToken: async () => fcmToken,
    }));

    const outcome = await syncDevicePushRegistration({ promptPermission: false });
    expect(outcome.status).toBe('registered');
    expect(outcome.tokenSuffix).toBe('-token');
    expect(notificationApi.registerDeviceTokenRequest).toHaveBeenCalledWith({
      token: fcmToken,
      platform: 'android',
      appVersion: undefined,
    });
    expect(AsyncStorage.setItem).toHaveBeenCalledWith('@serpentis/push_token_v1', fcmToken);

    (AsyncStorage.getItem as jest.Mock).mockResolvedValueOnce(fcmToken);
    await unregisterDevicePushRegistration();
    expect(notificationApi.unregisterDeviceTokenRequest).toHaveBeenCalledWith(fcmToken);
    expect(AsyncStorage.removeItem).toHaveBeenCalledWith('@serpentis/push_token_v1');
  });

  it('displays honest in-app vs remote push status banner in NotificationsScreen', async () => {
    mockUseNotifications.mockReturnValue({
      status: 'empty',
      notifications: [],
      errorMessage: null,
      actionError: null,
      deletingId: null,
      refetch: jest.fn(),
      markAsRead: jest.fn(),
      markAllAsRead: jest.fn(),
      deleteNotification: jest.fn(),
    });
    NativeModules.SerpentisNotification = {
      ensureNotificationChannels: jest.fn(async () => true),
      getPushCapabilities: jest.fn(async () => ({
        hasGoogleServicesConfig: false,
        channelsInitialized: true,
      })),
    };

    let tree: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(
        <ThemeProvider>
          <NotificationsScreen
            navigation={{ goBack: jest.fn(), navigate: jest.fn() } as any}
          />
        </ThemeProvider>,
      );
    });

    const text = flattenText(tree!.toJSON());
    expect(text).toContain('In-App Notification Inbox Active');
    expect(text).toContain('google-services.json');
  });
});
