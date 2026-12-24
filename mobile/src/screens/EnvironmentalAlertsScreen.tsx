import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import Screen from '../components/Screen/Screen';
import Header from '../components/Header/Header';
import AppCard from '../components/Card/AppCard';
import AppButton from '../components/Button/AppButton';
import AppIcon from '../components/Icon/AppIcon';
import IconButton from '../components/Button/IconButton';
import ChoiceChip from '../components/Button/ChoiceChip';
import { ButtonGroup } from '../components/Button/ButtonGroup';
import BottomSheet from '../components/Sheet/BottomSheet';
import { SkeletonList } from '../components/Feedback/SkeletonLoader';
import EmptyState from '../components/Feedback/EmptyState';
import ErrorState from '../components/Feedback/ErrorState';
import { StatusBadge } from '../components/Status/StatusIndicator';
import { useTheme } from '../context/ThemeContext';
import type { ThemeTokens } from '../theme/themes';
import { useCity } from '../context/CityContext';
import { getApiErrorMessage } from '../config/axios';
import { getAlertHistoryRequest, getAlertsRequest } from '../api/environment';
import type { EnvironmentalAlertItem } from '../types/environment';
import type { EnvironmentalAlertSubscriptionPreferences } from '../utils/environmentalUnits';

type Props = NativeStackScreenProps<RootStackParamList, 'EnvironmentalAlerts'>;

const SEVERITY_COLOR: Record<string, string> = {
  extreme: '#EF4444',
  severe: '#F97316',
  moderate: '#EAB308',
  advisory: '#38BDF8',
};

interface AlertTelemetryMeta {
  weatherStatus?: 'live' | 'cached' | 'mock_fallback' | 'unavailable';
  weatherReason?: string;
  weatherProvider?: string | null;
  weatherDataType?: string;
  weatherIsStale?: boolean;
  airQualityProvider?: string;
  airQualityDataType?: string;
  airQualityIsOfficial?: boolean;
  airQualityIsMockFallback?: boolean;
  airQualityIsStale?: boolean;
}

export default function EnvironmentalAlertsScreen({ navigation }: Props) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { selectedCity, alertPreferences, setAlertPreferences } = useCity();

  const [tab, setTab] = useState<'active' | 'history'>('active');
  const [activeAlerts, setActiveAlerts] = useState<EnvironmentalAlertItem[]>([]);
  const [historyAlerts, setHistoryAlerts] = useState<EnvironmentalAlertItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [telemetryMeta, setTelemetryMeta] = useState<AlertTelemetryMeta | null>(null);
  const [prefsModalVisible, setPrefsModalVisible] = useState(false);
  const [draftPrefs, setDraftPrefs] =
    useState<EnvironmentalAlertSubscriptionPreferences>(alertPreferences);
  const [savingPrefs, setSavingPrefs] = useState(false);

  const openPreferencesSheet = useCallback(() => {
    setDraftPrefs(alertPreferences);
    setPrefsModalVisible(true);
  }, [alertPreferences]);

  const handleSavePrefs = useCallback(async () => {
    setSavingPrefs(true);
    try {
      await setAlertPreferences(draftPrefs);
      setPrefsModalVisible(false);
    } finally {
      setSavingPrefs(false);
    }
  }, [draftPrefs, setAlertPreferences]);

  const loadAlerts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [activeRes, histRes] = await Promise.all([
        getAlertsRequest({ slug: selectedCity.slug }),
        getAlertHistoryRequest({ slug: selectedCity.slug, limit: 30 }),
      ]);
      const activeOk = activeRes.success && 'data' in activeRes;
      const histOk = histRes.success && 'data' in histRes;

      if (!activeOk && !histOk) {
        setError('Unable to load environmental alerts right now.');
        return;
      }

      if (activeOk) {
        setActiveAlerts(activeRes.data.activeAlerts);
        setTelemetryMeta({
          weatherStatus: activeRes.data.weatherStatus?.status,
          weatherReason: activeRes.data.weatherStatus?.reason,
          weatherProvider: activeRes.data.weatherProvider,
          weatherDataType: activeRes.data.weatherDataType,
          weatherIsStale: activeRes.data.weatherIsStale,
          airQualityProvider: activeRes.data.airQualityProvider,
          airQualityDataType: activeRes.data.airQualityDataType,
          airQualityIsOfficial: activeRes.data.airQualityIsOfficial,
          airQualityIsMockFallback: activeRes.data.airQualityIsMockFallback,
          airQualityIsStale: activeRes.data.airQualityIsStale,
        });
      } else if (tab === 'active') {
        setError(activeRes.message || 'Unable to verify active alerts.');
      }

      if (histOk) {
        setHistoryAlerts(histRes.data.alerts);
      } else if (tab === 'history') {
        setError(histRes.message || 'Unable to load alert history.');
      }
    } catch (err) {
      setError(
        getApiErrorMessage(err, 'Unable to load environmental alerts right now.'),
      );
    } finally {
      setLoading(false);
    }
  }, [selectedCity.slug, tab]);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts]);

  const list = tab === 'active' ? activeAlerts : historyAlerts;

  return (
    <Screen scrollable keyboardAvoiding={false}>
      <Header
        title="Climate & Risk Alerts"
        subtitle={`${selectedCity.name}, ${selectedCity.state}`}
        onBackPress={() => navigation.goBack()}
        rightSlot={
          <ButtonGroup>
            <IconButton
              icon="sliders"
              onPress={openPreferencesSheet}
              accessibilityLabel="Configure alert preferences"
              size="sm"
              variant="surface"
            />
            <IconButton
              icon="refresh-cw"
              onPress={loadAlerts}
              accessibilityLabel="Refresh alerts"
              size="sm"
              variant="surface"
            />
          </ButtonGroup>
        }
      />

      <View style={styles.contentWrap}>
        <ButtonGroup style={styles.tabRow}>
          <ChoiceChip
            label={`Active (${activeAlerts.length})`}
            selected={tab === 'active'}
            onPress={() => setTab('active')}
            size="md"
            style={styles.tabChip}
          />
          <ChoiceChip
            label={`History (${historyAlerts.length})`}
            selected={tab === 'history'}
            onPress={() => setTab('history')}
            size="md"
            style={styles.tabChip}
          />
        </ButtonGroup>

        <View style={styles.prefsSummaryRow}>
          <Text style={styles.prefsSummaryText}>
            Subscribed:{' '}
            {
              [
                alertPreferences.heatwave,
                alertPreferences.heavyRainfall,
                alertPreferences.poorAqi,
                alertPreferences.extremeUv,
                alertPreferences.waterlogging,
                alertPreferences.thunderstorm,
              ].filter(Boolean).length
            }
            /6 alert categories • AQI threshold {alertPreferences.aqiThreshold}
          </Text>
          <ChoiceChip
            label="Preferences"
            leftIcon="sliders"
            size="sm"
            onPress={openPreferencesSheet}
          />
        </View>

        {telemetryMeta ? (
          <AppCard variant="tinted" style={styles.telemetryCard}>
            <View style={styles.telemetryBadgeRow}>
              <StatusBadge
                label={
                  telemetryMeta.weatherStatus === 'unavailable'
                    ? 'Weather Unavailable'
                    : telemetryMeta.weatherIsStale || telemetryMeta.weatherStatus === 'cached'
                      ? 'Weather Cached/Stale'
                      : telemetryMeta.weatherStatus === 'mock_fallback'
                        ? 'Weather Fallback'
                        : 'Weather Live'
                }
                tone={
                  telemetryMeta.weatherStatus === 'unavailable' ||
                  telemetryMeta.weatherStatus === 'mock_fallback'
                    ? 'danger'
                    : telemetryMeta.weatherIsStale || telemetryMeta.weatherStatus === 'cached'
                      ? 'warning'
                      : 'success'
                }
              />
              <StatusBadge
                label={
                  telemetryMeta.airQualityIsMockFallback
                    ? 'AQI Unavailable/Fallback'
                    : telemetryMeta.airQualityIsOfficial
                      ? 'AQI Official Station'
                      : 'AQI Modeled'
                }
                tone={
                  telemetryMeta.airQualityIsMockFallback
                    ? 'danger'
                    : telemetryMeta.airQualityIsOfficial
                      ? 'success'
                      : 'info'
                }
              />
            </View>
            {telemetryMeta.weatherReason ? (
              <Text style={styles.telemetryNote}>{telemetryMeta.weatherReason}</Text>
            ) : null}
          </AppCard>
        ) : null}

        {loading ? (
          <SkeletonList count={3} />
        ) : error ? (
          <ErrorState
            title="Couldn't load alerts"
            message={error}
            onRetry={loadAlerts}
          />
        ) : list.length === 0 ? (
          <EmptyState
            icon="shield-check"
            title={
              tab === 'active'
                ? 'No Active Environmental Alerts'
                : 'No Historical Alerts Recorded'
            }
            description={`Current weather, AQI, and waterlogging levels for ${selectedCity.name} are below alert thresholds.`}
            actionLabel="Refresh Alerts"
            onActionPress={loadAlerts}
          />
        ) : (
          list.map((alert) => {
            const color = SEVERITY_COLOR[alert.severity] || theme.colors.primary;
            return (
              <AppCard
                key={alert._id}
                style={[styles.card, styles.alertBorder, { borderLeftColor: color }]}
              >
                <View style={styles.badgeRow}>
                  <StatusBadge
                    label={`${alert.severity.toUpperCase()} • ${alert.category.toUpperCase()}`}
                    colorHex={color}
                  />
                  <Text style={styles.verifText}>
                    {alert.verificationStatus === 'official'
                      ? 'OFFICIAL'
                      : 'THRESHOLD ADVISORY'}
                  </Text>
                </View>

                <Text style={styles.alertTitle}>{alert.title}</Text>
                <Text style={styles.alertDesc}>{alert.description}</Text>

                {alert.precautions?.length > 0 ? (
                  <View style={styles.precautionsBox}>
                    <Text style={styles.precTitle}>Recommended Precautions</Text>
                    {alert.precautions.map((p, i) => (
                      <View key={i} style={styles.precRow}>
                        <AppIcon name="check" size={12} color={theme.colors.primary} />
                        <Text style={styles.precItem}>{p}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}

                <Text style={styles.metaText}>
                  Source: {alert.source} • Expires: {new Date(alert.expiresAt).toLocaleString()}
                </Text>
              </AppCard>
            );
          })
        )}
      </View>

      <BottomSheet
        visible={prefsModalVisible}
        onClose={() => setPrefsModalVisible(false)}
        title="Alert Subscriptions"
        subtitle="Sync environmental alert preferences across devices"
      >
        <Text style={styles.prefGroupLabel}>Alert Categories</Text>
        <View style={styles.prefChipsWrap}>
          {(
            [
              ['heatwave', 'Heatwave'],
              ['heavyRainfall', 'Heavy Rainfall'],
              ['poorAqi', 'Poor AQI'],
              ['extremeUv', 'Extreme UV'],
              ['waterlogging', 'Waterlogging'],
              ['thunderstorm', 'Thunderstorm'],
            ] as const
          ).map(([key, label]) => (
            <ChoiceChip
              key={key}
              label={label}
              selected={draftPrefs[key]}
              size="sm"
              onPress={() =>
                setDraftPrefs((prev) => ({ ...prev, [key]: !prev[key] }))
              }
            />
          ))}
        </View>

        <Text style={styles.prefGroupLabel}>Poor AQI Alert Threshold</Text>
        <View style={styles.prefChipsWrap}>
          {[100, 150, 200, 300].map((threshold) => (
            <ChoiceChip
              key={threshold}
              label={`AQI ≥ ${threshold}`}
              selected={draftPrefs.aqiThreshold === threshold}
              size="sm"
              onPress={() =>
                setDraftPrefs((prev) => ({ ...prev, aqiThreshold: threshold }))
              }
            />
          ))}
        </View>

        <ButtonGroup>
          <AppButton
            label="Cancel"
            variant="secondary"
            size="md"
            onPress={() => setPrefsModalVisible(false)}
            disabled={savingPrefs}
          />
          <AppButton
            label="Save Preferences"
            loadingLabel="Saving..."
            variant="primary"
            size="md"
            loading={savingPrefs}
            disabled={savingPrefs}
            onPress={handleSavePrefs}
          />
        </ButtonGroup>
      </BottomSheet>
    </Screen>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    contentWrap: {
      padding: theme.spacing.md,
    },
    tabRow: {
      marginBottom: theme.spacing.md,
    },
    tabChip: {
      flex: 1,
      borderRadius: theme.radius.md,
    },
    card: {
      marginBottom: theme.spacing.md,
      padding: theme.spacing.md,
    },
    telemetryCard: {
      marginBottom: theme.spacing.md,
      padding: theme.spacing.sm,
    },
    telemetryBadgeRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
    },
    telemetryNote: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
      marginTop: 6,
    },
    alertBorder: {
      borderLeftWidth: 4,
    },
    badgeRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: theme.spacing.sm,
      gap: theme.spacing.sm,
      flexWrap: 'wrap',
    },
    verifText: {
      fontSize: 11,
      color: theme.colors.textTertiary,
      fontWeight: theme.typography.fontWeights.semibold,
    },
    alertTitle: {
      fontSize: theme.typography.fontSizes.md,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
      marginBottom: 4,
    },
    alertDesc: {
      fontSize: theme.typography.fontSizes.sm,
      color: theme.colors.textSecondary,
      lineHeight: 20,
      marginBottom: theme.spacing.sm,
    },
    precautionsBox: {
      backgroundColor: theme.colors.surfaceMuted,
      padding: theme.spacing.sm,
      borderRadius: theme.radius.md,
      marginBottom: theme.spacing.sm,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    precTitle: {
      fontSize: theme.typography.fontSizes.xs,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
      marginBottom: 6,
    },
    precRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 6,
      marginBottom: 4,
    },
    precItem: {
      flex: 1,
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
      lineHeight: 17,
    },
    metaText: {
      fontSize: 11,
      color: theme.colors.textTertiary,
    },
    prefsSummaryRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: theme.spacing.md,
      gap: theme.spacing.sm,
    },
    prefsSummaryText: {
      flex: 1,
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
    },
    prefGroupLabel: {
      fontSize: theme.typography.fontSizes.xs,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.textSecondary,
      textTransform: 'uppercase',
      marginBottom: theme.spacing.sm,
      marginTop: theme.spacing.sm,
    },
    prefChipsWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginBottom: theme.spacing.md,
    },
  });
