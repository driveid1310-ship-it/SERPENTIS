import React, { useEffect, useState, useMemo } from 'react';
import { StatusBar, Text, StyleSheet, View, Image } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withRepeat,
  withSequence,
  withDelay,
  Easing,
} from 'react-native-reanimated';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { useAuth } from '../hooks/useAuth';
import { useTheme } from '../context/ThemeContext';
import type { ThemeTokens } from '../theme/themes';

export default function SplashScreen() {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { isAuthenticated, loading } = useAuth();
  const { theme, isDark } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const logoScale = useSharedValue(0.88);
  const contentOpacity = useSharedValue(0);
  const ringOpacity = useSharedValue(0.25);
  const [minDurationElapsed, setMinDurationElapsed] = useState(false);

  useEffect(() => {
    contentOpacity.value = withTiming(1, {
      duration: 750,
      easing: Easing.out(Easing.exp),
    });

    logoScale.value = withTiming(1, {
      duration: 850,
      easing: Easing.out(Easing.exp),
    });

    ringOpacity.value = withDelay(
      250,
      withRepeat(
        withSequence(
          withTiming(0.85, { duration: 1200, easing: Easing.inOut(Easing.sin) }),
          withTiming(0.25, { duration: 1200, easing: Easing.inOut(Easing.sin) }),
        ),
        -1,
        true,
      ),
    );

    const timer = setTimeout(() => {
      setMinDurationElapsed(true);
    }, 2200);

    return () => clearTimeout(timer);
  }, [contentOpacity, logoScale, ringOpacity]);

  useEffect(() => {
    if (!minDurationElapsed || loading) {
      return;
    }

    navigation.replace(isAuthenticated ? 'Home' : 'Login');
  }, [minDurationElapsed, loading, isAuthenticated, navigation]);

  const contentAnimatedStyle = useAnimatedStyle(() => ({
    opacity: contentOpacity.value,
    transform: [{ scale: logoScale.value }],
  }));

  const ringAnimatedStyle = useAnimatedStyle(() => ({
    opacity: ringOpacity.value,
  }));

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
        backgroundColor={theme.colors.background}
      />

      <Animated.View style={[styles.centerContent, contentAnimatedStyle]}>
        <View style={styles.emblemWrapper}>
          <Animated.View style={[styles.outerRing, ringAnimatedStyle]} />
          <View style={styles.logoCard}>
            <Image
              source={require('../assets/images/serpentis-logo-transparent.png')}
              style={styles.logoImage}
              resizeMode="contain"
            />
          </View>
        </View>

        <Text style={styles.titleText}>SERPENTIS</Text>
        <Text style={styles.taglineText}>
          Smart City & Climate Intelligence
        </Text>
      </Animated.View>

      <View style={styles.footer}>
        <View style={styles.statusPill}>
          <Animated.View style={[styles.statusDot, ringAnimatedStyle]} />
          <Text style={styles.statusLabel}>Initializing civic telemetry</Text>
        </View>
      </View>
    </SafeAreaView>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.colors.background,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: theme.spacing.xl,
    },
    centerContent: {
      alignItems: 'center',
      justifyContent: 'center',
    },
    emblemWrapper: {
      width: 120,
      height: 120,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: theme.spacing.xl,
    },
    outerRing: {
      position: 'absolute',
      width: 118,
      height: 118,
      borderRadius: 34,
      borderWidth: 1.5,
      borderColor: theme.colors.primary,
      backgroundColor: theme.colors.primarySoft,
    },
    logoCard: {
      width: 92,
      height: 92,
      borderRadius: 26,
      backgroundColor: theme.colors.surface,
      borderWidth: 1,
      borderColor: theme.colors.borderStrong,
      alignItems: 'center',
      justifyContent: 'center',
      ...theme.shadows.md,
    },
    logoImage: {
      width: 54,
      height: 54,
      tintColor: theme.colors.primary,
    },
    titleText: {
      fontSize: 32,
      fontWeight: theme.typography.fontWeights.heavy,
      letterSpacing: 5,
      color: theme.colors.text,
    },
    taglineText: {
      marginTop: theme.spacing.sm,
      fontSize: theme.typography.fontSizes.sm,
      color: theme.colors.textSecondary,
      letterSpacing: 0.4,
    },
    footer: {
      position: 'absolute',
      bottom: 48,
      alignItems: 'center',
    },
    statusPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
      backgroundColor: theme.colors.surface,
      borderWidth: 1,
      borderColor: theme.colors.border,
      borderRadius: theme.radius.round,
      paddingHorizontal: theme.spacing.md,
      paddingVertical: 8,
    },
    statusDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: theme.colors.primary,
    },
    statusLabel: {
      fontSize: theme.typography.fontSizes.xs,
      fontWeight: theme.typography.fontWeights.medium,
      color: theme.colors.textSecondary,
    },
  });
