import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, StyleSheet, Pressable, Alert } from 'react-native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import Screen from '../components/Screen/Screen';
import Header from '../components/Header/Header';
import AppCard from '../components/Card/AppCard';
import AppButton from '../components/Button/AppButton';
import AppIcon, { type AppIconName } from '../components/Icon/AppIcon';
import ConfirmDialog from '../components/Dialog/ConfirmDialog';
import SafeImage from '../components/Media/SafeImage';
import { SectionHeader, StatusBadge } from '../components/Status/StatusIndicator';
import { useAuth } from '../hooks/useAuth';
import { normalizeTrustScore } from '../types/user';
import { useTheme } from '../context/ThemeContext';
import type { ThemeTokens } from '../theme/themes';

type ProfileScreenNavigationProp = NativeStackNavigationProp<
  RootStackParamList,
  'Profile'
>;

interface ProfileScreenProps {
  navigation: ProfileScreenNavigationProp;
}

interface ActionRowItem {
  key: string;
  label: string;
  description: string;
  icon: AppIconName;
  route: keyof RootStackParamList;
}

const CIVIC_ACTIONS: ActionRowItem[] = [
  {
    key: 'leaderboard',
    label: 'Leaderboard & Trust Score',
    description: 'View your trust score and community rank',
    icon: 'trophy',
    route: 'Leaderboard',
  },
  {
    key: 'contributions',
    label: 'Contribution History',
    description: 'View your reports and comments',
    icon: 'file-text',
    route: 'ContributionHistory',
  },
  {
    key: 'badges',
    label: 'Medals & Badges',
    description: 'View your earned civic achievements',
    icon: 'award',
    route: 'Badges',
  },
];

const SETTINGS_ACTIONS: ActionRowItem[] = [
  {
    key: 'theme',
    label: 'Appearance',
    description: 'Switch between Midnight & Daylight themes',
    icon: 'palette',
    route: 'Theme',
  },
  {
    key: 'edit-profile',
    label: 'Edit Profile',
    description: 'Update your display name & photo',
    icon: 'user',
    route: 'EditProfile',
  },
  {
    key: 'notification-preferences',
    label: 'Notifications',
    description: 'View alerts and system updates',
    icon: 'bell',
    route: 'Notifications',
  },
  {
    key: 'privacy-security',
    label: 'Privacy & Security',
    description: 'Password recovery and account access',
    icon: 'lock',
    route: 'PrivacySecurity',
  },
  {
    key: 'help-support',
    label: 'Help & Support',
    description: 'Guidance for using SERPENTIS',
    icon: 'help-circle',
    route: 'HelpSupport',
  },
];

function formatMemberSince(isoDate: string | undefined): string {
  if (!isoDate) return 'Unknown';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return 'Unknown';
  return parsed.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
  });
}

export default function ProfileScreen({ navigation }: ProfileScreenProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { user, logout } = useAuth();
  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const fullName = user?.fullName ?? 'Citizen';
  const email = user?.email ?? 'No email on file';
  const initial = fullName.charAt(0).toUpperCase() || 'C';
  const memberSince = useMemo(
    () => formatMemberSince(user?.createdAt),
    [user?.createdAt],
  );

  const handleBackPress = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleConfirmLogout = useCallback(async () => {
    setIsLoggingOut(true);
    try {
      await logout();
      setLogoutDialogOpen(false);
      navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
    } catch {
      Alert.alert(
        'Unable to log out',
        'Something went wrong. Please try again.',
      );
    } finally {
      setIsLoggingOut(false);
    }
  }, [logout, navigation]);

  return (
    <Screen scrollable keyboardAvoiding={false}>
      <Header title="Profile" onBackPress={handleBackPress} />

      <View style={styles.contentWrap}>
        <AppCard elevation="md" style={styles.identityCard}>
          <View style={styles.avatarCircle}>
            <SafeImage
              uri={user?.profilePicture}
              containerStyle={styles.avatarImage}
              showLoading={false}
              accessibilityLabel={`${fullName} profile photo`}
              fallback={<Text style={styles.avatarInitial}>{initial}</Text>}
            />
          </View>
          <Text style={styles.name}>{fullName}</Text>
          <Text style={styles.email}>{email}</Text>
          <View style={styles.badgeWrap}>
            <StatusBadge
              label={`Trust Score: ${normalizeTrustScore(user?.trustScore)}/100`}
              tone="primary"
              icon="shield-check"
              size="md"
            />
            {typeof user?.reputationPoints === 'number' ? (
              <StatusBadge
                label={`Reputation: ${user.reputationPoints} pts`}
                tone="info"
                icon="award"
                size="md"
              />
            ) : null}
          </View>
        </AppCard>

        <SectionHeader title="Account Info" style={styles.sectionHeader} />
        <AppCard elevation="sm" style={styles.infoCard}>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Full Name</Text>
            <Text style={styles.infoValue} numberOfLines={1}>
              {fullName}
            </Text>
          </View>
          <View style={styles.infoDivider} />
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Email</Text>
            <Text style={styles.infoValue} numberOfLines={1}>
              {email}
            </Text>
          </View>
          <View style={styles.infoDivider} />
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Member Since</Text>
            <Text style={styles.infoValue}>{memberSince}</Text>
          </View>
        </AppCard>

        <SectionHeader title="Civic Activity" style={styles.sectionHeader} />
        <AppCard elevation="sm" padded={false} style={styles.listCard}>
          {CIVIC_ACTIONS.map((item, index) => (
            <View key={item.key}>
              <Pressable
                style={({ pressed }) => [
                  styles.settingsRow,
                  pressed && styles.rowPressed,
                ]}
                onPress={() => navigation.navigate(item.route as never)}
              >
                <View style={styles.rowIconBox}>
                  <AppIcon name={item.icon} size="sm" color={theme.colors.primary} />
                </View>
                <View style={styles.settingsRowText}>
                  <Text style={styles.settingsLabel}>{item.label}</Text>
                  <Text style={styles.settingsDescription}>
                    {item.description}
                  </Text>
                </View>
                <AppIcon
                  name="chevron-right"
                  size="sm"
                  color={theme.colors.textTertiary}
                />
              </Pressable>
              {index < CIVIC_ACTIONS.length - 1 ? (
                <View style={styles.settingsDivider} />
              ) : null}
            </View>
          ))}
        </AppCard>

        <SectionHeader title="Settings" style={styles.sectionHeader} />
        <AppCard elevation="sm" padded={false} style={styles.listCard}>
          {SETTINGS_ACTIONS.map((action, index) => (
            <View key={action.key}>
              <Pressable
                style={({ pressed }) => [
                  styles.settingsRow,
                  pressed && styles.rowPressed,
                ]}
                onPress={() => navigation.navigate(action.route as never)}
              >
                <View style={styles.rowIconBox}>
                  <AppIcon name={action.icon} size="sm" color={theme.colors.primary} />
                </View>
                <View style={styles.settingsRowText}>
                  <Text style={styles.settingsLabel}>{action.label}</Text>
                  <Text style={styles.settingsDescription}>
                    {action.description}
                  </Text>
                </View>
                <AppIcon
                  name="chevron-right"
                  size="sm"
                  color={theme.colors.textTertiary}
                />
              </Pressable>
              {index < SETTINGS_ACTIONS.length - 1 ? (
                <View style={styles.settingsDivider} />
              ) : null}
            </View>
          ))}
        </AppCard>

        <AppButton
          label="Log Out"
          onPress={() => setLogoutDialogOpen(true)}
          variant="destructive"
          size="md"
          leftIcon={<AppIcon name="log-out" size="sm" color={theme.colors.error} />}
          style={styles.logoutButton}
        />
      </View>

      <ConfirmDialog
        visible={logoutDialogOpen}
        title="Log Out?"
        message="You will need to sign in again to submit reports or access group chats."
        icon="log-out"
        confirmLabel="Log Out"
        destructive
        loading={isLoggingOut}
        onConfirm={handleConfirmLogout}
        onCancel={() => setLogoutDialogOpen(false)}
      />
    </Screen>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    contentWrap: {
      padding: theme.spacing.md,
      paddingBottom: theme.spacing.xxl,
    },
    identityCard: {
      alignItems: 'center',
      padding: theme.spacing.lg,
      marginBottom: theme.spacing.md,
    },
    avatarCircle: {
      width: 78,
      height: 78,
      borderRadius: 39,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.primarySoft,
      borderWidth: 2,
      borderColor: theme.colors.primary + '55',
      marginBottom: theme.spacing.md,
      overflow: 'hidden',
    },
    avatarImage: {
      width: '100%',
      height: '100%',
    },
    avatarInitial: {
      fontSize: theme.typography.h2,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.primary,
    },
    name: {
      fontSize: theme.typography.fontSizes.lg,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
      marginBottom: 2,
    },
    email: {
      fontSize: theme.typography.fontSizes.sm,
      color: theme.colors.textSecondary,
    },
    badgeWrap: {
      marginTop: theme.spacing.md,
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'center',
      gap: theme.spacing.xs,
    },
    sectionHeader: {
      marginTop: theme.spacing.md,
    },
    infoCard: {
      marginBottom: theme.spacing.sm,
    },
    infoRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: theme.spacing.sm,
    },
    infoLabel: {
      fontSize: theme.typography.fontSizes.sm,
      color: theme.colors.textSecondary,
    },
    infoValue: {
      flex: 1,
      marginLeft: theme.spacing.lg,
      fontSize: theme.typography.fontSizes.sm,
      fontWeight: theme.typography.fontWeights.semibold,
      color: theme.colors.text,
      textAlign: 'right',
    },
    infoDivider: {
      height: 1,
      backgroundColor: theme.colors.border,
    },
    listCard: {
      marginBottom: theme.spacing.sm,
      overflow: 'hidden',
    },
    settingsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: theme.spacing.md,
      paddingVertical: theme.spacing.md,
      gap: theme.spacing.sm,
    },
    rowPressed: {
      backgroundColor: theme.colors.surfaceElevated,
    },
    rowIconBox: {
      width: 36,
      height: 36,
      borderRadius: theme.radius.sm,
      backgroundColor: theme.colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    settingsRowText: {
      flex: 1,
    },
    settingsLabel: {
      fontSize: theme.typography.fontSizes.sm,
      fontWeight: theme.typography.fontWeights.semibold,
      color: theme.colors.text,
      marginBottom: 2,
    },
    settingsDescription: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
    },
    settingsDivider: {
      height: 1,
      backgroundColor: theme.colors.border,
      marginLeft: 60,
    },
    logoutButton: {
      marginTop: theme.spacing.lg,
    },
  });
