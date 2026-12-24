import { useCallback, useEffect, useState } from 'react';
import {
  fetchNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  removeNotificationItem,
  NotificationServiceError,
} from '../services/notificationService';
import type { Notification } from '../types/notification';

export type NotificationsStatus = 'loading' | 'success' | 'empty' | 'error';

interface UseNotificationsResult {
  status: NotificationsStatus;
  notifications: Notification[];
  errorMessage: string | null;
  actionError: string | null;
  deletingId: string | null;
  refetch: () => void;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  deleteNotification: (id: string) => Promise<boolean>;
}

export function useNotifications(): UseNotificationsResult {
  const [status, setStatus] = useState<NotificationsStatus>('loading');
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [refetchIndex, setRefetchIndex] = useState(0);

  useEffect(() => {
    let isActive = true;

    setStatus('loading');
    setErrorMessage(null);

    fetchNotifications()
      .then((result) => {
        if (!isActive) {
          return;
        }
        setNotifications(result);
        setStatus(result.length === 0 ? 'empty' : 'success');
      })
      .catch((error: unknown) => {
        if (!isActive) {
          return;
        }
        setNotifications([]);
        setStatus('error');
        setErrorMessage(
          error instanceof NotificationServiceError
            ? error.message
            : 'Something went wrong while loading notifications.',
        );
      });

    return () => {
      isActive = false;
    };
  }, [refetchIndex]);

  const refetch = useCallback(() => {
    setRefetchIndex((previous) => previous + 1);
  }, []);

  const markAsRead = useCallback(async (id: string) => {
    try {
      await markNotificationAsRead(id);
      setNotifications((previous) =>
        previous.map((item) =>
          item._id === id ? { ...item, isRead: true } : item,
        ),
      );
    } catch {
      // Request failed — leave existing state untouched.
    }
  }, []);

  const markAllAsRead = useCallback(async () => {
    setActionError(null);
    try {
      await markAllNotificationsAsRead();
      setNotifications((previous) =>
        previous.map((item) => ({ ...item, isRead: true })),
      );
    } catch (error: unknown) {
      setActionError(
        error instanceof NotificationServiceError
          ? error.message
          : 'Unable to mark all notifications as read.',
      );
    }
  }, []);

  const deleteNotification = useCallback(async (id: string): Promise<boolean> => {
    setActionError(null);
    setDeletingId(id);
    try {
      await removeNotificationItem(id);
      setNotifications((previous) => {
        const next = previous.filter((item) => item._id !== id);
        if (next.length === 0) {
          setStatus('empty');
        }
        return next;
      });
      return true;
    } catch (error: unknown) {
      setActionError(
        error instanceof NotificationServiceError
          ? error.message
          : 'Unable to delete notification.',
      );
      return false;
    } finally {
      setDeletingId(null);
    }
  }, []);

  return {
    status,
    notifications,
    errorMessage,
    actionError,
    deletingId,
    refetch,
    markAsRead,
    markAllAsRead,
    deleteNotification,
  };
}

export default useNotifications;
