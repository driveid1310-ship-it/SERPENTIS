import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import Screen from '../components/Screen/Screen';
import AppCard from '../components/Card/AppCard';
import IconButton from '../components/Button/IconButton';
import ChoiceChip from '../components/Button/ChoiceChip';
import AppIcon, { type AppIconName } from '../components/Icon/AppIcon';
import { SectionHeader, StatusBadge, type StatusTone } from '../components/Status/StatusIndicator';
import WeatherAttributionLink from '../components/Status/WeatherAttributionLink';
import { SkeletonCard } from '../components/Feedback/SkeletonLoader';
import EmptyState from '../components/Feedback/EmptyState';
import { useAuth } from '../hooks/useAuth';
import { useTrendingReports } from '../hooks/useTrendingReports';
import { useRecentReports } from '../hooks/useRecentReports';
import { useNotifications } from '../hooks/useNotifications';
import type { ReportStatus } from '../types/report';
import { useTheme } from '../context/ThemeContext';
import type { ThemeTokens } from '../theme/themes';
import { useCity } from '../context/CityContext';
import { getApiErrorMessage } from '../config/axios';
import { getUnifiedOverviewRequest } from '../api/environment';
import type { UnifiedOverviewData } from '../types/environment';
import { normalizeTrustScore } from '../types/user';
import { ensureNotificationPermissionOnce } from '../utils/notificationPermission';
import { formatWindSpeed } from '../utils/environmentalUnits';

type HomeScreenProps = NativeStackScreenProps<RootStackParamList, 'Home'>;

interface QuickActionItem {
  title: string;
  subtitle: string;
  icon: AppIconName;
  route: keyof RootStackParamList;
  tone?: 'primary' | 'info' | 'warning' | 'danger' | 'success';
}

const QUICK_ACTIONS: QuickActionItem[] = [
  { title: 'Weather', subtitle: 'Forecast & heat index', icon: 'sun', route: 'Weather', tone: 'info' },
  { title: 'Air Quality', subtitle: 'CPCB AQI & pollutants', icon: 'wind', route: 'AirQuality', tone: 'primary' },
  { title: 'Alerts', subtitle: 'Climate risk warnings', icon: 'alert-triangle', route: 'EnvironmentalAlerts', tone: 'warning' },
  { title: 'Monitoring', subtitle: 'Noise, water & waste', icon: 'activity', route: 'EnvironmentalMonitoring', tone: 'success' },
  { title: 'Analytics', subtitle: 'Trends & resolution', icon: 'trending-up', route: 'EnvironmentalAnalytics', tone: 'info' },
  { title: 'AI Assistant', subtitle: 'Ask about your city', icon: 'bot', route: 'CityAssistant', tone: 'primary' },
  { title: 'Smart Hub', subtitle: 'Scores, solar & carbon', icon: 'sparkles', route: 'CityIntelligence', tone: 'primary' },
  { title: 'Dashboard', subtitle: 'City statistics', icon: 'bar-chart', route: 'Dashboard', tone: 'info' },
  { title: 'Places', subtitle: 'Public services nearby', icon: 'building', route: 'Places', tone: 'primary' },
  { title: 'Emergency SOS', subtitle: 'Immediate assistance', icon: 'shield-alert', route: 'SOS', tone: 'danger' },
];

const REPORT_STATUS_LABELS: Record<ReportStatus, string> = {
  pending: 'Pending',
  'in-progress': 'In Progress',
  resolved: 'Resolved',
  rejected: 'Rejected',
};

const REPORT_STATUS_TONE: Record<ReportStatus, StatusTone> = {
  pending: 'warning',
  'in-progress': 'info',
  resolved: 'success',
  rejected: 'danger',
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

export default function HomeScreen({ navigation }: HomeScreenProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { selectedCity, temperatureUnit, windSpeedUnit } = useCity();
  const [climateOverview, setClimateOverview] = useState<UnifiedOverviewData | null>(null);
  const [climateError, setClimateError] = useState<string | null>(null);
  const { user, refreshUser } = useAuth();
  const {
    status: trendingStatus,
    reports: trendingReports,
    toggleUpvote,
    refetch: refetchTrending,
  } = useTrendingReports();
  const {
    status: recentStatus,
    reports: recentReports,
    refetch: refetchRecent,
  } = useRecentReports();
  const { notifications, refetch: refetchNotifications } = useNotifications();

  useEffect(() => {
    ensureNotificationPermissionOnce().catch(() => undefined);
  }, []);

  const unreadNotificationCount = notifications.filter(
    (notification) => !notification.isRead,
  ).length;

  const loadClimateOverview = useCallback(() => {
    setClimateError(null);
    getUnifiedOverviewRequest({ slug: selectedCity.slug, unit: temperatureUnit })
      .then((res) => {
        if (res.success && 'data' in res) {
          setClimateOverview(res.data);
        } else {
          setClimateError('Live climate data is unavailable right now.');
        }
      })
      .catch((err) => {
        setClimateError(
          getApiErrorMessage(err, 'Live climate data could not be loaded.'),
        );
      });
  }, [selectedCity.slug, temperatureUnit]);

  useFocusEffect(
    useCallback(() => {
      refetchTrending();
      refetchRecent();
      refetchNotifications();
      refreshUser().catch(() => {});
      loadClimateOverview();
    }, [
      refetchTrending,
      refetchRecent,
      refetchNotifications,
      refreshUser,
      loadClimateOverview,
    ]),
  );

  const firstName = user?.fullName?.split(' ')[0] || 'Citizen';
  const trustScore = normalizeTrustScore(user?.trustScore);
  const alertCount = climateOverview?.alerts.length ?? 0;

  const getActionToneColors = (tone: QuickActionItem['tone']) => {
    switch (tone) {
      case 'danger':
        return { fg: theme.colors.error, bg: theme.colors.errorSoft };
      case 'warning':
        return { fg: theme.colors.warning, bg: theme.colors.warningSoft };
      case 'success':
        return { fg: theme.colors.success, bg: theme.colors.successSoft };
      case 'info':
        return { fg: theme.colors.info, bg: theme.colors.infoSoft };
      default:
        return { fg: theme.colors.primary, bg: theme.colors.primarySoft };
    }
  };

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Top Bar */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <View style={styles.brandLockup}>
              <Image
                source={require('../assets/images/serpentis-logo-transparent.png')}
                style={styles.headerLogo}
                resizeMode="contain"
              />
              <Text style={styles.eyebrow}>SERPENTIS</Text>
            </View>
            <Text style={styles.greeting} numberOfLines={1}>
              Hello, {firstName}
            </Text>
            <Text style={styles.subtitle}>
              Civic & climate intelligence for your city
            </Text>
          </View>

          <View style={styles.headerActions}>
            <IconButton
              icon="bell"
              onPress={() => navigation.navigate('Notifications')}
              accessibilityLabel="Notifications"
              badgeCount={unreadNotificationCount}
              variant="surface"
              size="md"
            />
          </View>
        </View>

        {/* City Climate & Intelligence Overview */}
        <AppCard elevation="md" style={styles.climateCard}>
          <View style={styles.climateTopRow}>
            <ChoiceChip
              label={`${selectedCity.name}, ${selectedCity.state}`}
              onPress={() => navigation.navigate('CitySelector')}
              leftIcon="map-pin"
              rightIcon="chevron-down"
              size="sm"
              accessibilityLabel={`Select city: ${selectedCity.name}, ${selectedCity.state}`}
              style={styles.citySelectorChip}
            />

            <Pressable
              onPress={() => navigation.navigate('EnvironmentalAlerts')}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="View environmental alerts"
              style={({ pressed }) => pressed && styles.pressed}
            >
              <StatusBadge
                label={
                  climateOverview
                    ? `${alertCount} Alert${alertCount === 1 ? '' : 's'}`
                    : 'Alerts'
                }
                tone={alertCount > 0 ? 'warning' : 'success'}
                icon={alertCount > 0 ? 'alert-triangle' : 'shield-check'}
              />
            </Pressable>
          </View>

          <View style={styles.climateStatsRow}>
            <Pressable
              style={({ pressed }) => [
                styles.climateStatBox,
                pressed && styles.pressed,
              ]}
              onPress={() => navigation.navigate('Weather')}
            >
              <View style={styles.climateStatIconRow}>
                <AppIcon name="sun" size="xs" color={theme.colors.info} />
                <Text style={styles.climateStatLabel}>WEATHER</Text>
              </View>
              <Text style={styles.climateStatValue}>
                {climateOverview &&
                climateOverview.weather?.display?.temperature !== null &&
                climateOverview.weather?.display?.temperature !== undefined
                  ? `${climateOverview.weather.display.temperature}°${temperatureUnit}`
                  : '—'}
              </Text>
              <Text style={styles.climateStatSub} numberOfLines={1}>
                {climateOverview?.weather?.current?.condition
                  ? climateOverview.weather.current.windSpeedKmh !== undefined &&
                    climateOverview.weather.current.windSpeedKmh !== null
                    ? `${climateOverview.weather.current.condition} • ${formatWindSpeed(climateOverview.weather.current.windSpeedKmh, windSpeedUnit)}`
                    : climateOverview.weather.current.condition
                  : 'Tap to view'}
              </Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [
                styles.climateStatBox,
                pressed && styles.pressed,
              ]}
              onPress={() => navigation.navigate('AirQuality')}
            >
              <View style={styles.climateStatIconRow}>
                <AppIcon name="wind" size="xs" color={theme.colors.primary} />
                <Text style={styles.climateStatLabel}>CPCB AQI</Text>
              </View>
              <Text
                style={[
                  styles.climateStatValue,
                  climateOverview?.airQuality.aqiColorHex
                    ? { color: climateOverview.airQuality.aqiColorHex }
                    : null,
                ]}
              >
                {climateOverview?.airQuality.overallAqi ?? '—'}
              </Text>
              <Text style={styles.climateStatSub} numberOfLines={1}>
                {climateOverview?.airQuality.aqiCategory ?? 'Tap to view'}
              </Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [
                styles.climateStatBox,
                pressed && styles.pressed,
              ]}
              onPress={() => navigation.navigate('CityIntelligence')}
            >
              <View style={styles.climateStatIconRow}>
                <AppIcon name="activity" size="xs" color={theme.colors.success} />
                <Text style={styles.climateStatLabel}>ENV SCORE</Text>
              </View>
              <Text style={styles.climateStatValue}>
                {climateOverview?.scores.environmentalHealth.score ?? '—'}
              </Text>
              <Text style={styles.climateStatSub} numberOfLines={1}>
                {climateOverview?.scores.environmentalHealth.band ?? 'Smart Hub'}
              </Text>
            </Pressable>
          </View>
          {climateOverview?.weather ? (
            <WeatherAttributionLink
              provider={climateOverview.weather.provider}
              attribution={climateOverview.weather.attribution}
              containerStyle={styles.climateAttribution}
            />
          ) : climateError ? (
            <Pressable
              onPress={loadClimateOverview}
              style={styles.climateErrorRow}
              accessibilityRole="button"
              accessibilityLabel="Retry loading climate data"
            >
              <AppIcon name="alert-circle" size="xs" color={theme.colors.warning} />
              <Text style={styles.climateErrorText}>{climateError} Tap to retry.</Text>
            </Pressable>
          ) : null}
        </AppCard>

        {/* Community Trust Score */}
        <AppCard elevation="sm" style={styles.trustCard}>
          <View style={styles.trustTopRow}>
            <View style={styles.trustTitleGroup}>
              <StatusBadge label="COMMUNITY TRUST" tone="primary" icon="shield-check" />
              <Text style={styles.trustTitle}>Your Civic Reputation</Text>
            </View>

            <View style={styles.scoreBadge}>
              <Text style={styles.scoreValue}>{trustScore}</Text>
              <Text style={styles.scoreLabel}>/100</Text>
            </View>
          </View>

          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${trustScore}%` }]} />
          </View>

          <View style={styles.trustFooterRow}>
            <Text style={styles.trustDescription}>
              Verified reports and community participation strengthen neighborhood resilience.
            </Text>
            <Pressable
              onPress={() => navigation.navigate('Leaderboard')}
              style={({ pressed }) => [
                styles.leaderboardLink,
                pressed && styles.pressed,
              ]}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="View civic leaderboard"
            >
              <Text style={styles.leaderboardLinkText}>Leaderboard</Text>
              <AppIcon name="arrow-right" size="xs" color={theme.colors.primary} />
            </Pressable>
          </View>
        </AppCard>

        {/* Quick Actions */}
        <SectionHeader
          title="City Services & Tools"
          subtitle="Explore live telemetry, civic reporting & insights"
          style={styles.sectionSpacing}
        />

        <View style={styles.actionsGrid}>
          {QUICK_ACTIONS.map((action) => {
            const toneColors = getActionToneColors(action.tone);
            return (
              <AppCard
                key={action.title}
                onPress={() => navigation.navigate(action.route as never)}
                elevation="sm"
                style={styles.actionCard}
              >
                <View style={[styles.actionIcon, { backgroundColor: toneColors.bg }]}>
                  <AppIcon name={action.icon} size="md" color={toneColors.fg} />
                </View>
                <Text style={styles.actionTitle} numberOfLines={1}>
                  {action.title}
                </Text>
                <Text style={styles.actionSubtitle} numberOfLines={2}>
                  {action.subtitle}
                </Text>
              </AppCard>
            );
          })}
        </View>

        {/* Recent Reports */}
        <SectionHeader
          title="Recent Reports"
          subtitle="Latest reports from citizens"
          actionLabel="View Stats"
          onActionPress={() => navigation.navigate('Dashboard')}
          style={styles.sectionSpacing}
        />

        {recentStatus === 'loading' ? <SkeletonCard /> : null}

        {recentStatus === 'empty' ? (
          <EmptyState
            icon="file-text"
            title="No recent reports"
            description="When citizens submit local issues, they will appear here."
          />
        ) : null}

        {recentStatus === 'success'
          ? recentReports.map((report) => (
              <AppCard
                key={report._id}
                onPress={() =>
                  navigation.navigate('ReportDetails', { reportId: report._id })
                }
                elevation="sm"
                style={styles.issueCard}
              >
                <View style={styles.issueRow}>
                  <View style={styles.issueIcon}>
                    <AppIcon name="alert-circle" size="md" color={theme.colors.primary} />
                  </View>
                  <View style={styles.issueContent}>
                    <Text style={styles.issueTitle} numberOfLines={1}>
                      {report.title}
                    </Text>
                    <Text style={styles.issueLocation}>
                      {formatRelativeTime(report.createdAt)}
                    </Text>
                  </View>
                  <StatusBadge
                    label={REPORT_STATUS_LABELS[report.status]}
                    tone={REPORT_STATUS_TONE[report.status]}
                  />
                </View>
              </AppCard>
            ))
          : null}

        {/* Trending Issues */}
        <SectionHeader
          title="Trending Issues"
          subtitle="Most supported community priorities"
          style={styles.sectionSpacing}
        />

        {trendingStatus === 'loading' ? <SkeletonCard /> : null}

        {trendingStatus === 'empty' ? (
          <EmptyState
            icon="trending-up"
            title="No trending issues"
            description="Support reports in your neighborhood to elevate urgent fixes."
          />
        ) : null}

        {trendingStatus === 'success'
          ? trendingReports.map((report, index) => {
              const hasUpvoted = Boolean(
                user && report.upvotes.includes(user.id),
              );
              return (
                <AppCard
                  key={report._id}
                  onPress={() =>
                    navigation.navigate('ReportDetails', {
                      reportId: report._id,
                    })
                  }
                  elevation="sm"
                  style={styles.trendingCard}
                >
                  <View style={styles.trendingRow}>
                    <View style={styles.trendingNumber}>
                      <Text style={styles.trendingNumberText}>
                        {index + 1}
                      </Text>
                    </View>
                    <View style={styles.trendingContent}>
                      <Text style={styles.trendingTitle} numberOfLines={2}>
                        {report.title}
                      </Text>
                      <Text style={styles.trendingMeta}>
                        {report.category.replace('-', ' ')}
                      </Text>
                    </View>
                    <Pressable
                      hitSlop={6}
                      accessibilityRole="button"
                      accessibilityLabel={`Support report, ${report.upvotes.length} upvotes`}
                      accessibilityState={{ selected: hasUpvoted, disabled: !user }}
                      style={({ pressed }) => [
                        styles.upvoteButton,
                        hasUpvoted && styles.upvoteButtonActive,
                        pressed && styles.pressed,
                      ]}
                      disabled={!user}
                      onPress={async (e) => {
                        e.stopPropagation();
                        if (!user) {
                          return;
                        }
                        await toggleUpvote(report, user.id);
                      }}
                    >
                      <AppIcon
                        name="arrow-up"
                        size="xs"
                        color={hasUpvoted ? theme.colors.primary : theme.colors.textSecondary}
                      />
                      <Text
                        style={[
                          styles.trendingReports,
                          hasUpvoted && styles.trendingReportsActive,
                        ]}
                      >
                        {report.upvotes.length}
                      </Text>
                    </Pressable>
                  </View>
                </AppCard>
              );
            })
          : null}

        {/* Heritage Discovery */}
        <AppCard
          variant="tinted"
          onPress={() => navigation.navigate('Heritage')}
          style={styles.heritageCard}
        >
          <View style={styles.heritageTop}>
            <View style={styles.heritageIconWrap}>
              <AppIcon name="landmark" size="md" color={theme.colors.primary} />
            </View>
            <StatusBadge label="HERITAGE" tone="primary" />
          </View>
          <Text style={styles.heritageTitle}>
            Discover Your City&apos;s Heritage
          </Text>
          <Text style={styles.heritageDescription}>
            Explore historical landmarks, local stories, and cultural sites curated by your community.
          </Text>
          <View style={styles.heritageButton}>
            <Text style={styles.heritageButtonText}>Explore Heritage</Text>
            <AppIcon name="arrow-right" size="sm" color={theme.colors.primary} />
          </View>
        </AppCard>

        <Text style={styles.footerText}>
          SERPENTIS • Smart City & Climate Intelligence
        </Text>
      </ScrollView>
    </Screen>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    scrollContent: {
      paddingHorizontal: theme.spacing.md,
      paddingTop: theme.spacing.md,
      paddingBottom: theme.spacing.xxl,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: theme.spacing.lg,
    },
    headerLeft: {
      flex: 1,
      paddingRight: theme.spacing.md,
    },
    brandLockup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginBottom: 4,
    },
    headerLogo: {
      width: 16,
      height: 16,
      tintColor: theme.colors.primary,
    },
    eyebrow: {
      fontSize: 11,
      fontWeight: theme.typography.fontWeights.bold,
      letterSpacing: 1.8,
      color: theme.colors.primary,
    },
    greeting: {
      fontSize: theme.typography.h2,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
      letterSpacing: -0.3,
    },
    subtitle: {
      marginTop: 2,
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
    },
    headerActions: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    pressed: {
      opacity: 0.75,
    },
    climateCard: {
      marginBottom: theme.spacing.md,
      padding: theme.spacing.md,
    },
    climateTopRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: theme.spacing.md,
      gap: theme.spacing.sm,
    },
    citySelectorChip: {
      flexShrink: 1,
      backgroundColor: theme.colors.surfaceMuted,
      borderColor: theme.colors.border,
    },
    climateStatsRow: {
      flexDirection: 'row',
      gap: theme.spacing.sm,
    },
    climateStatBox: {
      flex: 1,
      backgroundColor: theme.colors.surfaceMuted,
      borderRadius: theme.radius.md,
      padding: theme.spacing.sm,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    climateStatIconRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      marginBottom: 4,
    },
    climateStatLabel: {
      fontSize: 10,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.textTertiary,
      letterSpacing: 0.4,
    },
    climateStatValue: {
      fontSize: 20,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
    },
    climateStatSub: {
      fontSize: 11,
      color: theme.colors.textSecondary,
      marginTop: 2,
    },
    climateAttribution: {
      justifyContent: 'flex-start',
      marginTop: theme.spacing.sm,
    },
    climateErrorRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginTop: theme.spacing.sm,
    },
    climateErrorText: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.warning,
      flex: 1,
    },
    trustCard: {
      marginBottom: theme.spacing.md,
      padding: theme.spacing.md,
    },
    trustTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: theme.spacing.md,
    },
    trustTitleGroup: {
      flex: 1,
      gap: 6,
    },
    trustTitle: {
      fontSize: theme.typography.fontSizes.md,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
    },
    scoreBadge: {
      flexDirection: 'row',
      alignItems: 'baseline',
      backgroundColor: theme.colors.primarySoft,
      borderWidth: 1,
      borderColor: theme.colors.primary + '40',
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: theme.radius.lg,
    },
    scoreValue: {
      fontSize: 22,
      fontWeight: theme.typography.fontWeights.heavy,
      color: theme.colors.primary,
    },
    scoreLabel: {
      fontSize: 12,
      fontWeight: theme.typography.fontWeights.semibold,
      color: theme.colors.textSecondary,
      marginLeft: 2,
    },
    progressTrack: {
      height: 7,
      borderRadius: 4,
      backgroundColor: theme.colors.surfaceMuted,
      overflow: 'hidden',
      marginTop: theme.spacing.md,
    },
    progressFill: {
      height: '100%',
      backgroundColor: theme.colors.primary,
      borderRadius: 4,
    },
    trustFooterRow: {
      marginTop: theme.spacing.md,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: theme.spacing.md,
    },
    trustDescription: {
      flex: 1,
      fontSize: theme.typography.fontSizes.xs,
      lineHeight: 18,
      color: theme.colors.textSecondary,
    },
    leaderboardLink: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 12,
      paddingVertical: 8,
      minHeight: 36,
      borderRadius: theme.radius.round,
      backgroundColor: theme.colors.primarySoft,
      borderWidth: 1,
      borderColor: theme.colors.primary + '38',
    },
    leaderboardLinkText: {
      color: theme.colors.primary,
      fontSize: theme.typography.fontSizes.xs,
      fontWeight: theme.typography.fontWeights.bold,
    },
    sectionSpacing: {
      marginTop: theme.spacing.lg,
    },
    actionsGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
    },
    actionCard: {
      width: '48.5%',
      padding: theme.spacing.md,
      marginBottom: theme.spacing.sm,
    },
    actionIcon: {
      width: 40,
      height: 40,
      borderRadius: theme.radius.md,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: theme.spacing.sm,
    },
    actionTitle: {
      fontSize: theme.typography.fontSizes.md,
      fontWeight: theme.typography.fontWeights.semibold,
      color: theme.colors.text,
    },
    actionSubtitle: {
      marginTop: 2,
      fontSize: theme.typography.fontSizes.xs,
      lineHeight: 16,
      color: theme.colors.textSecondary,
    },
    issueCard: {
      marginBottom: theme.spacing.sm,
      padding: theme.spacing.md,
    },
    issueRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
    issueIcon: {
      width: 38,
      height: 38,
      borderRadius: 19,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.primarySoft,
    },
    issueContent: {
      flex: 1,
    },
    issueTitle: {
      fontSize: theme.typography.fontSizes.sm,
      fontWeight: theme.typography.fontWeights.semibold,
      color: theme.colors.text,
    },
    issueLocation: {
      marginTop: 2,
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
    },
    trendingCard: {
      marginBottom: theme.spacing.sm,
      padding: theme.spacing.md,
    },
    trendingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
    trendingNumber: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.primarySoft,
    },
    trendingNumberText: {
      fontSize: theme.typography.fontSizes.sm,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.primary,
    },
    trendingContent: {
      flex: 1,
    },
    trendingTitle: {
      fontSize: theme.typography.fontSizes.sm,
      fontWeight: theme.typography.fontWeights.semibold,
      color: theme.colors.text,
    },
    trendingMeta: {
      fontSize: 11,
      color: theme.colors.textTertiary,
      textTransform: 'capitalize',
      marginTop: 2,
    },
    upvoteButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      minHeight: 38,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: theme.radius.round,
      backgroundColor: theme.colors.surfaceMuted,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    upvoteButtonActive: {
      backgroundColor: theme.colors.primarySoft,
      borderColor: theme.colors.primary + '55',
    },
    trendingReports: {
      fontSize: theme.typography.fontSizes.xs,
      fontWeight: theme.typography.fontWeights.semibold,
      color: theme.colors.textSecondary,
    },
    trendingReportsActive: {
      color: theme.colors.primary,
    },
    heritageCard: {
      marginTop: theme.spacing.lg,
      marginBottom: theme.spacing.md,
      padding: theme.spacing.lg,
    },
    heritageTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: theme.spacing.md,
    },
    heritageIconWrap: {
      width: 40,
      height: 40,
      borderRadius: theme.radius.md,
      backgroundColor: theme.colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    heritageTitle: {
      fontSize: theme.typography.h3,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
      marginBottom: theme.spacing.xs,
    },
    heritageDescription: {
      fontSize: theme.typography.fontSizes.sm,
      color: theme.colors.textSecondary,
      marginBottom: theme.spacing.md,
      lineHeight: 20,
    },
    heritageButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    heritageButtonText: {
      fontSize: theme.typography.fontSizes.sm,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.primary,
    },
    footerText: {
      textAlign: 'center',
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textTertiary,
      marginTop: theme.spacing.md,
    },
  });
