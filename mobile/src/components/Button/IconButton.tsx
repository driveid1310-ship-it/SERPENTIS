import React, { useMemo } from 'react';
import {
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

export type IconButtonVariant = 'surface' | 'tinted' | 'ghost' | 'danger';

export interface IconButtonProps {
  icon: AppIconName;
  onPress: () => void;
  accessibilityLabel: string;
  variant?: IconButtonVariant;
  size?: 'sm' | 'md' | 'lg';
  iconSize?: AppIconSize;
  color?: string;
  badgeCount?: number;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const CONTAINER_DIMENSION = {
  sm: 36,
  md: 42,
  lg: 48,
} as const;

export default function IconButton({
  icon,
  onPress,
  accessibilityLabel,
  variant = 'surface',
  size = 'md',
  iconSize,
  color,
  badgeCount,
  disabled = false,
  style,
  testID,
}: IconButtonProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const dim = CONTAINER_DIMENSION[size];
  const resolvedIconSize: AppIconSize =
    iconSize ?? (size === 'sm' ? 'sm' : size === 'lg' ? 'lg' : 'md');

  const resolvedColor =
    color ??
    (variant === 'tinted'
      ? theme.colors.primary
      : variant === 'danger'
        ? theme.colors.error
        : theme.colors.text);

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [
        styles.base,
        { width: dim, height: dim, borderRadius: dim / 2 },
        styles[variant],
        pressed && !disabled && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}
    >
      <AppIcon name={icon} size={resolvedIconSize} color={resolvedColor} />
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
      borderColor: theme.colors.border,
    },
    tinted: {
      backgroundColor: theme.colors.primarySoft,
      borderWidth: 1,
      borderColor: theme.colors.primary + '33',
    },
    ghost: {
      backgroundColor: 'transparent',
    },
    danger: {
      backgroundColor: theme.colors.errorSoft,
      borderWidth: 1,
      borderColor: theme.colors.error + '40',
    },
    pressed: {
      opacity: 0.72,
      transform: [{ scale: 0.95 }],
    },
    disabled: {
      opacity: 0.45,
    },
    badge: {
      position: 'absolute',
      top: -2,
      right: -2,
      minWidth: 17,
      height: 17,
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

