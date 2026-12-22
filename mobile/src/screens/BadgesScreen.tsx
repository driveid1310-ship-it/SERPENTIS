import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import Screen from '../components/Screen/Screen';
import Header from '../components/Header/Header';
import AppCard from '../components/Card/AppCard';
import AppIcon from '../components/Icon/AppIcon';
import { SkeletonList } from '../components/Feedback/SkeletonLoader';
import EmptyState from '../components/Feedback/EmptyState';
import ErrorState from '../components/Feedback/ErrorState';
import { StatusBadge } from '../components/Status/StatusIndicator';
import { useTheme } from '../context/ThemeContext';
import type { ThemeTokens } from '../theme/themes';
import { getMyBadgesRequest } from '../api/users';
import { getApiErrorMessage } from '../config/axios';

type Props = NativeStackScreenProps<RootStackParamList, 'Badges'>;

export default function BadgesScreen({ navigation }: Props) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [badges, setBadges] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadBadges = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getMyBadgesRequest();
      if (res.success && 'data' in res) {
        setBadges(res.data.badges);
      } else {
        setError('Unable to load your badges.');
      }
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not load badges right now.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBadges();
  }, [loadBadges]);

  return (
    <Screen keyboardAvoiding={false}>
      <Header
        title="Medals & Badges"
        subtitle="Your civic achievements"
        onBackPress={() => navigation.goBack()}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {loading ? (
          <SkeletonList count={4} />
        ) : error ? (
          <ErrorState
            title="Couldn't load badges"
            message={error}
            onRetry={loadBadges}
          />
        ) : badges.length === 0 ? (
          <EmptyState
            icon="award"
            title="No badges available yet"
            description="Contribute verified civic reports and participate in community discussions to unlock badges."
          />
        ) : (
          <View style={styles.grid}>
            {badges.map((badge) => (
              <AppCard
                key={badge.id}
                style={[styles.card, !badge.earned && styles.cardLocked]}
              >
                <View
                  style={[
                    styles.iconContainer,
                    !badge.earned && styles.iconLocked,
                  ]}
                >
                  <AppIcon
                    name={badge.earned ? 'award' : 'lock'}
                    size="lg"
                    color={
                      badge.earned
                        ? theme.colors.primary
                        : theme.colors.textTertiary
                    }
                  />
                </View>
                <Text style={[styles.name, !badge.earned && styles.textLocked]}>
                  {badge.name}
                </Text>
                <Text style={styles.description}>{badge.description}</Text>
                <View style={styles.reqContainer}>
                  <StatusBadge
                    label={badge.earned ? 'Earned' : badge.requirement}
                    tone={badge.earned ? 'success' : 'neutral'}
                    icon={badge.earned ? 'check' : 'lock'}
                  />
                </View>
              </AppCard>
            ))}
          </View>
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
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
    },
    card: {
      width: '48.5%',
      padding: theme.spacing.md,
      marginBottom: theme.spacing.sm,
      alignItems: 'center',
    },
    cardLocked: {
      opacity: 0.72,
    },
    iconContainer: {
      width: 56,
      height: 56,
      borderRadius: 28,
      backgroundColor: theme.colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: theme.spacing.sm,
    },
    iconLocked: {
      backgroundColor: theme.colors.surfaceMuted,
    },
    name: {
      fontSize: theme.typography.fontSizes.sm,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
      textAlign: 'center',
      marginBottom: 4,
    },
    textLocked: {
      color: theme.colors.textSecondary,
    },
    description: {
      fontSize: 11,
      color: theme.colors.textSecondary,
      textAlign: 'center',
      lineHeight: 16,
      marginBottom: theme.spacing.sm,
    },
    reqContainer: {
      marginTop: 'auto',
      paddingTop: theme.spacing.sm,
      borderTopWidth: 1,
      borderColor: theme.colors.border,
      width: '100%',
      alignItems: 'center',
    },
  });
