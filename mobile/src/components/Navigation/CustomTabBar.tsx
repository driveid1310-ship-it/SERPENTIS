import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../context/ThemeContext';
import type { ThemeTokens } from '../../theme/themes';
import AppIcon, { type AppIconName } from '../Icon/AppIcon';

const TAB_ICONS: Record<string, AppIconName> = {
  HomeTab: 'home',
  Map: 'map-pin',
  ReportIssue: 'plus',
  Community: 'users',
  Profile: 'user',
};

const TAB_LABELS: Record<string, string> = {
  HomeTab: 'Home',
  Map: 'Map',
  ReportIssue: 'Report',
  Community: 'Community',
  Profile: 'Profile',
};

export default function CustomTabBar({
  state,
  descriptors,
  navigation,
}: BottomTabBarProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        styles.wrapper,
        { paddingBottom: Math.max(insets.bottom, 8) },
      ]}
    >
      <View style={styles.bar}>
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          const isFocused = state.index === index;
          const isReportAction = route.name === 'ReportIssue';
          const iconName = TAB_ICONS[route.name] ?? 'home';
          const label =
            typeof options.tabBarLabel === 'string'
              ? options.tabBarLabel
              : TAB_LABELS[route.name] ?? route.name;

          const onPress = () => {
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!isFocused && !event.defaultPrevented) {
              navigation.navigate(route.name, route.params);
            }
          };

          const onLongPress = () => {
            navigation.emit({
              type: 'tabLongPress',
              target: route.key,
            });
          };

          if (isReportAction) {
            return (
              <Pressable
                key={route.key}
                onPress={onPress}
                onLongPress={onLongPress}
                accessibilityRole="button"
                accessibilityState={isFocused ? { selected: true } : {}}
                accessibilityLabel="Report civic or environmental issue"
                style={({ pressed }) => [
                  styles.reportTabSlot,
                  pressed && styles.pressed,
                ]}
              >
                <View
                  style={[
                    styles.reportFab,
                    isFocused && styles.reportFabFocused,
                  ]}
                >
                  <AppIcon
                    name="plus"
                    size="lg"
                    color={theme.colors.onPrimary}
                    strokeWidth={2.3}
                  />
                </View>
                <Text
                  style={[
                    styles.label,
                    isFocused ? styles.labelActive : styles.labelInactive,
                  ]}
                  numberOfLines={1}
                >
                  {label}
                </Text>
              </Pressable>
            );
          }

          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              onLongPress={onLongPress}
              accessibilityRole="button"
              accessibilityState={isFocused ? { selected: true } : {}}
              accessibilityLabel={label}
              style={({ pressed }) => [
                styles.tabItem,
                pressed && styles.pressed,
              ]}
            >
              <View
                style={[
                  styles.iconPill,
                  isFocused && styles.iconPillActive,
                ]}
              >
                <AppIcon
                  name={iconName}
                  size="md"
                  color={
                    isFocused
                      ? theme.colors.primary
                      : theme.colors.textTertiary
                  }
                  strokeWidth={isFocused ? 2.1 : 1.75}
                />
              </View>
              <Text
                style={[
                  styles.label,
                  isFocused ? styles.labelActive : styles.labelInactive,
                ]}
                numberOfLines={1}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    wrapper: {
      backgroundColor: theme.colors.tabBar,
      borderTopWidth: 1,
      borderTopColor: theme.colors.border,
      paddingTop: 8,
      paddingHorizontal: theme.spacing.sm,
      ...theme.shadows.md,
    },
    bar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-around',
    },
    tabItem: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 2,
    },
    reportTabSlot: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: -14,
    },
    iconPill: {
      paddingHorizontal: 14,
      paddingVertical: 4,
      borderRadius: theme.radius.round,
      marginBottom: 2,
    },
    iconPillActive: {
      backgroundColor: theme.colors.primarySoft,
    },
    reportFab: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: theme.colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 2,
      borderWidth: 2,
      borderColor: theme.colors.tabBar,
      ...theme.shadows.md,
    },
    reportFabFocused: {
      backgroundColor: theme.colors.primaryDark,
    },
    label: {
      fontSize: 11,
      fontWeight: theme.typography.fontWeights.semibold,
    },
    labelActive: {
      color: theme.colors.primary,
    },
    labelInactive: {
      color: theme.colors.textTertiary,
    },
    pressed: {
      opacity: 0.75,
    },
  });

