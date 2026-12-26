import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import Screen from '../components/Screen/Screen';
import Header from '../components/Header/Header';
import AppCard from '../components/Card/AppCard';
import AppButton from '../components/Button/AppButton';
import IconButton from '../components/Button/IconButton';
import AppIcon, { type AppIconName } from '../components/Icon/AppIcon';
import { SkeletonList } from '../components/Feedback/SkeletonLoader';
import EmptyState from '../components/Feedback/EmptyState';
import ErrorState from '../components/Feedback/ErrorState';
import { SectionHeader } from '../components/Status/StatusIndicator';
import { useTheme } from '../context/ThemeContext';
import type { ThemeTokens } from '../theme/themes';
import { useNotifications } from '../hooks/useNotifications';
import type { Notification, NotificationType } from '../types/notification';
import {
  getNotificationPermissionStatus,
  requestNotificationPermission,
  type NotificationPermissionState,
} from '../utils/notificationPermission';
import {
  syncDevicePushRegistration,
  type PushSyncOutcome,
} from '../services/pushNotificationService';

type NotificationsScreenNavigationProp = NativeStackNavigationProp<
  RootStackParamList,
  'Notifications'
>;

interface NotificationsScreenProps {
  navigation: NotificationsScreenNavigationProp;
}

interface NotificationTypeMeta {
  label: string;
  icon: AppIconName;
}

const NOTIFICATION_TYPE_META: Record<NotificationType, NotificationTypeMeta> = {
  report: { label: 'Report Update', icon: 'alert-circle' },
  badge: { label: 'Badge', icon: 'award' },
  sos: { label: 'SOS Alert', icon: 'shield-alert' },
  system: { label: 'System', icon: 'info' },
  'environmental-alert': { label: 'Climate Alert', icon: 'thermometer' },
};

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

function formatRelativeTime(createdAt: string): string {
  const createdTimestamp = new Date(createdAt).getTime();
  if (Number.isNaN(createdTimestamp)) return '';
  const elapsedMs = Date.now() - createdTimestamp;
  if (elapsedMs < MINUTE_MS) return 'Just now';
  if (elapsedMs < HOUR_MS) return `${Math.floor(elapsedMs / MINUTE_MS)}m ago`;
  if (elapsedMs < DAY_MS) return `${Math.floor(elapsedMs / HOUR_MS)}h ago`;
  return `${Math.floor(elapsedMs / DAY_MS)}d ago`;
}

export default function NotificationsScreen({
  navigation,
}: NotificationsScreenProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const {
    status,
    notifications,
    errorMessage,
    actionError,
    deletingId,
    refetch,
    markAsRead,
    markAllAsRead,
    deleteNotification,
  } = useNotifications();
  const [permissionState, setPermissionState] =
    useState<NotificationPermissionState>('not-required');
  const [pushStatus, setPushStatus] = useState<PushSyncOutcome | null>(null);

  useEffect(() => {
    getNotificationPermissionStatus()
      .then(setPermissionState)
      .catch(() => undefined);
    syncDevicePushRegistration({ promptPermission: false })
      .then(setPushStatus)
      .catch(() => undefined);
  }, []);

  const handleEnableNotificationsPress = useCallback(async () => {
    const nextState = await requestNotificationPermission();
    setPermissionState(nextState);
    if (nextState === 'granted') {
      syncDevicePushRegistration({ promptPermission: false })
        .then(setPushStatus)
        .catch(() => undefined);
    }
  }, []);

  const handleBackPress = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleNotificationPress = useCallback(
    async (notification: Notification) => {
      if (!notification.isRead) {
        await markAsRead(notification._id);
      }
      const meta = notification.metadata;
      const reportId =
        meta && typeof meta.reportId === 'string' && meta.reportId.trim()
          ? meta.reportId.trim()
          : null;

      if (notification.type === 'report') {
        if (reportId) {
          navigation.navigate('ReportDetails', { reportId });
        } else {
          navigation.navigate('ContributionHistory');
        }
      } else if (notification.type === 'badge') {
        navigation.navigate('Badges');
      } else if (notification.type === 'sos') {
        navigation.navigate('SOS');
      } else if (notification.type === 'environmental-alert') {
        navigation.navigate('EnvironmentalAlerts');
      }
    },
    [markAsRead, navigation],
  );

  const handleMarkAllAsReadPress = useCallback(async () => {
    await markAllAsRead();
  }, [markAllAsRead]);

  const unreadCount = notifications.filter((item) => !item.isRead).length;

  return (
    <Screen scrollable keyboardAvoiding={false} padded>
      <Header
        title="Notifications"
        subtitle={
          unreadCount > 0
            ? `${unreadCount} unread notification${unreadCount === 1 ? '' : 's'}`
            : 'All caught up'
        }
        onBackPress={handleBackPress}
      />

      {permissionState === 'denied' ? (
        <AppCard elevation="sm" style={styles.permissionCard}>
          <Text style={styles.permissionTitle}>Notification Permission Needed</Text>
          <Text style={styles.permissionMessage}>
            Enable Android notification permission to receive critical system and environmental alert notifications.
          </Text>
          <AppButton
            label="Allow Notifications"
            onPress={handleEnableNotificationsPress}
            variant="secondary"
            size="md"
            fullWidth={false}
            leftIcon={<AppIcon name="bell" size="xs" color={theme.colors.primary} />}
          />
        </AppCard>
      ) : null}

      {permissionState !== 'denied' && pushStatus ? (
        <AppCard elevation="sm" style={styles.pushStatusCard}>
          <Text style={styles.pushStatusTitle}>
            {pushStatus.status === 'registered'
              ? `Remote Push Active (...${pushStatus.tokenSuffix ?? ''})`
              : 'In-App Notification Inbox Active'}
          </Text>
          <Text style={styles.pushStatusMessage}>
            {pushStatus.status === 'registered'
              ? 'Emergency SOS and severe environmental alerts deliver via FCM.'
              : pushStatus.reason ??
                'Background push delivery awaits Firebase google-services configuration.'}
          </Text>
        </AppCard>
      ) : null}

      {status === 'success' ? (
        <SectionHeader
          title="Recent Activity"
          actionLabel={unreadCount > 0 ? 'Mark all read' : undefined}
          onActionPress={unreadCount > 0 ? handleMarkAllAsReadPress : undefined}
          style={styles.sectionHeader}
        />
      ) : null}

      {status === 'loading' ? (
        <View style={styles.section}>
          <SkeletonList count={4} />
        </View>
      ) : null}

      {status === 'error' ? (
        <View style={styles.section}>
          <ErrorState
            title="Couldn't load notifications"
            message={errorMessage ?? 'Please try again.'}
            onRetry={refetch}
          />
        </View>
      ) : null}

      {status === 'empty' ? (
        <View style={styles.section}>
          <EmptyState
            icon="bell"
            title="No notifications yet"
            description="Report updates, badge milestones, and environmental advisories will appear here."
          />
        </View>
      ) : null}

      {status === 'success' && actionError ? (
        <Text style={styles.actionErrorText}>{actionError}</Text>
      ) : null}

      {permissionState !== 'denied' && pushStatus ? (
        <AppCard elevation="sm" style={styles.pushStatusCard}>
          <Text style={styles.pushStatusTitle}>
            {pushStatus.status === 'registered'
              ? `Remote Push Active (...${pushStatus.tokenSuffix ?? ''})`
              : 'In-App Notification Inbox Active'}
          </Text>
          <Text style={styles.pushStatusMessage}>
            {pushStatus.status === 'registered'
              ? 'Emergency SOS and severe environmental alerts deliver via FCM.'
              : pushStatus.reason ??
                'Background push delivery awaits Firebase google-services configuration.'}
          </Text>
        </AppCard>
      ) : null}

      {status === 'success' ? (
        <View style={styles.listWrap}>
          {notifications.map((notification) => {
            const meta = NOTIFICATION_TYPE_META[notification.type];
            const isDanger = notification.type === 'sos';
            const isWarning = notification.type === 'environmental-alert';
            const iconColor = isDanger
              ? theme.colors.error
              : isWarning
                ? theme.colors.warning
                : theme.colors.primary;
            const iconBg = isDanger
              ? theme.colors.errorSoft
              : isWarning
                ? theme.colors.warningSoft
                : theme.colors.primarySoft;

            return (
              <AppCard
                key={notification._id}
                elevation="sm"
                onPress={async () => {
                  await handleNotificationPress(notification);
                }}
                style={[
                  styles.notificationCard,
                  !notification.isRead && styles.notificationCardUnread,
                ]}
              >
                <View style={styles.notificationRow}>
                  <View style={[styles.iconBadge, { backgroundColor: iconBg }]}>
                    <AppIcon name={meta.icon} size="sm" color={iconColor} />
                  </View>

                  <View style={styles.notificationContent}>
                    <View style={styles.notificationTitleRow}>
                      <Text style={styles.notificationTitle} numberOfLines={1}>
                        {notification.title}
                      </Text>
                      {!notification.isRead ? <View style={styles.unreadDot} /> : null}
                      <IconButton
                        icon="trash-2"
                        size="sm"
                        variant="ghost"
                        accessibilityLabel={`Delete notification: ${notification.title}`}
                        disabled={deletingId === notification._id}
                        onPress={() => {
                          deleteNotification(notification._id);
                        }}
                      />
                    </View>
                    <Text style={styles.notificationMessage} numberOfLines={2}>
                      {notification.message}
                    </Text>
                    <Text style={styles.notificationTime}>
                      {meta.label} • {formatRelativeTime(notification.createdAt)}
                    </Text>
                  </View>
                </View>
              </AppCard>
            );
          })}
        </View>
      ) : null}
    </Screen>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    permissionCard: {
      marginTop: theme.spacing.md,
      borderColor: theme.colors.warning + '55',
      backgroundColor: theme.colors.warningSoft,
    },
    permissionTitle: {
      fontSize: theme.typography.fontSizes.sm,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
      marginBottom: 4,
    },
    permissionMessage: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
      marginBottom: theme.spacing.md,
      lineHeight: 18,
    },
    pushStatusCard: {
      marginTop: theme.spacing.md,
      padding: theme.spacing.md,
    },
    pushStatusTitle: {
      fontSize: theme.typography.fontSizes.xs,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
      marginBottom: 2,
    },
    pushStatusMessage: {
      fontSize: 11,
      color: theme.colors.textSecondary,
      lineHeight: 16,
    },
    sectionHeader: {
      marginTop: theme.spacing.lg,
    },
    section: {
      marginTop: theme.spacing.md,
    },
    listWrap: {
      gap: theme.spacing.sm,
      marginBottom: theme.spacing.xl,
    },
    notificationCard: {
      padding: theme.spacing.md,
    },
    notificationCardUnread: {
      borderColor: theme.colors.primary + '88',
      backgroundColor: theme.colors.surfaceElevated,
    },
    notificationRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: theme.spacing.sm,
    },
    iconBadge: {
      width: 40,
      height: 40,
      borderRadius: theme.radius.md,
      alignItems: 'center',
      justifyContent: 'center',
    },
    notificationContent: {
      flex: 1,
    },
    notificationTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: 2,
      gap: theme.spacing.sm,
    },
    notificationTitle: {
      flex: 1,
      fontSize: theme.typography.fontSizes.sm,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
    },
    unreadDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: theme.colors.primary,
    },
    notificationMessage: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
      lineHeight: 18,
      marginBottom: 4,
    },
    notificationTime: {
      fontSize: 11,
      color: theme.colors.textTertiary,
    },
    actionErrorText: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.error,
      marginBottom: theme.spacing.sm,
    },
  });
