import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Alert,
  Linking,
} from 'react-native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import Screen from '../components/Screen/Screen';
import ResultView from '../components/Result/ResultView';
import Header from '../components/Header/Header';
import AppCard from '../components/Card/AppCard';
import AppButton from '../components/Button/AppButton';
import AppInput from '../components/Input/AppInput';
import AppIcon from '../components/Icon/AppIcon';
import ConfirmDialog from '../components/Dialog/ConfirmDialog';
import { SkeletonList } from '../components/Feedback/SkeletonLoader';
import EmptyState from '../components/Feedback/EmptyState';
import ErrorState from '../components/Feedback/ErrorState';
import { SectionHeader, StatusBadge } from '../components/Status/StatusIndicator';
import { useTheme } from '../context/ThemeContext';
import type { ThemeTokens } from '../theme/themes';
import { useSos } from '../hooks/useSos';
import { useLocation } from '../hooks/useLocation';
import { createSosAlert } from '../services/sosService';
import type { SOSAlert, SOSType } from '../types/sos';

type SosScreenNavigationProp = NativeStackNavigationProp<
  RootStackParamList,
  'SOS'
>;

interface SosScreenProps {
  navigation: SosScreenNavigationProp;
}

interface EmergencyService {
  key: string;
  label: string;
  description: string;
  phoneNumber: string;
}

const EMERGENCY_SERVICES: EmergencyService[] = [
  {
    key: 'national-emergency',
    label: 'National Emergency',
    description: 'All-in-one emergency number',
    phoneNumber: '112',
  },
  {
    key: 'police',
    label: 'Police',
    description: 'Report a crime or safety threat',
    phoneNumber: '100',
  },
  {
    key: 'fire',
    label: 'Fire Service',
    description: 'Fire or rescue emergency',
    phoneNumber: '101',
  },
  {
    key: 'ambulance',
    label: 'Ambulance',
    description: 'Medical emergency',
    phoneNumber: '102',
  },
  {
    key: 'women-helpline',
    label: "Women's Helpline",
    description: '24x7 support and safety assistance',
    phoneNumber: '1091',
  },
  {
    key: 'child-helpline',
    label: 'Child Helpline',
    description: 'Report child abuse or distress',
    phoneNumber: '1098',
  },
];

const SOS_TYPE_LABELS: Record<SOSType, string> = {
  accident: 'Accident',
  medical: 'Medical',
  fire: 'Fire',
  crime: 'Crime',
  flood: 'Flood',
  'gas-leak': 'Gas Leak',
  other: 'Other',
};

const SOS_TYPES: SOSType[] = [
  'accident',
  'medical',
  'fire',
  'crime',
  'flood',
  'gas-leak',
  'other',
];

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

function formatRelativeTime(createdAt: string): string {
  const createdTimestamp = new Date(createdAt).getTime();
  if (Number.isNaN(createdTimestamp)) return '';
  const elapsedMs = Date.now() - createdTimestamp;
  if (elapsedMs < MINUTE_MS) return 'Just now';
  if (elapsedMs < HOUR_MS) return `${Math.floor(elapsedMs / MINUTE_MS)}m ago`;
  if (elapsedMs < DAY_MS) return `${Math.floor(elapsedMs / HOUR_MS)}h ago`;
  return `${Math.floor(elapsedMs / DAY_MS)}d ago`;
}

export default function SosScreen({ navigation }: SosScreenProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [emergencyType, setEmergencyType] = useState<SOSType>('other');
  const [message, setMessage] = useState('Emergency assistance requested.');
  const [sendError, setSendError] = useState<string | null>(null);
  const [sendSuccess, setSendSuccess] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [submitError, setSubmitError] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [dialTarget, setDialTarget] = useState<EmergencyService | null>(null);
  const isSendingRef = useRef(false);

  const {
    status: activeAlertsStatus,
    alerts: activeAlerts,
    errorMessage: activeAlertsErrorMessage,
    refetch: refetchActiveAlerts,
  } = useSos();
  const {
    location,
    status: locationStatus,
    message: locationMessage,
    requestLocation,
  } = useLocation();

  const handleBackPress = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleCallConfirmed = useCallback(() => {
    if (!dialTarget) return;
    const num = dialTarget.phoneNumber;
    setDialTarget(null);
    Linking.openURL(`tel:${num}`).catch(() => {
      Alert.alert(
        'Unable to place call',
        'Your device could not open the dialer.',
      );
    });
  }, [dialTarget]);

  const handleUseCurrentLocationPress = useCallback(() => {
    setSendError(null);
    setSendSuccess(null);
    requestLocation();
  }, [requestLocation]);

  const handleSendSosAlertPress = useCallback(async () => {
    if (isSendingRef.current) {
      return;
    }

    setSendError(null);
    setSendSuccess(null);

    if (!location) {
      setSendError(
        locationMessage ??
          'Get your current location before sending an SOS alert.',
      );
      return;
    }

    if (!message.trim()) {
      setSendError('Enter a short message describing the emergency.');
      return;
    }

    isSendingRef.current = true;
    setIsSending(true);
    try {
      await createSosAlert({
        emergencyType,
        message: message.trim(),
        location,
      });
      setSubmitSuccess(true);
      refetchActiveAlerts();
    } catch {
      setSubmitError(true);
    } finally {
      isSendingRef.current = false;
      setIsSending(false);
    }
  }, [
    emergencyType,
    location,
    locationMessage,
    message,
    refetchActiveAlerts,
  ]);

  if (submitSuccess) {
    return (
      <ResultView
        status="success"
        title="SOS Alert Sent"
        description="Your emergency request has been transmitted with your current coordinates and emergency details."
        primaryAction={{
          label: 'Done',
          onPress: handleBackPress,
        }}
      />
    );
  }

  if (submitError) {
    return (
      <ResultView
        status="failure"
        title="SOS Not Sent"
        description="We couldn't transmit your emergency request. Please try again or dial an emergency helpline directly."
        primaryAction={{
          label: 'Try Again',
          onPress: () => setSubmitError(false),
        }}
        secondaryAction={{
          label: 'Cancel',
          onPress: handleBackPress,
        }}
      />
    );
  }

  return (
    <Screen scrollable keyboardAvoiding>
      <Header
        title="Emergency SOS"
        subtitle="Direct helplines & live location alerts"
        onBackPress={handleBackPress}
      />

      <View style={styles.contentWrap}>
        <AppCard elevation="md" style={styles.introCard}>
          <View style={styles.introRow}>
            <View style={styles.introIconBox}>
              <AppIcon name="shield-alert" size="lg" color={theme.colors.error} />
            </View>
            <View style={styles.introTextWrap}>
              <Text style={styles.introTitle}>In immediate danger?</Text>
              <Text style={styles.introMessage}>
                Tap any official helpline below to dial emergency responders immediately.
              </Text>
            </View>
          </View>
        </AppCard>

        <SectionHeader title="Emergency Helplines (India)" style={styles.sectionHeader} />
        <View style={styles.servicesGrid}>
          {EMERGENCY_SERVICES.map((service) => (
            <View key={service.key} style={styles.serviceItem}>
              <AppCard
                style={styles.serviceCard}
                onPress={() => setDialTarget(service)}
              >
                <View style={styles.serviceTopRow}>
                  <Text style={styles.serviceNumber}>{service.phoneNumber}</Text>
                  <AppIcon name="phone" size="xs" color={theme.colors.error} />
                </View>
                <Text style={styles.serviceLabel} numberOfLines={1}>
                  {service.label}
                </Text>
                <Text style={styles.serviceDescription} numberOfLines={2}>
                  {service.description}
                </Text>
              </AppCard>
            </View>
          ))}
        </View>

        <SectionHeader title="Active SOS Alerts" style={styles.sectionHeader} />

        {activeAlertsStatus === 'loading' ? <SkeletonList count={2} /> : null}

        {activeAlertsStatus === 'error' ? (
          <ErrorState
            title="Couldn't load alerts"
            message={activeAlertsErrorMessage ?? 'Please try again.'}
            onRetry={refetchActiveAlerts}
          />
        ) : null}

        {activeAlertsStatus === 'empty' ? (
          <EmptyState
            icon="shield-check"
            title="No active SOS alerts"
            description="No community emergency broadcasts are currently active."
          />
        ) : null}

        {activeAlertsStatus === 'success'
          ? activeAlerts.map((alert: SOSAlert) => (
              <AppCard key={alert._id} elevation="sm" style={styles.alertCard}>
                <View style={styles.alertCardHeader}>
                  <StatusBadge
                    label={SOS_TYPE_LABELS[alert.emergencyType]}
                    tone="danger"
                    icon="alert-triangle"
                  />
                  <Text style={styles.alertTime}>
                    {formatRelativeTime(alert.createdAt)}
                  </Text>
                </View>
                <Text style={styles.alertMessage} numberOfLines={2}>
                  {alert.message}
                </Text>
              </AppCard>
            ))
          : null}

        <SectionHeader title="Share Your Location" style={styles.sectionHeader} />
        <AppCard elevation="sm" style={styles.cardSpacing}>
          <View style={styles.locationRow}>
            <View style={styles.locationIconBox}>
              <AppIcon name="map-pin" size="sm" color={theme.colors.primary} />
            </View>
            <View style={styles.locationTextWrap}>
              <Text style={styles.locationValue}>
                {location
                  ? `${location.coordinates[1].toFixed(5)}, ${location.coordinates[0].toFixed(5)}`
                  : 'No location attached'}
              </Text>
              <Text style={styles.locationSub}>
                {locationStatus === 'checking'
                  ? 'Getting your current location...'
                  : 'GPS coordinates are required to broadcast an SOS alert.'}
              </Text>
            </View>
          </View>
          {locationMessage ? (
            <Text style={styles.noticeTextConfirm}>{locationMessage}</Text>
          ) : null}
          <AppButton
            label="Use Current Location"
            onPress={handleUseCurrentLocationPress}
            variant="outline"
            size="sm"
            loading={locationStatus === 'checking'}
            disabled={isSending}
            leftIcon={<AppIcon name="navigation" size="xs" color={theme.colors.primary} />}
          />
        </AppCard>

        <SectionHeader title="Send SOS Alert" style={styles.sectionHeader} />
        <AppCard elevation="sm" style={styles.lastCard}>
          <Text style={styles.fieldLabel}>Emergency Type</Text>
          <View style={styles.sosTypeGrid}>
            {SOS_TYPES.map((type) => {
              const isSelected = emergencyType === type;
              return (
                <Pressable
                  key={type}
                  onPress={() => {
                    setEmergencyType(type);
                    setSendError(null);
                    setSendSuccess(null);
                  }}
                  style={[
                    styles.sosTypeChip,
                    isSelected && styles.sosTypeChipSelected,
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                >
                  <Text
                    style={[
                      styles.sosTypeChipText,
                      isSelected && styles.sosTypeChipTextSelected,
                    ]}
                  >
                    {SOS_TYPE_LABELS[type]}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <AppInput
            label="Emergency Message"
            placeholder="Describe the emergency"
            value={message}
            onChangeText={(value: string) => {
              setMessage(value);
              setSendError(null);
              setSendSuccess(null);
            }}
            multiline
            maxLength={300}
          />

          {sendError ? <Text style={styles.sendErrorText}>{sendError}</Text> : null}
          {sendSuccess ? (
            <Text style={styles.sendSuccessText}>{sendSuccess}</Text>
          ) : null}

          <AppButton
            label="Send SOS Alert"
            onPress={handleSendSosAlertPress}
            variant="danger"
            size="lg"
            loading={isSending}
            disabled={isSending || locationStatus === 'checking'}
            leftIcon={<AppIcon name="shield-alert" size="sm" color={theme.colors.white} />}
          />
        </AppCard>
      </View>

      <ConfirmDialog
        visible={Boolean(dialTarget)}
        title={dialTarget ? `Call ${dialTarget.label}?` : ''}
        message={
          dialTarget
            ? `This will open your phone dialer to call ${dialTarget.phoneNumber}.`
            : ''
        }
        icon="phone"
        confirmLabel="Dial Now"
        destructive
        onConfirm={handleCallConfirmed}
        onCancel={() => setDialTarget(null)}
      />
    </Screen>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    contentWrap: {
      padding: theme.spacing.md,
    },
    introCard: {
      borderColor: theme.colors.error + '66',
      backgroundColor: theme.colors.errorSoft,
      marginBottom: theme.spacing.md,
      padding: theme.spacing.md,
    },
    introRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.md,
    },
    introIconBox: {
      width: 48,
      height: 48,
      borderRadius: 24,
      backgroundColor: theme.colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    introTextWrap: {
      flex: 1,
    },
    introTitle: {
      fontSize: theme.typography.fontSizes.md,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.error,
      marginBottom: 2,
    },
    introMessage: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
      lineHeight: 18,
    },
    sectionHeader: {
      marginTop: theme.spacing.md,
    },
    servicesGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      marginHorizontal: -theme.spacing.xs,
    },
    serviceItem: {
      width: '50%',
      paddingHorizontal: theme.spacing.xs,
      marginBottom: theme.spacing.sm,
    },
    serviceCard: {
      padding: theme.spacing.md,
      minHeight: 106,
    },
    serviceTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 6,
    },
    serviceNumber: {
      fontSize: theme.typography.fontSizes.xl,
      fontWeight: theme.typography.fontWeights.heavy,
      color: theme.colors.error,
    },
    serviceLabel: {
      fontSize: theme.typography.fontSizes.sm,
      fontWeight: theme.typography.fontWeights.semibold,
      color: theme.colors.text,
      marginBottom: 2,
    },
    serviceDescription: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
      lineHeight: 16,
    },
    alertCard: {
      marginBottom: theme.spacing.sm,
      padding: theme.spacing.md,
    },
    alertCardHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: theme.spacing.xs,
    },
    alertTime: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textTertiary,
    },
    alertMessage: {
      fontSize: theme.typography.fontSizes.sm,
      color: theme.colors.textSecondary,
      lineHeight: 19,
    },
    cardSpacing: {
      marginBottom: theme.spacing.sm,
    },
    lastCard: {
      marginBottom: theme.spacing.xl,
    },
    locationRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
      marginBottom: theme.spacing.md,
    },
    locationIconBox: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: theme.colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    locationTextWrap: {
      flex: 1,
    },
    locationValue: {
      fontSize: theme.typography.fontSizes.sm,
      fontWeight: theme.typography.fontWeights.semibold,
      color: theme.colors.text,
    },
    locationSub: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
      marginTop: 2,
    },
    noticeTextConfirm: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.warning,
      marginBottom: theme.spacing.sm,
      lineHeight: 17,
    },
    fieldLabel: {
      fontSize: theme.typography.fontSizes.xs,
      fontWeight: theme.typography.fontWeights.semibold,
      color: theme.colors.textSecondary,
      marginBottom: theme.spacing.sm,
    },
    sosTypeGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: theme.spacing.xs,
      marginBottom: theme.spacing.md,
    },
    sosTypeChip: {
      borderWidth: 1,
      borderColor: theme.colors.border,
      borderRadius: theme.radius.round,
      backgroundColor: theme.colors.surfaceMuted,
      paddingVertical: 7,
      paddingHorizontal: 12,
    },
    sosTypeChipSelected: {
      borderColor: theme.colors.error,
      backgroundColor: theme.colors.errorSoft,
    },
    sosTypeChipText: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
      fontWeight: theme.typography.fontWeights.medium,
    },
    sosTypeChipTextSelected: {
      color: theme.colors.error,
      fontWeight: theme.typography.fontWeights.bold,
    },
    sendErrorText: {
      color: theme.colors.error,
      fontSize: theme.typography.fontSizes.xs,
      marginBottom: theme.spacing.sm,
    },
    sendSuccessText: {
      color: theme.colors.primary,
      fontSize: theme.typography.fontSizes.xs,
      marginBottom: theme.spacing.sm,
    },
  });
