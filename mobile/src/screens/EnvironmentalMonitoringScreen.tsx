import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import Screen from '../components/Screen/Screen';
import Header from '../components/Header/Header';
import AppCard from '../components/Card/AppCard';
import AppButton from '../components/Button/AppButton';
import ChoiceChip from '../components/Button/ChoiceChip';
import AppInput from '../components/Input/AppInput';
import AppIcon from '../components/Icon/AppIcon';
import { ButtonGroup } from '../components/Button/ButtonGroup';
import { StatusBadge } from '../components/Status/StatusIndicator';
import { SkeletonList } from '../components/Feedback/SkeletonLoader';
import ErrorState from '../components/Feedback/ErrorState';
import { useTheme } from '../context/ThemeContext';
import type { ThemeTokens } from '../theme/themes';
import { useCity } from '../context/CityContext';
import { useLocation } from '../hooks/useLocation';
import { getApiErrorMessage } from '../config/axios';
import {
  getMonitoringOverviewRequest,
  submitEnvironmentalReadingRequest,
} from '../api/environment';

type Props = NativeStackScreenProps<RootStackParamList, 'EnvironmentalMonitoring'>;

export default function EnvironmentalMonitoringScreen({ navigation }: Props) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { selectedCity } = useCity();
  const {
    location,
    status: locationStatus,
    message: locationMessage,
    canOpenSettings,
    requestLocation,
    openLocationSettings,
  } = useLocation();

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [metric, setMetric] = useState<'noise-db' | 'water-ph' | 'water-tds'>('noise-db');
  const [valueInput, setValueInput] = useState('');
  const [notesInput, setNotesInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await getMonitoringOverviewRequest({
        slug: selectedCity.slug,
        ...(location
          ? { lat: location.coordinates[1], lon: location.coordinates[0] }
          : {}),
      });
      if (res.success && 'data' in res) {
        setData(res.data);
      } else {
        setLoadError('Unable to load environmental monitoring overview.');
      }
    } catch (error) {
      setLoadError(
        getApiErrorMessage(
          error,
          'Could not load environmental monitoring overview.',
        ),
      );
    } finally {
      setLoading(false);
    }
  }, [location, selectedCity.slug]);

  useEffect(() => {
    requestLocation();
  }, [requestLocation]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSubmitReading = async () => {
    setSubmitError(null);
    const val = Number(valueInput);
    if (!Number.isFinite(val)) {
      const msg = 'Please enter a valid numeric reading.';
      setSubmitError(msg);
      Alert.alert('Invalid Value', msg);
      return;
    }

    if (!location) {
      const msg =
        locationMessage ||
        `Device GPS location is required to submit a field reading. City-center coordinates (${selectedCity.name}) will not be submitted as your position.`;
      setSubmitError(msg);
      Alert.alert('GPS Location Required', msg);
      return;
    }

    setSubmitting(true);
    try {
      const lat = location.coordinates[1];
      const lon = location.coordinates[0];
      const res = await submitEnvironmentalReadingRequest({
        metricName: metric,
        numericValue: val,
        latitude: lat,
        longitude: lon,
        citySlug: selectedCity.slug,
        notes: notesInput.trim() || undefined,
      });
      if (res.success) {
        Alert.alert('Recorded', 'Citizen environmental estimate saved.');
        setValueInput('');
        setNotesInput('');
        loadData();
      }
    } catch (err: unknown) {
      const msg = getApiErrorMessage(err, 'Sign in and try again.');
      setSubmitError(msg);
      Alert.alert('Unable to Record', msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Screen scrollable keyboardAvoiding>
      <Header
        title="Environmental Monitoring"
        subtitle={`Noise, Water, Green & Waste • ${selectedCity.name}`}
        onBackPress={() => navigation.goBack()}
      />

      <View style={styles.contentWrap}>
        {loading ? (
          <SkeletonList count={4} />
        ) : data ? (
          <>
            <AppCard style={styles.card}>
              <View style={styles.cardTitleRow}>
                <View style={[styles.iconBox, { backgroundColor: theme.colors.infoSoft }]}>
                  <AppIcon name="volume-2" size="sm" color={theme.colors.info} />
                </View>
                <Text style={styles.cardTitle}>Noise Pollution</Text>
              </View>
              <Text style={styles.mutedText}>{data.noise.dataNote}</Text>
              <View style={styles.statsRow}>
                <View style={styles.statBox}>
                  <Text style={styles.statLabel}>Calibrated Sensors</Text>
                  <Text style={styles.statValue}>
                    {data.noise.avgCalibratedDb !== null
                      ? `${data.noise.avgCalibratedDb} dBA`
                      : 'None'}
                  </Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={styles.statLabel}>
                    Citizen Estimates ({data.noise.citizenEstimateCount})
                  </Text>
                  <Text style={styles.statValue}>
                    {data.noise.avgCitizenEstimateDb !== null
                      ? `${data.noise.avgCitizenEstimateDb} dBA`
                      : 'None'}
                  </Text>
                </View>
              </View>
              <Text style={styles.subMeta}>
                Noise Complaints Logged: {data.noise.noiseComplaintsCount}
              </Text>
            </AppCard>

            <AppCard style={styles.card}>
              <View style={styles.cardTitleRow}>
                <View style={[styles.iconBox, { backgroundColor: theme.colors.infoSoft }]}>
                  <AppIcon name="droplets" size="sm" color={theme.colors.info} />
                </View>
                <Text style={styles.cardTitle}>Water Quality & Contamination</Text>
              </View>
              <Text style={styles.mutedText}>{data.waterQuality.dataNote}</Text>
              <Text style={styles.bodyLine}>
                Field Readings Logged: {data.waterQuality.readingsCount} • Suspected Contamination Reports:{' '}
                {data.waterQuality.suspectedContaminationReportsCount}
              </Text>
            </AppCard>

            <AppCard style={styles.card}>
              <View style={styles.cardTitleRow}>
                <View style={[styles.iconBox, { backgroundColor: theme.colors.successSoft }]}>
                  <AppIcon name="trees" size="sm" color={theme.colors.success} />
                </View>
                <Text style={styles.cardTitle}>Green Cover & Parks</Text>
              </View>
              <Text style={styles.bodyLine}>
                Mapped Parks, Lakes & Green Spaces: {data.greenCover.spacesCount}
              </Text>
              {data.greenCover.spaces.slice(0, 4).map((g: any) => (
                <View key={g._id} style={styles.listRow}>
                  <AppIcon name="map-pin" size={12} color={theme.colors.success} />
                  <Text style={styles.listItem}>
                    {g.name} ({g.category})
                  </Text>
                </View>
              ))}
            </AppCard>

            <AppCard style={styles.card}>
              <View style={styles.cardTitleRow}>
                <View style={[styles.iconBox, { backgroundColor: theme.colors.warningSoft }]}>
                  <AppIcon name="trash-2" size="sm" color={theme.colors.warning} />
                </View>
                <Text style={styles.cardTitle}>Waste & Waterlogging Hotspots</Text>
              </View>
              <Text style={styles.bodyLine}>
                Waste Reports: {data.wasteMonitoring.totalReports} (Unresolved:{' '}
                {data.wasteMonitoring.unresolvedHotspots}, Cleaned:{' '}
                {data.wasteMonitoring.cleanupResolvedCount})
              </Text>
              <Text style={styles.bodyLine}>
                Waterlogging / Drainage Reports: {data.waterlogging.reportsCount}
              </Text>
            </AppCard>

            <AppCard style={styles.card}>
              <View style={styles.gpsHeaderRow}>
                <View style={styles.cardTitleRowCompact}>
                  <View style={[styles.iconBox, { backgroundColor: theme.colors.primarySoft }]}>
                    <AppIcon name="map-pin" size="sm" color={theme.colors.primary} />
                  </View>
                  <View style={styles.gpsTextWrap}>
                    <Text style={styles.cardTitle}>Device GPS Location</Text>
                    <Text style={styles.gpsCoordText}>
                      {location
                        ? `${location.coordinates[1].toFixed(5)}, ${location.coordinates[0].toFixed(5)}`
                        : locationStatus === 'checking'
                          ? 'Checking device GPS...'
                          : 'No verified GPS coordinates'}
                    </Text>
                  </View>
                </View>
                <StatusBadge
                  label={
                    location
                      ? 'GPS Ready'
                      : locationStatus === 'checking'
                        ? 'Locating'
                        : 'GPS Needed'
                  }
                  tone={
                    location
                      ? 'success'
                      : locationStatus === 'checking'
                        ? 'info'
                        : 'warning'
                  }
                />
              </View>
              <Text style={styles.mutedText}>
                {locationMessage
                  ? locationMessage
                  : location
                    ? `Readings are tagged to your live device GPS near ${selectedCity.name}.`
                    : `Tap Retry Location to acquire GPS. City-center coordinates for ${selectedCity.name} are never submitted silently as exact device position.`}
              </Text>
              <ButtonGroup>
                <AppButton
                  label={location ? 'Refresh GPS' : 'Use Current Location'}
                  loadingLabel="Locating..."
                  onPress={requestLocation}
                  variant="outline"
                  size="sm"
                  loading={locationStatus === 'checking'}
                  fullWidth={!canOpenSettings}
                  leftIcon={<AppIcon name="navigation" size="xs" color={theme.colors.primary} />}
                  style={canOpenSettings ? styles.gpsActionBtn : undefined}
                />
                {canOpenSettings ? (
                  <AppButton
                    label="Settings"
                    onPress={openLocationSettings}
                    variant="secondary"
                    size="sm"
                    fullWidth={false}
                    style={styles.gpsSettingsBtn}
                  />
                ) : null}
              </ButtonGroup>
            </AppCard>

            <AppCard style={styles.card}>
              <Text style={styles.cardTitle}>Log Citizen Observation (Uncalibrated)</Text>
              <Text style={styles.mutedText}>
                Contribute field estimates pinned to your verified device GPS coordinates.
              </Text>
              <View style={styles.pillRow}>
                {(
                  [
                    { key: 'noise-db', label: 'Noise (dBA)' },
                    { key: 'water-ph', label: 'Water pH' },
                    { key: 'water-tds', label: 'Water TDS (ppm)' },
                  ] as const
                ).map((m) => (
                  <ChoiceChip
                    key={m.key}
                    label={m.label}
                    selected={metric === m.key}
                    onPress={() => setMetric(m.key)}
                    size="sm"
                  />
                ))}
              </View>
              <AppInput
                label="Measured / Estimated Value"
                placeholder={
                  metric === 'noise-db'
                    ? 'e.g. 78'
                    : metric === 'water-ph'
                      ? 'e.g. 7.1'
                      : 'e.g. 240'
                }
                value={valueInput}
                onChangeText={setValueInput}
                keyboardType="numeric"
              />
              <AppInput
                label="Notes (Optional)"
                placeholder="Location or observation details"
                value={notesInput}
                onChangeText={setNotesInput}
              />
              {submitError ? (
                <Text style={styles.submitErrorText}>{submitError}</Text>
              ) : null}
              <AppButton
                label="Submit Citizen Observation"
                loadingLabel="Submitting Reading..."
                onPress={handleSubmitReading}
                loading={submitting}
                disabled={submitting || !valueInput.trim()}
                size="md"
              />
            </AppCard>
          </>
        ) : (
          <ErrorState
            message={
              loadError ?? 'Could not load environmental monitoring overview.'
            }
            onRetry={loadData}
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
    cardTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
      marginBottom: theme.spacing.sm,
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
    mutedText: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
      marginBottom: theme.spacing.sm,
      lineHeight: 18,
    },
    statsRow: {
      flexDirection: 'row',
      gap: theme.spacing.sm,
      marginVertical: 6,
    },
    statBox: {
      flex: 1,
      backgroundColor: theme.colors.surfaceMuted,
      padding: theme.spacing.sm,
      borderRadius: theme.radius.md,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    statLabel: {
      fontSize: 11,
      color: theme.colors.textSecondary,
    },
    statValue: {
      fontSize: theme.typography.fontSizes.md,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.primary,
      marginTop: 4,
    },
    subMeta: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textTertiary,
      marginTop: 6,
    },
    bodyLine: {
      fontSize: theme.typography.fontSizes.sm,
      color: theme.colors.text,
      lineHeight: 20,
      marginBottom: 4,
    },
    listRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginTop: 4,
    },
    listItem: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
    },
    pillRow: {
      flexDirection: 'row',
      gap: theme.spacing.xs,
      marginBottom: theme.spacing.md,
      flexWrap: 'wrap',
    },
    gpsHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: theme.spacing.sm,
      marginBottom: theme.spacing.xs,
    },
    cardTitleRowCompact: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
      flex: 1,
    },
    gpsTextWrap: {
      flex: 1,
    },
    gpsCoordText: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
      marginTop: 2,
    },
    gpsActionBtn: {
      flex: 1,
    },
    gpsSettingsBtn: {
      minWidth: 96,
    },
    submitErrorText: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.error,
      marginBottom: theme.spacing.sm,
      lineHeight: 18,
    },
  });
