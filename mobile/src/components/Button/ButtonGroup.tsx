import React, { useMemo } from 'react';
import {
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../context/ThemeContext';
import type { ThemeTokens } from '../../theme/themes';

export interface ButtonGroupProps {
  children: React.ReactNode;
  direction?: 'row' | 'column';
  spacing?: 'sm' | 'md';
  style?: StyleProp<ViewStyle>;
}

export function ButtonGroup({
  children,
  direction = 'row',
  spacing = 'sm',
  style,
}: ButtonGroupProps) {
  const { theme } = useTheme();
  const gap = spacing === 'md' ? theme.spacing.md : theme.spacing.sm;

  return (
    <View
      style={[
        direction === 'row' ? staticStyles.row : staticStyles.column,
        { gap },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export interface StickyActionBarProps {
  children: React.ReactNode;
  respectBottomInset?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function StickyActionBar({
  children,
  respectBottomInset = true,
  style,
}: StickyActionBarProps) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(theme), [theme]);

  return (
    <View
      style={[
        styles.stickyBar,
        {
          paddingBottom: respectBottomInset
            ? Math.max(insets.bottom, theme.spacing.sm)
            : theme.spacing.sm,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

const staticStyles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  column: {
    flexDirection: 'column',
  },
});

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    stickyBar: {
      borderTopWidth: 1,
      borderTopColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
      paddingHorizontal: theme.spacing.md,
      paddingTop: theme.spacing.sm,
      ...theme.shadows.md,
    },
  });
