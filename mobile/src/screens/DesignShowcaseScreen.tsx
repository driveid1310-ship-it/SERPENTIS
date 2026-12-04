import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import Screen from '../components/Screen/Screen';
import Header from '../components/Header/Header';
import AppCard from '../components/Card/AppCard';
import AppButton from '../components/Button/AppButton';
import AppIcon from '../components/Icon/AppIcon';
import { StatusBadge } from '../components/Status/StatusIndicator';
import { useTheme } from '../context/ThemeContext';
import type { ThemeTokens } from '../theme/themes';

type Props = NativeStackScreenProps<RootStackParamList, 'DesignShowcase'>;

export default function DesignShowcaseScreen({ navigation }: Props) {
  const { theme, isDark, toggleTheme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  return (
    <Screen scrollable={false}>
      <Header
        title="SERPENTIS Design System"
        subtitle={theme.name}
        onBackPress={() => navigation.goBack()}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <AppCard elevation="md" style={styles.card}>
          <View style={styles.rowBetween}>
            <View>
              <Text style={styles.title}>Smart City Palette</Text>
              <Text style={styles.subtitle}>
                Toggle between Midnight & Daylight modes
              </Text>
            </View>
            <StatusBadge
              label={isDark ? 'Dark' : 'Light'}
              tone="primary"
              icon={isDark ? 'moon' : 'sun'}
            />
          </View>
          <AppButton
            label={`Switch to ${isDark ? 'Daylight Civic' : 'Midnight Civic'}`}
            onPress={toggleTheme}
            variant="outline"
            size="sm"
            style={styles.switchBtn}
          />
        </AppCard>

        <AppCard style={styles.card}>
          <Text style={styles.title}>Status & AQI Indicators</Text>
          <View style={styles.badgesWrap}>
            <StatusBadge label="Good (42)" tone="success" dot />
            <StatusBadge label="Moderate (145)" tone="warning" dot />
            <StatusBadge label="Severe (380)" tone="danger" dot />
            <StatusBadge label="Official CPCB" tone="info" icon="shield-check" />
          </View>
        </AppCard>

        <AppCard style={styles.card}>
          <Text style={styles.title}>Iconography System (Lucide)</Text>
          <View style={styles.iconsRow}>
            <View style={styles.iconPill}>
              <AppIcon name="sun" size="md" color={theme.colors.info} />
            </View>
            <View style={styles.iconPill}>
              <AppIcon name="wind" size="md" color={theme.colors.primary} />
            </View>
            <View style={styles.iconPill}>
              <AppIcon name="map-pin" size="md" color={theme.colors.primary} />
            </View>
            <View style={styles.iconPill}>
              <AppIcon name="shield-alert" size="md" color={theme.colors.error} />
            </View>
            <View style={styles.iconPill}>
              <AppIcon name="users" size="md" color={theme.colors.info} />
            </View>
          </View>
        </AppCard>
      </ScrollView>
    </Screen>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    content: {
      padding: theme.spacing.md,
      gap: theme.spacing.md,
    },
    card: {
      padding: theme.spacing.md,
    },
    rowBetween: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: theme.spacing.sm,
    },
    title: {
      fontSize: theme.typography.fontSizes.md,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
      marginBottom: 4,
    },
    subtitle: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
    },
    switchBtn: {
      marginTop: theme.spacing.md,
    },
    badgesWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: theme.spacing.xs,
      marginTop: theme.spacing.sm,
    },
    iconsRow: {
      flexDirection: 'row',
      gap: theme.spacing.sm,
      marginTop: theme.spacing.sm,
    },
    iconPill: {
      width: 44,
      height: 44,
      borderRadius: theme.radius.md,
      backgroundColor: theme.colors.surfaceMuted,
      borderWidth: 1,
      borderColor: theme.colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
