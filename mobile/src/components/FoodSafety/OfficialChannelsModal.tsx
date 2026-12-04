import React, { useState, useCallback, useMemo } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Linking,
  Alert,
  TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Report } from '../../types/report';
import {
  OFFICIAL_FOOD_SAFETY_CHANNELS,
  FILING_EVIDENCE_CHECKLIST,
  OFFICIAL_GOVERNMENT_DISCLAIMER,
  type OfficialChannel,
} from '../../constants/foodSafetyChannels';
import { generateComplaintDossier } from '../../utils/complaintDossier';
import { updateOfficialFilingRequest } from '../../api/reports';
import type { ThemeTokens } from '../../theme/themes';
import AppIcon from '../Icon/AppIcon';
import AppButton from '../Button/AppButton';
import AppInput from '../Input/AppInput';
import AppCard from '../Card/AppCard';
import { StatusBadge } from '../Status/StatusIndicator';

interface OfficialChannelsModalProps {
  visible: boolean;
  onClose: () => void;
  report: Report;
  onFilingUpdated: (updatedReport: Report) => void;
  theme: ThemeTokens;
}

export default function OfficialChannelsModal({
  visible,
  onClose,
  report,
  onFilingUpdated,
  theme,
}: OfficialChannelsModalProps) {
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [activeTab, setActiveTab] = useState<'channels' | 'dossier' | 'record'>('channels');
  const [docketNumber, setDocketNumber] = useState(
    report.foodSafetyDetails?.officialFiling?.docketNumber || '',
  );
  const [channelName, setChannelName] = useState(
    report.foodSafetyDetails?.officialFiling?.channelName || 'FSSAI Food Safety Connect',
  );
  const [isSubmittingRecord, setIsSubmittingRecord] = useState(false);

  const handleOpenLink = useCallback(async (url?: string) => {
    if (!url) return;
    try {
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
      } else {
        Alert.alert('Unable to open link', url);
      }
    } catch {
      Alert.alert('Error', 'Could not open the official government portal.');
    }
  }, []);

  const handleCallPhone = useCallback(async (phone?: string) => {
    if (!phone) return;
    const telUrl = `tel:${phone}`;
    try {
      await Linking.openURL(telUrl);
    } catch {
      Alert.alert('Error', `Could not initiate call to ${phone}.`);
    }
  }, []);

  const handleSaveOfficialRecord = useCallback(async () => {
    if (!docketNumber.trim()) {
      Alert.alert('Reference Required', 'Please provide an official acknowledgment or docket number.');
      return;
    }

    setIsSubmittingRecord(true);
    try {
      const response = await updateOfficialFilingRequest(report._id, {
        status: 'filed_by_citizen',
        docketNumber: docketNumber.trim(),
        channelName: channelName.trim(),
        filingDate: new Date().toISOString(),
      });

      if (response.success && response.data?.report) {
        onFilingUpdated(response.data.report);
        Alert.alert('Recorded', 'Your official government complaint reference has been saved.');
        setActiveTab('channels');
      } else {
        Alert.alert('Error', response.message || 'Failed to update official complaint record.');
      }
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { message?: string } }; message?: string };
      const msg = apiErr.response?.data?.message || apiErr.message || 'Network error.';
      Alert.alert('Error', msg);
    } finally {
      setIsSubmittingRecord(false);
    }
  }, [docketNumber, channelName, report._id, onFilingUpdated]);

  const dossierText = generateComplaintDossier(report);

  return (
    <Modal visible={visible} animationType="slide" transparent={false} onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <View style={styles.headerTitleContainer}>
            <Text style={styles.headerTitle}>Official Complaint Guide</Text>
            <Text style={styles.headerSubtitle}>
              Statutory Channels & Evidence Dossier
            </Text>
          </View>
          <AppButton
            label="Done"
            onPress={onClose}
            variant="ghost"
            size="sm"
            fullWidth={false}
          />
        </View>

        <View style={styles.tabBar}>
          {(
            [
              { key: 'channels', label: 'Portals' },
              { key: 'dossier', label: 'Dossier' },
              { key: 'record', label: 'Log Docket' },
            ] as const
          ).map((t) => {
            const active = activeTab === t.key;
            return (
              <Pressable
                key={t.key}
                style={[styles.tabItem, active && styles.activeTabItem]}
                onPress={() => setActiveTab(t.key)}
              >
                <Text style={[styles.tabText, active && styles.tabTextActive]}>
                  {t.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          <View style={styles.disclaimerCard}>
            <View style={styles.disclaimerHeaderRow}>
              <AppIcon name="alert-triangle" size="sm" color={theme.colors.warning} />
              <Text style={styles.disclaimerHeader}>Official Authority Disclaimer</Text>
            </View>
            <Text style={styles.disclaimerText}>{OFFICIAL_GOVERNMENT_DISCLAIMER}</Text>
          </View>

          {activeTab === 'channels' ? (
            <View>
              <Text style={styles.sectionTitle}>Authorized Statutory Portals</Text>
              {OFFICIAL_FOOD_SAFETY_CHANNELS.map((channel: OfficialChannel) => (
                <AppCard key={channel.id} style={styles.channelCard}>
                  <View style={styles.channelHeader}>
                    <Text style={styles.channelName}>{channel.name}</Text>
                    <StatusBadge label={channel.badge} tone="info" />
                  </View>

                  <Text style={styles.authorityText}>{channel.authority}</Text>
                  <Text style={styles.channelDesc}>{channel.description}</Text>

                  <Text style={styles.recommendedLabel}>
                    Best for: <Text style={styles.recommendedValue}>{channel.recommendedFor}</Text>
                  </Text>

                  <View style={styles.actionButtonsRow}>
                    {channel.url ? (
                      <AppButton
                        label="Open Portal"
                        onPress={() => handleOpenLink(channel.url)}
                        size="sm"
                        fullWidth={false}
                        rightIcon={<AppIcon name="external-link" size="xs" color={theme.colors.onPrimary} />}
                      />
                    ) : null}
                    {channel.phone ? (
                      <AppButton
                        label={`Call ${channel.phone}`}
                        onPress={() => handleCallPhone(channel.phone)}
                        variant="outline"
                        size="sm"
                        fullWidth={false}
                        leftIcon={<AppIcon name="phone" size="xs" color={theme.colors.primary} />}
                      />
                    ) : null}
                  </View>
                </AppCard>
              ))}

              <AppCard style={styles.checklistCard}>
                <View style={styles.checklistTitleRow}>
                  <AppIcon name="file-text" size="sm" color={theme.colors.primary} />
                  <Text style={styles.checklistTitle}>Evidence Required by Regulators</Text>
                </View>
                {FILING_EVIDENCE_CHECKLIST.map((item, idx) => (
                  <View key={idx} style={styles.checklistItem}>
                    <AppIcon name="check" size="xs" color={theme.colors.primary} />
                    <Text style={styles.checklistText}>{item}</Text>
                  </View>
                ))}
              </AppCard>
            </View>
          ) : null}

          {activeTab === 'dossier' ? (
            <View>
              <Text style={styles.sectionTitle}>Standardized Complaint Dossier</Text>
              <Text style={styles.sectionSubtitle}>
                Use this structured evidence sheet when submitting your complaint into statutory portals.
              </Text>

              <AppCard style={styles.dossierBox}>
                <TextInput
                  value={dossierText}
                  multiline
                  editable={false}
                  selectTextOnFocus
                  style={styles.dossierInput}
                />
              </AppCard>
            </View>
          ) : null}

          {activeTab === 'record' ? (
            <View>
              <Text style={styles.sectionTitle}>Record Official Reference</Text>
              <Text style={styles.sectionSubtitle}>
                If you have lodged a formal complaint on FSSAI FoSCoS or NCH, record your official docket number below.
              </Text>

              <AppCard>
                <AppInput
                  label="Filing Channel / Authority"
                  value={channelName}
                  onChangeText={setChannelName}
                  placeholder="e.g. FSSAI Food Safety Connect / NCH 1915"
                />
                <AppInput
                  label="Official Docket / Reference Number *"
                  value={docketNumber}
                  onChangeText={setDocketNumber}
                  placeholder="e.g. FSSAI-2026-98124 or Docket #1915"
                />
                <AppButton
                  label="Save Official Reference"
                  onPress={handleSaveOfficialRecord}
                  loading={isSubmittingRecord}
                  disabled={isSubmittingRecord}
                />
              </AppCard>
            </View>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: theme.spacing.md,
      paddingVertical: theme.spacing.sm,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
    },
    headerTitleContainer: {
      flex: 1,
    },
    headerTitle: {
      fontSize: theme.typography.fontSizes.lg,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
    },
    headerSubtitle: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
      marginTop: 2,
    },
    tabBar: {
      flexDirection: 'row',
      padding: theme.spacing.sm,
      gap: theme.spacing.xs,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
    },
    tabItem: {
      flex: 1,
      paddingVertical: 10,
      alignItems: 'center',
      borderRadius: theme.radius.md,
      backgroundColor: theme.colors.surfaceMuted,
    },
    activeTabItem: {
      backgroundColor: theme.colors.primarySoft,
      borderWidth: 1,
      borderColor: theme.colors.primary + '50',
    },
    tabText: {
      fontSize: theme.typography.fontSizes.sm,
      fontWeight: theme.typography.fontWeights.semibold,
      color: theme.colors.textSecondary,
    },
    tabTextActive: {
      color: theme.colors.primary,
    },
    scrollContent: {
      padding: theme.spacing.md,
      paddingBottom: theme.spacing.xxl,
    },
    disclaimerCard: {
      backgroundColor: theme.colors.warningSoft,
      borderWidth: 1,
      borderColor: theme.colors.warning + '66',
      borderRadius: theme.radius.lg,
      padding: theme.spacing.md,
      marginBottom: theme.spacing.md,
    },
    disclaimerHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginBottom: 6,
    },
    disclaimerHeader: {
      fontSize: theme.typography.fontSizes.sm,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.warning,
    },
    disclaimerText: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
      lineHeight: 18,
    },
    sectionTitle: {
      fontSize: theme.typography.fontSizes.md,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
      marginBottom: 4,
    },
    sectionSubtitle: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
      marginBottom: theme.spacing.md,
      lineHeight: 18,
    },
    channelCard: {
      marginBottom: theme.spacing.md,
    },
    channelHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: theme.spacing.sm,
      marginBottom: 4,
    },
    channelName: {
      fontSize: theme.typography.fontSizes.md,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
      flex: 1,
    },
    authorityText: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textTertiary,
      marginBottom: 8,
    },
    channelDesc: {
      fontSize: theme.typography.fontSizes.sm,
      color: theme.colors.textSecondary,
      lineHeight: 20,
      marginBottom: 10,
    },
    recommendedLabel: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
      marginBottom: 12,
    },
    recommendedValue: {
      fontWeight: theme.typography.fontWeights.semibold,
      color: theme.colors.text,
    },
    actionButtonsRow: {
      flexDirection: 'row',
      gap: theme.spacing.sm,
      flexWrap: 'wrap',
    },
    checklistCard: {
      marginTop: theme.spacing.xs,
    },
    checklistTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginBottom: 10,
    },
    checklistTitle: {
      fontSize: theme.typography.fontSizes.sm,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
    },
    checklistItem: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      marginBottom: 8,
      gap: 8,
    },
    checklistText: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
      flex: 1,
      lineHeight: 18,
    },
    dossierBox: {
      marginTop: 6,
    },
    dossierInput: {
      fontSize: 12,
      fontFamily: 'monospace',
      lineHeight: 18,
      color: theme.colors.text,
    },
  });
