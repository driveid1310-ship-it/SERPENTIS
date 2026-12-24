import { Alert, Linking } from 'react-native';

/**
 * Launches the native Android/iOS phone dialer for verified helpline numbers.
 */
export async function dialPhoneNumber(rawNumber: string): Promise<boolean> {
  const sanitized = rawNumber.trim().replace(/[^+\d*#]/g, '');
  if (!sanitized) {
    Alert.alert('Unavailable Number', 'No valid phone number is available to dial.');
    return false;
  }

  const telUrl = `tel:${sanitized}`;
  try {
    await Linking.openURL(telUrl);
    return true;
  } catch {
    Alert.alert(
      'Dialer Unavailable',
      `Unable to open the phone dialer automatically. Please dial ${sanitized} manually.`,
    );
    return false;
  }
}
