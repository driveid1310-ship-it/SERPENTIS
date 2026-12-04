import React, { useMemo } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import type { ThemeTokens } from '../../theme/themes';
import IconButton from '../Button/IconButton';

export interface AuthHeaderProps {
  title: string;
  subtitle?: string;
  onBackPress?: () => void;
}

export default function AuthHeader({
  title,
  subtitle,
  onBackPress,
}: AuthHeaderProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  return (
    <View style={styles.container}>
      {onBackPress ? (
        <View style={styles.backRow}>
          <IconButton
            icon="arrow-left"
            onPress={onBackPress}
            accessibilityLabel="Go back"
            variant="surface"
            size="sm"
          />
        </View>
      ) : null}

      <View style={styles.brandingContainer}>
        <View style={styles.logoBadge}>
          <Image
            source={require('../../assets/images/serpentis-logo-transparent.png')}
            style={styles.logo}
            resizeMode="contain"
          />
        </View>
        <View>
          <Text style={styles.brandName}>SERPENTIS</Text>
          <Text style={styles.brandTagline}>Smart City & Climate Platform</Text>
        </View>
      </View>

      <Text style={styles.title}>{title}</Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
    </View>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    container: {
      width: '100%',
      marginBottom: theme.spacing.xl,
    },
    backRow: {
      marginBottom: theme.spacing.md,
      alignItems: 'flex-start',
    },
    brandingContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
      marginBottom: theme.spacing.lg,
    },
    logoBadge: {
      width: 40,
      height: 40,
      borderRadius: theme.radius.md,
      backgroundColor: theme.colors.primarySoft,
      borderWidth: 1,
      borderColor: theme.colors.primary + '38',
      alignItems: 'center',
      justifyContent: 'center',
    },
    logo: {
      width: 24,
      height: 24,
      tintColor: theme.colors.primary,
    },
    brandName: {
      fontSize: theme.typography.fontSizes.sm,
      fontWeight: theme.typography.fontWeights.bold,
      letterSpacing: 1.6,
      color: theme.colors.text,
    },
    brandTagline: {
      fontSize: 11,
      color: theme.colors.textSecondary,
      marginTop: 1,
    },
    title: {
      color: theme.colors.text,
      fontSize: theme.typography.h1,
      fontWeight: theme.typography.fontWeights.bold,
      lineHeight: 34,
      letterSpacing: -0.4,
    },
    subtitle: {
      marginTop: theme.spacing.xs,
      color: theme.colors.textSecondary,
      fontSize: theme.typography.fontSizes.md,
      lineHeight: 22,
    },
  });
