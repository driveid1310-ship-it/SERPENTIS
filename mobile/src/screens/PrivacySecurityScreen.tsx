import React, { useCallback, useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import AppButton from '../components/Button/AppButton';
import { ButtonGroup } from '../components/Button/ButtonGroup';
import AppCard from '../components/Card/AppCard';
import AppInput from '../components/Input/AppInput';
import Header from '../components/Header/Header';
import Screen from '../components/Screen/Screen';
import AppIcon from '../components/Icon/AppIcon';
import ConfirmDialog from '../components/Dialog/ConfirmDialog';
import BottomSheet from '../components/Sheet/BottomSheet';
import { SectionHeader } from '../components/Status/StatusIndicator';
import { useAuth } from '../hooks/useAuth';
import { useTheme } from '../context/ThemeContext';
import type { ThemeTokens } from '../theme/themes';
import {
  AuthServiceError,
  changePassword,
  deleteAccount,
  exportUserData,
} from '../services/authService';

type PrivacySecurityScreenNavigationProp = NativeStackNavigationProp<
  RootStackParamList,
  'PrivacySecurity'
>;

interface PrivacySecurityScreenProps {
  navigation: PrivacySecurityScreenNavigationProp;
}

export default function PrivacySecurityScreen({
  navigation,
}: PrivacySecurityScreenProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { user, logout, applyAuthenticatedSession } = useAuth();

  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false);

  const [changePwSheetOpen, setChangePwSheetOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [pwError, setPwError] = useState<string | null>(null);
  const [changingPw, setChangingPw] = useState(false);

  const [exportingData, setExportingData] = useState(false);
  const [exportSheetOpen, setExportSheetOpen] = useState(false);
  const [exportedBundle, setExportedBundle] = useState<Record<string, unknown> | null>(null);

  const [deleteSheetOpen, setDeleteSheetOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmationText, setDeleteConfirmationText] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletingAccount, setDeletingAccount] = useState(false);

  const handleBackPress = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handlePasswordResetPress = useCallback(() => {
    navigation.navigate('ForgotPassword');
  }, [navigation]);

  const confirmLogout = useCallback(async () => {
    setIsLoggingOut(true);
    try {
      await logout();
      setLogoutDialogOpen(false);
      navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
    } catch {
      Alert.alert('Unable to log out', 'Please try again.');
    } finally {
      setIsLoggingOut(false);
    }
  }, [logout, navigation]);

  const handleChangePasswordSubmit = useCallback(async () => {
    setPwError(null);
    if (!currentPassword) {
      setPwError('Enter your current password.');
      return;
    }
    if (newPassword.length < 8) {
      setPwError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPwError('New password confirmation does not match.');
      return;
    }

    setChangingPw(true);
    try {
      const authData = await changePassword(currentPassword, newPassword);
      await applyAuthenticatedSession(authData);
      setChangePwSheetOpen(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      Alert.alert(
        'Password Updated',
        'Your password has been updated and other active sessions were signed out.',
      );
    } catch (err) {
      setPwError(
        err instanceof AuthServiceError
          ? err.message
          : 'Unable to update your password.',
      );
    } finally {
      setChangingPw(false);
    }
  }, [
    applyAuthenticatedSession,
    confirmNewPassword,
    currentPassword,
    newPassword,
  ]);

  const handleExportMyData = useCallback(async () => {
    setExportingData(true);
    try {
      const bundle = await exportUserData();
      setExportedBundle(bundle);
      setExportSheetOpen(true);
    } catch (err) {
      Alert.alert(
        'Export Failed',
        err instanceof AuthServiceError
          ? err.message
          : 'Unable to export account data right now.',
      );
    } finally {
      setExportingData(false);
    }
  }, []);

  const handleConfirmDeleteAccount = useCallback(async () => {
    setDeleteError(null);
    if (deleteConfirmationText.trim() !== 'DELETE') {
      setDeleteError('Type DELETE in uppercase to confirm account deletion.');
      return;
    }
    if (!deletePassword) {
      setDeleteError('Enter your account password to confirm.');
      return;
    }

    setDeletingAccount(true);
    try {
      await deleteAccount(deletePassword);
      await logout();
      setDeleteSheetOpen(false);
      navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
    } catch (err) {
      setDeleteError(
        err instanceof AuthServiceError
          ? err.message
          : 'Unable to delete your account right now.',
      );
    } finally {
      setDeletingAccount(false);
    }
  }, [deleteConfirmationText, deletePassword, logout, navigation]);

  const exportedSummaryCounts = useMemo(() => {
    if (!exportedBundle) return null;
    const arrLen = (val: unknown) => (Array.isArray(val) ? val.length : 0);
    return {
      reports: arrLen(exportedBundle.reports),
      comments: arrLen(exportedBundle.comments),
      notifications: arrLen(exportedBundle.notifications),
      groups: arrLen(exportedBundle.groupMemberships),
    };
  }, [exportedBundle]);

  return (
    <Screen scrollable keyboardAvoiding={false} padded>
      <Header
        title="Privacy & Security"
        subtitle="Account protection, session control & data"
        onBackPress={handleBackPress}
      />

      <SectionHeader title="Account Security" style={styles.sectionHeader} />
      <AppCard elevation="sm" style={styles.card}>
        <View style={styles.cardTitleRow}>
          <View style={styles.iconBox}>
            <AppIcon name="lock" size="sm" color={theme.colors.primary} />
          </View>
          <View style={styles.cardTitleText}>
            <Text style={styles.cardTitle}>Signed-in Account</Text>
            <Text style={styles.emailText}>{user?.email ?? 'Your account'}</Text>
          </View>
        </View>
        <Text style={styles.bodyText}>
          Changing your password or logging out immediately revokes older session tokens on the server.
        </Text>
        <AppButton
          label="Change Password"
          onPress={() => {
            setPwError(null);
            setChangePwSheetOpen(true);
          }}
          variant="primary"
          size="md"
          style={styles.actionButton}
        />
        <AppButton
          label="Reset Password via Email"
          onPress={handlePasswordResetPress}
          variant="secondary"
          size="md"
          style={styles.actionButton}
        />
        <AppButton
          label="Log Out"
          onPress={() => setLogoutDialogOpen(true)}
          variant="destructive"
          size="md"
          leftIcon={<AppIcon name="log-out" size="xs" color={theme.colors.error} />}
          loading={isLoggingOut}
          disabled={isLoggingOut}
        />
      </AppCard>

      <SectionHeader title="Personal Data & Account Control" style={styles.sectionHeader} />
      <AppCard elevation="sm" style={styles.lastCard}>
        <View style={styles.cardTitleRow}>
          <View style={styles.iconBox}>
            <AppIcon name="shield-check" size="sm" color={theme.colors.primary} />
          </View>
          <Text style={styles.cardTitle}>Your Data Rights</Text>
        </View>
        <Text style={styles.bodyText}>
          Download your profile, submitted reports, comments, notifications, and group memberships as JSON, or permanently delete your account.
        </Text>
        <AppButton
          label="Export My Data"
          loadingLabel="Preparing Export..."
          onPress={handleExportMyData}
          variant="secondary"
          size="md"
          loading={exportingData}
          disabled={exportingData}
          style={styles.actionButton}
        />
        <AppButton
          label="Delete Account"
          onPress={() => {
            setDeleteError(null);
            setDeletePassword('');
            setDeleteConfirmationText('');
            setDeleteSheetOpen(true);
          }}
          variant="destructive"
          size="md"
          leftIcon={<AppIcon name="trash-2" size="xs" color={theme.colors.error} />}
        />
      </AppCard>

      <ConfirmDialog
        visible={logoutDialogOpen}
        title="Log Out?"
        message="This will end your current session and revoke this token."
        icon="log-out"
        confirmLabel="Log Out"
        destructive
        loading={isLoggingOut}
        onConfirm={confirmLogout}
        onCancel={() => setLogoutDialogOpen(false)}
      />

      <BottomSheet
        visible={changePwSheetOpen}
        onClose={() => setChangePwSheetOpen(false)}
        title="Change Password"
        subtitle="Other signed-in sessions will be revoked"
      >
        <AppInput
          label="Current Password"
          secureTextEntry
          value={currentPassword}
          onChangeText={setCurrentPassword}
          placeholder="Enter current password"
        />
        <AppInput
          label="New Password"
          secureTextEntry
          value={newPassword}
          onChangeText={setNewPassword}
          placeholder="At least 8 characters"
        />
        <AppInput
          label="Confirm New Password"
          secureTextEntry
          value={confirmNewPassword}
          onChangeText={setConfirmNewPassword}
          placeholder="Re-enter new password"
        />
        {pwError ? <Text style={styles.errorText}>{pwError}</Text> : null}
        <ButtonGroup>
          <AppButton
            label="Cancel"
            variant="secondary"
            size="md"
            onPress={() => setChangePwSheetOpen(false)}
            disabled={changingPw}
          />
          <AppButton
            label="Save Password"
            loadingLabel="Updating..."
            variant="primary"
            size="md"
            loading={changingPw}
            disabled={changingPw}
            onPress={handleChangePasswordSubmit}
          />
        </ButtonGroup>
      </BottomSheet>

      <BottomSheet
        visible={exportSheetOpen}
        onClose={() => setExportSheetOpen(false)}
        title="Exported Account Data"
        subtitle="JSON snapshot of your stored SERPENTIS records"
      >
        {exportedSummaryCounts ? (
          <Text style={styles.exportMeta}>
            Reports: {exportedSummaryCounts.reports} • Comments: {exportedSummaryCounts.comments} • Notifications: {exportedSummaryCounts.notifications} • Groups: {exportedSummaryCounts.groups}
          </Text>
        ) : null}
        <ScrollView style={styles.exportScroll}>
          <Text selectable style={styles.exportJson}>
            {exportedBundle ? JSON.stringify(exportedBundle, null, 2) : ''}
          </Text>
        </ScrollView>
        <AppButton
          label="Close"
          variant="primary"
          size="md"
          onPress={() => setExportSheetOpen(false)}
        />
      </BottomSheet>

      <BottomSheet
        visible={deleteSheetOpen}
        onClose={() => setDeleteSheetOpen(false)}
        title="Delete Account Permanently"
        subtitle="Removes your profile, reports, comments, and memberships"
      >
        <AppInput
          label="Type DELETE to confirm"
          value={deleteConfirmationText}
          onChangeText={setDeleteConfirmationText}
          autoCapitalize="characters"
          placeholder="DELETE"
        />
        <AppInput
          label="Current Password"
          secureTextEntry
          value={deletePassword}
          onChangeText={setDeletePassword}
          placeholder="Verify your password"
        />
        {deleteError ? <Text style={styles.errorText}>{deleteError}</Text> : null}
        <ButtonGroup>
          <AppButton
            label="Cancel"
            variant="secondary"
            size="md"
            onPress={() => setDeleteSheetOpen(false)}
            disabled={deletingAccount}
          />
          <AppButton
            label="Delete Forever"
            loadingLabel="Deleting..."
            variant="destructive"
            size="md"
            loading={deletingAccount}
            disabled={deletingAccount}
            onPress={handleConfirmDeleteAccount}
          />
        </ButtonGroup>
      </BottomSheet>
    </Screen>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    sectionHeader: {
      marginTop: theme.spacing.lg,
    },
    card: {
      padding: theme.spacing.md,
    },
    lastCard: {
      padding: theme.spacing.md,
      marginBottom: theme.spacing.xl,
    },
    cardTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
      marginBottom: theme.spacing.sm,
    },
    iconBox: {
      width: 36,
      height: 36,
      borderRadius: theme.radius.sm,
      backgroundColor: theme.colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    cardTitleText: {
      flex: 1,
    },
    cardTitle: {
      color: theme.colors.text,
      fontSize: theme.typography.fontSizes.md,
      fontWeight: theme.typography.fontWeights.bold,
    },
    emailText: {
      color: theme.colors.primary,
      fontSize: theme.typography.fontSizes.xs,
      marginTop: 2,
    },
    bodyText: {
      marginBottom: theme.spacing.md,
      color: theme.colors.textSecondary,
      fontSize: theme.typography.fontSizes.sm,
      lineHeight: 20,
    },
    actionButton: {
      marginBottom: theme.spacing.sm,
    },
    errorText: {
      color: theme.colors.error,
      fontSize: theme.typography.fontSizes.xs,
      marginBottom: theme.spacing.sm,
    },
    exportMeta: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.primary,
      fontWeight: theme.typography.fontWeights.semibold,
      marginBottom: theme.spacing.sm,
    },
    exportScroll: {
      maxHeight: 220,
      backgroundColor: theme.colors.surfaceMuted,
      borderRadius: theme.radius.sm,
      padding: theme.spacing.sm,
      marginBottom: theme.spacing.md,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    exportJson: {
      fontSize: 11,
      color: theme.colors.textSecondary,
    },
  });
