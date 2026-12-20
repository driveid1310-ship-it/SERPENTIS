import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ImageResizeMode,
  type ImageStyle,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import type { ThemeTokens } from '../../theme/themes';
import { normalizeImageUri } from '../../utils/imageUrl';
import AppIcon from '../Icon/AppIcon';

export interface SafeImageProps {
  uri: string | null | undefined;
  allowLocal?: boolean;
  style?: StyleProp<ImageStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  resizeMode?: ImageResizeMode;
  accessibilityLabel?: string;
  showLoading?: boolean;
  showRetryOnError?: boolean;
  fallbackLabel?: string;
  compactFallback?: boolean;
  fallback?: React.ReactNode;
}

export default function SafeImage({
  uri,
  allowLocal = false,
  style,
  containerStyle,
  resizeMode = 'cover',
  accessibilityLabel,
  showLoading = true,
  showRetryOnError = false,
  fallbackLabel = 'Image unavailable',
  compactFallback = false,
  fallback,
}: SafeImageProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const normalizedUri = useMemo(
    () => normalizeImageUri(uri, { allowLocal }),
    [uri, allowLocal],
  );

  const [loading, setLoading] = useState(Boolean(normalizedUri));
  const [error, setError] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    setLoading(Boolean(normalizedUri));
    setError(false);
    setRetryCount(0);
  }, [normalizedUri]);

  if (!normalizedUri || error) {
    if (fallback !== undefined) {
      return <>{fallback}</>;
    }

    return (
      <View
        style={[
          styles.fallbackContainer,
          compactFallback && styles.fallbackCompact,
          containerStyle,
        ]}
      >
        <View style={compactFallback ? styles.fallbackRow : styles.fallbackCol}>
          <AppIcon
            name="image"
            size={compactFallback ? 'sm' : 'lg'}
            color={theme.colors.textTertiary}
          />
          <Text style={styles.fallbackText}>{fallbackLabel}</Text>
          {normalizedUri && showRetryOnError ? (
            <Pressable
              onPress={() => {
                setError(false);
                setLoading(true);
                setRetryCount((prev) => prev + 1);
              }}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Retry loading image"
              style={({ pressed }) => [
                styles.retryChip,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.retryText}>Retry</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, containerStyle]}>
      {showLoading && loading ? (
        <View style={styles.loadingOverlay}>
          <ActivityIndicator color={theme.colors.primary} size="small" />
        </View>
      ) : null}
      <Image
        key={`${normalizedUri}#${retryCount}`}
        source={{ uri: normalizedUri }}
        style={[styles.image, style]}
        resizeMode={resizeMode}
        accessibilityLabel={accessibilityLabel}
        onLoadStart={() => setLoading(true)}
        onLoad={() => setLoading(false)}
        onLoadEnd={() => setLoading(false)}
        onError={() => {
          setLoading(false);
          setError(true);
        }}
      />
    </View>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    container: {
      overflow: 'hidden',
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: theme.colors.surfaceMuted,
    },
    image: {
      width: '100%',
      height: '100%',
    },
    loadingOverlay: {
      ...(StyleSheet.absoluteFill as object),
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: theme.colors.surfaceMuted,
      zIndex: 1,
    },
    fallbackContainer: {
      overflow: 'hidden',
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: theme.colors.surfaceMuted,
      padding: theme.spacing.md,
    },
    fallbackCompact: {
      paddingVertical: theme.spacing.sm,
      paddingHorizontal: theme.spacing.md,
    },
    fallbackCol: {
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    fallbackRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    fallbackText: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
    },
    retryChip: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: theme.radius.round,
      borderWidth: 1,
      borderColor: theme.colors.primary,
      backgroundColor: theme.colors.primarySoft,
    },
    retryText: {
      fontSize: 11,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.primary,
    },
    pressed: {
      opacity: 0.72,
    },
  });
