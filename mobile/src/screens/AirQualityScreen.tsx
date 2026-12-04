import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import Screen from '../components/Screen/Screen';
import Header from '../components/Header/Header';
import AppCard from '../components/Card/AppCard';
import IconButton from '../components/Button/IconButton';
import AppIcon from '../components/Icon/AppIcon';
import MiniBarChart from '../components/Charts/MiniBarChart';
import { SkeletonList } from '../components/Feedback/SkeletonLoader';
import ErrorState from '../components/Feedback/ErrorState';
import { SectionHeader, StatusBadge } from '../components/Status/StatusIndicator';
import { useTheme } from '../context/ThemeContext';
import type { ThemeTokens } from '../theme/themes';
import { useCity } from '../context/CityContext';
import { getAirQualityRequest } from '../api/environment';
import type { AirQualityData, PollutantKey } from '../types/environment';

type Props = NativeStackScreenProps<RootStackParamList, 'AirQuality'>;

const POLLUTANT_LABELS: Record<PollutantKey, string> = {
  pm25: 'PM2.5',
  pm10: 'PM10',
  no2: 'NO₂',
  so2: 'SO₂',
  co: 'CO',
  o3: 'O₃',
  nh3: 'NH₃',
  pb: 'Pb',
};

export default function AirQualityScreen({ navigation }: Props) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { selectedCity } = useCity();

  const [aqiData, setAqiData] = useState<AirQualityData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAqi = useCallback(
    async (forceRefresh = false) => {
      if (forceRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await getAirQualityRequest({
          slug: selectedCity.slug,
          refresh: forceRefresh,
        });
        if (res.success && 'data' in res) {
          setAqiData(res.data);
        } else {
          setError('Unable to load air quality data.');
        }
      } catch {
        setError('Could not connect to air quality service.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [selectedCity.slug],
  );

  useEffect(() => {
    loadAqi(false);
  }, [loadAqi]);

  const trendItems =
    aqiData?.hourlyTrend.slice(0, 8).map((p) => {
      const d = new Date(p.time);
      const lbl = Number.isNaN(d.getTime()) ? '' : `${d.getHours()}h`;
      return {
        label: lbl,
        value: p.indicativeAqi,
        color: aqiData.aqiColorHex,
      };
    }) ?? [];

  return (
    <Screen scrollable keyboardAvoiding={false}>
      <Header
        title="Air Quality (CPCB NAQI)"
        subtitle={`${selectedCity.name}, ${selectedCity.state}`}
        onBackPress={() => navigation.goBack()}
        rightSlot={
          <IconButton
            icon="refresh-cw"
            onPress={() => loadAqi(true)}
            accessibilityLabel="Refresh air quality"
            disabled={refreshing}
            size="sm"
            variant="surface"
          />
        }
      />

      <View style={styles.contentWrap}>
        <View style={styles.toolbarRow}>
          <Pressable
            onPress={() => navigation.navigate('CitySelector')}
            style={styles.pillBtn}
          >
            <AppIcon name="map-pin" size="xs" color={theme.colors.primary} />
            <Text style={styles.pillText}>{selectedCity.name}</Text>
            <AppIcon name="chevron-down" size="xs" color={theme.colors.textSecondary} />
          </Pressable>
        </View>

        {loading ? (
          <SkeletonList count={3} />
        ) : error ? (
          <ErrorState message={error} onRetry={() => loadAqi(true)} />
        ) : aqiData ? (
          <>
            <AppCard elevation="md" style={styles.card}>
              <View style={styles.badgeRow}>
                <StatusBadge
                  label={aqiData.isOfficialAqi ? 'OFFICIAL CPCB STATION' : 'MODELED ESTIMATE'}
                  colorHex={aqiData.aqiColorHex}
                />
                <Text style={styles.methodologyText}>{aqiData.methodology}</Text>
              </View>

              <View style={styles.aqiHero}>
                <View style={[styles.aqiCircle, { borderColor: aqiData.aqiColorHex }]}>
                  <Text style={[styles.aqiValue, { color: aqiData.aqiColorHex }]}>
                    {aqiData.overallAqi ?? 'N/A'}
                  </Text>
                  <Text style={styles.aqiLabel}>NAQI</Text>
                </View>
                <View style={styles.aqiMeta}>
                  <Text style={[styles.aqiCategory, { color: aqiData.aqiColorHex }]}>
                    {aqiData.aqiCategory ?? 'Insufficient Data'}
                  </Text>
                  <Text style={styles.dominantText}>
                    Dominant Pollutant:{' '}
                    <Text style={styles.dominantStrong}>
                      {aqiData.dominantPollutant
                        ? POLLUTANT_LABELS[aqiData.dominantPollutant]
                        : 'Unavailable'}
                    </Text>
                  </Text>
                  <Text style={styles.timestampText}>
                    Observed: {new Date(aqiData.observationTimestamp).toLocaleString()}
                  </Text>
                </View>
              </View>

              <View style={styles.advisoryBox}>
                <View style={styles.advisoryHeaderRow}>
                  <AppIcon name="heart" size="xs" color={theme.colors.primary} />
                  <Text style={styles.advisoryTitle}>Health Advisory</Text>
                </View>
                <Text style={styles.advisoryText}>{aqiData.healthAdvisory}</Text>
              </View>
            </AppCard>

            <AppCard style={styles.card}>
              <View style={styles.sourceHeaderRow}>
                <AppIcon name="info" size="xs" color={theme.colors.primary} />
                <Text style={styles.sectionHeader}>Data Source & Reliability</Text>
              </View>
              <Text style={styles.bodyText}>{aqiData.provider}</Text>
              <Text style={styles.mutedText}>{aqiData.reliabilityNote}</Text>
              {aqiData.station ? (
                <Text style={styles.stationText}>
                  Station: {aqiData.station.stationName}
                  {aqiData.station.distanceKm !== null
                    ? ` (${aqiData.station.distanceKm} km away)`
                    : ''}
                </Text>
              ) : null}
            </AppCard>

            <SectionHeader
              title="Pollutant Breakdown"
              subtitle="Concentrations & CPCB sub-indices"
              style={styles.sectionHeaderTop}
            />
            <View style={styles.pollutantGrid}>
              {(Object.keys(POLLUTANT_LABELS) as PollutantKey[]).map((key) => {
                const p = aqiData.pollutants[key];
                return (
                  <AppCard key={key} style={styles.pollutantTile}>
                    <View style={styles.pollutantTop}>
                      <Text style={styles.pollutantName}>{POLLUTANT_LABELS[key]}</Text>
                      <Text style={styles.pollutantPeriod}>{p.averagingPeriod}</Text>
                    </View>
                    <Text style={styles.pollutantVal}>
                      {p.value !== null ? `${p.value} ${p.unit}` : 'Unavailable'}
                    </Text>
                    <Text style={styles.pollutantSub} numberOfLines={2}>
                      {p.subIndex !== null
                        ? `Sub-Index: ${p.subIndex} (${p.category})`
                        : `Status: ${p.status}`}
                    </Text>
                  </AppCard>
                );
              })}
            </View>

            <AppCard style={styles.card}>
              <MiniBarChart
                title="Indicative AQI Trend (24h Window)"
                unit="CPCB Scale"
                items={trendItems}
                emptyMessage="Hourly trend unavailable from active station."
              />
            </AppCard>

            <Text style={styles.attributionText}>{aqiData.attribution}</Text>
          </>
        ) : null}
      </View>
    </Screen>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    contentWrap: {
      padding: theme.spacing.md,
    },
    toolbarRow: {
      flexDirection: 'row',
      marginBottom: theme.spacing.md,
    },
    pillBtn: {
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
    pillText: {
      color: theme.colors.text,
      fontSize: theme.typography.fontSizes.xs,
      fontWeight: theme.typography.fontWeights.semibold,
    },
    card: {
      marginBottom: theme.spacing.md,
      padding: theme.spacing.md,
    },
    badgeRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: theme.spacing.md,
      gap: theme.spacing.sm,
      flexWrap: 'wrap',
    },
    methodologyText: {
      fontSize: 11,
      color: theme.colors.textTertiary,
      fontWeight: theme.typography.fontWeights.semibold,
    },
    aqiHero: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.md,
      marginBottom: theme.spacing.md,
    },
    aqiCircle: {
      width: 96,
      height: 96,
      borderRadius: 48,
      borderWidth: 4,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.surfaceMuted,
    },
    aqiValue: {
      fontSize: 30,
      fontWeight: theme.typography.fontWeights.heavy,
    },
    aqiLabel: {
      fontSize: 11,
      color: theme.colors.textSecondary,
      fontWeight: theme.typography.fontWeights.bold,
    },
    aqiMeta: {
      flex: 1,
    },
    aqiCategory: {
      fontSize: theme.typography.fontSizes.lg,
      fontWeight: theme.typography.fontWeights.bold,
      marginBottom: 4,
    },
    dominantText: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
      marginBottom: 4,
    },
    dominantStrong: {
      color: theme.colors.text,
      fontWeight: theme.typography.fontWeights.bold,
    },
    timestampText: {
      fontSize: 11,
      color: theme.colors.textTertiary,
    },
    advisoryBox: {
      backgroundColor: theme.colors.surfaceMuted,
      borderRadius: theme.radius.md,
      padding: theme.spacing.md,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    advisoryHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginBottom: 4,
    },
    advisoryTitle: {
      fontSize: theme.typography.fontSizes.xs,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
    },
    advisoryText: {
      fontSize: theme.typography.fontSizes.sm,
      color: theme.colors.textSecondary,
      lineHeight: 20,
    },
    sourceHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginBottom: 6,
    },
    sectionHeader: {
      fontSize: theme.typography.fontSizes.xs,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.primary,
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    },
    bodyText: {
      fontSize: theme.typography.fontSizes.sm,
      fontWeight: theme.typography.fontWeights.semibold,
      color: theme.colors.text,
      marginBottom: 4,
    },
    mutedText: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
      lineHeight: 18,
    },
    stationText: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.primary,
      marginTop: 6,
      fontWeight: theme.typography.fontWeights.medium,
    },
    sectionHeaderTop: {
      marginTop: theme.spacing.xs,
    },
    pollutantGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      marginBottom: theme.spacing.sm,
    },
    pollutantTile: {
      width: '48.5%',
      padding: theme.spacing.md,
      marginBottom: theme.spacing.sm,
    },
    pollutantTop: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    pollutantName: {
      fontSize: theme.typography.fontSizes.sm,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
    },
    pollutantPeriod: {
      fontSize: 11,
      color: theme.colors.textTertiary,
    },
    pollutantVal: {
      fontSize: theme.typography.fontSizes.md,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.primary,
      marginVertical: 6,
    },
    pollutantSub: {
      fontSize: 11,
      color: theme.colors.textSecondary,
      lineHeight: 16,
    },
    attributionText: {
      fontSize: 11,
      color: theme.colors.textTertiary,
      textAlign: 'center',
      marginBottom: theme.spacing.lg,
    },
  });
