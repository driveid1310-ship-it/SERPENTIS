import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, FlatList } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import Screen from '../components/Screen/Screen';
import Header from '../components/Header/Header';
import AppCard from '../components/Card/AppCard';
import SafeImage from '../components/Media/SafeImage';
import { SkeletonList } from '../components/Feedback/SkeletonLoader';
import EmptyState from '../components/Feedback/EmptyState';
import { StatusBadge } from '../components/Status/StatusIndicator';
import { useTheme } from '../context/ThemeContext';
import type { ThemeTokens } from '../theme/themes';
import { getLeaderboardRequest } from '../api/users';
import { useAuth } from '../hooks/useAuth';
import type { AppIconName } from '../components/Icon/AppIcon';

type Props = NativeStackScreenProps<RootStackParamList, 'Leaderboard'>;

const getRankMeta = (
  trustScore: number,
): { label: string; icon: AppIconName } => {
  if (trustScore >= 500) return { label: 'City Champion', icon: 'trophy' };
  if (trustScore >= 250) return { label: 'Community Guardian', icon: 'shield' };
  if (trustScore >= 100) return { label: 'Active Guardian', icon: 'star' };
  return { label: 'Contributor', icon: 'award' };
};

export default function LeaderboardScreen({ navigation }: Props) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { user } = useAuth();
  const [leaderboard, setLeaderboard] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let isActive = true;
    getLeaderboardRequest()
      .then((res) => {
        if (isActive) {
          if (res.success && 'data' in res) {
            setLeaderboard(res.data.leaderboard);
          }
          setLoading(false);
        }
      })
      .catch(() => {
        if (isActive) setLoading(false);
      });
    return () => {
      isActive = false;
    };
  }, []);

  const renderItem = ({ item, index }: { item: any; index: number }) => {
    const isMe = item._id === user?.id;
    const isTop3 = index < 3;
    const rankMeta = getRankMeta(item.trustScore);
    const medalColor =
      index === 0
        ? '#F59E0B'
        : index === 1
          ? '#94A3B8'
          : index === 2
            ? '#D97706'
            : theme.colors.textSecondary;

    return (
      <AppCard style={[styles.card, isMe && styles.myCard]}>
        <View style={styles.row}>
          <View
            style={[
              styles.rankContainer,
              isTop3 && { backgroundColor: `${medalColor}20` },
            ]}
          >
            <Text
              style={[
                styles.rankText,
                isTop3 && { color: medalColor },
              ]}
            >
              #{item.rank}
            </Text>
          </View>

          <View style={styles.avatar}>
            <SafeImage
              uri={item.profilePicture}
              containerStyle={styles.avatarImage}
              showLoading={false}
              accessibilityLabel={`${item.fullName} avatar`}
              fallback={
                <Text style={styles.avatarInitial}>
                  {item.fullName.charAt(0).toUpperCase()}
                </Text>
              }
            />
          </View>

          <View style={styles.infoContainer}>
            <View style={styles.nameRow}>
              <Text style={styles.name} numberOfLines={1}>
                {item.fullName}
              </Text>
              {isMe ? <StatusBadge label="You" tone="primary" /> : null}
            </View>
            <View style={styles.rankBadgeWrap}>
              <StatusBadge
                label={rankMeta.label}
                icon={rankMeta.icon}
                tone="info"
              />
            </View>
            <Text style={styles.stats}>
              {item.trustScore} Trust • {item.resolvedReports} Resolved
            </Text>
          </View>
        </View>
      </AppCard>
    );
  };

  return (
    <Screen keyboardAvoiding={false}>
      <Header
        title="Leaderboard"
        subtitle="Top Civic Guardians"
        onBackPress={() => navigation.goBack()}
      />
      <View style={styles.content}>
        {loading ? (
          <SkeletonList count={5} />
        ) : (
          <FlatList
            data={leaderboard}
            keyExtractor={(item) => item._id}
            renderItem={renderItem}
            contentContainerStyle={styles.list}
            showsVerticalScrollIndicator={false}
            ListEmptyComponent={
              <EmptyState
                icon="trophy"
                title="No rankings yet"
                description="Community members appear on the leaderboard as verified reports are resolved."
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
    myCard: {
      borderColor: theme.colors.primary,
      borderWidth: 1.5,
      backgroundColor: theme.colors.primarySoft,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
    rankContainer: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: theme.colors.surfaceMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    rankText: {
      fontSize: theme.typography.fontSizes.sm,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.textSecondary,
    },
    avatar: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: theme.colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    avatarImage: {
      width: '100%',
      height: '100%',
    },
    avatarInitial: {
      fontSize: theme.typography.fontSizes.md,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.primary,
    },
    infoContainer: {
      flex: 1,
    },
    nameRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginBottom: 4,
    },
    name: {
      fontSize: theme.typography.fontSizes.md,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
      flexShrink: 1,
    },
    rankBadgeWrap: {
      marginBottom: 4,
    },
    stats: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
    },
  });
