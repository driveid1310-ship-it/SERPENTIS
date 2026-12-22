import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { useTheme } from '../context/ThemeContext';
import { themes, type ThemeName, type ThemeTokens } from '../theme/themes';
import Screen from '../components/Screen/Screen';
import Header from '../components/Header/Header';
import AppCard from '../components/Card/AppCard';
import AppIcon from '../components/Icon/AppIcon';
import AppButton from '../components/Button/AppButton';
import { StatusBadge } from '../components/Status/StatusIndicator';

type Props = NativeStackScreenProps<RootStackParamList, 'Theme'>;

export default function ThemeScreen({ navigation }: Props) {
  const { theme, themeName, setThemeName } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  return (
    <Screen scrollable>
      <Header
        title="Appearance"
        subtitle="Choose your preferred visual mode"
        onBackPress={() => navigation.goBack()}
      />
      <View style={styles.contentWrap}>
        <Text style={styles.heading}>Select Theme</Text>

        <View style={styles.list}>
          {(Object.entries(themes) as [ThemeName, ThemeTokens][]).map(([key, t]) => {
            const isSelected = key === themeName;
            return (
              <AppCard
                key={key}
                onPress={() => setThemeName(key)}
                elevation="sm"
                style={[
                  styles.themeCard,
                  isSelected && styles.themeCardSelected,
                ]}
              >
                <View style={styles.headerRow}>
                  <View style={styles.titleRow}>
                    <View
                      style={[
                        styles.modeIconBox,
                        { backgroundColor: t.colors.primarySoft },
                      ]}
                    >
                      <AppIcon
                        name={t.mode === 'dark' ? 'moon' : 'sun'}
                        size="sm"
                        color={t.colors.primary}
                      />
                    </View>
                    <View>
                      <Text style={styles.themeTitle}>{t.name}</Text>
                      <Text style={styles.themeMode}>
                        {t.mode === 'dark' ? 'Dark Mode' : 'Light Mode'}
                      </Text>
                    </View>
                  </View>
                  {isSelected ? (
                    <StatusBadge label="Active" tone="primary" icon="check" />
                  ) : null}
                </View>

                <View
                  style={[
                    styles.previewBox,
                    {
                      backgroundColor: t.colors.background,
                      borderColor: t.colors.border,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.previewSurface,
                      {
                        backgroundColor: t.colors.surface,
                        borderColor: t.colors.border,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.previewDot,
                        { backgroundColor: t.colors.primary },
                      ]}
                    />
                    <View style={styles.previewLines}>
                      <View
                        style={[
                          styles.previewLineLg,
                          { backgroundColor: t.colors.text },
                        ]}
                      />
                      <View
                        style={[
                          styles.previewLineSm,
                          { backgroundColor: t.colors.textSecondary },
                        ]}
                      />
                    </View>
                    <View
                      style={[
                        styles.previewPill,
                        { backgroundColor: t.colors.accentSoft },
                      ]}
                    />
                  </View>
                </View>

                <Text style={styles.description}>{t.description}</Text>
              </AppCard>
            );
          })}
        </View>

        <AppCard elevation="sm" style={styles.showcaseCard}>
          <View style={styles.headerRow}>
            <View style={styles.titleRow}>
              <View
                style={[
                  styles.modeIconBox,
                  { backgroundColor: theme.colors.infoSoft },
                ]}
              >
                <AppIcon name="sparkles" size="sm" color={theme.colors.info} />
              </View>
              <View>
                <Text style={styles.themeTitle}>SERPENTIS Design System</Text>
                <Text style={styles.themeMode}>
                  Inspect live AQI badges, buttons & iconography
                </Text>
              </View>
            </View>
          </View>
          <AppButton
            label="Open Design Showcase"
            variant="outline"
            size="sm"
            onPress={() => navigation.navigate('DesignShowcase')}
            leftIcon={<AppIcon name="layers" size="xs" color={theme.colors.primary} />}
          />
        </AppCard>
      </View>
    </Screen>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    contentWrap: {
      padding: theme.spacing.md,
      gap: theme.spacing.md,
    },
    heading: {
      fontSize: theme.typography.fontSizes.md,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
    },
    list: {
      gap: theme.spacing.md,
    },
    themeCard: {
      padding: theme.spacing.md,
    },
    themeCardSelected: {
      borderWidth: 1.5,
      borderColor: theme.colors.primary,
    },
    headerRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: theme.spacing.md,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
    modeIconBox: {
      width: 38,
      height: 38,
      borderRadius: theme.radius.md,
      alignItems: 'center',
      justifyContent: 'center',
    },
    themeTitle: {
      fontSize: theme.typography.fontSizes.md,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
    },
    themeMode: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
    },
    previewBox: {
      height: 76,
      borderRadius: theme.radius.md,
      borderWidth: 1,
      padding: theme.spacing.sm,
      justifyContent: 'center',
    },
    previewSurface: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: theme.spacing.sm,
      borderRadius: theme.radius.sm,
      borderWidth: 1,
      gap: theme.spacing.sm,
    },
    previewDot: {
      width: 24,
      height: 24,
      borderRadius: 12,
    },
    previewLines: {
      flex: 1,
      gap: 6,
    },
    previewLineLg: {
      height: 8,
      width: '65%',
      borderRadius: 4,
    },
    previewLineSm: {
      height: 6,
      width: '40%',
      borderRadius: 3,
    },
    previewPill: {
      width: 34,
      height: 16,
      borderRadius: 8,
    },
    description: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
      marginTop: theme.spacing.sm,
      lineHeight: 18,
    },
    showcaseCard: {
      padding: theme.spacing.md,
      marginTop: theme.spacing.xs,
    },
  });
