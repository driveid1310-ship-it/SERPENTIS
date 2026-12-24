import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, FlatList } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import Screen from '../components/Screen/Screen';
import Header from '../components/Header/Header';
import AppCard from '../components/Card/AppCard';
import AppIcon from '../components/Icon/AppIcon';
import { SkeletonList } from '../components/Feedback/SkeletonLoader';
import EmptyState from '../components/Feedback/EmptyState';
import ErrorState from '../components/Feedback/ErrorState';
import { StatusBadge, type StatusTone } from '../components/Status/StatusIndicator';
import { useTheme } from '../context/ThemeContext';
import type { ThemeTokens } from '../theme/themes';
import { getMyContributionsRequest } from '../api/users';
import { getApiErrorMessage } from '../config/axios';

type Props = NativeStackScreenProps<RootStackParamList, 'ContributionHistory'>;

const STATUS_TONE_MAP: Record<string, StatusTone> = {
  pending: 'warning',
  'in-progress': 'info',
  resolved: 'success',
  rejected: 'danger',
};

export default function ContributionHistoryScreen({ navigation }: Props) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [contributions, setContributions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadContributions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getMyContributionsRequest();
      if (res.success && 'data' in res) {
        setContributions(res.data.contributions);
      } else {
        setError(res.message || 'Unable to load contribution history.');
      }
    } catch (err) {
      setError(
        getApiErrorMessage(err, 'Could not load contribution history right now.'),
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadContributions();
  }, [loadContributions]);

  const renderItem = ({ item }: { item: any }) => {
    const isReport = item.type === 'REPORT';
    const targetReportId =
      typeof item.reportId === 'string' && item.reportId.trim()
        ? item.reportId.trim()
        : isReport && item.id
          ? String(item.id)
          : null;
    return (
      <AppCard
        style={styles.card}
        onPress={
          targetReportId
            ? () => navigation.navigate('ReportDetails', { reportId: targetReportId })
            : undefined
        }
      >
        <View style={styles.row}>
          <View
            style={[
              styles.iconContainer,
              {
                backgroundColor: isReport
                  ? theme.colors.primarySoft
                  : theme.colors.infoSoft,
              },
            ]}
          >
            <AppIcon
              name={isReport ? 'file-text' : 'message-square'}
              size="sm"
              color={isReport ? theme.colors.primary : theme.colors.info}
            />
          </View>
          <View style={styles.infoContainer}>
            <Text style={styles.title} numberOfLines={2}>
              {item.title}
            </Text>
            <View style={styles.metaRow}>
              <Text style={styles.date}>
                {new Date(item.date).toLocaleDateString()}
              </Text>
              {isReport && item.status ? (
                <StatusBadge
                  label={String(item.status).toUpperCase()}
                  tone={STATUS_TONE_MAP[item.status] || 'neutral'}
                />
              ) : (
                <StatusBadge label="COMMENT" tone="info" />
              )}
            </View>
          </View>
        </View>
      </AppCard>
    );
  };

  return (
    <Screen keyboardAvoiding={false}>
      <Header
        title="Contribution History"
        subtitle="Your civic reports & comments"
        onBackPress={() => navigation.goBack()}
      />
      <View style={styles.content}>
        {loading ? (
          <SkeletonList count={4} />
        ) : error ? (
          <ErrorState
            title="Couldn't load contributions"
            message={error}
            onRetry={loadContributions}
          />
        ) : (
          <FlatList
            data={contributions}
            keyExtractor={(item) => item.id}
            renderItem={renderItem}
            contentContainerStyle={styles.list}
            showsVerticalScrollIndicator={false}
            ListEmptyComponent={
              <EmptyState
                icon="file-text"
                title="No contributions yet"
                description="Your submitted civic reports and neighborhood comments will appear here."
              />
            }
          />
        )}
      </View>
    </Screen>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    content: {
      flex: 1,
      padding: theme.spacing.md,
    },
    list: {
      paddingBottom: theme.spacing.xl,
      gap: theme.spacing.sm,
    },
    card: {
      padding: theme.spacing.md,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
    iconContainer: {
      width: 40,
      height: 40,
      borderRadius: theme.radius.md,
      alignItems: 'center',
      justifyContent: 'center',
    },
    infoContainer: {
      flex: 1,
    },
    title: {
      fontSize: theme.typography.fontSizes.sm,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
    },
    metaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
      marginTop: 6,
    },
    date: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
    },
  });
