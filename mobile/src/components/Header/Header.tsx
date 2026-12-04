import React, { useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import type { ThemeTokens } from '../../theme/themes';
import IconButton from '../Button/IconButton';

export interface HeaderProps {
  title: string;
  subtitle?: string;
  onBackPress?: () => void;
  rightSlot?: React.ReactNode;
  align?: 'center' | 'left';
}

export default function Header({
  title,
  subtitle,
  onBackPress,
  rightSlot,
  align = 'center',
}: HeaderProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  return (
    <View style={styles.header}>
      {onBackPress ? (
        <View style={styles.leftAction}>
          <IconButton
            icon="arrow-left"
            onPress={onBackPress}
            accessibilityLabel="Go back"
            variant="surface"
            size="sm"
          />
        </View>
      ) : align === 'center' ? (
        <View style={styles.leftSpacer} />
      ) : null}

      <View
        style={[
          styles.titleContainer,
          align === 'left' && styles.titleContainerLeft,
        ]}
      >
        <Text
          style={[styles.title, align === 'left' && styles.titleLeft]}
          numberOfLines={1}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text
            style={[styles.subtitle, align === 'left' && styles.titleLeft]}
            numberOfLines={1}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>

      <View style={styles.rightAction}>{rightSlot}</View>
    </View>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: theme.spacing.md,
      paddingTop: theme.spacing.sm,
      paddingBottom: theme.spacing.md,
      backgroundColor: theme.colors.background,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
      minHeight: 60,
    },
    leftAction: {
      minWidth: 42,
      alignItems: 'flex-start',
      justifyContent: 'center',
    },
    leftSpacer: {
      minWidth: 42,
    },
    rightAction: {
      minWidth: 42,
      alignItems: 'flex-end',
      justifyContent: 'center',
    },
    titleContainer: {
      flex: 1,
      alignItems: 'center',
      paddingHorizontal: theme.spacing.xs,
    },
    titleContainerLeft: {
      alignItems: 'flex-start',
      paddingLeft: 0,
    },
    title: {
      fontSize: theme.typography.fontSizes.lg,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
      textAlign: 'center',
      letterSpacing: -0.2,
    },
    titleLeft: {
      textAlign: 'left',
    },
    subtitle: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
      textAlign: 'center',
      marginTop: 2,
    },
  });
