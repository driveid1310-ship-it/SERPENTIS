import React, { useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AppButton from '../Button/AppButton';
import AppIcon, { type AppIconName } from '../Icon/AppIcon';
import { useTheme } from '../../context/ThemeContext';
import type { ThemeTokens } from '../../theme/themes';

export interface ResultViewProps {
  status: 'success' | 'failure' | 'loading';
  title: string;
  description: string;
  referenceId?: string;
  icon?: AppIconName;
  primaryAction?: {
    label: string;
    onPress: () => void;
  };
  secondaryAction?: {
    label: string;
    onPress: () => void;
  };
}

export default function ResultView({
  status,
  title,
  description,
  referenceId,
  icon,
  primaryAction,
  secondaryAction,
}: ResultViewProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const resolvedIcon: AppIconName =
    icon ??
    (status === 'success'
      ? 'check-circle'
      : status === 'failure'
        ? 'alert-circle'
        : 'clock');

  const accentColor =
    status === 'failure'
      ? theme.colors.error
      : status === 'loading'
        ? theme.colors.info
        : theme.colors.success;

  const accentBg =
    status === 'failure'
      ? theme.colors.errorSoft
      : status === 'loading'
        ? theme.colors.infoSoft
        : theme.colors.successSoft;

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.content}>
        <View
          style={[
            styles.iconRing,
            { backgroundColor: accentBg, borderColor: accentColor + '50' },
          ]}
        >
          <AppIcon name={resolvedIcon} size="hero" color={accentColor} />
        </View>

        <Text style={styles.title}>{title}</Text>
        <Text style={styles.description}>{description}</Text>

        {referenceId ? (
          <View style={styles.referenceContainer}>
            <Text style={styles.referenceLabel}>Reference ID</Text>
            <Text style={styles.referenceValue}>{referenceId}</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.actions}>
        {primaryAction ? (
          <AppButton
            label={primaryAction.label}
            onPress={primaryAction.onPress}
            variant="primary"
          />
        ) : null}
        {secondaryAction ? (
          <AppButton
            label={secondaryAction.label}
            onPress={secondaryAction.onPress}
            variant="outline"
          />
        ) : null}
      </View>
    </SafeAreaView>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.colors.background,
      justifyContent: 'space-between',
      padding: theme.spacing.xl,
    },
    content: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: theme.spacing.md,
    },
    iconRing: {
      width: 92,
      height: 92,
      borderRadius: 46,
      borderWidth: 1.5,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: theme.spacing.xl,
    },
    title: {
      fontSize: theme.typography.h2,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
      textAlign: 'center',
      marginBottom: theme.spacing.sm,
      letterSpacing: 0.2,
    },
    description: {
      fontSize: theme.typography.fontSizes.md,
      color: theme.colors.textSecondary,
      textAlign: 'center',
      lineHeight: 23,
      marginBottom: theme.spacing.xl,
    },
    referenceContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
      backgroundColor: theme.colors.surface,
      paddingHorizontal: theme.spacing.md,
      paddingVertical: theme.spacing.sm,
      borderRadius: theme.radius.round,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    referenceLabel: {
      color: theme.colors.textSecondary,
      fontSize: theme.typography.fontSizes.xs,
    },
    referenceValue: {
      color: theme.colors.text,
      fontSize: theme.typography.fontSizes.xs,
      fontWeight: theme.typography.fontWeights.bold,
    },
    actions: {
      width: '100%',
      gap: theme.spacing.sm,
      paddingBottom: theme.spacing.md,
    },
  });
