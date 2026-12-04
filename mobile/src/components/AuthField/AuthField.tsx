import React, { forwardRef } from 'react';
import { TextInput, type TextInputProps } from 'react-native';
import AppInput from '../Input/AppInput';

export interface AuthFieldProps extends TextInputProps {
  label: string;
  error?: string;
  errorMessage?: string;
  isPassword?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  onRightIconPress?: () => void;
}

const AuthField = forwardRef<TextInput, AuthFieldProps>(
  (
    {
      label,
      error,
      errorMessage,
      isPassword,
      leftIcon,
      rightIcon,
      onRightIconPress,
      ...rest
    },
    ref,
  ) => {
    return (
      <AppInput
        ref={ref}
        label={label}
        error={error}
        errorMessage={errorMessage}
        isPassword={isPassword}
        leftIcon={leftIcon}
        rightIcon={rightIcon}
        onRightIconPress={onRightIconPress}
        {...rest}
      />
    );
  },
);

AuthField.displayName = 'AuthField';
export default AuthField;
