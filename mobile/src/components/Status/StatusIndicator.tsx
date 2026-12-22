import React, { useMemo } from 'react';
import { Pressable, View, Text, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import type { ThemeTokens } from '../../theme/themes';
import AppIcon, { type AppIconName } from '../Icon/AppIcon';

export type StatusTone =
  | 'neutral'
  | 'primary'
  | 'info'
  | 'success'
  | 'warning'
  | 'danger';

export interface StatusBadgeProps {
  label: string;
  tone?: StatusTone;
  colorHex?: string;
  icon?: AppIconName;
  dot?: boolean;
  size?: 'sm' | 'md';
  style?: StyleProp<ViewStyle>;
}

export function StatusBadge({
  label,
  tone = 'neutral',
  colorHex,
  icon,
  dot = false,
  size = 'sm',
  style,
}: StatusBadgeProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const toneColors = useMemo(() => {
    if (colorHex) {
      return {
        fg: colorHex,
        bg: `${colorHex}1C`,
        border: `${colorHex}45`,
      };
    }
    switch (tone) {
      case 'primary':
        return {
          fg: theme.colors.primary,
          bg: theme.colors.primarySoft,
          border: theme.colors.primary + '40',
        };
      case 'info':
        return {
          fg: theme.colors.info,
          bg: theme.colors.infoSoft,
          border: theme.colors.info + '40',
        };
      case 'success':
        return {
          fg: theme.colors.success,
          bg: theme.colors.successSoft,
          border: theme.colors.success + '40',
        };
      case 'warning':
        return {
          fg: theme.colors.warning,
          bg: theme.colors.warningSoft,
          border: theme.colors.warning + '40',
        };
      case 'danger':
        return {
          fg: theme.colors.error,
          bg: theme.colors.errorSoft,
          border: theme.colors.error + '40',
        };
      default:
        return {
          fg: theme.colors.textSecondary,
          bg: theme.colors.surfaceMuted,
          border: theme.colors.border,
        };
    }
  }, [colorHex, tone, theme]);

  return (
    <View
      style={[
        styles.badge,
        size === 'md' && styles.badgeMd,
        {
          backgroundColor: toneColors.bg,
          borderColor: toneColors.border,
        },
        style,
      ]}
    >
      {dot ? (
        <View style={[styles.dot, { backgroundColor: toneColors.fg }]} />
      ) : null}
      {icon ? <AppIcon name={icon} size={12} color={toneColors.fg} /> : null}
      <Text
        style={[
          styles.badgeText,
          size === 'md' && styles.badgeTextMd,
          { color: toneColors.fg },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </View>
  );
}

export interface StatusDotProps {
  tone?: StatusTone;
  label?: string;
}

export function StatusDot({ tone = 'success', label }: StatusDotProps) {
  const { theme } = useTheme();
  const color =
    tone === 'success'
      ? theme.colors.success
      : tone === 'warning'
        ? theme.colors.warning
        : tone === 'danger'
          ? theme.colors.error
          : tone === 'info'
            ? theme.colors.info
            : theme.colors.primary;

  return (
    <View style={staticStyles.dotRow}>
      <View style={[staticStyles.liveDot, { backgroundColor: color }]} />
      {label ? (
        <Text style={[staticStyles.dotLabel, { color: theme.colors.textSecondary }]}>
          {label}
        </Text>
      ) : null}
    </View>
  );
}

export interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onActionPress?: () => void;
  style?: StyleProp<ViewStyle>;
}

export function SectionHeader({
  title,
  subtitle,
  actionLabel,
  onActionPress,
  style,
}: SectionHeaderProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  return (
    <View style={[styles.sectionHeader, style]}>
      <View style={styles.sectionHeaderText}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {subtitle ? <Text style={styles.sectionSubtitle}>{subtitle}</Text> : null}
      </View>
      {actionLabel && onActionPress ? (
        <Pressable
          onPress={onActionPress}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          style={({ pressed }) => [
            styles.sectionActionBtn,
            pressed && styles.sectionActionPressed,
          ]}
        >
          <Text style={styles.sectionAction}>{actionLabel}</Text>
          <AppIcon name="chevron-right" size="xs" color={theme.colors.primary} />
        </Pressable>
      ) : null}
    </View>
  );
}

const staticStyles = StyleSheet.create({
  dotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  dotLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
});

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    badge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: theme.radius.round,
      borderWidth: 1,
      alignSelf: 'flex-start',
    },
    badgeMd: {
      paddingHorizontal: 10,
      paddingVertical: 5,
    },
    dot: {
      width: 6,
      height: 6,
      borderRadius: 3,
    },
    badgeText: {
      fontSize: 11,
      fontWeight: theme.typography.fontWeights.semibold,
      letterSpacing: 0.2,
    },
    badgeTextMd: {
      fontSize: 12,
    },
    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      justifyContent: 'space-between',
      marginBottom: theme.spacing.sm,
    },
    sectionHeaderText: {
      flex: 1,
      paddingRight: theme.spacing.sm,
    },
    sectionTitle: {
      fontSize: theme.typography.fontSizes.lg,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
      letterSpacing: -0.2,
    },
    sectionSubtitle: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
      marginTop: 2,
    },
    sectionActionBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
      paddingHorizontal: 8,
      paddingVertical: 6,
      borderRadius: theme.radius.sm,
    },
    sectionActionPressed: {
      backgroundColor: theme.colors.primarySoft,
    },
    sectionAction: {
      fontSize: theme.typography.fontSizes.sm,
      fontWeight: theme.typography.fontWeights.semibold,
      color: theme.colors.primary,
    },
  });

