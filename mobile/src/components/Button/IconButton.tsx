import React, { useMemo } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import type { ThemeTokens } from '../../theme/themes';
import AppIcon, { type AppIconName, type AppIconSize } from '../Icon/AppIcon';

export type IconButtonVariant =
  | 'surface'
  | 'tinted'
  | 'primary'
  | 'ghost'
  | 'danger';

export interface IconButtonProps {
  icon: AppIconName;
  onPress: () => void;
  accessibilityLabel: string;
  accessibilityHint?: string;
  variant?: IconButtonVariant;
  shape?: 'circle' | 'rounded';
  size?: 'sm' | 'md' | 'lg';
  iconSize?: AppIconSize;
  color?: string;
  badgeCount?: number;
  active?: boolean;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const CONTAINER_DIMENSION = {
  sm: 40,
  md: 44,
  lg: 48,
} as const;

export default function IconButton({
  icon,
  onPress,
  accessibilityLabel,
  accessibilityHint,
  variant = 'surface',
  shape = 'circle',
  size = 'md',
  iconSize,
  color,
  badgeCount,
  active = false,
  loading = false,
  disabled = false,
  style,
  testID,
}: IconButtonProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const dim = CONTAINER_DIMENSION[size];
  const radius = shape === 'rounded' ? theme.radius.md : dim / 2;
  const resolvedVariant: IconButtonVariant =
    active && variant === 'surface' ? 'tinted' : variant;
  const isDisabled = disabled || loading;

  const resolvedIconSize: AppIconSize =
    iconSize ?? (size === 'sm' ? 'sm' : size === 'lg' ? 'lg' : 'md');

  const resolvedColor =
    color ??
    (resolvedVariant === 'primary'
      ? theme.colors.onPrimary
      : resolvedVariant === 'tinted'
        ? theme.colors.primary
        : resolvedVariant === 'danger'
          ? theme.colors.error
          : theme.colors.text);

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={isDisabled}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isDisabled, selected: active, busy: loading }}
      style={({ pressed }) => [
        styles.base,
        { width: dim, height: dim, borderRadius: radius },
        styles[resolvedVariant],
        pressed && !isDisabled && styles.pressed,
        isDisabled && styles.disabled,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={resolvedColor} size="small" />
      ) : (
        <AppIcon name={icon} size={resolvedIconSize} color={resolvedColor} />
      )}
      {typeof badgeCount === 'number' && badgeCount > 0 ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>
            {badgeCount > 9 ? '9+' : badgeCount}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    base: {
      alignItems: 'center',
      justifyContent: 'center',
      position: 'relative',
    },
    surface: {
      backgroundColor: theme.colors.surface,
      borderWidth: 1,
      borderColor: theme.colors.borderStrong,
      ...theme.shadows.sm,
    },
    tinted: {
      backgroundColor: theme.colors.primarySoft,
      borderWidth: 1,
      borderColor: theme.colors.primary + '55',
    },
    primary: {
      backgroundColor: theme.colors.primary,
      borderWidth: 1,
      borderColor: theme.colors.primaryDark,
      ...theme.shadows.sm,
    },
    ghost: {
      backgroundColor: 'transparent',
    },
    danger: {
      backgroundColor: theme.colors.errorSoft,
      borderWidth: 1,
      borderColor: theme.colors.error + '55',
    },
    pressed: {
      opacity: 0.78,
      transform: [{ scale: 0.94 }],
    },
    disabled: {
      opacity: 0.45,
    },
    badge: {
      position: 'absolute',
      top: -3,
      right: -3,
      minWidth: 18,
      height: 18,
      borderRadius: 9,
      paddingHorizontal: 4,
      backgroundColor: theme.colors.error,
      borderWidth: 1.5,
      borderColor: theme.colors.background,
      alignItems: 'center',
      justifyContent: 'center',
    },
    badgeText: {
      fontSize: 10,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.white,
    },
  });
