import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import Screen from '../components/Screen/Screen';
import Header from '../components/Header/Header';
import AppCard from '../components/Card/AppCard';
import AppButton from '../components/Button/AppButton';
import AppInput from '../components/Input/AppInput';
import AppIcon from '../components/Icon/AppIcon';
import IconButton from '../components/Button/IconButton';
import ChoiceChip from '../components/Button/ChoiceChip';
import { ButtonGroup } from '../components/Button/ButtonGroup';
import { SectionHeader, StatusBadge } from '../components/Status/StatusIndicator';
import WeatherAttributionLink from '../components/Status/WeatherAttributionLink';
import { SkeletonList } from '../components/Feedback/SkeletonLoader';
import EmptyState from '../components/Feedback/EmptyState';
import ErrorState from '../components/Feedback/ErrorState';
import { useTheme } from '../context/ThemeContext';
import type { ThemeTokens } from '../theme/themes';
import { useCity } from '../context/CityContext';
import { getCityStatsRequest } from '../api/reports';
import { searchReports, ReportServiceError } from '../services/reportService';
import type { Report } from '../types/report';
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
  const [reportSearchText, setReportSearchText] = useState('');
  const [searchingReports, setSearchingReports] = useState(false);
  const [reportSearchResults, setReportSearchResults] = useState<Report[]>([]);
  const [hasSearchedReports, setHasSearchedReports] = useState(false);
  const [reportSearchError, setReportSearchError] = useState<string | null>(null);

  const handleSearchReports = useCallback(async () => {
    const trimmed = reportSearchText.trim();
    if (!trimmed) {
      setHasSearchedReports(false);
      setReportSearchResults([]);
      setReportSearchError(null);
      return;
    }
    setSearchingReports(true);
    setReportSearchError(null);
    setHasSearchedReports(true);
    try {
      const results = await searchReports(trimmed);
      setReportSearchResults(results);
    } catch (err) {
      setReportSearchResults([]);
      setReportSearchError(
        err instanceof ReportServiceError
          ? err.message
          : 'Unable to search civic reports right now.',
      );
    } finally {
      setSearchingReports(false);
    }
  }, [reportSearchText]);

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
          <ChoiceChip
            label={`${selectedCity.name}, ${selectedCity.state}`}
            onPress={() => navigation.navigate('CitySelector')}
            leftIcon="map-pin"
            rightIcon="chevron-down"
            size="sm"
            accessibilityLabel={`Change selected city: ${selectedCity.name}`}
          />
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
                      {overview.weather.current.humidityPct !== null
                        ? `${overview.weather.current.condition} • RH ${overview.weather.current.humidityPct}%`
                        : overview.weather.current.condition}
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

                <WeatherAttributionLink
                  provider={overview.weather.provider}
                  attribution={overview.weather.attribution}
                  containerStyle={styles.weatherAttributionRow}
                />

                <ButtonGroup style={styles.quickNavRow}>
                  <ChoiceChip
                    label="Analytics"
                    leftIcon="trending-up"
                    onPress={() => navigation.navigate('EnvironmentalAnalytics')}
                    size="md"
                    style={styles.quickNavBtn}
                  />
                  <ChoiceChip
                    label="Assistant"
                    leftIcon="bot"
                    onPress={() => navigation.navigate('CityAssistant')}
                    size="md"
                    style={styles.quickNavBtn}
                  />
                  <ChoiceChip
                    label="Monitoring"
                    leftIcon="activity"
                    onPress={() => navigation.navigate('EnvironmentalMonitoring')}
                    size="md"
                    style={styles.quickNavBtn}
                  />
                </ButtonGroup>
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
                <SectionHeader
                  title="Search Civic Reports"
                  subtitle="Find submitted issues by keyword or category"
                  style={styles.sectionSpacing}
                />
                <AppCard style={styles.categoryCard}>
                  <AppInput
                    placeholder="Search reports (e.g., drainage, pothole, smoke)..."
                    value={reportSearchText}
                    onChangeText={(val) => {
                      setReportSearchText(val);
                      if (!val.trim()) {
                        setHasSearchedReports(false);
                        setReportSearchResults([]);
                        setReportSearchError(null);
                      }
                    }}
                    onSubmitEditing={handleSearchReports}
                    returnKeyType="search"
                    leftIcon={
                      <AppIcon name="search" size="sm" color={theme.colors.textSecondary} />
                    }
                  />
                  <ButtonGroup>
                    <AppButton
                      label="Search Reports"
                      loadingLabel="Searching..."
                      variant="primary"
                      size="sm"
                      fullWidth={false}
                      loading={searchingReports}
                      disabled={searchingReports || !reportSearchText.trim()}
                      onPress={handleSearchReports}
                    />
                    {hasSearchedReports ? (
                      <AppButton
                        label="Clear"
                        variant="secondary"
                        size="sm"
                        fullWidth={false}
                        onPress={() => {
                          setReportSearchText('');
                          setHasSearchedReports(false);
                          setReportSearchResults([]);
                          setReportSearchError(null);
                        }}
                      />
                    ) : null}
                  </ButtonGroup>

                  {reportSearchError ? (
                    <Text style={styles.searchErrorText}>{reportSearchError}</Text>
                  ) : null}

                  {hasSearchedReports && !searchingReports && !reportSearchError ? (
                    reportSearchResults.length === 0 ? (
                      <EmptyState
                        icon="file-text"
                        title="No matching reports"
                        description="Try another civic keyword or category."
                      />
                    ) : (
                      <View style={styles.searchResultsWrap}>
                        {reportSearchResults.slice(0, 10).map((rep) => (
                          <AppCard
                            key={rep._id}
                            elevation="sm"
                            style={styles.searchResultCard}
                            onPress={() =>
                              navigation.navigate('ReportDetails', { reportId: rep._id })
                            }
                          >
                            <View style={styles.searchResultRow}>
                              <View style={styles.searchResultTextWrap}>
                                <Text style={styles.searchResultTitle} numberOfLines={1}>
                                  {rep.title}
                                </Text>
                                <Text style={styles.searchResultMeta}>
                                  {rep.category.replace('-', ' ')} • {rep.status}
                                </Text>
                              </View>
                              <StatusBadge label={rep.status.toUpperCase()} tone="info" />
                            </View>
                          </AppCard>
                        ))}
                      </View>
                    )
                  ) : null}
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
    weatherAttributionRow: {
      justifyContent: 'flex-start',
      marginTop: 2,
      marginBottom: theme.spacing.sm,
    },
    quickNavRow: {
      marginTop: theme.spacing.xs,
      marginBottom: theme.spacing.md,
    },
    quickNavBtn: {
      flex: 1,
      borderRadius: theme.radius.md,
      paddingHorizontal: 8,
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
    searchErrorText: {
      marginTop: theme.spacing.sm,
      color: theme.colors.error,
      fontSize: theme.typography.fontSizes.xs,
    },
    searchResultsWrap: {
      marginTop: theme.spacing.md,
      gap: theme.spacing.sm,
    },
    searchResultCard: {
      padding: theme.spacing.sm,
    },
    searchResultRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: theme.spacing.sm,
    },
    searchResultTextWrap: {
      flex: 1,
    },
    searchResultTitle: {
      fontSize: theme.typography.fontSizes.sm,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
    },
    searchResultMeta: {
      fontSize: 11,
      color: theme.colors.textSecondary,
      textTransform: 'capitalize',
      marginTop: 2,
    },
  });
