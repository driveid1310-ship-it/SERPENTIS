import React from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import AppButton, { type AppButtonVariant } from '../Button/AppButton';

export interface AuthButtonProps {
  label: string;
  onPress: () => void;
  loading?: boolean;
  loadingLabel?: string;
  disabled?: boolean;
  variant?: AppButtonVariant;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

export default function AuthButton({
  label,
  onPress,
  loading,
  loadingLabel,
  disabled,
  variant = 'primary',
  accessibilityLabel,
  style,
}: AuthButtonProps) {
  return (
    <AppButton
      label={label}
      onPress={onPress}
      loading={loading}
      loadingLabel={loadingLabel}
      disabled={disabled}
      variant={variant}
      size="lg"
      accessibilityLabel={accessibilityLabel}
      style={style}
    />
  );
}
