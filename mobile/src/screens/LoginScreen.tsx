import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { useAuth } from '../hooks/useAuth';
import { useTheme } from '../context/ThemeContext';
import type { ThemeTokens } from '../theme/themes';
import Screen from '../components/Screen/Screen';
import AppCard from '../components/Card/AppCard';
import AuthHeader from '../components/AuthHeader/AuthHeader';
import AuthField from '../components/AuthField/AuthField';
import AuthButton from '../components/AuthButton/AuthButton';
import AppIcon from '../components/Icon/AppIcon';

type LoginScreenNavigationProp = NativeStackNavigationProp<
  RootStackParamList,
  'Login'
>;

interface LoginScreenProps {
  navigation: LoginScreenNavigationProp;
}

export default function LoginScreen({ navigation }: LoginScreenProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { login } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const toggleRememberMe = useCallback(() => {
    setRememberMe((previous) => !previous);
  }, []);

  const handleForgotPasswordPress = useCallback(() => {
    navigation.navigate('ForgotPassword');
  }, [navigation]);

  const handleLoginPress = useCallback(async () => {
    const trimmedEmail = email.trim();

    if (!trimmedEmail || !password) {
      setError('Email and password are required.');
      return;
    }

    setError(null);
    setIsSubmitting(true);

    try {
      await login({ email: trimmedEmail, password });
      navigation.reset({ index: 0, routes: [{ name: 'Home' }] });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to log in. Please try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  }, [email, password, login, navigation]);

  const handleCreateAccountPress = useCallback(() => {
    navigation.navigate('Signup');
  }, [navigation]);

  return (
    <Screen scrollable keyboardAvoiding padded contentContainerStyle={styles.scrollContent}>
      <AuthHeader
        title="Welcome Back"
        subtitle="Sign in to monitor city climate intelligence and report civic issues."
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
          leftIcon={<AppIcon name="user" size="sm" color={theme.colors.textTertiary} />}
        />

        <AuthField
          label="Password"
          placeholder="Enter your password"
          value={password}
          onChangeText={setPassword}
          isPassword
          autoCapitalize="none"
          autoCorrect={false}
          editable={!isSubmitting}
          leftIcon={<AppIcon name="lock" size="sm" color={theme.colors.textTertiary} />}
        />

        <View style={styles.optionsRow}>
          <Pressable
            style={styles.rememberMeRow}
            onPress={toggleRememberMe}
            hitSlop={6}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: rememberMe }}
          >
            <View
              style={[styles.checkbox, rememberMe && styles.checkboxChecked]}
            >
              {rememberMe ? (
                <AppIcon name="check" size={12} color={theme.colors.onPrimary} strokeWidth={2.5} />
              ) : null}
            </View>
            <Text style={styles.rememberMeText}>Remember me</Text>
          </Pressable>

          <Pressable
            onPress={handleForgotPasswordPress}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Forgot Password"
            style={({ pressed }) => [styles.forgotBtn, pressed && styles.forgotBtnPressed]}
          >
            <Text style={styles.forgotPasswordText}>Forgot Password?</Text>
          </Pressable>
        </View>

        {error ? (
          <View style={styles.errorBanner}>
            <AppIcon name="alert-circle" size="sm" color={theme.colors.error} />
            <Text style={styles.errorBannerText}>{error}</Text>
          </View>
        ) : null}

        <AuthButton
          label="Sign In"
          onPress={handleLoginPress}
          loading={isSubmitting}
          loadingLabel="Signing In..."
          style={styles.loginButton}
        />

        <View style={styles.dividerRow}>
          <View style={styles.dividerLine} />
          <Text style={styles.dividerText}>NEW TO SERPENTIS?</Text>
          <View style={styles.dividerLine} />
        </View>

        <AuthButton
          label="Create Account"
          onPress={handleCreateAccountPress}
          variant="secondary"
          disabled={isSubmitting}
        />
      </AppCard>

      <Text style={styles.versionText}>SERPENTIS Smart City Platform • v1.0</Text>
    </Screen>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    scrollContent: {
      justifyContent: 'center',
      paddingVertical: theme.spacing.xxl,
    },
    card: {
      padding: theme.spacing.lg,
      marginBottom: theme.spacing.xl,
    },
    optionsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: theme.spacing.lg,
    },
    rememberMeRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    checkbox: {
      width: 20,
      height: 20,
      borderRadius: 6,
      borderWidth: 1.5,
      borderColor: theme.colors.borderStrong,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: theme.spacing.sm,
      backgroundColor: theme.colors.surfaceMuted,
    },
    checkboxChecked: {
      borderColor: theme.colors.primary,
      backgroundColor: theme.colors.primary,
    },
    rememberMeText: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
      fontWeight: theme.typography.fontWeights.medium,
    },
    forgotBtn: {
      paddingHorizontal: 8,
      paddingVertical: 6,
      borderRadius: theme.radius.sm,
    },
    forgotBtnPressed: {
      backgroundColor: theme.colors.primarySoft,
    },
    forgotPasswordText: {
      fontSize: theme.typography.fontSizes.xs,
      fontWeight: theme.typography.fontWeights.semibold,
      color: theme.colors.primary,
    },
    errorBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
      backgroundColor: theme.colors.errorSoft,
      borderWidth: 1,
      borderColor: theme.colors.error + '45',
      borderRadius: theme.radius.md,
      paddingHorizontal: theme.spacing.md,
      paddingVertical: theme.spacing.sm,
      marginBottom: theme.spacing.lg,
    },
    errorBannerText: {
      flex: 1,
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.error,
      lineHeight: 18,
    },
    loginButton: {
      marginBottom: theme.spacing.lg,
    },
    dividerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: theme.spacing.lg,
    },
    dividerLine: {
      flex: 1,
      height: 1,
      backgroundColor: theme.colors.border,
    },
    dividerText: {
      fontSize: 11,
      fontWeight: theme.typography.fontWeights.semibold,
      letterSpacing: 0.8,
      color: theme.colors.textTertiary,
      marginHorizontal: theme.spacing.sm,
    },
    versionText: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textTertiary,
      textAlign: 'center',
    },
  });
