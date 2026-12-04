import React, { useCallback, useMemo } from 'react';
import {
  Pressable,
  Text,
  View,
  ActivityIndicator,
  StyleSheet,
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

export type AppButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
export type AppButtonSize = 'sm' | 'md' | 'lg';

export interface AppButtonProps {
  label: string;
  onPress: () => void;
  variant?: AppButtonVariant;
  size?: AppButtonSize;
  loading?: boolean;
  disabled?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  fullWidth?: boolean;
  testID?: string;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export default function AppButton({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  leftIcon,
  rightIcon,
  style,
  textStyle,
  fullWidth = true,
  testID,
}: AppButtonProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const scale = useSharedValue(1);
  const isInteractionDisabled = disabled || loading;

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePressIn = useCallback(() => {
    if (isInteractionDisabled) {
      return;
    }
    scale.value = withTiming(0.97, { duration: 90 });
  }, [isInteractionDisabled, scale]);

  const handlePressOut = useCallback(() => {
    if (isInteractionDisabled) {
      return;
    }
    scale.value = withSpring(1, { damping: 14, stiffness: 220 });
  }, [isInteractionDisabled, scale]);

  const handlePress = useCallback(() => {
    if (isInteractionDisabled) {
      return;
    }
    onPress();
  }, [isInteractionDisabled, onPress]);

  const indicatorColor =
    variant === 'primary'
      ? theme.colors.onPrimary
      : variant === 'danger'
        ? theme.colors.white
        : theme.colors.primary;

  return (
    <AnimatedPressable
      testID={testID}
      onPress={handlePress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      disabled={isInteractionDisabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: isInteractionDisabled, busy: loading }}
      style={[
        styles.base,
        styles[`size_${size}`],
        styles[variant],
        fullWidth && styles.fullWidth,
        isInteractionDisabled && styles.disabled,
        style,
        animatedStyle,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={indicatorColor} size="small" />
      ) : (
        <View style={styles.content}>
          {leftIcon ? <View style={styles.iconLeft}>{leftIcon}</View> : null}
          <Text
            style={[
              styles.labelBase,
              styles[`labelSize_${size}`],
              styles[`label_${variant}`],
              textStyle,
            ]}
            numberOfLines={1}
          >
            {label}
          </Text>
          {rightIcon ? <View style={styles.iconRight}>{rightIcon}</View> : null}
        </View>
      )}
    </AnimatedPressable>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    base: {
      borderRadius: theme.radius.md,
      alignItems: 'center',
      justifyContent: 'center',
      flexDirection: 'row',
    },
    size_sm: {
      minHeight: 38,
      paddingVertical: 8,
      paddingHorizontal: 14,
    },
    size_md: {
      minHeight: 48,
      paddingVertical: 12,
      paddingHorizontal: 18,
    },
    size_lg: {
      minHeight: 54,
      paddingVertical: 14,
      paddingHorizontal: 22,
    },
    fullWidth: {
      width: '100%',
    },
    primary: {
      backgroundColor: theme.colors.primary,
    },
    secondary: {
      backgroundColor: theme.colors.surfaceElevated,
      borderWidth: 1,
      borderColor: theme.colors.borderStrong,
    },
    outline: {
      backgroundColor: 'transparent',
      borderWidth: 1.25,
      borderColor: theme.colors.primary,
    },
    ghost: {
      backgroundColor: 'transparent',
    },
    danger: {
      backgroundColor: theme.colors.error,
    },
    disabled: {
      opacity: 0.5,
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
    labelBase: {
      fontWeight: theme.typography.fontWeights.semibold,
      letterSpacing: 0.25,
    },
    labelSize_sm: {
      fontSize: theme.typography.fontSizes.sm,
    },
    labelSize_md: {
      fontSize: theme.typography.fontSizes.md,
    },
    labelSize_lg: {
      fontSize: theme.typography.fontSizes.md,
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
    label_ghost: {
      color: theme.colors.primary,
    },
    label_danger: {
      color: theme.colors.white,
    },
  });
