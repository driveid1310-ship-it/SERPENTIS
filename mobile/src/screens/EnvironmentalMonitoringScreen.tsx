import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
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
import { useTheme } from '../context/ThemeContext';
import type { ThemeTokens } from '../theme/themes';
import { useCity } from '../context/CityContext';
import { useLocation } from '../hooks/useLocation';
import {
  getMonitoringOverviewRequest,
  submitEnvironmentalReadingRequest,
} from '../api/environment';

type Props = NativeStackScreenProps<RootStackParamList, 'EnvironmentalMonitoring'>;

export default function EnvironmentalMonitoringScreen({ navigation }: Props) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { selectedCity } = useCity();
  const { location } = useLocation();

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [metric, setMetric] = useState<'noise-db' | 'water-ph' | 'water-tds'>('noise-db');
  const [valueInput, setValueInput] = useState('');
  const [notesInput, setNotesInput] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getMonitoringOverviewRequest({ slug: selectedCity.slug });
      if (res.success && 'data' in res) {
        setData(res.data);
      }
    } catch {
      // handled in UI
    } finally {
      setLoading(false);
    }
  }, [selectedCity.slug]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSubmitReading = async () => {
    const val = Number(valueInput);
    if (!Number.isFinite(val)) {
      Alert.alert('Invalid Value', 'Please enter a valid numeric reading.');
      return;
    }
    setSubmitting(true);
    try {
      const lat = location?.coordinates[1] ?? selectedCity.latitude;
      const lon = location?.coordinates[0] ?? selectedCity.longitude;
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
    } catch (err: any) {
      Alert.alert('Unable to Record', err?.response?.data?.message || 'Sign in and try again.');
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
              <Text style={styles.cardTitle}>Log Citizen Observation (Uncalibrated)</Text>
              <Text style={styles.mutedText}>
                Contribute field estimates for community awareness.
              </Text>
              <View style={styles.pillRow}>
                {(
                  [
                    { key: 'noise-db', label: 'Noise (dBA)' },
                    { key: 'water-ph', label: 'Water pH' },
                    { key: 'water-tds', label: 'Water TDS (ppm)' },
                  ] as const
                ).map((m) => (
                  <Pressable
                    key={m.key}
                    onPress={() => setMetric(m.key)}
                    style={[styles.pill, metric === m.key && styles.pillActive]}
                  >
                    <Text
                      style={[
                        styles.pillText,
                        metric === m.key && styles.pillTextActive,
                      ]}
                    >
                      {m.label}
                    </Text>
                  </Pressable>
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
              <AppButton
                label="Submit Citizen Observation"
                onPress={handleSubmitReading}
                loading={submitting}
              />
            </AppCard>
          </>
        ) : (
          <ErrorState
            message="Could not load environmental monitoring overview."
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
    pill: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: theme.radius.round,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surfaceMuted,
    },
    pillActive: {
      borderColor: theme.colors.primary,
      backgroundColor: theme.colors.primarySoft,
    },
    pillText: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
      fontWeight: theme.typography.fontWeights.medium,
    },
    pillTextActive: {
      color: theme.colors.primary,
      fontWeight: theme.typography.fontWeights.bold,
    },
  });
