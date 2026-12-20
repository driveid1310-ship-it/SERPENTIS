import React, { useMemo } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import type { ThemeTokens } from '../../theme/themes';
import AppIcon, { type AppIconName } from '../Icon/AppIcon';

export type ChoiceChipTone = 'primary' | 'info' | 'warning' | 'danger';

export interface ChoiceChipProps {
  label: string;
  onPress: () => void;
  selected?: boolean;
  disabled?: boolean;
  size?: 'sm' | 'md';
  tone?: ChoiceChipTone;
  leftIcon?: AppIconName;
  rightIcon?: AppIconName;
  fullWidth?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  testID?: string;
}

export default function ChoiceChip({
  label,
  onPress,
  selected = false,
  disabled = false,
  size = 'md',
  tone = 'primary',
  leftIcon,
  rightIcon,
  fullWidth = false,
  accessibilityLabel,
  style,
  textStyle,
  testID,
}: ChoiceChipProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const toneColor =
    tone === 'danger'
      ? theme.colors.error
      : tone === 'warning'
        ? theme.colors.warning
        : tone === 'info'
          ? theme.colors.info
          : theme.colors.primary;

  const toneSoft =
    tone === 'danger'
      ? theme.colors.errorSoft
      : tone === 'warning'
        ? theme.colors.warningSoft
        : tone === 'info'
          ? theme.colors.infoSoft
          : theme.colors.primarySoft;

  const activeIconColor = selected ? toneColor : theme.colors.textSecondary;

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      hitSlop={size === 'sm' ? 4 : 2}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected, disabled }}
      style={({ pressed }) => [
        styles.base,
        size === 'sm' ? styles.sizeSm : styles.sizeMd,
        fullWidth && styles.fullWidth,
        selected && {
          borderColor: toneColor,
          backgroundColor: toneSoft,
        },
        pressed && !disabled && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}
    >
      {leftIcon ? (
        <View style={styles.leftIconWrap}>
          <AppIcon name={leftIcon} size="xs" color={activeIconColor} />
        </View>
      ) : null}
      <Text
        style={[
          styles.label,
          size === 'sm' && styles.labelSm,
          selected && { color: toneColor, fontWeight: theme.typography.fontWeights.bold },
          textStyle,
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
      {rightIcon ? (
        <View style={styles.rightIconWrap}>
          <AppIcon name={rightIcon} size="xs" color={activeIconColor} />
        </View>
      ) : null}
    </Pressable>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    base: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: theme.radius.round,
      borderWidth: 1,
      borderColor: theme.colors.borderStrong,
      backgroundColor: theme.colors.surface,
    },
    sizeSm: {
      minHeight: 38,
      paddingHorizontal: 12,
      paddingVertical: 7,
    },
    sizeMd: {
      minHeight: 44,
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    fullWidth: {
      width: '100%',
    },
    pressed: {
      opacity: 0.82,
      transform: [{ scale: 0.97 }],
    },
    disabled: {
      opacity: 0.48,
    },
    leftIconWrap: {
      marginRight: 6,
    },
    rightIconWrap: {
      marginLeft: 6,
    },
    label: {
      fontSize: theme.typography.fontSizes.sm,
      fontWeight: theme.typography.fontWeights.semibold,
      color: theme.colors.textSecondary,
      flexShrink: 1,
    },
    labelSm: {
      fontSize: theme.typography.fontSizes.xs,
    },
  });
