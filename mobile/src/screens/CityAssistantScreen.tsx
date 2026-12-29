import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { launchImageLibrary } from 'react-native-image-picker';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import Screen from '../components/Screen/Screen';
import Header from '../components/Header/Header';
import AppCard from '../components/Card/AppCard';
import AppButton from '../components/Button/AppButton';
import IconButton from '../components/Button/IconButton';
import { ButtonGroup } from '../components/Button/ButtonGroup';
import ChoiceChip from '../components/Button/ChoiceChip';
import AppInput from '../components/Input/AppInput';
import AppIcon from '../components/Icon/AppIcon';
import SafeImage from '../components/Media/SafeImage';
import { StatusBadge } from '../components/Status/StatusIndicator';
import { useTheme } from '../context/ThemeContext';
import type { ThemeTokens } from '../theme/themes';
import { useCity } from '../context/CityContext';
import { getApiErrorMessage } from '../config/axios';
import {
  analyzeEnvironmentalImageRequest,
  askAssistantRequest,
  getAssistantSummaryRequest,
  type AssistantHistoryTurn,
} from '../api/environment';
import { uploadReportImage } from '../services/reportService';

type Props = NativeStackScreenProps<RootStackParamList, 'CityAssistant'>;

interface ConversationEntry {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  provider?: string;
  sources?: string[];
  disclaimer?: string;
}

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
  const [conversation, setConversation] = useState<ConversationEntry[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [analyzingPhoto, setAnalyzingPhoto] = useState(false);
  const [selectedVisionUri, setSelectedVisionUri] = useState<string | null>(null);
  const [visionResult, setVisionResult] = useState<any>(null);
  const [visionError, setVisionError] = useState<string | null>(null);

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
      if (target.length < 3 || asking) return;
      if (qText) {
        setQuestion('');
      } else {
        setQuestion('');
      }

      const historyPayload: AssistantHistoryTurn[] = conversation
        .slice(-6)
        .map((turn) => ({ role: turn.role, text: turn.text }));

      const userTurn: ConversationEntry = {
        id: `u-${Date.now()}-${Math.random()}`,
        role: 'user',
        text: target,
      };
      setConversation((prev) => [...prev, userTurn]);
      setAsking(true);
      try {
        const res = await askAssistantRequest({
          question: target,
          slug: selectedCity.slug,
          history: historyPayload,
        });
        if (res.success && 'data' in res) {
          const replyTurn: ConversationEntry = {
            id: `a-${Date.now()}-${Math.random()}`,
            role: 'assistant',
            text: res.data.answer,
            provider: res.data.provider,
            sources: res.data.sources,
            disclaimer: res.data.disclaimer,
          };
          setConversation((prev) => [...prev, replyTurn]);
        }
      } catch (err) {
        setConversation((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}-${Math.random()}`,
            role: 'assistant',
            text: getApiErrorMessage(
              err,
              'Unable to reach City Intelligence Assistant. Check your connection and try again.',
            ),
            provider: 'Offline',
          },
        ]);
      } finally {
        setAsking(false);
      }
    },
    [asking, conversation, question, selectedCity.slug],
  );

  const handleAnalyzePhoto = useCallback(async () => {
    if (analyzingPhoto) return;
    setVisionError(null);
    setVisionResult(null);

    try {
      const pickerRes = await launchImageLibrary({
        mediaType: 'photo',
        selectionLimit: 1,
        restrictMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
        maxWidth: 1920,
        maxHeight: 1920,
        quality: 0.8,
      });
      if (pickerRes.didCancel) {
        return;
      }
      if (pickerRes.errorCode) {
        setVisionError(
          pickerRes.errorCode === 'permission'
            ? 'Photo library permission is required to select an image.'
            : 'Unable to open the photo picker. Please try again.',
        );
        return;
      }
      if (!pickerRes.assets?.length) {
        return;
      }

      const asset = pickerRes.assets[0];
      if (!asset?.uri) {
        setVisionError('Selected image file is missing a valid URI.');
        return;
      }

      if (asset.fileSize && asset.fileSize > 5 * 1024 * 1024) {
        setVisionError('Please select an image smaller than 5 MB.');
        return;
      }

      setSelectedVisionUri(asset.uri);
      setAnalyzingPhoto(true);
      const uploadedUrl = await uploadReportImage(asset);
      setSelectedVisionUri(uploadedUrl);
      const analysisRes = await analyzeEnvironmentalImageRequest({
        imageUrl: uploadedUrl,
        description: question.trim() || undefined,
      });

      if (analysisRes.success && 'data' in analysisRes) {
        setVisionResult(analysisRes.data);
      } else {
        setVisionError(analysisRes.message || 'Visual analysis failed.');
      }
    } catch (err) {
      setVisionError(
        err instanceof Error
          ? err.message
          : 'Unable to upload or analyze the selected photo.',
      );
    } finally {
      setAnalyzingPhoto(false);
    }
  }, [analyzingPhoto, question]);

  return (
    <Screen scrollable keyboardAvoiding>
      <Header
        title="City AI Assistant"
        subtitle={`Multi-turn Q&A & Photo Insights • ${selectedCity.name}`}
        onBackPress={() => navigation.goBack()}
        rightSlot={
          conversation.length > 0 ? (
            <IconButton
              icon="trash-2"
              size="sm"
              variant="surface"
              accessibilityLabel="Clear conversation history"
              onPress={() => setConversation([])}
            />
          ) : undefined
        }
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
            placeholder="Ask a follow-up or new question..."
            value={question}
            onChangeText={setQuestion}
            leftIcon={<AppIcon name="bot" size="sm" color={theme.colors.primary} />}
          />

          <ButtonGroup>
            <AppButton
              label="Ask SERPENTIS"
              loadingLabel="Analyzing..."
              onPress={() => handleAsk()}
              loading={asking}
              disabled={asking || question.trim().length < 3}
              size="md"
              rightIcon={<AppIcon name="send" size="xs" color={theme.colors.onPrimary} />}
            />
            <AppButton
              label="Analyze Photo"
              loadingLabel="Uploading..."
              variant="secondary"
              size="md"
              loading={analyzingPhoto}
              disabled={analyzingPhoto}
              leftIcon={<AppIcon name="camera" size="xs" color={theme.colors.primary} />}
              onPress={handleAnalyzePhoto}
            />
          </ButtonGroup>
        </AppCard>

        {selectedVisionUri ? (
          <AppCard style={styles.card}>
            <SafeImage
              uri={selectedVisionUri}
              allowLocal
              showRetryOnError
              containerStyle={styles.visionPreview}
              resizeMode="cover"
              fallbackLabel="Could not preview selected photo"
              accessibilityLabel="Selected environmental analysis photo"
            />
          </AppCard>
        ) : null}

        {visionError ? (
          <AppCard style={[styles.card, styles.visionWarnCard]}>
            <Text style={styles.visionErrorText}>{visionError}</Text>
          </AppCard>
        ) : null}

        {visionResult ? (
          <AppCard elevation="md" style={styles.card}>
            <View style={styles.replyHeader}>
              <StatusBadge
                label={
                  visionResult.analysisAvailable
                    ? `Vision • ${visionResult.provider}`
                    : 'Vision Unavailable'
                }
                tone={visionResult.analysisAvailable ? 'info' : 'warning'}
                icon="camera"
              />
            </View>
            {visionResult.analysisAvailable ? (
              <>
                <Text style={styles.answerText}>
                  Detected:{' '}
                  {visionResult.detectedIssues?.length
                    ? visionResult.detectedIssues.join(', ')
                    : 'No clear environmental hazard identified'}
                </Text>
                {visionResult.suggestedCategory ? (
                  <Text style={styles.sourcesText}>
                    Suggested Category: {visionResult.suggestedCategory}
                  </Text>
                ) : null}
              </>
            ) : (
              <Text style={styles.bodyText}>
                {visionResult.unavailableReason || visionResult.confidenceNote}
              </Text>
            )}
            {visionResult.confidenceNote ? (
              <Text style={styles.metaText}>{visionResult.confidenceNote}</Text>
            ) : null}
          </AppCard>
        ) : null}

        {asking ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator size="small" color={theme.colors.primary} />
            <Text style={styles.loadingText}>Querying live environmental feeds...</Text>
          </View>
        ) : null}

        {conversation.map((turn) => (
          <AppCard
            key={turn.id}
            elevation={turn.role === 'assistant' ? 'md' : 'sm'}
            style={[
              styles.card,
              turn.role === 'user' ? styles.userTurnCard : undefined,
            ]}
          >
            <View style={styles.replyHeader}>
              <StatusBadge
                label={turn.role === 'user' ? 'You' : turn.provider || 'SERPENTIS'}
                tone={turn.role === 'user' ? 'neutral' : 'primary'}
                icon={turn.role === 'user' ? 'user' : 'bot'}
              />
            </View>
            <Text style={styles.answerText}>{turn.text}</Text>
            {turn.sources && turn.sources.length > 0 ? (
              <Text style={styles.sourcesText}>
                Sources: {turn.sources.join(' • ')}
              </Text>
            ) : null}
            {turn.disclaimer ? (
              <Text style={styles.metaText}>{turn.disclaimer}</Text>
            ) : null}
          </AppCard>
        ))}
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
    userTurnCard: {
      borderColor: theme.colors.borderStrong,
      backgroundColor: theme.colors.surfaceMuted,
    },
    visionWarnCard: {
      borderColor: theme.colors.warning + '66',
      backgroundColor: theme.colors.warningSoft,
    },
    visionErrorText: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.warning,
      lineHeight: 18,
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
    visionPreview: {
      width: '100%',
      height: 180,
      borderRadius: theme.radius.md,
    },
  });
