import React, { useCallback, useMemo, useState } from 'react';
import {
  Pressable,
  Text,
  View,
  ActivityIndicator,
  StyleSheet,
  type Insets,
  type StyleProp,
  type ViewStyle,
  type TextStyle,
} from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withSpring,
} from 'react-native-reanimated';
import { useTheme } from '../../context/ThemeContext';
import type { ThemeTokens } from '../../theme/themes';

export type AppButtonVariant =
  | 'primary'
  | 'secondary'
  | 'outline'
  | 'tertiary'
  | 'ghost'
  | 'danger'
  | 'destructive';

export type AppButtonSize = 'sm' | 'md' | 'lg';

export interface AppButtonProps {
  label: string;
  onPress: () => void;
  variant?: AppButtonVariant;
  size?: AppButtonSize;
  loading?: boolean;
  loadingLabel?: string;
  disabled?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  fullWidth?: boolean;
  hitSlop?: Insets | number;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
}

// Reanimated v4 + RN New Architecture: apply animatedStyle to Animated.View
// wrapper rather than Pressable's style callback so button styles always render.

function resolveCanonicalVariant(
  variant: AppButtonVariant,
): 'primary' | 'secondary' | 'outline' | 'tertiary' | 'danger' | 'destructive' {
  if (variant === 'ghost') {
    return 'tertiary';
  }
  return variant;
}

export default function AppButton({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  loading = false,
  loadingLabel,
  disabled = false,
  leftIcon,
  rightIcon,
  style,
  textStyle,
  fullWidth = true,
  hitSlop,
  accessibilityLabel,
  accessibilityHint,
  testID,
}: AppButtonProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const scale = useSharedValue(1);
  const [pressed, setPressed] = useState(false);
  const canonicalVariant = resolveCanonicalVariant(variant);
  const isInteractionDisabled = disabled || loading;
  const resolvedHitSlop =
    hitSlop ?? (size === 'sm' ? { top: 4, bottom: 4, left: 4, right: 4 } : undefined);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePressIn = useCallback(() => {
    if (isInteractionDisabled) {
      return;
    }
    setPressed(true);
    scale.value = withTiming(0.975, { duration: 85 });
  }, [isInteractionDisabled, scale]);

  const handlePressOut = useCallback(() => {
    setPressed(false);
    if (isInteractionDisabled) {
      return;
    }
    scale.value = withSpring(1, { damping: 15, stiffness: 240 });
  }, [isInteractionDisabled, scale]);

  const handlePress = useCallback(() => {
    if (isInteractionDisabled) {
      return;
    }
    onPress();
  }, [isInteractionDisabled, onPress]);

  const indicatorColor =
    canonicalVariant === 'primary'
      ? theme.colors.onPrimary
      : canonicalVariant === 'danger'
        ? theme.colors.white
        : canonicalVariant === 'destructive'
          ? theme.colors.error
          : theme.colors.primary;

  return (
    <Animated.View style={[fullWidth && styles.fullWidth, animatedStyle]}>
      <Pressable
        testID={testID}
        onPress={handlePress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        disabled={isInteractionDisabled}
        hitSlop={resolvedHitSlop}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityHint={accessibilityHint}
        accessibilityState={{ disabled: isInteractionDisabled, busy: loading }}
        style={[
          styles.base,
          styles[`size_${size}`],
          styles[canonicalVariant],
          fullWidth && styles.fullWidth,
          pressed && !isInteractionDisabled && styles.pressed,
          pressed && !isInteractionDisabled && styles[`pressed_${canonicalVariant}`],
          isInteractionDisabled && styles.disabled,
          style,
        ]}
      >
      {loading ? (
        <View style={styles.content}>
          <ActivityIndicator color={indicatorColor} size="small" />
          {loadingLabel ? (
            <Text
              style={[
                styles.labelBase,
                styles[`labelSize_${size}`],
                styles[`label_${canonicalVariant}`],
                styles.loadingLabelText,
                textStyle,
              ]}
              numberOfLines={1}
            >
              {loadingLabel}
            </Text>
          ) : null}
        </View>
      ) : (
        <View style={styles.content}>
          {leftIcon ? <View style={styles.iconLeft}>{leftIcon}</View> : null}
          <Text
            style={[
              styles.labelBase,
              styles[`labelSize_${size}`],
              styles[`label_${canonicalVariant}`],
              textStyle,
            ]}
            numberOfLines={1}
          >
            {label}
          </Text>
          {rightIcon ? <View style={styles.iconRight}>{rightIcon}</View> : null}
        </View>
      )}
      </Pressable>
    </Animated.View>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    base: {
      alignItems: 'center',
      justifyContent: 'center',
      flexDirection: 'row',
      overflow: 'hidden',
    },
    size_sm: {
      minHeight: 40,
      paddingVertical: 9,
      paddingHorizontal: 14,
      borderRadius: 11,
    },
    size_md: {
      minHeight: 48,
      paddingVertical: 12,
      paddingHorizontal: 18,
      borderRadius: theme.radius.md,
    },
    size_lg: {
      minHeight: 54,
      paddingVertical: 14,
      paddingHorizontal: 22,
      borderRadius: theme.radius.lg,
    },
    fullWidth: {
      width: '100%',
    },
    primary: {
      backgroundColor: theme.colors.primary,
      borderWidth: 1,
      borderColor: theme.colors.primaryDark,
      ...theme.shadows.sm,
    },
    secondary: {
      backgroundColor: theme.colors.surfaceElevated,
      borderWidth: 1,
      borderColor: theme.colors.borderStrong,
    },
    outline: {
      backgroundColor: theme.colors.primarySoft,
      borderWidth: 1.25,
      borderColor: theme.colors.primary + '88',
    },
    tertiary: {
      backgroundColor: 'transparent',
    },
    danger: {
      backgroundColor: theme.colors.error,
      borderWidth: 1,
      borderColor: theme.colors.error,
      ...theme.shadows.sm,
    },
    destructive: {
      backgroundColor: theme.colors.errorSoft,
      borderWidth: 1.25,
      borderColor: theme.colors.error + '70',
    },
    pressed: {
      opacity: 0.9,
    },
    pressed_primary: {
      backgroundColor: theme.colors.primaryDark,
    },
    pressed_secondary: {
      backgroundColor: theme.colors.surfaceMuted,
    },
    pressed_outline: {
      backgroundColor: theme.colors.primary + '26',
    },
    pressed_tertiary: {
      backgroundColor: theme.colors.primarySoft,
    },
    pressed_danger: {
      opacity: 0.85,
    },
    pressed_destructive: {
      backgroundColor: theme.colors.error + '24',
    },
    disabled: {
      opacity: 0.48,
    },
    content: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
    },
    iconLeft: {
      marginRight: theme.spacing.sm,
    },
    iconRight: {
      marginLeft: theme.spacing.sm,
    },
    loadingLabelText: {
      marginLeft: theme.spacing.sm,
    },
    labelBase: {
      fontWeight: theme.typography.fontWeights.semibold,
      letterSpacing: 0.2,
      flexShrink: 1,
    },
    labelSize_sm: {
      fontSize: theme.typography.fontSizes.sm,
    },
    labelSize_md: {
      fontSize: theme.typography.fontSizes.md,
    },
    labelSize_lg: {
      fontSize: theme.typography.fontSizes.md,
      fontWeight: theme.typography.fontWeights.bold,
    },
    label_primary: {
      color: theme.colors.onPrimary,
    },
    label_secondary: {
      color: theme.colors.text,
    },
    label_outline: {
      color: theme.colors.primary,
    },
    label_tertiary: {
      color: theme.colors.primary,
    },
    label_danger: {
      color: theme.colors.white,
    },
    label_destructive: {
      color: theme.colors.error,
    },
  });
