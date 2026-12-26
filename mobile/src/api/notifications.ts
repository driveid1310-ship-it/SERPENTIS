import axiosInstance from '../config/axios';
import type { ApiResponse } from '../types/api';
import type { Notification } from '../types/notification';

interface NotificationsData {
  notifications: Notification[];
}

interface NotificationData {
  notification: Notification;
}

export async function getNotificationsRequest(): Promise<
  ApiResponse<NotificationsData>
> {
  const response = await axiosInstance.get<ApiResponse<NotificationsData>>(
    '/notifications',
  );

  return response.data;
}

export async function markNotificationReadRequest(
  id: string,
): Promise<ApiResponse<NotificationData>> {
  const response = await axiosInstance.patch<ApiResponse<NotificationData>>(
    `/notifications/${id}/read`,
  );

  return response.data;
}

export async function markAllNotificationsReadRequest(): Promise<
  ApiResponse<undefined>
> {
  const response = await axiosInstance.patch<ApiResponse<undefined>>(
    '/notifications/read-all',
  );

  return response.data;
}

export async function deleteNotificationRequest(
  id: string,
): Promise<ApiResponse<undefined>> {
  const response = await axiosInstance.delete<ApiResponse<undefined>>(
    `/notifications/${id}`,
  );

  return response.data;
}

export interface RegisterDevicePayload {
  token: string;
  platform: 'android' | 'ios' | 'web';
  appVersion?: string;
  deviceName?: string;
}

export interface DevicePushStatusResponse {
  push: {
    provider: string;
    configured: boolean;
    projectIdConfigured: boolean;
    partialConfiguration: boolean;
  };
  activeDeviceCount: number;
  devices: Array<{
    platform: string;
    deviceName: string | null;
    lastSeenAt: string;
    tokenSuffix: string;
  }>;
}

export async function registerDeviceTokenRequest(
  payload: RegisterDevicePayload,
): Promise<ApiResponse<{ registered: boolean; pushConfigured: boolean }>> {
  const response = await axiosInstance.post<
    ApiResponse<{ registered: boolean; pushConfigured: boolean }>
  >('/notifications/devices', payload);
  return response.data;
}

export async function unregisterDeviceTokenRequest(
  token: string,
): Promise<ApiResponse<undefined>> {
  const response = await axiosInstance.post<ApiResponse<undefined>>(
    '/notifications/devices/unregister',
    { token },
  );
  return response.data;
}

export async function getDevicePushStatusRequest(): Promise<
  ApiResponse<DevicePushStatusResponse>
> {
  const response = await axiosInstance.get<
    ApiResponse<DevicePushStatusResponse>
  >('/notifications/devices/status');
  return response.data;
}
