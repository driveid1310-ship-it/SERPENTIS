import React, { useCallback, useMemo } from 'react';
import {
  View,
  Pressable,
  StyleSheet,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withSpring,
} from 'react-native-reanimated';
import { useTheme } from '../../context/ThemeContext';
import type { ThemeTokens } from '../../theme/themes';

export type AppCardElevation = 'none' | 'sm' | 'md' | 'lg';
export type AppCardVariant = 'default' | 'elevated' | 'tinted' | 'outlined';

export interface AppCardProps {
  children: React.ReactNode;
  elevation?: AppCardElevation;
  variant?: AppCardVariant;
  padded?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export default function AppCard({
  children,
  elevation = 'sm',
  variant = 'default',
  padded = true,
  onPress,
  style,
  testID,
}: AppCardProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const scale = useSharedValue(1);
  const elevationStyle = theme.shadows[elevation];
  const isPressable = typeof onPress === 'function';

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePressIn = useCallback(() => {
    if (!isPressable) {
      return;
    }
    scale.value = withTiming(0.985, { duration: 90 });
  }, [isPressable, scale]);

  const handlePressOut = useCallback(() => {
    if (!isPressable) {
      return;
    }
    scale.value = withSpring(1, { damping: 16, stiffness: 240 });
  }, [isPressable, scale]);

  const cardStyle: StyleProp<ViewStyle>[] = [
    styles.base,
    styles[variant],
    padded && styles.padded,
    elevation !== 'none' && elevationStyle,
    style,
  ];

  if (isPressable) {
    return (
      <AnimatedPressable
        testID={testID}
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        accessibilityRole="button"
        style={[cardStyle, animatedStyle]}
      >
        {children}
      </AnimatedPressable>
    );
  }

  return (
    <View testID={testID} style={cardStyle}>
      {children}
    </View>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    base: {
      borderRadius: theme.radius.lg,
      borderWidth: 1,
    },
    default: {
      backgroundColor: theme.colors.surface,
      borderColor: theme.colors.border,
    },
    elevated: {
      backgroundColor: theme.colors.surfaceElevated,
      borderColor: theme.colors.borderStrong,
    },
    tinted: {
      backgroundColor: theme.colors.primarySoft,
      borderColor: theme.colors.primary + '38',
    },
    outlined: {
      backgroundColor: 'transparent',
      borderColor: theme.colors.borderStrong,
    },
    padded: {
      padding: theme.spacing.md,
    },
  });
