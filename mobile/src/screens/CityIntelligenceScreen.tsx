import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { dialPhoneNumber } from '../utils/dialer';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import Screen from '../components/Screen/Screen';
import Header from '../components/Header/Header';
import AppCard from '../components/Card/AppCard';
import AppButton from '../components/Button/AppButton';
import AppInput from '../components/Input/AppInput';
import AppIcon from '../components/Icon/AppIcon';
import { SkeletonList } from '../components/Feedback/SkeletonLoader';
import ErrorState from '../components/Feedback/ErrorState';
import { StatusBadge } from '../components/Status/StatusIndicator';
import WeatherAttributionLink from '../components/Status/WeatherAttributionLink';
import { useTheme } from '../context/ThemeContext';
import type { ThemeTokens } from '../theme/themes';
import { useCity } from '../context/CityContext';
import { getApiErrorMessage } from '../config/axios';
import {
  estimateCarbonFootprintRequest,
  getScoresRequest,
  getSmartCityCapabilitiesRequest,
} from '../api/environment';

type Props = NativeStackScreenProps<RootStackParamList, 'CityIntelligence'>;

export default function CityIntelligenceScreen({ navigation }: Props) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { selectedCity } = useCity();

  const [scores, setScores] = useState<any>(null);
  const [smartCity, setSmartCity] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [carKm, setCarKm] = useState('30');
  const [kwhMonth, setKwhMonth] = useState('180');
  const [carbonResult, setCarbonResult] = useState<any>(null);
  const [carbonError, setCarbonError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [scRes, capRes] = await Promise.all([
        getScoresRequest({ slug: selectedCity.slug }),
        getSmartCityCapabilitiesRequest({ slug: selectedCity.slug }),
      ]);
      if (scRes.success && 'data' in scRes) setScores(scRes.data);
      if (capRes.success && 'data' in capRes) setSmartCity(capRes.data);
      if (!scRes.success && !capRes.success) {
        setLoadError('Unable to load city intelligence overview.');
      }
    } catch (error) {
      setLoadError(
        getApiErrorMessage(error, 'Could not load city intelligence data.'),
      );
    } finally {
      setLoading(false);
    }
  }, [selectedCity.slug]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCalculateCarbon = async () => {
    setCarbonError(null);
    try {
      const res = await estimateCarbonFootprintRequest({
        carKmPerWeek: Number(carKm) || 0,
        monthlyElectricityKwh: Number(kwhMonth) || 0,
      });
      if (res.success && 'data' in res) setCarbonResult(res.data);
    } catch (error) {
      setCarbonError(
        getApiErrorMessage(error, 'Could not compute carbon footprint estimate.'),
      );
    }
  };

  return (
    <Screen scrollable keyboardAvoiding>
      <Header
        title="City Intelligence Hub"
        subtitle={`${selectedCity.name}, ${selectedCity.state}`}
        onBackPress={() => navigation.goBack()}
      />

      <View style={styles.contentWrap}>
        {loading ? (
          <SkeletonList count={4} />
        ) : loadError && !scores && !smartCity ? (
          <ErrorState
            title="Couldn't load intelligence hub"
            message={loadError}
            onRetry={loadAll}
          />
        ) : (
          <>
            {scores ? (
              <AppCard style={styles.card}>
                <View style={styles.cardTitleRow}>
                  <View style={[styles.iconBox, { backgroundColor: theme.colors.primarySoft }]}>
                    <AppIcon name="sparkles" size="sm" color={theme.colors.primary} />
                  </View>
                  <Text style={styles.cardTitle}>SERPENTIS Signature Scores</Text>
                </View>

                <View style={styles.scorePair}>
                  <View style={styles.scoreTile}>
                    <Text style={styles.scoreLabel}>Environmental Health</Text>
                    <Text style={styles.scoreNum}>
                      {scores.environmentalHealth.score ?? 'N/A'}
                      <Text style={styles.scoreOutOf}>/100</Text>
                    </Text>
                    <Text style={styles.bandText}>{scores.environmentalHealth.band}</Text>
                    <Text style={styles.covText}>
                      Coverage: {scores.environmentalHealth.dataCoveragePct}%
                    </Text>
                  </View>
                  <View style={styles.scoreTile}>
                    <Text style={styles.scoreLabel}>Civic Health</Text>
                    <Text style={styles.scoreNum}>
                      {scores.civicHealth.score ?? 'N/A'}
                      <Text style={styles.scoreOutOf}>/100</Text>
                    </Text>
                    <Text style={styles.bandText}>
                      {scores.civicHealth.metrics.resolutionRatePct ?? 0}% Resolved
                    </Text>
                    <Text style={styles.covText}>
                      Services: {scores.civicHealth.metrics.nearbyPublicServicesMapped}
                    </Text>
                  </View>
                </View>

                <Text style={styles.subHeading}>Methodology & Component Weights</Text>
                {scores.environmentalHealth.components.map((c: any) => (
                  <View key={c.indicator} style={styles.compRow}>
                    <View style={styles.compLeft}>
                      <Text style={styles.compName}>
                        {c.indicator} ({c.weightPct}%)
                      </Text>
                      <Text style={styles.mutedText}>{c.rawValue}</Text>
                    </View>
                    <Text style={styles.compScore}>
                      {c.subScore !== null ? `${c.subScore}/100` : '—'}
                    </Text>
                  </View>
                ))}
                <Text style={styles.disclaimerText}>
                  {scores.environmentalHealth.disclaimer}
                </Text>
              </AppCard>
            ) : null}

            {smartCity ? (
              <>
                <AppCard style={styles.card}>
                  <View style={styles.cardTitleRow}>
                    <View style={[styles.iconBox, { backgroundColor: theme.colors.warningSoft }]}>
                      <AppIcon name="sun" size="sm" color={theme.colors.warning} />
                    </View>
                    <Text style={styles.cardTitle}>Solar Potential</Text>
                  </View>
                  <Text style={styles.bodyText}>
                    Current Rating: {smartCity.solarPotential.currentRating} • Shortwave Radiation:{' '}
                    {smartCity.solarPotential.currentSolarRadiationWm2 ?? 'N/A'} W/m²
                  </Text>
                  <Text style={styles.mutedText}>{smartCity.solarPotential.note}</Text>
                  {smartCity.solarPotential.available ? (
                    <WeatherAttributionLink
                      provider={smartCity.solarPotential.provider}
                      containerStyle={styles.solarAttributionRow}
                    />
                  ) : null}
                </AppCard>

                <AppCard style={styles.card}>
                  <View style={styles.cardTitleRow}>
                    <View style={[styles.iconBox, { backgroundColor: theme.colors.errorSoft }]}>
                      <AppIcon name="shield-alert" size="sm" color={theme.colors.error} />
                    </View>
                    <Text style={styles.cardTitle}>Disaster Preparedness (India)</Text>
                  </View>
                  <View style={styles.helplineGrid}>
                    {smartCity.disasterPreparedness.nationalEmergencyContacts.map((c: any) => (
                      <Pressable
                        key={c.number}
                        style={styles.helplineChip}
                        accessibilityRole="button"
                        accessibilityLabel={`Call ${c.label} on ${c.number}`}
                        onPress={() => {
                          dialPhoneNumber(String(c.number));
                        }}
                      >
                        <Text style={styles.helplineNum}>{c.number}</Text>
                        <Text style={styles.helplineLbl}>{c.label}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <Text style={styles.subHeading}>
                    Nearby Mapped Hospitals:{' '}
                    {smartCity.disasterPreparedness.nearbyEmergencyServices.hospitals.length}
                  </Text>
                </AppCard>

                <AppCard style={styles.card}>
                  <View style={styles.cardTitleRow}>
                    <View style={[styles.iconBox, { backgroundColor: theme.colors.successSoft }]}>
                      <AppIcon name="trees" size="sm" color={theme.colors.success} />
                    </View>
                    <Text style={styles.cardTitle}>Sustainable Mobility & Green Spaces</Text>
                  </View>
                  <Text style={styles.bodyText}>
                    Transit Stops Mapped: {smartCity.mobilityAndGreen.transitStops.length} • Parks & Green Spaces:{' '}
                    {smartCity.mobilityAndGreen.greenSpaces.length}
                  </Text>
                  <Text style={styles.mutedText}>
                    {smartCity.mobilityAndGreen.dataNote}
                  </Text>
                </AppCard>

                <AppCard style={styles.card}>
                  <View style={styles.cardTitleRow}>
                    <View style={[styles.iconBox, { backgroundColor: theme.colors.primarySoft }]}>
                      <AppIcon name="award" size="sm" color={theme.colors.primary} />
                    </View>
                    <Text style={styles.cardTitle}>Citizen Environmental Challenges</Text>
                  </View>
                  {smartCity.challenges.challenges.map((ch: any) => (
                    <View key={ch.id} style={styles.challengeItem}>
                      <View style={styles.challengeHeader}>
                        <Text style={styles.challengeTitle}>{ch.title}</Text>
                        <StatusBadge label={`+${ch.rewardPoints} pts`} tone="primary" />
                      </View>
                      <Text style={styles.mutedText}>{ch.description}</Text>
                    </View>
                  ))}
                </AppCard>
              </>
            ) : null}

            <AppCard style={styles.card}>
              <View style={styles.cardTitleRow}>
                <View style={[styles.iconBox, { backgroundColor: theme.colors.infoSoft }]}>
                  <AppIcon name="globe" size="sm" color={theme.colors.info} />
                </View>
                <Text style={styles.cardTitle}>Carbon Footprint Estimator</Text>
              </View>
              <AppInput
                label="Weekly Car Travel (km/week)"
                value={carKm}
                onChangeText={setCarKm}
                keyboardType="numeric"
              />
              <AppInput
                label="Monthly Electricity Usage (kWh/month)"
                value={kwhMonth}
                onChangeText={setKwhMonth}
                keyboardType="numeric"
              />
              <AppButton
                label="Estimate Footprint"
                onPress={handleCalculateCarbon}
                size="md"
                leftIcon={<AppIcon name="activity" size="xs" color={theme.colors.onPrimary} />}
              />
              {carbonError ? (
                <Text style={styles.disclaimerText}>{carbonError}</Text>
              ) : null}
              {carbonResult ? (
                <View style={styles.carbonOut}>
                  <Text style={styles.carbonVal}>
                    {carbonResult.totalTonnesPerYear} tonnes CO₂ / year ({carbonResult.totalKgCo2PerYear} kg)
                  </Text>
                  <Text style={styles.mutedText}>{carbonResult.recommendations[0]}</Text>
                  <Text style={styles.disclaimerText}>
                    {carbonResult.assumptionsDisclaimer}
                  </Text>
                </View>
              ) : null}
            </AppCard>
          </>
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
    cardTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
      marginBottom: theme.spacing.md,
    },
    iconBox: {
      width: 34,
      height: 34,
      borderRadius: theme.radius.sm,
      alignItems: 'center',
      justifyContent: 'center',
    },
    cardTitle: {
      fontSize: theme.typography.fontSizes.md,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
      flex: 1,
    },
    scorePair: {
      flexDirection: 'row',
      gap: theme.spacing.sm,
      marginBottom: theme.spacing.md,
    },
    scoreTile: {
      flex: 1,
      backgroundColor: theme.colors.surfaceMuted,
      padding: theme.spacing.md,
      borderRadius: theme.radius.md,
      borderWidth: 1,
      borderColor: theme.colors.border,
      alignItems: 'center',
    },
    scoreLabel: {
      fontSize: 11,
      color: theme.colors.textSecondary,
      textAlign: 'center',
    },
    scoreNum: {
      fontSize: 28,
      fontWeight: theme.typography.fontWeights.heavy,
      color: theme.colors.primary,
      marginVertical: 4,
    },
    scoreOutOf: {
      fontSize: 12,
      color: theme.colors.textTertiary,
    },
    bandText: {
      fontSize: 12,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
    },
    covText: {
      fontSize: 11,
      color: theme.colors.textTertiary,
      marginTop: 2,
    },
    subHeading: {
      fontSize: theme.typography.fontSizes.xs,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.textSecondary,
      marginTop: 6,
      marginBottom: 6,
    },
    compRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: 8,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
    },
    compLeft: {
      flex: 1,
      paddingRight: theme.spacing.sm,
    },
    compName: {
      fontSize: theme.typography.fontSizes.xs,
      fontWeight: theme.typography.fontWeights.semibold,
      color: theme.colors.text,
    },
    compScore: {
      fontSize: theme.typography.fontSizes.sm,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.primary,
    },
    bodyText: {
      fontSize: theme.typography.fontSizes.sm,
      color: theme.colors.text,
      marginBottom: 4,
      lineHeight: 20,
    },
    mutedText: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
      lineHeight: 18,
    },
    disclaimerText: {
      fontSize: 11,
      color: theme.colors.textTertiary,
      marginTop: 10,
      lineHeight: 16,
    },
    solarAttributionRow: {
      justifyContent: 'flex-start',
      marginTop: 6,
    },
    helplineGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      marginBottom: theme.spacing.sm,
    },
    helplineChip: {
      width: '48.5%',
      backgroundColor: theme.colors.surfaceMuted,
      padding: theme.spacing.sm,
      borderRadius: theme.radius.md,
      borderWidth: 1,
      borderColor: theme.colors.border,
      marginBottom: theme.spacing.sm,
    },
    helplineNum: {
      fontSize: theme.typography.fontSizes.md,
      fontWeight: theme.typography.fontWeights.heavy,
      color: theme.colors.error,
    },
    helplineLbl: {
      fontSize: 11,
      color: theme.colors.textSecondary,
      marginTop: 2,
    },
    challengeItem: {
      paddingVertical: 8,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
    },
    challengeHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: theme.spacing.sm,
      marginBottom: 4,
    },
    challengeTitle: {
      fontSize: theme.typography.fontSizes.sm,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
      flex: 1,
    },
    carbonOut: {
      marginTop: theme.spacing.md,
      padding: theme.spacing.md,
      backgroundColor: theme.colors.surfaceMuted,
      borderRadius: theme.radius.md,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    carbonVal: {
      fontSize: theme.typography.fontSizes.md,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.primary,
      marginBottom: 4,
    },
  });
