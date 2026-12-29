import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  PermissionsAndroid,
  Platform,
  StyleSheet,
  Text,
  View,
  Pressable,
  ActivityIndicator,
} from 'react-native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import AppButton from '../components/Button/AppButton';
import { ButtonGroup } from '../components/Button/ButtonGroup';
import AppCard from '../components/Card/AppCard';
import Header from '../components/Header/Header';
import AppInput from '../components/Input/AppInput';
import Screen from '../components/Screen/Screen';
import SafeImage from '../components/Media/SafeImage';
import AppIcon from '../components/Icon/AppIcon';
import { useAuth } from '../hooks/useAuth';
import { useTheme } from '../context/ThemeContext';
import type { ThemeTokens } from '../theme/themes';
import { updateCurrentUser, UserServiceError } from '../services/userService';
import {
  launchImageLibrary,
  launchCamera,
  type Asset,
  type ImagePickerResponse,
} from 'react-native-image-picker';
import { uploadReportImage, ReportImageUploadError } from '../services/reportService';

type EditProfileScreenNavigationProp = NativeStackNavigationProp<
  RootStackParamList,
  'EditProfile'
>;

interface EditProfileScreenProps {
  navigation: EditProfileScreenNavigationProp;
}

export default function EditProfileScreen({ navigation }: EditProfileScreenProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { user, refreshUser } = useAuth();
  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [profilePicture, setProfilePicture] = useState<string | null>(
    user?.profilePicture ?? null,
  );
  const [localPhotoAsset, setLocalPhotoAsset] = useState<Asset | null>(null);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);

  const initial = user?.fullName?.charAt(0).toUpperCase() || 'C';

  const handleBackPress = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handlePickedPhoto = useCallback((res: ImagePickerResponse) => {
    if (res.didCancel) {
      return;
    }

    if (res.errorCode) {
      setErrorMessage(
        res.errorCode === 'camera_unavailable'
          ? 'The camera is unavailable on this device.'
          : res.errorCode === 'permission'
            ? 'Camera permission is required to take a photo.'
            : 'Unable to open the photo picker. Please try again.',
      );
      return;
    }

    const asset = res.assets?.[0];
    if (!asset?.uri) {
      setErrorMessage('The selected photo could not be accessed. Please try again.');
      return;
    }

    if (asset.fileSize && asset.fileSize > 5 * 1024 * 1024) {
      setErrorMessage('Please select a profile photo smaller than 5 MB.');
      return;
    }

    setErrorMessage(null);
    setLocalPhotoAsset(asset);
    setProfilePicture(asset.uri);
  }, []);

  const handleChangePhoto = useCallback(() => {
    Alert.alert('Profile Photo', 'Choose an action', [
      {
        text: 'Take Photo',
        onPress: async () => {
          try {
            if (Platform.OS === 'android') {
              const permission = await PermissionsAndroid.request(
                PermissionsAndroid.PERMISSIONS.CAMERA,
                {
                  title: 'Camera permission',
                  message: 'SERPENTIS needs camera access to take a profile photo.',
                  buttonPositive: 'Continue',
                  buttonNegative: 'Cancel',
                },
              );
              if (permission !== PermissionsAndroid.RESULTS.GRANTED) {
                setErrorMessage(
                  permission === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN
                    ? 'Camera permission is blocked. Enable it in Android Settings to take a photo.'
                    : 'Camera permission was denied. Allow camera access to take a photo.',
                );
                return;
              }
            }
            const res = await launchCamera({
              mediaType: 'photo',
              maxWidth: 1920,
              maxHeight: 1920,
              quality: 0.8,
            });
            handlePickedPhoto(res);
          } catch {
            setErrorMessage('Unable to open the camera. Please try again.');
          }
        },
      },
      {
        text: 'Choose from Gallery',
        onPress: async () => {
          try {
            const res = await launchImageLibrary({
              mediaType: 'photo',
              selectionLimit: 1,
              restrictMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
              maxWidth: 1920,
              maxHeight: 1920,
              quality: 0.8,
            });
            handlePickedPhoto(res);
          } catch {
            setErrorMessage('Unable to open the photo library. Please try again.');
          }
        },
      },
      {
        text: 'Remove Photo',
        style: 'destructive',
        onPress: () => {
          setErrorMessage(null);
          setLocalPhotoAsset(null);
          setProfilePicture(null);
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }, [handlePickedPhoto]);

  const handleSavePress = useCallback(async () => {
    const normalizedFullName = fullName.trim();

    if (normalizedFullName.length < 2 || normalizedFullName.length > 100) {
      setErrorMessage('Enter a name between 2 and 100 characters.');
      return;
    }

    setErrorMessage(null);
    setIsSaving(true);
    let finalPhotoUrl = profilePicture;

    try {
      if (localPhotoAsset) {
        setIsUploadingImage(true);
        finalPhotoUrl = await uploadReportImage(localPhotoAsset);
        setIsUploadingImage(false);
      }

      await updateCurrentUser({
        fullName: normalizedFullName,
        profilePicture: finalPhotoUrl || '',
      });
      setLocalPhotoAsset(null);
      if (finalPhotoUrl !== undefined) {
        setProfilePicture(finalPhotoUrl || null);
      }
      await refreshUser();
      Alert.alert('Profile updated', 'Your profile has been updated.', [
        { text: 'Done', onPress: handleBackPress },
      ]);
    } catch (error) {
      setIsUploadingImage(false);
      if (error instanceof ReportImageUploadError && error.isUnavailable) {
        setErrorMessage(
          `${error.message} Choose "Remove Photo" to save your display name without uploading a photo.`,
        );
      } else {
        setErrorMessage(
          error instanceof UserServiceError || error instanceof ReportImageUploadError
            ? error.message
            : 'Unable to update your profile. Please try again.',
        );
      }
    } finally {
      setIsSaving(false);
    }
  }, [fullName, profilePicture, localPhotoAsset, handleBackPress, refreshUser]);

  return (
    <Screen scrollable keyboardAvoiding padded>
      <Header
        title="Edit Profile"
        subtitle="Update your profile information"
        onBackPress={handleBackPress}
      />

      <AppCard elevation="sm" style={styles.photoCard}>
        <Pressable onPress={handleChangePhoto} style={styles.avatarWrapper}>
          <View style={styles.avatarCircle}>
            <SafeImage
              uri={profilePicture}
              allowLocal
              containerStyle={styles.avatarImage}
              showLoading={false}
              accessibilityLabel="Profile photo preview"
              fallback={<Text style={styles.avatarInitial}>{initial}</Text>}
            />
            {isUploadingImage ? (
              <View style={styles.uploadingOverlay}>
                <ActivityIndicator color={theme.colors.white} />
              </View>
            ) : null}
          </View>
          <View style={styles.cameraBadge}>
            <AppIcon name="camera" size={14} color={theme.colors.onPrimary} />
          </View>
        </Pressable>

        <AppButton
          variant="outline"
          size="sm"
          fullWidth={false}
          label="Change Photo"
          onPress={handleChangePhoto}
          disabled={isSaving}
        />
      </AppCard>

      <AppCard elevation="sm" style={styles.formCard}>
        <AppInput
          label="Full Name"
          value={fullName}
          onChangeText={(value: string) => {
            setFullName(value);
            setErrorMessage(null);
          }}
          autoCapitalize="words"
          autoCorrect={false}
          maxLength={100}
          editable={!isSaving}
          errorMessage={errorMessage ?? undefined}
          returnKeyType="done"
          leftIcon={<AppIcon name="user" size="sm" color={theme.colors.textTertiary} />}
        />
        <Text style={styles.helperText}>
          Your email address and account role cannot be modified from this screen.
        </Text>
      </AppCard>

      <ButtonGroup direction="column" spacing="sm" style={styles.actions}>
        <AppButton
          label="Save Changes"
          onPress={handleSavePress}
          size="lg"
          loading={isSaving}
          loadingLabel={isUploadingImage ? 'Uploading Photo...' : 'Saving...'}
          disabled={isSaving}
        />
        <AppButton
          label="Cancel"
          onPress={handleBackPress}
          variant="secondary"
          size="md"
          disabled={isSaving}
        />
      </ButtonGroup>
    </Screen>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    photoCard: {
      marginTop: theme.spacing.md,
      alignItems: 'center',
      paddingVertical: theme.spacing.xl,
    },
    avatarWrapper: {
      position: 'relative',
      marginBottom: theme.spacing.md,
    },
    avatarCircle: {
      width: 94,
      height: 94,
      borderRadius: 47,
      backgroundColor: theme.colors.primarySoft,
      borderWidth: 2,
      borderColor: theme.colors.primary + '55',
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    avatarImage: {
      width: '100%',
      height: '100%',
    },
    avatarInitial: {
      fontSize: theme.typography.h1,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.primary,
    },
    cameraBadge: {
      position: 'absolute',
      bottom: 0,
      right: 0,
      width: 30,
      height: 30,
      borderRadius: 15,
      backgroundColor: theme.colors.primary,
      borderWidth: 2,
      borderColor: theme.colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    uploadingOverlay: {
      ...(StyleSheet.absoluteFill as object),
      backgroundColor: theme.colors.overlay,
      alignItems: 'center',
      justifyContent: 'center',
    },
    formCard: {
      marginTop: theme.spacing.md,
      padding: theme.spacing.md,
    },
    helperText: {
      color: theme.colors.textSecondary,
      fontSize: theme.typography.fontSizes.xs,
      lineHeight: 18,
    },
    actions: {
      marginTop: theme.spacing.lg,
      gap: theme.spacing.sm,
      marginBottom: theme.spacing.xl,
    },
  });
