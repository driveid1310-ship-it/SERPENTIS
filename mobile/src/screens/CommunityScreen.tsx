import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import Screen from '../components/Screen/Screen';
import Header from '../components/Header/Header';
import AppCard from '../components/Card/AppCard';
import AppButton from '../components/Button/AppButton';
import AppInput from '../components/Input/AppInput';
import AppIcon from '../components/Icon/AppIcon';
import { SkeletonList } from '../components/Feedback/SkeletonLoader';
import EmptyState from '../components/Feedback/EmptyState';
import ErrorState from '../components/Feedback/ErrorState';
import { StatusBadge } from '../components/Status/StatusIndicator';
import { useTheme } from '../context/ThemeContext';
import type { ThemeTokens } from '../theme/themes';
import { getGroupsRequest, type Group } from '../api/groups';

type Props = NativeStackScreenProps<RootStackParamList, 'Community'>;

export default function CommunityScreen({ navigation }: Props) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const fetchGroups = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await getGroupsRequest(undefined, search);
      setGroups(data);
    } catch {
      setError('Failed to load groups. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [search]);

  useFocusEffect(
    useCallback(() => {
      fetchGroups();
    }, [fetchGroups]),
  );

  return (
    <Screen keyboardAvoiding={false}>
      <Header
        title="Community"
        subtitle="Collaborate with neighborhood groups"
        onBackPress={() => navigation.goBack()}
        rightSlot={
          <AppButton
            label="New"
            onPress={() => navigation.navigate('CreateGroup')}
            size="sm"
            fullWidth={false}
            leftIcon={<AppIcon name="plus" size="xs" color={theme.colors.onPrimary} />}
          />
        }
      />
      <View style={styles.content}>
        <AppInput
          placeholder="Search civic groups..."
          value={search}
          onChangeText={setSearch}
          onSubmitEditing={fetchGroups}
          returnKeyType="search"
          leftIcon={<AppIcon name="search" size="sm" color={theme.colors.textTertiary} />}
          containerStyle={styles.searchContainer}
        />

        {loading ? (
          <SkeletonList count={4} />
        ) : error ? (
          <View style={styles.centerContainer}>
            <ErrorState message={error} onRetry={fetchGroups} />
          </View>
        ) : groups.length === 0 ? (
          <View style={styles.centerContainer}>
            <EmptyState
              icon="users"
              title="No community groups found"
              description="Start a neighborhood group to coordinate cleanups, monitoring, and local action."
              actionLabel="Create Group"
              onActionPress={() => navigation.navigate('CreateGroup')}
            />
          </View>
        ) : (
          <FlatList
            data={groups}
            keyExtractor={(item) => item._id}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            renderItem={({ item }) => (
              <AppCard
                onPress={() =>
                  navigation.navigate('GroupDetails', { groupId: item._id })
                }
                style={styles.groupCard}
              >
                <View style={styles.groupHeaderRow}>
                  <View style={styles.groupIconBox}>
                    <AppIcon name="users" size="md" color={theme.colors.primary} />
                  </View>
                  <View style={styles.groupHeaderText}>
                    <Text style={styles.groupName} numberOfLines={1}>
                      {item.name}
                    </Text>
                    <View style={styles.metaBadges}>
                      <StatusBadge label={item.category} tone="primary" />
                      <Text style={styles.memberCount}>
                        {item.memberCount} member{item.memberCount === 1 ? '' : 's'}
                      </Text>
                    </View>
                  </View>
                  <AppIcon
                    name="chevron-right"
                    size="sm"
                    color={theme.colors.textTertiary}
                  />
                </View>
                <Text style={styles.groupDesc} numberOfLines={2}>
                  {item.description}
                </Text>
              </AppCard>
            )}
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
      paddingHorizontal: theme.spacing.md,
      paddingTop: theme.spacing.md,
    },
    searchContainer: {
      marginBottom: theme.spacing.md,
    },
    centerContainer: {
      flex: 1,
      justifyContent: 'center',
    },
    listContent: {
      gap: theme.spacing.sm,
      paddingBottom: theme.spacing.xl,
    },
    groupCard: {
      padding: theme.spacing.md,
    },
    groupHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
    groupIconBox: {
      width: 42,
      height: 42,
      borderRadius: theme.radius.md,
      backgroundColor: theme.colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    groupHeaderText: {
      flex: 1,
      gap: 4,
    },
    groupName: {
      fontSize: theme.typography.fontSizes.md,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
    },
    metaBadges: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
    memberCount: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
    },
    groupDesc: {
      fontSize: theme.typography.fontSizes.sm,
      color: theme.colors.textSecondary,
      marginTop: theme.spacing.sm,
      lineHeight: 20,
    },
  });
