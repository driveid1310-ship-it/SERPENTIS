import React from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import AppButton from '../Button/AppButton';

export interface AuthButtonProps {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'outline';
  style?: StyleProp<ViewStyle>;
}

export default function AuthButton({
  label,
  onPress,
  loading,
  disabled,
  variant = 'primary',
  style,
}: AuthButtonProps) {
  return (
    <AppButton
      label={label}
      onPress={onPress}
      loading={loading}
      disabled={disabled}
      variant={variant}
      size="lg"
      style={style}
    />
  );
}
