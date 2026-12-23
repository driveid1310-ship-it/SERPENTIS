import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import Screen from '../components/Screen/Screen';
import Header from '../components/Header/Header';
import AppCard from '../components/Card/AppCard';
import AppButton from '../components/Button/AppButton';
import ChoiceChip from '../components/Button/ChoiceChip';
import AppInput from '../components/Input/AppInput';
import AppIcon from '../components/Icon/AppIcon';
import { StatusBadge } from '../components/Status/StatusIndicator';
import { useTheme } from '../context/ThemeContext';
import type { ThemeTokens } from '../theme/themes';
import { useCity } from '../context/CityContext';
import { getApiErrorMessage } from '../config/axios';
import { askAssistantRequest, getAssistantSummaryRequest } from '../api/environment';

type Props = NativeStackScreenProps<RootStackParamList, 'CityAssistant'>;

const SUGGESTED_QUESTIONS = [
  'Is the air quality safe today?',
  'Should I exercise outdoors?',
  'Will it rain in my area?',
  'What precautions should I take for heat?',
  'Which nearby areas have waterlogging?',
];

export default function CityAssistantScreen({ navigation }: Props) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { selectedCity } = useCity();

  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [reply, setReply] = useState<any>(null);
  const [summary, setSummary] = useState<any>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const loadSummary = useCallback(() => {
    setSummaryError(null);
    getAssistantSummaryRequest({ slug: selectedCity.slug })
      .then((res) => {
        if (res.success && 'data' in res) {
          setSummary(res.data);
        } else {
          setSummaryError('Daily briefing is unavailable right now.');
        }
      })
      .catch((err) => {
        setSummaryError(
          getApiErrorMessage(err, 'Daily briefing is temporarily unavailable.'),
        );
      });
  }, [selectedCity.slug]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const handleAsk = useCallback(
    async (qText?: string) => {
      const target = (qText ?? question).trim();
      if (target.length < 3) return;
      if (qText) setQuestion(qText);
      setAsking(true);
      try {
        const res = await askAssistantRequest({
          question: target,
          slug: selectedCity.slug,
        });
        if (res.success && 'data' in res) {
          setReply(res.data);
        }
      } catch {
        setReply({
          answer:
            'Unable to reach City Intelligence Assistant. Check your connection and try again.',
          provider: 'Offline',
          disclaimer: '',
          sources: [],
        });
      } finally {
        setAsking(false);
      }
    },
    [question, selectedCity.slug],
  );

  return (
    <Screen scrollable keyboardAvoiding>
      <Header
        title="City AI Assistant"
        subtitle={`Live Q&A & Pattern Insights • ${selectedCity.name}`}
        onBackPress={() => navigation.goBack()}
      />

      <View style={styles.contentWrap}>
        {summary ? (
          <AppCard variant="tinted" style={styles.card}>
            <View style={styles.eyebrowRow}>
              <AppIcon name="sparkles" size="xs" color={theme.colors.primary} />
              <Text style={styles.eyebrow}>Daily City Briefing</Text>
            </View>
            <Text style={styles.bodyText}>{summary.dailySummary}</Text>
            {summary.patterns?.predictiveNote ? (
              <Text style={styles.metaText}>{summary.patterns.predictiveNote}</Text>
            ) : null}
          </AppCard>
        ) : summaryError ? (
          <AppCard variant="tinted" style={styles.card}>
            <Text style={styles.metaText}>{summaryError}</Text>
            <AppButton
              label="Retry Briefing"
              onPress={loadSummary}
              variant="outline"
              size="sm"
              fullWidth={false}
              style={styles.retryBriefingBtn}
            />
          </AppCard>
        ) : null}

        <AppCard style={styles.card}>
          <Text style={styles.sectionTitle}>Ask About Your City</Text>
          <View style={styles.chipsWrap}>
            {SUGGESTED_QUESTIONS.map((q) => (
              <ChoiceChip
                key={q}
                label={q}
                selected={question.trim() === q}
                onPress={() => handleAsk(q)}
                size="sm"
                leftIcon="message-square"
              />
            ))}
          </View>

          <AppInput
            placeholder="Ask about AQI, rain, heat, or hotspots..."
            value={question}
            onChangeText={setQuestion}
            leftIcon={<AppIcon name="bot" size="sm" color={theme.colors.primary} />}
          />

          <AppButton
            label="Ask SERPENTIS"
            loadingLabel="Analyzing Live Data..."
            onPress={() => handleAsk()}
            loading={asking}
            disabled={asking || question.trim().length < 3}
            size="md"
            rightIcon={<AppIcon name="send" size="xs" color={theme.colors.onPrimary} />}
          />
        </AppCard>

        {asking ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator size="small" color={theme.colors.primary} />
            <Text style={styles.loadingText}>Querying live environmental feeds...</Text>
          </View>
        ) : null}

        {reply ? (
          <AppCard elevation="md" style={styles.card}>
            <View style={styles.replyHeader}>
              <StatusBadge label={reply.provider} tone="primary" icon="bot" />
            </View>
            <Text style={styles.answerText}>{reply.answer}</Text>
            {reply.sources?.length > 0 ? (
              <Text style={styles.sourcesText}>
                Sources: {reply.sources.join(' • ')}
              </Text>
            ) : null}
            {reply.disclaimer ? (
              <Text style={styles.metaText}>{reply.disclaimer}</Text>
            ) : null}
          </AppCard>
        ) : null}
      </View>
    </Screen>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    contentWrap: {
      padding: theme.spacing.md,
    },
    card: {
      marginBottom: theme.spacing.md,
      padding: theme.spacing.md,
    },
    eyebrowRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginBottom: 6,
    },
    eyebrow: {
      fontSize: theme.typography.fontSizes.xs,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.primary,
      textTransform: 'uppercase',
      letterSpacing: 0.5,
    },
    sectionTitle: {
      fontSize: theme.typography.fontSizes.md,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
      marginBottom: theme.spacing.sm,
    },
    bodyText: {
      fontSize: theme.typography.fontSizes.sm,
      color: theme.colors.text,
      lineHeight: 20,
      marginBottom: 4,
    },
    metaText: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textTertiary,
      marginTop: 6,
      lineHeight: 17,
    },
    chipsWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginBottom: theme.spacing.md,
    },
    loadingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      marginVertical: theme.spacing.md,
    },
    loadingText: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
    },
    replyHeader: {
      marginBottom: theme.spacing.sm,
    },
    answerText: {
      fontSize: theme.typography.fontSizes.md,
      color: theme.colors.text,
      lineHeight: 22,
    },
    sourcesText: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.primary,
      marginTop: theme.spacing.sm,
      fontWeight: theme.typography.fontWeights.medium,
    },
    retryBriefingBtn: {
      marginTop: theme.spacing.xs,
      alignSelf: 'flex-start',
    },
  });
