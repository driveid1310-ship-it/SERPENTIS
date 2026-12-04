import React, { useMemo, useRef, useState } from 'react';
import { View, TextInput, StyleSheet, Text } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import type { ThemeTokens } from '../../theme/themes';
import AppIcon from '../Icon/AppIcon';

export interface OtpInputProps {
  length?: number;
  value: string;
  onChange?: (value: string) => void;
  onChangeValue?: (value: string) => void;
  error?: string;
  errorMessage?: string;
  autoFocus?: boolean;
}

const OtpInput = ({
  length = 6,
  value,
  onChange,
  onChangeValue,
  error,
  errorMessage,
  autoFocus,
}: OtpInputProps) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const displayError = error || errorMessage;

  const [focusedIndex, setFocusedIndex] = useState<number | null>(
    autoFocus ? 0 : null,
  );
  const inputs = useRef<Array<TextInput | null>>([]);

  const handleTextChange = (text: string, index: number) => {
    const cleaned = text.replace(/[^0-9]/g, '');
    const newValue = value.split('');
    newValue[index] = cleaned.slice(-1);
    const finalValue = newValue.join('').substring(0, length);
    if (onChange) onChange(finalValue);
    if (onChangeValue) onChangeValue(finalValue);

    if (cleaned && index < length - 1) {
      inputs.current[index + 1]?.focus();
    }
  };

  const handleKeyPress = (e: { nativeEvent: { key: string } }, index: number) => {
    if (e.nativeEvent.key === 'Backspace' && !value[index] && index > 0) {
      inputs.current[index - 1]?.focus();
      const newValue = value.split('');
      newValue[index - 1] = '';
      const next = newValue.join('');
      if (onChange) onChange(next);
      if (onChangeValue) onChangeValue(next);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.inputsContainer}>
        {Array.from({ length }).map((_, index) => {
          const filled = Boolean(value[index]);
          return (
            <TextInput
              key={index}
              ref={(ref) => {
                inputs.current[index] = ref;
              }}
              style={[
                styles.input,
                filled && styles.inputFilled,
                focusedIndex === index && styles.inputFocused,
                displayError && styles.inputError,
              ]}
              maxLength={1}
              keyboardType="number-pad"
              value={value[index] || ''}
              onChangeText={(text) => handleTextChange(text, index)}
              onKeyPress={(e) => handleKeyPress(e, index)}
              onFocus={() => setFocusedIndex(index)}
              onBlur={() => setFocusedIndex(null)}
              selectTextOnFocus
              autoFocus={autoFocus && index === 0}
              accessibilityLabel={`Verification digit ${index + 1}`}
            />
          );
        })}
      </View>
      {displayError ? (
        <View style={styles.errorRow}>
          <AppIcon name="alert-circle" size="xs" color={theme.colors.error} />
          <Text style={styles.errorText}>{displayError}</Text>
        </View>
      ) : null}
    </View>
  );
};

export default OtpInput;

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    container: {
      width: '100%',
      marginBottom: theme.spacing.md,
    },
    inputsContainer: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: theme.spacing.sm,
    },
    input: {
      flex: 1,
      height: 54,
      backgroundColor: theme.colors.surfaceMuted,
      borderWidth: 1.25,
      borderColor: theme.colors.border,
      borderRadius: theme.radius.md,
      textAlign: 'center',
      fontSize: theme.typography.h2,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
    },
    inputFilled: {
      borderColor: theme.colors.borderStrong,
      backgroundColor: theme.colors.surface,
    },
    inputFocused: {
      borderColor: theme.colors.primary,
      backgroundColor: theme.colors.primarySoft,
    },
    inputError: {
      borderColor: theme.colors.error,
    },
    errorRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      marginTop: theme.spacing.sm,
    },
    errorText: {
      color: theme.colors.error,
      fontSize: theme.typography.fontSizes.xs,
    },
  });
