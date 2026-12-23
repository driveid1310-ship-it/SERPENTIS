import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import Screen from '../components/Screen/Screen';
import Header from '../components/Header/Header';
import AppCard from '../components/Card/AppCard';
import AppButton from '../components/Button/AppButton';
import { ButtonGroup } from '../components/Button/ButtonGroup';
import AppIcon from '../components/Icon/AppIcon';
import ConfirmDialog from '../components/Dialog/ConfirmDialog';
import ErrorState from '../components/Feedback/ErrorState';
import { SkeletonList } from '../components/Feedback/SkeletonLoader';
import { StatusBadge } from '../components/Status/StatusIndicator';
import { useTheme } from '../context/ThemeContext';
import type { ThemeTokens } from '../theme/themes';
import { getApiErrorMessage } from '../config/axios';
import {
  getGroupDetailsRequest,
  joinGroupRequest,
  leaveGroupRequest,
  type Group,
} from '../api/groups';

type Props = NativeStackScreenProps<RootStackParamList, 'GroupDetails'>;

export default function GroupDetailsScreen({ navigation, route }: Props) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { groupId } = route.params;
  const [group, setGroup] = useState<Group | null>(null);
  const [membership, setMembership] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [leaveDialogOpen, setLeaveDialogOpen] = useState(false);

  const fetchDetails = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await getGroupDetailsRequest(groupId);
      setGroup(data.group);
      setMembership(data.membership);
    } catch (err) {
      setError(
        getApiErrorMessage(err, 'Failed to load group details. Please try again.'),
      );
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useEffect(() => {
    fetchDetails();
  }, [fetchDetails]);

  const handleJoin = async () => {
    try {
      setActionLoading(true);
      await joinGroupRequest(groupId);
      fetchDetails();
    } catch {
      Alert.alert('Error', 'Failed to join group.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleLeaveConfirmed = async () => {
    try {
      setActionLoading(true);
      await leaveGroupRequest(groupId);
      setLeaveDialogOpen(false);
      fetchDetails();
    } catch {
      Alert.alert('Error', 'Failed to leave group.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleOpenChat = () => {
    navigation.navigate('GroupChat', {
      groupId,
      groupName: group?.name || 'Chat',
    });
  };

  if (loading) {
    return (
      <Screen scrollable={false} padded>
        <Header title="Group Details" onBackPress={() => navigation.goBack()} />
        <View style={styles.loaderWrap}>
          <SkeletonList count={2} />
        </View>
      </Screen>
    );
  }

  if (error || !group) {
    return (
      <Screen scrollable={false} padded>
        <Header title="Group Details" onBackPress={() => navigation.goBack()} />
        <View style={styles.loaderWrap}>
          <ErrorState
            title="Couldn't load group"
            message={error ?? 'This community group could not be loaded.'}
            onRetry={fetchDetails}
          />
        </View>
      </Screen>
    );
  }

  return (
    <Screen scrollable padded>
      <Header title="Group Details" onBackPress={() => navigation.goBack()} />

      <AppCard elevation="md" style={styles.heroCard}>
        <View style={styles.iconCircle}>
          <AppIcon name="users" size="lg" color={theme.colors.primary} />
        </View>
        <Text style={styles.title}>{group.name}</Text>
        <View style={styles.badgeRow}>
          <StatusBadge label={group.category} tone="primary" />
          <StatusBadge
            label={`${group.memberCount} Member${group.memberCount === 1 ? '' : 's'}`}
            tone="info"
          />
          {membership ? (
            <StatusBadge label="Joined" tone="success" icon="check" />
          ) : null}
        </View>
        <Text style={styles.desc}>{group.description}</Text>
      </AppCard>

      <View style={styles.actions}>
        {membership ? (
          <ButtonGroup direction="column" spacing="md">
            <AppButton
              label="Open Group Chat"
              onPress={handleOpenChat}
              size="lg"
              leftIcon={<AppIcon name="message-square" size="sm" color={theme.colors.onPrimary} />}
            />
            <AppButton
              label="Leave Group"
              onPress={() => setLeaveDialogOpen(true)}
              variant="destructive"
              size="md"
              disabled={actionLoading}
              leftIcon={<AppIcon name="log-out" size="xs" color={theme.colors.error} />}
            />
          </ButtonGroup>
        ) : (
          <AppButton
            label="Join Group"
            onPress={handleJoin}
            size="lg"
            loading={actionLoading}
            loadingLabel="Joining..."
            disabled={actionLoading}
          />
        )}
      </View>

      <ConfirmDialog
        visible={leaveDialogOpen}
        title="Leave Group?"
        message={`You will no longer receive live messages from ${group.name}.`}
        confirmLabel="Leave Group"
        destructive
        loading={actionLoading}
        onConfirm={handleLeaveConfirmed}
        onCancel={() => setLeaveDialogOpen(false)}
      />
    </Screen>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    loaderWrap: {
      marginTop: theme.spacing.md,
    },
    heroCard: {
      marginTop: theme.spacing.md,
      padding: theme.spacing.lg,
      alignItems: 'center',
    },
    iconCircle: {
      width: 60,
      height: 60,
      borderRadius: 30,
      backgroundColor: theme.colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: theme.spacing.md,
    },
    title: {
      fontSize: theme.typography.h2,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
      textAlign: 'center',
      marginBottom: theme.spacing.sm,
    },
    badgeRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'center',
      gap: theme.spacing.xs,
      marginBottom: theme.spacing.md,
    },
    desc: {
      fontSize: theme.typography.fontSizes.md,
      color: theme.colors.textSecondary,
      lineHeight: 22,
      textAlign: 'center',
    },
    actions: {
      marginTop: theme.spacing.lg,
      gap: theme.spacing.sm,
    },
  });
