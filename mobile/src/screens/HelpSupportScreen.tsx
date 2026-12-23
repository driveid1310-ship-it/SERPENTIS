import React, { useCallback, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import AppCard from '../components/Card/AppCard';
import Header from '../components/Header/Header';
import Screen from '../components/Screen/Screen';
import AppIcon from '../components/Icon/AppIcon';
import { useTheme } from '../context/ThemeContext';
import type { ThemeTokens } from '../theme/themes';

type HelpSupportScreenNavigationProp = NativeStackNavigationProp<
  RootStackParamList,
  'HelpSupport'
>;

interface HelpSupportScreenProps {
  navigation: HelpSupportScreenNavigationProp;
}

const HELP_ITEMS = [
  {
    question: 'Reporting an issue',
    answer:
      'Choose a civic or environmental category, select severity, describe the issue, and attach your location. Adding a photo is optional.',
  },
  {
    question: 'Adding a location',
    answer:
      'Tap Use Current Location on the report form and allow GPS access when prompted. Accurate coordinates help map issues to your neighborhood.',
  },
  {
    question: 'Using Emergency SOS',
    answer:
      'Open SOS from Quick Actions to dial official India emergency helplines directly or broadcast an emergency alert with your coordinates.',
  },
  {
    question: 'Heritage places',
    answer:
      'Browse local heritage landmarks, save favorites, and submit ratings and visitor reviews.',
  },
  {
    question: 'Climate & AQI insights',
    answer:
      'Switch cities anytime using the city selector pill to inspect live weather forecasts (WeatherAPI.com / Open-Meteo), CPCB NAQI breakdowns, and climate risk advisories.',
  },
  {
    question: 'Account and password reset',
    answer:
      'Use Forgot Password on the login screen to receive a 6-digit verification code by email and set a new password.',
  },
];

export default function HelpSupportScreen({
  navigation,
}: HelpSupportScreenProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const handleBackPress = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  return (
    <Screen scrollable keyboardAvoiding={false} padded>
      <Header
        title="Help & Support"
        subtitle="Guidance for using SERPENTIS"
        onBackPress={handleBackPress}
      />

      <AppCard elevation="sm" padded={false} style={styles.card}>
        {HELP_ITEMS.map((item, index) => (
          <View key={item.question}>
            <View style={styles.helpItem}>
              <View style={styles.questionRow}>
                <AppIcon name="help-circle" size="sm" color={theme.colors.primary} />
                <Text style={styles.question}>{item.question}</Text>
              </View>
              <Text style={styles.answer}>{item.answer}</Text>
            </View>
            {index < HELP_ITEMS.length - 1 ? (
              <View style={styles.divider} />
            ) : null}
          </View>
        ))}
      </AppCard>

      <View style={styles.noteRow}>
        <AppIcon name="info" size="xs" color={theme.colors.textTertiary} />
        <Text style={styles.contactNote}>
          SERPENTIS Community & Climate Intelligence Platform
        </Text>
      </View>
    </Screen>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    card: {
      marginTop: theme.spacing.md,
      overflow: 'hidden',
    },
    helpItem: {
      paddingHorizontal: theme.spacing.md,
      paddingVertical: theme.spacing.md,
    },
    questionRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginBottom: 6,
    },
    question: {
      flex: 1,
      color: theme.colors.text,
      fontSize: theme.typography.fontSizes.sm,
      fontWeight: theme.typography.fontWeights.bold,
    },
    answer: {
      color: theme.colors.textSecondary,
      fontSize: theme.typography.fontSizes.sm,
      lineHeight: 20,
      paddingLeft: 24,
    },
    divider: {
      height: 1,
      marginLeft: theme.spacing.md,
      backgroundColor: theme.colors.border,
    },
    noteRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      marginTop: theme.spacing.lg,
      marginBottom: theme.spacing.xl,
    },
    contactNote: {
      color: theme.colors.textTertiary,
      fontSize: theme.typography.fontSizes.xs,
    },
  });
