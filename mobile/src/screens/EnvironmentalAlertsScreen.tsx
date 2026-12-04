import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import Screen from '../components/Screen/Screen';
import Header from '../components/Header/Header';
import AppCard from '../components/Card/AppCard';
import AppIcon from '../components/Icon/AppIcon';
import IconButton from '../components/Button/IconButton';
import { SkeletonList } from '../components/Feedback/SkeletonLoader';
import EmptyState from '../components/Feedback/EmptyState';
import { StatusBadge } from '../components/Status/StatusIndicator';
import { useTheme } from '../context/ThemeContext';
import type { ThemeTokens } from '../theme/themes';
import { useCity } from '../context/CityContext';
import { getAlertHistoryRequest, getAlertsRequest } from '../api/environment';
import type { EnvironmentalAlertItem } from '../types/environment';

type Props = NativeStackScreenProps<RootStackParamList, 'EnvironmentalAlerts'>;

const SEVERITY_COLOR: Record<string, string> = {
  extreme: '#EF4444',
  severe: '#F97316',
  moderate: '#EAB308',
  advisory: '#38BDF8',
};

export default function EnvironmentalAlertsScreen({ navigation }: Props) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { selectedCity } = useCity();

  const [tab, setTab] = useState<'active' | 'history'>('active');
  const [activeAlerts, setActiveAlerts] = useState<EnvironmentalAlertItem[]>([]);
  const [historyAlerts, setHistoryAlerts] = useState<EnvironmentalAlertItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadAlerts = useCallback(async () => {
    setLoading(true);
    try {
      const [activeRes, histRes] = await Promise.all([
        getAlertsRequest({ slug: selectedCity.slug }),
        getAlertHistoryRequest({ slug: selectedCity.slug, limit: 30 }),
      ]);
      if (activeRes.success && 'data' in activeRes) {
        setActiveAlerts(activeRes.data.activeAlerts);
      }
      if (histRes.success && 'data' in histRes) {
        setHistoryAlerts(histRes.data.alerts);
      }
    } catch {
      // handled in UI
    } finally {
      setLoading(false);
    }
  }, [selectedCity.slug]);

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
          <IconButton
            icon="refresh-cw"
            onPress={loadAlerts}
            accessibilityLabel="Refresh alerts"
            size="sm"
            variant="surface"
          />
        }
      />

      <View style={styles.contentWrap}>
        <View style={styles.tabRow}>
          <Pressable
            onPress={() => setTab('active')}
            style={[styles.tabBtn, tab === 'active' && styles.tabBtnActive]}
          >
            <Text style={[styles.tabText, tab === 'active' && styles.tabTextActive]}>
              Active ({activeAlerts.length})
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setTab('history')}
            style={[styles.tabBtn, tab === 'history' && styles.tabBtnActive]}
          >
            <Text style={[styles.tabText, tab === 'history' && styles.tabTextActive]}>
              History ({historyAlerts.length})
            </Text>
          </Pressable>
        </View>

        {loading ? (
          <SkeletonList count={3} />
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
    </Screen>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    contentWrap: {
      padding: theme.spacing.md,
    },
    tabRow: {
      flexDirection: 'row',
      backgroundColor: theme.colors.surface,
      borderWidth: 1,
      borderColor: theme.colors.border,
      borderRadius: theme.radius.md,
      padding: 4,
      gap: 4,
      marginBottom: theme.spacing.md,
    },
    tabBtn: {
      flex: 1,
      paddingVertical: 10,
      alignItems: 'center',
      borderRadius: theme.radius.sm,
    },
    tabBtnActive: {
      backgroundColor: theme.colors.primarySoft,
    },
    tabText: {
      fontSize: theme.typography.fontSizes.sm,
      color: theme.colors.textSecondary,
      fontWeight: theme.typography.fontWeights.semibold,
    },
    tabTextActive: {
      color: theme.colors.primary,
    },
    card: {
      marginBottom: theme.spacing.md,
      padding: theme.spacing.md,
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
  });
