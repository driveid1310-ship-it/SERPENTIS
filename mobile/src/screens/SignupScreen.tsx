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

type SignupScreenNavigationProp = NativeStackNavigationProp<
  RootStackParamList,
  'Signup'
>;

interface SignupScreenProps {
  navigation: SignupScreenNavigationProp;
}

export default function SignupScreen({ navigation }: SignupScreenProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { register } = useAuth();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleCreateAccountPress = useCallback(async () => {
    const trimmedFullName = fullName.trim();
    const trimmedEmail = email.trim();

    if (!trimmedFullName || !trimmedEmail || !password || !confirmPassword) {
      setError('All fields are required.');
      return;
    }

    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setError(null);
    setIsSubmitting(true);

    try {
      await register({
        fullName: trimmedFullName,
        email: trimmedEmail,
        password,
      });
      navigation.reset({ index: 0, routes: [{ name: 'Home' }] });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to create account. Please try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  }, [fullName, email, password, confirmPassword, register, navigation]);

  const handleLoginLinkPress = useCallback(() => {
    navigation.navigate('Login');
  }, [navigation]);

  return (
    <Screen scrollable keyboardAvoiding padded contentContainerStyle={styles.scrollContent}>
      <AuthHeader
        title="Create Account"
        subtitle="Join your city community and report local civic & environmental issues."
        onBackPress={() => navigation.goBack()}
      />

      <AppCard elevation="md" style={styles.card}>
        <AuthField
          label="Full Name"
          placeholder="Aarav Sharma"
          value={fullName}
          onChangeText={setFullName}
          autoCapitalize="words"
          autoCorrect={false}
          editable={!isSubmitting}
          leftIcon={<AppIcon name="user" size="sm" color={theme.colors.textTertiary} />}
        />

        <AuthField
          label="Email Address"
          placeholder="you@example.com"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          editable={!isSubmitting}
          leftIcon={<AppIcon name="globe" size="sm" color={theme.colors.textTertiary} />}
        />

        <AuthField
          label="Password"
          placeholder="At least 8 characters"
          value={password}
          onChangeText={setPassword}
          isPassword
          autoCapitalize="none"
          autoCorrect={false}
          editable={!isSubmitting}
          leftIcon={<AppIcon name="lock" size="sm" color={theme.colors.textTertiary} />}
        />

        <AuthField
          label="Confirm Password"
          placeholder="Re-enter your password"
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          isPassword
          autoCapitalize="none"
          autoCorrect={false}
          editable={!isSubmitting}
          leftIcon={<AppIcon name="shield-check" size="sm" color={theme.colors.textTertiary} />}
        />

        {error ? (
          <View style={styles.errorBanner}>
            <AppIcon name="alert-circle" size="sm" color={theme.colors.error} />
            <Text style={styles.errorBannerText}>{error}</Text>
          </View>
        ) : null}

        <AuthButton
          label="Create Account"
          onPress={handleCreateAccountPress}
          loading={isSubmitting}
          loadingLabel="Creating Account..."
          style={styles.createAccountButton}
        />

        <View style={styles.footerRow}>
          <Text style={styles.footerText}>Already have an account?</Text>
          <Pressable
            onPress={isSubmitting ? undefined : handleLoginLinkPress}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Sign In"
            style={({ pressed }) => [
              styles.loginLinkBtn,
              pressed && styles.loginLinkPressed,
            ]}
          >
            <Text style={styles.loginLinkText}>Sign In</Text>
          </Pressable>
        </View>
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
    createAccountButton: {
      marginBottom: theme.spacing.lg,
    },
    footerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      flexWrap: 'wrap',
    },
    footerText: {
      fontSize: theme.typography.fontSizes.sm,
      color: theme.colors.textSecondary,
    },
    loginLinkBtn: {
      marginLeft: 4,
      paddingHorizontal: 8,
      paddingVertical: 6,
      borderRadius: theme.radius.sm,
    },
    loginLinkPressed: {
      backgroundColor: theme.colors.primarySoft,
    },
    loginLinkText: {
      fontSize: theme.typography.fontSizes.sm,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.primary,
    },
  });
