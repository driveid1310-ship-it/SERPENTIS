import React, { useCallback, useMemo, useState } from 'react';
import { StyleSheet } from 'react-native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { useTheme } from '../context/ThemeContext';
import type { ThemeTokens } from '../theme/themes';
import Screen from '../components/Screen/Screen';
import AppCard from '../components/Card/AppCard';
import AuthHeader from '../components/AuthHeader/AuthHeader';
import AuthField from '../components/AuthField/AuthField';
import AuthButton from '../components/AuthButton/AuthButton';
import AppIcon from '../components/Icon/AppIcon';
import {
  AuthServiceError,
  resetPassword,
} from '../services/authService';

type ResetPasswordScreenNavigationProp = NativeStackNavigationProp<
  RootStackParamList,
  'ResetPassword'
>;

interface ResetPasswordScreenProps {
  navigation: ResetPasswordScreenNavigationProp;
  route: { params: { resetToken: string } };
}

export default function ResetPasswordScreen({
  navigation,
  route,
}: ResetPasswordScreenProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleBackPress = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleResetPress = useCallback(async () => {
    if (!newPassword || !confirmPassword) {
      setError('Both fields are required.');
      return;
    }

    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setError(null);
    setIsSubmitting(true);

    try {
      await resetPassword({
        resetToken: route.params.resetToken,
        newPassword,
      });
      navigation.replace('PasswordResetSuccess');
    } catch (resetError) {
      setError(
        resetError instanceof AuthServiceError
          ? resetError.message
          : 'Unable to reset your password. Please try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  }, [confirmPassword, navigation, newPassword, route.params.resetToken]);

  return (
    <Screen scrollable keyboardAvoiding padded contentContainerStyle={styles.scrollContent}>
      <AuthHeader
        title="Set New Password"
        subtitle="Choose a strong password you haven't used before."
        onBackPress={handleBackPress}
      />

      <AppCard elevation="md" style={styles.card}>
        <AuthField
          label="New Password"
          placeholder="At least 8 characters"
          value={newPassword}
          onChangeText={setNewPassword}
          isPassword
          autoCapitalize="none"
          autoCorrect={false}
          editable={!isSubmitting}
          leftIcon={<AppIcon name="lock" size="sm" color={theme.colors.textTertiary} />}
        />

        <AuthField
          label="Confirm New Password"
          placeholder="Re-enter your new password"
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          isPassword
          autoCapitalize="none"
          autoCorrect={false}
          editable={!isSubmitting}
          errorMessage={error ?? undefined}
          leftIcon={<AppIcon name="shield-check" size="sm" color={theme.colors.textTertiary} />}
        />

        <AuthButton
          label="Reset Password"
          onPress={handleResetPress}
          loading={isSubmitting}
          loadingLabel="Updating Password..."
          style={styles.resetButton}
        />
      </AppCard>
    </Screen>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    scrollContent: {
      justifyContent: 'center',
      paddingVertical: theme.spacing.xl,
    },
    card: {
      padding: theme.spacing.lg,
    },
    resetButton: {
      marginTop: theme.spacing.xs,
    },
  });
