import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import Screen from '../components/Screen/Screen';
import Header from '../components/Header/Header';
import AppCard from '../components/Card/AppCard';
import MiniBarChart from '../components/Charts/MiniBarChart';
import { SkeletonList } from '../components/Feedback/SkeletonLoader';
import ErrorState from '../components/Feedback/ErrorState';
import { SectionHeader } from '../components/Status/StatusIndicator';
import { useTheme } from '../context/ThemeContext';
import type { ThemeTokens } from '../theme/themes';
import { useCity } from '../context/CityContext';
import { getApiErrorMessage } from '../config/axios';
import { getAnalyticsRequest } from '../api/environment';

type Props = NativeStackScreenProps<RootStackParamList, 'EnvironmentalAnalytics'>;

export default function EnvironmentalAnalyticsScreen({ navigation }: Props) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { selectedCity } = useCity();

  const [analytics, setAnalytics] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await getAnalyticsRequest({ slug: selectedCity.slug, days: 14 });
      if (res.success && 'data' in res) {
        setAnalytics(res.data);
      } else {
        setLoadError('Failed to load analytics for this city.');
      }
    } catch (error) {
      setLoadError(
        getApiErrorMessage(error, 'Failed to load analytics for this city.'),
      );
    } finally {
      setLoading(false);
    }
  }, [selectedCity.slug]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const tempItems =
    analytics?.weatherAnalytics?.dailyTrends?.slice(-7).map((d: any) => ({
      label: String(d.date).slice(5),
      value: d.tempAvgC ?? null,
      color: theme.colors.info,
    })) ?? [];

  const aqiItems =
    analytics?.aqiAnalytics?.dailyTrends?.slice(-7).map((d: any) => ({
      label: String(d.date).slice(5),
      value: d.aqiAvg ?? null,
      color: '#F97316',
    })) ?? [];

  return (
    <Screen scrollable keyboardAvoiding={false}>
      <Header
        title="Climate & Civic Analytics"
        subtitle={`${selectedCity.name} • 14-Day Window`}
        onBackPress={() => navigation.goBack()}
      />

      <View style={styles.contentWrap}>
        {loading ? (
          <SkeletonList count={3} />
        ) : analytics ? (
          <>
            <AppCard variant="tinted" style={styles.card}>
              <Text style={styles.noticeTitle}>Data Coverage Transparency</Text>
              <Text style={styles.mutedText}>{analytics.coverageNotice}</Text>
            </AppCard>

            <AppCard style={styles.card}>
              <MiniBarChart
                title="Daily Average Temperature"
                unit="°C"
                items={tempItems}
                emptyMessage="Historical weather snapshots will appear here as observations accumulate."
              />
            </AppCard>

            <AppCard style={styles.card}>
              <MiniBarChart
                title="Daily Average AQI"
                unit="CPCB Scale"
                items={aqiItems}
                emptyMessage="Historical AQI snapshots will appear here as observations accumulate."
              />
            </AppCard>

            <SectionHeader title="Civic Resolution Analytics" />
            <AppCard style={styles.card}>
              <View style={styles.gridRow}>
                <View style={styles.statBox}>
                  <Text style={styles.statLabel}>Total Reports</Text>
                  <Text style={styles.statVal}>{analytics.civicAnalytics.totalReports}</Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={styles.statLabel}>Resolution Rate</Text>
                  <Text style={styles.statVal}>
                    {analytics.civicAnalytics.resolutionRatePct}%
                  </Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={styles.statLabel}>Avg Resolution</Text>
                  <Text style={styles.statVal}>
                    {analytics.civicAnalytics.avgResolutionHours !== null
                      ? `${analytics.civicAnalytics.avgResolutionHours}h`
                      : 'N/A'}
                  </Text>
                </View>
              </View>
            </AppCard>

            <SectionHeader title="Environmental Hotspots" />
            <AppCard style={styles.card}>
              {analytics.environmentalAnalytics.hotspotCategories.length === 0 ? (
                <Text style={styles.mutedText}>
                  No environmental hotspot reports in this period.
                </Text>
              ) : (
                analytics.environmentalAnalytics.hotspotCategories.map(
                  (h: any, idx: number) => (
                    <View
                      key={h.category}
                      style={[
                        styles.catRow,
                        idx < analytics.environmentalAnalytics.hotspotCategories.length - 1 &&
                          styles.catBorder,
                      ]}
                    >
                      <Text style={styles.catName}>{h.category.replace('-', ' ')}</Text>
                      <Text style={styles.catCount}>
                        {h.count} ({h.unresolved} open)
                      </Text>
                    </View>
                  ),
                )
              )}
            </AppCard>
          </>
        ) : (
          <ErrorState
            message={loadError ?? 'Failed to load analytics for this city.'}
            onRetry={loadAnalytics}
          />
        )}
      </View>
    </Screen>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    contentWrap: {
      padding: theme.spacing.md,
    },
    card: {
      marginBottom: theme.spacing.md,
      padding: theme.spacing.md,
    },
    noticeTitle: {
      fontSize: theme.typography.fontSizes.xs,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.primary,
      textTransform: 'uppercase',
      letterSpacing: 0.4,
      marginBottom: 4,
    },
    mutedText: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
      lineHeight: 18,
    },
    gridRow: {
      flexDirection: 'row',
      gap: theme.spacing.sm,
    },
    statBox: {
      flex: 1,
      backgroundColor: theme.colors.surfaceMuted,
      padding: theme.spacing.sm,
      borderRadius: theme.radius.md,
      alignItems: 'center',
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    statLabel: {
      fontSize: 11,
      color: theme.colors.textSecondary,
      textAlign: 'center',
    },
    statVal: {
      fontSize: theme.typography.fontSizes.lg,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
      marginTop: 4,
    },
    catRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingVertical: 10,
    },
    catBorder: {
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
    },
    catName: {
      fontSize: theme.typography.fontSizes.sm,
      color: theme.colors.text,
      textTransform: 'capitalize',
    },
    catCount: {
      fontSize: theme.typography.fontSizes.sm,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.primary,
    },
  });
