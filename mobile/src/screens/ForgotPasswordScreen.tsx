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
import AppButton from '../components/Button/AppButton';
import AppIcon from '../components/Icon/AppIcon';
import {
  AuthServiceError,
  requestPasswordReset,
} from '../services/authService';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type ForgotPasswordScreenNavigationProp = NativeStackNavigationProp<
  RootStackParamList,
  'ForgotPassword'
>;

interface ForgotPasswordScreenProps {
  navigation: ForgotPasswordScreenNavigationProp;
}

export default function ForgotPasswordScreen({
  navigation,
}: ForgotPasswordScreenProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleBackPress = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleSubmitPress = useCallback(async () => {
    const trimmedEmail = email.trim();

    if (!trimmedEmail || !EMAIL_REGEX.test(trimmedEmail)) {
      setError('Enter a valid email address.');
      return;
    }

    setError(null);
    setIsSubmitting(true);

    try {
      await requestPasswordReset(trimmedEmail);
      navigation.navigate('OtpVerification', { email: trimmedEmail });
    } catch (requestError) {
      setError(
        requestError instanceof AuthServiceError
          ? requestError.message
          : 'Unable to request a password reset. Please try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  }, [email, navigation]);

  return (
    <Screen scrollable keyboardAvoiding padded contentContainerStyle={styles.scrollContent}>
      <AuthHeader
        title="Reset Password"
        subtitle="Enter your account email and we will send a 6-digit verification code."
        onBackPress={handleBackPress}
      />

      <AppCard elevation="md" style={styles.card}>
        <AuthField
          label="Email Address"
          placeholder="you@example.com"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          editable={!isSubmitting}
          errorMessage={error ?? undefined}
          leftIcon={<AppIcon name="user" size="sm" color={theme.colors.textTertiary} />}
        />

        <AuthButton
          label="Send Verification Code"
          onPress={handleSubmitPress}
          loading={isSubmitting}
          loadingLabel="Sending Code..."
          style={styles.submitButton}
        />

        <AppButton
          label="Back to Sign In"
          onPress={handleBackPress}
          variant="tertiary"
          size="sm"
          fullWidth={false}
          disabled={isSubmitting}
          style={styles.backLinkBtn}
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
    submitButton: {
      marginTop: theme.spacing.xs,
      marginBottom: theme.spacing.sm,
    },
    backLinkBtn: {
      alignSelf: 'center',
    },
  });
