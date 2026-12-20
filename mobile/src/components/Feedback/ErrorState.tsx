import React, { useMemo } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import type { ThemeTokens } from '../../theme/themes';
import AppIcon from '../Icon/AppIcon';
import AppButton from '../Button/AppButton';

export interface ErrorStateProps {
  title?: string;
  message: string;
  retryLabel?: string;
  onRetry?: () => void;
  style?: StyleProp<ViewStyle>;
}

export default function ErrorState({
  title = 'Something went wrong',
  message,
  retryLabel = 'Try Again',
  onRetry,
  style,
}: ErrorStateProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  return (
    <View style={[styles.container, style]}>
      <View style={styles.iconCircle}>
        <AppIcon name="alert-triangle" size="lg" color={theme.colors.error} />
      </View>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.message}>{message}</Text>
      {onRetry ? (
        <AppButton
          label={retryLabel}
          onPress={onRetry}
          variant="outline"
          size="md"
          fullWidth={false}
          leftIcon={<AppIcon name="refresh-cw" size="xs" color={theme.colors.primary} />}
          style={styles.button}
        />
      ) : null}
    </View>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    container: {
      backgroundColor: theme.colors.surface,
      borderWidth: 1,
      borderColor: theme.colors.error + '55',
      borderRadius: theme.radius.lg,
      padding: theme.spacing.xl,
      alignItems: 'center',
      justifyContent: 'center',
    },
    iconCircle: {
      width: 52,
      height: 52,
      borderRadius: 26,
      backgroundColor: theme.colors.errorSoft,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: theme.spacing.md,
    },
    title: {
      fontSize: theme.typography.fontSizes.md,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
      textAlign: 'center',
      marginBottom: theme.spacing.xs,
    },
    message: {
      fontSize: theme.typography.fontSizes.sm,
      color: theme.colors.textSecondary,
      textAlign: 'center',
      lineHeight: 20,
    },
    button: {
      marginTop: theme.spacing.md,
    },
  });

