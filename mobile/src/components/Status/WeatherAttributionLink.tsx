import React, { useCallback, useMemo } from 'react';
import {
  Linking,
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
import AppIcon from '../Icon/AppIcon';

export const WEATHERAPI_ATTRIBUTION_URL = 'https://www.weatherapi.com/';
export const OPEN_METEO_ATTRIBUTION_URL = 'https://open-meteo.com/';

export function resolveWeatherAttributionUrl(
  provider?: string | null,
  attribution?: string | null,
): string | null {
  const combined = `${provider ?? ''} ${attribution ?? ''}`.toLowerCase();
  if (combined.includes('fallback') || combined.includes('unavailable')) {
    return null;
  }
  if (combined.includes('weatherapi')) {
    return WEATHERAPI_ATTRIBUTION_URL;
  }
  if (combined.includes('open-meteo')) {
    return OPEN_METEO_ATTRIBUTION_URL;
  }
  return null;
}

export function resolveWeatherAttributionText(
  provider?: string | null,
  attribution?: string | null,
): string | null {
  const trimmed = attribution?.trim();
  if (trimmed) return trimmed;
  const normalized = (provider ?? '').toLowerCase();
  if (normalized.includes('weatherapi')) {
    return 'Powered by WeatherAPI.com';
  }
  if (normalized.includes('open-meteo')) {
    return 'Weather data by Open-Meteo.com (CC BY 4.0)';
  }
  return null;
}

interface WeatherAttributionLinkProps {
  provider?: string | null;
  attribution?: string | null;
  containerStyle?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
}

export default function WeatherAttributionLink({
  provider,
  attribution,
  containerStyle,
  textStyle,
}: WeatherAttributionLinkProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const label = resolveWeatherAttributionText(provider, attribution);
  const url = resolveWeatherAttributionUrl(provider, attribution);

  const handleOpen = useCallback(() => {
    if (!url) return;
    Linking.openURL(url).catch(() => {});
  }, [url]);

  if (!label) return null;

  if (!url) {
    return (
      <View style={[styles.wrap, containerStyle]}>
        <Text style={[styles.text, textStyle]}>{label}</Text>
      </View>
    );
  }

  return (
    <Pressable
      onPress={handleOpen}
      accessibilityRole="link"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.wrap, pressed && styles.pressed, containerStyle]}
    >
      <Text style={[styles.text, styles.linkText, textStyle]}>{label}</Text>
      <AppIcon name="external-link" size={11} color={theme.colors.primary} />
    </Pressable>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    wrap: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
    },
    pressed: {
      opacity: 0.7,
    },
    text: {
      fontSize: 11,
      color: theme.colors.textTertiary,
      textAlign: 'center',
    },
    linkText: {
      color: theme.colors.primary,
      textDecorationLine: 'underline',
    },
  });
