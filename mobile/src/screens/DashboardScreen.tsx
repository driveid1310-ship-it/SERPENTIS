import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import Screen from '../components/Screen/Screen';
import Header from '../components/Header/Header';
import AppCard from '../components/Card/AppCard';
import AppIcon from '../components/Icon/AppIcon';
import IconButton from '../components/Button/IconButton';
import { SectionHeader } from '../components/Status/StatusIndicator';
import { SkeletonList } from '../components/Feedback/SkeletonLoader';
import ErrorState from '../components/Feedback/ErrorState';
import { useTheme } from '../context/ThemeContext';
import type { ThemeTokens } from '../theme/themes';
import { useCity } from '../context/CityContext';
import { getCityStatsRequest } from '../api/reports';
import { getUnifiedOverviewRequest } from '../api/environment';
import type { UnifiedOverviewData } from '../types/environment';

type Props = NativeStackScreenProps<RootStackParamList, 'Dashboard'>;

export default function DashboardScreen({ navigation }: Props) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { selectedCity, temperatureUnit } = useCity();

  const [stats, setStats] = useState<{
    totalReports: number;
    pending: number;
    inProgress: number;
    resolved: number;
    verified: number;
    byCategory?: Array<{ category: string; count: number }>;
  } | null>(null);
  const [overview, setOverview] = useState<UnifiedOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [civicRes, envRes] = await Promise.allSettled([
        getCityStatsRequest(),
        getUnifiedOverviewRequest({
          slug: selectedCity.slug,
          unit: temperatureUnit,
        }),
      ]);

      if (
        civicRes.status === 'fulfilled' &&
        civicRes.value.success &&
        'data' in civicRes.value
      ) {
        setStats(civicRes.value.data);
      }
      if (
        envRes.status === 'fulfilled' &&
        envRes.value.success &&
        'data' in envRes.value
      ) {
        setOverview(envRes.value.data);
      }
      if (civicRes.status === 'rejected' && envRes.status === 'rejected') {
        setError('Unable to reach server. Check your connection and retry.');
      }
    } finally {
      setLoading(false);
    }
  }, [selectedCity.slug, temperatureUnit]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  return (
    <Screen keyboardAvoiding={false}>
      <Header
        title="Smart City Dashboard"
        subtitle={`${selectedCity.name}, ${selectedCity.district}`}
        onBackPress={() => navigation.goBack()}
        rightSlot={
          <IconButton
            icon="refresh-cw"
            onPress={loadDashboard}
            accessibilityLabel="Refresh dashboard"
            size="sm"
            variant="surface"
          />
        }
      />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.cityBar}>
          <Pressable
            onPress={() => navigation.navigate('CitySelector')}
            style={styles.cityPill}
          >
            <AppIcon name="map-pin" size="xs" color={theme.colors.primary} />
            <Text style={styles.cityPillText}>
              {selectedCity.name}, {selectedCity.state}
            </Text>
            <AppIcon name="chevron-down" size="xs" color={theme.colors.textSecondary} />
          </Pressable>
        </View>

        {loading ? (
          <SkeletonList count={3} />
        ) : error ? (
          <ErrorState message={error} onRetry={loadDashboard} />
        ) : (
          <>
            {overview ? (
              <>
                <SectionHeader
                  title="Climate & Environmental"
                  subtitle="Live weather, AQI & risk indicators"
                />
                <View style={styles.grid}>
                  <AppCard
                    onPress={() => navigation.navigate('Weather')}
                    style={styles.halfCard}
                  >
                    <View style={styles.cardIconRow}>
                      <AppIcon name="sun" size="sm" color={theme.colors.info} />
                      <Text style={styles.statLabel}>
                        Weather ({overview.weather.dataType})
                      </Text>
                    </View>
                    <Text style={styles.statValue}>
                      {overview.weather.display.temperature}°{temperatureUnit}
                    </Text>
                    <Text style={styles.envSub} numberOfLines={1}>
                      {overview.weather.current.condition} • RH {overview.weather.current.humidityPct}%
                    </Text>
                  </AppCard>

                  <AppCard
                    onPress={() => navigation.navigate('AirQuality')}
                    style={styles.halfCard}
                  >
                    <View style={styles.cardIconRow}>
                      <AppIcon name="wind" size="sm" color={theme.colors.primary} />
                      <Text style={styles.statLabel}>
                        CPCB AQI ({overview.airQuality.isOfficialAqi ? 'Official' : 'Modeled'})
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.statValue,
                        { color: overview.airQuality.aqiColorHex },
                      ]}
                    >
                      {overview.airQuality.overallAqi ?? 'N/A'}
                    </Text>
                    <Text style={styles.envSub} numberOfLines={1}>
                      {overview.airQuality.aqiCategory ?? 'Unavailable'}
                    </Text>
                  </AppCard>

                  <AppCard
                    onPress={() => navigation.navigate('CityIntelligence')}
                    style={styles.halfCard}
                  >
                    <View style={styles.cardIconRow}>
                      <AppIcon name="activity" size="sm" color={theme.colors.success} />
                      <Text style={styles.statLabel}>Env. Health Score</Text>
                    </View>
                    <Text style={styles.statValue}>
                      {overview.scores.environmentalHealth.score ?? 'N/A'}
                      <Text style={styles.outOf}>/100</Text>
                    </Text>
                    <Text style={styles.envSub} numberOfLines={1}>
                      {overview.scores.environmentalHealth.band} •{' '}
                      {overview.scores.environmentalHealth.dataCoveragePct}% cov.
                    </Text>
                  </AppCard>

                  <AppCard
                    onPress={() => navigation.navigate('EnvironmentalAlerts')}
                    style={styles.halfCard}
                  >
                    <View style={styles.cardIconRow}>
                      <AppIcon
                        name="alert-triangle"
                        size="sm"
                        color={
                          overview.alerts.length > 0
                            ? theme.colors.warning
                            : theme.colors.primary
                        }
                      />
                      <Text style={styles.statLabel}>Active Alerts</Text>
                    </View>
                    <Text
                      style={[
                        styles.statValue,
                        {
                          color:
                            overview.alerts.length > 0
                              ? theme.colors.warning
                              : theme.colors.primary,
                        },
                      ]}
                    >
                      {overview.alerts.length}
                    </Text>
                    <Text style={styles.envSub} numberOfLines={1}>
                      {overview.alerts[0]?.title ?? 'No active advisories'}
                    </Text>
                  </AppCard>
                </View>

                <View style={styles.quickNavRow}>
                  <Pressable
                    onPress={() => navigation.navigate('EnvironmentalAnalytics')}
                    style={styles.quickNavBtn}
                  >
                    <AppIcon name="trending-up" size="xs" color={theme.colors.primary} />
                    <Text style={styles.quickNavText}>Analytics</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => navigation.navigate('CityAssistant')}
                    style={styles.quickNavBtn}
                  >
                    <AppIcon name="bot" size="xs" color={theme.colors.primary} />
                    <Text style={styles.quickNavText}>Assistant</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => navigation.navigate('EnvironmentalMonitoring')}
                    style={styles.quickNavBtn}
                  >
                    <AppIcon name="activity" size="xs" color={theme.colors.primary} />
                    <Text style={styles.quickNavText}>Monitoring</Text>
                  </Pressable>
                </View>
              </>
            ) : null}

            {stats ? (
              <>
                <SectionHeader
                  title="Civic Operations"
                  subtitle="City-wide report resolution summary"
                  style={styles.sectionSpacing}
                />
                <View style={styles.grid}>
                  <AppCard style={styles.halfCard}>
                    <Text style={styles.statLabel}>Total Reports</Text>
                    <Text style={styles.statValue}>{stats.totalReports}</Text>
                  </AppCard>
                  <AppCard style={styles.halfCard}>
                    <Text style={styles.statLabel}>Pending</Text>
                    <Text style={styles.statValue}>{stats.pending}</Text>
                  </AppCard>
                  <AppCard style={styles.halfCard}>
                    <Text style={styles.statLabel}>In Progress</Text>
                    <Text style={[styles.statValue, { color: theme.colors.warning }]}>
                      {stats.inProgress}
                    </Text>
                  </AppCard>
                  <AppCard style={styles.halfCard}>
                    <Text style={styles.statLabel}>Resolved</Text>
                    <Text style={[styles.statValue, { color: theme.colors.success }]}>
                      {stats.resolved}
                    </Text>
                  </AppCard>
                  <AppCard style={[styles.halfCard, styles.fullWidthCard]}>
                    <Text style={styles.statLabel}>Verified by Moderator</Text>
                    <Text style={[styles.statValue, { color: theme.colors.primary }]}>
                      {stats.verified}
                    </Text>
                  </AppCard>
                </View>

                <SectionHeader
                  title="Reports by Category"
                  style={styles.sectionSpacing}
                />
                <AppCard style={styles.categoryCard}>
                  {stats.byCategory && stats.byCategory.length > 0 ? (
                    stats.byCategory.map((cat, index) => (
                      <View
                        key={cat.category}
                        style={[
                          styles.categoryRow,
                          index < (stats.byCategory?.length ?? 0) - 1 &&
                            styles.borderBottom,
                        ]}
                      >
                        <Text style={styles.categoryName}>
                          {cat.category.replace('-', ' ')}
                        </Text>
                        <Text style={styles.categoryCount}>{cat.count}</Text>
                      </View>
                    ))
                  ) : (
                    <Text style={styles.emptyCategory}>No reports available.</Text>
                  )}
                </AppCard>
              </>
            ) : null}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    content: {
      padding: theme.spacing.md,
      paddingBottom: theme.spacing.xxl,
    },
    cityBar: {
      flexDirection: 'row',
      marginBottom: theme.spacing.md,
    },
    cityPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: theme.radius.round,
      backgroundColor: theme.colors.surface,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    cityPillText: {
      color: theme.colors.text,
      fontSize: theme.typography.fontSizes.xs,
      fontWeight: theme.typography.fontWeights.semibold,
    },
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
    },
    halfCard: {
      width: '48.5%',
      padding: theme.spacing.md,
      marginBottom: theme.spacing.sm,
    },
    fullWidthCard: {
      width: '100%',
    },
    cardIconRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginBottom: 6,
    },
    statLabel: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
      fontWeight: theme.typography.fontWeights.medium,
      flexShrink: 1,
    },
    statValue: {
      fontSize: theme.typography.h2,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
    },
    outOf: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textTertiary,
    },
    envSub: {
      fontSize: 11,
      color: theme.colors.textSecondary,
      marginTop: 4,
    },
    quickNavRow: {
      flexDirection: 'row',
      gap: theme.spacing.sm,
      marginTop: theme.spacing.xs,
      marginBottom: theme.spacing.md,
    },
    quickNavBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 11,
      borderRadius: theme.radius.md,
      backgroundColor: theme.colors.surface,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    quickNavText: {
      fontSize: theme.typography.fontSizes.xs,
      fontWeight: theme.typography.fontWeights.semibold,
      color: theme.colors.primary,
    },
    sectionSpacing: {
      marginTop: theme.spacing.md,
    },
    categoryCard: {
      padding: theme.spacing.md,
    },
    categoryRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingVertical: 12,
    },
    borderBottom: {
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
    },
    categoryName: {
      fontSize: theme.typography.fontSizes.sm,
      color: theme.colors.text,
      textTransform: 'capitalize',
    },
    categoryCount: {
      fontSize: theme.typography.fontSizes.sm,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.primary,
    },
    emptyCategory: {
      textAlign: 'center',
      color: theme.colors.textSecondary,
      paddingVertical: theme.spacing.md,
    },
  });
