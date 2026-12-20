import React, { useCallback, useMemo, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import AppButton from '../components/Button/AppButton';
import AppCard from '../components/Card/AppCard';
import Header from '../components/Header/Header';
import Screen from '../components/Screen/Screen';
import AppIcon from '../components/Icon/AppIcon';
import ConfirmDialog from '../components/Dialog/ConfirmDialog';
import { SectionHeader } from '../components/Status/StatusIndicator';
import { useAuth } from '../hooks/useAuth';
import { useTheme } from '../context/ThemeContext';
import type { ThemeTokens } from '../theme/themes';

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
  const { user, logout } = useAuth();
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false);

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

  return (
    <Screen scrollable keyboardAvoiding={false} padded>
      <Header
        title="Privacy & Security"
        subtitle="Account protection & session access"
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
          Authenticated actions use your encrypted session token. Password recovery sends a one-time verification code to your account email.
        </Text>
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

      <SectionHeader title="Account Data" style={styles.sectionHeader} />
      <AppCard elevation="sm" style={styles.lastCard}>
        <View style={styles.cardTitleRow}>
          <View style={styles.iconBox}>
            <AppIcon name="shield-check" size="sm" color={theme.colors.primary} />
          </View>
          <Text style={styles.cardTitle}>Reporting Privacy</Text>
        </View>
        <Text style={styles.bodyTextNoMargin}>
          Reports require GPS coordinates for neighborhood mapping and can be submitted anonymously to hide your name from public feeds.
        </Text>
      </AppCard>

      <ConfirmDialog
        visible={logoutDialogOpen}
        title="Log Out?"
        message="Are you sure you want to end your current session?"
        icon="log-out"
        confirmLabel="Log Out"
        destructive
        loading={isLoggingOut}
        onConfirm={confirmLogout}
        onCancel={() => setLogoutDialogOpen(false)}
      />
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
    bodyTextNoMargin: {
      color: theme.colors.textSecondary,
      fontSize: theme.typography.fontSizes.sm,
      lineHeight: 20,
    },
    actionButton: {
      marginBottom: theme.spacing.sm,
    },
  });
