import React, { forwardRef, useMemo, useState } from 'react';
import {
  View,
  TextInput,
  StyleSheet,
  Text,
  Pressable,
  type TextInputProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import type { ThemeTokens } from '../../theme/themes';
import AppIcon from '../Icon/AppIcon';

export interface AppInputProps extends TextInputProps {
  label?: string;
  helperText?: string;
  error?: string;
  errorMessage?: string;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  onRightIconPress?: () => void;
  isPassword?: boolean;
  containerStyle?: StyleProp<ViewStyle>;
}

const AppInput = forwardRef<TextInput, AppInputProps>(
  (
    {
      label,
      helperText,
      error,
      errorMessage,
      leftIcon,
      rightIcon,
      onRightIconPress,
      isPassword = false,
      containerStyle,
      style,
      onFocus,
      onBlur,
      multiline,
      ...rest
    },
    ref,
  ) => {
    const { theme } = useTheme();
    const styles = useMemo(() => createStyles(theme), [theme]);
    const [focused, setFocused] = useState(false);
    const [passwordVisible, setPasswordVisible] = useState(false);

    const displayError = error || errorMessage;
    const secureEntry = isPassword ? !passwordVisible : rest.secureTextEntry;

    return (
      <View style={[styles.container, containerStyle]}>
        {label ? <Text style={styles.label}>{label}</Text> : null}
        <View
          style={[
            styles.inputContainer,
            multiline && styles.inputMultiline,
            focused && styles.inputFocused,
            displayError ? styles.inputError : undefined,
          ]}
        >
          {leftIcon ? <View style={styles.leftIconContainer}>{leftIcon}</View> : null}
          <TextInput
            ref={ref}
            style={[
              styles.input,
              multiline && styles.textAreaInput,
              style,
            ]}
            placeholderTextColor={theme.colors.placeholder}
            secureTextEntry={secureEntry}
            multiline={multiline}
            onFocus={(e) => {
              setFocused(true);
              onFocus?.(e);
            }}
            onBlur={(e) => {
              setFocused(false);
              onBlur?.(e);
            }}
            {...rest}
          />
          {isPassword ? (
            <Pressable
              onPress={() => setPasswordVisible((prev) => !prev)}
              style={styles.rightIconContainer}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={passwordVisible ? 'Hide password' : 'Show password'}
            >
              <AppIcon
                name={passwordVisible ? 'eye-off' : 'eye'}
                size="sm"
                color={theme.colors.textSecondary}
              />
            </Pressable>
          ) : rightIcon ? (
            <Pressable
              onPress={onRightIconPress}
              style={styles.rightIconContainer}
              disabled={!onRightIconPress}
              hitSlop={8}
            >
              {rightIcon}
            </Pressable>
          ) : null}
        </View>
        {displayError ? (
          <View style={styles.errorRow}>
            <AppIcon name="alert-circle" size="xs" color={theme.colors.error} />
            <Text style={styles.errorText}>{displayError}</Text>
          </View>
        ) : helperText ? (
          <Text style={styles.helperText}>{helperText}</Text>
        ) : null}
      </View>
    );
  },
);

AppInput.displayName = 'AppInput';
export default AppInput;

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    container: {
      width: '100%',
      marginBottom: theme.spacing.md,
    },
    label: {
      fontSize: theme.typography.fontSizes.xs,
      fontWeight: theme.typography.fontWeights.semibold,
      color: theme.colors.textSecondary,
      marginBottom: 6,
      letterSpacing: 0.2,
    },
    inputContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: theme.colors.surfaceMuted,
      borderWidth: 1,
      borderColor: theme.colors.border,
      borderRadius: theme.radius.md,
      minHeight: 48,
    },
    inputMultiline: {
      alignItems: 'flex-start',
      minHeight: 96,
      paddingVertical: theme.spacing.xs,
    },
    inputFocused: {
      borderColor: theme.colors.primary,
      backgroundColor: theme.colors.surface,
    },
    inputError: {
      borderColor: theme.colors.error,
    },
    input: {
      flex: 1,
      paddingHorizontal: theme.spacing.md,
      paddingVertical: 12,
      color: theme.colors.text,
      fontSize: theme.typography.fontSizes.md,
    },
    textAreaInput: {
      minHeight: 88,
      textAlignVertical: 'top',
    },
    leftIconContainer: {
      paddingLeft: theme.spacing.md,
    },
    rightIconContainer: {
      paddingRight: theme.spacing.md,
      paddingLeft: theme.spacing.xs,
    },
    errorRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      marginTop: 6,
    },
    errorText: {
      color: theme.colors.error,
      fontSize: theme.typography.fontSizes.xs,
      flex: 1,
    },
    helperText: {
      color: theme.colors.textTertiary,
      fontSize: theme.typography.fontSizes.xs,
      marginTop: 6,
    },
  });
