import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import Screen from '../components/Screen/Screen';
import AppCard from '../components/Card/AppCard';
import AuthHeader from '../components/AuthHeader/AuthHeader';
import AuthButton from '../components/AuthButton/AuthButton';
import AppButton from '../components/Button/AppButton';
import OtpInput from '../components/OtpInput/OtpInput';
import { useTheme } from '../context/ThemeContext';
import type { ThemeTokens } from '../theme/themes';
import {
  AuthServiceError,
  requestPasswordReset,
  verifyPasswordResetOtp,
} from '../services/authService';

type OtpVerificationScreenProps = NativeStackScreenProps<
  RootStackParamList,
  'OtpVerification'
>;

export default function OtpVerificationScreen({
  navigation,
  route,
}: OtpVerificationScreenProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [otp, setOtp] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [resendCountdown, setResendCountdown] = useState(60);

  const { email } = route.params;

  useEffect(() => {
    if (resendCountdown === 0) {
      return undefined;
    }

    const countdown = setInterval(() => {
      setResendCountdown((remaining) => Math.max(0, remaining - 1));
    }, 1000);

    return () => clearInterval(countdown);
  }, [resendCountdown]);

  const handleOtpChange = useCallback(
    (value: string) => {
      setOtp(value);
      if (errorMessage) {
        setErrorMessage('');
      }
    },
    [errorMessage],
  );

  const handleVerify = useCallback(async () => {
    if (otp.length !== 6) {
      setErrorMessage('Please enter the 6-digit verification code.');
      return;
    }

    if (loading) {
      return;
    }

    setLoading(true);
    setErrorMessage('');
    try {
      const { resetToken } = await verifyPasswordResetOtp({ email, otp });
      setOtp('');
      navigation.replace('ResetPassword', { resetToken });
    } catch (verificationError) {
      setErrorMessage(
        verificationError instanceof AuthServiceError
          ? verificationError.message
          : 'Unable to verify this code. Please try again.',
      );
    } finally {
      setLoading(false);
    }
  }, [email, loading, navigation, otp]);

  const handleResend = useCallback(async () => {
    if (loading || resendCountdown > 0) {
      return;
    }

    setLoading(true);
    setErrorMessage('');
    try {
      const { resendAfterSeconds } = await requestPasswordReset(email);
      setOtp('');
      setResendCountdown(resendAfterSeconds);
    } catch (resendError) {
      setErrorMessage(
        resendError instanceof AuthServiceError
          ? resendError.message
          : 'Unable to resend the code. Please try again.',
      );
      setResendCountdown(10);
    } finally {
      setLoading(false);
    }
  }, [email, loading, resendCountdown]);

  const handleBackPress = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const resendLabel =
    resendCountdown > 0
      ? `Resend code in 00:${resendCountdown.toString().padStart(2, '0')}`
      : 'Resend code';

  return (
    <Screen scrollable keyboardAvoiding padded contentContainerStyle={styles.scrollContent}>
      <AuthHeader
        title="Verify Code"
        subtitle={`Enter the 6-digit code sent to ${email}`}
        onBackPress={handleBackPress}
      />

      <AppCard elevation="md" style={styles.card}>
        <OtpInput
          value={otp}
          onChangeValue={handleOtpChange}
          errorMessage={errorMessage}
          autoFocus
        />

        <Text style={styles.helperText}>
          If you do not see the email, check your spam folder or wait for the timer to resend.
        </Text>

        <AppButton
          label={loading ? 'Sending...' : resendLabel}
          onPress={handleResend}
          variant="tertiary"
          size="sm"
          fullWidth={false}
          disabled={loading || resendCountdown > 0}
          style={styles.resendButton}
        />

        <AuthButton
          label="Verify Code"
          onPress={handleVerify}
          loading={loading}
          loadingLabel="Verifying..."
          disabled={otp.length !== 6}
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
    helperText: {
      marginTop: theme.spacing.sm,
      marginBottom: theme.spacing.md,
      color: theme.colors.textSecondary,
      fontSize: theme.typography.fontSizes.xs,
      lineHeight: 18,
      textAlign: 'center',
    },
    resendButton: {
      alignSelf: 'center',
      marginBottom: theme.spacing.md,
    },
  });
